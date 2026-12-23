/**
 * The live coach: a floating AI circle on the workout screen that watches the
 * session and comments as sets are logged ("+2.5 kg on last time 💪"). Tap it
 * for a small chat with every comment and a box to talk back; press and hold
 * (or just drag) to move it, and it snaps to the nearest side.
 *
 * - Everyone gets the instant comments from src/utils/liveCoach.ts (templates
 *   in the "liveCoach" locale keys, no server, no cost).
 * - AI Coach subscribers also get AI-written comments at the big moments (the
 *   start, a PR, a finished exercise; at most MAX_AI_COMMENTS a session) and
 *   the chat (text, voice messages and photos), which knows the workout in progress.
 *   They choose who coaches in Notifications & Crew: RepAI, a character they
 *   unlocked, or a random one each workout.
 *
 * The conversation is kept on the device for the current workout, so it
 * survives leaving the screen. The circle's position and the mute switch are
 * kept across workouts.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  I18nManager,
  KeyboardAvoidingView,
  LayoutChangeEvent,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  TouchableOpacity,
  Vibration,
  View,
  useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAction, useConvexAuth, useQuery } from 'convex/react';
import { ConvexError } from 'convex/values';
import { useTranslation } from 'react-i18next';
import { Bell, BellOff, Mic, X } from 'lucide-react-native';
import { OrbIcon } from './premium/OrbIcon';
import { api } from '../../convex/_generated/api';
import { Typography } from './Typography';
import { Button } from './Button';
import { ChatComposer, type OutgoingMessage } from './ChatComposer';
import { ChatCards, ChatPhotoView, type ChatCard } from './ChatMedia';
import { CrewAvatar } from './CrewAvatar';
import { IconButton } from './IconButton';
import { useTheme } from '../context/ThemeContext';
import { useNotifications } from '../context/NotificationsContext';
import { useWorkout } from '../context/WorkoutContext';
import { useSubscription } from '../context/SubscriptionContext';
import { useUnits } from '../context/UnitsContext';
import { useRestTimer } from '../context/RestTimerContext';
import { toCloudWorkout } from '../services/cloudSync';
import { CREW_INFO, isCrewId, workoutCoachFor, type CrewId } from '../companions/roster';
import { toneColors } from '../theme/tones';
import { chatMediaError, messageRefused } from '../utils/aiErrors';
import { withPhotoNote } from '../utils/chatPhotoNote';
import { generateId } from '../utils/generateId';
import { getExerciseName } from '../constants/exercises';
import { borderRadius, shadows, ThemeColors } from '../theme/colors';
import type { ExerciseLog, TrackingType } from '../types';
import {
  getTracking,
  reactToExerciseAdded,
  reactToLongRest,
  reactToSet,
  reactToStart,
  type CoachFormat,
  type CoachReaction,
} from '../utils/liveCoach';
import { dayTarget, describeTargetForAI, nextTimeTarget, type TargetInput } from '../utils/weightTargets';

const SIZE = 56;
const MARGIN = 10;
/** Press this long to pick the circle up (moving the finger also does). */
const HOLD_MS = 220;
const SESSION_KEY = '@gym_log_live_coach_session';
const PREFS_KEY = '@gym_log_live_coach_prefs';
const MAX_MESSAGES = 120;
/** AI comments per workout, and the least time between two (the AI Coach chat itself isn't limited here). */
const MAX_AI_COMMENTS = 6;
const AI_MIN_GAP_MS = 90_000;
/** Past this, the template line is shown instead of waiting for the AI. */
const AI_TIMEOUT_MS = 9_000;
/** Comment when the rest timer has run this far past its end. */
const REST_NAG_AFTER_S = 90;
const GREET_DELAY_MS = 1200;

interface CoachMessage {
  id: string;
  role: 'coach' | 'user';
  text: string;
  at: number;
  /** Written by the AI (otherwise a template line). */
  ai?: boolean;
  /** An error shown to the user: never sent back to the AI as history. */
  error?: boolean;
  /** Spoken by the user. */
  voice?: boolean;
  /** The user's photo, on this phone, and what the AI saw in it. */
  photo?: string;
  photoNote?: string;
  /** Pictures under the coach's reply. */
  cards?: ChatCard[];
}

