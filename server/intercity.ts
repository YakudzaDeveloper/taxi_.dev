// Shaharlararo: reys ochish, joy bron qilish, kod bilan o'tirish, «kelmadi», eslatmalar
import { q, q1, tx, type Row } from './db.js';
import { getSettings } from './settings.js';
import { hhmm, ddmm, randomCode, tripSeatPrice, isNight, tzDayStart, type Settings } from '../shared/core.js';
import { t, sum, cityName, langOf, type Lang } from './i18n.js';
import { fail } from './errors.js';
import { esc } from './tg.js';
import { starsRow } from './local.js';
import {
  addDriverNoShow,
  addPassengerNoShow,
  carLine,
  displayName,
  getDriver,
  openAppBtn,
  phoneText,
  ratingOf,
  say,
  sayAdmins,
  type UserRow,
} from './users.js';

const ACTIVE_B = `('booked','boarded')`;

export function routeLabel(trip: Row, lang: Lang, s: Settings): string {
  const home = cityName(s.homeName, lang);
  const city = cityName(trip.city, lang);
  return trip.direction === 'in' ? `${city} → ${home}` : `${home} → ${city}`;
}

export function whenLabel(date: string | Date, lang: Lang): string {
  const d = new Date(date);
  const today = tzDayStart();
  const day = tzDayStart(d);
  const diff = Math.round((day.getTime() - today.getTime()) / 86400000);
  const prefix = diff === 0 ? t(lang, 'today') : diff === 1 ? t(lang, 'tomorrow') : diff === -1 ? t(lang, 'yesterday') : ddmm(d);
  return `${prefix}, ${hhmm(d)}`;
}

const TRIP_SELECT = `
  select tr.*, r.city, r.price_day, r.price_night, r.price_day_nogas, r.price_night_nogas, r.parcel_price, r.km,
    d.full_name as driver_name, d.car_model, d.car_color, d.car_plate,
    u.phone as driver_phone, u.rating_sum, u.rating_count,
    coalesce((select sum(b.seats) from bookings b where b.trip_id = tr.id and b.status in ${ACTIVE_B} and not b.is_parcel), 0)::int as booked,
    exists (select 1 from bookings b where b.trip_id = tr.id and b.status in ${ACTIVE_B} and b.front) as front_taken,
    coalesce((select count(*) from bookings b where b.trip_id = tr.id and b.status in ${ACTIVE_B} and b.is_parcel), 0)::int as parcels
  from trips tr
  join routes r on r.id = tr.route_id
  join drivers d on d.user_id = tr.driver_id
  join users u on u.id = tr.driver_id
`;

export async function loadTrip(tripId: number): Promise<Row | null> {
  return q1(`${TRIP_SELECT} where tr.id = $1`, [tripId]);
}

export function tripPublic(tr: Row, s: Settings) {
  const price = tripSeatPrice(tr, tr.depart_at, s);
  return {
    id: tr.id,
    route_id: tr.route_id,
    city: tr.city,
    direction: tr.direction,
    depart_at: tr.depart_at,
    seats_total: tr.seats_total,
    booked: tr.booked,
    free: Math.max(0, tr.seats_total - tr.booked),
    front_taken: tr.front_taken,
    parcels: tr.parcels,
    status: tr.status,
    note: tr.note,
    price,
    parcel_price: tr.parcel_price,
    night: isNight(tr.depart_at, s),
    gas_off: s.gasOff,
    is_demo: tr.is_demo,
    driver: {
      id: tr.driver_id,
      name: tr.driver_name,
      car_model: tr.car_model,
      car_color: tr.car_color,
      car_plate: tr.car_plate,
      rating: ratingOf(tr),
    },
  };
}

