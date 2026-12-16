// Ma'lumotlar bazasi tuzilishi. Yangi ustun qo'shilsa, SCHEMA_VERSION ni bittaga oshiring
// va o'zgarishni "alter table ... add column if not exists" ko'rinishida oxiriga yozing.
export const SCHEMA_VERSION = 1;

export const SCHEMA_SQL = `
create table if not exists kv (
  k text primary key,
  v jsonb
);

create table if not exists users (
  id bigint primary key,
  first_name text not null default '',
  last_name text not null default '',
  username text,
  phone text,
  lang text,
  blocked boolean not null default false,
  blocked_reason text,
  no_show_count int not null default 0,
  late_cancel_count int not null default 0,
  rating_sum int not null default 0,
  rating_count int not null default 0,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz
);

create table if not exists drivers (
  user_id bigint primary key references users(id) on delete cascade,
  full_name text not null default '',
  status text not null default 'pending',
  car_model text not null default '',
  car_color text not null default '',
  car_plate text not null default '',
  is_online boolean not null default false,
  online_at timestamptz,
  block_reason text,
  no_show_count int not null default 0,
  approved_at timestamptz,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists driver_docs (
  driver_id bigint not null references drivers(user_id) on delete cascade,
  kind text not null,
  data text not null,
  primary key (driver_id, kind)
);

create table if not exists dispatchers (
  user_id bigint primary key references users(id) on delete cascade,
  added_by bigint,
  created_at timestamptz not null default now()
);

create table if not exists places (
  id serial primary key,
  name text not null,
  landmark text not null default '',
  lat double precision,
  lng double precision,
  active boolean not null default true,
  sort int not null default 0
);

create table if not exists routes (
  id serial primary key,
  city jsonb not null,
  km int not null default 0,
  price_day int not null default 0,
  price_night int not null default 0,
  price_day_nogas int not null default 0,
  price_night_nogas int not null default 0,
  parcel_price int not null default 10000,
  active boolean not null default true,
  sort int not null default 0
);

create table if not exists orders (
  id serial primary key,
  passenger_id bigint references users(id) on delete set null,
  passenger_name text not null default '',
  passenger_phone text not null default '',
  driver_id bigint references users(id) on delete set null,
  from_place_id int,
  from_text text not null,
  from_lat double precision,
  from_lng double precision,
  to_place_id int,
  to_text text not null,
  to_lat double precision,
  to_lng double precision,
  note text not null default '',
  distance_km numeric(7,2),
  price int not null,
  wait_seconds int not null default 0,
  wait_started_at timestamptz,
  wait_price int not null default 0,
  final_price int,
  status text not null default 'searching',
  cancelled_by text,
  source text not null default 'app',
  created_by bigint,
  created_at timestamptz not null default now(),
  searching_since timestamptz not null default now(),
  accepted_at timestamptz,
  arrived_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  is_demo boolean not null default false
);
create index if not exists orders_status_idx on orders(status);
create index if not exists orders_passenger_idx on orders(passenger_id);
create index if not exists orders_driver_idx on orders(driver_id);
create index if not exists orders_created_idx on orders(created_at);

create table if not exists order_offers (
  order_id int not null references orders(id) on delete cascade,
  driver_id bigint not null,
  message_id bigint,
  primary key (order_id, driver_id)
);

create table if not exists trips (
  id serial primary key,
  driver_id bigint not null references users(id) on delete cascade,
  route_id int not null references routes(id),
  direction text not null default 'out',
  depart_at timestamptz not null,
  seats_total int not null default 4,
  note text not null default '',
  status text not null default 'open',
  full_notified boolean not null default false,
  departed_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  is_demo boolean not null default false
);
create index if not exists trips_status_idx on trips(status, depart_at);
create index if not exists trips_driver_idx on trips(driver_id);

create table if not exists bookings (
  id serial primary key,
  trip_id int not null references trips(id) on delete cascade,
  passenger_id bigint references users(id) on delete set null,
  passenger_name text not null default '',
  passenger_phone text not null default '',
  seats int not null default 1,
  front boolean not null default false,
  is_parcel boolean not null default false,
  parcel_desc text not null default '',
  pickup_place_id int,
  pickup_text text not null default '',
  pickup_lat double precision,
  pickup_lng double precision,
  note text not null default '',
  code text not null,
  status text not null default 'booked',
  price_per_seat int not null default 0,
  total int not null default 0,
  confirmed boolean not null default false,
  reminded30 boolean not null default false,
  reminded10 boolean not null default false,
  driver_arrived_at timestamptz,
  boarded_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by text,
  late_cancel boolean not null default false,
  complained boolean not null default false,
  source text not null default 'app',
  created_at timestamptz not null default now(),
  is_demo boolean not null default false
);
create index if not exists bookings_trip_idx on bookings(trip_id);
create index if not exists bookings_passenger_idx on bookings(passenger_id);

create table if not exists complaints (
  id serial primary key,
  kind text not null,
  from_user bigint,
  against_user bigint,
  order_id int,
  booking_id int,
  text text not null default '',
  status text not null default 'open',
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  is_demo boolean not null default false
);

create table if not exists ratings (
  id serial primary key,
  from_user bigint not null,
  to_user bigint not null,
  ref_kind text not null,
  ref_id int not null,
  stars int not null,
  created_at timestamptz not null default now(),
  is_demo boolean not null default false,
  unique (from_user, ref_kind, ref_id, to_user)
);

create table if not exists fee_ledger (
  id serial primary key,
  driver_id bigint not null references users(id) on delete cascade,
  kind text not null,
  amount int not null,
  week_start date,
  note text not null default '',
  created_by bigint,
  created_at timestamptz not null default now(),
  is_demo boolean not null default false
);
create unique index if not exists fee_charge_week_uq on fee_ledger(driver_id, week_start) where kind = 'charge';

create table if not exists sent_log (
  k text primary key,
  at timestamptz not null default now()
);

create table if not exists broadcasts (
  id serial primary key,
  audience text not null,
  text text not null,
  sent int not null default 0,
  failed int not null default 0,
  created_by bigint,
  created_at timestamptz not null default now()
);
`;
