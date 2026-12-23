import { v } from "convex/values";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { deleteFile, getCurrentUser, requireCurrentUser } from "./users";
import { aiNudgesAllowed, inAITrial } from "./entitlements";
import { chatCardValidator, crewMessageKind, crewSettingsValidator } from "./validators";
import { withPhotoNote } from "../src/utils/chatPhotoNote";
import { nextEpisode, storyDue } from "./crewStory";
import { LANGUAGE_CODES } from "./language";
import {
  CREW,
  CREW_INFO,
  LEVEL_DAILY_CAP,
  MIN_GAP_MS,
  isCrewId,
  isQuietHour,
  messagingCrew,
  nextOutreachAt,
  nextUnlock,
  normalizeCrewSettings,
  pickOutreachKind,
  pickSender,
  pointsFor,
  socialAllowed,
  unlockedFor,
  utcDay,
  type CrewId,
  type CrewSettings,
  type OutreachKind,
} from "../src/companions/roster";
import { isValidTimeZone, localTime } from "../src/notifications/nudges";

/**
 * The crew: AI companions the user chats with (one thread per character),
 * who unlock with points earned by training and message the user outside the
 * app (companionOutreach.ts). The chat replies are written in companionChat.ts.
 *
 * Everything the user can change (who's active, what may reach them, how
 * often) lives in one settings object (CrewSettings, src/companions/roster.ts).
 */

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
/** Messages of a thread sent to the AI with each reply. */
const HISTORY = 20;
/** Lines the user wrote to the rest of the crew that a character may know about. */
const CHATTER_MS = 48 * HOUR;
const MAX_CHATTER = 6;
const DISPATCH_BATCH = 100;
/** During the free trial the crew sends at most this many messages a day ("Balanced"), whatever the setting. */
const TRIAL_OUTREACH_PER_DAY = 1;
/** A user message, as stored (the app caps input at 500 characters). */
const MAX_USER_TEXT = 2000;

type Profile = Doc<"companionProfile">;

// ── Helpers ──────────────────────────────────────────────

async function profileOf(ctx: QueryCtx | MutationCtx, userId: Id<"users">): Promise<Profile | null> {
  return await ctx.db
    .query("companionProfile")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .first();
}

export function settingsOf(profile: Profile | null): CrewSettings {
  return normalizeCrewSettings(profile?.settings as Partial<CrewSettings> | undefined);
}

const pausedOf = (settings: CrewSettings) => CREW.filter((id) => !settings.characters[id].active);

/** The user's time zone: the one the app reported, or the nudge settings' one. */
async function timeZoneOf(ctx: QueryCtx | MutationCtx, profile: Profile | null, userId: Id<"users">): Promise<string> {
  if (profile?.timeZone) return profile.timeZone;
  const nudge = await ctx.db
    .query("nudgeSettings")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .first();
  return nudge?.timeZone ?? "UTC";
}

async function getOrCreateProfile(ctx: MutationCtx, userId: Id<"users">): Promise<{ profile: Profile; created: boolean }> {
  const existing = await profileOf(ctx, userId);
  if (existing) return { profile: existing, created: false };
  const now = Date.now();
  const id = await ctx.db.insert("companionProfile", {
    userId,
    unlocked: ["repai"],
    introduced: ["repai"],
    points: 0,
    chatDays: 0,
    lastRead: {},
    settings: settingsOf(null),
    lastActiveAt: now,
    updatedAt: now,
  });
  return { profile: (await ctx.db.get(id))!, created: true };
}

/**
 * Recompute points and unlock what they earn (unlocks are never taken back).
 * Each new character introduces themselves with a first message; `silent`
 * (first-time backfill of an existing history) skips the notifications.
 */
