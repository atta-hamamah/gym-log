"use node";

import { v } from "convex/values";
import { action } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireUserInAction } from "./users";
import { requireAIAccess } from "./entitlements";
import { consumeAIQuota } from "./aiUsage";
import OpenAI from "openai";
import { workoutValidator } from "./validators";
import type { CoachData } from "./coachData";
import { analyzeRecovery, describeWorkout, fmtWeight, fromClientWorkout, unitsOf } from "./coachPrompt";
import { runCoachChat, runLiveComment } from "./coachChat";
import { AURA_MODEL, temperatureFor } from "./aiModels";
import { characterLanguage, characterVoice } from "./personas";

/**
 * AI Chat Action
 * Loads the user's training data in one query and answers as the coach
 * (the prompt lives in coachChat.ts, shared with the evals).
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
  },
  handler: async (ctx, args): Promise<string | null> => {
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const user = await requireUserInAction(ctx);
    await requireAIAccess(ctx, user);
    await consumeAIQuota(ctx, user, "live");

    const data: CoachData = await ctx.runQuery(internal.coachData.getCoachData, { userId: user._id });
    try {
      return await runLiveComment(openai, {
        user,
        data,
        event: args.event,
        activeWorkout: fromClientWorkout(args.activeWorkout),
        recent: args.recent.slice(-10),
        language: args.language,
      });
    } catch (e) {
      console.warn("[liveComment] failed:", e);
      return null;
    }
  },
});

export const generateWorkoutAura = action({
  args: {
    workoutId: v.id("workouts"),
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
  }> => {
    const openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });

    const owner = await requireUserInAction(ctx);
    await requireAIAccess(ctx, owner);
    const details: any = await ctx.runQuery(internal.workouts.getWorkoutDetailsForAura, {
      workoutId: args.workoutId,
    });
    if (details.workout.userId !== owner._id) throw new Error("Workout not found");
    // Before the try below: its fallback text would hide the limit from the app.
    await consumeAIQuota(ctx, owner, "aura");

    const durationMin: number | null = details.workout.endTime && details.workout.startTime
      ? Math.round((details.workout.endTime - details.workout.startTime) / 60000)
      : null;

    // Full set-by-set view of this session (plan vs. actual, rest times, notes).
    const units = unitsOf(owner);
    const full = await ctx.runQuery(internal.coachData.getWorkoutForCoach, { workoutId: args.workoutId });
    const exerciseSummary = full ? describeWorkout(full.workout, units, Date.now(), "full") : "";

    // Language instruction for the AI
    const lang = args.language || "en";
    const LANGUAGE_MAP: Record<string, string> = {
      en: "Write your response in English.",
      ar: "Write your response in Egyptian Arabic.",
      fr: "Write your response in French.",
      es: "Write your response in Spanish.",
      hi: "Write your response in Hindi.",
    };
    const characterMode = args.characterMode || "default";
    const languageInstruction = characterMode === "chad" || characterMode === "kevin"
      ? `Write your response in ${characterLanguage(lang)}, in your own first-person voice.`
      : LANGUAGE_MAP[lang] || `Write your response in the language with code: ${lang}.`;

    let personalityAndTask = "";
    let recentWorkoutsContext = "";
    let userGoalContext = "";

    // For the default (coach) mode, fetch recent workout history & user profile
    if (characterMode === "default") {
      try {
        const user = owner;
        const userId = owner._id;
        if (userId) {
          // Include the user's fitness goal from their profile
          if (user?.goal) {
            userGoalContext = `\nUser's Fitness Goal: ${user.goal}`;
          }
          if (user?.name) {
            userGoalContext += `\nUser's Name: ${user.name}`;
          }

          // Recent history for comparison (same exercises last time, weekly volume)
          const data: CoachData = await ctx.runQuery(internal.coachData.getCoachData, { userId, days: 21, maxWorkouts: 12 });
          const past = data.workouts.filter((w) => w.id !== args.workoutId);
          if (past.length > 0) {
            const now = Date.now();
            const pastSummaries = past.slice(0, 6).map((w) => describeWorkout(w, units, now, "brief"));
            const weekly = analyzeRecovery(data.workouts, data.customExercises, now)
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

      // Update the workout in the DB
      await ctx.runMutation(internal.workouts.updateWorkoutAura, {
        workoutId: args.workoutId,
        auraTitle,
        auraDescription,
      });

      return {
        auraTitle,
        auraDescription,
        durationMin: durationMin ?? undefined,
        exerciseCount: details.exercises.length,
        totalVolume: Math.round(details.totalVolume),
        totalSets: details.totalSets,
      };
    } catch (e) {
      console.error("Failed to generate aura:", e);
      return {
        auraTitle: "The Quiet Grinder",
        auraDescription: "You moved weight today. No jokes, just respect.",
      };
    }
  },
});