export async function listOpenTrips(filter: { routeId?: number; direction?: string }) {
  const s = await getSettings();
  const params: unknown[] = [];
  let where = `tr.status in ('open','full') and tr.depart_at > now() - interval '30 minutes'`;
  if (filter.routeId) {
    params.push(filter.routeId);
    where += ` and tr.route_id = $${params.length}`;
  }
  if (filter.direction === 'in' || filter.direction === 'out') {
    params.push(filter.direction);
    where += ` and tr.direction = $${params.length}`;
  }
  const rows = await q(`${TRIP_SELECT} where ${where} order by tr.depart_at asc limit 60`, params);
  return rows.map((r) => tripPublic(r, s));
}

export async function createTrip(driverId: number, input: { routeId: number; direction: string; departAt: string; seats?: number; note?: string }) {
  const d = await getDriver(driverId);
  if (!d || d.status !== 'approved') fail('err_driver_not_approved', 403);
  const route = await q1(`select * from routes where id = $1 and active`, [input.routeId]);
  if (!route) fail('err_bad_input');
  const at = new Date(input.departAt);
  if (isNaN(at.getTime()) || at.getTime() < Date.now() - 10 * 60000 || at.getTime() > Date.now() + 8 * 86400000) fail('err_bad_input');
  const seats = Math.min(8, Math.max(1, Math.round(Number(input.seats) || 4)));
  const trip = await q1(
    `insert into trips(driver_id, route_id, direction, depart_at, seats_total, note) values ($1,$2,$3,$4,$5,$6) returning *`,
    [driverId, route.id, input.direction === 'in' ? 'in' : 'out', at, seats, (input.note || '').slice(0, 200)],
  );
  return trip!;
}

export interface BookInput {
  seats?: number;
  front?: boolean;
  pickupPlaceId?: number | null;
  pickupText?: string;
  pickupLat?: number | null;
  pickupLng?: number | null;
  note?: string;
  parcel?: { desc: string } | null;
  // telefon orqali (dispetcher)
  name?: string;
  phone?: string;
  source?: string;
}

