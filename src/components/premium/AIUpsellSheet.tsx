import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, Pressable, StyleSheet, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check } from 'lucide-react-native';
import { OrbIcon } from './OrbIcon';
import { useTranslation } from 'react-i18next';
import { Typography } from '../Typography';
import { useTheme } from '../../context/ThemeContext';
import { useAIPlans } from '../../hooks/useAIPlans';
import { GlowBackdrop, Eyebrow } from './GlowBackdrop';
import { GlowButton } from './GlowButton';
import { Dumbbell3D } from './Dumbbell3D';
import { AURA_CARD_RATIO, AuraSampleCard } from './AuraCarousel3D';
import { AuraCharacter, BRAND } from './brand';
import { useReducedMotion } from './useReducedMotion';

export type UpsellReason = 'aura' | 'coach';

/**
 * The one AI Coach upsell popup: a bottom sheet in the landing page's style, with a 3D
 * hero (fanned Aura cards, or the dumbbell), three benefits and a glowing button that
 * opens the AI Coach screen, where the plan and terms are shown before any purchase.
 */
export const AIUpsellSheet: React.FC<{
  visible: boolean;
  reason: UpsellReason;
  /** A line above the title saying why it opened (e.g. this week's free Aura card is used). */
  note?: string;
  onClose: () => void;
  onUpgrade: () => void;
}> = ({ visible, reason, note, onClose, onUpgrade }) => {
  const { t } = useTranslation();
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { offer } = useAIPlans();
  const [mounted, setMounted] = useState(visible);
  const slide = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      slide.setValue(0);
      Animated.spring(slide, { toValue: 1, useNativeDriver: true, damping: 20, stiffness: 170, mass: 1 }).start();
    } else if (mounted) {
      Animated.timing(slide, { toValue: 0, duration: 200, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() =>
        setMounted(false),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if (!mounted) return null;

  const trial = offer?.trialDays ?? null;
  const bullets = reason === 'aura' ? ['f4', 'f2', 'f3'] : ['f2', 'f3', 'f4'];
  const heroH = reason === 'aura' ? 200 : 178;

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay, opacity: slide }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('premium.sheet.notNow')} />
      </Animated.View>
      <Animated.View
        style={[
          styles.sheet,
          {
            backgroundColor: colors.background,
            borderColor: colors.border,
            paddingBottom: insets.bottom + 16,
            transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [560, 0] }) }],
          },
        ]}
      >
        <GlowBackdrop width={width} height={heroH + 60} />
        <View style={[styles.grabber, { backgroundColor: colors.border }]} />

        <View style={{ height: heroH, alignItems: 'center', justifyContent: 'center' }}>
          {reason === 'aura' ? (
            <AuraFan active={visible} />
          ) : (
            <Dumbbell3D width={Math.min(width - 40, 320)} height={heroH} active={visible} entrance />
          )}
        </View>

        <View style={styles.body}>
          {note ? (
            <Typography variant="bodySmall" align="center" color={colors.textSecondary} style={styles.note}>
              {note}
            </Typography>
          ) : null}
          <Eyebrow label={trial ? t('premium.eyebrowTrial', { days: trial }) : t('premium.eyebrow')} style={{ alignSelf: 'center' }} />
          <Typography variant="h2" align="center" style={styles.title}>
            {t(reason === 'aura' ? 'premium.sheet.auraTitle' : 'premium.sheet.coachTitle')}
          </Typography>
          <Typography variant="body" align="center" color={colors.textSecondary} style={styles.desc}>
            {t(reason === 'aura' ? 'premium.sheet.auraDesc' : 'premium.sheet.coachDesc')}
          </Typography>

          <View style={styles.list}>
            {bullets.map(k => (
              <View key={k} style={styles.li}>
                <View style={[styles.check, { backgroundColor: isDark ? 'rgba(79,184,255,0.18)' : colors.primarySoft }]}>
                  <Check color={isDark ? BRAND.sky : colors.primary} size={12} strokeWidth={3} />
                </View>
                <Typography variant="body" style={{ flex: 1 }}>
                  {t(`premium.plan.${k}`)}
                </Typography>
              </View>
            ))}
          </View>

          <GlowButton
            title={trial ? t('premium.sheet.cta') : t('premium.sheet.ctaNoTrial')}
            icon={c => <OrbIcon color={c} size={18} />}
            onPress={onUpgrade}
          />
          {trial ? (
            <Typography variant="caption" align="center" color={colors.textMuted} style={styles.terms}>
              {t('premium.sheet.trialLine', { days: trial })}
            </Typography>
          ) : null}
          <TouchableOpacity onPress={onClose} style={styles.notNow} accessibilityRole="button">
            <Typography variant="bodySmall" color={colors.textSecondary} bold>
              {t('premium.sheet.notNow')}
            </Typography>
          </TouchableOpacity>
        </View>
      </Animated.View>
    </Modal>
  );
};

/** Three Aura cards fanned out in 3D, floating gently: Chad in front. */
const AuraFan: React.FC<{ active: boolean }> = ({ active }) => {
  const reduced = useReducedMotion();
  const float = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced || !active) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(float, { toValue: 1, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(float, { toValue: 0, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduced, active, float]);

  const W = 210;
  const S = 0.5;
  const cards: { c: AuraCharacter; x: number; ry: string; rz: string; z: number; lift: number }[] = [
    { c: 'coach', x: -78, ry: '28deg', rz: '-7deg', z: 1, lift: 6 },
    { c: 'kevin', x: 78, ry: '-28deg', rz: '7deg', z: 1, lift: 6 },
    { c: 'chad', x: 0, ry: '0deg', rz: '0deg', z: 2, lift: -4 },
  ];
  return (
    <View style={{ width: W, height: W * AURA_CARD_RATIO * S + 20, alignItems: 'center', justifyContent: 'center' }}>
      {cards.map(({ c, x, ry, rz, z, lift }) => (
        <Animated.View
          key={c}
          style={{
            position: 'absolute',
            zIndex: z,
            elevation: z,
            borderRadius: 26,
            boxShadow: '0px 24px 40px -20px rgba(0, 0, 0, 0.8)',
            transform: [
              { perspective: 900 },
              { translateX: x },
              { translateY: float.interpolate({ inputRange: [0, 1], outputRange: [lift, lift - (z === 2 ? 8 : 4)] }) },
              { rotateY: ry },
              { rotateZ: rz },
              { scale: S * (z === 2 ? 1.06 : 0.94) },
            ],
          }}
        >
          <AuraSampleCard character={c} width={W} glare={z === 2 ? 1 : 0} />
        </Animated.View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  note: {
    marginBottom: 10,
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    borderWidth: 1,
    borderBottomWidth: 0,
    overflow: 'hidden',
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginTop: 10 },
  body: { paddingHorizontal: 24 },
  title: { marginTop: 10, letterSpacing: -0.4 },
  desc: { marginTop: 8, lineHeight: 22 },
  list: { marginTop: 18, marginBottom: 20, gap: 11 },
  li: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  check: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  terms: { marginTop: 10, textTransform: 'none', letterSpacing: 0 },
  notNow: { alignSelf: 'center', paddingVertical: 12, paddingHorizontal: 24, marginTop: 2 },
});
