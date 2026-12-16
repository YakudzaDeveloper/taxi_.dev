// Namunaviy (demo) ma'lumotlar: 5 haydovchi, 10 safar. Hammasi is_demo = true bilan belgilanadi
// va admin paneldagi bitta tugma bilan o'chiriladi.
import { tzDayStart, weekStartISO } from '../shared/core.js';

export type Exec = (text: string, params?: unknown[]) => Promise<any[]>;

const D = 990000000000; // demo ID lar shu sondan boshlanadi

const DRIVERS = [
  { id: D + 1, first: 'Aybek', last: 'Turımbetov', car: 'Chevrolet Cobalt', color: 'Aq', plate: '95 A 101 KA', rating: [5, 5, 4] },
  { id: D + 2, first: 'Baxadır', last: 'Jumabaev', car: 'Chevrolet Nexia 3', color: 'Kúmis reń', plate: '95 B 202 KB', rating: [5, 4] },
  { id: D + 3, first: 'Dawlet', last: 'Seytmuratov', car: 'Chevrolet Lacetti', color: 'Qara', plate: '95 C 303 KC', rating: [4, 4, 5] },
  { id: D + 4, first: 'Erjan', last: 'Qalbaev', car: 'Chevrolet Spark', color: 'Qızıl', plate: '95 D 404 KD', rating: [5] },
  { id: D + 5, first: 'Marat', last: 'Ótepov', car: 'Chevrolet Damas', color: 'Aq', plate: '95 E 505 KE', rating: [3, 4] },
];

const PASSENGERS = [
  { id: D + 101, first: 'Gúlnara', last: 'A.' },
  { id: D + 102, first: 'Saparbay', last: 'K.' },
  { id: D + 103, first: 'Zulfiya', last: 'M.' },
  { id: D + 104, first: 'Jasur', last: 'T.' },
  { id: D + 105, first: 'Aziza', last: 'R.' },
  { id: D + 106, first: 'Nurlan', last: 'B.' },
];

const phone = (id: number) => `99890${String(id).slice(-7)}`;

function hoursAgo(h: number): Date {
  return new Date(Date.now() - h * 3600000);
}

const cap = (d: Date) => new Date(Math.min(d.getTime(), Date.now() - 1000));

/** «Bugungi» namunalar har doim Toshkent bo'yicha bugungi kunga tushsin (tun yarmida ham). */
function todayAgo(h: number): number {
  const sinceMidnight = (Date.now() - tzDayStart().getTime()) / 3600000;
  return Math.min(h, Math.max(0.05, sinceMidnight * 0.8 * (h / 6)));
}

export async function removeDemo(exec: Exec): Promise<void> {
  await exec(`delete from ratings where is_demo`);
  await exec(`delete from complaints where is_demo`);
  await exec(`delete from fee_ledger where is_demo`);
  await exec(`delete from bookings where is_demo`);
  await exec(`delete from trips where is_demo`);
  await exec(`delete from order_offers where order_id in (select id from orders where is_demo)`);
  await exec(`delete from orders where is_demo`);
  await exec(`delete from users where is_demo`);
}

/** Avtomatik test foydalanuvchilari (980000000000–989999999999) va ularning barcha yozuvlarini o'chiradi. */
export async function removeTestUsers(exec: Exec): Promise<void> {
  const R = `between 980000000000 and 989999999999`;
  await exec(`delete from ratings where from_user ${R} or to_user ${R}`);
  await exec(`delete from complaints where from_user ${R} or against_user ${R}`);
  await exec(`delete from bookings where passenger_id ${R} or trip_id in (select id from trips where driver_id ${R})`);
  await exec(`delete from trips where driver_id ${R}`);
  await exec(`delete from order_offers where driver_id ${R} or order_id in (select id from orders where passenger_id ${R} or driver_id ${R})`);
  await exec(`delete from orders where passenger_id ${R} or driver_id ${R} or (source = 'phone' and passenger_name like 'TEST %')`);
  await exec(`delete from users where id ${R}`);
}

export async function demoCounts(exec: Exec): Promise<{ drivers: number; trips: number }> {
  const r = await exec(
    `select (select count(*) from drivers where is_demo)::int as drivers,
            ((select count(*) from orders where is_demo) + (select count(*) from trips where is_demo))::int as trips`,
  );
  return r[0];
}

