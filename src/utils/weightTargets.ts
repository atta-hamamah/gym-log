/**
 * AI weight targets (AI Coach): what to lift today on each exercise, worked
 * out from the user's own history, then adjusted set by set.
 *
 * Pure functions with no React or i18n, so they run instantly, offline, at
 * no cost, and are tested in evals/weightTargets.test.ts. They return numbers
 * plus a reason: a locale key under "targets.reason" with its parameters.
 *
 * The rules (linear progression with a rep goal):
 *   - Rep goal = the rep count most sets hit last time (or the first set's).
 *   - Every set hit the goal → add one step of weight, same reps (two steps
 *     when the RPE says it was easy; none when it was a grind).
 *   - Missed reps → same weight, aim for the goal on every set.
 *   - Three sessions in a row with no gain in estimated 1RM, and missed reps
 *     again → a lighter week (90%) to reset.
 *   - Last session clearly lighter than the one before (a lighter week, or an
 *     easy day) → back up to the heavier weight.
 *   - Three weeks or more away → start at 90% of last time.
 * Bodyweight exercises add a rep, timed holds add 5 seconds.
 *
 * Weights are in kg, like everything stored; `unit` only decides the step
 * sizes (2.5 kg or 5 lb...) and the rounding.
 */
import type { Set as WorkoutSet, TrackingType, WorkoutSession, Exercise } from '../types';
import { EXERCISE_BY_ID } from '../constants/exercises';
import { estimate1RM } from './prDetection';

export type WeightUnit = 'kg' | 'lbs';

export type TargetReason =
  | 'hitAll'      // every set hit the goal: more weight
  | 'easy'        // every set hit the goal with RPE to spare: a bigger jump
  | 'grind'       // hit the goal, but at RPE 9.5+: same again
  | 'match'       // missed reps: same weight, every set to the goal
  | 'plateau'     // stuck for 3 sessions: a lighter week
  | 'backUp'      // after a lighter session: back to the working weight
  | 'comeback'    // 3+ weeks away: start lighter
  | 'addRep'      // bodyweight: one more rep
  | 'addTime'     // timed hold: 5 more seconds
  | 'holdTime';   // timed hold: missed, same time again

export interface DayTarget {
  /** kg (0 for bodyweight without added load). */
  weight: number;
  reps: number;
  /** Seconds, for timed holds (reps is 0 then). */
  durationSec?: number;
  sets: number;
  reason: TargetReason;
  /** For the reason line, in the user's units: { reps, weight, sessions, days }. */
  params: Record<string, string | number>;
}

export type NextSetReason = 'easy' | 'heavy' | 'keep';

export interface NextSetTarget {
  weight: number;
  reps: number;
  durationSec?: number;
  reason: NextSetReason;
}

const KG_PER_LB = 0.45359237;
const DAY_MS = 24 * 60 * 60 * 1000;
const LOWER_BODY = new Set(['quads', 'glutes', 'hamstrings', 'adductors']);

const isWorking = (s: WorkoutSet) => s.type !== 'warmup' && s.completed !== false;

/** Weight steps for an exercise in kg: how much to add, and what to round to. */
export function weightSteps(exerciseId: string, unit: WeightUnit, custom?: Exercise): { inc: number; round: number } {
  const ex = EXERCISE_BY_ID[exerciseId] ?? custom;
  const eq = ex?.equipment ?? [];
  const lowerCompound = ex?.mechanic === 'compound' && (ex.primaryMuscles ?? []).some(m => LOWER_BODY.has(m));
  const barbell = eq.some(e => e === 'barbell' || e === 'trap_bar' || e === 'smith' || e === 'ez_bar');
  const dumbbell = eq.some(e => e === 'dumbbell' || e === 'kettlebell');
  if (unit === 'lbs') {
    const lb = (inc: number, round: number) => ({ inc: inc * KG_PER_LB, round: round * KG_PER_LB });
    if (lowerCompound && (barbell || eq.includes('machine'))) return lb(10, 5);
    return lb(5, dumbbell ? 2.5 : 5);
  }
  if (lowerCompound && (barbell || eq.includes('machine'))) return { inc: 5, round: 2.5 };
  if (dumbbell) return { inc: 2, round: 1 };
  return { inc: 2.5, round: 1.25 };
}

/** Round a kg weight to the nearest step (steps in kg, possibly whole pounds). */
export const roundTo = (kg: number, step: number) => Math.max(0, Math.round(kg / step) * step);

interface Session {
  time: number;
  sets: WorkoutSet[];
}

