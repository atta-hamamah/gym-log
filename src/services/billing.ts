/**
 * Billing Abstraction Layer — RevenueCat Implementation
 *
 * This is the ONLY file that touches RevenueCat directly.
 * All other code interacts with billing through this service.
 *
 * One product: "RepAI AI", the subscription for the AI coach + cloud sync.
 * Everything else in the app is free.
 *
 * Identity: the RevenueCat app user ID mirrors the account user ID while signed
 * in, and is anonymous while signed out. Purchases made while anonymous are
 * moved to the account on the next logIn().
 */

import { Platform } from 'react-native';
import Purchases, {
  LOG_LEVEL,
  PERIOD_UNIT,
  PURCHASES_ERROR_CODE,
  type CustomerInfo,
  type PurchasesStoreProduct,
} from 'react-native-purchases';

// ── Configuration ────────────────────────────────────────
const REVENUECAT_API_KEY = process.env.EXPO_PUBLIC_REVENUECAT_API_KEY || '';
const ENTITLEMENT_AI  = 'RepAI AI';

// Offering identifiers — must match what's configured in RevenueCat dashboard
const OFFERING_AI  = 'ai_monthly';

const ANONYMOUS_PREFIX = '$RCAnonymousID:';

// ── Types ────────────────────────────────────────────────
/** Everything the app needs to know about the current store customer. */
export interface BillingSnapshot {
  appUserId: string;
  isAnonymous: boolean;
  /** AI subscription is currently active. */
  hasAI: boolean;
  /** Subscribed to AI at least once (active or expired), for "Resubscribe" wording. */
  everHadAI: boolean;
  aiExpiresAt: number | null;
  /** The AI subscription is in its free trial (aiExpiresAt is when the trial ends). */
  aiInTrial: boolean;
  aiWillRenew: boolean;
  aiBillingIssue: boolean;
  managementURL: string | null;
}

/** What the store will charge for AI Coach, as shown before buying. */
export interface AIOffer {
  /** Localized full price, e.g. "$7.99". */
  price: string;
  /** Billing period of the full price. */
  period: 'month' | 'year' | 'other';
  /** Length of the free trial this store account can still get, or null. */
  trialDays: number | null;
}

export interface BillingPurchaseResult {
  success: boolean;
  cancelled?: boolean;
  /** The store account already owns this product (bought under another account). */
  alreadyOwned?: boolean;
  error?: string;
  snapshot?: BillingSnapshot;
}

// ── State ────────────────────────────────────────────────
let isInitialized = false;

// ── Helpers ──────────────────────────────────────────────

/**
 * RevenueCat logs recoverable problems at ERROR level — for example Google
 * Play's purchase-history query failing ("Error querying purchase history
 * through AIDL"). Its default handler sends those to console.error, which shows
 * a red LogBox in development. Failures that matter reach us as rejected
 * promises, so the SDK's own log lines are only diagnostics.
 */
function handleRevenueCatLog(level: LOG_LEVEL, message: string) {
  const line = `[RevenueCat] ${message}`;
  if ((level === LOG_LEVEL.ERROR || level === LOG_LEVEL.WARN) && !/purchase history/i.test(message)) {
    console.warn(line);
  } else if (__DEV__) {
    console.log(line);
  }
}

function toSnapshot(info: CustomerInfo, appUserId: string): BillingSnapshot {
  const ai = info.entitlements.active[ENTITLEMENT_AI];
  return {
    appUserId,
    isAnonymous: appUserId.startsWith(ANONYMOUS_PREFIX),
    hasAI: ai !== undefined,
    everHadAI: info.entitlements.all[ENTITLEMENT_AI] !== undefined,
    aiExpiresAt: ai?.expirationDateMillis ?? null,
    aiInTrial: ai?.periodType === 'TRIAL',
    aiWillRenew: ai?.willRenew ?? false,
    aiBillingIssue: !!ai?.billingIssueDetectedAt,
    managementURL: info.managementURL,
  };
}

// ── Public API ───────────────────────────────────────────

/**
 * Initialize RevenueCat. Must be called once on app start.
 */
export function initBilling(): boolean {
  if (isInitialized) return true;
  if (!REVENUECAT_API_KEY) {
    console.warn('[Billing] EXPO_PUBLIC_REVENUECAT_API_KEY is not set');
    return false;
  }

  try {
    // Must be set before configure(), otherwise the SDK installs its default handler.
    Purchases.setLogHandler(handleRevenueCatLog);
    Purchases.setLogLevel(__DEV__ ? LOG_LEVEL.DEBUG : LOG_LEVEL.WARN);
    Purchases.configure({ apiKey: REVENUECAT_API_KEY });
    isInitialized = true;
    return true;
  } catch (error) {
    console.warn('[Billing] Failed to initialize RevenueCat:', error);
    return false;
  }
}

export function isBillingReady(): boolean {
  return isInitialized;
}

/** Current entitlements for whoever RevenueCat is identified as. */
export async function fetchBillingSnapshot(): Promise<BillingSnapshot> {
  const [info, appUserId] = await Promise.all([
    Purchases.getCustomerInfo(),
    Purchases.getAppUserID(),
  ]);
  return toSnapshot(info, appUserId);
}

