/**
 * The live coach on the workout screen: what it says when something happens
 * in the session (a set logged, an exercise finished, a long rest).
 *
 * Pure functions with no React or i18n. They return a reaction: a locale key
 * under "liveCoach" with its parameters, plus a plain-English description of
 * the event. The app shows the localized line straight away for everyone
 * (free, instant). For AI Coach subscribers, the bigger moments
 * (`aiWorthy`) go to the AI with that description, and it writes the line
 * instead.
 *
 * "Last time" = the same exercise in the most recent finished workout, set by
 * set (set 2 today is compared with set 2 last time).
 */
import type { Exercise, ExerciseLog, Set as WorkoutSet, TrackingType, WorkoutSession } from '../types';
import { EXERCISE_BY_ID } from '../constants/exercises';
import { estimate1RM } from './prDetection';

/** Formatting in the user's units, supplied by the app. */
export interface CoachFormat {
  /** A set as the user reads it: "80 kg × 8", "BW × 12", "45s". */
  set: (s: Pick<WorkoutSet, 'weight' | 'reps' | 'durationSec'>, tracking: TrackingType) => string;
  /** A weight difference: "2.5 kg". */
  weight: (kg: number) => string;
}

export interface CoachReaction {
  /** Locale key under "liveCoach" (each has numbered variants: "set.beatLoad.1"...). */
  key: string;
  params: Record<string, string | number>;
  /** Optional second line: what to beat on the next set. */
  next?: { key: string; params: Record<string, string | number> };
  /** A moment worth an AI comment (AI Coach subscribers). */
  aiWorthy: boolean;
  /** The event in plain English, for the AI. */
  event: string;
}

const isWorking = (s: WorkoutSet) => s.type !== 'warmup' && s.completed !== false;

/** How sets of an exercise are logged (custom cardio exercises log time + distance). */
export function getTracking(exerciseId: string, exercises: Exercise[]): TrackingType {
  const known = EXERCISE_BY_ID[exerciseId];
  if (known?.tracking) return known.tracking;
  const custom = exercises.find(e => e.id === exerciseId);
  if (custom?.tracking) return custom.tracking;
  return custom?.category === 'cardio' ? 'cardio' : 'weight_reps';
}

/** Working sets from the most recent finished workout that included this exercise (workouts: newest first). */
export function findLastSets(exerciseId: string, workouts: WorkoutSession[]): WorkoutSet[] | null {
  for (const w of workouts) {
    const log = w.exercises.find(e => e.exerciseId === exerciseId && e.sets.some(s => s.type !== 'warmup'));
    if (log) return log.sets.filter(s => s.type !== 'warmup');
  }
  return null;
}

/** Best heaviest weight and estimated 1RM ever logged for an exercise. */
export function historicBests(exerciseId: string, workouts: WorkoutSession[]): { maxWeight: number; e1rm: number } {
  let maxWeight = 0;
  let e1rm = 0;
  for (const w of workouts) {
    for (const log of w.exercises) {
      if (log.exerciseId !== exerciseId) continue;
      for (const s of log.sets) {
        if (!isWorking(s) || s.weight <= 0 || s.reps <= 0) continue;
        maxWeight = Math.max(maxWeight, s.weight);
        e1rm = Math.max(e1rm, estimate1RM(s.weight, s.reps));
      }
    }
  }
  return { maxWeight, e1rm };
}

const volumeOf = (sets: WorkoutSet[]) => sets.reduce((v, s) => v + (s.weight || 0) * (s.reps || 0), 0);
const round = (n: number) => Math.round(n * 10) / 10;

export interface SetInput {
  log: ExerciseLog;
  /** The set just logged (the last working set of `log`). */
  set: WorkoutSet;
  exerciseName: string;
  tracking: TrackingType;
  /** Finished workouts, newest first (the current one is not among them). */
  workouts: WorkoutSession[];
  fmt: CoachFormat;
  /**
   * AI Coach without a plan: the AI weight target for today (src/utils/weightTargets.ts).
   * Its sets count like a plan's, and the AI hears the target and next time's.
   */
  aiTarget?: { sets: number; today: string; nextTime?: string };
}

