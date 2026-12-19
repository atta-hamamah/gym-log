import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { AppState, AppStateStatus, Linking } from 'react-native';
import { StorageService, type BillingCache } from '../services/storage';
import { useAccount } from '../services/auth';
import {
  initBilling,
  isBillingReady,
  fetchBillingSnapshot,
  logInBillingUser,
  logOutBillingUser,
  addBillingListener,
  purchaseAIPackage,
  restoreBillingPurchases,
  getManagementURL,
  type BillingSnapshot,
  type AIPlan,
} from '../services/billing';
import { SubscriptionTier } from '../types';
import { setUserProperty, track } from '../services/analytics';

export interface PurchaseResult {
  success: boolean;
  cancelled?: boolean;
  /** The store account already owns this (bought under another app account). */
  alreadyOwned?: boolean;
  error?: string;
}

// ── Context Type ─────────────────────────────────────────
interface SubscriptionContextType {
  /** Everything except AI is free, so the only paid tier is the AI subscription. */
  tier: SubscriptionTier;
  /** Has subscribed to AI at least once (used for "Resubscribe" wording) */
  hasEverSubscribedAI: boolean;
  /** The store reports an active AI subscription (it may not be linked to an account yet) */
  hasAIEntitlement: boolean;
  /** AI subscription is active AND linked to the signed-in account → AI + cloud usable */
  isAISubscriber: boolean;
  /** Paid for AI but hasn't created / signed in to an account yet */
  needsAccount: boolean;
  /** RevenueCat is identified as the signed-in user (always true when signed out) */
  identityReady: boolean;
  aiExpiresAt: number | null;
  /** The AI subscription is in its free trial; aiExpiresAt is when the trial ends. */
  aiInTrial: boolean;
  aiWillRenew: boolean;
  aiBillingIssue: boolean;
  loading: boolean;

  /** Purchase a plan of the AI subscription (monthly or yearly) */
  purchaseAISubscription: (plan: AIPlan) => Promise<PurchaseResult>;
  /** Open the store's subscription management page (for cancel) */
  openManageSubscription: () => Promise<void>;
  /** Restore all purchases owned by the device's store account */
  restorePurchases: () => Promise<{ success: boolean; restoredAI: boolean }>;
  /** Re-align RevenueCat with the signed-in user and refresh entitlements */
  refreshSubscriptionState: () => Promise<void>;
  /** Forget device-level entitlements (after the account was deleted) */
  forgetDeviceEntitlements: () => void;
}

const SubscriptionContext = createContext<SubscriptionContextType | undefined>(undefined);

