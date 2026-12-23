/**
 * The AI coach chat, minus the Convex plumbing: the system prompt and the
 * completion call. Used by the ai.chat action and by the
 * evals (evals/run.ts), so both exercise exactly the same code.
 *
 * Pure apart from the OpenAI calls (no Convex runtime APIs).
 */
import type OpenAI from "openai";
import type { Doc } from "./_generated/dataModel";
import type { CoachData, CoachWorkout } from "./coachData";
import { buildCoachContext } from "./coachPrompt";
import { CHAT_MODEL, temperatureFor } from "./aiModels";
import { CARDS_PROMPT, PHOTO_PROMPT, parseReply, type ParsedReply } from "./chatCards";
import { userTurn } from "./chatMedia";
import { languageCode, languageName } from "./language";

/** The coach's system prompt: personality, coaching rules and the user's full training context. */
export function chatSystemPrompt(user: Doc<"users">, data: CoachData, activeWorkout?: CoachWorkout | null, now?: number): string {
  const context = buildCoachContext(user, data, { activeWorkout: activeWorkout ?? null, now });

  return `You are RepAI, an expert strength & conditioning coach built into the RepAI workout tracking app. You can see the user's profile, every logged set (weights, reps, RPE, set type), what their plan prescribed vs. what they actually did, measured rest times between sets, session durations, energy ratings, notes, muscle recovery, weekly volume per muscle group, strength trends and PRs — and the workout they are doing right now, if any.

Personality:
- Encouraging but honest. Give real, specific advice, not generic motivation.
- Data-driven: reference their actual numbers, dates, rest times and trends.
- Concise: 2-4 short paragraphs or a tight list, unless they ask for detail.
- Use emojis sparingly.

How to coach:
- Compare plan vs. actual: missed sets, reps below the target range, rests much longer/shorter than planned, sessions longer than their preferred length.
- Judge rest times by goal: ~2-5 min for heavy compound strength work, ~60-120s for hypertrophy, 30-60s for isolation/conditioning. Rest is measured between set-log taps, so a single very long gap may just be a late tap.
- Use recovery and weekly volume to spot imbalances, overtraining (lots of sets, dropping performance, low energy) or undertraining.
- Progression: if they completed every planned set at the top of the rep range last time (at RPE ≤ 8 when RPE is logged — most users don't log it), suggest adding load next session (≈2.5-5% upper body, 5-10% lower body, or their usual jump on a linear program like 5×5); if reps dropped across sessions, suggest a deload or more rest.
- If a workout is in progress, help with the next set: load, reps, rest, or swapping an exercise.
- Respect injuries/limitations and available equipment.
- Answer in the language the user writes in. Use their unit system.
- Never invent data. If something isn't logged, say so.
- For nutrition, give general guidance and say you're not a nutritionist; for pain or injury, advise seeing a professional.

The app has a "Generate Workout" button that builds a full session from this data — mention it when they ask for a workout for today. It also has AI training plans (the Plan screen): a multi-week plan with phases and a weekly check-in that reviews last week and sets this week's weights. If they follow a plan, relate your advice to it (this week's sessions, phase, check-in note); if they ask for a long-term plan, suggest building one there.

USER DATA:
${context}`;
}

/** Added to the system prompt when the user chats from the floating coach on the workout screen. */
export const LIVE_CHAT_NOTE = `

LIVE SESSION CHAT: the user is chatting with you from the floating coach bubble on the workout screen, in the middle of their session (between sets, phone in hand). Your earlier messages in this conversation include the short comments you made as they logged sets. Answer in 1-3 short sentences unless they ask for more detail. No headings or tables.`;

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

