import { ConvexError } from 'convex/values';

/**
 * The message to show when the server refused an AI request because the user
 * hit a fair-use limit (convex/aiUsage.ts), or null for any other error.
 * The free trial has lower daily limits, with its own message.
 */
export function aiLimitMessage(error: unknown, t: (key: string) => string): string | null {
  if (error instanceof ConvexError && (error.data as any)?.code === 'AI_LIMIT_REACHED') {
    const data = error.data as any;
    if (data.period === 'month') return t('aiLimit.month');
    return t(data.trial ? 'aiLimit.trialDay' : 'aiLimit.day');
  }
  return null;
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
