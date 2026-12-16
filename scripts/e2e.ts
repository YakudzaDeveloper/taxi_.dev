// To'liq sinov: yo'lovchi, haydovchi va admin sifatida safarlar.
// Ishlatish:
//   BASE=http://localhost:8787 BOT_TOKEN=... ADMIN_ID=1001 MOCK=1 npx tsx scripts/e2e.ts
//   (MOCK=1 — mahalliy server TELEGRAM_MOCK=1 bilan; vaqtni o'tkazib yuboradigan testlar ham ishlaydi)
// Sinov foydalanuvchilari 9800000000xx ID larida yaratiladi va oxirida o'chiriladi.
import crypto from 'node:crypto';
import { signInitData } from '../server/auth.js';

const BASE = (process.env.BASE || 'http://localhost:8787').replace(/\/$/, '');
const TOKEN = process.env.BOT_TOKEN || '';
const ADMIN = Number(process.env.ADMIN_ID || 0);
const MOCK = process.env.MOCK === '1';
const KEEP = process.env.KEEP === '1';
if (!TOKEN || !ADMIN) throw new Error('BOT_TOKEN and ADMIN_ID required');

const webhookSecret = crypto.createHash('sha256').update(`webhook:${TOKEN}`).digest('hex').slice(0, 48);
const T = 980000000000;
const P = [T + 101, T + 102, T + 103, T + 104, T + 105];
const D1 = T + 1;
const D2 = T + 2;

let passed = 0;
let failed = 0;
function ok(cond: unknown, name: string, extra?: unknown) {
  if (cond) {
    passed++;
    console.log(`  ✅ ${name}`);
  } else {
    failed++;
    console.log(`  ❌ ${name}`, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : '');
  }
}