async function refreshPoints(ctx: MutationCtx, profile: Profile, silent: boolean): Promise<Profile> {
  const workouts = await ctx.db
    .query("workouts")
    .withIndex("by_userId", (q) => q.eq("userId", profile.userId))
    .collect();
  const { points } = pointsFor(workouts, profile.chatDays);
  const fresh = unlockedFor(points).filter((id) => !profile.unlocked.includes(id));
  if (points === profile.points && fresh.length === 0) return profile;

  const unlocked = [...profile.unlocked, ...fresh];
  await ctx.db.patch(profile._id, { points, unlocked, updatedAt: Date.now() });
  fresh
    .filter((id) => !profile.introduced.includes(id))
    .forEach((character, i) => {
      // One after the other, so several unlocks at once don't arrive as a burst.
      void ctx.scheduler.runAfter((silent ? 2 : 90) * 1000 * i + 5000, internal.companionOutreach.sendIntro, {
        userId: profile.userId,
        character,
        silent,
      });
    });
  return { ...profile, points, unlocked };
}

/** Plan the next social message (or none) from the current settings and counts. */
async function planOutreach(ctx: MutationCtx, profile: Profile, timeZone: string): Promise<void> {
  const now = Date.now();
  const today = localTime(now, timeZone).day;
  const next = nextOutreachAt({
    now,
    settings: settingsOf(profile),
    timeZone,
    sentToday: profile.outreachDay === today ? profile.outreachCount ?? 0 : 0,
    lastSentAt: profile.lastOutreachAt,
    lastActiveAt: profile.lastActiveAt,
    rand: Math.random(),
  });
  await ctx.db.patch(profile._id, { nextOutreachAt: next ?? undefined });
}

// ── Public API (the app) ─────────────────────────────────

export interface CrewMember {
  id: CrewId;
  status: "locked" | "active" | "paused";
  unlockAt: number;
  last: { text: string; role: "user" | "character"; at: number; photo: boolean } | null;
  unread: number;
}

/** The Crew hub: points, next unlock, and every character's chat preview. */
export const home = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user) return null;
    const profile = await profileOf(ctx, user._id);
    const settings = settingsOf(profile);
    const unlocked = profile?.unlocked ?? ["repai"];
    const points = profile?.points ?? 0;

    const characters: CrewMember[] = [];
    let unreadTotal = 0;
    for (const id of CREW) {
      const isUnlocked = unlocked.includes(id);
      let last: CrewMember["last"] = null;
      let unread = 0;
      if (isUnlocked) {
        const latest = await ctx.db
          .query("companionMessages")
          .withIndex("by_userId_character_createdAt", (q) => q.eq("userId", user._id).eq("character", id))
          .order("desc")
          .first();
        if (latest) last = { text: latest.text.slice(0, 160), role: latest.role, at: latest.createdAt, photo: !!latest.photo };
        const since = profile?.lastRead[id] ?? 0;
        const newer = await ctx.db
          .query("companionMessages")
          .withIndex("by_userId_character_createdAt", (q) =>
            q.eq("userId", user._id).eq("character", id).gt("createdAt", since))
          .take(20);
        unread = newer.filter((m) => m.role === "character").length;
        if (settings.characters[id].active) unreadTotal += unread;
      }
      characters.push({
        id,
        status: !isUnlocked ? "locked" : settings.characters[id].active ? "active" : "paused",
        unlockAt: CREW_INFO[id].unlockAt,
        last,
        unread,
      });
    }

    return {
      ready: !!profile,
      points,
      unlocked,
      next: nextUnlock(points, unlocked),
      characters,
      unreadTotal,
      settings,
    };
  },
});

/** One character's chat, oldest first (the last `limit` messages). */
export const messages = query({
  args: { character: v.string(), limit: v.optional(v.float64()) },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx);
    if (!user || !isCrewId(args.character)) return [];
    const limit = Math.max(1, Math.min(args.limit ?? 60, 300));
    const rows = await ctx.db
      .query("companionMessages")
      .withIndex("by_userId_character_createdAt", (q) => q.eq("userId", user._id).eq("character", args.character))
      .order("desc")
      .take(limit);
    return await Promise.all(
      rows.reverse().map(async (m) => ({
        id: m._id,
        role: m.role,
        text: m.text,
        kind: m.kind,
        at: m.createdAt,
        voice: !!m.voice,
        photo: m.photo ? await ctx.storage.getUrl(m.photo) : null,
        cards: m.cards ?? [],
      })),
    );
  },
});

