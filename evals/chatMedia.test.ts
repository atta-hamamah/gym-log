/**
 * Deterministic tests for pictures and voice in the AI chats, and for who
 * coaches the workout (no API key, no device).   Run: npm test
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { CARDS_PROMPT, MAX_CARDS, PHOTO_PROMPT, nameKey, parseReply } from "../convex/chatCards";
import { MAX_PHOTO_BYTES, checkPhoto, checkVoice, m4aSeconds, userTurn } from "../convex/chatMedia";
import { LIVE_CHAT_NOTE } from "../convex/coachChat";
import { liveSystemPrompt } from "../convex/companionPrompt";
import { ANIMATIONS } from "../src/animations";
import { CREW, DEFAULT_CREW_SETTINGS, availableCrew, normalizeCrewSettings, workoutCoachFor } from "../src/companions/roster";
import { EXERCISE_CATALOG } from "../src/constants/exerciseCatalog";
import { withPhotoNote } from "../src/utils/chatPhotoNote";
import { exerciseProgress } from "../src/utils/exerciseProgress";
import { FIXTURES, NOW, e, session } from "./fixtures";

const twoBench = [session(3, "Push", [e("ex-bench-press", "80x8 80x8")]), session(7, "Push", [e("ex-bench-press", "77.5x8")])];

test("markers become cards and never reach the user", () => {
  const r = parseReply("Keep your elbows tucked.\n\n[[show: Barbell Bench Press]]\n[[chart: barbell bench press]]", twoBench);
  assert.equal(r.text, "Keep your elbows tucked.");
  assert.deepEqual(r.cards.map((c) => [c.type, c.exerciseId]), [["exercise", "ex-bench-press"], ["chart", "ex-bench-press"]]);
  assert.equal(r.photoNote, undefined);
});

test("unknown exercises, thin charts and repeats are dropped", () => {
  assert.deepEqual(parseReply("Hi [[show: Moon Press]]", []), { text: "Hi", cards: [] });
  assert.deepEqual(parseReply("Hi [[chart: Barbell Bench Press]]", twoBench.slice(0, 1)).cards, []);
  assert.equal(parseReply("[[show: Deadlift]] [[show: Deadlift]]", []).cards.length, 1);
  const names = EXERCISE_CATALOG.slice(0, 5).map((x) => `[[show: ${x.name}]]`).join("\n");
  assert.equal(parseReply(names, []).cards.length, MAX_CARDS);
});

test("a marker cut off by the length limit doesn't leak", () => {
  assert.equal(parseReply("Nice.\n[[show: Barbell Ben", []).text, "Nice.");
  assert.equal(parseReply("Nice.\n[[photo: a lat pull", []).text, "Nice.");
  assert.equal(parseReply("Rest [90s] and go.", []).text, "Rest [90s] and go.");
});

test("the photo note is kept for later messages, not shown", () => {
  const r = parseReply("That's a lat pulldown.\n[[photo: A lat pulldown\nmachine with a wide bar.]]", []);
  assert.equal(r.text, "That's a lat pulldown.");
  assert.equal(r.photoNote, "A lat pulldown machine with a wide bar.");
  assert.equal(withPhotoNote("what's this?", true, r.photoNote), "[They sent a photo: A lat pulldown machine with a wide bar.] what's this?");
  assert.equal(withPhotoNote("", true), "[They sent a photo]");
  assert.equal(withPhotoNote("hi", false, "x"), "hi");
});

test("every exercise the AI may show has its own name and an animation", () => {
  assert.equal(new Set(EXERCISE_CATALOG.map((x) => nameKey(x.name))).size, EXERCISE_CATALOG.length);
  for (const x of EXERCISE_CATALOG) {
    assert.ok(CARDS_PROMPT.includes(x.name), x.name);
    assert.ok(ANIMATIONS[x.id], `${x.id} has no animation`);
    assert.deepEqual(parseReply(`[[show: ${x.name}]]`, []).cards.map((c) => c.exerciseId), [x.id]);
  }
});

/** The start of an M4A file: "ftyp", then "mvhd" with a length. */
function m4a(seconds: number, version: 0 | 1 = 0): ArrayBuffer {
  const b = Buffer.alloc(200);
  b.write("ftyp", 4, "latin1");
  b.write("mvhd", 60, "latin1");
  b[64] = version;
  if (version === 0) {
    b.writeUInt32BE(1000, 76);
    b.writeUInt32BE(seconds * 1000, 80);
  } else {
    b.writeUInt32BE(1000, 84);
    b.writeBigUInt64BE(BigInt(seconds * 1000), 88);
  }
  return new Uint8Array(b).buffer;
}

