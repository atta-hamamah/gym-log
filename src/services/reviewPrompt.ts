/**
 * Asks for a Google Play rating at a good moment: after the 3rd finished workout or
 * a new PR, once the user is back on Home (never on top of the PR celebration).
 * Google shows its own small sheet, and itself limits how often it appears; we also
 * wait at least 120 days between asks.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { track } from './analytics';

const LAST_ASKED_KEY = '@repai_review_asked_at';
const MIN_GAP_MS = 120 * 24 * 60 * 60 * 1000;
const WORKOUTS_BEFORE_ASKING = 3;

let goodMoment: 'third_workout' | 'pr' | null = null;

/** Called when a workout is saved. `workoutNumber` counts this one. */
export function noteFinishedWorkout(workoutNumber: number, prCount: number): void {
  if (prCount > 0) goodMoment = 'pr';
  else if (workoutNumber >= WORKOUTS_BEFORE_ASKING) goodMoment = goodMoment ?? 'third_workout';
}

let asking = false;

/** Called when Home comes into view. Shows the rating sheet if a good moment is waiting. */
export async function maybeAskForReview(): Promise<void> {
  if (!goodMoment || asking || Platform.OS === 'web') return;
  const reason = goodMoment;
  goodMoment = null;
  asking = true;
  try {
    const last = Number(await AsyncStorage.getItem(LAST_ASKED_KEY)) || 0;
    if (Date.now() - last < MIN_GAP_MS) return;
    // Loaded here so screens and tests without the native module never touch it.
    const StoreReview = await import('expo-store-review');
    if (!(await StoreReview.hasAction())) return;
    // A short pause, so the sheet comes after Home has settled.
    await new Promise(resolve => setTimeout(resolve, 900));
    await StoreReview.requestReview();
    await AsyncStorage.setItem(LAST_ASKED_KEY, String(Date.now()));
    track('review_prompt', { reason });
  } catch {
    // A missed rating prompt is never worth an error.
  } finally {
    asking = false;
  }
}
