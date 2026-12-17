import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, StyleProp, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { BadgeCheck, Flame, Sofa } from 'lucide-react-native';
import { OrbIcon } from './OrbIcon';
import { useTranslation } from 'react-i18next';
import { Typography } from '../Typography';
import { useTheme } from '../../context/ThemeContext';
import { AURA_STYLE, AuraCharacter, BRAND } from './brand';
import { useReducedMotion } from './useReducedMotion';

export const AURA_ORDER: AuraCharacter[] = ['coach', 'chad', 'kevin'];
/** Height of a sample Aura card, as a multiple of its width. */
export const AURA_CARD_RATIO = 1.6;
export const AURA_ICON: Record<AuraCharacter, React.ComponentType<{ color?: string; size?: number }>> = { coach: OrbIcon, chad: Flame, kevin: Sofa };

let gid = 0;

/** One sample Aura card, always dark (it is made for stories), as on repai.shop. */
export const AuraSampleCard: React.FC<{
  character: AuraCharacter;
  width: number;
  glare?: Animated.AnimatedInterpolation<number> | number;
}> = ({ character, width, glare = 0 }) => {
  const { t } = useTranslation();
  const id = useRef(`ac${++gid}`).current;
  const st = AURA_STYLE[character];
  const Icon = AURA_ICON[character];
  const height = Math.round(width * AURA_CARD_RATIO);
  const base = `premium.aura.${character}`;

  return (
    <View style={[styles.card, { width, height }]}>
      <Svg style={StyleSheet.absoluteFill} width={width} height={height}>
        <Defs>
          <LinearGradient id={`${id}bg`} x1="0.15" y1="0" x2="0.85" y2="1">
            <Stop offset="0" stopColor={st.stops[0]} />
            <Stop offset="0.55" stopColor={st.stops[1]} />
            <Stop offset="1" stopColor={st.stops[2]} />
          </LinearGradient>
          <RadialGradient id={`${id}gl`} cx="88%" cy="6%" r="70%">
            <Stop offset="0" stopColor={st.accent} stopOpacity={0.42} />
            <Stop offset="1" stopColor={st.accent} stopOpacity={0} />
          </RadialGradient>
          <LinearGradient id={`${id}sh`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#fff" stopOpacity={0.16} />
            <Stop offset="0.45" stopColor="#fff" stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width={width} height={height} fill={`url(#${id}bg)`} />
        <Rect width={width} height={height} fill={`url(#${id}gl)`} />
      </Svg>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: glare }]}>
        <Svg width={width} height={height}>
          <Rect width={width} height={height} fill={`url(#${id}sh)`} />
        </Svg>
      </Animated.View>

      <View style={styles.body}>
        <View style={styles.head}>
          <View style={[styles.iconWrap, { backgroundColor: st.accent + '26' }]}>
            <Icon color={st.accent} size={15} />
          </View>
          <Typography style={styles.name} numberOfLines={1}>
            {t(`${base}.name`)}
          </Typography>
          <Typography style={styles.vibe} numberOfLines={1}>
            · {t(`${base}.vibe`)}
          </Typography>
        </View>
        <Typography style={[styles.kicker, { color: st.accent }]}>{t('aura.todaysAura')}</Typography>
        <Typography style={styles.title} numberOfLines={2}>
          {t(`${base}.title`)}
        </Typography>
        <View style={[styles.chip, { backgroundColor: st.accent + '1F', borderColor: st.accent + '45' }]}>
          <Typography style={[styles.chipText, { color: st.accent }]} numberOfLines={1}>
            {t(`${base}.comparison`)}
          </Typography>
        </View>
        <Typography style={styles.text} numberOfLines={3}>
          {t(`${base}.text`)}
        </Typography>
        <View style={{ flex: 1 }} />
        <View style={styles.stats}>
          {(['volume', 'sets', 'time'] as const).map(k => (
            <View key={k} style={[styles.stat, k === 'volume' && styles.statWide]}>
              <Typography style={styles.statValue} numberOfLines={1}>
                {t(`premium.aura.values.${k}`)}
              </Typography>
              <Typography style={styles.statLabel} numberOfLines={1}>
                {t(`premium.aura.stats.${k}`)}
              </Typography>
            </View>
          ))}
        </View>
        <View style={styles.footer}>
          <View style={styles.verified}>
            <BadgeCheck color={st.accent} size={13} />
            <Typography style={styles.verifiedText} numberOfLines={1}>
              {t('aura.verifiedBy')}
            </Typography>
          </View>
          <Typography style={styles.brand}>
            Rep<Text style={{ color: BRAND.sky }}>AI</Text>
          </Typography>
        </View>
      </View>
    </View>
  );
};

