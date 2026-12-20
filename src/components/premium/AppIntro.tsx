import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StatusBar, StyleSheet, Text, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation } from 'react-i18next';
import { ParticleOrb } from './ParticleOrb';
import { BRAND } from './brand';
import { useReducedMotion } from './useReducedMotion';

const SEEN_KEY = '@repai_intro_seen';

/**
 * The opening moment: on a cold start, scattered points gather into the coach's orb,
 * the RepAI name rises in, and everything fades into the app. It matches the native
 * splash color, so the hand-off is seamless. The very first launch plays a little longer;
 * a tap skips it.
 */
export const AppIntro: React.FC = () => {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const { width } = useWindowDimensions();
  const [done, setDone] = useState(false);
  const [firstLaunch, setFirstLaunch] = useState<boolean | null>(null);
  const fade = useRef(new Animated.Value(1)).current;
  const word = useRef(new Animated.Value(0)).current;
  const tag = useRef(new Animated.Value(0)).current;
  const leaving = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem(SEEN_KEY)
      .then(v => setFirstLaunch(v !== '1'))
      .catch(() => setFirstLaunch(false));
  }, []);

  const finish = () => {
    if (leaving.current) return;
    leaving.current = true;
    Animated.timing(fade, { toValue: 0, duration: 550, easing: Easing.inOut(Easing.quad), useNativeDriver: true }).start(() =>
      setDone(true),
    );
  };

  useEffect(() => {
    if (firstLaunch === null) return;
    if (firstLaunch) AsyncStorage.setItem(SEEN_KEY, '1').catch(() => {});
    if (reduced) {
      word.setValue(1);
      tag.setValue(1);
      const timer = setTimeout(finish, 1200);
      return () => clearTimeout(timer);
    }
    const rise = (v: Animated.Value, delay: number) =>
      Animated.timing(v, { toValue: 1, duration: 650, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    Animated.parallel([rise(word, 900), rise(tag, firstLaunch ? 1250 : 1150)]).start();
    // The orb takes ~1.7 s to gather into a sphere; hold it whole for a beat before leaving.
    const timer = setTimeout(finish, firstLaunch ? 3600 : 2800);
    return () => clearTimeout(timer);
  }, [firstLaunch, reduced]); // eslint-disable-line react-hooks/exhaustive-deps

  if (done) return null;

  const size = Math.round(Math.min(280, width * 0.68));
  const up = (v: Animated.Value) => ({
    opacity: v,
    transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
  });
  const grow = fade.interpolate({ inputRange: [0, 1], outputRange: [1.08, 1] });

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.root, { opacity: fade }]}>
      <StatusBar barStyle="light-content" />
      <Pressable style={styles.center} onPress={finish} accessibilityRole="button" accessibilityLabel="RepAI">
        <Animated.View style={{ transform: [{ scale: grow }] }}>
          {firstLaunch !== null && <ParticleOrb size={size} from="scatter" shape="sphere" bleed={Math.round(size * 0.45)} />}
        </Animated.View>
        <Animated.Text style={[styles.word, up(word)]}>
          Rep<Text style={{ color: BRAND.sky }}>AI</Text>
        </Animated.Text>
        <Animated.Text style={[styles.tag, up(tag)]}>{t('home.subtitle')}</Animated.Text>
      </Pressable>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  root: { backgroundColor: BRAND.ink, zIndex: 1000, elevation: 1000 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 40 },
  word: {
    marginTop: 6,
    color: '#FFFFFF',
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  tag: {
    marginTop: 6,
    color: 'rgba(214, 228, 245, 0.72)',
    fontSize: 15,
    fontWeight: '500',
    textAlign: 'center',
    paddingHorizontal: 32,
  },
});
