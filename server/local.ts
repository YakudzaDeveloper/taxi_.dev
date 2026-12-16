// Tuman ichidagi taksi: buyurtma → haydovchilarga tarqatish → holatlar → yakun
import { q, q1, type Row } from './db.js';
import { getSettings } from './settings.js';
import { localPrice, roadKm, waitPrice, roundPrice } from '../shared/core.js';
import { t, sum } from './i18n.js';
import { fail } from './errors.js';
import { editMessage, esc, sendMessage } from './tg.js';
import { carLine, displayName, getDriver, openAppBtn, phoneText, say, sayAdmins, type UserRow } from './users.js';
import { langOf } from './i18n.js';

export interface Point {
  placeId?: number | null;
  lat?: number | null;
  lng?: number | null;
  text?: string;
}

interface ResolvedPoint {
  placeId: number | null;
  text: string;
  lat: number | null;
  lng: number | null;
}

async function resolvePoint(p: Point): Promise<ResolvedPoint> {
  if (p?.placeId) {
    const pl = await q1(`select * from places where id = $1`, [p.placeId]);
    if (!pl) fail('err_bad_input');
    return { placeId: pl.id, text: pl.name, lat: pl.lat, lng: pl.lng };
  }
  if (p && typeof p.lat === 'number' && typeof p.lng === 'number' && isFinite(p.lat) && isFinite(p.lng)) {
    // Eng yaqin mahallani nom sifatida ko'rsatamiz
    const near = await q1(
      `select name, (lat - $1)^2 + ((lng - $2) * 0.73)^2 as d2 from places where active and lat is not null order by d2 limit 1`,
      [p.lat, p.lng],
    );
    const label = near && near.d2 < 0.0004 ? `📍 ${near.name}` : '📍';
    return { placeId: null, text: (p.text || label).slice(0, 120), lat: p.lat, lng: p.lng };
  }
  fail('err_bad_input');
}

export async function quote(from: Point, to: Point) {
  const s = await getSettings();
  const a = await resolvePoint(from);
  const b = await resolvePoint(to);
  if (a.lat == null || b.lat == null || a.lng == null || b.lng == null) fail('err_no_price');
  const km = roadKm({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng }, s);
  return { from: a, to: b, distanceKm: km, price: localPrice(km, s), gasOff: s.gasOff };
}

const ACTIVE = `('searching','accepted','arrived','in_progress')`;

export async function activeOrderOf(passengerId: number) {
  return q1(`select * from orders where passenger_id = $1 and status in ${ACTIVE} order by id desc limit 1`, [passengerId]);
}

export async function activeDriverOrder(driverId: number) {
  return q1(`select * from orders where driver_id = $1 and status in ('accepted','arrived','in_progress') order by id desc limit 1`, [driverId]);
}

export async function createOrder(
  passenger: UserRow | null,
  input: { from: Point; to: Point; note?: string; name?: string; phone?: string; source?: string; createdBy?: number },
) {
  if (passenger) {
    if (passenger.blocked) fail('err_blocked', 403);
    if (!passenger.phone) fail('err_no_phone');
    if (await activeOrderOf(passenger.id)) fail('err_already_active');
  }
  const qt = await quote(input.from, input.to);
  const order = await q1(
    `insert into orders(passenger_id, passenger_name, passenger_phone, from_place_id, from_text, from_lat, from_lng,
       to_place_id, to_text, to_lat, to_lng, note, distance_km, price, source, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) returning *`,
    [
      passenger?.id ?? null,
      passenger ? displayName(passenger) : (input.name || '').slice(0, 80),
      passenger ? passenger.phone : (input.phone || '').replace(/[^\d+]/g, '').slice(0, 20),
      qt.from.placeId,
      qt.from.text,
      qt.from.lat,
      qt.from.lng,
      qt.to.placeId,
      qt.to.text,
      qt.to.lat,
      qt.to.lng,
      (input.note || '').slice(0, 200),
      qt.distanceKm,
      qt.price,
      input.source || 'app',
      input.createdBy ?? null,
    ],
  );
  await dispatch(order!);
  return order!;
}

/** Bo'sh haydovchilarga bot orqali taklif yuboradi. */
export async function dispatch(order: Row) {
  const drivers = await q(
    `select d.user_id, u.lang from drivers d join users u on u.id = d.user_id
     where d.status = 'approved' and d.is_online and not d.is_demo and not u.blocked
       and d.user_id <> $1
       and not exists (select 1 from orders o where o.driver_id = d.user_id and o.status in ('accepted','arrived','in_progress'))
       and not exists (select 1 from trips tr where tr.driver_id = d.user_id and tr.status = 'departed')`,
    [order.passenger_id ?? 0],
  );
  for (const d of drivers) {
    const L = langOf(d);
    const note = order.note ? `\n📝 ${esc(order.note)}` : '';
    const text = t(L, 'bot_new_order', {
      id: order.id,
      from: esc(order.from_text),
      to: esc(order.to_text),
      price: sum(L, order.price) + (order.distance_km ? ` · ${order.distance_km} km` : ''),
      note,
    });
    const mid = await sendMessage(d.user_id, text, {
      keyboard: [[{ text: t(L, 'accept'), callback_data: `acc:${order.id}` }], [openAppBtn(L, `/driver`)]],
    });
    await q(`insert into order_offers(order_id, driver_id, message_id) values ($1,$2,$3) on conflict (order_id, driver_id) do update set message_id = excluded.message_id`, [
      order.id,
      d.user_id,
      mid,
    ]);
  }
}

