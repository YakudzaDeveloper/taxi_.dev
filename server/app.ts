// API yo'llari (Hono). Barcha so'rovlar /api/... orqali keladi.
import { Hono, type Context, type Next } from 'hono';
import { waitUntil } from '@vercel/functions';
import { q, q1 } from './db.js';
import { env } from './env.js';
import { AppError, fail } from './errors.js';
import { t, langOf, type Lang } from './i18n.js';
import { userFromInitData, verifySigned } from './auth.js';
import { getSettings, saveSettings } from './settings.js';
import { outbox, sendDocument } from './tg.js';
import { getDriver, isDispatcher, isOwner, ratingOf, upsertTgUser, displayName, type UserRow } from './users.js';
import * as local from './local.js';
import * as ic from './intercity.js';
import * as admin from './admin.js';
import { feeSummary, feeTable, recordPayment, ensureWeeklyCharges } from './fees.js';
import { dashboard, driverEarnings } from './stats.js';
import { rate } from './ratings.js';
import { handleUpdate, setupBot, botUsername, savePhone } from './bot.js';
import { maybeTick, runTick } from './tick.js';
import { exportFees, exportTrips } from './exporter.js';
import { addDemo, removeDemo, demoCounts, removeTestUsers } from './demo.js';
import { isLang } from '../shared/i18n/index.js';
import type { Settings } from '../shared/core.js';

type Vars = { user: UserRow; lang: Lang; owner: boolean; admin: boolean };
type C = Context<{ Variables: Vars }>;

export const app = new Hono<{ Variables: Vars }>().basePath('/api');

// ——— Xatolarni foydalanuvchi tilida qaytarish ———
app.onError((err, c) => {
  const lang = (c.get('lang') as Lang) || 'kaa';
  if (err instanceof AppError) return c.json({ error: err.key, message: t(lang, err.key) }, err.status as any);
  console.error('API error', err);
  return c.json({ error: 'error_generic', message: t(lang, 'error_generic') }, 500);
});

app.get('/health', async (c) => {
  await q('select 1');
  return c.json({ ok: true, time: new Date().toISOString() });
});

// ——— Telegram webhook ———
app.post('/bot', async (c) => {
  if (c.req.header('x-telegram-bot-api-secret-token') !== env.webhookSecret) return c.json({ ok: false }, 401);
  const update = await c.req.json().catch(() => null);
  if (update) {
    try {
      await handleUpdate(update);
    } catch (e) {
      console.error('update failed', e);
    }
  }
  waitUntil(maybeTick());
  return c.json({ ok: true });
});

// ——— Cron (Vercel Cron yoki cron-job.org) ———
function cronAllowed(c: Context) {
  const auth = c.req.header('authorization') || '';
  return auth === `Bearer ${env.cronSecret}` || c.req.query('key') === env.cronSecret;
}
app.all('/cron', async (c) => {
  if (!cronAllowed(c)) return c.json({ ok: false }, 401);
  await runTick();
  return c.json({ ok: true, at: new Date().toISOString() });
});

// ——— Botni sozlash (deploydan keyin bir marta) ———
app.all('/setup', async (c) => {
  if (!cronAllowed(c)) return c.json({ ok: false }, 401);
  const origin = env.appUrl || new URL(c.req.url).origin;
  const res = await setupBot(origin);
  return c.json({ ok: true, appUrl: origin, res });
});