export async function book(passenger: UserRow | null, tripId: number, input: BookInput) {
  const s = await getSettings();
  if (passenger) {
    if (passenger.blocked) fail('err_blocked', 403);
    if (!passenger.phone) fail('err_no_phone');
  }
  const isParcel = !!input.parcel;
  const seats = isParcel ? 0 : Math.min(8, Math.max(1, Math.round(Number(input.seats) || 1)));
  let pickupText = (input.pickupText || '').trim().slice(0, 150);
  if (input.pickupPlaceId) {
    const pl = await q1(`select name, landmark from places where id = $1`, [input.pickupPlaceId]);
    if (pl) pickupText = pickupText ? `${pl.name} — ${pickupText}` : pl.name;
  }
  if (!pickupText && input.pickupLat != null) pickupText = '📍';

  const result = await tx(async (t1) => {
    const trip = await t1.q1(`select * from trips where id = $1 for update`, [tripId]);
    if (!trip) fail('err_not_found', 404);
    if (!['open', 'full'].includes(trip.status)) fail('err_trip_departed');
    if (new Date(trip.depart_at).getTime() < Date.now() - 30 * 60000) fail('err_trip_departed');
    if (passenger && trip.driver_id === passenger.id) fail('err_own_trip');
    if (passenger) {
      const dup = await t1.q1(`select id from bookings where trip_id = $1 and passenger_id = $2 and status in ${ACTIVE_B} and is_parcel = $3`, [
        tripId,
        passenger.id,
        isParcel,
      ]);
      if (dup) fail('already_booked');
    }
    const occ = await t1.q1(
      `select coalesce(sum(seats) filter (where not is_parcel),0)::int as booked, bool_or(front) as front_taken,
         array_agg(code) as codes
       from bookings where trip_id = $1 and status in ${ACTIVE_B}`,
      [tripId],
    );
    if (!isParcel && occ.booked + seats > trip.seats_total) fail('err_no_seats');
    if (input.front && occ.front_taken) fail('err_front_taken');
    const route = await t1.q1(`select * from routes where id = $1`, [trip.route_id]);
    const price = isParcel ? route.parcel_price : tripSeatPrice(route, trip.depart_at, s);
    const used = new Set<string>((occ.codes || []).filter(Boolean));
    let code = randomCode();
    while (used.has(code)) code = randomCode();
    const b = await t1.q1(
      `insert into bookings(trip_id, passenger_id, passenger_name, passenger_phone, seats, front, is_parcel, parcel_desc,
         pickup_place_id, pickup_text, pickup_lat, pickup_lng, note, code, price_per_seat, total, source)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) returning *`,
      [
        tripId,
        passenger?.id ?? null,
        passenger ? displayName(passenger) : (input.name || '').slice(0, 80),
        passenger ? passenger.phone : (input.phone || '').replace(/[^\d+]/g, '').slice(0, 20),
        seats,
        !isParcel && !!input.front,
        isParcel,
        isParcel ? (input.parcel?.desc || '').slice(0, 200) : '',
        input.pickupPlaceId || null,
        pickupText,
        input.pickupLat ?? null,
        input.pickupLng ?? null,
        (input.note || '').slice(0, 200),
        code,
        price,
        isParcel ? price : price * seats,
        input.source || 'app',
      ],
    );
    const nowBooked = occ.booked + seats;
    let becameFull = false;
    if (!isParcel && nowBooked >= trip.seats_total && trip.status === 'open') {
      await t1.q(`update trips set status = 'full' where id = $1`, [tripId]);
      becameFull = true;
    }
    return { booking: b!, becameFull };
  });

  const tr = (await loadTrip(tripId))!;
  const b = result.booking;
  // Haydovchiga xabar
  await say(tr.driver_id, (L) => ({
    text: b.is_parcel
      ? t(L, 'bot_parcel_new_d', { trip: tripId, name: esc(b.passenger_name), desc: esc(b.parcel_desc), pickup: esc(b.pickup_text || '—'), phone: phoneText(b.passenger_phone) })
      : t(L, 'bot_booking_new_d', {
          trip: tripId,
          name: esc(b.passenger_name),
          seats: `${b.seats} ${t(L, 'seats_word')}${b.front ? ` (${t(L, 'front_seat')})` : ''}`,
          pickup: esc(b.pickup_text || '—'),
          phone: phoneText(b.passenger_phone),
        }),
    keyboard: [[openAppBtn(L, `/driver/trip/${tripId}`)]],
  }));
  // Yo'lovchiga tasdiq va kod
  await say(b.passenger_id, (L) => ({
    text: t(L, 'bot_booking_created_p', {
      route: routeLabel(tr, L, s),
      time: whenLabel(tr.depart_at, L),
      car: esc(carLine(tr)),
      driver: esc(tr.driver_name),
      phone: phoneText(tr.driver_phone),
      code: b.code,
    }),
    keyboard: [[openAppBtn(L, `/booking/${b.id}`)]],
  }));
  if (result.becameFull) await notifyFull(tripId);
  return b;
}

async function notifyFull(tripId: number) {
  const s = await getSettings();
  const tr = await loadTrip(tripId);
  if (!tr || tr.full_notified) return;
  await q(`update trips set full_notified = true where id = $1`, [tripId]);
  const bs = await q(`select * from bookings where trip_id = $1 and status = 'booked'`, [tripId]);
  for (const b of bs) {
    await say(b.passenger_id, (L) => ({
      text: t(L, 'bot_trip_full', { route: routeLabel(tr, L, s), time: whenLabel(tr.depart_at, L), code: b.code }),
      keyboard: [[openAppBtn(L, `/booking/${b.id}`)]],
    }));
  }
  await say(tr.driver_id, (L) => ({ text: t(L, 'bot_trip_full_d', { trip: tripId }), keyboard: [[openAppBtn(L, `/driver/trip/${tripId}`)]] }));
}

/** Joy bo'shasa, reys yana «ochiq» bo'ladi. */
async function reopenIfFree(tripId: number) {
  await q(
    `update trips set status = 'open', full_notified = false where id = $1 and status = 'full'
       and seats_total > coalesce((select sum(seats) from bookings where trip_id = $1 and status in ${ACTIVE_B} and not is_parcel),0)`,
    [tripId],
  );
}

