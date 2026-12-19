import { ConvexError, v } from "convex/values";
import { internalMutation, query, type ActionCtx, type QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { dayKey } from "./aiUsage";

/**
 * The free weekly Aura card: anyone without AI Coach gets one AI Aura card
 * every 7 days, no account needed. It's a taste of the AI right after a
 * workout, and the card carries a RepAI watermark, so shared cards bring
 * people to the app.
 *
 * With no account, a card is counted per device: a random ID the app keeps
 * (src/services/deviceId.ts). Reinstalling the app gives a new ID, which is
 * fine at ~$0.004 a card. What keeps the bill bounded is the total daily cap
 * (FREE_AURA_DAILY_CAP, default 2000 cards ≈ $8 a day), however many IDs
 * someone makes up. A card used on UTC day D makes the next one available on
 * day D + 7.
 */
export const FREE_AURA_DAYS = 7;
/** This device's card for the week is used: `nextAt` says when the next one comes. */
export const FREE_AURA_USED = "FREE_AURA_USED";
/** Today's free cards are all given out: try again tomorrow. */
export const FREE_AURA_BUSY = "FREE_AURA_BUSY";

const DAY_MS = 24 * 60 * 60 * 1000;

export function freeAuraDailyCap(): number {
  const n = Number(process.env.FREE_AURA_DAILY_CAP);
  return Number.isFinite(n) && n >= 0 ? n : 2000;
}

/** A device ID the app could have made (a UUID or similar), not arbitrary text. */
export function validDeviceId(id: string): boolean {
  return /^[A-Za-z0-9-]{16,64}$/.test(id);
}

/** When the next free card is available (null: now), from the days cards were used on. */
export function freeAuraNextAt(usedDays: string[], now: number): number | null {
  const windowStart = dayKey(now - (FREE_AURA_DAYS - 1) * DAY_MS);
  const recent = usedDays.filter((d) => d >= windowStart).sort();
  if (recent.length === 0) return null;
  return Date.parse(`${recent[recent.length - 1]}T00:00:00Z`) + FREE_AURA_DAYS * DAY_MS;
}

async function usedDays(ctx: QueryCtx, deviceId: string, now: number): Promise<string[]> {
  const rows = await ctx.db
    .query("freeAuraCards")
    .withIndex("by_deviceId_day", (q) => q.eq("deviceId", deviceId).gte("day", dayKey(now - FREE_AURA_DAYS * DAY_MS)))
    .collect();
  return rows.map((r) => r.day);
}

/** For the Aura screen: whether this device's free card for the week is still there. */
export const status = query({
  args: { deviceId: v.string() },
  handler: async (ctx, { deviceId }): Promise<{ available: boolean; nextAt: number | null }> => {
    if (!validDeviceId(deviceId)) return { available: false, nextAt: null };
    const now = Date.now();
    const nextAt = freeAuraNextAt(await usedDays(ctx, deviceId, now), now);
    return { available: nextAt === null, nextAt };
  },
});

/**
 * Reserve this device's card for the week before the AI call, in one
 * transaction: concurrent requests can't get past the weekly limit or the
 * daily cap. `release` gives it back if the call fails.
 */
export const claim = internalMutation({
  args: { deviceId: v.string() },
  handler: async (ctx, { deviceId }): Promise<
    { ok: true; cardId: Id<"freeAuraCards"> } | { ok: false; reason: "used"; nextAt: number } | { ok: false; reason: "busy" }
  > => {
    const now = Date.now();
    const nextAt = freeAuraNextAt(await usedDays(ctx, deviceId, now), now);
    if (nextAt !== null) return { ok: false, reason: "used", nextAt };
    const day = dayKey(now);
    const today = await ctx.db.query("freeAuraDays").withIndex("by_day", (q) => q.eq("day", day)).unique();
    if ((today?.count ?? 0) >= freeAuraDailyCap()) return { ok: false, reason: "busy" };
    if (today) await ctx.db.patch(today._id, { count: today.count + 1 });
    else await ctx.db.insert("freeAuraDays", { day, count: 1 });
    const cardId = await ctx.db.insert("freeAuraCards", { deviceId, day });
    return { ok: true, cardId };
  },
});

/** The AI call failed: the card doesn't count. */
export const release = internalMutation({
  args: { cardId: v.id("freeAuraCards") },
  handler: async (ctx, { cardId }) => {
    const card = await ctx.db.get(cardId);
    if (!card) return;
    await ctx.db.delete(cardId);
    const today = await ctx.db.query("freeAuraDays").withIndex("by_day", (q) => q.eq("day", card.day)).unique();
    if (today && today.count > 0) await ctx.db.patch(today._id, { count: today.count - 1 });
  },
});

/** Before making a free card: reserves it, or throws FREE_AURA_USED / FREE_AURA_BUSY. */
export async function claimFreeAura(ctx: ActionCtx, deviceId: string | undefined): Promise<Id<"freeAuraCards">> {
  if (!deviceId || !validDeviceId(deviceId)) throw new ConvexError({ code: FREE_AURA_USED, nextAt: null });
  const result = await ctx.runMutation(internal.freeAura.claim, { deviceId });
  if (result.ok) return result.cardId;
  if (result.reason === "busy") {
    console.warn(`[freeAura] daily cap (${freeAuraDailyCap()}) reached`);
    throw new ConvexError({ code: FREE_AURA_BUSY });
  }
  throw new ConvexError({ code: FREE_AURA_USED, nextAt: result.nextAt });
}

/** Daily: drop card rows older than the 7-day window (the per-day totals stay, they're tiny). */
export const cleanup = internalMutation({
  args: {},
  handler: async (ctx) => {
    const cutoff = dayKey(Date.now() - (FREE_AURA_DAYS + 1) * DAY_MS);
    const old = await ctx.db.query("freeAuraCards").withIndex("by_day", (q) => q.lt("day", cutoff)).take(4000);
    for (const row of old) await ctx.db.delete(row._id);
    if (old.length === 4000) await ctx.scheduler.runAfter(0, internal.freeAura.cleanup, {});
  },
});
