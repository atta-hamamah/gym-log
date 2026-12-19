import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Animated,
  Easing,
  ActivityIndicator,
  useWindowDimensions,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { ScreenLayout } from '../components/ScreenLayout';
import { Typography } from '../components/Typography';
import { Button } from '../components/Button';
import { useSubscription } from '../context/SubscriptionContext';
import { useAIPlans } from '../hooks/useAIPlans';
import { AIOfferTerms, AIPlanPicker, subscribeLabel } from '../components/AIOfferTerms';
import { useAccount } from '../services/auth';
import { useConvexAuth, useQuery } from 'convex/react';
import { api } from '../../convex/_generated/api';
import { useTranslation } from 'react-i18next';
import { Check, Shield } from 'lucide-react-native';
import { OrbIcon } from '../components/premium/OrbIcon';
import { useTheme } from '../context/ThemeContext';
import { ThemeColors } from '../theme/colors';
import { BRAND } from '../components/premium/brand';
import { Dumbbell3D } from '../components/premium/Dumbbell3D';
import { GlowBackdrop, Eyebrow } from '../components/premium/GlowBackdrop';
import { GlowButton } from '../components/premium/GlowButton';
import { GradientRingCard } from '../components/premium/GradientRingCard';
import { CoachChatDemo } from '../components/premium/CoachChatDemo';
import { AuraCarousel3D } from '../components/premium/AuraCarousel3D';
import { track } from '../services/analytics';

const PLAN_FEATURES = ['f1', 'f2', 'f3', 'f4', 'f5', 'f6'];
const HERO_3D_HEIGHT = 210;