/** This exercise's working sets in each finished workout, newest first. */
export function exerciseHistory(exerciseId: string, workouts: WorkoutSession[], max = 8): Session[] {
  const out: Session[] = [];
  for (const w of workouts) {
    for (const log of w.exercises) {
      if (log.exerciseId !== exerciseId) continue;
      const sets = log.sets.filter(isWorking);
      if (sets.length) out.push({ time: w.endTime ?? w.startTime, sets });
      break;
    }
    if (out.length >= max) break;
  }
  return out;
}

/**
 * The rep count most sets hit, or the first set's when no two match. Ties go
 * to the higher count (8,8,6,6 aims for 8: half the sets missed it).
 */
export function repGoal(reps: number[]): number {
  const counts = new Map<number, number>();
  for (const r of reps) counts.set(r, (counts.get(r) ?? 0) + 1);
  let best = 0;
  let bestCount = 1;
  for (const [r, c] of counts) {
    if (c > bestCount || (c === bestCount && c > 1 && r > best)) {
      best = r;
      bestCount = c;
    }
  }
  return bestCount > 1 ? best : reps[0];
}

const topWeight = (sets: WorkoutSet[]) => sets.reduce((m, s) => Math.max(m, s.weight || 0), 0);
const bestE1rm = (sets: WorkoutSet[]) => sets.reduce((m, s) => Math.max(m, s.weight > 0 && s.reps > 0 ? estimate1RM(s.weight, s.reps) : 0), 0);
const avgRpe = (sets: WorkoutSet[]) => {
  const r = sets.map(s => s.rpe).filter((x): x is number => typeof x === 'number' && x > 0);
  return r.length ? r.reduce((a, b) => a + b, 0) / r.length : null;
};
const clampSets = (n: number) => Math.min(6, Math.max(1, n));

export interface TargetInput {
  exerciseId: string;
  tracking: TrackingType;
  /** Finished workouts, newest first (the one in progress is not among them). */
  workouts: WorkoutSession[];
  unit: WeightUnit;
  /** Formats a kg weight for the reason line ("82.5 kg"). */
  formatWeight: (kg: number) => string;
  custom?: Exercise;
  now?: number;
}

/** Today's target for an exercise, or null (no history yet, or cardio). */
export function dayTarget({ exerciseId, tracking, workouts, unit, formatWeight, custom, now = Date.now() }: TargetInput): DayTarget | null {
  if (tracking === 'cardio') return null;
  const history = exerciseHistory(exerciseId, workouts);
  const last = history[0];
  if (!last) return null;

  // Timed holds: +5 seconds once every set reached the goal.
  if (tracking === 'time') {
    const secs = last.sets.map(s => s.durationSec ?? 0).filter(d => d > 0);
    if (!secs.length) return null;
    const goal = repGoal(secs);
    const hit = secs.every(d => d >= goal);
    const durationSec = hit ? goal + 5 : goal;
    return {
      weight: topWeight(last.sets),
      reps: 0,
      durationSec,
      sets: clampSets(secs.length),
      reason: hit ? 'addTime' : 'holdTime',
      params: { reps: `${goal}s`, weight: '' },
    };
  }

  const steps = weightSteps(exerciseId, unit, custom);
  const W = topWeight(last.sets);
  const atTop = last.sets.filter(s => (s.weight || 0) === W && s.reps > 0);
  if (!atTop.length) return null;
  const reps = atTop.map(s => s.reps);
  const goal = repGoal(reps);
  const sets = clampSets(atTop.length);
  const hitAll = reps.every(r => r >= goal);
  const daysAway = (now - last.time) / DAY_MS;

  // Bodyweight (no added load): one more rep once every set hit the goal.
  if (tracking === 'reps' && W === 0) {
    return { weight: 0, reps: hitAll ? goal + 1 : goal, sets, reason: hitAll ? 'addRep' : 'match', params: { reps: goal, weight: '' } };
  }

  const params = (extra: Record<string, string | number> = {}) => ({ reps: goal, weight: formatWeight(W), ...extra });

  // Long break: ease back in.
  if (daysAway >= 21) {
    return { weight: roundTo(W * 0.9, steps.round), reps: goal, sets, reason: 'comeback', params: params({ days: Math.round(daysAway) }) };
  }

  // Last time was clearly lighter than the time before (a lighter week, or an easy day): back up.
  const prev = history[1];
  if (prev) {
    const prevTop = topWeight(prev.sets);
    if (prevTop > 0 && W <= prevTop * 0.93) {
      const prevReps = prev.sets.filter(s => (s.weight || 0) === prevTop && s.reps > 0).map(s => s.reps);
      return {
        weight: prevTop,
        reps: prevReps.length ? repGoal(prevReps) : goal,
        sets: clampSets(prevReps.length || sets),
        reason: 'backUp',
        params: params({ weight: formatWeight(prevTop) }),
      };
    }
  }

  const rpe = avgRpe(atTop);
  if (hitAll) {
    if (rpe !== null && rpe >= 9.5) return { weight: W, reps: goal, sets, reason: 'grind', params: params() };
    const jump = rpe !== null && rpe <= 6.5 ? 2 : 1;
    return { weight: W + jump * steps.inc, reps: goal, sets, reason: jump === 2 ? 'easy' : 'hitAll', params: params() };
  }

  // Missed reps. Stuck for three sessions (no gain in estimated 1RM over the one before them)? A lighter week.
  if (history.length >= 4) {
    const recent = Math.max(...history.slice(0, 3).map(h => bestE1rm(h.sets)));
    const before = bestE1rm(history[3].sets);
    if (before > 0 && recent <= before * 1.005) {
      return { weight: roundTo(W * 0.9, steps.round), reps: goal, sets, reason: 'plateau', params: params({ sessions: 3 }) };
    }
  }
  return { weight: W, reps: goal, sets, reason: 'match', params: params() };
}

