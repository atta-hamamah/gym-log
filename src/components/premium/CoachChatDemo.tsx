import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Sparkles } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Typography } from '../Typography';
import { useTheme } from '../../context/ThemeContext';
import { BRAND } from './brand';
import { useReducedMotion } from './useReducedMotion';

const SCRIPT: { who: 'you' | 'coach'; key: string; wait: number }[] = [
  { who: 'you', key: 'premium.chat.user', wait: 500 },
  { who: 'coach', key: 'premium.chat.reply', wait: 1300 },
  { who: 'you', key: 'premium.chat.user2', wait: 1600 },
  { who: 'coach', key: 'premium.chat.reply2', wait: 1300 },
];

let gid = 0;

/** The landing page's coach conversation, played back message by message once it starts. */
export const CoachChatDemo: React.FC<{ start: boolean }> = ({ start }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const id = useRef(`cc${++gid}`).current;
  const [shown, setShown] = useState(0);
  const [typing, setTyping] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (reduced) {
      setShown(SCRIPT.length);
      return;
    }
    if (!start || started.current) return;
    started.current = true;
    const timers: ReturnType<typeof setTimeout>[] = [];
    let at = 0;
    SCRIPT.forEach((m, i) => {
      if (m.who === 'coach') {
        timers.push(setTimeout(() => setTyping(true), at + 250));
      }
      at += m.wait;
      timers.push(
        setTimeout(() => {
          setTyping(false);
          setShown(i + 1);
        }, at),
      );
    });
    return () => timers.forEach(clearTimeout);
  }, [start, reduced]);

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={[styles.head, { borderBottomColor: colors.borderLight }]}>
        <View style={styles.avatar}>
          <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
            <Defs>
              <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor={BRAND.sky} />
                <Stop offset="1" stopColor={BRAND.violet} />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill={`url(#${id})`} />
          </Svg>
          <View style={styles.avatarIcon}>
            <Sparkles color={BRAND.ink} size={16} />
          </View>
        </View>
        <View style={{ flex: 1 }}>
          <Typography variant="body" bold>
            {t('premium.chat.coach')}
          </Typography>
          <View style={styles.statusRow}>
            <View style={[styles.online, { backgroundColor: colors.success }]} />
            <Typography variant="caption" color={colors.textMuted} style={styles.status}>
              {t('premium.chat.status')}
            </Typography>
          </View>
        </View>
      </View>

      <View style={styles.thread}>
        {SCRIPT.slice(0, shown).map(m => (
          <Bubble key={m.key} who={m.who} text={t(m.key)} />
        ))}
        {typing && <TypingDots />}
      </View>
    </View>
  );
};

const Bubble: React.FC<{ who: 'you' | 'coach'; text: string }> = ({ who, text }) => {
  const { colors } = useTheme();
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(anim, { toValue: 1, useNativeDriver: true, damping: 15, stiffness: 160 }).start();
  }, [anim]);
  const mine = who === 'you';
  return (
    <Animated.View
      style={[
        styles.bubble,
        mine
          ? { alignSelf: 'flex-end', backgroundColor: BRAND.sky, borderBottomEndRadius: 6 }
          : { alignSelf: 'flex-start', backgroundColor: colors.surfaceLight, borderBottomStartRadius: 6 },
        {
          opacity: anim,
          transform: [
            { translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) },
            { scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) },
          ],
        },
      ]}
    >
      <Typography variant="bodySmall" color={mine ? BRAND.ink : colors.text} style={mine ? styles.mineText : styles.coachText}>
        {text}
      </Typography>
    </Animated.View>
  );
};

const TypingDots: React.FC = () => {
  const { colors } = useTheme();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [v]);
  return (
    <View style={[styles.bubble, styles.typing, { backgroundColor: colors.surfaceLight }]}>
      {[0, 1, 2].map(i => (
        <Animated.View
          key={i}
          style={[
            styles.tdot,
            {
              backgroundColor: colors.textMuted,
              transform: [
                {
                  translateY: v.interpolate({
                    inputRange: [0, 0.2 + i * 0.15, 0.4 + i * 0.15, 1],
                    outputRange: [0, -4, 0, 0],
                  }),
                },
              ],
            },
          ]}
        />
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderRadius: 24, borderWidth: 1, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 14, borderBottomWidth: 1 },
  avatar: { width: 36, height: 36, borderRadius: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  avatarIcon: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 1 },
  online: { width: 6, height: 6, borderRadius: 3 },
  status: { textTransform: 'none', letterSpacing: 0, fontSize: 11.5 },
  thread: { padding: 14, gap: 8, minHeight: 250 },
  bubble: { maxWidth: '84%', borderRadius: 18, paddingHorizontal: 13, paddingVertical: 9 },
  mineText: { fontWeight: '600' },
  coachText: { lineHeight: 19 },
  typing: { alignSelf: 'flex-start', flexDirection: 'row', gap: 4, paddingVertical: 13 },
  tdot: { width: 6, height: 6, borderRadius: 3 },
});