export const AIGateScreen = ({ navigation }: any) => {
  const { t } = useTranslation();
  const { colors, isDark } = useTheme();
  const styles = createStyles(colors, isDark);
  const { width, height: screenHeight } = useWindowDimensions();
  const focused = useIsFocused();
  const {
    isAISubscriber,
    hasAIEntitlement,
    hasEverSubscribedAI,
    needsAccount,
    identityReady,
    purchaseAISubscription,
    refreshSubscriptionState,
  } = useSubscription();
  const { isSignedIn, user } = useAccount();
  const { offers, plan, setPlan, offer } = useAIPlans();
  const email = user?.email;
  const { isAuthenticated: convexAuthenticated } = useConvexAuth();
  const profile = useQuery(api.users.me, isAISubscriber && convexAuthenticated ? {} : 'skip');
  const [subscribing, setSubscribing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // What is on screen: the 3D hero only animates while visible, the chat plays once reached.
  // State changes only when something enters or leaves the screen, not on every scroll event.
  const scrollY = useRef(0);
  const chatY = useRef<number | null>(null);
  const auraY = useRef<number | null>(null);
  const [heroVisible, setHeroVisible] = useState(true);
  const [auraVisible, setAuraVisible] = useState(false);
  const [chatStarted, setChatStarted] = useState(false);
  const updateVisibility = useCallback(() => {
    const y = scrollY.current;
    setHeroVisible(y < HERO_3D_HEIGHT + 80);
    if (chatY.current !== null && y + screenHeight > chatY.current + 160) setChatStarted(true);
    setAuraVisible(auraY.current !== null && y + screenHeight > auraY.current && y < auraY.current + 640);
  }, [screenHeight]);
  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollY.current = e.nativeEvent.contentOffset.y;
      updateVisibility();
    },
    [updateVisibility],
  );

  // Entrance
  const enter = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(enter, { toValue: 1, duration: 600, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [enter]);

  // Each visit to the AI tab without AI Coach counts as one paywall view.
  useEffect(() => {
    if (focused && !hasAIEntitlement) track('paywall_viewed', { source: 'ai_tab' });
  }, [focused, hasAIEntitlement]);
  const rise = (from: number) => ({
    opacity: enter,
    transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }],
  });

  const handleSubscribe = useCallback(async () => {
    setSubscribing(true);
    setError(null);

    const result = await purchaseAISubscription(plan);

    if (result.success) {
      // Signed in: the purchase is already on the account → finish setup.
      // Not signed in: the account is created right after paying.
      navigation.navigate('AIOnboarding', isSignedIn ? undefined : { mode: 'signup' });
    } else if (result.alreadyOwned) {
      setError(t('aiGate.alreadyOwned'));
    } else if (result.error && !result.cancelled) {
      setError(result.error);
    }

    setSubscribing(false);
  }, [purchaseAISubscription, plan, navigation, isSignedIn, t]);

  const handleSignIn = useCallback(() => {
    navigation.navigate('AIOnboarding', { mode: 'signin' });
  }, [navigation]);

  const renderStatus = (
    icon: React.ReactNode,
    title: string,
    message: string,
    actions?: React.ReactNode,
  ) => (
    <ScreenLayout>
      <View style={styles.readyContainer}>
        <View style={styles.readyIcon}>{icon}</View>
        <Typography variant="h2" align="center" style={{ marginTop: 20 }}>
          {title}
        </Typography>
        <Typography variant="body" color={colors.textSecondary} align="center" style={{ marginTop: 8 }}>
          {message}
        </Typography>
        {actions}
      </View>
    </ScreenLayout>
  );

  // Signed in with an active subscription, still linking it to the account
  if (isSignedIn && hasAIEntitlement && !identityReady) {
    return renderStatus(
      <ActivityIndicator size="large" color={colors.primary} />,
      t('aiOnboarding.linkingTitle'),
      t('aiGate.connecting'),
      <Button
        title={t('aiGate.retry')}
        variant="outline"
        onPress={() => refreshSubscriptionState()}
        style={{ marginTop: 24, width: '100%' }}
      />,
    );
  }

  // Subscribed + signed in: the AI coach needs the profile first
  if (isAISubscriber) {
    if (profile === undefined) {
      return renderStatus(
        <ActivityIndicator size="large" color={colors.primary} />,
        t('aiOnboarding.linkingTitle'),
        t('aiGate.connecting'),
      );
    }
    return renderStatus(
      <OrbIcon size={72} />,
      t('aiGate.finishSetupTitle'),
      t('aiGate.finishSetupMessage'),
      <Button
        title={t('aiGate.finishSetup')}
        onPress={() => navigation.navigate('AIOnboarding')}
        size="large"
        style={{ marginTop: 24, width: '100%' }}
      />,
    );
  }

  // Paid but no account yet — registration opens only after payment
  if (needsAccount) {
    return renderStatus(
      <OrbIcon size={72} />,
      t('aiGate.almostReady'),
      t('aiGate.needAccount'),
      <>
        <Button
          title={t('aiGate.createAccount')}
          onPress={() => navigation.navigate('AIOnboarding', { mode: 'signup' })}
          size="large"
          style={{ marginTop: 24, width: '100%' }}
        />
        <Button
          title={t('aiGate.haveAccountSignIn')}
          variant="ghost"
          onPress={handleSignIn}
          style={{ marginTop: 8, width: '100%' }}
        />
      </>,
    );
  }

  const trialDays = offer?.trialDays ?? null;
  const ctaTitle = subscribing
    ? t('subscription.processing')
    : subscribeLabel(offer, hasEverSubscribedAI ? t('aiGate.resubscribe') : t('aiGate.subscribe'), t);
  const contentWidth = width - 40;

  const cta = (
    <>
      <GlowButton
        title={ctaTitle}
        onPress={handleSubscribe}
        loading={subscribing}
        icon={c => <OrbIcon color={c} size={18} />}
      />
      <View style={styles.termsRow}>
        <Shield color={colors.textMuted} size={12} style={{ marginTop: 2 }} />
        <View style={{ marginStart: 6, flexShrink: 1 }}>
          <AIOfferTerms offer={offer} color={colors.textMuted} />
        </View>
      </View>
    </>
  );

  return (
    <ScreenLayout noPadding>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        onScroll={onScroll}
        scrollEventThrottle={48}
      >
        <GlowBackdrop width={width} height={560} />

        <View style={styles.inner}>
          {/* ─── Hero ─── */}
          <Animated.View style={[styles.hero, rise(18)]}>
            <Eyebrow label={trialDays ? t('premium.eyebrowTrial', { days: trialDays }) : t('premium.eyebrow')} />
            <Dumbbell3D
              width={contentWidth}
              height={HERO_3D_HEIGHT}
              active={focused && heroVisible}
              style={styles.dumbbell}
            />
            <Typography variant="h1" align="center" style={styles.heroTitle}>
              {t('premium.titleA')}
            </Typography>
            <Typography variant="h1" align="center" style={[styles.heroTitle, { color: isDark ? BRAND.sky : colors.primary }]}>
              {t('premium.titleB')}
            </Typography>
            <Typography variant="body" color={colors.textSecondary} align="center" style={styles.heroSubtitle}>
              {t('aiGate.subtitle')}
            </Typography>
          </Animated.View>

          {/* ─── Plan ─── */}
          <Animated.View style={rise(30)}>
            <GradientRingCard badge={t('premium.plan.popular')}>
              <Typography variant="h2" style={{ marginTop: 4 }}>
                {t('premium.plan.name')}
              </Typography>
              <Typography variant="bodySmall" color={colors.textSecondary} style={{ marginTop: 2 }}>
                {t('premium.plan.desc')}
              </Typography>

              <View style={styles.features}>
                {PLAN_FEATURES.map(k => (
                  <View key={k} style={styles.feature}>
                    <View style={styles.featureCheck}>
                      <Check color={isDark ? BRAND.sky : colors.primary} size={11} strokeWidth={3} />
                    </View>
                    <Typography variant="bodySmall" style={styles.featureText}>
                      {t(`premium.plan.${k}`)}
                    </Typography>
                  </View>
                ))}
              </View>

              <AIPlanPicker offers={offers} plan={plan} onChange={setPlan} disabled={subscribing} />
              {cta}

              {error && (
                <View style={styles.errorContainer}>
                  <Typography variant="bodySmall" color={colors.error} align="center">
                    {error}
                  </Typography>
                </View>
              )}
            </GradientRingCard>
          </Animated.View>

          {/* ─── Coach in action ─── */}
          <View
            style={styles.section}
            onLayout={e => {
              chatY.current = e.nativeEvent.layout.y;
              updateVisibility();
            }}
          >
            <Eyebrow label={t('premium.inAction')} style={styles.sectionEyebrow} />
            <Typography variant="h2" align="center" style={styles.sectionTitle}>
              {t('premium.inActionTitle')}
            </Typography>
            <View style={{ marginTop: 18 }}>
              <CoachChatDemo start={chatStarted} />
            </View>
          </View>

          {/* ─── Workout Aura ─── */}
          <View
            style={styles.section}
            onLayout={e => {
              auraY.current = e.nativeEvent.layout.y;
              updateVisibility();
            }}
          >
            <Eyebrow label={t('premium.aura.eyebrow')} style={styles.sectionEyebrow} />
            <Typography variant="h2" align="center" style={styles.sectionTitle}>
              {t('premium.aura.titleA')}
            </Typography>
            <Typography variant="h2" align="center" color={colors.textMuted} style={styles.sectionTitleB}>
              {t('premium.aura.titleB')}
            </Typography>
          </View>
        </View>

        <AuraCarousel3D
          cardWidth={Math.min(250, width * 0.64)}
          active={focused && auraVisible}
          style={{ marginTop: 18 }}
        />

        {/* ─── Final call ─── */}
        <View style={[styles.inner, styles.final]}>
          <Typography variant="h2" align="center" style={{ marginBottom: 18 }}>
            {t('premium.ready')}
          </Typography>
          {cta}

          {isSignedIn ? (
            <Typography variant="caption" color={colors.textMuted} align="center" style={styles.signInButton}>
              {t('account.signedInAs', { email })}
            </Typography>
          ) : (
            <TouchableOpacity
              onPress={handleSignIn}
              disabled={subscribing}
              style={styles.signInButton}
              activeOpacity={0.7}
            >
              <Typography variant="bodySmall" color={colors.primary} style={styles.signInText}>
                {t('aiGate.alreadyHaveAccount', 'Already have an account? Sign in')}
              </Typography>
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>
    </ScreenLayout>
  );
};

const createStyles = (colors: ThemeColors, isDark: boolean) => StyleSheet.create({
  scrollContent: {
    paddingBottom: 40,
    flexGrow: 1,
  },
  inner: {
    paddingHorizontal: 20,
  },

  /* ─── Hero ─── */
  hero: {
    alignItems: 'center',
    paddingTop: 18,
    paddingBottom: 26,
  },
  dumbbell: {
    marginTop: 6,
  },
  heroTitle: {
    fontSize: 30,
    lineHeight: 37,
    fontWeight: '800',
    letterSpacing: -0.8,
  },
  heroSubtitle: {
    marginTop: 12,
    paddingHorizontal: 12,
    lineHeight: 22,
  },

  /* ─── Plan ─── */
  features: {
    marginTop: 16,
    marginBottom: 18,
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 10,
  },
  feature: {
    width: '50%',
    flexDirection: 'row',
    alignItems: 'center',
    paddingEnd: 8,
  },
  featureCheck: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: isDark ? 'rgba(79, 184, 255, 0.18)' : colors.primarySoft,
    marginEnd: 8,
  },
  featureText: {
    flex: 1,
    fontWeight: '500',
    lineHeight: 18,
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'center',
    marginTop: 12,
    paddingHorizontal: 6,
  },
  errorContainer: {
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: colors.errorSoft,
    borderRadius: 12,
  },

  /* ─── Sections ─── */
  section: {
    marginTop: 44,
    alignItems: 'stretch',
  },
  sectionEyebrow: {
    alignSelf: 'center',
  },
  sectionTitle: {
    marginTop: 10,
  },
  sectionTitleB: {
    marginTop: 0,
  },
  final: {
    marginTop: 36,
  },
  signInButton: {
    marginTop: 16,
    paddingVertical: 12,
    paddingHorizontal: 24,
    alignSelf: 'center',
  },
  signInText: {
    fontWeight: '600',
  },

  /* ─── Ready State ─── */
  readyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  readyIcon: {
    width: 88,
    height: 88,
    borderRadius: 28,
    backgroundColor: colors.secondarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
