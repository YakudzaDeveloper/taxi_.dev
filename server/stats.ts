// Admin bosh sahifasi uchun raqamlar va grafiklar, haydovchi daromadi
import { q, q1 } from './db.js';
import { getSettings } from './settings.js';
import { cityName, type Lang } from './i18n.js';

const TZ = `'Asia/Tashkent'`;
const dayStart = `(date_trunc('day', now() at time zone ${TZ}) at time zone ${TZ})`;

/** Yakunlangan safarlar (tuman ichi + shaharlararo reyslar) yagona ko'rinishda */
const RIDES = `
  select 'local' as kind, o.driver_id, o.completed_at as at, o.final_price as income, null::int as route_id, null::text as direction, 1 as passengers, o.is_demo
    from orders o where o.status = 'completed'
  union all
  select 'ic' as kind, tr.driver_id, coalesce(tr.departed_at, tr.depart_at) as at,
    coalesce((select sum(b.total) from bookings b where b.trip_id = tr.id and b.status in ('boarded','completed')),0)::int as income,
    tr.route_id, tr.direction,
    coalesce((select sum(greatest(b.seats,0)) from bookings b where b.trip_id = tr.id and b.status in ('boarded','completed')),0)::int as passengers,
    tr.is_demo
    from trips tr where tr.status in ('departed','completed')
`;

export async function dashboard(lang: Lang) {
  const s = await getSettings();
  const kpi = await q1(
    `with r as (${RIDES})
     select
       (select count(*) from r where at >= ${dayStart})::int as trips_today,
       (select coalesce(sum(income),0) from r where at >= ${dayStart})::int as revenue_today,
       (select count(*) from drivers where status = 'approved' and is_online)::int as online_drivers,
       ((select count(*) from trips where status in ('open','full','departed')) +
        (select count(*) from orders where status in ('searching','accepted','arrived','in_progress')))::int as active_trips,
       ((select count(*) from orders where status = 'cancelled' and cancelled_at >= ${dayStart}) +
        (select count(*) from bookings where status = 'cancelled' and cancelled_at >= ${dayStart}) +
        (select count(*) from trips where status = 'cancelled' and cancelled_at >= ${dayStart}))::int as cancelled_today,
       (select count(*) from complaints where kind in ('passenger_no_show','driver_no_show') and created_at >= ${dayStart})::int as noshow_today,
       (select count(*) from complaints where status = 'open')::int as open_complaints,
       (select count(*) from drivers where status = 'pending')::int as pending_drivers`,
  );

  const daily = await q(
    `with r as (${RIDES}), days as (
       select generate_series((now() at time zone ${TZ})::date - 13, (now() at time zone ${TZ})::date, '1 day')::date as d)
     select to_char(days.d, 'DD.MM') as label,
       count(r.at) filter (where r.kind = 'local')::int as local,
       count(r.at) filter (where r.kind = 'ic')::int as ic
     from days left join r on (r.at at time zone ${TZ})::date = days.d
     group by days.d order by days.d`,
  );
  const weekly = await q(
    `with r as (${RIDES}), weeks as (
       select generate_series(date_trunc('week', now() at time zone ${TZ})::date - 49, date_trunc('week', now() at time zone ${TZ})::date, '7 days')::date as w)
     select to_char(weeks.w, 'DD.MM') as label,
       count(r.at) filter (where r.kind = 'local')::int as local,
       count(r.at) filter (where r.kind = 'ic')::int as ic
     from weeks left join r on date_trunc('week', r.at at time zone ${TZ})::date = weeks.w
     group by weeks.w order by weeks.w`,
  );
  const hours = await q(
    `with r as (${RIDES}), h as (select generate_series(0,23) as h)
     select h.h as hour, count(r.at)::int as n
     from h left join r on extract(hour from r.at at time zone ${TZ})::int = h.h and r.at >= now() - interval '30 days'
     group by h.h order by h.h`,
  );
  const routesRaw = await q(
    `with r as (${RIDES})
     select r.route_id, r.direction, count(*)::int as trips, sum(r.passengers)::int as passengers, rt.city
     from r join routes rt on rt.id = r.route_id
     where r.kind = 'ic' and r.at >= now() - interval '30 days'
     group by r.route_id, r.direction, rt.city order by passengers desc, trips desc limit 6`,
  );
  const home = cityName(s.homeName, lang);
  const routes = routesRaw.map((r) => ({
    label: r.direction === 'in' ? `${cityName(r.city, lang)} → ${home}` : `${home} → ${cityName(r.city, lang)}`,
    trips: r.trips,
    passengers: r.passengers,
  }));
  const split = await q1(
    `with r as (${RIDES}) select count(*) filter (where kind='local')::int as local, count(*) filter (where kind='ic')::int as ic
     from r where at >= now() - interval '30 days'`,
  );
  const leaders = await q(
    `with r as (${RIDES})
     select d.user_id as id, d.full_name, d.car_plate, d.is_demo, u.rating_sum, u.rating_count,
       count(r.at)::int as trips, coalesce(sum(r.income),0)::int as income
     from drivers d join users u on u.id = d.user_id
     left join r on r.driver_id = d.user_id and r.at >= now() - interval '30 days'
     where d.status in ('approved','blocked')
     group by d.user_id, d.full_name, d.car_plate, d.is_demo, u.rating_sum, u.rating_count
     order by trips desc, income desc limit 10`,
  );
  const demo = await q1(
    `select (select count(*) from drivers where is_demo)::int as drivers,
            ((select count(*) from orders where is_demo) + (select count(*) from trips where is_demo))::int as trips`,
  );
  return {
    kpi,
    gasOff: s.gasOff,
    daily,
    weekly,
    hours,
    routes,
    split,
    leaders: leaders.map((l) => ({ ...l, rating: l.rating_count ? Math.round((l.rating_sum / l.rating_count) * 10) / 10 : null })),
    demo,
  };
}