/** React to a set that was just logged. Null when there's nothing worth saying. */
export function reactToSet({ log, set, exerciseName, tracking, workouts, fmt, aiTarget }: SetInput): CoachReaction | null {
  if (tracking === 'cardio') return null;
  const working = log.sets.filter(isWorking);
  const index = working.findIndex(s => s.id === set.id);
  if (index < 0) return null;
  const setNo = index + 1;
  const lastSets = findLastSets(log.exerciseId, workouts);
  const before = lastSets?.[index] ?? null;
  const nextLast = lastSets?.[index + 1] ?? null;
  const today = fmt.set(set, tracking);
  const base = { exercise: exerciseName, set: today, setNo };
  const targetLine = aiTarget ? ` Today's AI target: ${aiTarget.today}.` : '';
  const eventHead = `Just logged set ${setNo} of ${exerciseName}: ${today}.${targetLine}`;
  const lastLine = lastSets?.length ? ` Last time: ${lastSets.map(s => fmt.set(s, tracking)).join(', ')}.` : ' No previous sessions of this exercise.';

  // Just logged the last planned set (sets past the plan are compared like any other).
  const plannedSets = log.target?.sets ?? aiTarget?.sets;
  const done = !!plannedSets && working.length === plannedSets;
  // What to beat next: last time's next set, while there is one.
  const next = nextLast && !done ? { key: 'next', params: { target: fmt.set(nextLast, tracking) } } : undefined;

  // 1. Personal record (only once there's history to beat)
  if (tracking !== 'time' && set.weight > 0 && set.reps > 0) {
    const bests = historicBests(log.exerciseId, workouts);
    if (bests.maxWeight > 0 && set.weight > bests.maxWeight) {
      return {
        key: 'set.prWeight',
        params: { ...base, diff: fmt.weight(set.weight - bests.maxWeight) },
        next,
        aiWorthy: true,
        event: `${eventHead} NEW PERSONAL RECORD: heaviest ever (previous best ${fmt.weight(bests.maxWeight)}).${lastLine}`,
      };
    }
    const e1rm = estimate1RM(set.weight, set.reps);
    if (bests.e1rm > 0 && e1rm > bests.e1rm) {
      return {
        key: 'set.prE1rm',
        params: base,
        next,
        aiWorthy: true,
        event: `${eventHead} NEW PERSONAL RECORD: best estimated 1RM ever (${fmt.weight(e1rm)}, was ${fmt.weight(bests.e1rm)}).${lastLine}`,
      };
    }
  }

  // 2. The exercise is done (all planned sets): sum it up against last time
  if (done) {
    const vol = volumeOf(working);
    const lastVol = lastSets ? volumeOf(lastSets) : 0;
    const pct = lastVol > 0 ? Math.round(((vol - lastVol) / lastVol) * 100) : null;
    const key = pct === null || tracking === 'time' ? 'exercise.done' : pct > 0 ? 'exercise.up' : pct < 0 ? 'exercise.down' : 'exercise.same';
    return {
      key,
      params: { ...base, sets: working.length, pct: Math.abs(pct ?? 0) },
      aiWorthy: true,
      event: `Finished all ${working.length} planned sets of ${exerciseName}: ${working.map(s => fmt.set(s, tracking)).join(', ')}.${targetLine}${lastLine}${pct !== null ? ` Volume ${pct >= 0 ? '+' : ''}${pct}% vs last time.` : ''}${aiTarget?.nextTime ? ` Next time's target: ${aiTarget.nextTime}.` : ''}`,
    };
  }

  // 3. First time doing this exercise: today is the baseline
  if (!lastSets?.length) {
    if (index > 0) return null;
    return { key: 'set.firstTime', params: base, aiWorthy: false, event: eventHead + lastLine };
  }
  if (!before) {
    // More sets than last time.
    return { key: 'set.extra', params: base, next, aiWorthy: false, event: eventHead + lastLine };
  }

  // 4. Compared with the same set last time
  const was = fmt.set(before, tracking);
  const params = { ...base, was };
  const event = `${eventHead} Same set last time: ${was}.${lastLine}`;
  if (tracking === 'time') {
    const d = (set.durationSec ?? 0) - (before.durationSec ?? 0);
    if (d > 0) return { key: 'set.beatTime', params: { ...params, diff: `${d}s` }, next, aiWorthy: false, event };
    if (d === 0) return { key: 'set.matched', params, next, aiWorthy: false, event };
    return { key: 'set.below', params, next, aiWorthy: false, event };
  }
  const dw = round(set.weight - before.weight);
  const dr = set.reps - before.reps;
  if (dw > 0 && dr >= 0) return { key: 'set.beatLoad', params: { ...params, diff: fmt.weight(dw) }, next, aiWorthy: false, event };
  if (dw >= 0 && dr > 0) return { key: 'set.beatReps', params: { ...params, diff: dr }, next, aiWorthy: false, event };
  if (dw === 0 && dr === 0) return { key: 'set.matched', params, next, aiWorthy: false, event };
  if (dw > 0 && estimate1RM(set.weight, set.reps) >= estimate1RM(before.weight, before.reps)) {
    return { key: 'set.heavier', params, next, aiWorthy: false, event };
  }
  return { key: 'set.below', params, next, aiWorthy: false, event };
}

