/**
 * Prompts for the crew: chats with each character, and the messages they
 * send outside the app. Pure (no Convex runtime, no OpenAI), so the evals can
 * build exactly the prompts the app uses.
 */
import type { Doc } from "./_generated/dataModel";
import type { CoachData, CoachWorkout } from "./coachData";
import { buildCoachContext, describeWorkout, unitsOf } from "./coachPrompt";
import { LIVE_CHAT_NOTE, chatSystemPrompt } from "./coachChat";
import { CHAT_RULES, CREW_NAMES, FRIENDSHIP_RULES, SAFETY_RULES, characterHeart, characterLanguage, characterVoice, closenessLine, crewBlock } from "./personas";
import { episodeReason, storyBlock } from "./crewStory";
import { languageName } from "./language";
import { localTime } from "../src/notifications/nudges";
import type { CrewId, OutreachKind } from "../src/companions/roster";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** A line the user wrote to another crew member recently (shared world). */
export interface CrewChatter {
  character: CrewId;
  text: string;
  at: number;
}

/** A message in a thread, oldest first. */
export interface ThreadLine {
  role: "user" | "character";
  text: string;
  at: number;
}

export interface CrewPromptInput {
  character: CrewId;
  user: Doc<"users">;
  data: CoachData;
  /** Characters the user has unlocked, and those they paused. */
  unlocked: readonly string[];
  paused: readonly string[];
  /** App language ("en", "ar"...). */
  language: string;
  timeZone?: string;
  now: number;
  activeWorkout?: CoachWorkout | null;
  chatter?: CrewChatter[];
  /** Episodes of the crew's story this user has heard (crewStory.ts). */
  storyTold?: number;
  /** Days the user has chatted with the crew: how familiar to be. */
  chatDays?: number;
}

function ago(at: number, now: number): string {
  const min = Math.max(0, Math.round((now - at) / 60000));
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 36) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

function clockLine(now: number, timeZone?: string): string {
  const lt = localTime(now, timeZone);
  const weekday = WEEKDAYS[(((lt.day + 4) % 7) + 7) % 7];
  return `It's ${weekday}, ${String(lt.hour).padStart(2, "0")}:${String(lt.minute).padStart(2, "0")} where the user is.`;
}

function chatterBlock(chatter: CrewChatter[] | undefined, now: number): string {
  if (!chatter?.length) return "";
  const lines = chatter.map((c) => `- to ${CREW_NAMES[c.character]} (${ago(c.at, now)}): "${c.text.slice(0, 200)}"`);
  return `WHAT THE USER TOLD THE REST OF THE CREW RECENTLY (you all talk, so you may bring it up naturally; don't quote it word for word):
${lines.join("\n")}`;
}

/** System prompt for a chat with one character. RepAI keeps the full coach prompt. */
export function crewSystemPrompt(p: CrewPromptInput): string {
  const crew = crewBlock(p.character, p.unlocked, p.paused);
  const chatter = chatterBlock(p.chatter, p.now);
  const friendship = [
    characterHeart(p.character),
    FRIENDSHIP_RULES,
    closenessLine(p.chatDays),
    storyBlock(p.character, p.storyTold ?? 0, p.paused),
  ].filter(Boolean).join("\n\n");

  if (p.character === "repai") {
    return [
      chatSystemPrompt(p.user, p.data, p.activeWorkout, p.now),
      `You're also part of the user's crew in the app. The coaching rules above always come first; what follows is who you are between the numbers.\n${SAFETY_RULES}\n${crew}`,
      friendship,
      chatter,
      clockLine(p.now, p.timeZone),
    ].filter(Boolean).join("\n\n");
  }

  const context = buildCoachContext(p.user, p.data, { detailed: 3, activeWorkout: p.activeWorkout ?? null, now: p.now });
  return [
    characterVoice(p.character, p.language),
    `${CHAT_RULES}\n- If they write to you in another language than ${characterLanguage(p.language)}, answer in theirs (same character).`,
    crew,
    friendship,
    chatter,
    clockLine(p.now, p.timeZone),
    `USER DATA:\n${context}`,
  ].filter(Boolean).join("\n\n");
}

/**
 * System prompt for a character the user picked as their workout coach
 * (CrewSettings.workoutCoach): the same friend as in their chat, but in charge
 * of this session, so they coach the next set instead of sending the user to
 * RepAI. `chat` adds the note for the chat on the workout screen.
 */
export function liveSystemPrompt(p: CrewPromptInput, chat: boolean): string {
  return `${crewSystemPrompt(p)}

YOU'RE THEIR COACH FOR THIS WORKOUT: the user picked you to coach the session they're doing right now (CURRENT WORKOUT above). For this session, don't send them to RepAI: give the next set's load, reps, rest or a swap yourself, in your own voice. Your numbers must be sound coaching from their real sets, whatever your character is like: a small jump (about 2.5-5%) only when they hit every rep with something left, otherwise the same or lighter. Your jokes never push them into unsafe loads, bad form or training through pain.${chat ? LIVE_CHAT_NOTE : ""}`;
}

// ── Messages outside the app ─────────────────────────────