interface SessionStore {
  workoutId: string;
  messages: CoachMessage[];
  aiComments: number;
  lastAiAt: number;
  /** Coach messages after this are unread. */
  seenAt: number;
  greeted: boolean;
}

interface Prefs {
  side: 'left' | 'right';
  /** Vertical position as a share of the screen height. */
  yRatio: number;
  muted: boolean;
  /** The crew the user had unlocked last time, for when the phone is offline. */
  unlocked?: string[];
}

const DEFAULT_PREFS: Prefs = { side: 'right', yRatio: 0.62, muted: false };

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      v => { clearTimeout(timer); resolve(v); },
      e => { clearTimeout(timer); reject(e); },
    );
  });
}

const isSubscriptionError = (e: unknown) =>
  e instanceof ConvexError && (e.data as any)?.code === 'AI_SUBSCRIPTION_REQUIRED';

export const LiveCoach = ({ navigation }: { navigation: any }) => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const { currentWorkout, workouts, exercises } = useWorkout();
  const { isAISubscriber, refreshSubscriptionState } = useSubscription();
  const { displayWeight, weightUnit } = useUnits();
  const { remaining: restRemaining } = useRestTimer();
  const liveCommentAction = useAction(api.ai.liveComment);
  const chatAction = useAction(api.ai.liveChat);
  const { crewSettings } = useNotifications();
  const { isAuthenticated } = useConvexAuth();
  const crew = useQuery(api.companions.home, isAISubscriber && isAuthenticated ? {} : 'skip');
  const { width: windowWidth } = useWindowDimensions();

  const [store, setStore] = useState<SessionStore | null>(null);
  const storeRef = useRef<SessionStore | null>(null);
  const prefsRef = useRef<Prefs>(DEFAULT_PREFS);
  const [prefsReady, setPrefsReady] = useState(false);
  const [muted, setMuted] = useState(false);
  const [layout, setLayout] = useState<{ w: number; h: number } | null>(null);
  const layoutRef = useRef<{ w: number; h: number } | null>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  const [speech, setSpeech] = useState<{ id: string; text: string } | null>(null);
  const [thinking, setThinking] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [sending, setSending] = useState(false);

  // Always-current values for callbacks that run later (timers, AI replies, gestures).
  const workoutRef = useRef(currentWorkout);
  workoutRef.current = currentWorkout;
  const chatOpenRef = useRef(chatOpen);
  chatOpenRef.current = chatOpen;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const aiMode = isAISubscriber;
  const aiModeRef = useRef(aiMode);
  aiModeRef.current = aiMode;

  // ── Who's coaching ──
  const [knownUnlocked, setKnownUnlocked] = useState<string[] | undefined>();
  const chosen = crewSettings.workoutCoach;
  // Offline before the crew was ever loaded: trust the choice (the server checks it anyway).
  const unlocked = crew?.unlocked ?? knownUnlocked ?? (isCrewId(chosen) ? [chosen] : []);
  const coachId: CrewId = aiMode && currentWorkout ? workoutCoachFor(crewSettings, unlocked, currentWorkout.id) : 'repai';
  const coachRef = useRef(coachId);
  coachRef.current = coachId;
  const coachName = coachId === 'repai' ? t('liveCoach.title') : t(`crew.characters.${coachId}.name`);
  const tone = toneColors(colors, CREW_INFO[coachId].tone);

  // ── Formatting in the user's units ──
  const fmt = useMemo<CoachFormat>(() => {
    const w = (kg: number) => `${Math.round(displayWeight(kg) * 2) / 2} ${weightUnit}`;
    return {
      weight: w,
      set: (s, tracking) => {
        if (tracking === 'time') return `${s.durationSec ?? 0}s${s.weight > 0 ? ` +${w(s.weight)}` : ''}`;
        return `${s.weight > 0 ? w(s.weight) : 'BW'} × ${s.reps}`;
      },
    };
  }, [displayWeight, weightUnit]);
  const nameOf = useCallback((log: ExerciseLog) => getExerciseName(log.exerciseId, t, log.exerciseName), [t]);

  /** AI Coach, no plan for this exercise: today's AI weight target (the same one the exercise card shows). */
  const aiTargetFor = (log: ExerciseLog, tracking: TrackingType) => {
    if (!aiModeRef.current || log.target) return undefined;
    const w = (kg: number) => `${Math.round(displayWeight(kg) * 2) / 2} ${weightUnit}`;
    const input: TargetInput = {
      exerciseId: log.exerciseId,
      tracking,
      workouts,
      unit: weightUnit === 'lbs' ? 'lbs' : 'kg',
      formatWeight: w,
      custom: exercises.find(e => e.id === log.exerciseId),
    };
    const today = dayTarget(input);
    if (!today) return undefined;
    const set = (kg: number, reps: number, sec?: number) => (sec ? `${sec}s` : `${kg > 0 ? w(kg) : 'BW'} × ${reps}`);
    const next = nextTimeTarget(input, log.sets);
    return { sets: today.sets, today: describeTargetForAI(today, set), ...(next ? { nextTime: describeTargetForAI(next, set) } : {}) };
  };
  const trackingOf = useCallback((log: ExerciseLog): TrackingType => getTracking(log.exerciseId, exercises), [exercises]);

  // ── Stored conversation (this workout) and preferences ──
  const updateStore = useCallback((fn: (s: SessionStore) => SessionStore) => {
    const cur = storeRef.current;
    if (!cur) return;
    const next = fn(cur);
    storeRef.current = next;
    setStore(next);
    AsyncStorage.setItem(SESSION_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  const savePrefs = useCallback((patch: Partial<Prefs>) => {
    prefsRef.current = { ...prefsRef.current, ...patch };
    AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefsRef.current)).catch(() => {});
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(PREFS_KEY);
        if (raw) prefsRef.current = { ...DEFAULT_PREFS, ...JSON.parse(raw) };
      } catch { /* defaults */ }
      setMuted(prefsRef.current.muted);
      setKnownUnlocked(prefsRef.current.unlocked);
      setPrefsReady(true);
    })();
  }, []);

  const unlockedNow = crew?.unlocked.join(',');
  useEffect(() => {
    if (prefsReady && unlockedNow && unlockedNow !== prefsRef.current.unlocked?.join(',')) savePrefs({ unlocked: unlockedNow.split(',') });
  }, [prefsReady, unlockedNow, savePrefs]);

  const seenSets = useRef<Set<string> | null>(null);
  const seenExercises = useRef<Set<string> | null>(null);
  const workoutId = currentWorkout?.id;
  useEffect(() => {
    if (!workoutId) return;
    let cancelled = false;
    seenSets.current = null;
    seenExercises.current = null;
    (async () => {
      let loaded: SessionStore | null = null;
      try {
        const raw = await AsyncStorage.getItem(SESSION_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        if (parsed?.workoutId === workoutId && Array.isArray(parsed.messages)) loaded = parsed;
      } catch { /* start fresh */ }
      if (cancelled) return;
      const s: SessionStore = loaded ?? {
        workoutId,
        messages: [],
        aiComments: 0,
        lastAiAt: 0,
        seenAt: Date.now(),
        greeted: false,
      };
      storeRef.current = s;
      setStore(s);
      if (!loaded) AsyncStorage.setItem(SESSION_KEY, JSON.stringify(s)).catch(() => {});
    })();
    return () => { cancelled = true; };
  }, [workoutId]);
  const storeReady = !!store && store.workoutId === workoutId;

  // ── Messages ──
  const addMessage = useCallback((msg: Omit<CoachMessage, 'id' | 'at'>, announce = false): string => {
    const m: CoachMessage = { id: generateId(), at: Date.now(), ...msg };
    updateStore(s => ({
      ...s,
      messages: [...s.messages, m].slice(-MAX_MESSAGES),
      seenAt: chatOpenRef.current ? m.at : s.seenAt,
    }));
    if (announce && !chatOpenRef.current && !mutedRef.current) setSpeech({ id: m.id, text: m.text });
    return m.id;
  }, [updateStore]);

  const renderReaction = useCallback((r: CoachReaction) => {
    // Alternate between the lines so the coach doesn't repeat itself word for word.
    const variant = ((storeRef.current?.messages.length ?? 0) % 2) + 1;
    let text: string = t(`liveCoach.${r.key}.${variant}`, r.params);
    if (r.next) text += ` ${t(`liveCoach.${r.next.key}`, r.next.params)}`;
    return text;
  }, [t]);

  const say = useCallback(async (r: CoachReaction) => {
    const local = renderReaction(r);
    const s = storeRef.current;
    const w = workoutRef.current;
    const now = Date.now();
    const useAI = aiModeRef.current && r.aiWorthy && !!s && !!w
      && s.aiComments < MAX_AI_COMMENTS && now - s.lastAiAt >= AI_MIN_GAP_MS;
    if (!useAI || !s || !w) {
      addMessage({ role: 'coach', text: local }, true);
      return;
    }
    updateStore(x => ({ ...x, aiComments: x.aiComments + 1, lastAiAt: now }));
    setThinking(true);
    let text = local;
    let ai = false;
    try {
      const recent = s.messages.filter(m => m.role === 'coach' && !m.error).slice(-6).map(m => m.text);
      const reply = await withTimeout(
        liveCommentAction({ event: r.event, activeWorkout: toCloudWorkout(w), recent, language: i18n.language, character: coachRef.current }),
        AI_TIMEOUT_MS,
      );
      if (reply) {
        text = reply;
        ai = true;
      }
    } catch (e) {
      // Limit reached, offline, slow: the template line is fine.
      if (isSubscriptionError(e)) refreshSubscriptionState();
    } finally {
      setThinking(false);
    }
    if (workoutRef.current?.id !== w.id) return;
    addMessage({ role: 'coach', text, ai }, true);
  }, [renderReaction, addMessage, updateStore, liveCommentAction, i18n.language, refreshSubscriptionState]);

  // ── Watch the session: new sets and new exercises ──
  useEffect(() => {
    const w = currentWorkout;
    if (!w || !storeReady) return;
    if (!seenSets.current || !seenExercises.current) {
      // What was there before the coach started watching isn't news.
      seenSets.current = new Set(w.exercises.flatMap(e => e.sets.map(s => s.id)));
      seenExercises.current = new Set(w.exercises.map(e => e.id));
      return;
    }
    let reaction: CoachReaction | null = null;
    for (const log of w.exercises) {
      const name = nameOf(log);
      const tracking = trackingOf(log);
      if (!seenExercises.current.has(log.id)) {
        seenExercises.current.add(log.id);
        if (!reaction) reaction = reactToExerciseAdded(log, name, tracking, workouts, fmt);
      }
      for (const set of log.sets) {
        if (seenSets.current.has(set.id)) continue;
        seenSets.current.add(set.id);
        // A logged set always wins over "exercise added".
        reaction = reactToSet({ log, set, exerciseName: name, tracking, workouts, fmt, aiTarget: aiTargetFor(log, tracking) }) ?? reaction;
      }
    }
    if (reaction) say(reaction);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentWorkout, storeReady]);

  // Greeting when the session opens with nothing logged yet.
  useEffect(() => {
    const s = storeRef.current;
    if (!storeReady || !s || s.greeted || s.messages.length) return;
    if (workoutRef.current?.exercises.some(e => e.sets.length)) {
      updateStore(x => ({ ...x, greeted: true }));
      return;
    }
    const timer = setTimeout(() => {
      const w = workoutRef.current;
      if (!w || storeRef.current?.greeted) return;
      updateStore(x => ({ ...x, greeted: true }));
      say(reactToStart(w, workouts, nameOf, trackingOf, fmt));
    }, GREET_DELAY_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeReady]);

  // Rest well past the timer: one nudge per rest.
  const restNagged = useRef(false);
  useEffect(() => {
    if (restRemaining === null || restRemaining > 0) {
      restNagged.current = false;
      return;
    }
    if (restNagged.current || restRemaining > -REST_NAG_AFTER_S || !storeReady) return;
    restNagged.current = true;
    if (workoutRef.current?.exercises.some(e => e.sets.length)) say(reactToLongRest(-restRemaining));
  }, [restRemaining, storeReady, say]);

  // The bubble fades away on its own.
  useEffect(() => {
    if (!speech) return;
    const ms = Math.min(9000, Math.max(4000, 2500 + speech.text.length * 55));
    const timer = setTimeout(() => setSpeech(null), ms);
    return () => clearTimeout(timer);
  }, [speech]);

  // ── Position and dragging ──
  const pan = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const scale = useRef(new Animated.Value(1)).current;
  const posRef = useRef({ x: 0, y: 0 });

  const clamp = useCallback((x: number, y: number) => {
    const L = layoutRef.current;
    if (!L) return { x, y };
    return {
      x: Math.min(Math.max(MARGIN, x), Math.max(MARGIN, L.w - SIZE - MARGIN)),
      y: Math.min(Math.max(MARGIN, y), Math.max(MARGIN, L.h - SIZE - MARGIN)),
    };
  }, []);

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    layoutRef.current = { w: width, h: height };
    setLayout({ w: width, h: height });
  }, []);

  // Place the circle where it was last left (on the side it snapped to).
  useEffect(() => {
    if (!layout || !prefsReady) return;
    const p = prefsRef.current;
    const pos = clamp(p.side === 'left' ? MARGIN : layout.w - SIZE - MARGIN, p.yRatio * layout.h);
    posRef.current = pos;
    pan.setValue(pos);
    setAnchor(pos);
  }, [layout, prefsReady, clamp, pan]);

  const openChat = useCallback(() => {
    setSpeech(null);
    setChatOpen(true);
    updateStore(s => ({ ...s, seenAt: Date.now() }));
  }, [updateStore]);

  const closeChat = useCallback(() => {
    setChatOpen(false);
    updateStore(s => ({ ...s, seenAt: Date.now() }));
  }, [updateStore]);

  const drag = useRef({ active: false, start: { x: 0, y: 0 }, timer: null as ReturnType<typeof setTimeout> | null });
  // The responder is created once; it reaches the latest callbacks through this ref.
  const gesture = useRef({
    begin: () => {},
    end: (_released: boolean) => {},
  });
  gesture.current.begin = () => {
    if (drag.current.active) return;
    drag.current.active = true;
    Vibration.vibrate(12);
    setDragging(true);
    setSpeech(null);
    Animated.spring(scale, { toValue: 1.15, friction: 5, useNativeDriver: true }).start();
  };
  gesture.current.end = (released: boolean) => {
    const d = drag.current;
    if (d.timer) clearTimeout(d.timer);
    d.timer = null;
    Animated.spring(scale, { toValue: 1, friction: 5, useNativeDriver: true }).start();
    if (d.active) {
      d.active = false;
      setDragging(false);
      const L = layoutRef.current;
      if (!L) return;
      const side: Prefs['side'] = posRef.current.x + SIZE / 2 < L.w / 2 ? 'left' : 'right';
      const pos = clamp(side === 'left' ? MARGIN : L.w - SIZE - MARGIN, posRef.current.y);
      posRef.current = pos;
      setAnchor(pos);
      Animated.spring(pan, { toValue: pos, friction: 7, tension: 60, useNativeDriver: false }).start();
      savePrefs({ side, yRatio: pos.y / L.h });
    } else if (released) {
      openChat();
    }
  };

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => !drag.current.active,
      onPanResponderGrant: () => {
        const d = drag.current;
        d.active = false;
        d.start = { ...posRef.current };
        d.timer = setTimeout(() => gesture.current.begin(), HOLD_MS);
        Animated.spring(scale, { toValue: 0.92, friction: 6, useNativeDriver: true }).start();
      },
      onPanResponderMove: (_, g) => {
        const d = drag.current;
        if (!d.active) {
          if (Math.abs(g.dx) < 8 && Math.abs(g.dy) < 8) return;
          if (d.timer) clearTimeout(d.timer);
          gesture.current.begin();
        }
        const L = layoutRef.current;
        if (!L) return;
        const x = Math.min(Math.max(MARGIN, d.start.x + g.dx), L.w - SIZE - MARGIN);
        const y = Math.min(Math.max(MARGIN, d.start.y + g.dy), L.h - SIZE - MARGIN);
        posRef.current = { x, y };
        pan.setValue({ x, y });
      },
      onPanResponderRelease: () => gesture.current.end(true),
      onPanResponderTerminate: () => gesture.current.end(false),
    }),
  ).current;

  // ── Chat ──
  const errorText = useCallback((e: unknown): string | null => {
    if (isSubscriptionError(e)) {
      refreshSubscriptionState();
      return t('aiChat.subscriptionRequired');
    }
    return chatMediaError(e, t);
  }, [refreshSubscriptionState, t]);

  /** Resolves to false when the server refused the message, so the composer keeps it. */
  const send = useCallback(async ({ text: raw, photo, voice }: OutgoingMessage): Promise<boolean> => {
    const text = raw.trim();
    const w = workoutRef.current;
    if ((!text && !photo) || sending || !aiMode || !w) return false;
    const history = (storeRef.current?.messages ?? [])
      .filter(m => !m.error)
      .slice(-20)
      .map(m => ({ role: m.role === 'user' ? ('user' as const) : ('assistant' as const), content: withPhotoNote(m.text, !!m.photo, m.photoNote) }));
    const sentId = addMessage({ role: 'user', text, ...(voice ? { voice } : {}), ...(photo ? { photo: photo.uri } : {}) });
    setSending(true);
    try {
      const { reply, cards, photoNote } = await chatAction({
        message: text,
        conversationHistory: history,
        activeWorkout: toCloudWorkout(w),
        character: coachRef.current,
        language: i18n.language,
        ...(photo ? { photo: photo.data } : {}),
      });
      if (photoNote) updateStore(s => ({ ...s, messages: s.messages.map(m => (m.id === sentId ? { ...m, photoNote } : m)) }));
      addMessage({ role: 'coach', text: reply, ai: true, ...(cards.length ? { cards } : {}) }, true);
      return true;
    } catch (e) {
      const refused = messageRefused(e);
      // It goes back in the box: don't show it twice.
      if (refused) updateStore(s => ({ ...s, messages: s.messages.filter(m => m.id !== sentId) }));
      addMessage({ role: 'coach', text: errorText(e) ?? t('aiChat.error'), error: true }, true);
      return !refused;
    } finally {
      setSending(false);
    }
  }, [sending, aiMode, addMessage, updateStore, chatAction, errorText, i18n.language, t]);

  const toggleMute = useCallback(() => {
    const next = !mutedRef.current;
    setMuted(next);
    savePrefs({ muted: next });
    if (next) setSpeech(null);
  }, [savePrefs]);

  const openUpgrade = useCallback(() => {
    setChatOpen(false);
    navigation.navigate('Main', { screen: 'AI' });
  }, [navigation]);

  const listRef = useRef<FlatList<CoachMessage>>(null);
  const messages = store?.messages ?? [];
  const unread = store ? messages.filter(m => m.role === 'coach' && m.at > store.seenAt).length : 0;
  const askedAnything = messages.some(m => m.role === 'user');

  if (!currentWorkout) return null;

  // Speech bubble beside the circle, on the side facing the middle of the screen.
  const showBubble = !!anchor && !!layout && !dragging && !chatOpen && !muted && (thinking || !!speech);
  let bubbleStyle: object = {};
  if (anchor && layout) {
    const onLeft = anchor.x + SIZE / 2 < layout.w / 2;
    const maxWidth = Math.min(270, layout.w - SIZE - MARGIN * 2 - 12);
    bubbleStyle = {
      maxWidth,
      ...(onLeft ? { left: anchor.x + SIZE + 8 } : { right: layout.w - anchor.x + 8 }),
      ...(anchor.y < layout.h / 2 ? { top: anchor.y + 6 } : { bottom: layout.h - anchor.y - SIZE + 6 }),
    };
  }

  return (
    <>
      {/* Laid out left-to-right so drag coordinates mean the same in RTL; the text inside keeps the app's direction. */}
      <View style={[StyleSheet.absoluteFill, { direction: 'ltr' }]} pointerEvents="box-none" onLayout={onLayout}>
        {showBubble && (
          <SpeechBubble
            key={thinking ? 'thinking' : speech?.id}
            style={bubbleStyle}
            colors={colors}
            text={thinking ? null : speech?.text ?? null}
            onPress={openChat}
          />
        )}
        {anchor && (
          <Animated.View
            style={[styles.avatarWrap, { transform: pan.getTranslateTransform() }]}
            accessibilityRole="button"
            accessibilityLabel={t('liveCoach.open')}
            accessibilityHint={t('liveCoach.moveHint')}
            {...responder.panHandlers}
          >
            <Animated.View style={{ transform: [{ scale }] }}>
              <CoachAvatar id={coachId} size={SIZE} colors={colors} thinking={thinking} active={!chatOpen} elevated />
              {unread > 0 && !chatOpen && <View style={styles.unreadDot} />}
            </Animated.View>
          </Animated.View>
        )}
      </View>

      <Modal visible={chatOpen} transparent animationType="fade" statusBarTranslucent onRequestClose={closeChat}>
        <KeyboardAvoidingView style={styles.modalRoot} behavior="padding">
          <Pressable style={StyleSheet.absoluteFill} onPress={closeChat}>
            <View style={styles.backdrop} />
          </Pressable>
          <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            {/* Header */}
            <View style={styles.sheetHeader}>
              <CoachAvatar id={coachId} size={36} colors={colors} thinking={thinking || sending} />
              <View style={{ flex: 1, marginHorizontal: 10 }}>
                <Typography variant="h3" numberOfLines={1}>{coachName}</Typography>
                <View style={styles.liveRow}>
                  <View style={[styles.liveDot, muted && { backgroundColor: colors.textMuted }]} />
                  <Typography variant="caption" color={colors.textSecondary} numberOfLines={1}>
                    {muted ? t('liveCoach.mutedHint') : t('liveCoach.watching')}
                  </Typography>
                </View>
              </View>
              <IconButton
                icon={c => (muted ? <BellOff color={c} size={17} /> : <Bell color={c} size={17} />)}
                variant="ghost"
                tone="neutral"
                size={36}
                onPress={toggleMute}
                accessibilityLabel={muted ? t('liveCoach.unmute') : t('liveCoach.mute')}
              />
              <IconButton
                icon={c => <X color={c} size={18} />}
                variant="ghost"
                tone="neutral"
                size={36}
                onPress={closeChat}
                accessibilityLabel={t('common.close')}
              />
            </View>

            {/* Messages */}
            <FlatList
              ref={listRef}
              data={messages}
              keyExtractor={m => m.id}
              style={styles.list}
              contentContainerStyle={styles.listContent}
              onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                <Typography variant="bodySmall" color={colors.textSecondary} align="center" style={{ marginTop: 24 }}>
                  {t('liveCoach.empty')}
                </Typography>
              }
              ListFooterComponent={(thinking || sending) ? (
                <View style={[styles.msg, styles.msgCoach]}>
                  <TypingDots color={colors.textSecondary} />
                </View>
              ) : null}
              renderItem={({ item, index }) => (
                <>
                  <View style={[styles.msg, item.role === 'user' ? styles.msgUser : styles.msgCoach, item.error && styles.msgError]}>
                    {item.photo ? <ChatPhotoView uri={item.photo} /> : null}
                    {item.voice ? <Mic color={colors.onPrimary} size={11} accessibilityLabel={t('chatMedia.voiceMessage')} /> : null}
                    {item.text ? (
                      <Typography variant="bodySmall" color={item.role === 'user' ? colors.onPrimary : colors.text}>
                        {item.text}
                      </Typography>
                    ) : null}
                  </View>
                  {item.cards?.length ? (
                    <View style={styles.cards}>
                      <ChatCards cards={item.cards} width={Math.min(300, windowWidth - 60)} live={index === messages.length - 1} />
                    </View>
                  ) : null}
                </>
              )}
            />

            {/* Talk back (AI Coach) or the offer */}
            {aiMode ? (
              <>
                {!askedAnything && (
                  <View style={styles.suggestions}>
                    {(['suggest1', 'suggest2', 'suggest3'] as const).map(k => (
                      <TouchableOpacity key={k} style={styles.chip} onPress={() => send({ text: t(`liveCoach.${k}`) })} disabled={sending} activeOpacity={0.7}>
                        <Typography variant="caption" color={colors.primary} numberOfLines={1}>{t(`liveCoach.${k}`)}</Typography>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
                <ChatComposer
                  style={styles.composer}
                  placeholder={t('liveCoach.placeholder')}
                  tone={tone}
                  sending={sending}
                  onSend={send}
                  maxLength={1000}
                />
              </>
            ) : (
              <View style={styles.upsell}>
                <View style={{ flex: 1 }}>
                  <Typography variant="bodySmall" bold>{t('liveCoach.upsellTitle')}</Typography>
                  <Typography variant="caption" color={colors.textSecondary} style={{ marginTop: 2 }}>
                    {t('liveCoach.upsellBody')}
                  </Typography>
                </View>
                <Button
                  title={t('liveCoach.upsellCta')}
                  variant="ai"
                  size="small"
                  icon={<OrbIcon size={15} />}
                  onPress={openUpgrade}
                />
              </View>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
};

// ── Pieces ───────────────────────────────────────────────

/** RepAI's orb, or the character who's coaching. The floating one sits on its own disc, so it reads over whatever is behind it. */
const CoachAvatar = ({ id, size, colors, thinking, active, elevated }: { id: CrewId; size: number; colors: ThemeColors; thinking: boolean; active?: boolean; elevated?: boolean }) => (
  <View
    style={[
      { width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' },
      elevated && { backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: colors.border },
      elevated && shadows.glow(colors.secondary),
    ]}
  >
    {id === 'repai'
      ? <OrbIcon size={Math.round(size * (elevated ? 0.78 : 0.9))} thinking={thinking} active={active} />
      : <CrewAvatar id={id} size={elevated ? size - 6 : size} />}
  </View>
);

/** The comment beside the circle; `text` null shows the typing dots. */
const SpeechBubble = ({ text, style, colors, onPress }: { text: string | null; style: object; colors: ThemeColors; onPress: () => void }) => {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(anim, { toValue: 1, friction: 7, tension: 80, useNativeDriver: true }).start();
  }, [anim]);
  return (
    <Animated.View
      style={[
        bubbleStyles.bubble,
        { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
        shadows.medium,
        style,
        { opacity: anim, transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }] },
      ]}
    >
      <Pressable onPress={onPress} style={{ direction: I18nManager.isRTL ? 'rtl' : 'ltr' }}>
        {text === null
          ? <TypingDots color={colors.textSecondary} />
          : <Typography variant="bodySmall" color={colors.text}>{text}</Typography>}
      </Pressable>
    </Animated.View>
  );
};

const TypingDots = ({ color }: { color: string }) => {
  const dots = useRef([0, 1, 2].map(() => new Animated.Value(0.3))).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.stagger(160, dots.map(d => Animated.sequence([
        Animated.timing(d, { toValue: 1, duration: 280, useNativeDriver: true }),
        Animated.timing(d, { toValue: 0.3, duration: 280, useNativeDriver: true }),
      ]))),
    );
    loop.start();
    return () => loop.stop();
  }, [dots]);
  return (
    <View style={{ flexDirection: 'row', gap: 4, paddingVertical: 4 }}>
      {dots.map((d, i) => (
        <Animated.View key={i} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color, opacity: d }} />
      ))}
    </View>
  );
};

