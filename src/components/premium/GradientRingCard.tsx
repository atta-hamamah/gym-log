import React, { useRef, useState } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Sparkles } from 'lucide-react-native';
import { Typography } from '../Typography';
import { useTheme } from '../../context/ThemeContext';
import { BRAND } from './brand';

let gid = 0;
const RADIUS = 28;

/**
 * The highlighted plan card from repai.shop's pricing section: a thin sky → violet → amber
 * border, a faint tinted fill, a blue glow and an optional "Most powerful" badge.
 */
export const GradientRingCard: React.FC<{
  children: React.ReactNode;
  badge?: string;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
}> = ({ children, badge, style, contentStyle }) => {
  const { colors, isDark } = useTheme();
  const id = useRef(`rc${++gid}`).current;
  const [size, setSize] = useState({ w: 0, h: 0 });

  return (
    <View
      style={[styles.wrap, { boxShadow: isDark ? '0px 30px 70px -30px rgba(79, 184, 255, 0.5)' : '0px 24px 50px -28px rgba(23, 116, 204, 0.35)' }, badge ? styles.withBadge : null, style]}
    >
      <View
        style={styles.card}
        onLayout={e => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      >
        {size.w > 0 && (
          <Svg style={StyleSheet.absoluteFill} width={size.w} height={size.h}>
            <Defs>
              <LinearGradient id={`${id}f`} x1="0.2" y1="0" x2="0.8" y2="1">
                <Stop offset="0" stopColor={BRAND.sky} stopOpacity={isDark ? 0.13 : 0.08} />
                <Stop offset="0.45" stopColor={BRAND.violet} stopOpacity={isDark ? 0.08 : 0.05} />
                <Stop offset="1" stopColor={BRAND.amber} stopOpacity={isDark ? 0.09 : 0.06} />
              </LinearGradient>
              <LinearGradient id={`${id}r`} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor={BRAND.sky} stopOpacity={0.85} />
                <Stop offset="0.4" stopColor={BRAND.violet} stopOpacity={0.45} />
                <Stop offset="1" stopColor={BRAND.amber} stopOpacity={0.75} />
              </LinearGradient>
            </Defs>
            <Rect x={0.75} y={0.75} width={size.w - 1.5} height={size.h - 1.5} rx={RADIUS} fill={colors.surface} />
            <Rect
              x={0.75}
              y={0.75}
              width={size.w - 1.5}
              height={size.h - 1.5}
              rx={RADIUS}
              fill={`url(#${id}f)`}
              stroke={`url(#${id}r)`}
              strokeWidth={1.5}
            />
          </Svg>
        )}
        <View style={[styles.content, contentStyle]}>{children}</View>
      </View>
      {badge ? <GradientBadge label={badge} /> : null}
    </View>
  );
};

/** Small sky → violet pill with a sparkle, e.g. "Most powerful". */
export const GradientBadge: React.FC<{ label: string; style?: StyleProp<ViewStyle> }> = ({ label, style }) => {
  const id = useRef(`bd${++gid}`).current;
  return (
    <View style={[styles.badge, style]}>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={BRAND.sky} />
            <Stop offset="1" stopColor={BRAND.violet} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
      <View style={styles.badgeRow}>
        <Sparkles color={BRAND.ink} size={12} />
        <Typography variant="caption" style={styles.badgeText}>
          {label}
        </Typography>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { borderRadius: RADIUS, width: '100%' },
  withBadge: { marginTop: 12 },
  card: { borderRadius: RADIUS, overflow: 'hidden' },
  content: { padding: 22 },
  badge: {
    position: 'absolute',
    top: -12,
    start: 22,
    borderRadius: 999,
    overflow: 'hidden',
  },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 4 },
  badgeText: { color: BRAND.ink, fontWeight: '700', fontSize: 12, textTransform: 'none', letterSpacing: 0 },
});
