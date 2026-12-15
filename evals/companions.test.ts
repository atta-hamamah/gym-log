/**
 * Deterministic tests for the crew (no API key, no device): points and
 * unlocks, when characters may message the user, settings defaults, and that
 * every character has a voice in every language, an opinion of every other
 * character, and every app text in every locale.
 * Run: npm test
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LANGUAGE_CODES } from "../convex/language";
import {
  CREW,
  CREW_INFO,
  DEFAULT_CREW_SETTINGS,
  INACTIVE_MS,
  LEVEL_DAILY_CAP,
  MIN_GAP_MS,
  isQuietHour,
  messagingCrew,
  nextOutreachAt,
  nextUnlock,
  normalizeCrewSettings,
  outOfQuietHours,
  pickOutreachKind,
  pickSender,
  pointsFor,
  reminderSender,
  unlockedFor,
  type CrewSettings,
} from "../src/companions/roster";
import { localTime, zonedTime, dateToDay } from "../src/notifications/nudges";
import { HUMOR, OPINIONS, WHO, crewBlock, characterVoice } from "../convex/personas";
import { cleanMessage } from "../convex/companionPrompt";

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
/** Monday 2026-11-02, 00:00 UTC */
const MONDAY = Date.UTC(2026, 10, 2);

const workout = (start: number, minutes = 45) => ({ startTime: start, endTime: start + minutes * MIN });

// ── Points and unlocks ───────────────────────────────────

test("a finished workout is worth 10 points; short or unfinished ones don't count", () => {
  assert.equal(pointsFor([workout(MONDAY + 18 * HOUR)], 0).points, 10);
  assert.equal(pointsFor([workout(MONDAY + 18 * HOUR, 5)], 0).points, 0);
  assert.equal(pointsFor([{ startTime: MONDAY }], 0).points, 0);
});

test("at most two workouts count per day", () => {
  const day = [1, 2, 3, 4].map((h) => workout(MONDAY + h * HOUR));
  assert.equal(pointsFor(day, 0).workouts, 2);
});

test("a week with 3+ workouts earns the consistency bonus once", () => {
  const week = [0, 2, 4].map((d) => workout(MONDAY + d * DAY + 18 * HOUR));
  const p = pointsFor(week, 0);
  assert.equal(p.consistentWeeks, 1);
  assert.equal(p.points, 3 * 10 + 20);
  // Sunday belongs to the same week as the Monday before it; the next Monday starts a new week.
  const split = [workout(MONDAY + 6 * DAY + 10 * HOUR), workout(MONDAY + 7 * DAY + 10 * HOUR), workout(MONDAY + 8 * DAY + 10 * HOUR)];
  assert.equal(pointsFor(split, 0).consistentWeeks, 0);
});

test("chat days add 3 points each", () => {
  assert.equal(pointsFor([], 4).points, 12);
});

test("unlock order: RepAI from the start, Chad after the first workout, then harder each time", () => {
  assert.deepEqual(unlockedFor(0), ["repai"]);
  assert.deepEqual(unlockedFor(10), ["repai", "chad"]);
  const thresholds = CREW.map((id) => CREW_INFO[id].unlockAt);
  for (let i = 1; i < thresholds.length; i++) {
    assert.ok(thresholds[i] > thresholds[i - 1], "each character unlocks later than the one before");
    if (i >= 2) assert.ok(thresholds[i] - thresholds[i - 1] >= thresholds[i - 1] - thresholds[i - 2], "and the gaps grow");
  }
  assert.deepEqual(unlockedFor(100_000), [...CREW]);
});

test("next unlock and progress toward it", () => {
  assert.deepEqual(nextUnlock(0, ["repai"]), { id: "chad", at: 10, from: 0, progress: 0 });
  const n = nextUnlock(45, ["repai", "chad"])!;
  assert.equal(n.id, "maya");
  assert.equal(n.from, 10);
  assert.ok(Math.abs(n.progress - 35 / 70) < 1e-9);
  assert.equal(nextUnlock(5000, [...CREW]), null);
});

// ── Settings ─────────────────────────────────────────────