test("voice messages: length is read from the file, long or odd ones are refused", () => {
  assert.equal(m4aSeconds(m4a(12)), 12);
  assert.equal(m4aSeconds(m4a(12, 1)), 12);
  assert.equal(m4aSeconds(new Uint8Array(500).buffer), null);
  assert.equal(m4aSeconds(new ArrayBuffer(3)), null);
  checkVoice(m4a(60));
  assert.throws(() => checkVoice(m4a(90)), /VOICE_REJECTED/);
  assert.throws(() => checkVoice(new Uint8Array(500).buffer), /VOICE_REJECTED/);
});

test("photos: only JPEGs of a sane size", () => {
  const jpeg = (size: number) => { const b = new Uint8Array(size); b.set([0xff, 0xd8, 0xff]); return b.buffer; };
  checkPhoto(jpeg(1000));
  assert.throws(() => checkPhoto(new Uint8Array(1000).buffer), /PHOTO_REJECTED/);
  assert.throws(() => checkPhoto(jpeg(MAX_PHOTO_BYTES + 1)), /PHOTO_REJECTED/);
  assert.equal(userTurn("hi").content, "hi");
  assert.equal((userTurn("", "data:x").content as unknown[]).length, 2);
});

test("photo rules: never judge a body or diagnose, whoever answers", () => {
  assert.match(PHOTO_PROMPT, /never rate, compare, criticize or joke/);
  assert.match(PHOTO_PROMPT, /don't diagnose/);
});

test("workout coach: RepAI by default, the chosen one when available, RepAI otherwise", () => {
  assert.equal(DEFAULT_CREW_SETTINGS.workoutCoach, "repai");
  assert.equal(normalizeCrewSettings({}).workoutCoach, "repai");
  assert.equal(normalizeCrewSettings({ workoutCoach: "nobody" as never }).workoutCoach, "repai");
  const chad = normalizeCrewSettings({ workoutCoach: "chad" });
  assert.equal(workoutCoachFor(chad, ["repai", "chad"], "w1"), "chad");
  assert.equal(workoutCoachFor(chad, ["repai"], "w1"), "repai");
  const paused = normalizeCrewSettings({ workoutCoach: "chad", characters: { ...chad.characters, chad: { active: false, canMessage: true } } });
  assert.equal(workoutCoachFor(paused, ["repai", "chad"], "w1"), "repai");
  assert.deepEqual(availableCrew(paused, ["repai", "chad", "maya"]), ["repai", "maya"]);
});

test("random coach: the same for a whole workout, everyone gets their turn", () => {
  const random = normalizeCrewSettings({ workoutCoach: "random" });
  const counts = new Map<string, number>();
  for (let i = 0; i < 3000; i++) {
    const id = `${1766500000000 + i * 86_400_000}`;
    const coach = workoutCoachFor(random, CREW, id);
    assert.equal(coach, workoutCoachFor(random, CREW, id));
    counts.set(coach, (counts.get(coach) ?? 0) + 1);
  }
  for (const id of CREW) assert.ok((counts.get(id) ?? 0) > 350, `${id}: ${counts.get(id)}`);
  assert.equal(workoutCoachFor(random, ["repai"], "x"), "repai");
});

test("a character who coaches the workout gives loads instead of passing it to RepAI", () => {
  const f = FIXTURES[0];
  const p = { character: "chad" as const, user: f.user, data: f.data, unlocked: CREW, paused: [], language: "en", now: NOW };
  const chat = liveSystemPrompt(p, true);
  assert.match(chat, /don't send them to RepAI/);
  assert.ok(chat.endsWith(LIVE_CHAT_NOTE));
  assert.ok(!liveSystemPrompt(p, false).includes("LIVE SESSION CHAT"));
});

test("chart points: best working set per workout, oldest first, at most 12", () => {
  const set = (weight: number, reps: number, type = "normal") => ({ id: "s", weight, reps, type, completed: true });
  const w = (at: number, ...sets: ReturnType<typeof set>[]) => ({ id: `${at}`, name: "", startTime: at, exercises: [{ id: "l", exerciseId: "x", exerciseName: "X", sets }] });
  const points = exerciseProgress([w(3, set(90, 1, "warmup"), set(60, 8), set(65, 6)), w(1, set(50, 10)), w(2)] as never, "x", "weight_reps");
  assert.deepEqual(points, [{ at: 1, value: 50 }, { at: 3, value: 65 }]);
  assert.deepEqual(exerciseProgress([w(1, set(0, 12))] as never, "x", "reps"), [{ at: 1, value: 12 }]);
  assert.equal(exerciseProgress(Array.from({ length: 30 }, (_, i) => w(i + 1, set(i + 1, 5))) as never, "x", "weight_reps").length, 12);
});