async function closeOffers(orderId: number, exceptDriver: number | null) {
  const offers = await q(`select o.driver_id, o.message_id, u.lang from order_offers o join users u on u.id = o.driver_id where o.order_id = $1`, [orderId]);
  for (const o of offers) {
    if (o.driver_id === exceptDriver || !o.message_id) continue;
    await editMessage(o.driver_id, o.message_id, t(langOf(o), 'bot_order_taken', { id: orderId }));
  }
  await q(`delete from order_offers where order_id = $1`, [orderId]);
}

export async function orderView(order: Row) {
  const s = await getSettings();
  let driver: Row | null = null;
  if (order.driver_id) {
    driver = await q1(
      `select d.full_name, d.car_model, d.car_color, d.car_plate, u.phone, u.rating_sum, u.rating_count, u.id
       from drivers d join users u on u.id = d.user_id where d.user_id = $1`,
      [order.driver_id],
    );
  }
  const liveWait = order.wait_started_at ? Math.floor((Date.now() - new Date(order.wait_started_at).getTime()) / 1000) : 0;
  const waitSec = (order.wait_seconds || 0) + liveWait;
  const wp = order.status === 'completed' ? order.wait_price : waitPrice(waitSec, s);
  return {
    ...order,
    wait_total_seconds: waitSec,
    wait_price_live: wp,
    total_live: order.final_price ?? roundPrice(order.price + wp, 1),
    driver,
    waitPerMin: s.local.waitPerMin,
    waitFreeMin: s.local.waitFreeMin,
  };
}

export async function acceptOrder(driverId: number, orderId: number) {
  const d = await getDriver(driverId);
  if (!d || d.status !== 'approved') fail('err_driver_not_approved', 403);
  if (await activeDriverOrder(driverId)) fail('err_driver_busy');
  const order = await q1(
    `update orders set driver_id = $1, status = 'accepted', accepted_at = now()
     where id = $2 and status = 'searching' and coalesce(passenger_id, 0) <> $1 returning *`,
    [driverId, orderId],
  );
  if (!order) fail('order_taken', 409);
  await closeOffers(orderId, driverId);
  const drvUser = await q1(`select * from users where id = $1`, [driverId]);
  await say(order.passenger_id, (L) => ({
    text: t(L, 'bot_order_accepted_p', { name: esc(d.full_name), car: esc(carLine(d)), phone: phoneText(drvUser?.phone) }),
    keyboard: [[openAppBtn(L, `/order/${order.id}`)]],
  }));
  await say(driverId, (L) => ({
    text: t(L, 'bot_order_accepted_d', {
      id: order.id,
      name: esc(order.passenger_name),
      phone: phoneText(order.passenger_phone),
      from: esc(order.from_text),
      to: esc(order.to_text),
      price: sum(L, order.price),
    }),
    keyboard: [[openAppBtn(L, `/driver/order/${order.id}`)]],
  }));
  return order;
}

type DriverAction = 'arrived' | 'wait_start' | 'wait_stop' | 'start' | 'complete' | 'cancel';

export async function driverAction(driverId: number, orderId: number, action: DriverAction) {
  const s = await getSettings();
  const o = await q1(`select * from orders where id = $1 and driver_id = $2`, [orderId, driverId]);
  if (!o) fail('err_not_found', 404);
  const d = await getDriver(driverId);
  let updated: Row | null = null;

  const stopWait = `wait_seconds = wait_seconds + coalesce(extract(epoch from (now() - wait_started_at))::int, 0), wait_started_at = null`;

  switch (action) {
    case 'arrived':
      updated = await q1(`update orders set status = 'arrived', arrived_at = now() where id = $1 and status = 'accepted' returning *`, [orderId]);
      if (updated) await say(o.passenger_id, (L) => ({ text: t(L, 'bot_order_arrived', { car: esc(carLine(d)) }), keyboard: [[openAppBtn(L, `/order/${orderId}`)]] }));
      break;
    case 'wait_start':
      updated = await q1(
        `update orders set wait_started_at = now() where id = $1 and status in ('arrived','in_progress') and wait_started_at is null returning *`,
        [orderId],
      );
      if (updated) await say(o.passenger_id, (L) => ({ text: t(L, 'bot_order_wait', { price: sum(L, s.local.waitPerMin) }), silent: true }));
      break;
    case 'wait_stop':
      updated = await q1(`update orders set ${stopWait} where id = $1 and wait_started_at is not null returning *`, [orderId]);
      break;
    case 'start':
      updated = await q1(`update orders set status = 'in_progress', started_at = now(), ${stopWait} where id = $1 and status = 'arrived' returning *`, [orderId]);
      if (updated) await say(o.passenger_id, (L) => ({ text: t(L, 'bot_order_started') }));
      break;
    case 'complete': {
      updated = await q1(`update orders set ${stopWait} where id = $1 and status in ('arrived','in_progress') returning *`, [orderId]);
      if (updated) {
        const wp = waitPrice(updated.wait_seconds, s);
        const final = updated.price + wp;
        updated = await q1(
          `update orders set status = 'completed', completed_at = now(), wait_price = $2, final_price = $3 where id = $1 returning *`,
          [orderId, wp, final],
        );
        await say(o.passenger_id, (L) => ({
          text: `${t(L, 'bot_order_completed', { price: sum(L, final) })}\n\n${t(L, 'bot_rate_driver')}`,
          keyboard: [starsRow('o', orderId)],
        }));
        await say(driverId, (L) => ({
          text: `${t(L, 'bot_order_completed_d', { id: orderId, price: sum(L, final) })}\n\n${t(L, 'bot_rate_passenger')}`,
          keyboard: o.passenger_id ? [starsRow('op', orderId)] : undefined,
        }));
      }
      break;
    }
    case 'cancel': {
      // Haydovchi voz kechdi → buyurtma qaytadan qidiruvga
      updated = await q1(
        `update orders set status = 'searching', driver_id = null, accepted_at = null, arrived_at = null, searching_since = now(),
           wait_seconds = 0, wait_started_at = null
         where id = $1 and status in ('accepted','arrived') returning *`,
        [orderId],
      );
      if (updated) {
        await say(o.passenger_id, (L) => ({ text: t(L, 'bot_order_driver_left') }));
        await dispatch(updated);
      }
      break;
    }
  }
  if (!updated) fail('err_state', 409);
  return updated;
}