test("settings fill in defaults and RepAI can't be paused", () => {
  const s = normalizeCrewSettings({ level: "chatty", characters: { repai: { active: false, canMessage: false } } as any });
  assert.equal(s.level, "chatty");
  assert.equal(s.characters.repai.active, true);
  assert.equal(s.characters.repai.canMessage, false);
  assert.equal(s.characters.zara.active, true);
  assert.equal(normalizeCrewSettings({ level: "loud" as any, quietStart: 99 }).level, "balanced");
  assert.equal(normalizeCrewSettings({ quietStart: 99 }).quietStart, 22);
});

test("only unlocked, active characters that may message are used", () => {
  const s = normalizeCrewSettings({ characters: { ...DEFAULT_CREW_SETTINGS.characters, chad: { active: false, canMessage: true }, maya: { active: true, canMessage: false } } });
  assert.deepEqual(messagingCrew(s, ["repai", "chad", "maya", "kevin"]), ["repai", "kevin"]);
});

test("reminder sender: rotates through the crew, or the chosen one, or nobody", () => {
  const s = DEFAULT_CREW_SETTINGS;
  const unlocked = ["repai", "chad"];
  assert.notEqual(reminderSender(s, unlocked, 100), reminderSender(s, unlocked, 101));
  assert.equal(reminderSender({ ...s, reminderFrom: "chad" }, unlocked, 100), "chad");
  assert.equal(reminderSender({ ...s, reminderFrom: "zara" }, unlocked, 100), null); // not unlocked
  assert.equal(reminderSender({ ...s, reminders: false }, unlocked, 100), null);
  assert.equal(reminderSender({ ...s, master: false }, unlocked, 100), null);
});

// ── When the crew may message ────────────────────────────

test("quiet hours, including ranges past midnight", () => {
  assert.ok(isQuietHour(23, 22, 8));
  assert.ok(isQuietHour(3, 22, 8));
  assert.ok(!isQuietHour(8, 22, 8));
  assert.ok(!isQuietHour(21, 22, 8));
  assert.ok(isQuietHour(2, 1, 6));
  assert.ok(!isQuietHour(7, 1, 6));
  assert.ok(!isQuietHour(5, 5, 5));
});

test("a time in quiet hours moves to the morning", () => {
  const s = DEFAULT_CREW_SETTINGS;
  for (const zone of ["UTC", "Africa/Cairo", "Asia/Kolkata", "America/New_York"]) {
    const day = dateToDay(new Date(2026, 10, 3));
    const late = zonedTime(day, 23, zone);
    const moved = outOfQuietHours(late, s, zone, 0);
    assert.deepEqual(localTime(moved, zone), { day: day + 1, hour: 8, minute: 0 }, zone);
    const early = zonedTime(day, 3, zone);
    assert.deepEqual(localTime(outOfQuietHours(early, s, zone, 0), zone), { day, hour: 8, minute: 0 }, zone);
    const noon = zonedTime(day, 12, zone);
    assert.equal(outOfQuietHours(noon, s, zone, 0.5), noon);
  }
});

test("next message: never in quiet hours, keeps the gap, respects the daily cap", () => {
  const zone = "Africa/Cairo";
  const day = dateToDay(new Date(2026, 10, 3));
  for (const level of ["balanced", "chatty"] as const) {
    const settings: CrewSettings = { ...DEFAULT_CREW_SETTINGS, level };
    for (let i = 0; i < 50; i++) {
      const rand = i / 50;
      const now = zonedTime(day, 6 + (i % 18), zone);
      const lastSentAt = now - HOUR;
      const at = nextOutreachAt({ now, settings, timeZone: zone, sentToday: 0, lastSentAt, rand })!;
      assert.ok(at >= lastSentAt + MIN_GAP_MS, "keeps the minimum gap");
      assert.ok(!isQuietHour(localTime(at, zone).hour, settings.quietStart, settings.quietEnd), "not in quiet hours");
      const capped = nextOutreachAt({ now, settings, timeZone: zone, sentToday: LEVEL_DAILY_CAP[level], rand })!;
      assert.ok(localTime(capped, zone).day > localTime(now, zone).day, "cap reached → tomorrow");
    }
  }
});