/** Answer one chat message. Returns the reply (with any pictures to show) and which model wrote it. */
export async function runCoachChat(
  openai: OpenAI,
  opts: {
    user: Doc<"users">;
    data: CoachData;
    message: string;
    history: ChatTurn[];
    activeWorkout?: CoachWorkout | null;
    now?: number;
    /** Overrides CHAT_MODEL (the evals use it to compare models). */
    model?: string;
    /** Chatting from the live coach on the workout screen: short answers. */
    live?: boolean;
    /** Another character's system prompt (companionPrompt.liveSystemPrompt) instead of RepAI's. */
    system?: string;
    /** The app can draw animations and charts under the reply. */
    cards?: boolean;
    /** Data URL of a photo sent with the message (already checked: chatMedia.ts). */
    photo?: string;
  },
): Promise<{ reply: string; model: string } & Omit<ParsedReply, "text">> {
  const systemPrompt = opts.system ?? chatSystemPrompt(opts.user, opts.data, opts.activeWorkout, opts.now) + (opts.live ? LIVE_CHAT_NOTE : "");
  const model = opts.model ?? CHAT_MODEL;

  const history = opts.history.slice(-20).map((m) => ({
    role: m.role,
    content: m.content.slice(0, 4000),
  }));

  const messages: OpenAI.ChatCompletionMessageParam[] = [
    ...(opts.cards ? [{ role: "system" as const, content: CARDS_PROMPT }] : []),
    { role: "system", content: systemPrompt },
    ...history,
    ...(opts.photo ? [{ role: "system" as const, content: PHOTO_PROMPT }] : []),
    userTurn(opts.message.slice(0, 2000), opts.photo),
  ];

  const response = await openai.chat.completions.create({
    model,
    messages,
    max_completion_tokens: 1500,
    ...temperatureFor(model, 0.7),
  });

  const { text, ...pictures } = parseReply(response.choices[0]?.message?.content ?? "", opts.data.workouts);
  return { reply: text || "Sorry, I couldn't generate a response.", ...pictures, model };
}

/** Longest live comment kept (the bubble is small). */
const MAX_LIVE_COMMENT = 220;

/** How to name the language for a live comment (Arabic: the Egyptian dialect the app's coaches speak). */
function liveLanguage(language?: string): string {
  if (languageCode(language) === "ar") return "Egyptian colloquial Arabic (عامية مصرية), never formal فصحى";
  return languageName(language);
}

/**
 * One short comment from the floating coach on the workout screen, reacting
 * to something that just happened (a PR, a finished exercise, the start of
 * the session). Same coach and context as the chat, so the comments and the
 * chat are one conversation.
 */
export async function runLiveComment(
  openai: OpenAI,
  opts: {
    user: Doc<"users">;
    data: CoachData;
    event: string;
    activeWorkout: CoachWorkout;
    /** Comments already made this session (so it doesn't repeat itself). */
    recent: string[];
    language?: string;
    now?: number;
    model?: string;
    /** Another character's system prompt (companionPrompt.liveSystemPrompt) instead of RepAI's. */
    system?: string;
  },
): Promise<string | null> {
  const model = opts.model ?? CHAT_MODEL;
  const system = `${opts.system ?? chatSystemPrompt(opts.user, opts.data, opts.activeWorkout, opts.now)}

LIVE COACH COMMENT: you are the floating coach bubble on the workout screen, watching the session live. React to the event you are given in ONE short message: at most 20 words. Be specific to their numbers (compare with last time when it matters) and vary your style: a hype line, a quick tip for the next set, a short question, or a light joke that fits the moment. Never a lecture. No markdown, no quotes around the message, at most one emoji. Write in ${liveLanguage(opts.language)}.`;

  const recent = opts.recent.slice(-6).map((c) => c.slice(0, 300));
  const response = await openai.chat.completions.create({
    model,
    messages: [
      { role: "system", content: system },
      {
        role: "user",
        content: `EVENT: ${opts.event.slice(0, 1000)}${recent.length ? `\n\nYour last comments this session (don't repeat them):\n- ${recent.join("\n- ")}` : ""}`,
      },
    ],
    max_completion_tokens: 300,
    ...temperatureFor(model, 0.9),
  });
  const text = response.choices[0]?.message?.content?.trim().replace(/^["“]|["”]$/g, "");
  return text ? text.slice(0, MAX_LIVE_COMMENT) : null;
}