export async function bookingView(b: Row, viewerIsPassenger = true) {
  const s = await getSettings();
  const tr = await loadTrip(b.trip_id);
  if (!tr) return null;
  const pub = tripPublic(tr, s);
  const livePrice = b.is_parcel ? b.price_per_seat : b.status === 'booked' ? pub.price : b.price_per_seat;
  const rated = viewerIsPassenger && b.passenger_id ? !!(await q1(`select 1 from ratings where from_user = $1 and ref_kind = 'booking' and ref_id = $2`, [b.passenger_id, b.id])) : false;
  return {
    ...b,
    code: viewerIsPassenger ? b.code : undefined,
    price_live: livePrice,
    total_live: b.is_parcel ? livePrice : livePrice * b.seats,
    trip: { ...pub, driver: { ...pub.driver, phone: tr.driver_phone } },
    can_complain: canComplain(b, tr, s),
    rated,
    late_cancel_min: s.freeCancelMin,
  };
}

function canComplain(b: Row, tr: Row, s: Settings): boolean {
  if (b.complained || !b.passenger_id) return false;
  if (b.status === 'missed') return true;
  if (b.status === 'cancelled' && (b.cancelled_by === 'driver' || b.cancelled_by === 'trip')) return true;
  if (b.status === 'booked' && Date.now() > new Date(tr.depart_at).getTime() + s.noShowWaitMin * 60000) return true;
  return false;
}

export async function myActiveBookings(userId: number) {
  const rows = await q(
    `select b.* from bookings b join trips tr on tr.id = b.trip_id
     where b.passenger_id = $1 and (b.status in ${ACTIVE_B} and tr.status in ('open','full','departed'))
     order by tr.depart_at asc limit 10`,
    [userId],
  );
  const out = [];
  for (const b of rows) out.push(await bookingView(b));
  return out.filter(Boolean);
}

export async function passengerCancelBooking(userId: number, bookingId: number) {
  const s = await getSettings();
  const b = await q1(`select b.*, tr.depart_at, tr.driver_id from bookings b join trips tr on tr.id = b.trip_id where b.id = $1 and b.passenger_id = $2`, [
    bookingId,
    userId,
  ]);
  if (!b || b.status !== 'booked') fail('err_state', 409);
  const late = new Date(b.depart_at).getTime() - Date.now() < s.freeCancelMin * 60000;
  await q(`update bookings set status = 'cancelled', cancelled_by = 'passenger', cancelled_at = now(), late_cancel = $2 where id = $1`, [bookingId, late]);
  if (late) await q(`update users set late_cancel_count = late_cancel_count + 1 where id = $1`, [userId]);
  await reopenIfFree(b.trip_id);
  await say(b.driver_id, (L) => ({ text: t(L, 'bot_booking_cancelled_d', { name: esc(b.passenger_name), trip: b.trip_id }) }));
  return { ok: true };
}

export async function confirmGoing(userId: number, bookingId: number) {
  const b = await q1(
    `update bookings set confirmed = true where id = $1 and passenger_id = $2 and status = 'booked' returning *`,
    [bookingId, userId],
  );
  if (!b) fail('err_state', 409);
  const tr = await q1(`select driver_id from trips where id = $1`, [b.trip_id]);
  await say(tr?.driver_id, (L) => ({ text: t(L, 'bot_going_d', { name: esc(b.passenger_name) }), silent: true }));
  return b;
}

export async function complainDriver(userId: number, bookingId: number) {
  const s = await getSettings();
  const b = await q1(`select * from bookings where id = $1 and passenger_id = $2`, [bookingId, userId]);
  if (!b) fail('err_not_found', 404);
  const tr = await q1(`select * from trips where id = $1`, [b.trip_id]);
  if (!canComplain(b, tr, s)) fail('err_state', 409);
  await q(`update bookings set complained = true where id = $1`, [bookingId]);
  await q(`insert into complaints(kind, from_user, against_user, booking_id) values ('driver_no_show', $1, $2, $3)`, [userId, tr.driver_id, bookingId]);
  await addDriverNoShow(tr.driver_id);
  const drv = await getDriver(tr.driver_id);
  await sayAdmins((L) => ({
    text: t(L, 'bot_complaint_admin', { kind: t(L, 'c_driver_no_show'), from: esc(b.passenger_name), against: esc(drv?.full_name || '') }),
    keyboard: [[openAppBtn(L, '/admin/complaints')]],
  }));
  return { ok: true };
}

