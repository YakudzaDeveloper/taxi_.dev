import { q, q1 } from './db.js';
import { fail } from './errors.js';

/**
 * Baholash. kind:
 *  o  — yo'lovchi tuman ichidagi haydovchini baholaydi
 *  op — haydovchi tuman ichidagi yo'lovchini baholaydi
 *  b  — yo'lovchi shaharlararo haydovchini baholaydi
 *  bd — haydovchi shaharlararo yo'lovchini baholaydi
 */
export async function rate(fromUser: number, kind: string, refId: number, stars: number) {
  const st = Math.round(Number(stars));
  if (!(st >= 1 && st <= 5)) fail('err_bad_input');
  let toUser: number | null = null;
  let refKind = '';
  if (kind === 'o' || kind === 'op') {
    const o = await q1(`select passenger_id, driver_id, status from orders where id = $1`, [refId]);
    if (!o || o.status !== 'completed') fail('err_state', 409);
    if (kind === 'o' && o.passenger_id === fromUser) toUser = o.driver_id;
    if (kind === 'op' && o.driver_id === fromUser) toUser = o.passenger_id;
    refKind = kind === 'o' ? 'order' : 'order_d';
  } else if (kind === 'b' || kind === 'bd') {
    const b = await q1(
      `select b.passenger_id, b.status, tr.driver_id from bookings b join trips tr on tr.id = b.trip_id where b.id = $1`,
      [refId],
    );
    if (!b || !['boarded', 'completed'].includes(b.status)) fail('err_state', 409);
    if (kind === 'b' && b.passenger_id === fromUser) toUser = b.driver_id;
    if (kind === 'bd' && b.driver_id === fromUser) toUser = b.passenger_id;
    refKind = kind === 'b' ? 'booking' : 'booking_d';
  }
  if (!toUser) fail('err_forbidden', 403);
  const ins = await q(
    `insert into ratings(from_user, to_user, ref_kind, ref_id, stars) values ($1,$2,$3,$4,$5) on conflict do nothing returning id`,
    [fromUser, toUser, refKind, refId, st],
  );
  if (ins.length) {
    await q(`update users set rating_sum = rating_sum + $2, rating_count = rating_count + 1 where id = $1`, [toUser, st]);
  }
  return { ok: true, stars: st };
}
