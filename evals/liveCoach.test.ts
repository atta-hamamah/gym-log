/**
 * Deterministic tests for the live coach on the workout screen (no API key,
 * no device): what it says about a logged set compared with last time
 * (src/utils/liveCoach.ts), and that every language has every line.
 * Run: npm test
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LANGUAGE_CODES } from "../convex/language";
import type { ExerciseLog, Set as WorkoutSet, WorkoutSession } from "../src/types";
import {
  findLastSets,
  reactToExerciseAdded,
  reactToLongRest,
  reactToSet,
  reactToStart,
  type CoachFormat,
} from "../src/utils/liveCoach";

const BENCH = "ex-bench-press";
const fmt: CoachFormat = {
  weight: (kg) => `${kg} kg`,
  set: (s, tracking) => (tracking === "time" ? `${s.durationSec}s` : `${s.weight > 0 ? `${s.weight} kg` : "BW"} × ${s.reps}`),
};

let n = 0;
const set = (weight: number, reps: number, extra: Partial<WorkoutSet> = {}): WorkoutSet =>
  ({ id: `s${++n}`, weight, reps, type: "normal", completed: true, ...extra });

const log = (sets: WorkoutSet[], extra: Partial<ExerciseLog> = {}): ExerciseLog =>
  ({ id: `l${++n}`, exerciseId: BENCH, exerciseName: "Bench Press", sets, ...extra });

const finished = (daysAgo: number, sets: WorkoutSet[]): WorkoutSession => {
  const startTime = Date.UTC(2026, 11, 10) - daysAgo * 86_400_000;
  return { id: `w${++n}`, name: "Push", startTime, endTime: startTime + 3_600_000, exercises: [log(sets)] };
};

/** Last week 80×8, 80×8, 80×7; two weeks ago 90×5 (the PRs: heaviest 90 kg, best est. 1RM 105). */
const HISTORY = [
  finished(7, [set(80, 8), set(80, 8), set(80, 7)]),
  finished(14, [set(90, 5)]),
];

const react = (today: WorkoutSet[], extra: Partial<ExerciseLog> = {}) => {
  const l = log(today, extra);
  return reactToSet({ log: l, set: today[today.length - 1], exerciseName: "Bench Press", tracking: "weight_reps", workouts: HISTORY, fmt });
};

test("compares each set with the same set last time", () => {
  assert.equal(react([set(82.5, 8)])?.key, "set.beatLoad");
  assert.equal(react([set(82.5, 8)])?.params.diff, "2.5 kg");
  assert.equal(react([set(80, 9)])?.key, "set.beatReps");
  assert.equal(react([set(80, 8)])?.key, "set.matched");
  assert.equal(react([set(80, 6)])?.key, "set.below");
  // Set 3 is compared with last time's set 3 (80×7), not set 1.
  assert.equal(react([set(80, 8), set(80, 8), set(80, 7)])?.key, "set.matched");
  // Heavier with fewer reps but a better estimated 1RM: still stronger.
  assert.equal(react([set(85, 7)])?.key, "set.heavier");
  assert.equal(react([set(85, 3)])?.key, "set.below");
});

test("says what to beat on the next set while last time had one", () => {
  assert.deepEqual(react([set(80, 8)])?.next, { key: "next", params: { target: "80 kg × 8" } });
  assert.equal(react([set(80, 8), set(80, 8), set(80, 7)])?.next, undefined);
  assert.equal(react([set(80, 8), set(80, 8), set(80, 7), set(70, 10)])?.key, "set.extra");
});

test("PRs beat everything else and go to the AI", () => {
  const pr = react([set(92.5, 1)]);
  assert.equal(pr?.key, "set.prWeight");
  assert.equal(pr?.params.diff, "2.5 kg");
  assert.equal(pr?.aiWorthy, true);
  assert.match(pr!.event, /NEW PERSONAL RECORD/);
  // 85×8 → est. 1RM 108 beats 90×5 (105): an e1RM PR without a heavier weight.
  assert.equal(react([set(85, 8)])?.key, "set.prE1rm");
});

test("finishing the planned sets sums the exercise up against last time", () => {
  const target = { sets: 3, reps: "8", restSeconds: 120 };
  const up = react([set(82.5, 8), set(82.5, 8), set(80, 7)], { target });
  assert.equal(up?.key, "exercise.up");
  assert.equal(up?.params.pct, 2);
  assert.equal(up?.aiWorthy, true);
  assert.equal(react([set(80, 8), set(80, 8), set(80, 7)], { target })?.key, "exercise.same");
  assert.equal(react([set(70, 8), set(70, 8), set(70, 8)], { target })?.key, "exercise.down");
  // A set past the plan doesn't sum the exercise up again (or spend another AI comment).
  assert.equal(react([set(80, 8), set(80, 8), set(80, 7), set(70, 10)], { target })?.key, "set.extra");
});

test("a new exercise sets the baseline once, then stays quiet", () => {
  const fresh = (sets: WorkoutSet[]) =>
    reactToSet({ log: log(sets, { exerciseId: "ex-db-fly" }), set: sets[sets.length - 1], exerciseName: "Fly", tracking: "weight_reps", workouts: HISTORY, fmt });
  assert.equal(fresh([set(14, 12)])?.key, "set.firstTime");
  assert.equal(fresh([set(14, 12), set(14, 11)]), null);
});