// ——— Faqat test rejimida: yuborilgan bot xabarlarini ko'rish ———
app.get('/dev/outbox', (c) => {
  if (!env.mockTelegram) return c.json({ error: 'off' }, 404);
  const since = Number(c.req.query('since') || 0);
  return c.json({ total: outbox.length, items: outbox.slice(since) });
});
app.post('/dev/bot', async (c) => {
  if (!env.mockTelegram) return c.json({ error: 'off' }, 404);
  await handleUpdate(await c.req.json());
  return c.json({ ok: true });
});
app.post('/dev/age', async (c) => {
  // test: vaqtni «o'tkazib yuborish» uchun yozuvlarni orqaga suradi
  if (!env.mockTelegram) return c.json({ error: 'off' }, 404);
  const b = await c.req.json();
  if (b.trip) await q(`update trips set depart_at = depart_at - make_interval(mins => $2) where id = $1`, [b.trip, b.minutes]);
  if (b.order) await q(`update orders set searching_since = searching_since - make_interval(mins => $2) where id = $1`, [b.order, b.minutes]);
  if (b.booking) await q(`update bookings set driver_arrived_at = driver_arrived_at - make_interval(mins => $2) where id = $1`, [b.booking, b.minutes]);
  await q(`update kv set v = '0'::jsonb where k = 'last_tick'`);
  if (b.tick) await runTick();
  return c.json({ ok: true });
});

// ——— Avtorizatsiya: Telegram initData ———
async function auth(c: C, next: Next) {
  const raw = c.req.header('x-init-data') || '';
  const tg = userFromInitData(raw);
  if (!tg) {
    c.set('lang', 'kaa');
    fail('err_unauthorized', 401);
  }
  const user = await upsertTgUser(tg);
  c.set('user', user);
  c.set('lang', langOf(user));
  const owner = isOwner(user.id);
  c.set('owner', owner);
  c.set('admin', owner || (await isDispatcher(user.id)));
  waitUntil(maybeTick());
  await next();
}

const needAdmin = async (c: C, next: Next) => {
  if (!c.get('admin')) fail('err_forbidden', 403);
  await next();
};
const needOwner = async (c: C, next: Next) => {
  if (!c.get('owner')) fail('err_forbidden', 403);
  await next();
};

app.use('/me/*', auth);
app.use('/me', auth);
app.use('/catalog', auth);
app.use('/local/*', auth);
app.use('/ic/*', auth);
app.use('/bookings/*', auth);
app.use('/rate', auth);
app.use('/history', auth);
app.use('/driver/*', auth);
app.use('/admin/*', auth, needAdmin);

const num = (x: unknown) => {
  const n = Number(x);
  if (!Number.isFinite(n)) fail('err_bad_input');
  return n;
};

function publicSettings(s: Settings) {
  return {
    parkName: s.parkName,
    dispatcherPhone: s.dispatcherPhone,
    homeName: s.homeName,
    gasOff: s.gasOff,
    local: s.local,
    roundTo: s.roundTo,
    dayStartHour: s.dayStartHour,
    nightStartHour: s.nightStartHour,
    weeklyFee: s.weeklyFee,
    noShowWaitMin: s.noShowWaitMin,
    freeCancelMin: s.freeCancelMin,
    defaultSeats: s.defaultSeats,
  };
}

// ——— Men ———
app.get('/me', async (c) => {
  const u = c.get('user');
  const s = await getSettings();
  const driver = await getDriver(u.id);
  const order = await local.activeOrderOf(u.id);
  const bookings = await ic.myActiveBookings(u.id);
  return c.json({
    user: {
      id: u.id,
      name: displayName(u),
      first_name: u.first_name,
      phone: u.phone,
      lang: u.lang,
      blocked: u.blocked,
      blocked_reason: u.blocked_reason,
      rating: ratingOf(u),
    },
    driver,
    role: { admin: c.get('admin'), owner: c.get('owner') },
    settings: publicSettings(s),
    active: { order: order ? await local.orderView(order) : null, bookings },
    bot: await botUsername().catch(() => ''),
  });
});

app.post('/me/lang', async (c) => {
  const { lang } = await c.req.json();
  if (!isLang(lang)) fail('err_bad_input');
  await q(`update users set lang = $2 where id = $1`, [c.get('user').id, lang]);
  return c.json({ ok: true, lang });
});

