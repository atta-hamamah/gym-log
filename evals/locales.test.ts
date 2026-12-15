/**
 * Every app language is complete: the app, the backend and the locale files
 * list the same languages, every text exists in each of them with the same
 * placeholders, and dates follow each language's own order.
 *
 * Run: npm test
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { format } from "date-fns";
import { ja, ko, ptBR } from "date-fns/locale";
import { LANGUAGE_CODES, languageName } from "../convex/language";
import { HUMOR } from "../convex/personas";
import { crewTitle } from "../convex/push";
import { CREW } from "../src/companions/roster";
import { localPattern } from "../src/utils/datePatterns";

const DIR = join(__dirname, "../src/i18n/locales");
const load = (lang: string) => JSON.parse(readFileSync(join(DIR, `${lang}.json`), "utf8"));
const leaves = (obj: any, prefix = ""): [string, string][] =>
  Object.entries(obj).flatMap(([k, v]) => (typeof v === "string" ? [[prefix + k, v] as [string, string]] : leaves(v, `${prefix}${k}.`)));
const placeholders = (s: string) => [...s.matchAll(/{{(\w+)}}/g)].map((m) => m[1]).sort();

test("the app, the backend and the locale files list the same languages", () => {
  const expected = [...LANGUAGE_CODES].sort();
  assert.deepEqual(readdirSync(DIR).map((f) => f.replace(".json", "")).sort(), expected);
  const app = readFileSync(join(__dirname, "../src/i18n/index.ts"), "utf8").match(/SUPPORTED_LANGUAGES = \[([^\]]+)\]/)![1];
  assert.deepEqual([...app.matchAll(/'(\w+)'/g)].map((m) => m[1]).sort(), expected);
});

test("every language has every app text, with the same placeholders", () => {
  const en = leaves(load("en"));
  for (const lang of LANGUAGE_CODES) {
    const texts = new Map(leaves(load(lang)));
    for (const [key, text] of en) {
      const line = texts.get(key);
      if (!line?.trim()) assert.fail(`${lang} is missing ${key}`);
      // "1 day" can leave the number out ("يوم واحد").
      if (!key.endsWith("_one")) assert.deepEqual(placeholders(line), placeholders(text), `${lang} ${key}: placeholders differ from English`);
    }
  }
});

test("every language has its own name, humor and notification titles", () => {
  for (const lang of LANGUAGE_CODES) {
    if (lang !== "en") assert.notEqual(languageName(lang), "English", lang);
    assert.ok(HUMOR[lang]?.style.length > 40, `${lang}: no humor`);
    const { characters } = load(lang).crew;
    // The push title opens with the name the app shows (RepAI's adds "Coach").
    for (const id of CREW) assert.ok(crewTitle(lang, id).includes(characters[id].name), `${lang}: ${crewTitle(lang, id)} vs ${characters[id].name}`);
  }
});

test("dates follow each language's own order", () => {
  const day = new Date(2026, 11, 5, 14, 30);
  const show = (pattern: string, lang: string, locale?: typeof ja) => format(day, localPattern(pattern, lang), { locale });
  assert.equal(show("EEE, MMM d", "en"), "Sat, Dec 5");
  assert.equal(show("EEE, MMM d", "ja", ja), "12月5日(土)");
  assert.equal(show("EEEE, MMM dd, yyyy · HH:mm", "ja", ja), "2026年12月5日(土曜日) · 14:30");
  assert.equal(show("MMM yyyy · HH:mm", "ko", ko), "2026년 12월 · 14:30");
  assert.equal(show("MMM d, HH:mm", "ko", ko), "12월 5일, 14:30");
  assert.equal(show("MMM dd, yyyy", "pt", ptBR), "5 de dez de 2026");
  assert.equal(show("MMM d, yyyy", "de"), "5. Dec 2026");
  for (const lang of LANGUAGE_CODES) {
    for (const p of ["EEE", "dd", "EEEE", "EEEEE"]) assert.equal(localPattern(p, lang), p);
  }
});