/**
 * The next set, from today's target and the sets logged so far: a step up
 * when the last set was easy, a step down when it was too heavy. Null once
 * every target set is done (then `nextTimeTarget` says what comes next time).
 */
export function nextSetTarget(
  target: DayTarget,
  logged: WorkoutSet[],
  tracking: TrackingType,
  exerciseId: string,
  unit: WeightUnit,
  custom?: Exercise,
): NextSetTarget | null {
  const working = logged.filter(isWorking);
  if (working.length >= target.sets) return null;
  const last = working[working.length - 1];
  if (!last) return { weight: target.weight, reps: target.reps, durationSec: target.durationSec, reason: 'keep' };
  if (tracking === 'time' || (tracking === 'reps' && !(last.weight > 0))) {
    return { weight: last.weight || 0, reps: target.reps, durationSec: target.durationSec, reason: 'keep' };
  }
  const { inc } = weightSteps(exerciseId, unit, custom);
  const R = target.reps;
  const rpe = typeof last.rpe === 'number' && last.rpe > 0 ? last.rpe : null;
  const easy = (last.reps >= R + 2 && (rpe === null || rpe <= 8)) || (rpe !== null && rpe <= 6 && last.reps >= R);
  const heavy = last.reps <= R - 2 || (rpe !== null && rpe >= 10 && last.reps < R);
  if (easy) return { weight: last.weight + inc, reps: R, reason: 'easy' };
  if (heavy) return { weight: Math.max(0, last.weight - inc), reps: R, reason: 'heavy' };
  return { weight: last.weight, reps: R, reason: 'keep' };
}

/** What to aim for next time, counting today's sets (for the line shown once the exercise is done). */
export function nextTimeTarget(input: TargetInput, todaySets: WorkoutSet[]): DayTarget | null {
  const sets = todaySets.filter(isWorking);
  if (!sets.length) return null;
  const now = input.now ?? Date.now();
  const today: WorkoutSession = {
    id: '__today__',
    name: '',
    startTime: now,
    endTime: now,
    exercises: [{ id: '__today__', exerciseId: input.exerciseId, exerciseName: '', sets }],
  };
  return dayTarget({ ...input, workouts: [today, ...input.workouts], now });
}

const REASON_FOR_AI: Record<TargetReason, string> = {
  hitAll: 'hit every rep last time, so one step heavier',
  easy: 'last time was easy (low RPE), so two steps heavier',
  grind: 'last time was a grind (RPE 9.5+), so the same weight again',
  match: 'missed reps last time, so the same weight until every set hits the goal',
  plateau: 'no progress for 3 sessions, so a lighter week (90%) to reset',
  backUp: 'last session was lighter, so back to the working weight',
  comeback: 'first session in 3+ weeks, so starting at 90%',
  addRep: 'bodyweight: one more rep than last time',
  addTime: 'timed hold: 5 more seconds than last time',
  holdTime: 'timed hold: same time until every set reaches it',
};

/** Today's target in plain English, for the AI's live comments. */
export function describeTargetForAI(t: DayTarget, set: (weight: number, reps: number, durationSec?: number) => string): string {
  return `${t.sets} × ${set(t.weight, t.reps, t.durationSec)} (${REASON_FOR_AI[t.reason]})`;
}
