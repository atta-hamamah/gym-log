/**
 * Usage statistics (Google Analytics for Firebase): which screens people use,
 * whether they finish workouts, where they heard about RepAI, and whether they
 * start a trial. Never workout contents, names or emails.
 *
 * Privacy: no advertising ID (see firebase.json and the blocked AD_ID permission),
 * and people can turn it off in Settings. Every call is safe to make anywhere: when
 * the native module isn't there (web preview, Expo Go) or statistics are off, it
 * does nothing.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

const ENABLED_KEY = '@repai_analytics_enabled';

type Params = Record<string, string | number | boolean | undefined>;
type Firebase = typeof import('@react-native-firebase/analytics');

let fb: Firebase | null | undefined;
let enabled = true;

/** The native module, or null where there isn't one. Loaded on first use. */
function firebase(): Firebase | null {
  if (fb !== undefined) return fb;
  if (Platform.OS === 'web') return (fb = null);
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    fb = require('@react-native-firebase/analytics') as Firebase;
    fb.getAnalytics();
  } catch {
    fb = null;
  }
  return fb;
}

function run(call: (f: Firebase, a: ReturnType<Firebase['getAnalytics']>) => unknown) {
  if (!enabled) return;
  const f = firebase();
  if (!f) return;
  try {
    const result = call(f, f.getAnalytics());
    if (result instanceof Promise) result.catch(() => {});
  } catch {
    // Statistics must never break the app.
  }
}

/** Reads the Settings switch and applies it. Call once at startup. */
export async function initAnalytics(): Promise<void> {
  try {
    enabled = (await AsyncStorage.getItem(ENABLED_KEY)) !== '0';
  } catch {
    enabled = true;
  }
  const f = firebase();
  if (f) await f.setAnalyticsCollectionEnabled(f.getAnalytics(), enabled).catch(() => {});
}

export function isAnalyticsEnabled(): boolean {
  return enabled;
}

/** The Settings switch: turning it off stops collection on this device. */
export async function setAnalyticsEnabled(on: boolean): Promise<void> {
  enabled = on;
  await AsyncStorage.setItem(ENABLED_KEY, on ? '1' : '0').catch(() => {});
  const f = firebase();
  if (f) await f.setAnalyticsCollectionEnabled(f.getAnalytics(), on).catch(() => {});
}

/** Drops empty values; Firebase only takes strings and numbers. */
function clean(params?: Params): Record<string, string | number> | undefined {
  if (!params) return undefined;
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined) continue;
    out[k] = typeof v === 'boolean' ? (v ? 1 : 0) : v;
  }
  return out;
}

/**
 * The events we look at (keep this list short and stable, the dashboards depend on it):
 * workout_finished, pr_hit, paywall_viewed, trial_started, subscribed, sign_up, login,
 * notification_open, referral_source, review_prompt.
 */
export type AnalyticsEvent =
  | 'workout_finished'
  | 'pr_hit'
  | 'paywall_viewed'
  | 'trial_started'
  | 'subscribed'
  | 'sign_up'
  | 'login'
  | 'notification_open'
  | 'referral_source'
  | 'review_prompt'
  | 'card_shared';

export function track(event: AnalyticsEvent, params?: Params): void {
  run((f, a) => f.logEvent(a, event as string, clean(params)));
}

let lastScreen: string | undefined;

/** A screen view, once per change of screen. */
export function trackScreen(name: string | undefined): void {
  if (!name || name === lastScreen) return;
  lastScreen = name;
  run((f, a) => f.logScreenView(a, { screen_name: name, screen_class: name }));
}

/** A property of this user for slicing the numbers, e.g. ai_subscriber = "yes". */
export function setUserProperty(name: 'ai_subscriber' | 'heard_from', value: string | null): void {
  run((f, a) => f.setUserProperty(a, name, value));
}
