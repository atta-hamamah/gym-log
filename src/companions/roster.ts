/**
 * The Crew: the AI characters the user can chat with, how they unlock, and
 * when they may message the user outside the app.
 *
 * Pure data and functions shared by the app and Convex (keep this file free
 * of React Native imports), so both agree on ids, unlock points and timing.
 * Who each character is (their voice in every language, what they think of
 * each other) lives in convex/personas.ts.
 */
import { localTime, zonedTime } from '../notifications/nudges';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// ── The characters ───────────────────────────────────────

/** In unlock order. */
export const CREW = ['repai', 'chad', 'maya', 'kevin', 'frank', 'zara'] as const;
export type CrewId = (typeof CREW)[number];

export type CrewTone = 'primary' | 'accent' | 'success' | 'secondary' | 'warning' | 'danger';

export interface CrewInfo {
  emoji: string;
  /** Color family in the app (src/theme/tones.ts). */
  tone: CrewTone;
  /** Points needed to unlock. */
  unlockAt: number;
  /** Grammatical gender, for prompts ("him" / "her"). */
  gender: 'm' | 'f' | 'n';
}

export const CREW_INFO: Record<CrewId, CrewInfo> = {
  repai: { emoji: '✨', tone: 'primary', unlockAt: 0, gender: 'n' },
  chad: { emoji: '🔥', tone: 'accent', unlockAt: 10, gender: 'm' },
  maya: { emoji: '🌿', tone: 'success', unlockAt: 80, gender: 'f' },
  kevin: { emoji: '🛋️', tone: 'secondary', unlockAt: 200, gender: 'm' },
  frank: { emoji: '🧔', tone: 'warning', unlockAt: 450, gender: 'm' },
  zara: { emoji: '⚡', tone: 'danger', unlockAt: 900, gender: 'f' },
};

export function isCrewId(id: unknown): id is CrewId {
  return typeof id === 'string' && (CREW as readonly string[]).includes(id);
}

// ── Points ───────────────────────────────────────────────

/** Points per finished workout of at least MIN_WORKOUT_MINUTES. */
export const POINTS_PER_WORKOUT = 10;
/** Workouts that count per day (so empty workouts can't be farmed). */
export const MAX_WORKOUTS_PER_DAY = 2;
export const MIN_WORKOUT_MINUTES = 10;
/** Bonus for a week (Monday to Sunday, UTC) with at least CONSISTENT_WEEK_WORKOUTS counted workouts. */
export const POINTS_PER_CONSISTENT_WEEK = 20;
export const CONSISTENT_WEEK_WORKOUTS = 3;
/** Points per day the user chatted with anyone in the crew. */
export const POINTS_PER_CHAT_DAY = 3;

export interface PointsBreakdown {
  points: number;
  workouts: number;
  consistentWeeks: number;
  chatDays: number;
}

/** UTC day number of a timestamp. */
export const utcDay = (t: number) => Math.floor(t / DAY);
/** Week number (weeks start on Monday; 1970-01-01, day 0, was a Thursday). */
export const weekOfDay = (day: number) => Math.floor((day + 3) / 7);

/** Points from finished workouts and the number of days the user chatted. */
export function pointsFor(workouts: { startTime: number; endTime?: number }[], chatDays: number): PointsBreakdown {
  const perDay = new Map<number, number>();
  for (const w of workouts) {
    if (!w.endTime || w.endTime - w.startTime < MIN_WORKOUT_MINUTES * MINUTE) continue;
    const day = utcDay(w.startTime);
    perDay.set(day, Math.min(MAX_WORKOUTS_PER_DAY, (perDay.get(day) ?? 0) + 1));
  }
  const perWeek = new Map<number, number>();
  let counted = 0;
  for (const [day, n] of perDay) {
    counted += n;
    const week = weekOfDay(day);
    perWeek.set(week, (perWeek.get(week) ?? 0) + n);
  }
  const consistentWeeks = [...perWeek.values()].filter(n => n >= CONSISTENT_WEEK_WORKOUTS).length;
  const days = Math.max(0, Math.floor(chatDays));
  return {
    points: counted * POINTS_PER_WORKOUT + consistentWeeks * POINTS_PER_CONSISTENT_WEEK + days * POINTS_PER_CHAT_DAY,
    workouts: counted,
    consistentWeeks,
    chatDays: days,
  };
}

/** Characters a points total unlocks, in unlock order. */
export function unlockedFor(points: number): CrewId[] {
  return CREW.filter(id => points >= CREW_INFO[id].unlockAt);
}

/** The next character to unlock (not yet in `unlocked`), with progress toward it. */
export function nextUnlock(points: number, unlocked: readonly string[]): { id: CrewId; at: number; from: number; progress: number } | null {
  let from = 0;
  for (const id of CREW) {
    const at = CREW_INFO[id].unlockAt;
    if (unlocked.includes(id)) {
      from = Math.max(from, at);
      continue;
    }
    const span = Math.max(1, at - from);
    return { id, at, from, progress: Math.max(0, Math.min(1, (points - from) / span)) };
  }
  return null;
}