// ── Provider ─────────────────────────────────────────────
export const SubscriptionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isLoaded: authLoaded, isSignedIn, userId, user } = useAccount();

  const [snapshot, setSnapshot] = useState<BillingSnapshot | null>(null);
  const [cache, setCache] = useState<BillingCache | null>(null);
  const cacheRef = useRef<BillingCache | null>(null);
  const [billingReady, setBillingReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const appState = useRef(AppState.currentState);

  // Latest auth state, read by queued billing tasks when they actually run.
  const authRef = useRef({ authLoaded: false, isSignedIn: false, userId: null as string | null });
  authRef.current = { authLoaded, isSignedIn: !!isSignedIn, userId: userId ?? null };

  // RevenueCat identity changes and purchases must never interleave.
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const enqueue = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const run = queueRef.current.then(task);
    queueRef.current = run.catch(() => undefined);
    return run;
  }, []);

  const applySnapshot = useCallback((next: BillingSnapshot) => {
    const updated: BillingCache = {
      hasAI: next.hasAI,
      aiExpiresAt: next.aiExpiresAt,
      appUserId: next.appUserId,
    };
    cacheRef.current = updated;
    setCache(updated);
    setSnapshot(next);
    StorageService.setBillingCache(updated);
  }, []);

  /**
   * RevenueCat follows the account: identified as the signed-in user,
   * anonymous while signed out. Then refresh entitlements.
   */
  const syncBilling = useCallback(() => enqueue(async () => {
    if (!isBillingReady()) return;
    const auth = authRef.current;
    try {
      let next: BillingSnapshot;
      if (!auth.authLoaded) {
        next = await fetchBillingSnapshot();
      } else if (auth.isSignedIn && auth.userId) {
        next = await logInBillingUser(auth.userId);
      } else {
        next = await logOutBillingUser();
      }
      applySnapshot(next);
    } catch (e) {
      // Offline or store unavailable: keep the last known state.
      console.warn('[Subscription] Billing refresh failed:', e);
    }
  }), [enqueue, applySnapshot]);

  // ── Initialize on mount ─────────────────────────────
  useEffect(() => {
    let mounted = true;

    const init = async () => {
      const cached = await StorageService.getBillingCache();
      if (!mounted) return;
      cacheRef.current = cached;
      setCache(cached);

      const ready = initBilling();
      setBillingReady(ready);
      if (ready) await syncBilling();
      if (mounted) setLoading(false);
    };

    init();
    return () => {
      mounted = false;
    };
  }, [syncBilling]);

  // ── Live entitlement updates (renewal, expiry, purchase) ──
  useEffect(() => {
    if (!billingReady) return;
    return addBillingListener(applySnapshot);
  }, [billingReady, applySnapshot]);

  // ── Follow sign-in / sign-out ───────────────────────
  useEffect(() => {
    if (!billingReady || !authLoaded) return;
    syncBilling();
  }, [billingReady, authLoaded, isSignedIn, userId, syncBilling]);

  // ── Re-check when app returns to foreground ─────────
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState: AppStateStatus) => {
      if (appState.current.match(/inactive|background/) && nextAppState === 'active') {
        syncBilling();
      }
      appState.current = nextAppState;
    });
    return () => subscription.remove();
  }, [syncBilling]);

  // ── Purchases ───────────────────────────────────────
  const purchaseAISubscription = useCallback(async (plan: AIPlan): Promise<PurchaseResult> => {
    await syncBilling(); // make sure the purchase lands on the right account
    const { snapshot: next, ...result } = await enqueue(() => purchaseAIPackage(plan));
    if (next) applySnapshot(next);
    if (result.success) track(next?.aiInTrial ? 'trial_started' : 'subscribed', { plan });
    return result;
  }, [syncBilling, enqueue, applySnapshot]);

  const restorePurchases = useCallback(async () => {
    try {
      await syncBilling();
      const next = await enqueue(() => restoreBillingPurchases());
      applySnapshot(next);
      return {
        success: true,
        restoredAI: next.hasAI,
      };
    } catch (error) {
      console.warn('[Subscription] Restore failed:', error);
      return { success: false, restoredAI: false };
    }
  }, [syncBilling, enqueue, applySnapshot]);

  // ── Open subscription management (cancel flow) ──────
  const openManageSubscription = useCallback(async () => {
    try {
      await Linking.openURL(getManagementURL(snapshot));
    } catch (error) {
      console.warn('[Subscription] Failed to open management URL:', error);
    }
  }, [snapshot]);

  const forgetDeviceEntitlements = useCallback(() => {
    cacheRef.current = null;
    setCache(null);
    syncBilling();
  }, [syncBilling]);

  // ── Derived state ───────────────────────────────────
  // Offline fallback: trust a cached AI entitlement until it expires.
  const cachedAIValid = !!cache?.hasAI && (cache.aiExpiresAt ?? 0) > Date.now();
  const hasAIEntitlement = snapshot ? snapshot.hasAI : cachedAIValid;
  const billingUserId = snapshot?.appUserId ?? cache?.appUserId ?? null;
  const identityReady = !isSignedIn || billingUserId === userId;

  const hasEverSubscribedAI = !!snapshot?.everHadAI || hasAIEntitlement;
  const isAISubscriber = hasAIEntitlement && !!isSignedIn && identityReady;
  const needsAccount = hasAIEntitlement && authLoaded && !isSignedIn;

  const tier: SubscriptionTier = isAISubscriber ? 'ai_subscriber' : 'free';

  const isSuperAdmin = user?.email === 'super@admin.com';

  // Lets the statistics compare free users, trial users and subscribers.
  const subscriberLabel = !snapshot ? null : snapshot.hasAI ? (snapshot.aiInTrial ? 'trial' : 'yes') : 'no';
  useEffect(() => {
    if (subscriberLabel) setUserProperty('ai_subscriber', subscriberLabel);
  }, [subscriberLabel]);

  return (
    <SubscriptionContext.Provider
      value={{
        tier: isSuperAdmin ? 'ai_subscriber' : tier,
        hasEverSubscribedAI: isSuperAdmin ? true : hasEverSubscribedAI,
        hasAIEntitlement: isSuperAdmin ? true : hasAIEntitlement,
        isAISubscriber: isSuperAdmin ? true : isAISubscriber,
        needsAccount: isSuperAdmin ? false : needsAccount,
        identityReady: isSuperAdmin ? true : identityReady,
        aiExpiresAt: snapshot?.aiExpiresAt ?? null,
        aiInTrial: snapshot?.aiInTrial ?? false,
        aiWillRenew: snapshot?.aiWillRenew ?? false,
        aiBillingIssue: snapshot?.aiBillingIssue ?? false,
        loading,
        purchaseAISubscription,
        openManageSubscription,
        restorePurchases,
        refreshSubscriptionState: syncBilling,
        forgetDeviceEntitlements,
      }}
    >
      {children}
    </SubscriptionContext.Provider>
  );
};

// ── Hook ─────────────────────────────────────────────────
export const useSubscription = () => {
  const context = useContext(SubscriptionContext);
  if (!context) {
    throw new Error('useSubscription must be used within a SubscriptionProvider');
  }
  return context;
};