/**
 * The app opened (or came back): create the profile on first use, catch up
 * points and unlocks, remember the user's time zone and language, and plan
 * the next message from the crew.
 */
export const appOpened = mutation({
  args: { timeZone: v.optional(v.string()), language: v.optional(v.string()) },
  handler: async (ctx, args): Promise<void> => {
    const user = await requireCurrentUser(ctx);
    const { profile, created } = await getOrCreateProfile(ctx, user._id);
    const patch: Partial<Profile> = { lastActiveAt: Date.now() };
    if (args.timeZone && args.timeZone.length <= 64 && isValidTimeZone(args.timeZone)) patch.timeZone = args.timeZone;
    if (args.language) {
      const lang = args.language.split("-")[0].toLowerCase();
      if (LANGUAGE_CODES.includes(lang)) patch.language = lang;
    }
    await ctx.db.patch(profile._id, patch);
    const fresh = await refreshPoints(ctx, { ...profile, ...patch }, created);
    const stale = fresh.nextOutreachAt === undefined || fresh.nextOutreachAt < Date.now() - 6 * HOUR;
    if (stale) await planOutreach(ctx, fresh, patch.timeZone ?? (await timeZoneOf(ctx, fresh, user._id)));
  },
});

export const markRead = mutation({
  args: { character: v.string() },
  handler: async (ctx, args): Promise<void> => {
    const user = await requireCurrentUser(ctx);
    if (!isCrewId(args.character)) return;
    const profile = await profileOf(ctx, user._id);
    if (!profile) return;
    const now = Date.now();
    await ctx.db.patch(profile._id, { lastRead: { ...profile.lastRead, [args.character]: now }, lastActiveAt: now });
  },
});

/** Save the Notifications & Crew settings (and re-plan the crew's messages). */
export const updateSettings = mutation({
  args: { settings: crewSettingsValidator },
  handler: async (ctx, args): Promise<void> => {
    const user = await requireCurrentUser(ctx);
    const { profile } = await getOrCreateProfile(ctx, user._id);
    const settings = normalizeCrewSettings(args.settings as Partial<CrewSettings>);
    await ctx.db.patch(profile._id, { settings, updatedAt: Date.now() });
    await planOutreach(ctx, { ...profile, settings }, await timeZoneOf(ctx, profile, user._id));
  },
});

/** Delete a message and its photo. */
async function deleteMessage(ctx: MutationCtx, m: Doc<"companionMessages">): Promise<void> {
  if (m.photo) await deleteFile(ctx, m.photo);
  await ctx.db.delete(m._id);
}

/** Delete one character's chat. */
export const clearThread = mutation({
  args: { character: v.string() },
  handler: async (ctx, args): Promise<void> => {
    const user = await requireCurrentUser(ctx);
    if (!isCrewId(args.character)) return;
    const rows = await ctx.db
      .query("companionMessages")
      .withIndex("by_userId_character_createdAt", (q) => q.eq("userId", user._id).eq("character", args.character))
      .take(1000);
    for (const m of rows) await deleteMessage(ctx, m);
  },
});

/**
 * Report a crew member's message as harmful or wrong: keep a copy for us to
 * review (messageReports) and take it out of the chat, so the user doesn't
 * see it again and the character doesn't build on it.
 */
export const reportMessage = mutation({
  args: { messageId: v.id("companionMessages") },
  handler: async (ctx, args): Promise<void> => {
    const user = await requireCurrentUser(ctx);
    const message = await ctx.db.get(args.messageId);
    if (!message || message.userId !== user._id || message.role !== "character") return;
    const profile = await profileOf(ctx, user._id);
    await ctx.db.insert("messageReports", {
      userId: user._id,
      character: message.character,
      text: message.text,
      kind: message.kind,
      ...(profile?.language ? { language: profile.language } : {}),
      messageAt: message.createdAt,
      createdAt: Date.now(),
    });
    await deleteMessage(ctx, message);
    console.warn(`[crew] Message from ${message.character} reported by user ${user._id}`);
  },
});

