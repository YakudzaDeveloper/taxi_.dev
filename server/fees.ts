// Haftalik vznos: har dushanba hisoblanadi (charge), admin «To'landi» bosganda to'lov (payment) yoziladi.
import { q, q1 } from './db.js';
import { getSettings, once } from './settings.js';
import { nextMonday, tzParts, weekStartISO, ddmm } from '../shared/core.js';
import { t, sum } from './i18n.js';
import { say } from './users.js';

export async function ensureWeeklyCharges(driverId?: number) {
  const s = await getSettings();
  const week = weekStartISO();
  const params: unknown[] = [week, s.weeklyFee];
  let extra = '';
  if (driverId) {
    params.push(driverId);
    extra = ` and d.user_id = $3`;
  }
  await q(
    `insert into fee_ledger(driver_id, kind, amount, week_start, note)
     select d.user_id, 'charge', $2, $1::date, '' from drivers d
     where d.status in ('approved','blocked') and not d.is_demo and d.approved_at is not null ${extra}
     on conflict do nothing`,
    params,
  );
}

export async function feeBalance(driverId: number) {
  const r = await q1(
    `select coalesce(sum(case when kind='payment' then amount else -amount end),0)::int as balance,
            coalesce(sum(amount) filter (where kind='payment'),0)::int as paid,
            max(created_at) filter (where kind='payment') as last_payment
     from fee_ledger where driver_id = $1`,
    [driverId],
  );
  return { balance: r?.balance ?? 0, paid: r?.paid ?? 0, lastPayment: r?.last_payment ?? null };
}

export async function feeSummary(driverId: number) {
  const s = await getSettings();
  const b = await feeBalance(driverId);
  return { weekly: s.weeklyFee, ...b, debt: Math.max(0, -b.balance), next: nextMonday().toISOString() };
}

export async function recordPayment(driverId: number, amount: number, adminId: number, note = '') {
  const a = Math.round(Number(amount));
  if (!a || a <= 0 || a > 10_000_000) throw new Error('bad amount');
  await q(`insert into fee_ledger(driver_id, kind, amount, note, created_by) values ($1,'payment',$2,$3,$4)`, [driverId, a, note.slice(0, 100), adminId]);
  const b = await feeBalance(driverId);
  await say(driverId, (L) => ({ text: t(L, 'bot_fee_paid', { amount: sum(L, a), balance: sum(L, b.balance) }) }));
  return b;
}

export async function feeTable() {
  const s = await getSettings();
  const week = weekStartISO();
  const rows = await q(
    `select d.user_id as id, d.full_name, d.car_plate, d.status, d.is_demo, u.phone,
       coalesce(sum(case when f.kind='payment' then f.amount else -f.amount end),0)::int as balance,
       coalesce(sum(f.amount) filter (where f.kind='payment'),0)::int as paid,
       coalesce(sum(f.amount) filter (where f.kind='payment' and f.created_at >= $1::date),0)::int as paid_week,
       max(f.created_at) filter (where f.kind='payment') as last_payment
     from drivers d join users u on u.id = d.user_id
     left join fee_ledger f on f.driver_id = d.user_id
     where d.status in ('approved','blocked')
     group by d.user_id, d.full_name, d.car_plate, d.status, d.is_demo, u.phone
     order by balance asc, d.full_name`,
    [week],
  );
  const collectedWeek = rows.reduce((a, r) => a + r.paid_week, 0);
  const totalDebt = rows.reduce((a, r) => a + Math.max(0, -r.balance), 0);
  return { weekly: s.weeklyFee, next: nextMonday().toISOString(), collectedWeek, totalDebt, rows };
}

/** Cron: yakshanba — «ertaga vznos», dushanba — hisoblash va qarzdorlarga eslatma. */
export async function feeTick() {
  const s = await getSettings();
  const p = tzParts(Date.now());
  const week = weekStartISO();
  if (p.dow === 1) await ensureWeeklyCharges();
  if (p.h < 9) return; // ertalab soat 9 dan keyin eslatamiz
  if (p.dow === 0) {
    const ds = await q(`select user_id from drivers where status = 'approved' and not is_demo`);
    const nextWeek = weekStartISO(Date.now() + 86400000);
    for (const d of ds) {
      if (await once(`fee_tomorrow:${nextWeek}:${d.user_id}`)) {
        await say(d.user_id, (L) => ({ text: t(L, 'bot_fee_tomorrow', { amount: sum(L, s.weeklyFee) }) }));
      }
    }
  }
  if (p.dow === 1) {
    const ds = await q(
      `select d.user_id, coalesce(sum(case when f.kind='payment' then f.amount else -f.amount end),0)::int as balance
       from drivers d left join fee_ledger f on f.driver_id = d.user_id
       where d.status = 'approved' and not d.is_demo group by d.user_id`,
    );
    for (const d of ds) {
      if (d.balance < 0 && (await once(`fee_due:${week}:${d.user_id}`))) {
        await say(d.user_id, (L) => ({ text: t(L, 'bot_fee_due', { amount: sum(L, -d.balance) }) }));
      }
    }
  }
}

export { ddmm };