// ——— Haydovchi tomoni ———

async function ownTrip(driverId: number, tripId: number) {
  const tr = await loadTrip(tripId);
  if (!tr || tr.driver_id !== driverId) fail('err_not_found', 404);
  return tr;
}

export async function driverTripView(driverId: number, tripId: number) {
  const s = await getSettings();
  const tr = await ownTrip(driverId, tripId);
  const bookings = await q(
    `select b.id, b.passenger_id, b.passenger_name, b.passenger_phone, b.seats, b.front, b.is_parcel, b.parcel_desc,
       b.pickup_text, b.pickup_lat, b.pickup_lng, b.note, b.status, b.confirmed, b.driver_arrived_at, b.boarded_at,
       b.price_per_seat, b.total, b.created_at, u.rating_sum, u.rating_count, u.no_show_count,
       exists (select 1 from ratings r where r.from_user = $2 and r.ref_kind = 'booking_d' and r.ref_id = b.id) as rated
     from bookings b left join users u on u.id = b.passenger_id
     where b.trip_id = $1 and b.status not in ('cancelled')
     order by b.created_at asc`,
    [tripId, driverId],
  );
  const pub = tripPublic(tr, s);
  const departMs = new Date(tr.depart_at).getTime();
  return {
    ...pub,
    bookings: bookings.map((b) => {
      const base = b.driver_arrived_at ? new Date(b.driver_arrived_at).getTime() : departMs;
      return {
        ...b,
        rating: ratingOf(b),
        price_live: b.is_parcel ? b.price_per_seat : b.status === 'booked' ? pub.price : b.price_per_seat,
        noshow_at: new Date(base + s.noShowWaitMin * 60000).toISOString(),
      };
    }),
  };
}

export async function boardByCode(driverId: number, tripId: number, code: string) {
  const s = await getSettings();
  const tr = await ownTrip(driverId, tripId);
  if (!['open', 'full', 'departed'].includes(tr.status)) fail('err_state', 409);
  const clean = String(code || '').replace(/\D/g, '');
  const live = tripSeatPrice(tr, tr.depart_at, s);
  const b = await q1(
    `update bookings set status = 'boarded', boarded_at = now(),
       price_per_seat = case when is_parcel then price_per_seat else $3 end,
       total = case when is_parcel then price_per_seat else $3 * seats end
     where trip_id = $1 and code = $2 and status = 'booked' returning *`,
    [tripId, clean, live],
  );
  if (!b) fail('code_wrong');
  await say(b.passenger_id, (L) => ({ text: t(L, 'bot_boarded', { plate: esc(tr.car_plate), driver: esc(tr.driver_name) }) }));
  return b;
}

export async function markArrived(driverId: number, bookingId: number) {
  const b = await q1(
    `update bookings b set driver_arrived_at = coalesce(driver_arrived_at, now()) from trips tr
     where b.id = $1 and tr.id = b.trip_id and tr.driver_id = $2 and b.status = 'booked' returning b.*`,
    [bookingId, driverId],
  );
  if (!b) fail('err_state', 409);
  const d = await getDriver(driverId);
  await say(b.passenger_id, (L) => ({ text: t(L, 'bot_order_arrived', { car: esc(carLine(d)) }) }));
  return b;
}

