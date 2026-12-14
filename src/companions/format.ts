/** Short time for a chat preview or bubble: "14:05" today, "Mon" this week, "12 Nov" before. */
export function chatTime(at: number, language: string, now: number = Date.now()): string {
  const d = new Date(at);
  const today = new Date(now);
  const sameDay = d.toDateString() === today.toDateString();
  try {
    if (sameDay) return d.toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit' });
    if (now - at < 6 * 24 * 60 * 60 * 1000) return d.toLocaleDateString(language, { weekday: 'short' });
    return d.toLocaleDateString(language, { day: 'numeric', month: 'short' });
  } catch {
    return sameDay ? `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` : `${d.getDate()}/${d.getMonth() + 1}`;
  }
}

/** Whether two timestamps fall on different calendar days (day separators in a chat). */
export function differentDay(a: number, b: number): boolean {
  return new Date(a).toDateString() !== new Date(b).toDateString();
}

/** Day label for a separator: "Today", "Yesterday" or a date. */
export function dayLabel(at: number, language: string, t: (key: string) => string, now: number = Date.now()): string {
  const d = new Date(at);
  const today = new Date(now);
  if (d.toDateString() === today.toDateString()) return t('crew.today');
  const y = new Date(now - 24 * 60 * 60 * 1000);
  if (d.toDateString() === y.toDateString()) return t('crew.yesterday');
  try {
    return d.toLocaleDateString(language, { weekday: 'long', day: 'numeric', month: 'long' });
  } catch {
    return d.toDateString();
  }
}
