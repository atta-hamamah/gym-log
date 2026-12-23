import type { TrackingType, WorkoutSession } from '../types';

export interface ProgressPoint {
  at: number;
  /** kg, reps, seconds or km, depending on how the exercise is tracked. */
  value: number;
}

/** Points on a chart in the chat. */
const MAX_POINTS = 12;

/** The best working set of an exercise in each of its latest workouts, oldest first. */
export function exerciseProgress(workouts: WorkoutSession[], exerciseId: string, tracking: TrackingType): ProgressPoint[] {
  const valueOf = (s: WorkoutSession['exercises'][number]['sets'][number]): number => {
    switch (tracking) {
      case 'reps': return s.reps;
      case 'time': return s.durationSec ?? 0;
      case 'cardio': return s.distance ?? 0;
      default: return s.weight;
    }
  };
  return workouts
    .map(w => {
      const sets = w.exercises.filter(e => e.exerciseId === exerciseId).flatMap(e => e.sets).filter(s => s.type !== 'warmup');
      return { at: w.startTime, value: Math.max(0, ...sets.map(valueOf)) };
    })
    .filter(p => p.value > 0)
    .sort((a, b) => a.at - b.at)
    .slice(-MAX_POINTS);
}