// ── Settings: one place for every notification and the crew ──

export type ChatLevel = 'quiet' | 'balanced' | 'chatty';
export const CHAT_LEVELS: ChatLevel[] = ['quiet', 'balanced', 'chatty'];

export interface CharacterSettings {
  /** Off = paused: hidden from the hub's main list, can't be messaged, never messages, never mentioned. */
  active: boolean;
  /** May send messages and reminders outside the app. */
  canMessage: boolean;
}

export interface CrewSettings {
  /** Every notification from the app (reminders, crew messages, the rest timer alarm). */
  master: boolean;
  /** The end-of-rest alarm notification (the in-app sound always plays). */
  restAlarm: boolean;
  /** Training reminders (plan day, comeback, usual day, weekly recap...). */
  reminders: boolean;
  /** Who sends reminders: any active character, or one of them. */
  reminderFrom: 'any' | CrewId;
  /** Social messages from the crew (check-ins, questions, banter, reactions). */
  messages: boolean;
  level: ChatLevel;
  /** Local hours with no messages: from quietStart (inclusive) to quietEnd (exclusive). */
  quietStart: number;
  quietEnd: number;
  characters: Record<CrewId, CharacterSettings>;
  /** Who coaches on the workout screen: one character, or a different one each workout. */
  workoutCoach: WorkoutCoach;
}

export type WorkoutCoach = CrewId | 'random';

export const DEFAULT_CREW_SETTINGS: CrewSettings = {
  master: true,
  restAlarm: true,
  reminders: true,
  reminderFrom: 'any',
  messages: true,
  level: 'chatty',
  quietStart: 22,
  quietEnd: 8,
  characters: Object.fromEntries(CREW.map(id => [id, { active: true, canMessage: true }])) as Record<CrewId, CharacterSettings>,
  workoutCoach: 'repai',
};

/** Fill in anything missing (older stored settings, new characters). */
export function normalizeCrewSettings(raw: Partial<CrewSettings> | null | undefined): CrewSettings {
  const s = { ...DEFAULT_CREW_SETTINGS, ...(raw ?? {}) };
  const hour = (h: unknown, fallback: number) => (Number.isInteger(h) && (h as number) >= 0 && (h as number) <= 23 ? (h as number) : fallback);
  const characters = {} as Record<CrewId, CharacterSettings>;
  for (const id of CREW) {
    const c = raw?.characters?.[id];
    // RepAI is the coach: it can't be paused.
    characters[id] = {
      active: id === 'repai' ? true : c?.active ?? true,
      canMessage: c?.canMessage ?? true,
    };
  }
  return {
    master: s.master !== false,
    restAlarm: s.restAlarm !== false,
    reminders: s.reminders !== false,
    reminderFrom: s.reminderFrom === 'any' || isCrewId(s.reminderFrom) ? s.reminderFrom : 'any',
    messages: s.messages !== false,
    level: CHAT_LEVELS.includes(s.level) ? s.level : DEFAULT_CREW_SETTINGS.level,
    quietStart: hour(s.quietStart, 22),
    quietEnd: hour(s.quietEnd, 8),
    characters,
    workoutCoach: s.workoutCoach === 'random' || isCrewId(s.workoutCoach) ? s.workoutCoach : 'repai',
  };
}

/** Characters the user can talk to: unlocked and not paused. RepAI is always there. */
export function availableCrew(settings: CrewSettings, unlocked: readonly string[]): CrewId[] {
  return CREW.filter(id => id === 'repai' || (unlocked.includes(id) && settings.characters[id].active));
}

/**
 * Who coaches a workout. A chosen character who's paused (or not unlocked)
 * leaves it to RepAI. "Random" depends only on the workout, so the same coach
 * stays for the whole session, on every screen.
 */
export function workoutCoachFor(settings: CrewSettings, unlocked: readonly string[], workoutId: string): CrewId {
  const crew = availableCrew(settings, unlocked);
  if (settings.workoutCoach !== 'random') return crew.includes(settings.workoutCoach) ? settings.workoutCoach : 'repai';
  let hash = 2166136261;
  for (let i = 0; i < workoutId.length; i++) hash = Math.imul(hash ^ workoutId.charCodeAt(i), 16777619) >>> 0;
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507) >>> 0;
  return crew[((hash ^ (hash >>> 13)) >>> 0) % crew.length];
}

/** Characters that may message the user right now (unlocked, active, allowed). */
export function messagingCrew(settings: CrewSettings, unlocked: readonly string[]): CrewId[] {
  return CREW.filter(id => unlocked.includes(id) && settings.characters[id].active && settings.characters[id].canMessage);
}