/**
 * Identify RevenueCat as the signed-in user. Purchases made while
 * anonymous on this device move to the account. No-op if already identified.
 */
export async function logInBillingUser(userId: string): Promise<BillingSnapshot> {
  const current = await Purchases.getAppUserID();
  if (current === userId) return fetchBillingSnapshot();
  const { customerInfo } = await Purchases.logIn(userId);
  return toSnapshot(customerInfo, userId);
}

/** Return to an anonymous RevenueCat user (after sign-out or account deletion). */
export async function logOutBillingUser(): Promise<BillingSnapshot> {
  if (await Purchases.isAnonymous()) return fetchBillingSnapshot();
  const info = await Purchases.logOut();
  return toSnapshot(info, await Purchases.getAppUserID());
}

/** Subscribe to entitlement changes (renewals, expirations, purchases). */
export function addBillingListener(onChange: (snapshot: BillingSnapshot) => void): () => void {
  const listener = (info: CustomerInfo) => {
    Purchases.getAppUserID()
      .then(appUserId => onChange(toSnapshot(info, appUserId)))
      .catch(e => console.warn('[Billing] listener failed', e));
  };
  Purchases.addCustomerInfoUpdateListener(listener);
  return () => {
    Purchases.removeCustomerInfoUpdateListener(listener);
  };
}

async function purchaseFromOffering(
  offeringId: string,
  entitlement: string,
): Promise<BillingPurchaseResult> {
  try {
    const offerings = await Purchases.getOfferings();
    const offering = offerings.all[offeringId];

    if (!offering || offering.availablePackages.length === 0) {
      console.warn(`[Billing] Offering "${offeringId}" not found or has no packages.`);
      return { success: false, error: 'Product not found' };
    }

    const { customerInfo } = await Purchases.purchasePackage(offering.availablePackages[0]);
    const snapshot = toSnapshot(customerInfo, await Purchases.getAppUserID());

    if (customerInfo.entitlements.active[entitlement] !== undefined) {
      return { success: true, snapshot };
    }
    return { success: false, error: 'Purchase incomplete', snapshot };
  } catch (error: any) {
    if (error?.userCancelled || error?.code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) {
      return { success: false, cancelled: true };
    }
    if (error?.code === PURCHASES_ERROR_CODE.PRODUCT_ALREADY_PURCHASED_ERROR) {
      return { success: false, alreadyOwned: true, error: error?.message };
    }
    return { success: false, error: error?.message || 'Purchase failed' };
  }
}

function periodDays(unit: PERIOD_UNIT, value: number): number | null {
  switch (unit) {
    case PERIOD_UNIT.DAY: return value;
    case PERIOD_UNIT.WEEK: return value * 7;
    case PERIOD_UNIT.MONTH: return value * 30;
    case PERIOD_UNIT.YEAR: return value * 365;
    default: return null;
  }
}

function toAIOffer(product: PurchasesStoreProduct): AIOffer {
  const iso = product.subscriptionPeriod ?? product.defaultOption?.billingPeriod?.iso8601 ?? null;
  const period = iso === 'P1M' ? 'month' : iso === 'P1Y' ? 'year' : 'other';

  // Google Play: the default option is the best offer this account is eligible
  // for, so a free phase means the account can still get the trial.
  const free = product.defaultOption?.freePhase?.billingPeriod;
  let trialDays = free ? periodDays(free.unit, free.value) : null;
  // App Store: a free introductory price.
  if (trialDays === null && product.introPrice && product.introPrice.price === 0) {
    trialDays = periodDays(product.introPrice.periodUnit as PERIOD_UNIT, product.introPrice.periodNumberOfUnits * product.introPrice.cycles);
  }
  return { price: product.priceString, period, trialDays };
}

/** Price and free trial of the AI subscription, or null if the store can't be reached. */
export async function getAIOffer(): Promise<AIOffer | null> {
  if (!isInitialized) return null;
  try {
    const offerings = await Purchases.getOfferings();
    const pkg = offerings.all[OFFERING_AI]?.availablePackages[0];
    return pkg ? toAIOffer(pkg.product) : null;
  } catch (e) {
    console.warn('[Billing] Could not load the AI offer:', e);
    return null;
  }
}

/** Buy the AI subscription (first package of the 'ai_monthly' offering). */
export function purchaseAIPackage(): Promise<BillingPurchaseResult> {
  return purchaseFromOffering(OFFERING_AI, ENTITLEMENT_AI);
}

/**
 * Restore purchases owned by the device's store account (reinstall / new device).
 * They are attached to the current RevenueCat user — the account if signed in.
 */
export async function restoreBillingPurchases(): Promise<BillingSnapshot> {
  const info = await Purchases.restorePurchases();
  return toSnapshot(info, await Purchases.getAppUserID());
}

/**
 * The store page where users cancel/modify their AI subscription.
 * Falls back to the store's subscription list if RevenueCat returns none.
 */
export function getManagementURL(snapshot: BillingSnapshot | null): string {
  if (snapshot?.managementURL) return snapshot.managementURL;
  return Platform.OS === 'ios'
    ? 'https://apps.apple.com/account/subscriptions'
    : 'https://play.google.com/store/account/subscriptions';
}