test("no social messages when quiet, off, or after two weeks away", () => {
  const now = MONDAY + 12 * HOUR;
  const base = { now, timeZone: "UTC", sentToday: 0, rand: 0.3 };
  assert.equal(nextOutreachAt({ ...base, settings: { ...DEFAULT_CREW_SETTINGS, level: "quiet" } }), null);
  assert.equal(nextOutreachAt({ ...base, settings: { ...DEFAULT_CREW_SETTINGS, messages: false } }), null);
  assert.equal(nextOutreachAt({ ...base, settings: { ...DEFAULT_CREW_SETTINGS, master: false } }), null);
  assert.equal(nextOutreachAt({ ...base, settings: DEFAULT_CREW_SETTINGS, lastActiveAt: now - INACTIVE_MS - 1 }), null);
  assert.notEqual(nextOutreachAt({ ...base, settings: DEFAULT_CREW_SETTINGS, lastActiveAt: now - DAY }), null);
});

test("sender: whoever messaged least recently; kinds depend on the crew", () => {
  assert.equal(pickSender(["repai", "chad", "maya"], { repai: 5, chad: 1, maya: 9 }, 0.9), "chad");
  assert.equal(pickSender([], {}, 0.5), null);
  assert.ok(["repai", "chad"].includes(pickSender(["repai", "chad"], {}, 0.99)!));
  for (let i = 0; i < 20; i++) assert.notEqual(pickOutreachKind(i / 20, 1, false), "banter");
  for (let i = 0; i < 20; i++) assert.notEqual(pickOutreachKind(i / 20, 3, false), "followUp");
});

// ── Personalities ────────────────────────────────────────

test("every character has a voice in every language and an opinion of every other character", () => {
  for (const lang of LANGUAGE_CODES) {
    for (const id of CREW) assert.ok(HUMOR[lang].voices[id]?.length > 10, `${lang}.${id}`);
  }
  for (const a of CREW) {
    assert.ok(WHO[a].length > 40, a);
    for (const b of CREW) if (a !== b) assert.ok((OPINIONS[a][b] ?? "").length > 5, `${a} → ${b}`);
  }
});

test("the crew block lists the others, hides paused ones, and marks locked ones", () => {
  const block = crewBlock("chad", ["repai", "chad", "maya"], ["kevin"]);
  assert.ok(block.includes("Maya") && block.includes("RepAI") && block.includes("Zara"));
  assert.ok(!block.includes("Kevin"));
  assert.ok(/hasn't unlocked her yet/.test(block.split("\n").find((l) => l.startsWith("- Zara"))!));
  assert.ok(characterVoice("maya", "ar").includes("عامية مصرية"));
});

test("messages are trimmed, unquoted and capped", () => {
  assert.equal(cleanMessage('  "Hey kid"  '), "Hey kid");
  assert.equal(cleanMessage(""), null);
  assert.equal(cleanMessage(42), null);
  const long = cleanMessage("word ".repeat(200), 100)!;
  assert.ok(long.length <= 100 && long.endsWith("…"));
});

// ── App texts ────────────────────────────────────────────

const load = (lang: string) => JSON.parse(readFileSync(join(__dirname, "../src/i18n/locales", `${lang}.json`), "utf8"));

function keys(obj: any, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([k, v]) => (v && typeof v === "object" ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`]));
}

test("every locale has every crew and notification-settings text", () => {
  const en = load("en");
  assert.ok(en.crew, "en has a crew section");
  const required = keys({ crew: en.crew, notifySettings: en.notifySettings });
  for (const id of CREW) {
    for (const k of ["name", "tagline", "suggestion1", "suggestion2", "suggestion3"]) {
      assert.ok(required.includes(`crew.characters.${id}.${k}`), `en crew.characters.${id}.${k}`);
    }
  }
  for (const lang of LANGUAGE_CODES) {
    const have = new Set(keys(load(lang)));
    const missing = required.filter((k) => !have.has(k));
    assert.deepEqual(missing, [], `${lang} is missing keys`);
  }
});