export async function markNoShow(driverId: number, bookingId: number) {
  const s = await getSettings();
  const b = await q1(
    `select b.*, tr.depart_at, tr.driver_id from bookings b join trips tr on tr.id = b.trip_id where b.id = $1 and tr.driver_id = $2`,
    [bookingId, driverId],
  );
  if (!b || b.status !== 'booked') fail('err_state', 409);
  const base = b.driver_arrived_at ? new Date(b.driver_arrived_at).getTime() : new Date(b.depart_at).getTime();
  if (Date.now() < base + s.noShowWaitMin * 60000) fail('err_too_early');
  await q(`update bookings set status = 'no_show' where id = $1`, [bookingId]);
  await reopenIfFree(b.trip_id);
  await q(`insert into complaints(kind, from_user, against_user, booking_id) values ('passenger_no_show', $1, $2, $3)`, [driverId, b.passenger_id, bookingId]);
  if (b.passenger_id) {
    const r = await addPassengerNoShow(b.passenger_id);
    const tr = (await loadTrip(b.trip_id))!;
    await say(b.passenger_id, (L) => ({ text: t(L, 'bot_noshow_p', { route: routeLabel(tr, L, s), limit: s.noShowLimit, n: r.n }) }));
  }
  return { ok: true };
}

export async function driverRemoveBooking(driverId: number, bookingId: number) {
  const s = await getSettings();
  const b = await q1(
    `update bookings b set status = 'cancelled', cancelled_by = 'driver', cancelled_at = now() from trips tr
     where b.id = $1 and tr.id = b.trip_id and tr.driver_id = $2 and b.status = 'booked' returning b.*`,
    [bookingId, driverId],
  );
  if (!b) fail('err_state', 409);
  await reopenIfFree(b.trip_id);
  const tr = (await loadTrip(b.trip_id))!;
  await say(b.passenger_id, (L) => ({
    text: t(L, 'bot_booking_removed_p', { route: routeLabel(tr, L, s) }),
    keyboard: [[{ text: t(L, 'bot_btn_complain'), callback_data: `cmp:${b.id}` }]],
  }));
  return { ok: true };
}

export async function depart(driverId: number, tripId: number, force: boolean) {
  const s = await getSettings();
  const tr = await ownTrip(driverId, tripId);
  if (!['open', 'full'].includes(tr.status)) fail('err_state', 409);
  const waiting = await q(`select * from bookings where trip_id = $1 and status = 'booked'`, [tripId]);
  const notFull = tr.booked < tr.seats_total;
  if ((notFull || waiting.length) && !force) {
    return { needConfirm: true, booked: tr.booked, total: tr.seats_total, notBoarded: waiting.filter((b) => !b.is_parcel).length };
  }
  await q(`update trips set status = 'departed', departed_at = now() where id = $1`, [tripId]);
  for (const b of waiting) {
    await q(`update bookings set status = 'missed' where id = $1`, [b.id]);
    await say(b.passenger_id, (L) => ({
      text: t(L, 'bot_trip_missed', { route: routeLabel(tr, L, s) }),
      keyboard: [[{ text: t(L, 'bot_btn_complain'), callback_data: `cmp:${b.id}` }]],
    }));
  }
  if (notFull) {
    const boarded = await q(`select passenger_id from bookings where trip_id = $1 and status = 'boarded'`, [tripId]);
    for (const b of boarded) {
      await say(b.passenger_id, (L) => ({ text: t(L, 'bot_trip_departed_partial', { booked: tr.booked - waiting.reduce((a, x) => a + x.seats, 0), total: tr.seats_total }) }));
    }
  }
  return { ok: true };
}

export async function completeTrip(driverId: number, tripId: number) {
  const tr = await ownTrip(driverId, tripId);
  if (tr.status !== 'departed') fail('err_state', 409);
  await q(`update trips set status = 'completed', completed_at = now() where id = $1`, [tripId]);
  const bs = await q(`update bookings set status = 'completed' where trip_id = $1 and status = 'boarded' returning *`, [tripId]);
  for (const b of bs) {
    await say(b.passenger_id, (L) => ({
      text: `${t(L, 'bot_trip_completed')}\n\n${t(L, 'bot_rate_driver')}`,
      keyboard: [starsRow('b', b.id)],
    }));
  }
  return { ok: true };
}

