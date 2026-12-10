import React, { memo, useMemo, useRef } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Svg, { Defs, Line, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Typography } from '../Typography';
import { useTheme } from '../../context/ThemeContext';
import { BRAND } from './brand';

let gid = 0;

/**
 * The landing page's hero background: soft sky, violet and amber light with a faint grid
 * that fades out from the center. Static, so it costs nothing after the first draw.
 */
export const GlowBackdrop = memo(function GlowBackdrop({
  width,
  height,
  grid = true,
  style,
}: {
  width: number;
  height: number;
  grid?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, isDark } = useTheme();
  const id = useRef(`bk${++gid}`).current;
  const k = isDark ? 1 : 0.55;

  const lines = useMemo(() => {
    if (!grid) return [];
    const step = 32;
    const out: { key: string; x1: number; y1: number; x2: number; y2: number; o: number }[] = [];
    const cx = width / 2;
    const cy = height * 0.42;
    for (let x = (cx % step) - step; x <= width + step; x += step) {
      const o = Math.max(0, 1 - Math.abs(x - cx) / (width * 0.55));
      if (o > 0.02) out.push({ key: `v${x}`, x1: x, y1: 0, x2: x, y2: height, o });
    }
    for (let y = (cy % step) - step; y <= height + step; y += step) {
      const o = Math.max(0, 1 - Math.abs(y - cy) / (height * 0.5));
      if (o > 0.02) out.push({ key: `h${y}`, x1: 0, y1: y, x2: width, y2: y, o });
    }
    return out;
  }, [grid, width, height]);

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { height }, style]}>
      <Svg width={width} height={height}>
        <Defs>
          <RadialGradient id={`${id}s`} cx="18%" cy="12%" r="60%">
            <Stop offset="0" stopColor={BRAND.sky} stopOpacity={0.2 * k} />
            <Stop offset="1" stopColor={BRAND.sky} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={`${id}v`} cx="55%" cy="45%" r="55%">
            <Stop offset="0" stopColor={BRAND.violet} stopOpacity={0.14 * k} />
            <Stop offset="1" stopColor={BRAND.violet} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={`${id}a`} cx="90%" cy="30%" r="50%">
            <Stop offset="0" stopColor={BRAND.amber} stopOpacity={0.12 * k} />
            <Stop offset="1" stopColor={BRAND.amber} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={`${id}fade`} cx="50%" cy="0%" r="100%">
            <Stop offset="0.6" stopColor={colors.background} stopOpacity={0} />
            <Stop offset="1" stopColor={colors.background} stopOpacity={1} />
          </RadialGradient>
        </Defs>
        <Rect width={width} height={height} fill={`url(#${id}s)`} />
        <Rect width={width} height={height} fill={`url(#${id}v)`} />
        <Rect width={width} height={height} fill={`url(#${id}a)`} />
        {lines.map(l => (
          <Line
            key={l.key}
            x1={l.x1}
            y1={l.y1}
            x2={l.x2}
            y2={l.y2}
            stroke={colors.text}
            strokeOpacity={(isDark ? 0.045 : 0.06) * l.o}
            strokeWidth={1}
          />
        ))}
        <Rect width={width} height={height} fill={`url(#${id}fade)`} />
      </Svg>
    </View>
  );
});

/** Small label with a glowing amber dot, like the landing page's section eyebrows. */
export const Eyebrow: React.FC<{ label: string; color?: string; style?: StyleProp<ViewStyle> }> = ({ label, color, style }) => {
  const { colors } = useTheme();
  return (
    <View style={[eyebrowStyles.row, style]}>
      <View style={eyebrowStyles.dot} />
      <Typography variant="caption" color={color ?? colors.textSecondary} style={eyebrowStyles.text}>
        {label}
      </Typography>
    </View>
  );
};

const eyebrowStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: BRAND.amber,
    boxShadow: '0px 0px 10px rgba(255, 169, 77, 0.9)',
  },
  text: { fontSize: 13, fontWeight: '600', textTransform: 'none', letterSpacing: 0.2 },
});