test("warm-ups and cardio don't count", () => {
  const warmup = set(40, 10, { type: "warmup" });
  assert.equal(react([warmup]), null);
  // After a warm-up, the first working set is still compared with set 1.
  assert.equal(react([warmup, set(82.5, 8)])?.key, "set.beatLoad");
  assert.equal(findLastSets(BENCH, [finished(1, [warmup]), ...HISTORY])?.length, 3);
  const cardio = log([set(0, 0, { durationSec: 600 })]);
  assert.equal(reactToSet({ log: cardio, set: cardio.sets[0], exerciseName: "Run", tracking: "cardio", workouts: HISTORY, fmt }), null);
});

test("timed holds compare seconds", () => {
  const plankHistory = [{ ...finished(3, []), exercises: [log([set(0, 0, { durationSec: 60 })], { exerciseId: "plank" })] }];
  const hold = (sec: number) => {
    const l = log([set(0, 0, { durationSec: sec })], { exerciseId: "plank" });
    return reactToSet({ log: l, set: l.sets[0], exerciseName: "Plank", tracking: "time", workouts: plankHistory, fmt });
  };
  assert.equal(hold(75)?.key, "set.beatTime");
  assert.equal(hold(75)?.params.diff, "15s");
  assert.equal(hold(60)?.key, "set.matched");
  assert.equal(hold(45)?.key, "set.below");
});

test("start, exercise added and long rest", () => {
  const today: WorkoutSession = { id: "now", name: "Push", startTime: Date.now(), exercises: [log([])] };
  const start = reactToStart(today, HISTORY, () => "Bench Press", () => "weight_reps", fmt);
  assert.equal(start.key, "start.history");
  assert.equal(start.params.target, "80 kg × 8");
  assert.equal(reactToStart({ ...today, exercises: [] }, HISTORY, () => "", () => "weight_reps", fmt).key, "start.fresh");
  assert.equal(reactToExerciseAdded(log([]), "Bench Press", "weight_reps", HISTORY, fmt)?.params.sets, "80 kg × 8, 80 kg × 8, 80 kg × 7");
  assert.equal(reactToExerciseAdded(log([], { exerciseId: "ex-db-fly" }), "Fly", "weight_reps", HISTORY, fmt), null);
  assert.equal(reactToLongRest(95).params.over, 95);
});

// ── Every language has every line ─────────────────────────

const LANGS = LANGUAGE_CODES;
const locale = (lang: string) => JSON.parse(readFileSync(join(__dirname, "..", "src", "i18n", "locales", `${lang}.json`), "utf8")).liveCoach;
const placeholders = (s: string) => [...s.matchAll(/{{(\w+)}}/g)].map((m) => m[1]).sort();
const leaves = (obj: any, prefix = ""): [string, string][] =>
  Object.entries(obj).flatMap(([k, v]) => (typeof v === "string" ? [[prefix + k, v] as [string, string]] : leaves(v, `${prefix}${k}.`)));

test("every language has every live coach line, with the same placeholders", () => {
  const en = new Map(leaves(locale("en")));
  for (const lang of LANGS) {
    const lines = new Map(leaves(locale(lang)));
    assert.deepEqual([...lines.keys()].sort(), [...en.keys()].sort(), `${lang}: keys differ from English`);
    for (const [key, line] of lines) {
      assert.deepEqual(placeholders(line), placeholders(en.get(key)!), `${lang} liveCoach.${key}: placeholders differ from English`);
    }
  }
});

test("every reaction key exists with two variants", () => {
  const keys = [
    "start.history", "start.fresh",
    "set.prWeight", "set.prE1rm", "set.firstTime", "set.extra", "set.beatLoad", "set.beatReps",
    "set.beatTime", "set.heavier", "set.matched", "set.below",
    "exercise.up", "exercise.down", "exercise.same", "exercise.done", "exercise.added", "rest.over",
  ];
  const en = new Map(leaves(locale("en")));
  for (const k of keys) for (const v of [1, 2]) assert.ok(en.has(`${k}.${v}`), `missing liveCoach.${k}.${v}`);
  assert.ok(en.has("next"));
});

test("an AI weight target counts like a plan: the AI hears it, and next time's, when the exercise is done", () => {
  const today = [set(82.5, 8), set(82.5, 8), set(82.5, 8)];
  const aiTarget = { sets: 3, today: "3 × 82.5 kg × 8 (hit every rep last time)", nextTime: "3 × 85 kg × 8" };
  const mid = reactToSet({ log: log(today.slice(0, 1)), set: today[0], exerciseName: "Bench Press", tracking: "weight_reps", workouts: HISTORY, fmt, aiTarget });
  assert.match(mid!.event, /Today's AI target: 3 × 82.5 kg × 8/);
  const done = reactToSet({ log: log(today), set: today[2], exerciseName: "Bench Press", tracking: "weight_reps", workouts: HISTORY, fmt, aiTarget });
  assert.equal(done?.key, "exercise.up");
  assert.equal(done?.aiWorthy, true);
  assert.match(done!.event, /Next time's target: 3 × 85 kg × 8/);
});
