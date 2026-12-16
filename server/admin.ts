// Admin amallari: haydovchilar, yo'lovchilar, shikoyatlar, ro'yxatlar, e'lon
import { q, q1 } from './db.js';
import { fail } from './errors.js';
import { t } from './i18n.js';
import { esc, sendMessage, isFakeId } from './tg.js';
import { ensureWeeklyCharges } from './fees.js';
import { adminIds, carLine, displayName, getDriver, openAppBtn, phoneText, say, sayAdmins, type UserRow } from './users.js';
import { langOf } from './i18n.js';

// ——— Haydovchi bo'lish arizasi ———
const DOC_KINDS = ['license', 'techpass', 'car', 'selfie'] as const;

export async function registerDriver(
  user: UserRow,
  input: { fullName: string; carModel: string; carColor: string; carPlate: string; photos: Record<string, string> },
) {
  if (!user.phone) fail('err_no_phone');
  const fullName = (input.fullName || '').trim().slice(0, 80);
  const carModel = (input.carModel || '').trim().slice(0, 60);
  const carColor = (input.carColor || '').trim().slice(0, 40);
  const carPlate = (input.carPlate || '').trim().toUpperCase().slice(0, 20);
  if (!fullName || !carModel || !carColor || !carPlate) fail('err_bad_input');
  for (const k of DOC_KINDS) {
    const p = input.photos?.[k];
    if (!p || !/^data:image\/(jpeg|png|webp);base64,/.test(p) || p.length > 900_000) fail('photo_needed');
  }
  const existing = await getDriver(user.id);
  if (existing && existing.status === 'approved') fail('err_state', 409);
  await q(
    `insert into drivers(user_id, full_name, status, car_model, car_color, car_plate) values ($1,$2,'pending',$3,$4,$5)
     on conflict (user_id) do update set full_name = excluded.full_name, status = 'pending', car_model = excluded.car_model,
       car_color = excluded.car_color, car_plate = excluded.car_plate`,
    [user.id, fullName, carModel, carColor, carPlate],
  );
  for (const k of DOC_KINDS) {
    await q(`insert into driver_docs(driver_id, kind, data) values ($1,$2,$3) on conflict (driver_id, kind) do update set data = excluded.data`, [
      user.id,
      k,
      input.photos[k],
    ]);
  }
  await sayAdmins((L) => ({
    text: t(L, 'bot_driver_registered_admin', { name: esc(fullName), car: esc(`${carModel}, ${carColor}, ${carPlate}`), phone: phoneText(user.phone) }),
    keyboard: [
      [
        { text: t(L, 'bot_btn_approve'), callback_data: `dapp:${user.id}` },
        { text: t(L, 'bot_btn_reject'), callback_data: `drej:${user.id}` },
      ],
      [openAppBtn(L, `/admin/driver/${user.id}`)],
    ],
  }));
  return getDriver(user.id);
}

export async function setDriverStatus(driverId: number, action: 'approve' | 'reject' | 'block' | 'unblock') {
  const d = await getDriver(driverId);
  if (!d) fail('err_not_found', 404);
  if (action === 'approve' || action === 'unblock') {
    await q(
      `update drivers set status = 'approved', block_reason = null, approved_at = coalesce(approved_at, now()),
         no_show_count = case when $2 then 0 else no_show_count end
       where user_id = $1`,
      [driverId, action === 'unblock'],
    );
    if (action === 'approve' && d.status !== 'approved') {
      await ensureWeeklyCharges(driverId);
      await say(driverId, (L) => ({ text: t(L, 'bot_driver_approved'), keyboard: [[openAppBtn(L, '/driver')]] }));
    } else if (action === 'unblock') {
      await say(driverId, (L) => ({ text: t(L, 'bot_unblocked') }));
    }
  } else if (action === 'reject') {
    await q(`update drivers set status = 'rejected', is_online = false where user_id = $1`, [driverId]);
    await say(driverId, (L) => ({ text: t(L, 'bot_driver_rejected') }));
  } else if (action === 'block') {
    await q(`update drivers set status = 'blocked', block_reason = coalesce(block_reason, 'admin'), is_online = false where user_id = $1`, [driverId]);
    await say(driverId, (L) => ({ text: t(L, 'bot_blocked_user', { reason: t(L, 'reason_admin') }) }));
  }
  return getDriver(driverId);
}

