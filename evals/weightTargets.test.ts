/**
 * Deterministic tests for the AI weight targets on the workout screen
 * (src/utils/weightTargets.ts): today's target from history, the next set
 * adjusted from the last one, and next time's target.
 * Run: npm test
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Set as WorkoutSet, WorkoutSession } from "../src/types";
import { dayTarget, nextSetTarget, nextTimeTarget, repGoal, weightSteps, type TargetInput } from "../src/utils/weightTargets";

const BENCH = "ex-bench-press";
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-12-19T12:00:00Z");

let n = 0;
const set = (weight: number, reps: number, extra: Partial<WorkoutSet> = {}): WorkoutSet =>
  ({ id: `s${++n}`, weight, reps, type: "normal", completed: true, ...extra });

/** Workouts newest first: sessions[0] was `gap` days ago, each older one `gap` days before. */
function history(exerciseId: string, sessions: WorkoutSet[][], gap = 3): WorkoutSession[] {
  return sessions.map((sets, i) => {
    const t = NOW - (i + 1) * gap * DAY;
    return { id: `w${i}`, name: "Push", startTime: t - 3600_000, endTime: t, exercises: [{ id: `l${i}`, exerciseId, exerciseName: "x", sets }] };
  });
}

const input = (workouts: WorkoutSession[], extra: Partial<TargetInput> = {}): TargetInput => ({
  exerciseId: BENCH,
  tracking: "weight_reps",
  workouts,
  unit: "kg",
  formatWeight: (kg) => `${kg} kg`,
  now: NOW,
  ...extra,
});

test("rep goal: what most sets hit, else the first set", () => {
  assert.equal(repGoal([8, 8, 8]), 8);
  assert.equal(repGoal([10, 8, 8]), 8);
  assert.equal(repGoal([8, 7, 6]), 8);
  assert.equal(repGoal([8, 8, 6, 6]), 8);
  assert.equal(repGoal([5]), 5);
});

test("weight steps follow the equipment and the unit", () => {
  assert.equal(weightSteps("ex-bench-press", "kg").inc, 2.5);
  assert.equal(weightSteps("ex-db-bench", "kg").inc, 2);
  assert.ok(Math.abs(weightSteps("ex-bench-press", "lbs").inc - 5 * 0.45359237) < 1e-9);
});

test("no history, no target; cardio never gets one", () => {
  assert.equal(dayTarget(input([])), null);
  assert.equal(dayTarget(input(history(BENCH, [[set(80, 8)]]), { tracking: "cardio" })), null);
});

test("every set hit the goal: one step more, same reps and sets", () => {
  const t = dayTarget(input(history(BENCH, [[set(80, 8), set(80, 8), set(80, 8)]])))!;
  assert.deepEqual([t.weight, t.reps, t.sets, t.reason], [82.5, 8, 3, "hitAll"]);
  assert.equal(t.params.weight, "80 kg");
});

test("an extra rep on the first set still counts as hitting the goal", () => {
  const t = dayTarget(input(history(BENCH, [[set(80, 10), set(80, 8), set(80, 8)]])))!;
  assert.deepEqual([t.weight, t.reps, t.reason], [82.5, 8, "hitAll"]);
});

test("RPE: easy sets jump two steps, grinding sets stay put", () => {
  const easy = dayTarget(input(history(BENCH, [[set(80, 8, { rpe: 6 }), set(80, 8, { rpe: 6 })]])))!;
  assert.deepEqual([easy.weight, easy.reason], [85, "easy"]);
  const grind = dayTarget(input(history(BENCH, [[set(80, 8, { rpe: 10 }), set(80, 8, { rpe: 9.5 })]])))!;
  assert.deepEqual([grind.weight, grind.reason], [80, "grind"]);
});

test("missed reps: same weight, every set to the goal", () => {
  const t = dayTarget(input(history(BENCH, [[set(80, 8), set(80, 8), set(80, 6)]])))!;
  assert.deepEqual([t.weight, t.reps, t.sets, t.reason], [80, 8, 3, "match"]);
});

