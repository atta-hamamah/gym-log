import { v } from "convex/values";
import { action } from "./_generated/server";
import { requireUserInAction } from "./users";
import { requireAIAccess } from "./entitlements";
import { consumeAIQuota } from "./aiUsage";
import { TRANSCRIBE_MODEL } from "./aiModels";
import { checkVoice } from "./chatMedia";
import { LANGUAGE_CODES, languageCode } from "./language";

/** Words the transcript should spell right. The model understands them anyway; these settle the spelling. */
const KEYWORDS = ["RepAI", "RPE", "1RM", "PR", "Chad", "Maya", "Kevin", "Frank", "Zara"];

/**
 * A voice message as text. The app then sends the text like any typed
 * message, so a voice message counts against both the "voice" and the "chat"
 * allowance. The recording goes to OpenAI and is never stored.
 * Returns "" when nobody said anything.
 */
export const transcribe = action({
  args: {
    /** M4A, at most 60 seconds. */
    audio: v.bytes(),
    /** App language: a hint, people can speak any language. */
    language: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<string> => {
    const user = await requireUserInAction(ctx);
    await requireAIAccess(ctx, user);
    checkVoice(args.audio);
    await consumeAIQuota(ctx, user, "voice");

    const form = new FormData();
    form.append("model", TRANSCRIBE_MODEL);
    form.append("file", new Blob([args.audio], { type: "audio/mp4" }), "voice.m4a");
    const lang = languageCode(args.language);
    for (const code of new Set([LANGUAGE_CODES.includes(lang) ? lang : "en", "en"])) form.append("languages[]", code);
    for (const word of KEYWORDS) form.append("keywords[]", word);

    // Called directly: the OpenAI package doesn't know this model's "languages" and "keywords" yet.
    const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: form,
    });
    if (!response.ok) {
      console.error(`[voice] Transcription failed: ${response.status} ${(await response.text()).slice(0, 500)}`);
      throw new Error("Transcription failed");
    }
    const { text } = (await response.json()) as { text?: string };
    return (text ?? "").trim().slice(0, 2000);
  },
});