export async function blockDriverForDebt(driverId: number) {
  await q(`update drivers set status = 'blocked', block_reason = 'debt', is_online = false where user_id = $1`, [driverId]);
  await say(driverId, (L) => ({ text: t(L, 'bot_blocked_user', { reason: t(L, 'reason_debt') }) }));
}

/** Admin mavjud foydalanuvchini haydovchi qiladi (hujjatlarsiz, darhol tasdiqlangan). */
export async function makeDriver(userId: number, input: { fullName?: string; carModel: string; carColor: string; carPlate: string }) {
  const u = await q1<UserRow>(`select * from users where id = $1`, [userId]);
  if (!u) fail('err_not_found', 404);
  const fullName = (input.fullName || displayName(u)).trim().slice(0, 80);
  await q(
    `insert into drivers(user_id, full_name, status, car_model, car_color, car_plate, approved_at) values ($1,$2,'approved',$3,$4,$5, now())
     on conflict (user_id) do update set full_name = excluded.full_name, status = 'approved', car_model = excluded.car_model,
       car_color = excluded.car_color, car_plate = excluded.car_plate, approved_at = coalesce(drivers.approved_at, now())`,
    [userId, fullName, (input.carModel || '').slice(0, 60), (input.carColor || '').slice(0, 40), (input.carPlate || '').toUpperCase().slice(0, 20)],
  );
  await ensureWeeklyCharges(userId);
  await say(userId, (L) => ({ text: t(L, 'bot_driver_approved'), keyboard: [[openAppBtn(L, '/driver')]] }));
  return getDriver(userId);
}

export async function listDrivers(status: string) {
  const st = ['pending', 'approved', 'blocked', 'rejected'].includes(status) ? status : 'approved';
  return q(
    `select d.*, u.phone, u.rating_sum, u.rating_count, u.username,
       (select count(*) from orders o where o.driver_id = d.user_id and o.status = 'completed')::int +
       (select count(*) from trips tr where tr.driver_id = d.user_id and tr.status in ('departed','completed'))::int as trips
     from drivers d join users u on u.id = d.user_id where d.status = $1 order by d.created_at desc limit 200`,
    [st],
  );
}

export async function driverDetail(driverId: number) {
  const d = await q1(
    `select d.*, u.phone, u.username, u.rating_sum, u.rating_count, u.created_at as joined from drivers d join users u on u.id = d.user_id where d.user_id = $1`,
    [driverId],
  );
  if (!d) fail('err_not_found', 404);
  const docs = await q(`select kind, data from driver_docs where driver_id = $1`, [driverId]);
  return { ...d, docs: Object.fromEntries(docs.map((x) => [x.kind, x.data])) };
}

export async function listUsers(search: string) {
  const s = `%${(search || '').trim().toLowerCase()}%`;
  const digits = (search || '').replace(/\D/g, '');
  return q(
    `select u.id, u.first_name, u.last_name, u.username, u.phone, u.blocked, u.blocked_reason, u.no_show_count, u.late_cancel_count,
       u.rating_sum, u.rating_count, u.created_at, u.is_demo, d.status as driver_status,
       ((select count(*) from orders o where o.passenger_id = u.id and o.status = 'completed') +
        (select count(*) from bookings b where b.passenger_id = u.id and b.status in ('boarded','completed')))::int as rides
     from users u left join drivers d on d.user_id = u.id
     where ($1 = '%%' or lower(u.first_name || ' ' || u.last_name || ' ' || coalesce(u.username,'')) like $1 or ($2 <> '' and u.phone like '%' || $2 || '%'))
     order by u.created_at desc limit 100`,
    [s, digits],
  );
}

