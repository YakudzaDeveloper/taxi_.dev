// Davriy ishlar: eslatmalar, vaqti o'tgan buyurtmalar, vznos. Cron yoki har qanday so'rovdan chaqiriladi.
import { q } from './db.js';
import { expireOrders } from './local.js';
import { remindersAndCleanup } from './intercity.js';
import { feeTick } from './fees.js';

export async function runTick(): Promise<{ ran: boolean }> {
  await expireOrders();
  await remindersAndCleanup();
  await feeTick();
  await q(`delete from sent_log where at < now() - interval '30 days'`);
  return { ran: true };
}

/** Oxirgi tekshiruvdan 50 soniya o'tgan bo'lsa ishga tushiradi (bir vaqtda faqat bittasi). */
export async function maybeTick(): Promise<void> {
  const r = await q(
    `insert into kv(k, v) values ('last_tick', to_jsonb(extract(epoch from now())))
     on conflict (k) do update set v = excluded.v
     where (kv.v)::text::numeric < extract(epoch from now()) - 50
     returning k`,
  );
  if (r.length) {
    try {
      await runTick();
    } catch (e: any) {
      console.error('tick failed', e?.message);
    }
  }
}