export async function cancelTrip(driverId: number, tripId: number) {
  const s = await getSettings();
  const tr = await ownTrip(driverId, tripId);
  if (!['open', 'full'].includes(tr.status)) fail('err_state', 409);
  await q(`update trips set status = 'cancelled', cancelled_at = now() where id = $1`, [tripId]);
  const bs = await q(
    `update bookings set status = 'cancelled', cancelled_by = 'trip', cancelled_at = now() where trip_id = $1 and status in ('booked','boarded') returning *`,
    [tripId],
  );
  for (const b of bs) {
    await say(b.passenger_id, (L) => ({
      text: t(L, 'bot_trip_cancelled', { route: routeLabel(tr, L, s), time: whenLabel(tr.depart_at, L) }),
      keyboard: [[{ text: t(L, 'bot_btn_complain'), callback_data: `cmp:${b.id}` }]],
    }));
  }
  return { ok: true };
}

export async function driverTrips(driverId: number) {
  const s = await getSettings();
  const rows = await q(
    `${TRIP_SELECT} where tr.driver_id = $1 and (tr.status in ('open','full','departed') or tr.depart_at > now() - interval '2 days')
     order by case when tr.status in ('open','full','departed') then 0 else 1 end, tr.depart_at desc limit 20`,
    [driverId],
  );
  return rows.map((r) => tripPublic(r, s));
}

// ——— Cron: eslatmalar va tozalash ———
export async function remindersAndCleanup() {
  const s = await getSettings();
  for (const mins of [30, 10] as const) {
    const col = mins === 30 ? 'reminded30' : 'reminded10';
    const lower = mins === 30 ? 10 : -1;
    const rows = await q(
      `update bookings b set ${col} = true from trips tr
       where tr.id = b.trip_id and b.status = 'booked' and not b.${col} and tr.status in ('open','full')
         and tr.depart_at - now() <= make_interval(mins => $1) and tr.depart_at - now() > make_interval(mins => $2)
       returning b.*`,
      [mins, lower],
    );
    for (const b of rows) {
      const tr = await loadTrip(b.trip_id);
      if (!tr) continue;
      await say(b.passenger_id, (L) => ({
        text: t(L, 'bot_reminder', {
          min: Math.max(1, Math.round((new Date(tr.depart_at).getTime() - Date.now()) / 60000)),
          route: routeLabel(tr, L, s),
          time: whenLabel(tr.depart_at, L),
          car: esc(carLine(tr)),
          pickup: esc(b.pickup_text || '—'),
          code: b.code,
        }),
        keyboard: [
          [
            { text: t(L, 'bot_btn_going'), callback_data: `go:${b.id}` },
            { text: t(L, 'bot_btn_cancel'), callback_data: `bc:${b.id}` },
          ],
          [openAppBtn(L, `/booking/${b.id}`)],
        ],
      }));
    }
  }
  // Uzoq vaqt jo'namagan reyslar: kimdir o'tirgan bo'lsa — yo'lda deb, aks holda bekor
  const stale = await q(`select id from trips where status in ('open','full') and depart_at < now() - interval '3 hours'`);
  for (const r of stale) {
    const boarded = await q1(`select count(*)::int as n from bookings where trip_id = $1 and status = 'boarded'`, [r.id]);
    if (boarded?.n) {
      await q(`update trips set status = 'departed', departed_at = now() where id = $1`, [r.id]);
      await q(`update bookings set status = 'missed' where trip_id = $1 and status = 'booked'`, [r.id]);
    } else {
      await q(`update trips set status = 'cancelled', cancelled_at = now() where id = $1`, [r.id]);
      await q(`update bookings set status = 'cancelled', cancelled_by = 'system', cancelled_at = now() where trip_id = $1 and status = 'booked'`, [r.id]);
    }
  }
  await q(`update bookings set status = 'completed' where status = 'boarded' and trip_id in (select id from trips where status = 'departed' and departed_at < now() - interval '12 hours')`);
  await q(`update trips set status = 'completed', completed_at = now() where status = 'departed' and departed_at < now() - interval '12 hours'`);
}

export { langOf };
