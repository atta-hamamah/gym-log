import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Typography } from '../Typography';
import { BRAND } from './brand';
import { useReducedMotion } from './useReducedMotion';

let gid = 0;

/**
 * The landing page's primary button: a bright sky gradient pill with a soft glow,
 * an inner top highlight, a light sweep every few seconds and a springy press.
 */
export const GlowButton: React.FC<{
  title: string;
  onPress: () => void;
  icon?: (color: string) => React.ReactNode;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
}> = ({ title, onPress, icon, loading, disabled, style, accessibilityHint }) => {
  const reduced = useReducedMotion();
  const id = useRef(`gb${++gid}`).current;
  const press = useRef(new Animated.Value(1)).current;
  const sweep = useRef(new Animated.Value(0)).current;
  const [width, setWidth] = useState(0);
  const inactive = disabled || loading;

  useEffect(() => {
    if (reduced || inactive || !width) return;
    sweep.setValue(0);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(1400),
        Animated.timing(sweep, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduced, inactive, width, sweep]);

  const springTo = (v: number) =>
    Animated.spring(press, { toValue: v, useNativeDriver: true, speed: 40, bounciness: v === 1 ? 8 : 0 }).start();

  return (
    <Animated.View style={[styles.glow, inactive && styles.glowOff, { transform: [{ scale: press }] }, style]}>
      <Pressable
        onPress={onPress}
        onPressIn={() => springTo(0.965)}
        onPressOut={() => springTo(1)}
        disabled={inactive}
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ disabled: !!inactive, busy: !!loading }}
        style={styles.pill}
        onLayout={e => setWidth(e.nativeEvent.layout.width)}
      >
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
          <Defs>
            <LinearGradient id={`${id}bg`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={BRAND.skyLight} />
              <Stop offset="0.45" stopColor={BRAND.sky} />
              <Stop offset="1" stopColor={BRAND.skyDeep} />
            </LinearGradient>
            <LinearGradient id={`${id}sh`} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#fff" stopOpacity={0} />
              <Stop offset="0.5" stopColor="#fff" stopOpacity={0.5} />
              <Stop offset="1" stopColor="#fff" stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${id}bg)`} />
        </Svg>
        {width > 0 && !inactive && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.sweep,
              {
                transform: [
                  { translateX: sweep.interpolate({ inputRange: [0, 1], outputRange: [-90, width + 30] }) },
                  { skewX: '-20deg' },
                ],
              },
            ]}
          >
            <Svg width="100%" height="100%">
              <Rect width="100%" height="100%" fill={`url(#${id}sh)`} />
            </Svg>
          </Animated.View>
        )}
        <View style={styles.content}>
          {loading ? (
            <ActivityIndicator color={BRAND.ink} />
          ) : (
            <>
              {icon?.(BRAND.ink)}
              <Typography variant="body" style={styles.label} numberOfLines={1}>
                {title}
              </Typography>
            </>
          )}
        </View>
      </Pressable>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  glow: {
    width: '100%',
    borderRadius: 999,
    boxShadow: '0px 12px 28px -10px rgba(79, 184, 255, 0.75)',
  },
  glowOff: { opacity: 0.7, boxShadow: 'none' },
  pill: {
    height: 56,
    borderRadius: 999,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
    boxShadow: 'inset 0px 1px 0px rgba(255, 255, 255, 0.55)',
  },
  sweep: { position: 'absolute', top: 0, bottom: 0, left: 0, width: 70 },
  content: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 20 },
  label: { color: BRAND.ink, fontSize: 16, fontWeight: '700', letterSpacing: 0.1 },
});
