"use node";

import { ConvexError, v } from "convex/values";
import OpenAI from "openai";
import { action } from "./_generated/server";
import { internal } from "./_generated/api";
import type { CoachData } from "./coachData";
import type { ChatContext } from "./companions";
import type { Id } from "./_generated/dataModel";
import { requireUserInAction } from "./users";
import { requireAIAccess } from "./entitlements";
import { consumeAIQuota } from "./aiUsage";
import { workoutValidator } from "./validators";
import { fromClientWorkout } from "./coachPrompt";
import { CHAT_MODEL, temperatureFor } from "./aiModels";
import { crewSystemPrompt } from "./companionPrompt";
import { CARDS_PROMPT, PHOTO_PROMPT, parseReply } from "./chatCards";
import { checkPhoto, moderatePhoto, photoUrl, userTurn } from "./chatMedia";
import { isCrewId } from "../src/companions/roster";

/** The character is locked or paused (the app shows the crew hub's state instead). */
export const CREW_UNAVAILABLE = "CREW_UNAVAILABLE";

/**
 * Send a message to one crew member and get their reply. Both are stored in
 * that character's thread (companionMessages), which the app shows live.
 * Every reply counts against the same "chat" allowance (aiUsage.ts),
 * whichever character answers; a photo also counts against "photo".
 */
export const send = action({
  args: {
    character: v.string(),
    /** May be empty when there's a photo. */
    text: v.string(),
    /** The text was spoken (voice.transcribe). */
    voice: v.optional(v.boolean()),
    /** A JPEG, at most 1024 px. Kept with the message until the chat is cleared. */
    photo: v.optional(v.bytes()),
    /** The app can draw animations and charts under a reply (older versions can't, so they get none). */
    cards: v.optional(v.boolean()),
    /** App language, for the character's voice. */
    language: v.optional(v.string()),
    /** The workout the user is doing right now (only stored on the device until finished). */
    activeWorkout: v.optional(workoutValidator),
  },
  handler: async (ctx, args): Promise<string> => {
    const text = args.text.trim().slice(0, 2000);
    if (!text && !args.photo) throw new Error("Empty message");
    if (args.photo) checkPhoto(args.photo);
    const character = args.character;
    if (!isCrewId(character)) throw new ConvexError({ code: CREW_UNAVAILABLE });

    const user = await requireUserInAction(ctx);
    await requireAIAccess(ctx, user);
    const chat: ChatContext = await ctx.runQuery(internal.companions.chatContext, { userId: user._id, character });
    if (!chat.unlocked.includes(character) || !chat.settings.characters[character].active) {
      throw new ConvexError({ code: CREW_UNAVAILABLE });
    }
    await consumeAIQuota(ctx, user, ...(args.photo ? (["chat", "photo"] as const) : (["chat"] as const)));

    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    let photo: { url: string; id: Id<"_storage"> } | null = null;
    if (args.photo) {
      const url = photoUrl(args.photo);
      await moderatePhoto(openai, url);
      photo = { url, id: await ctx.storage.store(new Blob([args.photo], { type: "image/jpeg" })) };
    }
    const messageId: Id<"companionMessages"> = await ctx.runMutation(internal.companions.recordUserMessage, {
      userId: user._id,
      character,
      text,
      ...(args.voice ? { voice: true } : {}),
      ...(photo ? { photo: photo.id } : {}),
    });

    // RepAI coaches with the full picture; the others get a lighter one (cheaper, still specific).
    const data: CoachData = await ctx.runQuery(
      internal.coachData.getCoachData,
      character === "repai" ? { userId: user._id } : { userId: user._id, days: 30, maxWorkouts: 12 },
    );
    const now = Date.now();
    const system = crewSystemPrompt({
      character,
      user,
      data,
      unlocked: chat.unlocked,
      paused: chat.paused,
      language: args.language ?? chat.language,
      timeZone: chat.timeZone,
      now,
      activeWorkout: args.activeWorkout ? fromClientWorkout(args.activeWorkout) : null,
      chatter: chat.chatter,
      storyTold: chat.storyTold,
      chatDays: chat.chatDays,
    });

    const response = await openai.chat.completions.create({
      model: CHAT_MODEL,
      messages: [
        ...(args.cards ? [{ role: "system" as const, content: CARDS_PROMPT }] : []),
        { role: "system", content: system },
        ...chat.history.map((m) => ({
          role: m.role === "user" ? ("user" as const) : ("assistant" as const),
          content: m.text.slice(0, 4000),
        })),
        ...(photo ? [{ role: "system" as const, content: PHOTO_PROMPT }] : []),
        userTurn(text, photo?.url),
      ],
      max_completion_tokens: 1200,
      ...temperatureFor(CHAT_MODEL, character === "repai" ? 0.7 : 0.9),
    });
    const { text: reply, cards, photoNote } = parseReply(response.choices[0]?.message?.content ?? "", data.workouts);
    if (photoNote) await ctx.runMutation(internal.companions.setPhotoNote, { messageId, note: photoNote });
    if (!reply) throw new Error("No reply from the model");

    await ctx.runMutation(internal.companions.insertCharacterMessage, {
      userId: user._id,
      character,
      text: reply,
      kind: "chat",
      ...(cards.length ? { cards } : {}),
    });
    return reply;
  },
});
