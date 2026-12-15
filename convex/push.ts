/**
 * Expo's push service (FCM on Android), shared by coach reminders
 * (nudgeAI.ts) and the crew's messages (companionOutreach.ts).
 *
 * Environment (optional): EXPO_ACCESS_TOKEN, if "enhanced push security"
 * is turned on for the project at expo.dev.
 */
import type { CrewId } from "../src/companions/roster";

export interface PushResult {
  status: "ok" | "error";
  id?: string;
  message?: string;
  details?: { error?: string };
}

/** Android channel the crew and the coach write to (the app creates it, see src/services/notifications.ts). */
export const PUSH_CHANNEL = "coach";

/** Longest notification body; the full message is in the chat. */
export const MAX_PUSH_BODY = 180;

/** Notification title per character, as the app shows the names (locales: crew.characters.*.name). */
const CREW_TITLES: Record<string, Record<CrewId, string>> = {
  en: { repai: "RepAI Coach ✨", chad: "Chad 🔥", maya: "Maya 🌿", kevin: "Kevin 🛋️", frank: "Frank 🧔", zara: "Zara ⚡" },
  es: { repai: "Coach RepAI ✨", chad: "Chad 🔥", maya: "Maya 🌿", kevin: "Kevin 🛋️", frank: "Frank 🧔", zara: "Zara ⚡" },
  fr: { repai: "Coach RepAI ✨", chad: "Chad 🔥", maya: "Maya 🌿", kevin: "Kevin 🛋️", frank: "Frank 🧔", zara: "Zara ⚡" },
  hi: { repai: "RepAI कोच ✨", chad: "Chad 🔥", maya: "माया 🌿", kevin: "Kevin 🛋️", frank: "फ्रैंक 🧔", zara: "ज़ारा ⚡" },
  ar: { repai: "مدرب RepAI ✨", chad: "تشاد 🔥", maya: "مايا 🌿", kevin: "كيفن 🛋️", frank: "فرانك 🧔", zara: "زارا ⚡" },
  pt: { repai: "Coach RepAI ✨", chad: "Chad 🔥", maya: "Maya 🌿", kevin: "Kevin 🛋️", frank: "Frank 🧔", zara: "Zara ⚡" },
  de: { repai: "RepAI Coach ✨", chad: "Chad 🔥", maya: "Maya 🌿", kevin: "Kevin 🛋️", frank: "Frank 🧔", zara: "Zara ⚡" },
  tr: { repai: "RepAI Koç ✨", chad: "Chad 🔥", maya: "Maya 🌿", kevin: "Kevin 🛋️", frank: "Frank 🧔", zara: "Zara ⚡" },
  id: { repai: "Pelatih RepAI ✨", chad: "Chad 🔥", maya: "Maya 🌿", kevin: "Kevin 🛋️", frank: "Frank 🧔", zara: "Zara ⚡" },
  ja: { repai: "RepAIコーチ ✨", chad: "チャド 🔥", maya: "マヤ 🌿", kevin: "ケビン 🛋️", frank: "フランク 🧔", zara: "ザラ ⚡" },
  ko: { repai: "RepAI 코치 ✨", chad: "채드 🔥", maya: "마야 🌿", kevin: "케빈 🛋️", frank: "프랭크 🧔", zara: "자라 ⚡" },
};

export function crewTitle(language: string, character: CrewId): string {
  return (CREW_TITLES[language] ?? CREW_TITLES.en)[character];
}

/** Shorten a message for the notification (cut at a word boundary). */
export function pushBody(text: string): string {
  const body = text.trim();
  if (body.length <= MAX_PUSH_BODY) return body;
  const cut = body.slice(0, MAX_PUSH_BODY - 1);
  const space = cut.lastIndexOf(" ");
  return (space > MAX_PUSH_BODY / 2 ? cut.slice(0, space) : cut).trimEnd() + "…";
}

export function expoHeaders(): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json" };
  if (process.env.EXPO_ACCESS_TOKEN) headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;
  return headers;
}

/** Send up to 100 messages; returns one ticket per message, in order. */
export async function sendPush(messages: Record<string, unknown>[]): Promise<PushResult[]> {
  const response = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: expoHeaders(),
    body: JSON.stringify(messages.slice(0, 100)),
  });
  if (!response.ok) throw new Error(`Expo push ${response.status}: ${await response.text()}`);
  const json = (await response.json()) as { data?: PushResult[] };
  return json.data ?? [];
}

/** Tokens Expo says are gone, and tickets to check for delivery receipts later. */
export function sortResults(results: PushResult[], tokens: string[]): { gone: string[]; tickets: { id: string; token: string }[] } {
  const gone = results
    .map((r, i) => (r.status === "error" && r.details?.error === "DeviceNotRegistered" ? tokens[i] : null))
    .filter((t): t is string => !!t);
  const tickets = results
    .map((r, i) => (r.status === "ok" && r.id ? { id: r.id, token: tokens[i] } : null))
    .filter((t): t is { id: string; token: string } => !!t);
  return { gone, tickets };
}
