import { format, type Locale } from 'date-fns';
// Per-locale imports: the 'date-fns/locale' barrel would bundle every locale.
import { ar } from 'date-fns/locale/ar';
import { es } from 'date-fns/locale/es';
import { fr } from 'date-fns/locale/fr';
import { hi } from 'date-fns/locale/hi';
import { ptBR } from 'date-fns/locale/pt-BR';
import { de } from 'date-fns/locale/de';
import { tr } from 'date-fns/locale/tr';
import { id } from 'date-fns/locale/id';
import { ja } from 'date-fns/locale/ja';
import { ko } from 'date-fns/locale/ko';
import i18n from '../i18n';
import { localPattern } from './datePatterns';

const LOCALES: Record<string, Locale> = { ar, es, fr, hi, pt: ptBR, de, tr, id, ja, ko };

/**
 * date-fns `format` in the app's current language (English when no locale matches).
 * Patterns are written in English order ("EEE, MMM d") and reordered per language.
 */
export function formatDate(date: Date | number, pattern: string): string {
    return format(date, localPattern(pattern, i18n.language), { locale: LOCALES[i18n.language] });
}
