import { q, q1 } from './db.js';
import { mergeSettings, type Settings } from '../shared/core.js';

let cache: { at: number; value: Settings } | null = null;

export async function getSettings(fresh = false): Promise<Settings> {
  if (!fresh && cache && Date.now() - cache.at < 5000) return cache.value;
  const row = await q1<{ v: Partial<Settings> }>(`select v from kv where k = 'settings'`);
  const value = mergeSettings(row?.v);
  cache = { at: Date.now(), value };
  return value;
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const cur = await getSettings(true);
  const next = mergeSettings({ ...cur, ...patch, local: { ...cur.local, ...(patch.local || {}) }, homeName: { ...cur.homeName, ...(patch.homeName || {}) } });
  await q(`insert into kv(k, v) values ('settings', $1::jsonb) on conflict (k) do update set v = excluded.v`, [JSON.stringify(next)]);
  cache = { at: Date.now(), value: next };
  return next;
}

export async function kvGet<T = any>(k: string): Promise<T | null> {
  const r = await q1<{ v: T }>(`select v from kv where k = $1`, [k]);
  return r ? r.v : null;
}

export async function kvSet(k: string, v: unknown): Promise<void> {
  await q(`insert into kv(k, v) values ($1, $2::jsonb) on conflict (k) do update set v = excluded.v`, [k, JSON.stringify(v)]);
}

/** Bir martalik amal (eslatma va h.k.) uchun: true qaytarsa — hali bajarilmagan edi. */
export async function once(key: string): Promise<boolean> {
  const r = await q(`insert into sent_log(k) values ($1) on conflict do nothing returning k`, [key]);
  return r.length > 0;
}