test("stuck for three sessions: a lighter week at 90%", () => {
  const t = dayTarget(input(history(BENCH, [
    [set(50, 6), set(50, 5)],
    [set(50, 6), set(50, 6)],
    [set(50, 6), set(50, 6)],
    [set(50, 6), set(50, 6)],
  ])))!;
  assert.equal(t.reason, "plateau");
  assert.equal(t.weight, 45);
});

test("still improving: no lighter week, even with missed reps", () => {
  const t = dayTarget(input(history(BENCH, [
    [set(52.5, 6), set(52.5, 5)],
    [set(50, 6), set(50, 6)],
    [set(47.5, 6), set(47.5, 6)],
    [set(45, 6), set(45, 6)],
  ])))!;
  assert.equal(t.reason, "match");
  assert.equal(t.weight, 52.5);
});

test("after a lighter session: back up to the working weight", () => {
  const t = dayTarget(input(history(BENCH, [
    [set(45, 10), set(45, 10)],
    [set(50, 6), set(50, 6), set(50, 5)],
  ])))!;
  assert.deepEqual([t.weight, t.reps, t.sets, t.reason], [50, 6, 3, "backUp"]);
});

test("three weeks away: start at 90%", () => {
  const t = dayTarget(input(history(BENCH, [[set(100, 5), set(100, 5)]], 30)))!;
  assert.deepEqual([t.weight, t.reason], [90, "comeback"]);
});

test("bodyweight adds a rep, timed holds add 5 seconds", () => {
  const pull = dayTarget(input(history("ex-pullup", [[set(0, 8), set(0, 8)]]), { exerciseId: "ex-pullup", tracking: "reps" }))!;
  assert.deepEqual([pull.weight, pull.reps, pull.reason], [0, 9, "addRep"]);
  const plank = dayTarget(input(history("ex-plank", [[set(0, 0, { durationSec: 60 }), set(0, 0, { durationSec: 60 })]]), { exerciseId: "ex-plank", tracking: "time" }))!;
  assert.deepEqual([plank.durationSec, plank.reason], [65, "addTime"]);
});

test("next set: up after an easy set, down after a missed one, else the same", () => {
  const t = dayTarget(input(history(BENCH, [[set(80, 8), set(80, 8), set(80, 8)]])))!;
  assert.deepEqual(nextSetTarget(t, [], "weight_reps", BENCH, "kg"), { weight: 82.5, reps: 8, durationSec: undefined, reason: "keep" });
  assert.deepEqual(nextSetTarget(t, [set(82.5, 10)], "weight_reps", BENCH, "kg"), { weight: 85, reps: 8, reason: "easy" });
  assert.deepEqual(nextSetTarget(t, [set(82.5, 8, { rpe: 6 })], "weight_reps", BENCH, "kg"), { weight: 85, reps: 8, reason: "easy" });
  assert.deepEqual(nextSetTarget(t, [set(82.5, 5)], "weight_reps", BENCH, "kg"), { weight: 80, reps: 8, reason: "heavy" });
  assert.deepEqual(nextSetTarget(t, [set(82.5, 8)], "weight_reps", BENCH, "kg"), { weight: 82.5, reps: 8, reason: "keep" });
  // Warm-ups don't count; done after the target's sets.
  assert.equal(nextSetTarget(t, [set(40, 10, { type: "warmup" }), set(82.5, 8), set(82.5, 8), set(82.5, 8)], "weight_reps", BENCH, "kg"), null);
});

test("next time counts today's sets", () => {
  const workouts = history(BENCH, [[set(80, 8), set(80, 8), set(80, 8)]]);
  const next = nextTimeTarget(input(workouts), [set(82.5, 8), set(82.5, 8), set(82.5, 8)])!;
  assert.deepEqual([next.weight, next.reps, next.reason], [85, 8, "hitAll"]);
  const missed = nextTimeTarget(input(workouts), [set(82.5, 8), set(82.5, 7), set(82.5, 6)])!;
  assert.deepEqual([missed.weight, missed.reason], [82.5, "match"]);
});