/** Mini App requestContact javobi (Telegram imzosi bilan) */
app.post('/me/contact', async (c) => {
  const { response } = await c.req.json();
  const p = verifySigned(String(response || ''), env.botToken, 3600);
  if (!p) return c.json({ ok: false });
  try {
    const contact = JSON.parse(p.get('contact') || 'null');
    if (contact?.user_id === c.get('user').id && contact.phone_number) {
      await savePhone(c.get('user').id, contact.phone_number);
      return c.json({ ok: true });
    }
  } catch {
    /* ignore */
  }
  return c.json({ ok: false });
});

app.get('/catalog', async (c) => {
  const places = await q(`select id, name, landmark, lat, lng from places where active order by sort, name`);
  const routes = await q(`select id, city, km, price_day, price_night, price_day_nogas, price_night_nogas, parcel_price from routes where active order by sort, id`);
  return c.json({ places, routes });
});

app.get('/history', async (c) => {
  const u = c.get('user');
  const orders = await q(
    `select id, created_at, status, from_text, to_text, price, final_price from orders where passenger_id = $1 order by id desc limit 20`,
    [u.id],
  );
  const bookings = await q(
    `select b.id, b.status, b.seats, b.is_parcel, b.total, b.created_at, tr.depart_at, tr.direction, r.city
     from bookings b join trips tr on tr.id = b.trip_id join routes r on r.id = tr.route_id
     where b.passenger_id = $1 order by b.id desc limit 20`,
    [u.id],
  );
  return c.json({ orders, bookings });
});

// ——— Tuman ichi ———
app.post('/local/quote', async (c) => {
  const b = await c.req.json();
  const r = await local.quote(b.from, b.to);
  return c.json(r);
});
app.post('/local/orders', async (c) => {
  const b = await c.req.json();
  const o = await local.createOrder(c.get('user'), { from: b.from, to: b.to, note: b.note });
  return c.json(await local.orderView(o));
});
app.get('/local/orders/:id', async (c) => {
  const u = c.get('user');
  const o = await q1(`select * from orders where id = $1`, [num(c.req.param('id'))]);
  if (!o || (o.passenger_id !== u.id && o.driver_id !== u.id && !c.get('admin'))) fail('err_not_found', 404);
  const v: any = await local.orderView(o);
  v.rated = !!(await q1(`select 1 from ratings where from_user = $1 and ref_kind in ('order','order_d') and ref_id = $2`, [u.id, o.id]));
  v.viewer = o.driver_id === u.id ? 'driver' : 'passenger';
  return c.json(v);
});
app.post('/local/orders/:id/cancel', async (c) => c.json(await local.passengerCancel(c.get('user').id, num(c.req.param('id')))));
app.post('/local/orders/:id/retry', async (c) => c.json(await local.retryOrder(c.get('user').id, num(c.req.param('id')))));

// ——— Shaharlararo (yo'lovchi) ———
app.get('/ic/trips', async (c) => {
  const routeId = c.req.query('route') ? num(c.req.query('route')) : undefined;
  return c.json(await ic.listOpenTrips({ routeId, direction: c.req.query('dir') }));
});
app.get('/ic/trips/:id', async (c) => {
  const s = await getSettings();
  const tr = await ic.loadTrip(num(c.req.param('id')));
  if (!tr) fail('err_not_found', 404);
  const mine = await q1(`select id from bookings where trip_id = $1 and passenger_id = $2 and status in ('booked','boarded') and not is_parcel`, [
    tr.id,
    c.get('user').id,
  ]);
  return c.json({ ...ic.tripPublic(tr, s), my_booking: mine?.id ?? null });
});
app.post('/ic/trips/:id/book', async (c) => {
  const b = await c.req.json();
  const booking = await ic.book(c.get('user'), num(c.req.param('id')), {
    seats: b.seats,
    front: !!b.front,
    pickupPlaceId: b.pickupPlaceId || null,
    pickupText: b.pickupText,
    pickupLat: b.pickupLat ?? null,
    pickupLng: b.pickupLng ?? null,
    note: b.note,
    parcel: b.parcel ? { desc: String(b.parcel.desc || '') } : null,
  });
  return c.json(booking);
});
app.get('/bookings/:id', async (c) => {
  const b = await q1(`select * from bookings where id = $1 and passenger_id = $2`, [num(c.req.param('id')), c.get('user').id]);
  if (!b) fail('err_not_found', 404);
  return c.json(await ic.bookingView(b));
});
app.post('/bookings/:id/cancel', async (c) => c.json(await ic.passengerCancelBooking(c.get('user').id, num(c.req.param('id')))));
app.post('/bookings/:id/going', async (c) => c.json(await ic.confirmGoing(c.get('user').id, num(c.req.param('id')))));
app.post('/bookings/:id/complain', async (c) => c.json(await ic.complainDriver(c.get('user').id, num(c.req.param('id')))));