async function call(uid: number | null, method: string, path: string, body?: unknown) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (uid) headers['x-init-data'] = signInitData({ id: uid, first_name: uid === ADMIN ? 'Admin' : `TEST ${uid % 1000}` }, TOKEN);
  const res = await fetch(`${BASE}/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const data: any = await res.json().catch(() => ({}));
  return { status: res.status, data };
}
const get = (uid: number | null, path: string) => call(uid, 'GET', path);
const post = (uid: number | null, path: string, body: unknown = {}) => call(uid, 'POST', path, body);

async function webhook(update: unknown, secret = webhookSecret) {
  const res = await fetch(`${BASE}/api/bot`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': secret },
    body: JSON.stringify(update),
  });
  return res.status;
}

async function outbox(since = 0) {
  if (!MOCK) return [];
  return (await get(null, `/dev/outbox?since=${since}`)).data.items || [];
}
async function outboxLen() {
  if (!MOCK) return 0;
  return (await get(null, `/dev/outbox`)).data.total || 0;
}

async function registerUser(id: number, phone: string, lang = 'kaa') {
  await webhook({ update_id: Date.now(), message: { message_id: 1, chat: { id, type: 'private' }, from: { id, first_name: `TEST ${id % 1000}` }, text: '/start' } });
  await webhook({
    update_id: Date.now() + 1,
    message: { message_id: 2, chat: { id, type: 'private' }, from: { id, first_name: `TEST ${id % 1000}` }, contact: { phone_number: phone, user_id: id } },
  });
  await post(id, '/me/lang', { lang });
}

async function main() {
  console.log(`\n🧪 E2E: ${BASE} (mock=${MOCK})\n`);

  console.log('1) Xavfsizlik');
  ok((await get(null, '/me')).status === 401, 'initData yo‘q → 401');
  const fake = await fetch(`${BASE}/api/me`, { headers: { 'x-init-data': signInitData({ id: P[0] }, 'wrong:token') } });
  ok(fake.status === 401, 'soxta imzo → 401');
  ok((await webhook({ update_id: 1 }, 'bad')) === 401, 'webhook noto‘g‘ri kalit → 401');
  ok((await get(P[0], '/admin/dashboard')).status === 403, 'oddiy foydalanuvchi admin sahifaga kira olmaydi');

  console.log('2) Ro‘yxatdan o‘tish (bot orqali raqam)');
  await post(ADMIN, '/admin/cleanup-tests');
  for (let i = 0; i < P.length; i++) await registerUser(P[i], `+99890000010${i}`);
  await registerUser(D1, '+998900000001');
  await registerUser(D2, '+998900000002', 'ru');
  const me = (await get(P[0], '/me')).data;
  ok(me.user?.phone === '998900000100', 'telefon raqam saqlandi', me.user);
  ok(me.user?.lang === 'kaa', 'til saqlandi');

  console.log('3) Haydovchilar');
  if (MOCK) {
    const px = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==';
    const reg = await post(D1, '/driver/register', {
      fullName: 'TEST Haydovchi Bir',
      carModel: 'Cobalt',
      carColor: 'Aq',
      carPlate: '95 T 001 TT',
      photos: { license: px, techpass: px, car: px, selfie: px },
    });
    ok(reg.status === 200 && reg.data.status === 'pending', 'ariza yuborildi (pending)', reg.data);
    const ap = await post(ADMIN, `/admin/drivers/${D1}/approve`);
    ok(ap.data.status === 'approved', 'admin tasdiqladi');
  } else {
    const mk = await post(ADMIN, '/admin/make-driver', { userId: D1, fullName: 'TEST Haydovchi Bir', carModel: 'Cobalt', carColor: 'Aq', carPlate: '95 T 001 TT' });
    ok(mk.data.status === 'approved', 'admin haydovchi qo‘shdi', mk.data);
  }
  const mk2 = await post(ADMIN, '/admin/make-driver', { userId: D2, fullName: 'TEST Haydovchi Ikki', carModel: 'Nexia', carColor: 'Qora', carPlate: '95 T 002 TT' });
  ok(mk2.data.status === 'approved', 'ikkinchi haydovchi qo‘shildi');
  ok((await post(D1, '/driver/online', { online: true })).data.online === true, 'D1 «Ishdaman»');
  ok((await post(D2, '/driver/online', { online: true })).data.online === true, 'D2 «Ishdaman»');
  const dh = (await get(D1, '/driver/home')).data;
  ok(dh.fee && dh.fee.weekly > 0, 'vznos hisoblandi', dh.fee);

  console.log('4) Tuman ichidagi safar');
  const cat = (await get(P[0], '/catalog')).data;
  ok(cat.places.length >= 5 && cat.routes.length >= 5, 'mahalla va yo‘nalishlar bor');
  const [a, b] = [cat.places[0], cat.places[7]];
  const quote = (await post(P[0], '/local/quote', { from: { placeId: a.id }, to: { placeId: b.id } })).data;
  ok(quote.price >= 8000 && quote.price % 500 === 0, `narx oldindan: ${quote.price} so‘m, ${quote.distanceKm} km`, quote);
  const near = (await post(P[0], '/local/quote', { from: { placeId: cat.places[0].id }, to: { placeId: cat.places[2].id } })).data;
  ok(near.price === 8000, 'yaqin masofa → 8 000 so‘m', near);
  const before = await outboxLen();
  const order = (await post(P[0], '/local/orders', { from: { placeId: a.id }, to: { placeId: b.id }, note: 'maktab yonida' })).data;
  ok(order.status === 'searching', 'buyurtma: Qidirilmoqda');
  if (MOCK) {
    const msgs = await outbox(before);
    ok(msgs.filter((m: any) => m.params?.chat_id === D1 || m.params?.chat_id === D2).length >= 2, 'ikkala bo‘sh haydovchiga bot xabari ketdi');
  }
  ok((await post(P[0], '/local/orders', { from: { placeId: a.id }, to: { placeId: b.id } })).status === 400, 'ikkinchi faol buyurtma taqiqlangan');
  const acc = await post(D1, `/driver/orders/${order.id}/accept`);
  ok(acc.data.status === 'accepted', 'D1 «Qabul qilaman» — Haydovchi yo‘lda');
  ok((await post(D2, `/driver/orders/${order.id}/accept`)).status === 409, 'D2 kech qoldi (birinchi olgan oladi)');
  const pv = (await get(P[0], `/local/orders/${order.id}`)).data;
  ok(pv.driver?.car_plate === '95 T 001 TT' && pv.driver?.phone, 'yo‘lovchi haydovchi va mashinani ko‘radi');
  ok((await post(D1, `/driver/orders/${order.id}/arrived`)).data.status === 'arrived', 'Yetib keldi');
  ok(!!(await post(D1, `/driver/orders/${order.id}/wait_start`)).data.wait_started_at, 'Kutish taymeri boshlandi');
  ok((await post(D1, `/driver/orders/${order.id}/start`)).data.status === 'in_progress', 'Yo‘lda');
  const done = (await post(D1, `/driver/orders/${order.id}/complete`)).data;
  ok(done.status === 'completed' && done.final_price >= order.price, `Tugadi, jami: ${done.final_price}`);
  ok((await post(P[0], '/rate', { kind: 'o', id: order.id, stars: 5 })).data.ok, 'yo‘lovchi haydovchini baholadi');
  ok((await post(D1, '/rate', { kind: 'op', id: order.id, stars: 4 })).data.ok, 'haydovchi yo‘lovchini baholadi');
  // Bekor qilish va qayta qidirish
  const o2 = (await post(P[1], '/local/orders', { from: { placeId: a.id }, to: { placeId: b.id } })).data;
  ok((await post(P[1], `/local/orders/${o2.id}/cancel`)).data.status === 'cancelled', 'yo‘lovchi buyurtmani bekor qildi');

  console.log('5) Shaharlararo: 4 kishi, kod bilan o‘tirish');
  const route = cat.routes[0];
  const depart = new Date(Date.now() + 60 * 60000).toISOString();
  const trip = (await post(D1, '/driver/trips', { routeId: route.id, direction: 'out', departAt: depart, seats: 4 })).data;
  ok(trip.id && trip.status === 'open', `reys ochildi #${trip.id}`);
  const list = (await get(P[0], '/ic/trips?dir=out')).data;
  const mine = list.find((x: any) => x.id === trip.id);
  ok(mine && mine.free === 4 && mine.price > 0, `ro‘yxatda ko‘rinadi, narx ${mine?.price}`);
  const b1 = await post(P[0], `/ic/trips/${trip.id}/book`, { seats: 1, front: true, pickupPlaceId: a.id, pickupText: 'bozor oldida' });
  ok(b1.status === 200 && /^\d{4}$/.test(b1.data.code), `P1 1 joy (old) — kod ${b1.data.code}`);
  ok((await post(P[0], `/ic/trips/${trip.id}/book`, { seats: 1, pickupText: 'x' })).status === 400, 'bir reysga ikki marta bron yo‘q');
  ok((await post(P[1], `/ic/trips/${trip.id}/book`, { seats: 1, front: true, pickupText: 'x' })).status === 400, 'old o‘rindiq band');
  const b2 = (await post(P[1], `/ic/trips/${trip.id}/book`, { seats: 2, pickupPlaceId: cat.places[3].id })).data;
  ok(b2.code && b2.seats === 2, 'P2 2 joy');
  const midTrip = (await get(P[2], `/ic/trips/${trip.id}`)).data;
  ok(midTrip.free === 1 && midTrip.booked === 3, '●●●○ — 1 joy qoldi');
  const before2 = await outboxLen();
  const b3 = (await post(P[2], `/ic/trips/${trip.id}/book`, { seats: 1, pickupPlaceId: cat.places[5].id })).data;
  ok(b3.code, 'P3 1 joy');
  const fullTrip = (await get(P[3], `/ic/trips/${trip.id}`)).data;
  ok(fullTrip.status === 'full' && fullTrip.free === 0, 'Mashina to‘ldi (4/4)');
  if (MOCK) {
    const msgs = await outbox(before2);
    const fullMsgs = msgs.filter((m: any) => /to‘ldi|toldı|заполнена|full/i.test(m.params?.text || ''));
    ok(fullMsgs.length >= 4, `«Mashina to‘ldi» xabari hammaga ketdi (${fullMsgs.length})`);
  }
  ok((await post(P[3], `/ic/trips/${trip.id}/book`, { seats: 1, pickupText: 'x' })).status === 400, 'to‘lgan reysga bron qilinmaydi');
  const parcel = (await post(P[3], `/ic/trips/${trip.id}/book`, { parcel: { desc: 'hujjatlar' }, pickupText: 'pochta yonida' })).data;
  ok(parcel.is_parcel && parcel.code, 'posilka qabul qilindi (joy egallamaydi)');
  const view1 = (await get(P[0], `/bookings/${b1.data.id}`)).data;
  ok(view1.code === b1.data.code && view1.trip.driver.car_plate === '95 T 001 TT', 'yo‘lovchi kod va mashina raqamini ko‘radi');
  const dview = (await get(D1, `/driver/trips/${trip.id}`)).data;
  ok(dview.bookings.length === 4 && dview.bookings.every((x: any) => !x.code), 'haydovchi bronlarni ko‘radi, kodlarni emas');
  ok((await post(D1, `/driver/trips/${trip.id}/board`, { code: '0000' })).status === 400, 'noto‘g‘ri kod rad etildi');
  for (const [bk, nm] of [
    [b1.data, 'P1'],
    [b2, 'P2'],
    [b3, 'P3'],
    [parcel, 'posilka'],
  ] as const) {
    const r = await post(D1, `/driver/trips/${trip.id}/board`, { code: bk.code });
    ok(r.data.status === 'boarded', `${nm} kod bilan o‘tirdi`);
  }
  ok((await get(P[0], `/bookings/${b1.data.id}`)).data.status === 'boarded', 'P1 holati: O‘tirdi');
  const dep = (await post(D1, `/driver/trips/${trip.id}/depart`, { force: false })).data;
  ok(dep.ok === true, 'to‘la mashina — tasdiqsiz jo‘nadi', dep);
  ok((await post(D1, `/driver/trips/${trip.id}/complete`)).data.ok, 'reys tugadi');
  ok((await post(P[0], '/rate', { kind: 'b', id: b1.data.id, stars: 5 })).data.ok, 'yo‘lovchi baholadi');
  ok((await post(D1, '/rate', { kind: 'bd', id: b2.id, stars: 5 })).data.ok, 'haydovchi yo‘lovchini baholadi');

  console.log('6) To‘lmasdan jo‘nash va haydovchi bronni bekor qilishi');
  const trip2 = (await post(D2, '/driver/trips', { routeId: route.id, direction: 'in', departAt: new Date(Date.now() + 40 * 60000).toISOString(), seats: 4 })).data;
  const c1 = (await post(P[0], `/ic/trips/${trip2.id}/book`, { seats: 1, pickupText: 'Nukus avtovokzal' })).data;
  const c2 = (await post(P[1], `/ic/trips/${trip2.id}/book`, { seats: 1, pickupText: 'bozor' })).data;
  await post(D2, `/driver/trips/${trip2.id}/board`, { code: c1.code });
  ok((await post(D2, `/driver/bookings/${c2.id}/remove`)).data.ok, 'haydovchi bronni bekor qildi');
  const c2v = (await get(P[1], `/bookings/${c2.id}`)).data;
  ok(c2v.can_complain === true, 'yo‘lovchi «Haydovchi kelmadi» deb shikoyat qila oladi');
  ok((await post(P[1], `/bookings/${c2.id}/complain`)).data.ok, 'shikoyat yuborildi');
  const nf = (await post(D2, `/driver/trips/${trip2.id}/depart`, { force: false })).data;
  ok(nf.needConfirm === true && nf.booked === 1, 'to‘lmagan mashina — tasdiq so‘raladi');
  ok((await post(D2, `/driver/trips/${trip2.id}/depart`, { force: true })).data.ok, 'tasdiq bilan jo‘nadi');

  if (MOCK) {
    console.log('7) Eslatmalar (30 va 10 daqiqa)');
    const trip3 = (await post(D1, '/driver/trips', { routeId: route.id, direction: 'out', departAt: new Date(Date.now() + 28 * 60000).toISOString(), seats: 4 })).data;
    const r1 = (await post(P[4], `/ic/trips/${trip3.id}/book`, { seats: 1, pickupText: 'maktab' })).data;
    let since = await outboxLen();
    await post(null, '/dev/age', { tick: true });
    let msgs = await outbox(since);
    ok(msgs.some((m: any) => m.params?.chat_id === P[4] && /28|27|29/.test(m.params?.text || '')), '30 daqiqalik eslatma ketdi');
    await post(null, '/dev/age', { trip: trip3.id, minutes: 19, tick: true });
    since = await outboxLen();
    await post(null, '/dev/age', { tick: true });
    since = Math.max(0, since - 10);
    msgs = await outbox(since);
    await webhook({ update_id: 9, callback_query: { id: 'cb1', from: { id: P[4], first_name: 'T' }, data: `go:${r1.id}`, message: { message_id: 5, chat: { id: P[4] }, text: 'x' } } });
    ok((await get(P[4], `/bookings/${r1.id}`)).data.confirmed === true, '«Boraman» tugmasi ishladi');

    console.log('8) «Kelmadi» → 3 marta → blok');
    await post(null, '/dev/age', { trip: trip3.id, minutes: 25 });
    const ns = await post(D1, `/driver/bookings/${r1.id}/noshow`);
    ok(ns.data.ok, '«Kelmadi» belgilandi (kutish vaqti o‘tgach)');
    const tripAfter = (await get(P[0], `/ic/trips/${trip3.id}`)).data;
    ok(tripAfter.free === 4, 'joy bo‘shadi va boshqalarga ko‘rinadi');
    for (let k = 0; k < 2; k++) {
      const tx = (await post(D1, '/driver/trips', { routeId: route.id, direction: 'out', departAt: new Date(Date.now() + 5 * 60000).toISOString(), seats: 4 })).data;
      const bx = (await post(P[4], `/ic/trips/${tx.id}/book`, { seats: 1, pickupText: 'x' })).data;
      ok((await post(D1, `/driver/bookings/${bx.id}/noshow`)).status === 400, 'kutish vaqti o‘tmasdan «Kelmadi» bosib bo‘lmaydi');
      await post(null, '/dev/age', { trip: tx.id, minutes: 20 });
      await post(D1, `/driver/bookings/${bx.id}/noshow`);
      await post(D1, `/driver/trips/${tx.id}/cancel`);
    }
    const blocked = (await get(P[4], '/me')).data;
    ok(blocked.user.blocked === true, '3 marta «kelmadi» → vaqtincha bloklandi');
    ok((await post(P[4], '/local/orders', { from: { placeId: a.id }, to: { placeId: b.id } })).status === 403, 'bloklangan yo‘lovchi buyurtma bera olmaydi');
    const comps = (await get(ADMIN, '/admin/complaints?status=open')).data.filter((c: any) => c.against_user === P[4]);
    ok(comps.length === 3, 'adminda 3 ta shikoyat');
    await post(ADMIN, `/admin/complaints/${comps[0].id}/reject`);
    ok((await get(P[4], '/me')).data.user.blocked === false, 'admin bittasini hisobga olmadi → blokdan chiqdi');

    console.log('9) Haydovchi topilmasa');
    await post(D1, '/driver/online', { online: false });
    await post(D2, '/driver/online', { online: false });
    const o3 = (await post(P[2], '/local/orders', { from: { placeId: a.id }, to: { placeId: b.id } })).data;
    await post(null, '/dev/age', { order: o3.id, minutes: 5, tick: true });
    ok((await get(P[2], `/local/orders/${o3.id}`)).data.status === 'expired', '3 daqiqadan so‘ng «Haydovchi topilmadi»');
    await post(D1, '/driver/online', { online: true });
    ok((await post(P[2], `/local/orders/${o3.id}/retry`)).data.status === 'searching', '«Qayta qidirish» ishladi');
    await post(P[2], `/local/orders/${o3.id}/cancel`);
  }

  console.log('10) Admin');
  const dash = (await get(ADMIN, '/admin/dashboard')).data;
  ok(dash.kpi && dash.daily.length === 14 && dash.hours.length === 24, 'bosh sahifa raqamlari va grafiklar');
  ok(dash.kpi.trips_today >= 2, `bugungi safarlar: ${dash.kpi.trips_today}`);
  const fees = (await get(ADMIN, '/admin/fees')).data;
  const feeRow = fees.rows.find((r: any) => r.id === D1);
  ok(feeRow && feeRow.balance < 0, 'D1 qarzdor (qizil)');
  const paid = (await post(ADMIN, `/admin/fees/${D1}/pay`, { amount: -feeRow.balance })).data;
  ok(paid.balance === 0, '«To‘landi» → qarz yo‘q (yashil)');
  const p1 = (await get(P[0], `/ic/trips/${trip.id}`)).data.price;
  await post(ADMIN, '/admin/gas', { gasOff: true });
  const tr4 = (await post(D2, '/driver/trips', { routeId: route.id, direction: 'out', departAt: new Date(Date.now() + 3 * 3600000).toISOString(), seats: 4 })).data;
  const p2 = (await get(P[0], `/ic/trips/${tr4.id}`)).data;
  ok(p2.gas_off === true && p2.price > 0, `«Gaz yo‘q» rejimi: narx ${p2.price} (oddiy: ${p1})`);
  await post(ADMIN, '/admin/gas', { gasOff: false });
  await post(D2, `/driver/trips/${tr4.id}/cancel`);
  const exp = (await post(ADMIN, '/admin/export', { type: 'trips', days: 30 })).data;
  ok(exp.size > 3000, `Excel (safarlar) yasaldi: ${exp.size} bayt`);
  const exp2 = (await post(ADMIN, '/admin/export', { type: 'fees' })).data;
  ok(exp2.size > 3000, `Excel (vznoslar) yasaldi: ${exp2.size} bayt`);
  const po = (await post(ADMIN, '/admin/phone-order', { name: 'TEST telefon', phone: '+998901234567', from: { placeId: a.id }, to: { placeId: b.id } })).data;
  ok(po.status === 'searching' && po.source === 'phone', 'telefon buyurtma yaratildi');
  await post(ADMIN, `/admin/orders/${po.id}/cancel`);
  const bc = (await post(ADMIN, '/admin/broadcast/count', { audience: 'drivers' })).data;
  ok(typeof bc.n === 'number', `e’lon auditoriyasi hisoblandi: ${bc.n}`);

  if (!KEEP) {
    await post(ADMIN, '/admin/cleanup-tests');
    const after = (await get(ADMIN, '/admin/users?q=TEST')).data.filter((u: any) => u.id >= T && u.id < T + 1e9);
    ok(after.length === 0, 'sinov ma’lumotlari o‘chirildi');
  }

  console.log(`\nNatija: ${passed} ✅, ${failed} ❌\n`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
