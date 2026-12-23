/**
 * A chat message as the AI reads it later: it saw the photo once, when it was
 * sent, and from then on gets its own one-line note instead (cheaper, and the
 * live coach's photos never leave the phone again). Shared with Convex.
 */
export function withPhotoNote(text: string, hasPhoto: boolean, note?: string): string {
  if (!hasPhoto) return text;
  return `[They sent a photo${note ? `: ${note}` : ''}] ${text}`.trim();
}