app.post('/rate', async (c) => {
  const b = await c.req.json();
  return c.json(await rate(c.get('user').id, String(b.kind), num(b.id), num(b.stars)));
});

// ——— Haydovchi ———
app.post('/driver/register', async (c) => {
  const b = await c.req.json();
  return c.json(await admin.registerDriver(c.get('user'), b));
});

async function approvedDriver(c: C) {
  const d = await getDriver(c.get('user').id);
  if (!d || d.status !== 'approved') fail('err_driver_not_approved', 403);
  return d;
}

app.get('/driver/home', async (c) => {
  const u = c.get('user');
  const d = await getDriver(u.id);
  if (!d) return c.json({ driver: null });
  const active = await local.activeDriverOrder(u.id);
  return c.json({
    driver: d,
    earnings: await driverEarnings(u.id),
    fee: d.status === 'approved' || d.status === 'blocked' ? await feeSummary(u.id) : null,
    activeOrder: active ? await local.orderView(active) : null,
    available: d.status === 'approved' && d.is_online && !active ? await local.availableOrders(u.id) : [],
    trips: await ic.driverTrips(u.id),
    rating: ratingOf(u),
  });
});
app.post('/driver/online', async (c) => {
  const d = await approvedDriver(c);
  const { online } = await c.req.json();
  await q(`update drivers set is_online = $2, online_at = now() where user_id = $1`, [d.user_id, !!online]);
  return c.json({ ok: true, online: !!online });
});
app.post('/driver/orders/:id/accept', async (c) => c.json(await local.acceptOrder(c.get('user').id, num(c.req.param('id')))));
app.post('/driver/orders/:id/:action', async (c) => {
  const action = c.req.param('action') as any;
  if (!['arrived', 'wait_start', 'wait_stop', 'start', 'complete', 'cancel'].includes(action)) fail('err_bad_input');
  return c.json(await local.driverAction(c.get('user').id, num(c.req.param('id')), action));
});
app.post('/driver/trips', async (c) => {
  await approvedDriver(c);
  const b = await c.req.json();
  return c.json(await ic.createTrip(c.get('user').id, b));
});
app.get('/driver/trips/:id', async (c) => c.json(await ic.driverTripView(c.get('user').id, num(c.req.param('id')))));
app.post('/driver/trips/:id/board', async (c) => {
  const { code } = await c.req.json();
  return c.json(await ic.boardByCode(c.get('user').id, num(c.req.param('id')), code));
});
app.post('/driver/trips/:id/depart', async (c) => {
  const { force } = await c.req.json().catch(() => ({ force: false }));
  return c.json(await ic.depart(c.get('user').id, num(c.req.param('id')), !!force));
});
app.post('/driver/trips/:id/complete', async (c) => c.json(await ic.completeTrip(c.get('user').id, num(c.req.param('id')))));
app.post('/driver/trips/:id/cancel', async (c) => c.json(await ic.cancelTrip(c.get('user').id, num(c.req.param('id')))));
app.post('/driver/bookings/:id/arrived', async (c) => c.json(await ic.markArrived(c.get('user').id, num(c.req.param('id')))));
app.post('/driver/bookings/:id/noshow', async (c) => c.json(await ic.markNoShow(c.get('user').id, num(c.req.param('id')))));
app.post('/driver/bookings/:id/remove', async (c) => c.json(await ic.driverRemoveBooking(c.get('user').id, num(c.req.param('id')))));

