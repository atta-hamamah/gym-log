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
import { HEART, HUMOR, OPINIONS, WHO, characterHeart, closenessLine, crewBlock, characterVoice } from "../convex/personas";
import { cleanMessage, crewMessagePrompt, crewSystemPrompt } from "../convex/companionPrompt";
import { STORY, STORY_GAP_MS, canTell, mentioned, SECRETS, nextEpisode, secretsOf, storyBlock, storyDue } from "../convex/crewStory";
import { FIXTURES, NOW } from "./fixtures";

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
  assert.equal(normalizeCrewSettings({ level: "loud" as any, quietStart: 99 }).level, "chatty");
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

test("every character has their own humor, flaw, way of caring and use", () => {
  for (const id of CREW) {
    for (const [k, text] of Object.entries(HEART[id])) assert.ok(text.length > 30, `${id}.${k}`);
    assert.ok(characterHeart(id).includes(HEART[id].humor));
  }
  for (const k of ["humor", "flaw", "care", "useful"] as const) {
    assert.equal(new Set(CREW.map((id) => HEART[id][k])).size, CREW.length, `${k} differs for everyone`);
  }
});

test("familiarity grows with the days they've chatted", () => {
  assert.equal(closenessLine(undefined), "");
  assert.equal(new Set([0, 5, 40].map(closenessLine)).size, 3);
});

// ── The crew's story ─────────────────────────────────────

const ALL = [...CREW];

test("every episode is complete: everyone has a side, a tip, a question, and someone to tell it", () => {
  assert.equal(new Set(STORY.map((e) => e.id)).size, STORY.length, "unique ids");
  for (const ep of STORY) {
    for (const id of CREW) assert.ok(ep.takes[id]?.length > 20, `${ep.id}: ${id}'s side`);
    for (const k of ["facts", "recap", "tip", "hook"] as const) assert.ok(ep[k].length > 15, `${ep.id}: ${k}`);
    assert.ok(ep.hook.endsWith("?"), `${ep.id}: the hook is a question`);
    assert.equal(new Set(ep.tellers).size, ep.tellers.length, `${ep.id}: tellers are unique`);
    const who = ep.knows ?? ALL;
    assert.deepEqual([...ep.tellers].sort(), [...who].sort(), `${ep.id}: everyone who knows can tell it`);
    // RepAI is always unlocked and can't be paused, so an episode never gets stuck for lack of a teller.
    assert.ok(who.includes("repai"), `${ep.id}: RepAI can tell it`);
  }
});

test("the mystery is safe: nobody but Kevin gives away the Ghost before he's caught", () => {
  const caught = STORY.findIndex((e) => e.id === "caught");
  assert.ok(caught > 0);
  for (const ep of STORY.slice(0, caught)) {
    assert.ok(ep.takes.kevin.length > 0);
    for (const text of [ep.facts, ep.recap, ep.tip, ep.hook, ...CREW.filter((id) => id !== "kevin").map((id) => ep.takes[id])]) {
      assert.ok(!/Kevin (is|was) (the|their) Ghost|Ghost (is|was) Kevin/i.test(text), `${ep.id}: ${text}`);
    }
  }
  // While it's a secret, the ones who don't know aren't given the facts, even in their own chat.
  for (const id of ["chad", "frank", "zara"] as const) {
    const block = storyBlock(id, caught + 1);
    assert.ok(!block.includes(STORY[caught].facts) && !block.includes(STORY[caught].recap), id);
    assert.ok(block.includes(STORY[caught].takes[id]), id);
    assert.ok(!canTell(STORY[caught], id, []), id);
  }
  // Once the party is told, everyone knows.
  assert.ok(storyBlock("chad", caught + 2).includes(STORY[caught].recap));
});

test("secrets last from the episode that starts them until the one that reveals them", () => {
  const at = (id: string) => STORY.findIndex((e) => e.id === id);
  for (const s of SECRETS) {
    assert.ok(at(s.from) >= 0 && at(s.until) > at(s.from), `${s.who}: ${s.from} → ${s.until}`);
    assert.deepEqual(mentioned(s.text), [], `${s.who}'s secret names nobody`);
    for (let told = 0; told <= STORY.length; told++) {
      const keeping = storyBlock(s.who, told).includes(s.text);
      assert.equal(keeping, told > at(s.from) && told <= at(s.until), `${s.who} after ${told}`);
    }
    // Whoever reveals it isn't told to keep it at the same time.
    assert.ok(!storyBlock(s.who, at(s.until), [], at(s.until)).includes(s.text), s.who);
    assert.ok(storyBlock(s.who, at(s.from), [], at(s.from)).includes(s.text), s.who);
  }
  assert.equal(secretsOf("kevin", 0).length, 0);
  assert.equal(secretsOf("kevin", STORY.length).length, 0);
});

