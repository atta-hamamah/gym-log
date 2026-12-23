/**
 * Checks on what users send the AI besides text: voice messages and photos.
 * Used by voice.ts, ai.ts and companionChat.ts.
 */
import { ConvexError } from "convex/values";
import type OpenAI from "openai";

/** Longest voice message. The app stops recording at 60 seconds; a little slack for the recorder. */
export const MAX_VOICE_SECONDS = 63;
/** 60 s at the app's 32 kbps is ~250 KB. */
export const MAX_VOICE_BYTES = 1_000_000;
/** The app sends JPEGs of at most 1024 px, usually 100-300 KB. */
export const MAX_PHOTO_BYTES = 1_500_000;

export const VOICE_REJECTED = "VOICE_REJECTED";
export const PHOTO_REJECTED = "PHOTO_REJECTED";

/**
 * Length in seconds of an MP4 / M4A recording, read from its header ("mvhd"
 * box), or null when it isn't one. Checked before paying for the transcript,
 * which is billed by the minute.
 */
export function m4aSeconds(data: ArrayBuffer): number | null {
  const bytes = new Uint8Array(data);
  const view = new DataView(data);
  const isAt = (i: number, tag: string) => [...tag].every((c, k) => bytes[i + k] === c.charCodeAt(0));
  if (bytes.length < 40 || !isAt(4, "ftyp")) return null;
  for (let i = 8; i + 36 <= bytes.length; i++) {
    if (bytes[i] !== 0x6d || !isAt(i, "mvhd")) continue;
    // After the tag: version (1 byte), flags (3), created, modified, timescale, duration.
    const long = bytes[i + 4] === 1;
    const at = i + 8 + (long ? 16 : 8);
    if (at + (long ? 12 : 8) > bytes.length) return null;
    const timescale = view.getUint32(at);
    const duration = long ? Number(view.getBigUint64(at + 4)) : view.getUint32(at + 4);
    return timescale > 0 ? duration / timescale : null;
  }
  return null;
}

export function checkVoice(audio: ArrayBuffer): void {
  const seconds = audio.byteLength <= MAX_VOICE_BYTES ? m4aSeconds(audio) : null;
  if (seconds === null || seconds > MAX_VOICE_SECONDS) throw new ConvexError({ code: VOICE_REJECTED });
}

export function checkPhoto(photo: ArrayBuffer): void {
  const [a, b, c] = new Uint8Array(photo.slice(0, 3));
  const jpeg = a === 0xff && b === 0xd8 && c === 0xff;
  if (!jpeg || photo.byteLength > MAX_PHOTO_BYTES) throw new ConvexError({ code: PHOTO_REJECTED });
}

/** A photo as the chat model takes it. */
export function photoUrl(photo: ArrayBuffer): string {
  return `data:image/jpeg;base64,${Buffer.from(photo).toString("base64")}`;
}

/** Refuse sexual photos before they're stored or answered (OpenAI's moderation is free). */
export async function moderatePhoto(openai: OpenAI, url: string): Promise<void> {
  let sexual = false;
  try {
    const { results } = await openai.moderations.create({
      model: "omni-moderation-latest",
      input: [{ type: "image_url", image_url: { url } }],
    });
    const c = results[0]?.categories;
    sexual = !!c && (c.sexual || c["sexual/minors"]);
  } catch (e) {
    // The check is down: don't take a photo we couldn't look at.
    console.error("[photo] Moderation failed:", e);
    throw new Error("Could not check the photo");
  }
  if (sexual) throw new ConvexError({ code: PHOTO_REJECTED });
}

/** The user's message for the chat model, with the photo when there is one. */
export function userTurn(text: string, url?: string): OpenAI.ChatCompletionUserMessageParam {
  if (!url) return { role: "user", content: text };
  return {
    role: "user",
    content: [
      { type: "text", text: text || "(They sent this photo without a message.)" },
      { type: "image_url", image_url: { url, detail: "high" } },
    ],
  };
}
