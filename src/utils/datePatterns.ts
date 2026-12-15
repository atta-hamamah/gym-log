/**
 * How each language orders a date. Screens write date-fns patterns the English
 * way ("EEE, MMM d, yyyy"); without this, Japanese would read "12月 15, 2026".
 * Languages not listed keep the English order.
 */
interface DateOrder {
    /** Month and day. */
    day: string;
    /** Month, day and year. */
    full: string;
    /** Month and year. */
    month: string;
    /** The weekday goes after the date, in parentheses. */
    weekdayLast?: boolean;
}

const ORDERS: Record<string, DateOrder> = {
    pt: { day: "d 'de' MMM", full: "d 'de' MMM 'de' yyyy", month: "MMM 'de' yyyy" },
    de: { day: 'd. MMM', full: 'd. MMM yyyy', month: 'MMM yyyy' },
    tr: { day: 'd MMM', full: 'd MMM yyyy', month: 'MMM yyyy' },
    id: { day: 'd MMM', full: 'd MMM yyyy', month: 'MMM yyyy' },
    ja: { day: 'M月d日', full: 'yyyy年M月d日', month: 'yyyy年M月', weekdayLast: true },
    ko: { day: 'M월 d일', full: 'yyyy년 M월 d일', month: 'yyyy년 M월', weekdayLast: true },
};

/** "EEE, MMM d" → the same date in `language`'s own order. */
export function localPattern(pattern: string, language: string): string {
    const order = ORDERS[language];
    if (!order) return pattern;
    return pattern
        .replace(/^(?:(E{3,4}), )?MMM dd?(, yyyy)?/, (_match, weekday?: string, year?: string) => {
            const date = year ? order.full : order.day;
            if (!weekday) return date;
            return order.weekdayLast ? `${date}(${weekday})` : `${weekday}, ${date}`;
        })
        .replace(/^MMM yyyy/, order.month);
}