const wrap = (v: number) => ((v % 3) + 3) % 3;

/**
 * The three Aura characters in a 3D cover-flow: auto-plays, follows the finger, and
 * every transform runs on the native thread.
 */
export const AuraCarousel3D: React.FC<{ cardWidth: number; active?: boolean; style?: StyleProp<ViewStyle> }> = ({
  cardWidth,
  active = true,
  style,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const pos = useRef(new Animated.Value(0)).current;
  const target = useRef(0);
  const [sel, setSel] = useState(0);
  const [auto, setAuto] = useState(true);
  const cardHeight = Math.round(cardWidth * AURA_CARD_RATIO);

  // The card drawn on top switches halfway through a move, not when it starts.
  const [front, setFront] = useState(0);
  const frontRef = useRef(0);
  useEffect(() => {
    const listener = pos.addListener(({ value }) => {
      const f = wrap(Math.round(value));
      if (f !== frontRef.current) {
        frontRef.current = f;
        setFront(f);
      }
    });
    return () => pos.removeListener(listener);
  }, [pos]);

  const goTo = (next: number) => {
    target.current = next;
    setSel(wrap(next));
    Animated.spring(pos, { toValue: next, useNativeDriver: true, damping: 17, stiffness: 120, mass: 1 }).start();
  };

  useEffect(() => {
    if (!auto || !active || reduced) return;
    const timer = setInterval(() => goTo(target.current + 1), 4200);
    return () => clearInterval(timer);
    // goTo only touches refs and stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, active, reduced]);

  const choose = (i: number) => {
    setAuto(false);
    let d = i - wrap(target.current);
    if (d > 1) d -= 3;
    if (d < -1) d += 3;
    if (d !== 0) goTo(target.current + d);
  };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          setAuto(false);
          pos.stopAnimation();
        },
        onPanResponderMove: (_, g) => {
          pos.setValue(target.current - g.dx / (cardWidth * 0.75));
        },
        onPanResponderRelease: (_, g) => {
          const swipe = g.dx < -30 || g.vx < -0.4 ? 1 : g.dx > 30 || g.vx > 0.4 ? -1 : 0;
          goTo(target.current + swipe);
        },
        onPanResponderTerminate: () => goTo(target.current),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cardWidth],
  );

  const W = cardWidth;
  // Native animated nodes for each card, built once (not on every render).
  const nodes = useMemo(() => {
    const input = [-1.5, -1, 0, 1, 1.5];
    return AURA_ORDER.map((_, i) => {
      const rel = Animated.add(Animated.modulo(Animated.add(Animated.multiply(pos, -1), i + 1.5), 3), -1.5);
      return {
        opacity: rel.interpolate({ inputRange: input, outputRange: [0, 0.5, 1, 0.5, 0] }),
        translateX: rel.interpolate({ inputRange: input, outputRange: [-W * 1.05, -W * 0.6, 0, W * 0.6, W * 1.05] }),
        rotateY: rel.interpolate({ inputRange: input, outputRange: ['52deg', '34deg', '0deg', '-34deg', '-52deg'] }),
        scale: rel.interpolate({ inputRange: input, outputRange: [0.72, 0.83, 1, 0.83, 0.72] }),
        glare: rel.interpolate({ inputRange: input, outputRange: [0, 0, 1, 0, 0] }),
      };
    });
  }, [pos, W]);

  return (
    <View style={style}>
      <View style={styles.chips}>
        {AURA_ORDER.map((c, i) => {
          const Icon = AURA_ICON[c];
          const on = sel === i;
          return (
            <TouchableOpacity
              key={c}
              onPress={() => choose(i)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={[
                styles.chipBtn,
                { borderColor: on ? colors.border : 'transparent', backgroundColor: on ? colors.surfaceLight : 'transparent' },
              ]}
            >
              <Icon color={AURA_STYLE[c].accent} size={14} />
              <Typography variant="bodySmall" bold color={on ? colors.text : colors.textSecondary}>
                {t(`premium.aura.${c}.name`)}
              </Typography>
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={{ height: cardHeight + 24 }} {...pan.panHandlers}>
        {AURA_ORDER.map((c, i) => {
          const n = nodes[i];
          const onTop = i === front;
          return (
            <Animated.View
              key={c}
              style={[
                styles.slot,
                {
                  width: W,
                  marginLeft: -W / 2,
                  zIndex: onTop ? 3 : 1,
                  elevation: onTop ? 3 : 1,
                  opacity: n.opacity,
                  transform: [{ perspective: 1100 }, { translateX: n.translateX }, { rotateY: n.rotateY }, { scale: n.scale }],
                },
              ]}
            >
              <Pressable onPress={() => choose(i)} accessibilityRole="button" accessibilityLabel={t(`premium.aura.${c}.title`)}>
                <AuraSampleCard character={c} width={W} glare={n.glare} />
              </Pressable>
            </Animated.View>
          );
        })}
      </View>

      <View style={styles.dots}>
        {AURA_ORDER.map((c, i) => (
          <View
            key={c}
            style={[
              styles.dot,
              { backgroundColor: sel === i ? AURA_STYLE[c].accent : colors.border, width: sel === i ? 18 : 6 },
            ]}
          />
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 26,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
  },
  body: { flex: 1, padding: 18 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  iconWrap: { width: 28, height: 28, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  name: { color: '#fff', fontSize: 14, fontWeight: '700', flexShrink: 1 },
  vibe: { color: 'rgba(255,255,255,0.55)', fontSize: 12, flexShrink: 1 },
  kicker: { marginTop: 14, fontSize: 10.5, fontWeight: '700', letterSpacing: 1.4 },
  title: { marginTop: 6, color: '#fff', fontSize: 21, fontWeight: '800', lineHeight: 26, letterSpacing: -0.3 },
  chip: { marginTop: 10, alignSelf: 'flex-start', borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { fontSize: 11.5, fontWeight: '600' },
  text: { marginTop: 10, color: 'rgba(255,255,255,0.8)', fontSize: 13, lineHeight: 19 },
  stats: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.1)',
    paddingTop: 10,
  },
  stat: { flex: 1, paddingEnd: 6 },
  statWide: { flex: 1.6 },
  statValue: { color: '#fff', fontSize: 14, fontWeight: '800' },
  statLabel: { color: 'rgba(255,255,255,0.5)', fontSize: 10, marginTop: 1 },
  footer: { marginTop: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  verified: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
  verifiedText: { color: 'rgba(255,255,255,0.6)', fontSize: 11 },
  brand: { color: '#fff', fontSize: 14, fontWeight: '800', letterSpacing: -0.2 },
  chips: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 14 },
  chipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  slot: {
    position: 'absolute',
    top: 8,
    left: '50%',
    borderRadius: 26,
    boxShadow: '0px 28px 50px -24px rgba(0, 0, 0, 0.75)',
  },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 4 },
  dot: { height: 6, borderRadius: 3 },
});