export async function setUserBlocked(userId: number, blocked: boolean) {
  await q(
    `update users set blocked = $2, blocked_reason = case when $2 then 'admin' else null end,
       no_show_count = case when $2 then no_show_count else 0 end where id = $1`,
    [userId, blocked],
  );
  await say(userId, (L) => ({ text: blocked ? t(L, 'bot_blocked_user', { reason: t(L, 'reason_admin') }) : t(L, 'bot_unblocked') }));
}

// ——— Shikoyatlar ———
export async function listComplaints(status: string) {
  return q(
    `select c.*, uf.first_name || ' ' || uf.last_name as from_name, uf.phone as from_phone,
       ua.first_name || ' ' || ua.last_name as against_name, ua.phone as against_phone, da.full_name as against_driver_name,
       df.full_name as from_driver_name, b.trip_id
     from complaints c
     left join users uf on uf.id = c.from_user left join users ua on ua.id = c.against_user
     left join drivers da on da.user_id = c.against_user left join drivers df on df.user_id = c.from_user
     left join bookings b on b.id = c.booking_id
     where c.status = $1 order by c.created_at desc limit 100`,
    [status === 'resolved' ? 'resolved' : 'open'],
  );
}

/** accept — «kelmadi» hisobda qoladi; reject — hisobdan olib tashlanadi (va blokdan chiqadi). */
export async function resolveComplaint(id: number, action: 'accept' | 'reject') {
  const c = await q1(`update complaints set status = 'resolved', resolved_at = now() where id = $1 and status = 'open' returning *`, [id]);
  if (!c) fail('err_state', 409);
  if (action === 'reject' && c.against_user) {
    if (c.kind === 'passenger_no_show') {
      const u = await q1(`update users set no_show_count = greatest(0, no_show_count - 1) where id = $1 returning *`, [c.against_user]);
      if (u?.blocked && u.blocked_reason === 'no_show') await setUserBlocked(u.id, false);
      if (c.booking_id) await q(`update bookings set status = 'cancelled', cancelled_by = 'admin' where id = $1 and status = 'no_show'`, [c.booking_id]);
    } else if (c.kind === 'driver_no_show') {
      const d = await q1(`update drivers set no_show_count = greatest(0, no_show_count - 1) where user_id = $1 returning *`, [c.against_user]);
      if (d?.status === 'blocked' && d.block_reason === 'no_show') await setDriverStatus(d.user_id, 'unblock');
    }
  }
  return c;
}

// ——— Mahallalar va yo'nalishlar ———
export async function upsertPlace(input: { id?: number; name: string; landmark?: string; lat?: number | null; lng?: number | null; active?: boolean; sort?: number }) {
  const name = (input.name || '').trim().slice(0, 80);
  if (!name) fail('err_bad_input');
  const lat = input.lat == null || input.lat === ('' as any) ? null : Number(input.lat);
  const lng = input.lng == null || input.lng === ('' as any) ? null : Number(input.lng);
  if ((lat != null && !isFinite(lat)) || (lng != null && !isFinite(lng))) fail('err_bad_input');
  if (input.id) {
    return q1(`update places set name=$2, landmark=$3, lat=$4, lng=$5, active=$6, sort=coalesce($7, sort) where id=$1 returning *`, [
      input.id,
      name,
      (input.landmark || '').slice(0, 120),
      lat,
      lng,
      input.active !== false,
      input.sort ?? null,
    ]);
  }
  return q1(`insert into places(name, landmark, lat, lng, active, sort) values ($1,$2,$3,$4,$5, (select coalesce(max(sort),0)+1 from places)) returning *`, [
    name,
    (input.landmark || '').slice(0, 120),
    lat,
    lng,
    input.active !== false,
  ]);
}