export type CrewMessageReason =
  | { kind: OutreachKind; about?: CrewId }
  | { kind: "story"; episode: number }
  | { kind: "reaction"; workout: CoachWorkout }
  | { kind: "intro"; points: number };

export interface CrewMessageInput extends CrewPromptInput {
  reason: CrewMessageReason;
  /** The last few messages of this character's thread, oldest first. */
  thread: ThreadLine[];
}

/** Longest message stored in a thread; the push shows the first ~180 characters. */
export const MAX_MESSAGE_CHARS = 400;

function reasonBlock(p: CrewMessageInput): string {
  const r = p.reason;
  const units = unitsOf(p.user);
  switch (r.kind) {
    case "checkIn":
      return "Check in on them like a friend would: how they slept, how their body feels after recent training, their mood or energy today. Make it about their real recent training when you can.";
    case "question":
      return "Ask them one genuine, specific question that helps you get to know them (their goals, their week, what they enjoy or struggle with in training, food, sleep, the people around them). Stay in character.";
    case "banter":
      return `Start some friendly crew banter: tell them something about ${r.about ? CREW_NAMES[r.about] : "another crew member"} in your own style, based on what you think of them: a small, silly everyday moment at the gym, or your view of the latest news there. Pull the user into it with a question.`;
    case "story":
      return episodeReason(r.episode, p.character);
    case "followUp":
      return "Follow up on something they told you (or the crew) recently: ask how it went, or react to it. Don't repeat your last message.";
    case "reaction":
      return `They just finished this workout:\n${describeWorkout(r.workout, units, p.now, "full")}\nReact to it in character: name one specific thing (a set, a load, a PR, consistency or what they skipped). Keep it short and make them want to reply.`;
    case "intro":
      return `The user just unlocked you as a new crew member in the app by training (they now have ${r.points} points). This is your very first message to them: introduce yourself in your style, mention one real thing from their training, and ask them something so they write back.`;
  }
}

/** Prompt for one message a character sends on their own. Returns JSON {"body": "..."}. */
export function crewMessagePrompt(p: CrewMessageInput): string {
  const units = unitsOf(p.user);
  const recent = p.data.workouts.slice(0, 3).map((w) => describeWorkout(w, units, p.now, "brief")).join("\n");
  const profile = [
    p.user.name ? `Name: ${p.user.name.split(" ")[0]}` : null,
    p.user.goal ? `Goal: ${p.user.goal.slice(0, 200)}` : null,
    p.user.limitations ? `Injuries / limitations (never joke about these): ${p.user.limitations.slice(0, 200)}` : null,
  ].filter(Boolean).join("\n");
  const thread = p.thread.length
    ? p.thread.map((m) => `${m.role === "user" ? "User" : "You"} (${ago(m.at, p.now)}): ${m.text.slice(0, 300)}`).join("\n")
    : "(no messages yet)";
  const writeIn = p.character === "repai" ? languageName(p.language) : characterLanguage(p.language);

  return `${characterVoice(p.character, p.language)}

${characterHeart(p.character)}

${crewBlock(p.character, p.unlocked, p.paused)}

${storyBlock(p.character, p.storyTold ?? 0, p.paused, p.reason.kind === "story" ? p.reason.episode : undefined)}

${closenessLine(p.chatDays)}

You are sending the user ONE message in your private chat in the RepAI app. They will see it as a phone notification and can reply.

WHY YOU'RE WRITING:
${reasonBlock(p)}

${clockLine(p.now, p.timeZone)}

ABOUT THEM:
${profile || "(no profile)"}
${recent ? `Recent workouts (newest first):\n${recent}` : "No recent workouts."}

${chatterBlock(p.chatter, p.now)}

YOUR CHAT SO FAR (oldest first):
${thread}

RULES:
- Write it in ${writeIn}.
${p.reason.kind === "story"
    ? "- 2-4 short sentences, at most 320 characters. It's a text message, and the first sentence must make them want to read the rest."
    : "- 1-3 short sentences, at most 220 characters. It's a text message."}
- Make them smile AND be worth reading: something about them, something useful, or a question they'd enjoy answering.
- Sound unmistakably like yourself (your energy, slang and humor), like a friend texting, not an app: no greetings like "Dear user", don't open with their name (use it rarely), no hashtags, at most one emoji.
- Never invent numbers or events about the user. Never write your own name (it's shown as the sender).
- No guilt or pressure: never make them feel bad for being away, resting or not replying.
- Friendly only: never romantic or flirty with the user. Never mock body, weight, looks, age, gender, religion, nationality, injuries or limitations.
- Don't repeat what you already said in the chat above.

Return JSON: {"body": "the message"}`;
}

/** Trim, unquote and cap a message (cut at a word boundary). */
export function cleanMessage(raw: unknown, max = MAX_MESSAGE_CHARS): string | null {
  if (typeof raw !== "string") return null;
  let body = raw.trim().replace(/^["“«]+|["”»]+$/g, "").trim();
  if (!body) return null;
  if (body.length > max) {
    const cut = body.slice(0, max - 1);
    const space = cut.lastIndexOf(" ");
    body = (space > max / 2 ? cut.slice(0, space) : cut).trimEnd() + "…";
  }
  return body;
}
