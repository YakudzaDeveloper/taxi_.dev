import type { Dict, Key } from './kaa.js';

export type Lang = 'kaa' | 'uz' | 'ru' | 'en';
export type { Dict, Key };

/** Til tanlash ekranida ko'rinadigan nomlar (har biri o'z tilida). */
export const LANGS: { code: Lang; label: string; flag: string }[] = [
  { code: 'kaa', label: 'Qaraqalpaqsha', flag: '' },
  { code: 'uz', label: 'O‘zbekcha', flag: '' },
  { code: 'ru', label: 'Русский', flag: '' },
  { code: 'en', label: 'English', flag: '' },
];

export const DEFAULT_LANG: Lang = 'kaa';

export function isLang(x: unknown): x is Lang {
  return x === 'kaa' || x === 'uz' || x === 'ru' || x === 'en';
}

/** Matnni oladi va {nom} o'rniga qiymat qo'yadi. */
export function fmt(dict: Dict, key: Key, vars?: Record<string, string | number>): string {
  let s = dict[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  }
  return s;
}

/** Ko'p tilli nom (shahar nomlari uchun). */
export type I18nName = Partial<Record<Lang, string>>;
export function pickName(n: I18nName | string | null | undefined, lang: Lang): string {
  if (!n) return '';
  if (typeof n === 'string') return n;
  return n[lang] || n.kaa || n.uz || n.ru || n.en || '';
}
