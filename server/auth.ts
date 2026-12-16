import crypto from 'node:crypto';
import { env } from './env.js';

export interface TgUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

/**
 * Telegram Mini App initData imzosini tekshiradi.
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
export function verifySigned(raw: string, botToken = env.botToken, maxAgeSec = 7 * 86400): URLSearchParams | null {
  if (!raw) return null;
  const params = new URLSearchParams(raw);
  const hash = params.get('hash');
  if (!hash) return null;
  const pairs: string[] = [];
  for (const [k, v] of params) if (k !== 'hash') pairs.push(`${k}=${v}`);
  pairs.sort();
  const dataCheck = pairs.join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const calc = crypto.createHmac('sha256', secret).update(dataCheck).digest('hex');
  const a = Buffer.from(calc, 'hex');
  const b = Buffer.from(hash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || Date.now() / 1000 - authDate > maxAgeSec) return null;
  return params;
}

export function userFromInitData(raw: string): TgUser | null {
  const p = verifySigned(raw);
  if (!p) return null;
  try {
    const u = JSON.parse(p.get('user') || 'null');
    if (!u || typeof u.id !== 'number') return null;
    return u as TgUser;
  } catch {
    return null;
  }
}

/** Test uchun: initData yasash (faqat skriptlarda ishlatiladi). */
export function signInitData(user: TgUser, botToken: string, extra: Record<string, string> = {}): string {
  const params = new URLSearchParams({ ...extra, user: JSON.stringify(user), auth_date: String(Math.floor(Date.now() / 1000)) });
  const pairs: string[] = [];
  for (const [k, v] of params) pairs.push(`${k}=${v}`);
  pairs.sort();
  const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  params.set('hash', crypto.createHmac('sha256', secret).update(pairs.join('\n')).digest('hex'));
  return params.toString();
}