// ——— Admin ———
app.get('/admin/dashboard', async (c) => c.json(await dashboard(c.get('lang'))));
app.post('/admin/gas', needOwner, async (c) => {
  const { gasOff } = await c.req.json();
  const s = await saveSettings({ gasOff: !!gasOff });
  return c.json({ gasOff: s.gasOff });
});
app.get('/admin/settings', async (c) => c.json(await getSettings(true)));
app.post('/admin/settings', needOwner, async (c) => {
  const b = await c.req.json();
  const n = (x: any, min = 0, max = 10_000_000) => {
    const v = Math.round(Number(x));
    if (!Number.isFinite(v) || v < min || v > max) fail('err_bad_input');
    return v;
  };
  const patch: Partial<Settings> = {
    parkName: String(b.parkName || 'Taksi').slice(0, 60),
    dispatcherPhone: String(b.dispatcherPhone || '').replace(/[^\d+]/g, '').slice(0, 20),
    local: {
      baseKm: Math.max(0, Math.min(20, Number(b.local?.baseKm) || 0)),
      base: n(b.local?.base),
      perKm: n(b.local?.perKm),
      nogasBase: n(b.local?.nogasBase),
      nogasPerKm: n(b.local?.nogasPerKm),
      waitPerMin: n(b.local?.waitPerMin),
      waitFreeMin: n(b.local?.waitFreeMin, 0, 60),
      roadCoef: Math.max(1, Math.min(3, Number(b.local?.roadCoef) || 1.3)),
    },
    roundTo: n(b.roundTo, 1, 10000),
    dayStartHour: n(b.dayStartHour, 0, 23),
    nightStartHour: n(b.nightStartHour, 0, 23),
    weeklyFee: n(b.weeklyFee),
    noShowLimit: n(b.noShowLimit, 1, 100),
    noShowWaitMin: n(b.noShowWaitMin, 1, 120),
    freeCancelMin: n(b.freeCancelMin, 0, 600),
    orderTimeoutMin: n(b.orderTimeoutMin, 1, 60),
  };
  if (b.homeName && typeof b.homeName === 'object') patch.homeName = b.homeName;
  return c.json(await saveSettings(patch));
});