test("characters never spoil an episode the user hasn't heard", () => {
  for (const id of CREW) {
    for (let told = 0; told <= STORY.length; told++) {
      const block = storyBlock(id, told);
      for (const later of STORY.slice(told)) {
        assert.ok(!block.includes(later.facts) && !block.includes(later.recap) && !block.includes(later.takes[id]), `${id} at ${told}: ${later.id}`);
      }
      if (told > 0) assert.ok(block.includes(STORY[told - 1].takes[id]), `${id} knows their side of ${STORY[told - 1].id}`);
    }
  }
});

test("paused characters never come up in the story", () => {
  assert.deepEqual(mentioned("Chad and Maya at the RepAI Gym"), ["chad", "maya"]);
  assert.deepEqual(mentioned("Ask RepAI"), ["repai"]);
  for (const paused of CREW.filter((id) => id !== "repai")) {
    for (let told = 0; told <= STORY.length; told++) {
      const next = nextEpisode(told, ALL.filter((id) => id !== paused), [paused]);
      if (next) {
        assert.notEqual(next.teller, paused);
        assert.ok(!mentioned(STORY[next.index].facts + STORY[next.index].takes[next.teller]).includes(paused));
      }
      for (const me of CREW) if (me !== paused) assert.ok(!mentioned(storyBlock(me, told, [paused])).includes(paused), `${me} at ${told}, ${paused} paused`);
    }
  }
});

test("episodes are told in order, by the best teller the user has met", () => {
  assert.deepEqual(nextEpisode(0, ALL, []), { index: 0, teller: "frank" });
  assert.deepEqual(nextEpisode(0, ["repai", "chad"], []), { index: 0, teller: "chad" });
  assert.deepEqual(nextEpisode(0, ["repai"], []), { index: 0, teller: "repai" });
  assert.equal(nextEpisode(STORY.length, ALL, []), null);
  assert.equal(nextEpisode(0, [], []), null);
  // Someone who doesn't know the secret can't tell it: the story moves on to the next one they can.
  const caught = STORY.findIndex((e) => e.id === "caught");
  assert.deepEqual(nextEpisode(caught, ["chad"], []), { index: caught + 1, teller: "chad" });
});

test("a new episode waits for the gap, and for the user to come back", () => {
  const now = MONDAY;
  const met = ["repai", "chad"];
  assert.equal(storyDue({ now, unlocked: ["repai"], lastActiveAt: now }), false, "starts once they've met someone");
  assert.equal(storyDue({ now, unlocked: met, lastActiveAt: now }), true);
  const at = now - STORY_GAP_MS;
  assert.equal(storyDue({ now, unlocked: met, story: { told: 1, at }, lastActiveAt: at + HOUR }), true);
  assert.equal(storyDue({ now, unlocked: met, story: { told: 1, at: at + HOUR }, lastActiveAt: now }), false, "too soon");
  assert.equal(storyDue({ now, unlocked: met, story: { told: 1, at: at - 5 * DAY }, lastActiveAt: at - 6 * DAY }), false, "hasn't opened the app since");
});

test("the prompts carry the story, and the rules that keep the friendship healthy", () => {
  const { user, data } = FIXTURES[0];
  const base = { user, data, unlocked: ALL, paused: [], language: "en", now: NOW, storyTold: 3, chatDays: 20 };
  for (const character of CREW) {
    const chat = crewSystemPrompt({ ...base, character });
    assert.ok(chat.includes(STORY[2].takes[character]), `${character}: their side of the latest news`);
    assert.ok(chat.includes(HEART[character].humor) && /Never use guilt/.test(chat) && /old friends/.test(chat), character);
    assert.ok(/never romantic/i.test(chat) && /you're an AI character/.test(chat) && /helpline/.test(chat), character);
    const message = crewMessagePrompt({ ...base, character, thread: [], reason: { kind: "story", episode: 3 } });
    for (const part of [STORY[3].facts, STORY[3].takes[character], STORY[3].tip, STORY[3].hook, "No guilt or pressure"]) {
      assert.ok(message.includes(part), `${character}: ${part.slice(0, 40)}`);
    }
  }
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