const bubbleStyles = StyleSheet.create({
  bubble: {
    position: 'absolute',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 16,
    borderWidth: 1,
  },
});

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    avatarWrap: {
      position: 'absolute',
      left: 0,
      top: 0,
      width: SIZE,
      height: SIZE,
    },
    unreadDot: {
      position: 'absolute',
      top: 1,
      right: 1,
      width: 13,
      height: 13,
      borderRadius: 7,
      backgroundColor: colors.accent,
      borderWidth: 2,
      borderColor: colors.background,
    },
    modalRoot: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    backdrop: {
      flex: 1,
      backgroundColor: colors.overlay,
    },
    sheet: {
      height: '68%',
      backgroundColor: colors.surface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      paddingHorizontal: 14,
      paddingTop: 14,
    },
    sheetHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingBottom: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    liveRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: 2,
    },
    liveDot: {
      width: 7,
      height: 7,
      borderRadius: 4,
      backgroundColor: colors.success,
    },
    list: {
      flex: 1,
    },
    listContent: {
      paddingVertical: 12,
      gap: 8,
    },
    msg: {
      maxWidth: '85%',
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 16,
      gap: 6,
    },
    msgCoach: {
      alignSelf: 'flex-start',
      backgroundColor: colors.surfaceLight,
      borderBottomLeftRadius: 4,
    },
    msgUser: {
      alignSelf: 'flex-end',
      backgroundColor: colors.primary,
      borderBottomRightRadius: 4,
    },
    msgError: {
      backgroundColor: colors.errorSoft,
    },
    suggestions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      marginBottom: 8,
    },
    chip: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: borderRadius.full,
      backgroundColor: colors.primarySoft,
      maxWidth: '100%',
    },
    composer: {
      paddingTop: 2,
    },
    cards: {
      alignSelf: 'flex-start',
      gap: 8,
      marginTop: 6,
    },
    upsell: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 12,
      borderRadius: 16,
      backgroundColor: colors.secondarySoft,
    },
  });
