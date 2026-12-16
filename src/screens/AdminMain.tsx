// Admin: bosh sahifa (raqamlar, grafiklar, reyting), haydovchilar, vznos, yo'lovchilar, shikoyatlar
import { useEffect, useState } from 'preact/hooks';
import { t, sum } from '../lib/i18n';
import { go } from '../lib/router';
import { api } from '../lib/api';
import { useStore, toast } from '../lib/store';
import { confirmDialog, haptic } from '../lib/tg';
import { ddmm, hhmm, prettyPhone } from '../../shared/core';
import { BarChart, ChartCard, DataTable, HBars, SplitBar } from '../charts';
import { Badge, Btn, CallBtn, Card, Empty, Field, Input, Item, RatingText, Screen, Seg, Skeleton, Switch, showError, usePoll } from '../ui';

export function AdminHome() {
  const st = useStore();
  const owner = st.me!.role.owner;
  const [d, setD] = useState<any>(null);
  const [mode, setMode] = useState<'day' | 'week'>('day');
  const load = () =>
    api
      .get('/admin/dashboard')
      .then(setD)
      .catch(showError);
  usePoll(load, 30000, []);

  if (!d) {
    return (
      <Screen title={t('adm_title')} backTo="/">
        <Skeleton n={5} />
      </Screen>
    );
  }
  const k = d.kpi;
  const series = [
    { name: t('local_short'), color: 'var(--s1)' },
    { name: t('intercity_short'), color: 'var(--s2)' },
  ];
  const chart = mode === 'day' ? d.daily : d.weekly;

  const menu: { icon: string; label: string; path: string; count?: number; owner?: boolean }[] = [
    { icon: '📞', label: t('menu_phone_order'), path: '/admin/phone' },
    { icon: '🧑‍✈️', label: t('menu_drivers'), path: '/admin/drivers', count: k.pending_drivers },
    { icon: '💵', label: t('menu_fees'), path: '/admin/fees' },
    { icon: '⚠️', label: t('menu_complaints'), path: '/admin/complaints', count: k.open_complaints },
    { icon: '👥', label: t('menu_passengers'), path: '/admin/users' },
    { icon: '🧾', label: t('menu_trips'), path: '/admin/trips' },
    { icon: '💰', label: t('menu_settings'), path: '/admin/settings', owner: true },
    { icon: '🛣️', label: t('menu_routes'), path: '/admin/routes', owner: true },
    { icon: '🏘️', label: t('menu_places'), path: '/admin/places', owner: true },
    { icon: '📢', label: t('menu_broadcast'), path: '/admin/broadcast', owner: true },
    { icon: '📊', label: t('menu_export'), path: '/admin/export' },
    { icon: '🧑‍💼', label: t('menu_dispatchers'), path: '/admin/dispatchers', owner: true },
    { icon: '🧪', label: t('menu_demo'), path: '/admin/demo', owner: true },
  ];

  return (
    <Screen title={t('adm_title')} backTo="/">
      <Card kind={d.gasOff ? 'warn' : 'ok'}>
        <div class="gas-card">
          <div style={{ fontSize: '40px' }}>⛽</div>
          <div class="grow">
            <div class="hint small" style={{ fontWeight: 700 }}>
              {t('gas_mode')}
            </div>
            <div class="big">{d.gasOff ? t('gas_off') : t('gas_on')}</div>
            <div class="small">{d.gasOff ? t('gas_off_hint') : t('gas_on_hint')}</div>
          </div>
          {owner && (
            <Switch
              on={d.gasOff}
              onChange={async (v) => {
                if (!(await confirmDialog(v ? t('gas_toggle_on') : t('gas_toggle_off')))) return;
                try {
                  await api.post('/admin/gas', { gasOff: v });
                  haptic('success');
                  load();
                } catch (e) {
                  showError(e);
                }
              }}
            />
          )}
        </div>
      </Card>

      {(k.pending_drivers > 0 || k.open_complaints > 0) && (
        <div class="stack mt">
          {k.pending_drivers > 0 && (
            <button class="banner warn" style={{ width: '100%', border: 0 }} onClick={() => go('/admin/drivers?s=pending')}>
              🆕 {t('adm_pending_drivers')}: {k.pending_drivers} ›
            </button>
          )}
          {k.open_complaints > 0 && (
            <button class="banner bad" style={{ width: '100%', border: 0 }} onClick={() => go('/admin/complaints')}>
              ⚠️ {t('adm_open_complaints')}: {k.open_complaints} ›
            </button>
          )}
        </div>
      )}

      <div class="kpis mt">
        <div class="kpi hero">
          <div class="l">💰 {t('adm_revenue_today')}</div>
          <div class="v num">{sum(k.revenue_today)}</div>
        </div>
        <div class="kpi">
          <div class="v num">{k.trips_today}</div>
          <div class="l">🚕 {t('adm_trips_today')}</div>
        </div>
        <div class="kpi good">
          <div class="v num">{k.online_drivers}</div>
          <div class="l">🟢 {t('adm_online_drivers')}</div>
        </div>
        <div class="kpi">
          <div class="v num">{k.active_trips}</div>
          <div class="l">🛣️ {t('adm_active_trips')}</div>
        </div>
        <div class={`kpi ${k.cancelled_today ? 'bad' : ''}`}>
          <div class="v num">{k.cancelled_today}</div>
          <div class="l">❌ {t('adm_cancelled_today')}</div>
        </div>
        <div class={`kpi ${k.noshow_today ? 'bad' : ''}`} style={{ gridColumn: 'span 2' }}>
          <div class="v num">{k.noshow_today}</div>
          <div class="l">⚠️ {t('adm_noshow_today')}</div>
        </div>
      </div>

      <div class="mt-l" />
      <div class="menu-grid">
        {menu
          .filter((m) => !m.owner || owner)
          .map((m) => (
            <button key={m.path} onClick={() => go(m.path)}>
              <span class="ico">{m.icon}</span>
              {m.label}
              {m.count ? (
                <span class="cnt">
                  <Badge kind="bad">{m.count}</Badge>
                </span>
              ) : null}
            </button>
          ))}
      </div>

      <div class="mt-l" />
      <ChartCard
        title={mode === 'day' ? t('chart_daily') : t('chart_weekly')}
        table={<DataTable head={['', t('local_short'), t('intercity_short')]} rows={chart.map((r: any) => [r.label, r.local, r.ic])} />}
      >
        <Seg
          value={mode}
          onChange={setMode}
          options={[
            { value: 'day', label: t('by_day') },
            { value: 'week', label: t('by_week') },
          ]}
        />
        <div class="mt">
          <BarChart labels={chart.map((r: any) => r.label)} values={[chart.map((r: any) => r.local), chart.map((r: any) => r.ic)]} series={series} />
        </div>
      </ChartCard>
      <div class="mt" />
      <ChartCard title={t('chart_hours')} table={<DataTable head={['', '#']} rows={d.hours.map((h: any) => [`${h.hour}:00`, h.n])} />}>
        <BarChart
          labels={d.hours.map((h: any) => String(h.hour))}
          values={[d.hours.map((h: any) => h.n)]}
          series={[{ name: t('adm_trips_today'), color: 'var(--s1)' }]}
          labelEvery={3}
        />
      </ChartCard>
      <div class="mt" />
      <ChartCard title={t('chart_routes')}>
        <HBars rows={d.routes.map((r: any) => ({ label: r.label, value: r.passengers, sub: `${r.passengers} 👤 · ${r.trips} 🚗` }))} />
      </ChartCard>
      <div class="mt" />
      <ChartCard title={t('chart_split')}>
        <SplitBar
          parts={[
            { label: t('local_short'), value: d.split?.local || 0, color: 'var(--s1)' },
            { label: t('intercity_short'), value: d.split?.ic || 0, color: 'var(--s2)' },
          ]}
        />
      </ChartCard>

      <div class="h2">🏆 {t('leaderboard')}</div>
      <div class="card" style={{ padding: '6px 10px' }}>
        {d.leaders.length ? (
          <table class="table">
            <thead>
              <tr>
                <th>{t('col_driver')}</th>
                <th class="r">{t('col_trips')}</th>
                <th class="r">{t('col_income')}</th>
                <th class="r">{t('col_rating')}</th>
              </tr>
            </thead>
            <tbody>
              {d.leaders.map((l: any, i: number) => (
                <tr key={l.id} onClick={() => go(`/admin/driver/${l.id}`)}>
                  <td>
                    <b>{i < 3 ? ['🥇', '🥈', '🥉'][i] : `${i + 1}.`}</b> {l.full_name}
                    {l.is_demo && (
                      <>
                        {' '}
                        <Badge>{t('demo_badge')}</Badge>
                      </>
                    )}
                  </td>
                  <td class="r num">{l.trips}</td>
                  <td class="r num">{sum(l.income)}</td>
                  <td class="r">{l.rating ? `⭐${l.rating.toFixed(1)}` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div class="hint center">{t('no_data')}</div>
        )}
      </div>
      {d.demo?.drivers > 0 && (
        <Card kind="info" style={{ marginTop: '14px' }} onClick={() => owner && go('/admin/demo')}>
          🧪 {t('demo_count', { drivers: d.demo.drivers, trips: d.demo.trips })}
        </Card>
      )}
    </Screen>
  );
}

export function AdminDrivers() {
  const initial = (location.hash.split('?s=')[1] as any) || 'approved';
  const [tab, setTab] = useState<'pending' | 'approved' | 'blocked'>(initial);
  const [rows, setRows] = useState<any[] | null>(null);
  useEffect(() => {
    setRows(null);
    api.get(`/admin/drivers?status=${tab}`).then(setRows).catch(showError);
  }, [tab]);
  return (
    <Screen title={t('menu_drivers')} backTo="/admin">
      <Seg
        value={tab}
        onChange={setTab}
        options={[
          { value: 'pending', label: t('tab_pending') },
          { value: 'approved', label: t('tab_approved') },
          { value: 'blocked', label: t('tab_blocked') },
        ]}
      />
      <div class="mt">
        {!rows ? (
          <Skeleton />
        ) : rows.length ? (
          <div class="list">
            {rows.map((d) => (
              <Item
                key={d.user_id}
                icon={d.is_online ? '🟢' : '🧑‍✈️'}
                title={
                  <>
                    {d.full_name} {d.is_demo && <Badge>{t('demo_badge')}</Badge>}
                  </>
                }
                sub={`${d.car_model}, ${d.car_color} · ${d.car_plate} · ${prettyPhone(d.phone)}`}
                end={
                  <>
                    <div>{t('trips_n', { n: d.trips })}</div>
                    {d.rating_count ? <RatingText value={d.rating_sum / d.rating_count} /> : null}
                  </>
                }
                onClick={() => go(`/admin/driver/${d.user_id}`)}
              />
            ))}
          </div>
        ) : (
          <Empty icon="🧑‍✈️" title={t('no_data')} />
        )}
      </div>
      <div class="mt-l">
        <Btn kind="card-btn" onClick={() => go('/admin/users?make=1')}>
          ➕ {t('make_driver')}
        </Btn>
        <div class="hint small center mt">{t('add_driver_hint')}</div>
      </div>
    </Screen>
  );
}

export function AdminDriver(props: { id: string }) {
  const [d, setD] = useState<any>(null);
  const load = () => api.get(`/admin/drivers/${props.id}`).then(setD).catch(showError);
  useEffect(() => {
    load();
  }, [props.id]);
  if (!d) {
    return (
      <Screen backTo="/admin/drivers">
        <Skeleton />
      </Screen>
    );
  }
  const act = async (a: string) => {
    if (!(await confirmDialog(t('sure_q')))) return;
    await api.post(`/admin/drivers/${d.user_id}/${a}`);
    haptic('success');
    toast(t('saved'));
    load();
  };
  const docs = [
    ['license', t('doc_license')],
    ['techpass', t('doc_techpass')],
    ['car', t('doc_car')],
    ['selfie', t('doc_selfie')],
  ];
  const statusBadge: Record<string, string> = { pending: 'warn', approved: 'ok', blocked: 'bad', rejected: 'bad' };
  const statusLabel: Record<string, string> = { pending: t('tab_pending'), approved: t('tab_approved'), blocked: t('tab_blocked'), rejected: t('reject') };
  return (
    <Screen title={d.full_name} backTo="/admin/drivers">
      <Card>
        <div class="row between">
          <Badge kind={statusBadge[d.status]}>{statusLabel[d.status]}</Badge>
          {d.rating_count ? <RatingText value={d.rating_sum / d.rating_count} /> : null}
        </div>
        <div class="mt" style={{ fontSize: '18px' }}>
          🚗 {d.car_model}, {d.car_color} <span class="plate">{d.car_plate}</span>
        </div>
        <div class="hint mt">
          📱 {prettyPhone(d.phone)} {d.username ? `· @${d.username}` : ''}
        </div>
        <div class="hint">
          {t('joined')}: {ddmm(d.joined)} · {t('noshow_count', { n: d.no_show_count })}
        </div>
        {d.block_reason && d.status === 'blocked' && <div class="banner bad mt">🚫 {d.block_reason === 'debt' ? t('reason_debt') : d.block_reason === 'no_show' ? t('reason_no_show') : t('reason_admin')}</div>}
        <div class="mt">
          <CallBtn phone={d.phone} />
        </div>
      </Card>
      {Object.keys(d.docs || {}).length > 0 && (
        <>
          <div class="h2">{t('view_docs')}</div>
          <div class="docs">
            {docs.map(([k, label]) =>
              d.docs[k] ? (
                <div key={k}>
                  <img src={d.docs[k]} alt={label} onClick={() => window.open(d.docs[k])} />
                  <div class="hint small center">{label}</div>
                </div>
              ) : null,
            )}
          </div>
        </>
      )}
      <div class="btns mt-l">
        {d.status === 'pending' && (
          <>
            <Btn kind="ok" xl onClick={() => act('approve')}>
              {t('approve')}
            </Btn>
            <Btn kind="danger" onClick={() => act('reject')}>
              {t('reject')}
            </Btn>
          </>
        )}
        {d.status === 'approved' && (
          <Btn kind="danger" onClick={() => act('block')}>
            {t('block')}
          </Btn>
        )}
        {(d.status === 'blocked' || d.status === 'rejected') && (
          <Btn kind="ok" onClick={() => act(d.status === 'rejected' ? 'approve' : 'unblock')}>
            {d.status === 'rejected' ? t('approve') : t('unblock')}
          </Btn>
        )}
      </div>
    </Screen>
  );
}

export function AdminFees() {
  const st = useStore();
  const owner = st.me!.role.owner;
  const [d, setD] = useState<any>(null);
  const load = () => api.get('/admin/fees').then(setD).catch(showError);
  useEffect(() => {
    load();
  }, []);
  if (!d) {
    return (
      <Screen title={t('menu_fees')} backTo="/admin">
        <Skeleton />
      </Screen>
    );
  }
  return (
    <Screen title={t('menu_fees')} sub={`${t('fee_weekly', { amount: sum(d.weekly) })} · ${t('fee_next', { date: ddmm(d.next) })}`} backTo="/admin">
      <div class="kpis">
        <div class="kpi good">
          <div class="v num" style={{ fontSize: '24px' }}>
            {sum(d.collectedWeek)}
          </div>
          <div class="l">{t('fee_week_collected')}</div>
        </div>
        <div class={`kpi ${d.totalDebt ? 'bad' : 'good'}`}>
          <div class="v num" style={{ fontSize: '24px' }}>
            {sum(d.totalDebt)}
          </div>
          <div class="l">{t('fee_total_debt')}</div>
        </div>
      </div>
      <div class="list mt">
        {d.rows.length ? (
          d.rows.map((r: any) => {
            const debt = r.balance < 0;
            return (
              <div class="fee-row" key={r.id}>
                <span class={`fee-dot ${debt ? 'bad' : 'ok'}`} />
                <div class="grow" onClick={() => go(`/admin/driver/${r.id}`)}>
                  <div style={{ fontWeight: 700 }}>
                    {r.full_name} {r.is_demo && <Badge>{t('demo_badge')}</Badge>} {r.status === 'blocked' && <Badge kind="bad">🚫</Badge>}
                  </div>
                  <div class="small" style={{ color: debt ? 'var(--bad)' : 'var(--ok)', fontWeight: 700 }}>
                    {debt ? t('fee_debt', { amount: sum(-r.balance) }) : r.balance > 0 ? t('fee_prepaid', { amount: sum(r.balance) }) : t('fee_ok')}
                  </div>
                  <div class="hint small">
                    {t('last_payment')}: {r.last_payment ? `${ddmm(r.last_payment)} ${hhmm(r.last_payment)}` : '—'}
                  </div>
                </div>
                {owner && (
                  <div class="stack" style={{ flex: 'none' }}>
                    <Btn
                      kind={debt ? 'ok' : 'card-btn'}
                      small
                      onClick={async () => {
                        const def = String(debt ? Math.min(-r.balance, d.weekly) || d.weekly : d.weekly);
                        const val = window.prompt(`${r.full_name}\n${t('paid_amount')}:`, def);
                        if (!val) return;
                        await api.post(`/admin/fees/${r.id}/pay`, { amount: Number(val.replace(/\D/g, '')) });
                        haptic('success');
                        toast(t('fee_paid_ok'));
                        load();
                      }}
                    >
                      {t('paid_btn')}
                    </Btn>
                    {debt && r.status === 'approved' && (
                      <Btn
                        kind="danger"
                        small
                        onClick={async () => {
                          if (!(await confirmDialog(`${r.full_name}: ${t('block')} (${t('reason_debt')})?`))) return;
                          await api.post(`/admin/drivers/${r.id}/block_debt`);
                          load();
                        }}
                      >
                        🚫
                      </Btn>
                    )}
                  </div>
                )}
              </div>
            );
          })
        ) : (
          <div class="empty">{t('no_data')}</div>
        )}
      </div>
    </Screen>
  );
}

export function AdminUsers() {
  const st = useStore();
  const makeMode = location.hash.includes('make=1');
  const [qText, setQ] = useState('');
  const [rows, setRows] = useState<any[] | null>(null);
  const [making, setMaking] = useState<any>(null);
  const [car, setCar] = useState({ carModel: '', carColor: '', carPlate: '' });
  useEffect(() => {
    const id = setTimeout(() => {
      api
        .get(`/admin/users?q=${encodeURIComponent(qText)}`)
        .then(setRows)
        .catch(showError);
    }, 300);
    return () => clearTimeout(id);
  }, [qText]);

  if (making) {
    return (
      <Screen title={t('make_driver')} sub={making.first_name + ' ' + making.last_name} backTo={false}>
        <Field label={t('car_model')}>
          <Input value={car.carModel} onInput={(v) => setCar({ ...car, carModel: v })} placeholder={t('car_model_ph')} />
        </Field>
        <Field label={t('car_color')}>
          <Input value={car.carColor} onInput={(v) => setCar({ ...car, carColor: v })} placeholder={t('car_color_ph')} />
        </Field>
        <Field label={t('car_plate')}>
          <Input value={car.carPlate} onInput={(v) => setCar({ ...car, carPlate: v.toUpperCase() })} placeholder={t('car_plate_ph')} />
        </Field>
        <div class="btns mt-l">
          <Btn
            kind="primary"
            disabled={!car.carModel || !car.carPlate}
            onClick={async () => {
              await api.post('/admin/make-driver', { userId: making.id, ...car });
              toast(t('saved'));
              go(`/admin/driver/${making.id}`, true);
            }}
          >
            {t('make_driver')}
          </Btn>
          <Btn kind="ghost" onClick={() => setMaking(null)}>
            {t('cancel')}
          </Btn>
        </div>
      </Screen>
    );
  }

  return (
    <Screen title={makeMode ? t('make_driver') : t('menu_passengers')} backTo={makeMode ? '/admin/drivers' : '/admin'}>
      <div class="search">
        <input class="input" value={qText} placeholder={`🔎 ${t('search_users')}`} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
      </div>
      {!rows ? (
        <Skeleton />
      ) : (
        <div class="stack">
          {rows.map((u) => (
            <Card key={u.id} tight>
              <div class="row between">
                <div class="grow">
                  <div style={{ fontWeight: 700 }}>
                    {u.first_name} {u.last_name} {u.is_demo && <Badge>{t('demo_badge')}</Badge>} {u.driver_status === 'approved' && <Badge kind="info">🧑‍✈️</Badge>}
                  </div>
                  <div class="hint small">
                    {prettyPhone(u.phone) || '—'} · {t('rides_count', { n: u.rides })} · {t('noshow_count', { n: u.no_show_count })}
                    {u.late_cancel_count ? ` · ${t('late_cancels', { n: u.late_cancel_count })}` : ''}
                  </div>
                </div>
                {u.blocked && <Badge kind="bad">🚫</Badge>}
              </div>
              <div class="row mt" style={{ gap: '8px' }}>
                {makeMode ? (
                  u.driver_status !== 'approved' && (
                    <Btn kind="primary" small onClick={() => setMaking(u)}>
                      🧑‍✈️ {t('make_driver')}
                    </Btn>
                  )
                ) : (
                  <>
                    {u.phone && <CallBtn phone={u.phone} small label="📞" />}
                    <Btn
                      kind={u.blocked ? 'ok' : 'danger'}
                      small
                      onClick={async () => {
                        if (!(await confirmDialog(t('sure_q')))) return;
                        await api.post(`/admin/users/${u.id}/${u.blocked ? 'unblock' : 'block'}`);
                        setRows(rows.map((x) => (x.id === u.id ? { ...x, blocked: !u.blocked } : x)));
                      }}
                    >
                      {u.blocked ? t('unblock') : t('block')}
                    </Btn>
                    {st.me!.role.owner && u.driver_status !== 'approved' && (
                      <Btn kind="card-btn" small onClick={() => setMaking(u)}>
                        🧑‍✈️
                      </Btn>
                    )}
                  </>
                )}
              </div>
            </Card>
          ))}
          {!rows.length && <div class="empty">{t('no_data')}</div>}
        </div>
      )}
    </Screen>
  );
}

export function AdminComplaints() {
  const [tab, setTab] = useState<'open' | 'resolved'>('open');
  const [rows, setRows] = useState<any[] | null>(null);
  const load = () => api.get(`/admin/complaints?status=${tab}`).then(setRows).catch(showError);
  useEffect(() => {
    setRows(null);
    load();
  }, [tab]);
  return (
    <Screen title={t('menu_complaints')} backTo="/admin">
      <Seg
        value={tab}
        onChange={setTab}
        options={[
          { value: 'open', label: t('tab_open') },
          { value: 'resolved', label: t('tab_resolved') },
        ]}
      />
      <div class="mt">
        {!rows ? (
          <Skeleton />
        ) : rows.length ? (
          rows.map((c) => (
            <Card key={c.id}>
              <div class="row between">
                <Badge kind="bad">{c.kind === 'driver_no_show' ? t('c_driver_no_show') : t('c_passenger_no_show')}</Badge>
                <span class="hint small">
                  {ddmm(c.created_at)} {hhmm(c.created_at)} {c.is_demo ? `· ${t('demo_badge')}` : ''}
                </span>
              </div>
              <div class="mt">
                <div>
                  <span class="hint">{t('c_from')}:</span> <b>{c.from_driver_name || c.from_name}</b> {prettyPhone(c.from_phone)}
                </div>
                <div>
                  <span class="hint">{t('c_against')}:</span> <b>{c.against_driver_name || c.against_name}</b> {prettyPhone(c.against_phone)}
                </div>
                {c.trip_id && <div class="hint small">{t('trip_title', { id: c.trip_id })}</div>}
              </div>
              {c.status === 'open' && (
                <div class="btns two mt">
                  <Btn
                    kind="danger"
                    small
                    onClick={async () => {
                      await api.post(`/admin/complaints/${c.id}/accept`);
                      load();
                    }}
                  >
                    {t('c_accept')}
                  </Btn>
                  <Btn
                    kind="card-btn"
                    small
                    onClick={async () => {
                      await api.post(`/admin/complaints/${c.id}/reject`);
                      load();
                    }}
                  >
                    {t('c_reject')}
                  </Btn>
                </div>
              )}
            </Card>
          ))
        ) : (
          <Empty icon="✅" title={t('no_data')} />
        )}
      </div>
    </Screen>
  );
}
