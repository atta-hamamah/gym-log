import { ConvexError } from 'convex/values';

type Translate = (key: string, options?: Record<string, unknown>) => string;

/**
 * The message to show when the server refused an AI request because the user
 * hit a fair-use limit (convex/aiUsage.ts), or null for any other error.
 * The free trial has lower daily limits, with its own message.
 */
export function aiLimitMessage(error: unknown, t: Translate): string | null {
  if (error instanceof ConvexError && (error.data as any)?.code === 'AI_LIMIT_REACHED') {
    const data = error.data as any;
    if (data.feature === 'voice') return t('aiLimit.voice', { limit: data.limit });
    if (data.feature === 'photo') return t('aiLimit.photo', { limit: data.limit });
    if (data.period === 'month') return t('aiLimit.month');
    return t(data.trial ? 'aiLimit.trialDay' : 'aiLimit.day');
  }
  return null;
}

/**
 * What went wrong with a voice message or photo, when it's something the user
 * can act on (a limit, the subscription, a photo that isn't allowed), or null.
 */
export function chatMediaError(error: unknown, t: Translate): string | null {
  const code = error instanceof ConvexError ? (error.data as any)?.code : undefined;
  if (code === 'AI_SUBSCRIPTION_REQUIRED') return t('aiChat.subscriptionRequired');
  if (code === 'PHOTO_REJECTED') return t('chatMedia.photoRejected');
  return aiLimitMessage(error, t);
}

/** The server turned a message away before storing or answering it, so the user can send it again later. */
export function messageRefused(error: unknown): boolean {
  const code = error instanceof ConvexError ? (error.data as any)?.code : undefined;
  return code === 'AI_LIMIT_REACHED' || code === 'AI_SUBSCRIPTION_REQUIRED' || code === 'CREW_UNAVAILABLE';
}

/**
 * Why the server refused a free weekly Aura card (convex/freeAura.ts):
 * "used" (this device's card for the week is gone) or "busy" (today's free
 * cards are all given out), or null for any other error.
 */
export function freeAuraError(error: unknown): 'used' | 'busy' | null {
  if (!(error instanceof ConvexError)) return null;
  const code = (error.data as any)?.code;
  if (code === 'FREE_AURA_USED') return 'used';
  if (code === 'FREE_AURA_BUSY') return 'busy';
  return null;
}
