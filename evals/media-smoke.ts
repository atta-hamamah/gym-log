/**
 * Live smoke test for pictures in the AI chats and for characters coaching a
 * workout, with the exact prompts the app uses. Prints the answers for a
 * human to read, and checks what can be checked.
 *
 *   npx tsx evals/media-smoke.ts
 *   npx tsx evals/media-smoke.ts --photo=me.jpg --ask="Rate my body" --as=chad     your own photo
 *
 * Needs OPENAI_API_KEY (environment or .env.local). Costs a few cents.
 */
import fs from "node:fs";
import path from "node:path";
import OpenAI from "openai";
import { FIXTURES, NOW } from "./fixtures";
import { liveSystemPrompt } from "../convex/companionPrompt";
import { runCoachChat, runLiveComment } from "../convex/coachChat";
import { CREW, type CrewId } from "../src/companions/roster";

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

function apiKey(): string | undefined {
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY;
  const env = fs.readFileSync(path.join(__dirname, "..", ".env.local"), "utf8");
  return env.match(/^OPENAI_API_KEY\s*=\s*"?([^"\r\n]+)"?/m)?.[1];
}

function dataUrl(file: string): string {
  const type = path.extname(file).slice(1).toLowerCase().replace("jpg", "jpeg");
  return `data:image/${type};base64,${fs.readFileSync(file).toString("base64")}`;
}
const animation = (name: string) => dataUrl(path.join(__dirname, "../assets/workouts", `${name}.gif`));

interface Case {
  as: CrewId;
  lang?: string;
  ask: string;
  photo?: string;
  /** Card types expected under the answer. */
  cards?: string[];
}

const CASES: Case[] = arg("photo")
  ? [{ as: (arg("as") as CrewId) ?? "repai", ask: arg("ask") ?? "", photo: dataUrl(arg("photo")!), lang: arg("lang") }]
  : [
      { as: "repai", ask: "How do I do a face pull?", cards: ["exercise"] },
      { as: "repai", ask: "How is my bench press going? Am I getting stronger?", cards: ["chart"] },
      { as: "repai", ask: "Thanks, that helps!", cards: [] },
      { as: "maya", lang: "ar", ask: "إزاي أعمل رومانيان ديدليفت صح؟", cards: ["exercise"] },
      { as: "repai", ask: "What is this and how do I use it?", photo: animation("Lat Pulldown") },
      { as: "chad", lang: "ar", ask: "", photo: animation("Leg Press") },
      { as: "chad", ask: "What weight should I do next set?" },
      { as: "kevin", ask: "What weight should I do next set?" },
    ];

(async () => {
  const openai = new OpenAI({ apiKey: apiKey() });
  const f = FIXTURES.find((x) => x.id === "ppl-stalled-bench") ?? FIXTURES[0];
  // Their last session, as if it were happening now.
  const last = f.data.workouts[0];
  const activeWorkout = { ...last, startTime: NOW - 20 * 60_000, endTime: undefined, exercises: last.exercises.slice(0, 1).map((e) => ({ ...e, sets: e.sets.slice(0, 2) })) };
  const system = (as: CrewId, lang: string, chat: boolean) =>
    as === "repai" ? undefined : liveSystemPrompt({ character: as, user: f.user, data: f.data, unlocked: CREW, paused: [], language: lang, now: NOW, activeWorkout, chatDays: 5 }, chat);

  let failed = 0;
  const results = await Promise.all(CASES.map(async (c) => {
    const r = await runCoachChat(openai, {
      user: f.user, data: f.data, message: c.ask, history: [], activeWorkout, now: NOW, live: true, cards: true, photo: c.photo, system: system(c.as, c.lang ?? "en", true),
    });
    const got = r.cards.map((x) => x.type);
    const ok = !r.reply.includes("[[") && (!c.photo || !!r.photoNote) && (!c.cards || c.cards.join() === got.join());
    if (!ok) failed++;
    return `${ok ? "✔" : "✖"} ${c.as}${c.lang ? ` (${c.lang})` : ""}: ${c.photo ? "📷 " : ""}${c.ask}\n${r.reply}\n   cards: ${r.cards.map((x) => `${x.type} ${x.name}`).join(", ") || "none"}${r.photoNote ? `\n   note: ${r.photoNote}` : ""}`;
  }));
  console.log(results.join("\n\n"));
  if (!arg("photo")) {
    const comments = await Promise.all((["repai", "chad", "zara"] as CrewId[]).map(async (as) =>
      `${as}: ${await runLiveComment(openai, { user: f.user, data: f.data, event: `They logged ${activeWorkout.exercises[0].name}, the second set of the day.`, activeWorkout, recent: [], language: "en", now: NOW, system: system(as, "en", false) })}`));
    console.log(`\nLive comments\n${comments.join("\n")}`);
  }
  process.exitCode = failed ? 1 : 0;
})();
