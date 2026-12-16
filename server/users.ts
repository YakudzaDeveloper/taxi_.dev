import { q, q1, type Row } from './db.js';
import { env } from './env.js';
import { langOf, t, type Lang } from './i18n.js';
import { sendMessage, type Keyboard, type Btn } from './tg.js';
import { getSettings } from './settings.js';
import { prettyPhone } from '../shared/core.js';
import type { TgUser } from './auth.js';

export interface UserRow {
  id: number;
  first_name: string;
  last_name: string;
  username: string | null;
  phone: string | null;
  lang: string | null;
  blocked: boolean;
  blocked_reason: string | null;
  no_show_count: number;
  late_cancel_count: number;
  rating_sum: number;
  rating_count: number;
  is_demo: boolean;
  created_at: string;
}

export interface DriverRow {
  user_id: number;
  full_name: string;
  status: 'pending' | 'approved' | 'rejected' | 'blocked';
  car_model: string;
  car_color: string;
  car_plate: string;
  is_online: boolean;
  block_reason: string | null;
  no_show_count: number;
  approved_at: string | null;
  is_demo: boolean;
}

export async function upsertTgUser(u: TgUser): Promise<UserRow> {
  const row = await q1<UserRow>(
    `insert into users(id, first_name, last_name, username, last_seen_at)
     values ($1,$2,$3,$4, now())
     on conflict (id) do update set first_name = excluded.first_name, last_name = excluded.last_name,
       username = excluded.username, last_seen_at = now()
     returning *`,
    [u.id, u.first_name || '', u.last_name || '', u.username || null],
  );
  return row!;
}

export async function getUser(id: number): Promise<UserRow | null> {
  return q1<UserRow>(`select * from users where id = $1`, [id]);
}

export async function getDriver(id: number): Promise<DriverRow | null> {
  return q1<DriverRow>(`select * from drivers where user_id = $1`, [id]);
}

export function isOwner(id: number): boolean {
  return env.ownerIds.includes(id);
}

export async function isDispatcher(id: number): Promise<boolean> {
  return !!(await q1(`select 1 from dispatchers where user_id = $1`, [id]));
}

export async function adminIds(): Promise<number[]> {
  const ds = await q<{ user_id: number }>(`select user_id from dispatchers`);
  return [...new Set([...env.ownerIds, ...ds.map((d) => d.user_id)])];
}

export function displayName(u: Partial<UserRow> | null | undefined): string {
  if (!u) return '';
  return [u.first_name, u.last_name].filter(Boolean).join(' ').trim() || (u.username ? `@${u.username}` : `#${u.id}`);
}

export function carLine(d: Partial<DriverRow> | Row | null | undefined): string {
  if (!d) return '';
  return [d.car_model, d.car_color, d.car_plate].filter(Boolean).join(', ');
}

export function appUrl(path = '/'): string {
  return `${env.appUrl}/?p=${encodeURIComponent(path)}`;
}

export function openAppBtn(lang: Lang, path = '/', text?: string): Btn {
  return { text: text || t(lang, 'bot_open'), web_app: { url: appUrl(path) } };
}

export function ratingOf(u: { rating_sum: number; rating_count: number } | null | undefined): number | null {
  if (!u || !u.rating_count) return null;
  return Math.round((u.rating_sum / u.rating_count) * 10) / 10;
}

/** Foydalanuvchiga uning tilida xabar yuboradi. */
export async function say(
  userId: number | null | undefined,
  build: (lang: Lang) => { text: string; keyboard?: Keyboard; silent?: boolean },
): Promise<number | null> {
  if (!userId) return null;
  const u = await q1<{ lang: string | null }>(`select lang from users where id = $1`, [userId]);
  const lang = langOf(u);
  const m = build(lang);
  return sendMessage(userId, m.text, { keyboard: m.keyboard, silent: m.silent });
}

export async function sayAdmins(build: (lang: Lang) => { text: string; keyboard?: Keyboard }): Promise<void> {
  for (const id of await adminIds()) await say(id, build);
}

export function reasonText(lang: Lang, reason: string | null | undefined): string {
  if (reason === 'debt') return t(lang, 'reason_debt');
  if (reason === 'no_show') return t(lang, 'reason_no_show');
  return t(lang, 'reason_admin');
}

/** «Kelmadi» hisobini oshiradi va chegaradan o'tsa bloklaydi. */
export async function addPassengerNoShow(userId: number): Promise<{ n: number; blocked: boolean }> {
  const s = await getSettings();
  const u = await q1<UserRow>(`update users set no_show_count = no_show_count + 1 where id = $1 returning *`, [userId]);
  if (!u) return { n: 0, blocked: false };
  let blocked = false;
  if (u.no_show_count >= s.noShowLimit && !u.blocked) {
    await q(`update users set blocked = true, blocked_reason = 'no_show' where id = $1`, [userId]);
    blocked = true;
    await say(userId, (L) => ({ text: t(L, 'bot_blocked_user', { reason: reasonText(L, 'no_show') }) }));
    await sayAdmins((L) => ({ text: t(L, 'bot_admin_blocked', { name: displayName(u), reason: reasonText(L, 'no_show') }) }));
  }
  return { n: u.no_show_count, blocked };
}

export async function addDriverNoShow(driverId: number): Promise<void> {
  const s = await getSettings();
  const d = await q1<DriverRow>(`update drivers set no_show_count = no_show_count + 1 where user_id = $1 returning *`, [driverId]);
  if (!d) return;
  if (d.no_show_count >= s.noShowLimit && d.status === 'approved') {
    await q(`update drivers set status = 'blocked', block_reason = 'no_show', is_online = false where user_id = $1`, [driverId]);
    await say(driverId, (L) => ({ text: t(L, 'bot_blocked_user', { reason: reasonText(L, 'no_show') }) }));
    await sayAdmins((L) => ({ text: t(L, 'bot_admin_blocked', { name: d.full_name, reason: reasonText(L, 'no_show') }) }));
  }
}

export function phoneText(p: string | null | undefined): string {
  return prettyPhone(p) || '—';
}
