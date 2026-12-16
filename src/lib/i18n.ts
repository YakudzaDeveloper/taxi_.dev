// Ilova tarjimalari: qoraqalpoq tili ilova ichida, qolganlari kerak bo'lganda yuklanadi.
import kaa from '../../shared/i18n/kaa';
import { fmt, isLang, DEFAULT_LANG, pickName, type Dict, type Key, type Lang, type I18nName } from '../../shared/i18n/index';
import { money } from '../../shared/core';

let current: Lang = DEFAULT_LANG;
let dict: Dict = kaa;

const loaders: Record<Lang, () => Promise<{ default: Dict }>> = {
  kaa: async () => ({ default: kaa }),
  uz: () => import('../../shared/i18n/uz'),
  ru: () => import('../../shared/i18n/ru'),
  en: () => import('../../shared/i18n/en'),
};

export async function setLang(lang: string | null | undefined): Promise<Lang> {
  const l: Lang = isLang(lang) ? lang : DEFAULT_LANG;
  if (l !== current || dict !== kaa || l === 'kaa') {
    dict = (await loaders[l]()).default;
    current = l;
  }
  document.documentElement.lang = l === 'kaa' ? 'kaa' : l;
  return l;
}

export function lang(): Lang {
  return current;
}

export function t(key: Key, vars?: Record<string, string | number>): string {
  return fmt(dict, key, vars);
}

export function sum(n: number | null | undefined): string {
  return money(n ?? 0, dict.currency);
}

export function nm(n: I18nName | string | null | undefined): string {
  return pickName(n as any, current);
}

export type { Key, Lang };