/** Greeting when the session opens with nothing logged yet. */
export function reactToStart(
  workout: WorkoutSession,
  workouts: WorkoutSession[],
  nameOf: (log: ExerciseLog) => string,
  trackingOf: (log: ExerciseLog) => TrackingType,
  fmt: CoachFormat,
): CoachReaction {
  const first = workout.exercises[0];
  const lastSets = first ? findLastSets(first.exerciseId, workouts) : null;
  const names = workout.exercises.map(nameOf).join(', ');
  const event = `The user just started a workout ("${workout.name}") and hasn't logged a set yet.${names ? ` Exercises: ${names}.` : ' No exercises added yet.'}`;
  if (first && lastSets?.length) {
    const tracking = trackingOf(first);
    const best = lastSets.reduce((b, s) => (estimate1RM(s.weight, s.reps) > estimate1RM(b.weight, b.reps) ? s : b), lastSets[0]);
    return {
      key: 'start.history',
      params: { exercise: nameOf(first), target: fmt.set(best, tracking) },
      aiWorthy: true,
      event: `${event} Last time on ${nameOf(first)}: ${lastSets.map(s => fmt.set(s, tracking)).join(', ')}.`,
    };
  }
  return { key: 'start.fresh', params: {}, aiWorthy: true, event };
}

/** An exercise was added mid-session: remind them what to beat. Null without history. */
export function reactToExerciseAdded(
  log: ExerciseLog,
  exerciseName: string,
  tracking: TrackingType,
  workouts: WorkoutSession[],
  fmt: CoachFormat,
): CoachReaction | null {
  if (tracking === 'cardio') return null;
  const lastSets = findLastSets(log.exerciseId, workouts);
  if (!lastSets?.length) return null;
  const sets = lastSets.slice(0, 4).map(s => fmt.set(s, tracking)).join(', ');
  return {
    key: 'exercise.added',
    params: { exercise: exerciseName, sets, target: fmt.set(lastSets[0], tracking) },
    aiWorthy: false,
    event: `Added ${exerciseName}. Last time: ${sets}.`,
  };
}

/** Rest ran well past the timer. */
export function reactToLongRest(overSeconds: number): CoachReaction {
  return {
    key: 'rest.over',
    params: { over: Math.round(overSeconds) },
    aiWorthy: false,
    event: `Their rest timer ran out ${Math.round(overSeconds)}s ago and they haven't logged the next set.`,
  };
}