// ── Internal: chats (companionChat.ts) ───────────────────

export interface ChatContext {
  unlocked: string[];
  settings: CrewSettings;
  paused: CrewId[];
  timeZone: string;
  language: string;
  history: { role: "user" | "character"; text: string; at: number }[];
  chatter: { character: CrewId; text: string; at: number }[];
  /** Episodes of the crew's story the user has heard (crewStory.ts). */
  storyTold: number;
  chatDays: number;
}

/** What a character knows for a reply: their thread, the crew, and what the user told the others lately. */
export const chatContext = internalQuery({
  args: { userId: v.id("users"), character: v.string() },
  handler: async (ctx, args): Promise<ChatContext> => {
    const profile = await profileOf(ctx, args.userId);
    const settings = settingsOf(profile);
    const paused = pausedOf(settings);
    const thread = await ctx.db
      .query("companionMessages")
      .withIndex("by_userId_character_createdAt", (q) => q.eq("userId", args.userId).eq("character", args.character))
      .order("desc")
      .take(HISTORY);
    const recent = await ctx.db
      .query("companionMessages")
      .withIndex("by_userId_createdAt", (q) => q.eq("userId", args.userId).gt("createdAt", Date.now() - CHATTER_MS))
      .order("desc")
      .take(100);
    const chatter = recent
      .filter((m) => m.role === "user" && m.character !== args.character && isCrewId(m.character) && !paused.includes(m.character))
      .slice(0, MAX_CHATTER)
      .reverse()
      .map((m) => ({ character: m.character as CrewId, text: withPhotoNote(m.text, !!m.photo, m.photoNote), at: m.createdAt }));
    return {
      unlocked: profile?.unlocked ?? ["repai"],
      settings,
      paused,
      timeZone: await timeZoneOf(ctx, profile, args.userId),
      language: profile?.language ?? "en",
      history: thread.reverse().map((m) => ({ role: m.role, text: withPhotoNote(m.text, !!m.photo, m.photoNote), at: m.createdAt })),
      chatter,
      storyTold: profile?.story?.told ?? 0,
      chatDays: profile?.chatDays ?? 0,
    };
  },
});

/** Store the user's message; a new chat day adds points (and may unlock someone). */
export const recordUserMessage = internalMutation({
  args: {
    userId: v.id("users"),
    character: v.string(),
    text: v.string(),
    voice: v.optional(v.boolean()),
    photo: v.optional(v.id("_storage")),
  },
  handler: async (ctx, args): Promise<Id<"companionMessages">> => {
    const now = Date.now();
    const { profile } = await getOrCreateProfile(ctx, args.userId);
    const id = await ctx.db.insert("companionMessages", {
      userId: args.userId,
      character: args.character,
      role: "user",
      text: args.text.slice(0, MAX_USER_TEXT),
      kind: "chat",
      ...(args.voice ? { voice: true } : {}),
      ...(args.photo ? { photo: args.photo } : {}),
      createdAt: now,
    });
    const day = utcDay(now);
    const newDay = profile.lastChatDay !== day;
    const patch: Partial<Profile> = {
      lastActiveAt: now,
      lastRead: { ...profile.lastRead, [args.character]: now },
      ...(newDay ? { chatDays: profile.chatDays + 1, lastChatDay: day } : {}),
    };
    await ctx.db.patch(profile._id, patch);
    if (newDay) await refreshPoints(ctx, { ...profile, ...patch }, false);
    return id;
  },
});

/** Remember what a photo showed, for the AI's later replies (chatCards.ts). */
export const setPhotoNote = internalMutation({
  args: { messageId: v.id("companionMessages"), note: v.string() },
  handler: async (ctx, args): Promise<void> => {
    // The user may have cleared the chat in the meantime.
    if (await ctx.db.get(args.messageId)) await ctx.db.patch(args.messageId, { photoNote: args.note });
  },
});