app.get('/admin/drivers', async (c) => c.json(await admin.listDrivers(c.req.query('status') || 'approved')));
app.get('/admin/drivers/:id', async (c) => c.json(await admin.driverDetail(num(c.req.param('id')))));
app.post('/admin/drivers/:id/:action', async (c) => {
  const action = c.req.param('action');
  const id = num(c.req.param('id'));
  if (action === 'block_debt') {
    await admin.blockDriverForDebt(id);
    return c.json({ ok: true });
  }
  if (!['approve', 'reject', 'block', 'unblock'].includes(action)) fail('err_bad_input');
  return c.json(await admin.setDriverStatus(id, action as any));
});
app.post('/admin/make-driver', async (c) => {
  const b = await c.req.json();
  return c.json(await admin.makeDriver(num(b.userId), b));
});
app.get('/admin/users', async (c) => c.json(await admin.listUsers(c.req.query('q') || '')));
app.post('/admin/users/:id/:action', async (c) => {
  const action = c.req.param('action');
  await admin.setUserBlocked(num(c.req.param('id')), action === 'block');
  return c.json({ ok: true });
});
app.get('/admin/fees', async (c) => {
  await ensureWeeklyCharges();
  return c.json(await feeTable());
});
app.post('/admin/fees/:id/pay', needOwner, async (c) => {
  const { amount } = await c.req.json();
  return c.json(await recordPayment(num(c.req.param('id')), num(amount), c.get('user').id, 'naqd'));
});
app.get('/admin/complaints', async (c) => c.json(await admin.listComplaints(c.req.query('status') || 'open')));
app.post('/admin/complaints/:id/:action', async (c) => {
  const action = c.req.param('action') === 'reject' ? 'reject' : 'accept';
  return c.json(await admin.resolveComplaint(num(c.req.param('id')), action));
});
app.get('/admin/places', async (c) => c.json(await q(`select * from places order by sort, id`)));
app.post('/admin/places', needOwner, async (c) => c.json(await admin.upsertPlace(await c.req.json())));
app.get('/admin/routes', async (c) => c.json(await q(`select * from routes order by sort, id`)));
app.post('/admin/routes', needOwner, async (c) => c.json(await admin.upsertRoute(await c.req.json())));
app.get('/admin/trips', async (c) => c.json(await admin.recentTrips(c.req.query('kind') || 'local')));
app.post('/admin/orders/:id/cancel', async (c) => c.json(await local.adminCancel(num(c.req.param('id')))));
app.post('/admin/broadcast/count', async (c) => {
  const { audience } = await c.req.json();
  return c.json({ n: await admin.broadcastCount(audience) });
});
app.post('/admin/broadcast', needOwner, async (c) => {
  const { audience, text } = await c.req.json();
  return c.json(await admin.broadcast(c.get('user').id, audience, text));
});
app.post('/admin/export', async (c) => {
  const { type, days } = await c.req.json();
  const lang = c.get('lang');
  const stamp = new Date().toISOString().slice(0, 10);
  const data = type === 'fees' ? await exportFees() : await exportTrips(lang, days ? num(days) : null);
  const name = type === 'fees' ? `vznoslar_${stamp}.xlsx` : `safarlar_${stamp}.xlsx`;
  const ok = await sendDocument(c.get('user').id, data, name, (await getSettings()).parkName);
  return c.json({ ok, size: data.length });
});
app.post('/admin/phone-order', async (c) => {
  const b = await c.req.json();
  if (!String(b.phone || '').replace(/\D/g, '')) fail('err_bad_input');
  const o = await local.createOrder(null, {
    from: b.from,
    to: b.to,
    note: b.note,
    name: b.name,
    phone: b.phone,
    source: 'phone',
    createdBy: c.get('user').id,
  });
  return c.json(o);
});
app.post('/admin/phone-booking', async (c) => {
  const b = await c.req.json();
  if (!String(b.phone || '').replace(/\D/g, '')) fail('err_bad_input');
  const bk = await ic.book(null, num(b.tripId), {
    seats: b.seats,
    front: !!b.front,
    pickupPlaceId: b.pickupPlaceId || null,
    pickupText: b.pickupText,
    name: b.name,
    phone: b.phone,
    source: 'phone',
  });
  return c.json(bk);
});
app.get('/admin/dispatchers', needOwner, async (c) => c.json(await admin.listDispatchers()));
app.post('/admin/dispatchers', needOwner, async (c) => {
  const { userId, remove } = await c.req.json();
  if (remove) await admin.removeDispatcher(num(userId));
  else await admin.addDispatcher(num(userId), c.get('user').id);
  return c.json({ ok: true });
});
app.post('/admin/demo', needOwner, async (c) => {
  const { action } = await c.req.json();
  const exec = (text: string, params: unknown[] = []) => q(text, params);
  if (action === 'add') await addDemo(exec);
  else await removeDemo(exec);
  return c.json(await demoCounts(exec));
});
app.post('/admin/cleanup-tests', needOwner, async (c) => {
  await removeTestUsers((text: string, params: unknown[] = []) => q(text, params));
  return c.json({ ok: true });
});
app.post('/admin/setup-bot', needOwner, async (c) => {
  const origin = env.appUrl || new URL(c.req.url).origin;
  return c.json(await setupBot(origin));
});

export default app;
