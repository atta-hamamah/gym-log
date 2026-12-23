"use node";

import { v } from "convex/values";
import { action, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { requireUserInAction } from "./users";
import { hasAIAccess, requireAIAccess, subscriptionRequiredError } from "./entitlements";
import { consumeAIQuota } from "./aiUsage";
import { claimFreeAura } from "./freeAura";
import OpenAI from "openai";
import { workoutValidator } from "./validators";
import type { CoachData, CoachWorkout } from "./coachData";
import type { ChatContext } from "./companions";
import { liveSystemPrompt } from "./companionPrompt";
import type { ChatCard } from "./chatCards";
import { checkPhoto, moderatePhoto, photoUrl } from "./chatMedia";
import { analyzeRecovery, describeWorkout, fmtWeight, fromClientWorkout, unitsOf, type Units } from "./coachPrompt";
import { runCoachChat, runLiveComment } from "./coachChat";
import { AURA_MODEL, temperatureFor } from "./aiModels";
import { languageCode, languageName } from "./language";
import { isCrewId } from "../src/companions/roster";
import { characterLanguage, characterVoice } from "./personas";

/**
 * The coach of the workout in progress: what they know, and their prompt when
 * it isn't RepAI's. A character the user hasn't unlocked or has paused is
 * replaced by RepAI.
 */
async function workoutCoach(
  ctx: ActionCtx,
  user: Doc<"users">,
  opts: { character?: string; language?: string; activeWorkout: CoachWorkout; chat: boolean },
): Promise<{ data: CoachData; system?: string }> {
  const { character } = opts;
  if (isCrewId(character) && character !== "repai") {
    const crew: ChatContext = await ctx.runQuery(internal.companions.chatContext, { userId: user._id, character });
    if (crew.unlocked.includes(character) && crew.settings.characters[character].active) {
      const data: CoachData = await ctx.runQuery(internal.coachData.getCoachData, { userId: user._id, days: 30, maxWorkouts: 12 });
      const system = liveSystemPrompt({
        character,
        user,
        data,
        unlocked: crew.unlocked,
        paused: crew.paused,
        language: opts.language ?? crew.language,
        timeZone: crew.timeZone,
        now: Date.now(),
        activeWorkout: opts.activeWorkout,
        chatter: crew.chatter,
        storyTold: crew.storyTold,
        chatDays: crew.chatDays,
      }, opts.chat);
      return { data, system };
    }
  }
  return { data: await ctx.runQuery(internal.coachData.getCoachData, { userId: user._id }) };
}

/**
 * Chat with the coach on the workout screen, whoever the user picked. The
 * conversation lives on the phone (nothing is stored here, photos included).
 */
export const liveChat = action({
  args: {
    /** May be empty when there's a photo. */
    message: v.string(),
    conversationHistory: v.array(
      v.object({ role: v.union(v.literal("user"), v.literal("assistant")), content: v.string() }),
    ),
    activeWorkout: workoutValidator,
    /** CrewId of the workout's coach. */
    character: v.optional(v.string()),
    language: v.optional(v.string()),
    /** A JPEG, at most 1024 px. */
    photo: v.optional(v.bytes()),
  },
  handler: async (ctx, args): Promise<{ reply: string; cards: ChatCard[]; photoNote?: string }> => {
    const message = args.message.trim();
    if (!message && !args.photo) throw new Error("Empty message");
    if (args.photo) checkPhoto(args.photo);

    const user = await requireUserInAction(ctx);
    await requireAIAccess(ctx, user);
    await consumeAIQuota(ctx, user, ...(args.photo ? (["chat", "photo"] as const) : (["chat"] as const)));

    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const photo = args.photo ? photoUrl(args.photo) : undefined;
    if (photo) await moderatePhoto(openai, photo);

    const activeWorkout = fromClientWorkout(args.activeWorkout);
    const coach = await workoutCoach(ctx, user, { character: args.character, language: args.language, activeWorkout, chat: true });
    const { reply, cards, photoNote } = await runCoachChat(openai, {
      user,
      ...coach,
      message,
      history: args.conversationHistory,
      activeWorkout,
      live: true,
      cards: true,
      photo,
    });
    return { reply, cards, ...(photoNote ? { photoNote } : {}) };
  },
});

/**
 * AI Chat Action
 * Loads the user's training data in one query and answers as the coach
 * (the prompt lives in coachChat.ts, shared with the evals).
 * Used by app versions up to 1.0.4; newer ones call liveChat.
 */
export const chat = action({
  args: {
    message: v.string(),
    conversationHistory: v.array(
      v.object({
        role: v.union(v.literal("user"), v.literal("assistant")),
        content: v.string(),
      })
    ),
    /** The workout the user is doing right now (only stored on the device until finished). */
    activeWorkout: v.optional(workoutValidator),
    /** Sent from the live coach on the workout screen: short answers. */
    live: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });

    const user = await requireUserInAction(ctx);
    await requireAIAccess(ctx, user);
    await consumeAIQuota(ctx, user, "chat");

    const data: CoachData = await ctx.runQuery(internal.coachData.getCoachData, { userId: user._id });
    const { reply } = await runCoachChat(openai, {
      user,
      data,
      message: args.message,
      history: args.conversationHistory,
      activeWorkout: args.activeWorkout ? fromClientWorkout(args.activeWorkout) : null,
      live: args.live,
    });
    return reply;
  },
});

