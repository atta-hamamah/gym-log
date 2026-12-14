import { ConvexError, v } from "convex/values";
import { internalMutation, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { inAITrial, isAllowlisted } from "./entitlements";

/**
 * Fair-use limits for the AI features, so one user can't run up an
 * unbounded OpenAI bill. Counted per user in UTC days and calendar months.
 *
 * Sized on GPT-6.1 Terra's measured costs (evals, Nov 2026: ~$0.004-0.006
 * per chat answer, ~$0.0075 per workout, ~$0.004 per summary). Chat is
 * shared by every crew member and was doubled in Dec 2026 (owner's call):
 * 1,000 chats cost ~$5, and someone maxing every feature ~$7.55/month,
 * above what the yearly plan nets (~$5.58), but real users stay far below
 * (a heavy chatter rarely also maxes the live coach, summaries and plans).
 * Change the numbers here; nothing else needs to change.
 */
export interface AILimit {
  day: number;
  /** null: no monthly limit, only the daily one. */
  month: number | null;
}

export const AI_LIMITS = {
  /**
   * All six crew members together (companionChat.ts) and the old RepAI chat
   * (ai.chat). Daily limit only (owner's call, Dec 2026): at most 100 × 31
   * days ≈ $15 for one user in a month, though real chatters stay far below.
   */
  chat: { day: 100, month: null },
  workout: { day: 10, month: 60 },
  /** Post-workout summaries; switching character (Coach / Chad / Kevin) is another call. */
  aura: { day: 30, month: 200 },
  /** Training plans: building one (~$0.03) and weekly check-ins (~$0.01, about 4 a month). */
  plan: { day: 5, month: 20 },
  /**
   * Live coach comments on the workout screen (~$0.005 each: same context as
   * a chat answer, much shorter reply). The app asks only at big moments, at
   * most 6 a session, so a 5-day-a-week lifter uses ~100 a month.
   */
  live: { day: 20, month: 150 },
} satisfies Record<string, AILimit>;

export type AIFeature = keyof typeof AI_LIMITS;

/**
 * Lower daily limits during the 7-day free trial (entitlements.inAITrial):
 * plenty to try every feature, but a trial that's never paid for costs at
 * most ~$1.85 instead of ~$5. Monthly limits stay the same (a trial is one week).
 */
export const TRIAL_DAY_LIMITS: Record<AIFeature, number> = {
  chat: 20,
  workout: 3,
  aura: 10,
  plan: 2,
  live: 8,
};

/** Limits for a user: the trial lowers the daily ones. */
export function limitsFor(feature: AIFeature, trial: boolean): AILimit {
  const limit: AILimit = AI_LIMITS[feature];
  return trial ? { day: Math.min(limit.day, TRIAL_DAY_LIMITS[feature]), month: limit.month } : limit;
}

export const AI_LIMIT_REACHED = "AI_LIMIT_REACHED";

/** Which limit (if any) blocks one more use. */
export function quotaDecision(used: { day: number; month: number }, limit: AILimit): "ok" | "day" | "month" {
  if (limit.month !== null && used.month >= limit.month) return "month";
  if (used.day >= limit.day) return "day";
  return "ok";
}

/** UTC day key, e.g. "2026-11-02". */
export const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Count one use, unless it would go over a limit (atomic: mutations are transactions). */
export const consume = internalMutation({
  args: {
    userId: v.id("users"),
    feature: v.union(v.literal("chat"), v.literal("workout"), v.literal("aura"), v.literal("plan"), v.literal("live")),
    trial: v.optional(v.boolean()),
  },
  handler: async (ctx, { userId, feature, trial }): Promise<{ ok: true } | { ok: false; period: "day" | "month"; limit: number }> => {
    const today = dayKey(Date.now());
    const monthStart = `${today.slice(0, 8)}01`;
    const rows = await ctx.db
      .query("aiUsage")
      .withIndex("by_userId_feature_day", (q) => q.eq("userId", userId).eq("feature", feature).gte("day", monthStart))
      .collect();
    const todayRow = rows.find((r) => r.day === today);
    const used = { day: todayRow?.count ?? 0, month: rows.reduce((sum, r) => sum + r.count, 0) };

    const limit = limitsFor(feature, !!trial);
    const decision = quotaDecision(used, limit);
    if (decision !== "ok") return { ok: false, period: decision, limit: limit[decision] ?? 0 };

    if (todayRow) await ctx.db.patch(todayRow._id, { count: todayRow.count + 1 });
    else await ctx.db.insert("aiUsage", { userId, feature, day: today, count: 1 });
    return { ok: true };
  },
});

/**
 * For AI actions, after requireAIAccess: counts one use, or throws
 * AI_LIMIT_REACHED (with the period, limit and whether it's the trial's
 * limit) when the user is over. Test / admin accounts (AI_ACCESS_EMAILS) are
 * never limited.
 */
export async function consumeAIQuota(ctx: ActionCtx, user: Doc<"users">, feature: AIFeature): Promise<void> {
  if (isAllowlisted(user.email)) return;
  const trial = inAITrial(user);
  const result = await ctx.runMutation(internal.aiUsage.consume, { userId: user._id, feature, trial });
  if (!result.ok) {
    console.warn(`[aiUsage] ${feature} ${result.period} limit (${result.limit}${trial ? ", trial" : ""}) reached for user ${user._id}`);
    throw new ConvexError({ code: AI_LIMIT_REACHED, feature, period: result.period, limit: result.limit, trial });
  }
}
