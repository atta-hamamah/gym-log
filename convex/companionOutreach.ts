"use node";

import { v } from "convex/values";
import OpenAI from "openai";
import { internalAction, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { CoachData } from "./coachData";
import type { ChatContext, OutreachClaim, OutreachInfo } from "./companions";
import { aiNudgesAllowed, hasActiveAI } from "./entitlements";
import { AI_MODEL, temperatureFor } from "./aiModels";
import { cleanMessage, crewMessagePrompt, type CrewMessageReason } from "./companionPrompt";
import { STORY, canTell, nextEpisode } from "./crewStory";
import { PUSH_CHANNEL, crewTitle, pushBody, sendPush, sortResults } from "./push";
import { isCrewId, type CrewId } from "../src/companions/roster";

/**
 * Messages the crew sends on their own: social check-ins, questions, banter
 * and the next episode of their story (crewStory.ts), all planned by
 * companions.dispatchOutreach; a reaction to a workout
 * that was just finished (sync.pushWorkouts), and a new character's first
 * message when they unlock (companions.refreshPoints).
 *
 * Each message is stored in the character's chat first, so the user can
 * reply in the app, then sent as a push notification. The slot is always
 * claimed in a mutation before the AI call (settings, caps, quiet hours), so
 * retries and overlapping crons can't send twice. Training reminders are in
 * nudgeAI.ts.
 */

const MESSAGE_MODEL = AI_MODEL;
/** Thread messages the character re-reads before writing. */
const THREAD_LINES = 8;

// ── Entry points ─────────────────────────────────────────

/** A check-in, question, banter or follow-up (companions.dispatchOutreach). */
export const sendSocial = internalAction({
  args: { userId: v.id("users") },
  handler: async (ctx, args): Promise<string> => {
    const info: OutreachInfo | null = await ctx.runQuery(internal.companions.outreachInfo, { userId: args.userId });
    if (!info) return "No crew profile";
    if (!aiNudgesAllowed(info.user)) return "No active AI subscription";
    if (info.tokens.length === 0) {
      await ctx.runMutation(internal.companions.stopOutreach, { userId: args.userId });
      return "No device to send to";
    }
    const claim: OutreachClaim | null = await ctx.runMutation(internal.companions.claimOutreach, { userId: args.userId, reaction: false });
    if (!claim) return "Not now (settings, cap, gap or quiet hours)";
    if (claim.kind === "story") {
      if (claim.episode === undefined) return "No episode to tell";
      return await writeAndDeliver(ctx, info, claim.character, { kind: "story", episode: claim.episode }, "story", true);
    }
    return await writeAndDeliver(ctx, info, claim.character, { kind: claim.kind, about: claim.about }, "outreach", true);
  },
});

/** Someone from the crew reacts to a workout finished just now (scheduled by sync.pushWorkouts). */
export const sendReaction = internalAction({
  args: { userId: v.id("users"), workoutId: v.id("workouts") },
  handler: async (ctx, args): Promise<string> => {
    const info: OutreachInfo | null = await ctx.runQuery(internal.companions.outreachInfo, { userId: args.userId });
    if (!info) return "No crew profile";
    if (!hasActiveAI(info.user)) return "No active AI subscription";
    const full = await ctx.runQuery(internal.coachData.getWorkoutForCoach, { workoutId: args.workoutId });
    if (!full || full.userId !== args.userId) return "Workout not found";
    const claim: OutreachClaim | null = await ctx.runMutation(internal.companions.claimOutreach, { userId: args.userId, reaction: true });
    if (!claim) return "Not now (settings, cap, gap or quiet hours)";
    return await writeAndDeliver(ctx, info, claim.character, { kind: "reaction", workout: full.workout }, "reaction", true);
  },
});

/** A newly unlocked character's first message (companions.refreshPoints). */
export const sendIntro = internalAction({
  args: { userId: v.id("users"), character: v.string(), silent: v.boolean() },
  handler: async (ctx, args): Promise<string> => {
    if (!isCrewId(args.character)) return "Unknown character";
    const info: OutreachInfo | null = await ctx.runQuery(internal.companions.outreachInfo, { userId: args.userId });
    if (!info) return "No crew profile";
    if (!hasActiveAI(info.user)) return "No active AI subscription";
    const claimed: boolean = await ctx.runMutation(internal.companions.claimIntro, { userId: args.userId, character: args.character });
    if (!claimed) return "Already introduced";
    const s = info.settings;
    const notify = !args.silent && s.master && s.messages && s.characters[args.character].canMessage;
    return await writeAndDeliver(ctx, info, args.character, { kind: "intro", points: info.points }, "intro", notify);
  },
});

/**
 * Send a test message from the crew now, ignoring the schedule and caps
 * (still needs a registered device). From the dashboard or:
 *   npx convex run companionOutreach:sendTestMessage '{"email":"you@example.com","character":"maya"}'
 * With "kind":"story" the next episode of the crew's story is told, by that
 * character if they can, and counts as told.
 */
export const sendTestMessage = internalAction({
  args: { email: v.string(), character: v.optional(v.string()), kind: v.optional(v.string()) },
  handler: async (ctx, args): Promise<string> => {
    const userId = await ctx.runQuery(internal.notifications.userIdByEmail, { email: args.email });
    if (!userId) return "No user with that email";
    const info: OutreachInfo | null = await ctx.runQuery(internal.companions.outreachInfo, { userId });
    if (!info) return "No crew profile (open the app's AI tab once)";
    const character: CrewId = isCrewId(args.character) ? args.character : "repai";
    if (args.kind === "story") {
      const chat: ChatContext = await ctx.runQuery(internal.companions.chatContext, { userId, character });
      const next = nextEpisode(chat.storyTold, info.unlocked.filter(isCrewId), info.paused);
      if (!next) return "The story is over";
      const teller = args.character && canTell(STORY[next.index], character, info.paused) ? character : next.teller;
      return await writeAndDeliver(ctx, info, teller, { kind: "story", episode: next.index }, "story", true);
    }
    const kind = args.kind === "question" || args.kind === "banter" || args.kind === "followUp" ? args.kind : "checkIn";
    return await writeAndDeliver(ctx, info, character, { kind, about: character === "chad" ? "kevin" : "chad" }, "outreach", true);
  },
});

// ── Writing and delivering ───────────────────────────────

async function writeAndDeliver(
  ctx: ActionCtx,
  info: OutreachInfo,
  character: CrewId,
  reason: CrewMessageReason,
  kind: "outreach" | "reaction" | "intro" | "story",
  notify: boolean,
): Promise<string> {
  const userId = info.user._id;
  const chat: ChatContext = await ctx.runQuery(internal.companions.chatContext, { userId, character });
  const data: CoachData = await ctx.runQuery(internal.coachData.getCoachData, { userId, days: 30, maxWorkouts: 8 });
  const prompt = crewMessagePrompt({
    character,
    user: info.user,
    data,
    unlocked: info.unlocked,
    paused: info.paused,
    language: info.language,
    timeZone: info.timeZone,
    now: Date.now(),
    chatter: chat.chatter,
    storyTold: chat.storyTold,
    chatDays: chat.chatDays,
    thread: chat.history.slice(-THREAD_LINES),
    reason,
  });

  let text: string | null = null;
  try {
    text = await writeMessage(prompt);
  } catch (e) {
    console.error("[crew] AI failed:", e);
  }
  if (!text) return "AI failed";

  await ctx.runMutation(internal.companions.insertCharacterMessage, {
    userId,
    character,
    text,
    kind,
    ...(reason.kind === "story" ? { episode: reason.episode } : {}),
  });
  if (notify && info.settings.master && info.tokens.length > 0) {
    await deliver(ctx, info.tokens, crewTitle(info.language, character), text, { type: "companion", character, kind });
  }
  return `${kind} from ${character}: ${text}`;
}

export async function writeMessage(prompt: string): Promise<string | null> {
  const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const response = await openai.chat.completions.create({
    model: MESSAGE_MODEL,
    messages: [{ role: "user", content: prompt }],
    ...temperatureFor(MESSAGE_MODEL, 0.9),
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "crew_message",
        strict: true,
        schema: {
          type: "object",
          properties: { body: { type: "string" } },
          required: ["body"],
          additionalProperties: false,
        },
      },
    },
  });
  const content = response.choices[0]?.message?.content;
  if (!content) return null;
  return cleanMessage(JSON.parse(content).body);
}

/** Push one notification to every device of the account; forget devices that are gone. */
export async function deliver(
  ctx: ActionCtx,
  tokens: string[],
  title: string,
  text: string,
  data: Record<string, unknown>,
): Promise<boolean> {
  const messages = tokens.map((to) => ({
    to,
    title,
    body: pushBody(text),
    sound: "default" as const,
    channelId: PUSH_CHANNEL,
    data,
  }));
  try {
    const results = await sendPush(messages);
    const { gone, tickets } = sortResults(results, tokens);
    if (gone.length) await ctx.runMutation(internal.notifications.removeTokens, { tokens: gone });
    if (tickets.length) await ctx.scheduler.runAfter(15 * 60 * 1000, internal.nudgeAI.checkReceipts, { tickets });
    return true;
  } catch (e) {
    console.error("[crew] Push failed:", e);
    return false;
  }
}