/** Who sends a training reminder on a given day, or null when nobody may. */
export function reminderSender(settings: CrewSettings, unlocked: readonly string[], day: number): CrewId | null {
  if (!settings.master || !settings.reminders) return null;
  const crew = messagingCrew(settings, unlocked);
  if (crew.length === 0) return null;
  if (settings.reminderFrom !== 'any') return crew.includes(settings.reminderFrom) ? settings.reminderFrom : null;
  return crew[((day % crew.length) + crew.length) % crew.length];
}

// ── Messages outside the app: when ───────────────────────

/** Social messages per local day, by level (training reminders are separate). */
export const LEVEL_DAILY_CAP: Record<ChatLevel, number> = { quiet: 0, balanced: 1, chatty: 3 };
/** Minimum time between two social messages. */
export const MIN_GAP_MS = 3 * HOUR;
/** Social messages stop after this long without the user opening the app or replying. */
export const INACTIVE_MS = 14 * DAY;

/** Whether a local hour falls in quiet hours (the range may wrap past midnight). */
export function isQuietHour(hour: number, start: number, end: number): boolean {
  if (start === end) return false;
  return start < end ? hour >= start && hour < end : hour >= start || hour < end;
}

export interface OutreachTiming {
  now: number;
  settings: CrewSettings;
  timeZone?: string;
  /** Social messages already sent on the user's current local day. */
  sentToday: number;
  lastSentAt?: number;
  /** Last time the user opened the app or wrote to the crew. */
  lastActiveAt?: number;
  /** 0..1, random. */
  rand: number;
}

/** Whether the crew may send a social message at all (settings and activity). */
export function socialAllowed(t: Pick<OutreachTiming, 'now' | 'settings' | 'lastActiveAt'>): boolean {
  const s = t.settings;
  if (!s.master || !s.messages || LEVEL_DAILY_CAP[s.level] === 0) return false;
  if (t.lastActiveAt !== undefined && t.now - t.lastActiveAt > INACTIVE_MS) return false;
  return true;
}

/**
 * When to consider the next social message: a random time after the minimum
 * gap, spread over the day by level, moved out of quiet hours, and on the next
 * day once today's cap is reached. Null when no messages should be planned.
 */
export function nextOutreachAt(t: OutreachTiming): number | null {
  if (!socialAllowed(t)) return null;
  const { settings, timeZone, rand } = t;
  const cap = LEVEL_DAILY_CAP[settings.level];
  const spread = settings.level === 'chatty' ? 4 * HOUR : 8 * HOUR;
  let at = Math.max(t.now + 30 * MINUTE, (t.lastSentAt ?? 0) + MIN_GAP_MS) + Math.floor(rand * spread);

  // Today's cap reached: start from tomorrow's first awake hour.
  const today = localTime(t.now, timeZone).day;
  if (t.sentToday >= cap && localTime(at, timeZone).day === today) {
    at = zonedTime(today + 1, settings.quietEnd, timeZone) + Math.floor(rand * 3 * HOUR);
  }
  return outOfQuietHours(at, settings, timeZone, rand);
}

/** Move a time that falls in quiet hours to the end of them (plus a little, so it feels natural). */
export function outOfQuietHours(at: number, settings: CrewSettings, timeZone: string | undefined, rand: number): number {
  const lt = localTime(at, timeZone);
  if (!isQuietHour(lt.hour, settings.quietStart, settings.quietEnd)) return at;
  // Quiet hours that wrap past midnight and started tonight end tomorrow; otherwise they end today.
  const endDay = settings.quietStart > settings.quietEnd && lt.hour >= settings.quietStart ? lt.day + 1 : lt.day;
  return zonedTime(endDay, settings.quietEnd, timeZone) + Math.floor(rand * 2 * HOUR);
}

// ── Messages outside the app: what ───────────────────────

export const OUTREACH_KINDS = ['checkIn', 'question', 'banter', 'followUp'] as const;
export type OutreachKind = (typeof OUTREACH_KINDS)[number];

/** Pick who writes: the character who messaged least recently (ties broken by `rand`). */
export function pickSender(candidates: readonly CrewId[], lastMessagedAt: Partial<Record<CrewId, number>>, rand: number): CrewId | null {
  if (candidates.length === 0) return null;
  const sorted = [...candidates].sort((a, b) => (lastMessagedAt[a] ?? 0) - (lastMessagedAt[b] ?? 0));
  const oldest = lastMessagedAt[sorted[0]] ?? 0;
  const tied = sorted.filter(id => (lastMessagedAt[id] ?? 0) === oldest);
  return tied[Math.min(tied.length - 1, Math.floor(rand * tied.length))];
}

/** What a social message is about. Banter needs someone else in the crew to talk about. */
export function pickOutreachKind(rand: number, crewSize: number, hasRecentChat: boolean): OutreachKind {
  const kinds: OutreachKind[] = ['checkIn', 'question'];
  if (crewSize > 1) kinds.push('banter');
  if (hasRecentChat) kinds.push('followUp');
  return kinds[Math.min(kinds.length - 1, Math.floor(rand * kinds.length))];
}