/** Store a character's message (a chat reply, or one they sent on their own). */
export const insertCharacterMessage = internalMutation({
  args: {
    userId: v.id("users"),
    character: v.string(),
    text: v.string(),
    kind: crewMessageKind,
    cards: v.optional(v.array(chatCardValidator)),
    /** For a story message: the episode it tells. Only now does it count as told, so a failed AI call doesn't skip one. */
    episode: v.optional(v.float64()),
  },
  handler: async (ctx, { episode, ...args }): Promise<void> => {
    const now = Date.now();
    await ctx.db.insert("companionMessages", { ...args, role: "character", createdAt: now });
    const profile = await profileOf(ctx, args.userId);
    if (!profile) return;
    if (episode !== undefined) {
      await ctx.db.patch(profile._id, { story: { told: Math.max(profile.story?.told ?? 0, episode + 1), at: now } });
    }
    if (args.kind === "chat") {
      // The user is in the chat waiting for this reply: it's read.
      await ctx.db.patch(profile._id, { lastRead: { ...profile.lastRead, [args.character]: now } });
    } else {
      await ctx.db.patch(profile._id, { lastMessagedAt: { ...(profile.lastMessagedAt ?? {}), [args.character]: now } });
    }
  },
});

/** After workouts are synced (sync.pushWorkouts): points and unlocks. */
export const refreshUnlocks = internalMutation({
  args: { userId: v.id("users") },
  handler: async (ctx, args): Promise<void> => {
    const { profile, created } = await getOrCreateProfile(ctx, args.userId);
    await refreshPoints(ctx, profile, created);
  },
});

// ── Internal: messages outside the app (companionOutreach.ts) ──

export interface OutreachInfo {
  user: Doc<"users">;
  settings: CrewSettings;
  unlocked: string[];
  paused: CrewId[];
  tokens: string[];
  timeZone: string;
  language: string;
  points: number;
}

export const outreachInfo = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, args): Promise<OutreachInfo | null> => {
    const user = await ctx.db.get(args.userId);
    const profile = await profileOf(ctx, args.userId);
    if (!user || !profile) return null;
    const tokens = await ctx.db
      .query("pushTokens")
      .withIndex("by_userId", (q) => q.eq("userId", args.userId))
      .collect();
    const settings = settingsOf(profile);
    return {
      user,
      settings,
      unlocked: profile.unlocked,
      paused: pausedOf(settings),
      tokens: tokens.map((t) => t.token),
      timeZone: await timeZoneOf(ctx, profile, args.userId),
      language: profile.language ?? "en",
      points: profile.points,
    };
  },
});

/** No device to send to: plan nothing until the app opens again (appOpened re-plans). */
export const stopOutreach = internalMutation({
  args: { userId: v.id("users") },
  handler: async (ctx, args): Promise<void> => {
    const profile = await profileOf(ctx, args.userId);
    if (profile) await ctx.db.patch(profile._id, { nextOutreachAt: undefined });
  },
});

export interface OutreachClaim {
  character: CrewId;
  kind: OutreachKind | "story";
  /** For banter: who it's about. */
  about?: CrewId;
  /** For the story: which episode (a position in crewStory.STORY). */
  episode?: number;
}

/**
 * Reserve a social message (or a workout reaction) before spending an AI
 * call: checks the settings, today's cap, the gap and quiet hours, picks who
 * writes and about what, and plans the next one. When the crew's story has a
 * new episode due, it takes this slot (never an extra message). Null when
 * nothing may go out.
 */