/**
 * A comment from the live coach on the workout screen (AI Coach subscribers),
 * for the bigger moments of a session: the start, a PR, a finished exercise.
 * The app shows its own template line when this fails or returns null.
 */
export const liveComment = action({
  args: {
    /** What just happened, in plain English (built by the app: src/utils/liveCoach.ts). */
    event: v.string(),
    activeWorkout: workoutValidator,
    /** The coach's previous comments this session. */
    recent: v.array(v.string()),
    language: v.optional(v.string()),
    /** CrewId of the workout's coach. */
    character: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<string | null> => {
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const user = await requireUserInAction(ctx);
    await requireAIAccess(ctx, user);
    await consumeAIQuota(ctx, user, "live");

    const activeWorkout = fromClientWorkout(args.activeWorkout);
    const coach = await workoutCoach(ctx, user, { character: args.character, language: args.language, activeWorkout, chat: false });
    try {
      return await runLiveComment(openai, {
        user,
        ...coach,
        event: args.event,
        activeWorkout,
        recent: args.recent.slice(-10),
        language: args.language,
      });
    } catch (e) {
      console.warn("[liveComment] failed:", e);
      return null;
    }
  },
});

/**
 * The post-workout Aura card. AI Coach subscribers pass the synced workout's
 * `workoutId`. Everyone else, signed in or not, gets one free card a week per
 * device (freeAura.ts): they pass `deviceId` and send the finished `workout`
 * from the device, with a few `recentWorkouts` for comparison, since their
 * data isn't in the cloud. Subscribers whose workout didn't sync in time send
 * it the same way.
 */
export const generateWorkoutAura = action({
  args: {
    workoutId: v.optional(v.id("workouts")),
    workout: v.optional(workoutValidator),
    recentWorkouts: v.optional(v.array(workoutValidator)),
    /** The device's random ID, for the free weekly card. */
    deviceId: v.optional(v.string()),
    /** The app's units, for users without a profile. */
    units: v.optional(v.union(v.literal("metric"), v.literal("imperial"))),
    language: v.optional(v.string()),
    characterMode: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{
    auraTitle: string;
    auraDescription: string;
    durationMin?: number;
    exerciseCount?: number;
    totalVolume?: number;
    totalSets?: number;
    /** A free weekly card (the app adds the RepAI watermark). */
    free?: boolean;
  }> => {
    const openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });

    // No account needed for the free card: signed out, there's no profile.
    const identity = await ctx.auth.getUserIdentity();
    const owner: Doc<"users"> | null = identity
      ? await ctx.runQuery(internal.users.getByAuthId, { authId: identity.subject })
      : null;
    const subscribed = owner ? await hasAIAccess(ctx, owner) : false;
    const free = !subscribed;

    // The session: from the cloud (synced workout) or as sent by the app.
    let session: CoachWorkout;
    if (args.workoutId && owner && subscribed) {
      const full = await ctx.runQuery(internal.coachData.getWorkoutForCoach, { workoutId: args.workoutId });
      if (!full || full.userId !== owner._id) throw new Error("Workout not found");
      session = full.workout;
    } else if (args.workout) {
      session = fromClientWorkout(args.workout);
    } else {
      throw subscriptionRequiredError();
    }

    // Before the try below: its fallback text would hide the limit from the app.
    if (owner && subscribed) await consumeAIQuota(ctx, owner, "aura");

    const done = session.exercises.map((ex) => ex.sets.filter((s) => s.type === "normal" && s.completed));
    const details = {
      exercises: session.exercises,
      totalSets: done.reduce((n, sets) => n + sets.length, 0),
      totalVolume: done.flat().reduce((sum, s) => sum + (s.weight || 0) * (s.reps || 0), 0),
    };
    const durationMin: number | null = session.endTime && session.startTime
      ? Math.round((session.endTime - session.startTime) / 60000)
      : null;

    // Full set-by-set view of this session (plan vs. actual, rest times, notes).
    const units: Units = owner ? unitsOf(owner) : args.units ?? "metric";
    const exerciseSummary = describeWorkout(session, units, Date.now(), "full");

    // Language instruction for the AI
    const lang = args.language || "en";
    const characterMode = args.characterMode || "default";
    const languageInstruction = characterMode === "chad" || characterMode === "kevin"
      ? `Write your response in ${characterLanguage(lang)}, in your own first-person voice.`
      : `Write your response in ${languageCode(lang) === "ar" ? "Egyptian Arabic" : languageName(lang)}.`;

    let personalityAndTask = "";
    let recentWorkoutsContext = "";
    let userGoalContext = "";

    // For the default (coach) mode, fetch recent workout history & user profile
    if (characterMode === "default") {
      try {
        // Include the user's fitness goal from their profile
        if (owner?.goal) {
          userGoalContext = `\nUser's Fitness Goal: ${owner.goal}`;
        }
        if (owner?.name) {
          userGoalContext += `\nUser's Name: ${owner.name}`;
        }

        {
          // Recent history for comparison (same exercises last time, weekly volume):
          // the cloud for subscribers, the device's last workouts for everyone else.
          const now = Date.now();
          const cloud: CoachData | null = owner && subscribed
            ? await ctx.runQuery(internal.coachData.getCoachData, { userId: owner._id, days: 21, maxWorkouts: 12 })
            : null;
          const past = cloud
            ? cloud.workouts.filter((w) => w.id !== args.workoutId && w.id !== session.id)
            : (args.recentWorkouts ?? [])
                .filter((w) => w.id !== session.id && now - w.startTime < 21 * 24 * 60 * 60 * 1000)
                .slice(0, 12)
                .map(fromClientWorkout);
          if (past.length > 0) {
            const pastSummaries = past.slice(0, 6).map((w) => describeWorkout(w, units, now, "brief"));
            const weekly = analyzeRecovery([session, ...past], cloud?.customExercises ?? [], now)
              .filter((r) => r.sets7d > 0)
              .map((r) => `${r.group} ${Math.round(r.sets7d)}`)
              .join(", ");
            recentWorkoutsContext = `\n\nRECENT WORKOUTS (for comparison, newest first):\n${pastSummaries.join("\n")}\n\nHard sets per muscle group in the last 7 days (including today): ${weekly || "n/a"}`;
          } else {
            recentWorkoutsContext = "\n\nNo other workouts in the past 3 weeks — this is their first session in a while.";
          }
        }
      } catch (e) {
        console.warn("[Aura] Could not fetch recent workouts for coach mode:", e);
      }
    }

    // English examples only show the tone: in other languages the model should invent native jokes.
    const examplesNote = "These English examples only show the tone. In any other language, invent titles and comparisons that are natural and funny in that language and culture; never translate these.";
    if (characterMode === "chad") {
      personalityAndTask = `${characterVoice("chad", lang)}

Your task:
1. Give them a brutally honest, roast-style "Gym Archetype" title (e.g., "The Warm-Up Warrior", "The Quarter-Rep King"). ${examplesNote}
2. Compare their total volume to a deliberately small, funny real-world object (e.g., "a baby stroller", "half a shopping cart of excuses"). Pick objects people in that culture know from daily life.
3. Write a 2-sentence roast combining the archetype and the comparison, in your own voice. Make it sting, but make them laugh.`;
    } else if (characterMode === "kevin") {
      personalityAndTask = `${characterVoice("kevin", lang)}

Your task:
1. Give them a passive-aggressive "Gym Archetype" title from someone who hates exercise (e.g., "The Unnecessarily Active", "The Voluntary Sufferer"). ${examplesNote}
2. Compare their total volume to a real-world object, framed as absurdly unnecessary effort (e.g., "you could've just NOT lifted 3 refrigerators today"). Pick objects people in that culture know from daily life.
3. Write a 2-sentence passive-aggressive summary, in your own voice, that makes exercise sound pointless but grudgingly admits they showed up.`;
    } else {
      personalityAndTask = `You are an elite personal fitness coach — the kind that top athletes pay thousands for. You genuinely care about this person's progress and want to see them succeed. You analyze their workout with expert-level insight, compare it against their recent training history and goals, and deliver a verdict that is encouraging, specific, and actionable.

You are NOT sarcastic or funny in this mode. You are warm, motivating, and data-driven — like the best coach they've ever had.${userGoalContext}

Your task:
1. Assign them a powerful, motivating "Session Title" that captures the essence of today's workout (e.g., "Volume PR Crusher", "The Comeback Session", "Consistency King", "Foundation Builder"). Make it feel earned and personal.
2. Write a 3-4 sentence coaching analysis that:
   - Highlights what they did well today (specific exercises, volume, effort, plan completion)
   - Points out one thing to fix if the data shows it: rests far from what the plan or goal needs, missed planned sets, reps below the target range
   - Compares with their recent week if data is available (e.g., "Your volume is up 15% from last session" or "Great to see you hitting legs after focusing on upper body all week")
   - Connects their effort to their fitness goal if known (e.g., "This kind of progressive overload is exactly how you build the muscle you're after")
   - Ends with one specific, actionable tip or encouragement for their next session
   Keep it personal, not generic. Reference their ACTUAL numbers.`;
    }

    const prompt = `
${personalityAndTask}

Today's workout data:
- Duration: ${durationMin ? durationMin + " minutes" : "Unknown"}
- Total Exercises: ${details.exercises.length}
- Total Sets: ${details.totalSets}
- Total Volume Lifted: ${fmtWeight(details.totalVolume, units)}
Session detail (weight×reps; "plan" = what was prescribed; rest = measured time between logged sets):
${exerciseSummary}${recentWorkoutsContext}

IMPORTANT RULES:
- ${languageInstruction}
- Do NOT use any religious references (no "gods", "divine", "blessed", "آلهة", etc.). Keep it purely gym/fitness themed.

Return ONLY a JSON object with this exact structure:
{
  "auraTitle": "The string title here",
  "auraDescription": "The coaching analysis here"
}
Do NOT wrap it in markdown block quotes. Just raw JSON.
`;

    // Free card: reserve this device's card for the week (given back below if the call fails).
    const freeCard = free ? await claimFreeAura(ctx, args.deviceId) : null;

    try {
      const response = await openai.chat.completions.create({
        model: AURA_MODEL,
        messages: [{ role: "user", content: prompt }],
        ...temperatureFor(AURA_MODEL, characterMode === "default" ? 0.6 : 0.8),
        response_format: { type: "json_object" },
      });

      const content = response.choices[0]?.message?.content;
      if (!content) throw new Error("No content generated");

      const parsed = JSON.parse(content);
      const auraTitle = parsed.auraTitle || "The Mystery Lifter";
      const auraDescription = parsed.auraDescription || "We couldn't analyze this workout, but we respect the grind.";

      // Keep it on the synced workout.
      if (args.workoutId && subscribed) {
        await ctx.runMutation(internal.workouts.updateWorkoutAura, {
          workoutId: args.workoutId,
          auraTitle,
          auraDescription,
        });
      }

      return {
        auraTitle,
        auraDescription,
        durationMin: durationMin ?? undefined,
        exerciseCount: details.exercises.length,
        totalVolume: Math.round(details.totalVolume),
        totalSets: details.totalSets,
        ...(free ? { free: true } : {}),
      };
    } catch (e) {
      console.error("Failed to generate aura:", e);
      // A free card that failed isn't counted: let the app show an error and retry.
      if (freeCard) {
        await ctx.runMutation(internal.freeAura.release, { cardId: freeCard });
        throw e;
      }
      return {
        auraTitle: "The Quiet Grinder",
        auraDescription: "You moved weight today. No jokes, just respect.",
      };
    }
  },
});
