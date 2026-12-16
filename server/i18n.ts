import kaa from '../shared/i18n/kaa.js';
import uz from '../shared/i18n/uz.js';
import ru from '../shared/i18n/ru.js';
import en from '../shared/i18n/en.js';
import { fmt, isLang, DEFAULT_LANG, pickName, type Dict, type Key, type Lang, type I18nName } from '../shared/i18n/index.js';
import { money } from '../shared/core.js';

const dicts: Record<Lang, Dict> = { kaa, uz, ru, en };

export function langOf(u: { lang?: string | null } | null | undefined): Lang {
  return u && isLang(u.lang) ? u.lang : DEFAULT_LANG;
}

export function t(lang: Lang, key: Key, vars?: Record<string, string | number>): string {
  return fmt(dicts[lang] || dicts[DEFAULT_LANG], key, vars);
}

export function sum(lang: Lang, n: number | null | undefined): string {
  return money(n ?? 0, t(lang, 'currency'));
}

export function cityName(n: I18nName | string | null | undefined, lang: Lang): string {
  return pickName(n as any, lang);
}

export { type Lang, type Key };