export const claimOutreach = internalMutation({
  args: { userId: v.id("users"), reaction: v.boolean() },
  handler: async (ctx, args): Promise<OutreachClaim | null> => {
    const profile = await profileOf(ctx, args.userId);
    if (!profile) return null;
    const settings = settingsOf(profile);
    const timeZone = await timeZoneOf(ctx, profile, args.userId);
    const now = Date.now();
    const local = localTime(now, timeZone);
    const sentToday = profile.outreachDay === local.day ? profile.outreachCount ?? 0 : 0;
    const user = await ctx.db.get(args.userId);
    const trial = !!user && inAITrial(user);

    const allowed =
      socialAllowed({ now, settings, lastActiveAt: profile.lastActiveAt }) &&
      sentToday < Math.min(LEVEL_DAILY_CAP[settings.level], trial ? TRIAL_OUTREACH_PER_DAY : Infinity) &&
      now - (profile.lastOutreachAt ?? 0) >= (args.reaction ? HOUR : MIN_GAP_MS - 5 * MINUTE) &&
      !isQuietHour(local.hour, settings.quietStart, settings.quietEnd);
    const candidates = messagingCrew(settings, profile.unlocked);
    if (!allowed || candidates.length === 0) {
      if (!args.reaction) await planOutreach(ctx, profile, timeZone);
      return null;
    }

    const episode =
      !args.reaction && storyDue({ now, story: profile.story, lastActiveAt: profile.lastActiveAt, unlocked: profile.unlocked })
        ? nextEpisode(profile.story?.told ?? 0, candidates, pausedOf(settings))
        : null;
    const character = episode?.teller ?? pickSender(candidates, profile.lastMessagedAt ?? {}, Math.random())!;
    const userLines = await ctx.db
      .query("companionMessages")
      .withIndex("by_userId_createdAt", (q) => q.eq("userId", args.userId).gt("createdAt", now - CHATTER_MS))
      .take(50);
    // Banter is about someone else the user has met (and hasn't paused).
    const pool = CREW.filter((id) => id !== character && profile.unlocked.includes(id) && settings.characters[id].active);
    const kind = episode ? "story" : pickOutreachKind(Math.random(), pool.length + 1, userLines.some((m) => m.role === "user"));
    const about = kind === "banter" && pool.length ? pool[Math.floor(Math.random() * pool.length)] : undefined;

    const updated: Profile = {
      ...profile,
      outreachDay: local.day,
      outreachCount: sentToday + 1,
      lastOutreachAt: now,
      lastMessagedAt: { ...(profile.lastMessagedAt ?? {}), [character]: now },
    };
    await ctx.db.patch(profile._id, {
      outreachDay: updated.outreachDay,
      outreachCount: updated.outreachCount,
      lastOutreachAt: now,
      lastMessagedAt: updated.lastMessagedAt,
    });
    await planOutreach(ctx, updated, timeZone);
    return { character, kind, ...(about ? { about } : {}), ...(episode ? { episode: episode.index } : {}) };
  },
});

/** A character introduces themselves only once. */
export const claimIntro = internalMutation({
  args: { userId: v.id("users"), character: v.string() },
  handler: async (ctx, args): Promise<boolean> => {
    const profile = await profileOf(ctx, args.userId);
    if (!profile || profile.introduced.includes(args.character) || !profile.unlocked.includes(args.character)) return false;
    await ctx.db.patch(profile._id, { introduced: [...profile.introduced, args.character] });
    return true;
  },
});

/** Every 15 minutes (crons.ts): start a social message for each user whose time has come. */
export const dispatchOutreach = internalMutation({
  args: {},
  handler: async (ctx): Promise<void> => {
    const now = Date.now();
    const due = await ctx.db
      .query("companionProfile")
      .withIndex("by_nextOutreachAt", (q) => q.gt("nextOutreachAt", 0).lte("nextOutreachAt", now))
      .take(DISPATCH_BATCH);

    let queued = 0;
    for (const p of due) {
      // Not due again until the claim plans the real next time (or this one fails).
      await ctx.db.patch(p._id, { nextOutreachAt: now + 2 * HOUR });
      const user = await ctx.db.get(p.userId);
      if (!user || !aiNudgesAllowed(user, now)) {
        await ctx.db.patch(p._id, { nextOutreachAt: undefined });
        continue;
      }
      await ctx.scheduler.runAfter(queued++ * 700, internal.companionOutreach.sendSocial, { userId: p.userId });
    }
    if (due.length === DISPATCH_BATCH) {
      await ctx.scheduler.runAfter(0, internal.companions.dispatchOutreach, {});
    }
  },
});