export function starsRow(kind: string, id: number) {
  return [1, 2, 3, 4, 5].map((n) => ({ text: `${n}⭐`, callback_data: `rate:${kind}:${id}:${n}` }));
}

export async function passengerCancel(userId: number, orderId: number) {
  const o = await q1(
    `update orders set status = 'cancelled', cancelled_by = 'passenger', cancelled_at = now(), wait_started_at = null
     where id = $1 and passenger_id = $2 and status in ('searching','accepted','arrived') returning *`,
    [orderId, userId],
  );
  if (!o) fail('err_state', 409);
  await closeOffers(orderId, null);
  if (o.driver_id) await say(o.driver_id, (L) => ({ text: t(L, 'bot_order_cancelled', { id: orderId }) }));
  return o;
}

export async function adminCancel(orderId: number) {
  const o = await q1(
    `update orders set status = 'cancelled', cancelled_by = 'admin', cancelled_at = now(), wait_started_at = null
     where id = $1 and status in ('searching','accepted','arrived','expired') returning *`,
    [orderId],
  );
  if (!o) fail('err_state', 409);
  await closeOffers(orderId, null);
  for (const uid of [o.passenger_id, o.driver_id]) await say(uid, (L) => ({ text: t(L, 'bot_order_cancelled', { id: orderId }) }));
  return o;
}

export async function retryOrder(userId: number | null, orderId: number) {
  const o = await q1(
    `update orders set status = 'searching', searching_since = now() where id = $1 and status = 'expired'
       and ($2::bigint is null or passenger_id = $2) returning *`,
    [orderId, userId],
  );
  if (!o) fail('err_state', 409);
  await dispatch(o);
  return o;
}

/** Cron: haydovchi topilmagan buyurtmalar */
export async function expireOrders() {
  const s = await getSettings();
  const rows = await q(
    `update orders set status = 'expired' where status = 'searching' and searching_since < now() - make_interval(mins => $1) returning *`,
    [s.orderTimeoutMin],
  );
  for (const o of rows) {
    await closeOffers(o.id, null);
    await say(o.passenger_id, (L) => ({
      text: `${t(L, 'bot_order_expired')}\n${t(L, 'expired_hint')}`,
      keyboard: [[{ text: t(L, 'bot_btn_retry'), callback_data: `retry:${o.id}` }], [openAppBtn(L, `/order/${o.id}`)]],
    }));
    await sayAdmins((L) => ({
      text: t(L, 'bot_admin_order_expired', {
        id: o.id,
        name: esc(o.passenger_name),
        phone: phoneText(o.passenger_phone),
        from: esc(o.from_text),
        to: esc(o.to_text),
      }),
    }));
  }
  // Juda eski, tugallanmagan buyurtmalarni yopish (6 soat)
  await q(
    `update orders set status = 'completed', completed_at = now(), final_price = coalesce(final_price, price + wait_price), wait_started_at = null
     where status in ('accepted','arrived','in_progress') and coalesce(started_at, accepted_at) < now() - interval '6 hours'`,
  );
  await q(`update orders set status = 'cancelled', cancelled_by = 'system', cancelled_at = now() where status = 'expired' and searching_since < now() - interval '2 hours'`);
}

export async function availableOrders(driverId: number) {
  return q(
    `select id, from_text, to_text, note, distance_km, price, created_at from orders
     where status = 'searching' and coalesce(passenger_id,0) <> $1 order by id desc limit 20`,
    [driverId],
  );
}