export async function upsertRoute(input: any) {
  const city = input.city || {};
  const name = (city.kaa || city.uz || city.ru || city.en || '').trim();
  if (!name) fail('err_bad_input');
  const num = (x: any) => Math.max(0, Math.round(Number(x) || 0));
  const params = [
    JSON.stringify({ kaa: city.kaa || name, uz: city.uz || name, ru: city.ru || name, en: city.en || name }),
    num(input.km),
    num(input.price_day),
    num(input.price_night),
    num(input.price_day_nogas),
    num(input.price_night_nogas),
    num(input.parcel_price),
    input.active !== false,
  ];
  if (input.id) {
    return q1(
      `update routes set city=$2::jsonb, km=$3, price_day=$4, price_night=$5, price_day_nogas=$6, price_night_nogas=$7, parcel_price=$8, active=$9 where id=$1 returning *`,
      [input.id, ...params],
    );
  }
  return q1(
    `insert into routes(city, km, price_day, price_night, price_day_nogas, price_night_nogas, parcel_price, active, sort)
     values ($1::jsonb,$2,$3,$4,$5,$6,$7,$8,(select coalesce(max(sort),0)+1 from routes)) returning *`,
    params,
  );
}

// ——— E'lon ———
export async function broadcastCount(audience: string) {
  const r = await q1(audienceSql(audience, true));
  return r?.n ?? 0;
}

function audienceSql(audience: string, count = false) {
  const base =
    audience === 'drivers'
      ? `from users u join drivers d on d.user_id = u.id where d.status = 'approved' and not u.is_demo`
      : audience === 'passengers'
        ? `from users u where not u.is_demo and not exists (select 1 from drivers d where d.user_id = u.id and d.status = 'approved')`
        : `from users u where not u.is_demo`;
  return count ? `select count(*)::int as n ${base}` : `select u.id, u.lang ${base}`;
}

export async function broadcast(adminId: number, audience: string, text: string) {
  const body = (text || '').trim().slice(0, 3500);
  if (!body) fail('err_bad_input');
  const users = await q(audienceSql(audience));
  let sent = 0;
  let failed = 0;
  const started = Date.now();
  for (const u of users) {
    if (isFakeId(u.id)) continue;
    const L = langOf(u);
    const id = await sendMessage(u.id, t(L, 'bot_announcement', { text: esc(body) }), { keyboard: [[openAppBtn(L, '/')]] });
    if (id) sent++;
    else failed++;
    await new Promise((r) => setTimeout(r, 40)); // Telegram limiti: ~25 xabar/soniya
    if (Date.now() - started > 50000) break;
  }
  await q(`insert into broadcasts(audience, text, sent, failed, created_by) values ($1,$2,$3,$4,$5)`, [audience, body, sent, failed, adminId]);
  return { sent, failed, total: users.length };
}

// ——— Dispetcherlar ———
export async function listDispatchers() {
  return q(`select d.user_id as id, u.first_name, u.last_name, u.phone from dispatchers d join users u on u.id = d.user_id order by d.created_at`);
}
export async function addDispatcher(userId: number, by: number) {
  await q(`insert into dispatchers(user_id, added_by) values ($1,$2) on conflict do nothing`, [userId, by]);
}
export async function removeDispatcher(userId: number) {
  await q(`delete from dispatchers where user_id = $1`, [userId]);
}

export async function recentTrips(kind: string) {
  if (kind === 'ic') {
    return q(
      `select tr.id, tr.depart_at, tr.status, tr.direction, r.city, tr.seats_total, d.full_name as driver_name, d.car_plate, tr.is_demo,
         coalesce((select sum(b.seats) from bookings b where b.trip_id = tr.id and b.status in ('booked','boarded','completed') and not b.is_parcel),0)::int as booked
       from trips tr join routes r on r.id = tr.route_id join drivers d on d.user_id = tr.driver_id
       order by tr.depart_at desc limit 50`,
    );
  }
  return q(
    `select o.id, o.created_at, o.status, o.from_text, o.to_text, o.price, o.final_price, o.passenger_name, o.passenger_phone,
       d.full_name as driver_name, d.car_plate, o.is_demo, o.source
     from orders o left join drivers d on d.user_id = o.driver_id order by o.created_at desc limit 50`,
  );
}

export { adminIds, carLine };