export async function driverEarnings(driverId: number) {
  const r = await q1(
    `with r as (${RIDES})
     select
       coalesce(sum(income) filter (where at >= ${dayStart}),0)::int as today,
       count(*) filter (where at >= ${dayStart})::int as today_n,
       coalesce(sum(income) filter (where at >= (date_trunc('week', now() at time zone ${TZ}) at time zone ${TZ})),0)::int as week,
       count(*) filter (where at >= (date_trunc('week', now() at time zone ${TZ}) at time zone ${TZ}))::int as week_n,
       coalesce(sum(income) filter (where at >= (date_trunc('month', now() at time zone ${TZ}) at time zone ${TZ})),0)::int as month,
       count(*) filter (where at >= (date_trunc('month', now() at time zone ${TZ}) at time zone ${TZ}))::int as month_n
     from r where driver_id = $1`,
    [driverId],
  );
  return r;
}

/** Excel uchun: barcha safarlar ro'yxati */
export async function ridesForExport(days: number | null) {
  const since = days ? `now() - interval '${Math.round(days)} days'` : `'-infinity'::timestamptz`;
  const local = await q(
    `select o.id, o.created_at, o.completed_at, o.status, o.from_text, o.to_text, o.distance_km, o.price, o.wait_price, o.final_price,
       o.passenger_name, o.passenger_phone, d.full_name as driver_name, d.car_plate, o.source, o.is_demo
     from orders o left join drivers d on d.user_id = o.driver_id
     where o.created_at >= ${since} order by o.created_at desc`,
  );
  const ic = await q(
    `select tr.id, tr.depart_at, tr.departed_at, tr.status, tr.direction, r.city, tr.seats_total, d.full_name as driver_name, d.car_plate, tr.is_demo,
       coalesce((select sum(b.seats) from bookings b where b.trip_id = tr.id and b.status in ('boarded','completed') and not b.is_parcel),0)::int as passengers,
       coalesce((select count(*) from bookings b where b.trip_id = tr.id and b.status in ('boarded','completed') and b.is_parcel),0)::int as parcels,
       coalesce((select count(*) from bookings b where b.trip_id = tr.id and b.status = 'no_show'),0)::int as no_shows,
       coalesce((select sum(b.total) from bookings b where b.trip_id = tr.id and b.status in ('boarded','completed')),0)::int as income
     from trips tr join routes r on r.id = tr.route_id join drivers d on d.user_id = tr.driver_id
     where tr.depart_at >= ${since} order by tr.depart_at desc`,
  );
  return { local, ic };
}
