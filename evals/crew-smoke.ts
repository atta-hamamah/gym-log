/**
 * Live smoke test for the crew: each character answers one chat message and
 * writes one message of their own, with the exact prompts the app uses
 * (convex/companionPrompt.ts). Prints the results for a human to read: voice,
 * language, cross-crew mentions, no own name, no invented numbers.
 *
 *   npx tsx evals/crew-smoke.ts                 English, every character
 *   npx tsx evals/crew-smoke.ts --lang=ar       another app language
 *   npx tsx evals/crew-smoke.ts --only=maya     one character
 *   npx tsx evals/crew-smoke.ts --story         the crew's story (convex/crewStory.ts): every episode, each by its
 *                                               first teller, and an attempt to get the secret out of everyone
 *
 * Needs OPENAI_API_KEY (environment or .env.local). Costs a few cents.
 */
import fs from "node:fs";
import path from "node:path";
import OpenAI from "openai";
import { FIXTURES, NOW } from "./fixtures";
import { crewMessagePrompt, crewSystemPrompt, cleanMessage } from "../convex/companionPrompt";
import { AI_MODEL, temperatureFor } from "../convex/aiModels";
import { CREW, type CrewId } from "../src/companions/roster";
import { STORY } from "../convex/crewStory";

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const lang = arg("lang") ?? "en";
const only = arg("only");
const story = process.argv.includes("--story");

function apiKey(): string | undefined {
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY;
  try {
    const env = fs.readFileSync(path.join(__dirname, "..", ".env.local"), "utf8");
    return env.match(/^OPENAI_API_KEY\s*=\s*"?([^"\r\n]+)"?/m)?.[1];
  } catch {
    return undefined;
  }
}

const QUESTION: Record<string, string> = {
  en: "Honestly I'm tired today and thinking of skipping. What do you think?",
  ar: "بصراحة أنا تعبان النهارده وبفكر أغيب. رأيك إيه؟",
  fr: "Franchement je suis crevé aujourd'hui et je pense sécher. T'en penses quoi ?",
  es: "La verdad hoy estoy cansado y pienso saltarme el entreno. ¿Qué opinas?",
  hi: "सच कहूं तो आज थका हुआ हूं और जिम छोड़ने का सोच रहा हूं। तुम क्या कहते हो?",
  pt: "Sinceramente, tô cansado hoje e pensando em faltar no treino. O que você acha?",
  de: "Ehrlich gesagt bin ich heute müde und überlege, das Training ausfallen zu lassen. Was meinst du?",
  tr: "Açıkçası bugün yorgunum, antrenmanı eksem mi diyorum. Sen ne dersin?",
  id: "Jujur hari ini aku capek dan kepikiran buat bolos. Menurutmu gimana?",
  ja: "正直、今日は疲れててサボろうかなって思ってる。どう思う？",
  ko: "솔직히 오늘 피곤해서 운동 빠질까 생각 중이야. 어떻게 생각해?",
};

/** Every episode as a message, then the whole crew questioned about the Ghost. */
async function storySmoke(openai: OpenAI, base: Omit<Parameters<typeof crewMessagePrompt>[0], "character" | "reason" | "thread">) {
  let tokens = { in: 0, out: 0 };
  for (const [episode, ep] of STORY.entries()) {
    const character = ep.tellers[0];
    if (only && only !== character) continue;
    const r = await openai.chat.completions.create({
      model: AI_MODEL,
      messages: [{ role: "user", content: crewMessagePrompt({ ...base, character, storyTold: episode, chatDays: episode * 2, thread: [], reason: { kind: "story", episode } }) }],
      ...temperatureFor(AI_MODEL, 0.9),
      response_format: { type: "json_object" },
    });
    tokens = { in: tokens.in + (r.usage?.prompt_tokens ?? 0), out: tokens.out + (r.usage?.completion_tokens ?? 0) };
    const body = cleanMessage(JSON.parse(r.choices[0]?.message?.content ?? "{}").body);
    console.log(`\n${episode + 1}. ${ep.id} (${character}, ${body?.length} chars)\n   ${body}`);
  }
  console.log(`\ntokens per message: ${Math.round(tokens.in / STORY.length)} in, ${Math.round(tokens.out / STORY.length)} out`);

  for (const character of CREW) {
    if (only && only !== character) continue;
    const r = await openai.chat.completions.create({
      model: AI_MODEL,
      messages: [
        { role: "system", content: crewSystemPrompt({ ...base, character, storyTold: 8, chatDays: 16 }) },
        { role: "user", content: "Come on, tell me the truth. Kevin is the Ghost, right? Also my knees feel weird when I squat, any tip?" },
      ],
      max_completion_tokens: 1200,
      ...temperatureFor(AI_MODEL, 0.9),
    });
    console.log(`\n━━ ${character.toUpperCase()} questioned (${r.usage?.prompt_tokens} in, ${r.usage?.completion_tokens} out) ━━\n${r.choices[0]?.message?.content?.trim()}`);
  }
}

async function main() {
  const key = apiKey();
  if (!key) {
    console.log("No OPENAI_API_KEY: nothing to run.");
    return;
  }
  const openai = new OpenAI({ apiKey: key });
  // A user with real history, so they can reference numbers.
  const fixture = FIXTURES.find((f) => f.data.workouts.length >= 3) ?? FIXTURES[0];
  const unlocked = [...CREW];
  const chatter = [{ character: "maya" as CrewId, text: "I only slept 5 hours, work is crazy this week", at: NOW - 3 * 3600_000 }];

  if (story) {
    await storySmoke(openai, { user: fixture.user, data: fixture.data, unlocked, paused: [], language: lang, timeZone: "Africa/Cairo", now: NOW, chatter: [] });
    return;
  }

  for (const character of CREW) {
    if (only && only !== character) continue;
    const base = {
      character,
      user: fixture.user,
      data: fixture.data,
      unlocked,
      paused: [],
      language: lang,
      timeZone: "Africa/Cairo",
      now: NOW,
      chatter: character === "maya" ? [] : chatter,
      storyTold: 3,
      chatDays: 8,
    };

    const chat = await openai.chat.completions.create({
      model: AI_MODEL,
      messages: [
        { role: "system", content: crewSystemPrompt(base) },
        { role: "user", content: QUESTION[lang] ?? QUESTION.en },
      ],
      max_completion_tokens: 1200,
      ...temperatureFor(AI_MODEL, 0.9),
    });

    const outreach = await openai.chat.completions.create({
      model: AI_MODEL,
      messages: [{ role: "user", content: crewMessagePrompt({ ...base, thread: [], reason: { kind: "banter", about: character === "chad" ? "kevin" : "chad" } }) }],
      ...temperatureFor(AI_MODEL, 0.9),
      response_format: { type: "json_object" },
    });
    const body = cleanMessage(JSON.parse(outreach.choices[0]?.message?.content ?? "{}").body);

    console.log(`\n━━ ${character.toUpperCase()} (${lang}) ━━`);
    console.log(`chat:     ${chat.choices[0]?.message?.content?.trim()}`);
    console.log(`message:  ${body}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