export async function addDemo(exec: Exec): Promise<void> {
  await removeDemo(exec);

  for (const d of DRIVERS) {
    await exec(
      `insert into users(id, first_name, last_name, phone, lang, is_demo, created_at) values ($1,$2,$3,$4,'kaa',true, now() - interval '20 days')`,
      [d.id, d.first, d.last, phone(d.id)],
    );
    await exec(
      `insert into drivers(user_id, full_name, status, car_model, car_color, car_plate, is_online, online_at, approved_at, is_demo, created_at)
       values ($1,$2,'approved',$3,$4,$5,$6, now(), now() - interval '20 days', true, now() - interval '20 days')`,
      [d.id, `${d.first} ${d.last}`, d.car, d.color, d.plate, d.id === D + 1 || d.id === D + 3],
    );
  }
  for (const p of PASSENGERS) {
    await exec(`insert into users(id, first_name, last_name, phone, lang, is_demo, created_at) values ($1,$2,$3,$4,'kaa',true, now() - interval '15 days')`, [
      p.id,
      p.first,
      p.last,
      phone(p.id),
    ]);
  }

  const places = await exec(`select id, name, lat, lng from places order by sort, id limit 12`);
  const pl = (i: number) => places[i % Math.max(1, places.length)] || { id: null, name: 'Kegeyli orayı', lat: null, lng: null };

  // ——— 6 ta tuman ichi safari ———
  const local = [
    { p: 0, d: 0, from: 0, to: 7, km: 3.4, price: 12000, wait: 240, at: todayAgo(3) },
    { p: 1, d: 2, from: 5, to: 6, km: 1.5, price: 8000, wait: 0, at: todayAgo(5) },
    { p: 2, d: 1, from: 11, to: 0, km: 4.2, price: 15500, wait: 0, at: 27 },
    { p: 3, d: 3, from: 1, to: 8, km: 2.9, price: 10500, wait: 420, at: 51 },
    { p: 4, d: 0, from: 9, to: 2, km: 2.2, price: 8500, wait: 0, at: 98 },
    { p: 5, d: null, from: 3, to: 10, km: 3.6, price: 12500, wait: 0, at: 30, cancelled: true },
  ];
  for (const o of local) {
    const pass = PASSENGERS[o.p];
    const drv = o.d === null ? null : DRIVERS[o.d];
    const created = hoursAgo(o.at);
    const waitPrice = Math.max(0, Math.ceil(o.wait / 60) - 3) * 500;
    const a = pl(o.from);
    const b = pl(o.to);
    const order = await exec(
      `insert into orders(passenger_id, passenger_name, passenger_phone, driver_id, from_place_id, from_text, from_lat, from_lng,
         to_place_id, to_text, to_lat, to_lng, distance_km, price, wait_seconds, wait_price, final_price, status, cancelled_by,
         created_at, searching_since, accepted_at, arrived_at, started_at, completed_at, cancelled_at, is_demo)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$20,$21,$22,$23,$24,$25,true) returning id`,
      [
        pass.id,
        `${pass.first} ${pass.last}`,
        phone(pass.id),
        drv?.id ?? null,
        a.id,
        a.name,
        a.lat,
        a.lng,
        b.id,
        b.name,
        b.lat,
        b.lng,
        o.km,
        o.price,
        o.wait,
        waitPrice,
        o.cancelled ? null : o.price + waitPrice,
        o.cancelled ? 'cancelled' : 'completed',
        o.cancelled ? 'passenger' : null,
        created,
        o.cancelled ? null : cap(new Date(created.getTime() + 60000)),
        o.cancelled ? null : cap(new Date(created.getTime() + 7 * 60000)),
        o.cancelled ? null : cap(new Date(created.getTime() + 10 * 60000)),
        o.cancelled ? null : cap(new Date(created.getTime() + 22 * 60000)),
        o.cancelled ? cap(new Date(created.getTime() + 2 * 60000)) : null,
      ],
    );
    if (drv && !o.cancelled) {
      await exec(`insert into ratings(from_user, to_user, ref_kind, ref_id, stars, is_demo) values ($1,$2,'order',$3,$4,true)`, [
        pass.id,
        drv.id,
        order[0].id,
        drv.rating[0],
      ]);
    }
  }

  // ——— 4 ta shaharlararo reys ———
  const routes = await exec(`select id, price_day, price_night from routes order by sort, id limit 3`);
  if (routes.length) {
    const r = (i: number) => routes[i % routes.length];
    const trips = [
      { d: 0, route: r(0), dir: 'out', at: todayAgo(6), seats: [1, 1, 1, 1], noShow: -1, night: false },
      { d: 1, route: r(0), dir: 'in', at: 30, seats: [2, 1, 1], noShow: 2, night: false },
      { d: 2, route: r(1), dir: 'out', at: 74, seats: [1, 1, 2], noShow: -1, night: false },
      { d: 4, route: r(2), dir: 'out', at: 124, seats: [1, 1], noShow: -1, night: true },
    ];
    let codeSeq = 1234;
    for (const t of trips) {
      const drv = DRIVERS[t.d];
      const depart = hoursAgo(t.at);
      const price = t.night ? t.route.price_night : t.route.price_day;
      const trip = await exec(
        `insert into trips(driver_id, route_id, direction, depart_at, seats_total, status, full_notified, departed_at, completed_at, created_at, is_demo)
         values ($1,$2,$3,$4,4,'completed',true,$5,$6,$7,true) returning id`,
        [drv.id, t.route.id, t.dir, depart, depart, cap(new Date(depart.getTime() + 75 * 60000)), new Date(depart.getTime() - 3 * 3600000)],
      );
      for (let i = 0; i < t.seats.length; i++) {
        const pass = PASSENGERS[(i + t.d) % PASSENGERS.length];
        const noShow = i === t.noShow;
        const seats = t.seats[i];
        const p = pl(i + t.d);
        const b = await exec(
          `insert into bookings(trip_id, passenger_id, passenger_name, passenger_phone, seats, front, pickup_place_id, pickup_text,
             code, status, price_per_seat, total, confirmed, boarded_at, created_at, is_demo)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,true,$13,$14,true) returning id`,
          [
            trip[0].id,
            pass.id,
            `${pass.first} ${pass.last}`,
            phone(pass.id),
            seats,
            i === 0,
            p.id,
            p.name,
            String(codeSeq++),
            noShow ? 'no_show' : 'completed',
            price,
            noShow ? 0 : price * seats,
            noShow ? null : new Date(depart.getTime() - 5 * 60000),
            new Date(depart.getTime() - (2 + i) * 3600000),
          ],
        );
        if (noShow) {
          await exec(`update users set no_show_count = no_show_count + 1 where id = $1`, [pass.id]);
          await exec(
            `insert into complaints(kind, from_user, against_user, booking_id, status, created_at, is_demo) values ('passenger_no_show',$1,$2,$3,'open',$4,true)`,
            [drv.id, pass.id, b[0].id, cap(new Date(depart.getTime() + 12 * 60000))],
          );
        } else if (i < drv.rating.length) {
          await exec(`insert into ratings(from_user, to_user, ref_kind, ref_id, stars, is_demo) values ($1,$2,'booking',$3,$4,true)`, [
            pass.id,
            drv.id,
            b[0].id,
            drv.rating[i % drv.rating.length],
          ]);
        }
      }
    }
  }

  // Reyting yig'indilarini qayta hisoblash
  await exec(
    `update users u set rating_sum = coalesce(s.sum,0), rating_count = coalesce(s.cnt,0)
     from (select to_user, sum(stars)::int as sum, count(*)::int as cnt from ratings group by to_user) s
     where s.to_user = u.id and u.is_demo`,
  );

  // ——— Vznoslar: o'tgan va shu hafta ———
  const thisWeek = weekStartISO();
  const lastWeek = weekStartISO(Date.now() - 7 * 86400000);
  const paid = [2, 2, 2, 1, 0];
  for (let i = 0; i < DRIVERS.length; i++) {
    const d = DRIVERS[i];
    for (const w of [lastWeek, thisWeek]) {
      await exec(`insert into fee_ledger(driver_id, kind, amount, week_start, is_demo) values ($1,'charge',50000,$2,true) on conflict do nothing`, [d.id, w]);
    }
    for (let k = 0; k < paid[i]; k++) {
      await exec(`insert into fee_ledger(driver_id, kind, amount, note, created_at, is_demo) values ($1,'payment',50000,'naqd',$2,true)`, [
        d.id,
        hoursAgo(k === 0 ? 150 : 20),
      ]);
    }
  }
}
