// Admin: narxlar, yo'nalishlar, mahallalar, e'lon, Excel, telefon buyurtma, safarlar, demo, dispetcherlar
import { useEffect, useState } from 'preact/hooks';
import { t, sum, nm } from '../lib/i18n';
import { go } from '../lib/router';
import { api } from '../lib/api';
import { setCatalog, toast } from '../lib/store';
import { confirmDialog, getLocation, haptic } from '../lib/tg';
import { ddmm, hhmm, parseCoords, prettyPhone } from '../../shared/core';
import { PlacePicker, type PickedPoint } from '../PlacePicker';
import { Badge, BottomBar, Btn, Card, Empty, Field, Input, Item, NumInput, Screen, Seg, Skeleton, Stepper, Switch, showError } from '../ui';
import { TripCard, routeTitle, whenText } from './Intercity';

async function refreshCatalog() {
  setCatalog(await api.get('/catalog'));
}

export function AdminSettings() {
  const [s, setS] = useState<any>(null);
  useEffect(() => {
    api.get('/admin/settings').then(setS).catch(showError);
  }, []);
  if (!s) {
    return (
      <Screen title={t('menu_settings')} backTo="/admin">
        <Skeleton />
      </Screen>
    );
  }
  const L = (k: string, v: number) => setS({ ...s, local: { ...s.local, [k]: v } });
  const V = (k: string, v: any) => setS({ ...s, [k]: v });
  return (
    <Screen title={t('menu_settings')} backTo="/admin">
      <div class="h2">🚕 {t('set_section_local')}</div>
      <Card>
        <Field label={t('set_base', { km: s.local.baseKm })}>
          <NumInput value={s.local.base} onChange={(v) => L('base', v)} suffix={t('currency')} />
        </Field>
        <Field label={t('set_per_km')}>
          <NumInput value={s.local.perKm} onChange={(v) => L('perKm', v)} suffix={t('currency')} />
        </Field>
        <Field label={t('set_base_km')}>
          <NumInput value={s.local.baseKm} onChange={(v) => L('baseKm', v)} suffix={t('km')} />
        </Field>
        <Field label={t('set_wait_per_min')}>
          <NumInput value={s.local.waitPerMin} onChange={(v) => L('waitPerMin', v)} suffix={t('currency')} />
        </Field>
        <Field label={t('set_wait_free')}>
          <NumInput value={s.local.waitFreeMin} onChange={(v) => L('waitFreeMin', v)} suffix={t('min')} />
        </Field>
      </Card>
      <div class="h2">⛽ {t('set_section_local_nogas')}</div>
      <Card>
        <Field label={t('set_base', { km: s.local.baseKm })}>
          <NumInput value={s.local.nogasBase} onChange={(v) => L('nogasBase', v)} suffix={t('currency')} />
        </Field>
        <Field label={t('set_per_km')}>
          <NumInput value={s.local.nogasPerKm} onChange={(v) => L('nogasPerKm', v)} suffix={t('currency')} />
        </Field>
      </Card>
      <div class="h2">🛣️ {t('set_section_ic')}</div>
      <Card>
        <Field label={t('set_day_start')}>
          <NumInput value={s.dayStartHour} onChange={(v) => V('dayStartHour', v)} suffix=":00" />
        </Field>
        <Field label={t('set_night_start')}>
          <NumInput value={s.nightStartHour} onChange={(v) => V('nightStartHour', v)} suffix=":00" />
        </Field>
        <div class="mt">
          <Btn kind="ghost" onClick={() => go('/admin/routes')}>
            {t('set_ic_note')} ›
          </Btn>
        </div>
      </Card>
      <div class="h2">💵 {t('set_section_fees')}</div>
      <Card>
        <Field label={t('set_weekly_fee')}>
          <NumInput value={s.weeklyFee} onChange={(v) => V('weeklyFee', v)} suffix={t('currency')} />
        </Field>
      </Card>
      <div class="h2">📏 {t('set_section_rules')}</div>
      <Card>
        <Field label={t('set_noshow_limit')}>
          <NumInput value={s.noShowLimit} onChange={(v) => V('noShowLimit', v)} />
        </Field>
        <Field label={t('set_noshow_wait')}>
          <NumInput value={s.noShowWaitMin} onChange={(v) => V('noShowWaitMin', v)} suffix={t('min')} />
        </Field>
        <Field label={t('set_order_timeout')}>
          <NumInput value={s.orderTimeoutMin} onChange={(v) => V('orderTimeoutMin', v)} suffix={t('min')} />
        </Field>
        <Field label={t('set_round')}>
          <NumInput value={s.roundTo} onChange={(v) => V('roundTo', v)} suffix={t('currency')} />
        </Field>
      </Card>
      <div class="h2">🏢 {t('set_section_park')}</div>
      <Card>
        <Field label={t('set_park_name')}>
          <Input value={s.parkName} onInput={(v) => V('parkName', v)} maxLength={60} />
        </Field>
        <Field label={t('set_dispatcher_phone')}>
          <Input value={s.dispatcherPhone} onInput={(v) => V('dispatcherPhone', v)} inputMode="tel" placeholder="+998 90 123 45 67" />
        </Field>
      </Card>
      <BottomBar>
        <Btn
          kind="primary"
          xl
          onClick={async () => {
            const r = await api.post('/admin/settings', s);
            setS(r);
            haptic('success');
            toast(t('saved'));
          }}
        >
          {t('save')}
        </Btn>
      </BottomBar>
    </Screen>
  );
}

export function AdminRoutes() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [edit, setEdit] = useState<any>(null);
  const load = () => api.get('/admin/routes').then(setRows).catch(showError);
  useEffect(() => {
    load();
  }, []);
  if (edit) {
    const C = (k: string, v: string) => setEdit({ ...edit, city: { ...edit.city, [k]: v } });
    const P = (k: string, v: number) => setEdit({ ...edit, [k]: v });
    return (
      <Screen title={edit.id ? nm(edit.city) : t('rt_new')} backTo={false}>
        <Card>
          {(['kaa', 'uz', 'ru', 'en'] as const).map((l) => (
            <Field key={l} label={`${t('rt_city')} (${l})`}>
              <Input value={edit.city[l] || ''} onInput={(v) => C(l, v)} />
            </Field>
          ))}
          <Field label={t('rt_km')}>
            <NumInput value={edit.km} onChange={(v) => P('km', v)} suffix={t('km')} />
          </Field>
        </Card>
        <Card>
          <Field label={`☀️ ${t('rt_day')}`}>
            <NumInput value={edit.price_day} onChange={(v) => P('price_day', v)} suffix={t('currency')} />
          </Field>
          <Field label={`🌙 ${t('rt_night')}`}>
            <NumInput value={edit.price_night} onChange={(v) => P('price_night', v)} suffix={t('currency')} />
          </Field>
          <Field label={`⛽ ${t('rt_day_nogas')}`}>
            <NumInput value={edit.price_day_nogas} onChange={(v) => P('price_day_nogas', v)} suffix={t('currency')} />
          </Field>
          <Field label={`⛽ ${t('rt_night_nogas')}`}>
            <NumInput value={edit.price_night_nogas} onChange={(v) => P('price_night_nogas', v)} suffix={t('currency')} />
          </Field>
          <Field label={`📦 ${t('rt_parcel')}`}>
            <NumInput value={edit.parcel_price} onChange={(v) => P('parcel_price', v)} suffix={t('currency')} />
          </Field>
          <div class="row between mt">
            <b>{t('active')}</b>
            <Switch on={edit.active !== false} onChange={(v) => setEdit({ ...edit, active: v })} />
          </div>
        </Card>
        <BottomBar>
          <Btn
            kind="primary"
            xl
            onClick={async () => {
              await api.post('/admin/routes', edit);
              toast(t('saved'));
              setEdit(null);
              load();
              refreshCatalog();
            }}
          >
            {t('save')}
          </Btn>
          <Btn kind="ghost" onClick={() => setEdit(null)}>
            {t('cancel')}
          </Btn>
        </BottomBar>
      </Screen>
    );
  }
  return (
    <Screen title={t('menu_routes')} backTo="/admin">
      {!rows ? (
        <Skeleton />
      ) : (
        <div class="stack">
          {rows.map((r) => (
            <Card key={r.id} onClick={() => setEdit(r)}>
              <div class="row between">
                <div class="card-title">
                  {nm(r.city)} {!r.active && <Badge kind="bad">{t('inactive')}</Badge>}
                </div>
                <span class="hint">{r.km} km ›</span>
              </div>
              <div class="row wrap mt" style={{ gap: '6px' }}>
                <Badge>☀️ {sum(r.price_day)}</Badge>
                <Badge kind="info">🌙 {sum(r.price_night)}</Badge>
                <Badge kind="warn">⛽☀️ {sum(r.price_day_nogas)}</Badge>
                <Badge kind="warn">⛽🌙 {sum(r.price_night_nogas)}</Badge>
                <Badge>📦 {sum(r.parcel_price)}</Badge>
              </div>
            </Card>
          ))}
        </div>
      )}
      <BottomBar>
        <Btn
          kind="primary"
          onClick={() => setEdit({ city: {}, km: 0, price_day: 15000, price_night: 25000, price_day_nogas: 20000, price_night_nogas: 30000, parcel_price: 10000, active: true })}
        >
          ➕ {t('rt_new')}
        </Btn>
      </BottomBar>
    </Screen>
  );
}

export function AdminPlaces() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [edit, setEdit] = useState<any>(null);
  const [coords, setCoords] = useState('');
  const [qText, setQ] = useState('');
  const load = () => api.get('/admin/places').then(setRows).catch(showError);
  useEffect(() => {
    load();
  }, []);
  if (edit) {
    return (
      <Screen title={edit.id ? edit.name : t('pl_new')} backTo={false}>
        <Card>
          <Field label={t('pl_name')}>
            <Input value={edit.name} onInput={(v) => setEdit({ ...edit, name: v })} maxLength={80} />
          </Field>
          <Field label={t('pl_landmark')}>
            <Input value={edit.landmark} onInput={(v) => setEdit({ ...edit, landmark: v })} placeholder={t('landmark_ph')} maxLength={120} />
          </Field>
          <Field label={t('pl_coords')}>
            <Input
              value={coords}
              onInput={(v) => {
                setCoords(v);
                const c = parseCoords(v);
                if (c) setEdit({ ...edit, lat: c.lat, lng: c.lng });
              }}
              placeholder="42.7746, 59.6115"
            />
          </Field>
          <div class="hint small mt">{t('pl_maps_hint')}</div>
          <div class="mt">
            <Btn
              kind="card-btn"
              onClick={async () => {
                const loc = await getLocation();
                if (!loc) return toast(t('location_fail'));
                setEdit({ ...edit, lat: loc.lat, lng: loc.lng });
                setCoords(`${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}`);
                haptic('success');
              }}
            >
              {t('pl_here')}
            </Btn>
          </div>
          {edit.lat == null && <div class="banner warn mt">⚠️ {t('pl_no_coords')}</div>}
          <div class="row between mt">
            <b>{t('active')}</b>
            <Switch on={edit.active !== false} onChange={(v) => setEdit({ ...edit, active: v })} />
          </div>
        </Card>
        <BottomBar>
          <Btn
            kind="primary"
            xl
            disabled={!edit.name}
            onClick={async () => {
              await api.post('/admin/places', edit);
              toast(t('saved'));
              setEdit(null);
              load();
              refreshCatalog();
            }}
          >
            {t('save')}
          </Btn>
          <Btn kind="ghost" onClick={() => setEdit(null)}>
            {t('cancel')}
          </Btn>
        </BottomBar>
      </Screen>
    );
  }
  const list = (rows || []).filter((p) => !qText || `${p.name} ${p.landmark}`.toLowerCase().includes(qText.toLowerCase()));
  return (
    <Screen title={t('menu_places')} backTo="/admin">
      <div class="search">
        <input class="input" value={qText} placeholder={`🔎 ${t('search_place')}`} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
      </div>
      {!rows ? (
        <Skeleton />
      ) : (
        <div class="list">
          {list.map((p) => (
            <Item
              key={p.id}
              icon={p.lat != null ? '🏘️' : '⚠️'}
              title={p.name}
              sub={[p.landmark, p.lat != null ? `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}` : t('pl_no_coords')].filter(Boolean).join(' · ')}
              end={p.active ? '›' : <Badge kind="bad">{t('inactive')}</Badge>}
              onClick={() => {
                setEdit(p);
                setCoords(p.lat != null ? `${p.lat}, ${p.lng}` : '');
              }}
            />
          ))}
        </div>
      )}
      <BottomBar>
        <Btn
          kind="primary"
          onClick={() => {
            setEdit({ name: '', landmark: '', lat: null, lng: null, active: true });
            setCoords('');
          }}
        >
          ➕ {t('pl_new')}
        </Btn>
      </BottomBar>
    </Screen>
  );
}

export function AdminBroadcast() {
  const [aud, setAud] = useState<'all' | 'drivers' | 'passengers'>('all');
  const [text, setText] = useState('');
  return (
    <Screen title={t('menu_broadcast')} backTo="/admin">
      <Field label={t('bc_audience')}>
        <Seg
          value={aud}
          onChange={setAud}
          options={[
            { value: 'all', label: t('bc_all') },
            { value: 'drivers', label: t('bc_drivers') },
            { value: 'passengers', label: t('bc_passengers') },
          ]}
        />
      </Field>
      <Field label={t('bc_text')}>
        <Input multiline value={text} onInput={setText} maxLength={3500} />
      </Field>
      <BottomBar>
        <Btn
          kind="primary"
          xl
          disabled={!text.trim()}
          onClick={async () => {
            const { n } = await api.post('/admin/broadcast/count', { audience: aud });
            if (!(await confirmDialog(t('bc_confirm', { n })))) return;
            const r = await api.post('/admin/broadcast', { audience: aud, text });
            haptic('success');
            toast(t('bc_sent', { n: r.sent }));
            setText('');
          }}
        >
          {t('bc_send')}
        </Btn>
      </BottomBar>
    </Screen>
  );
}

export function AdminExport() {
  const [days, setDays] = useState<'7' | '30' | 'all'>('30');
  return (
    <Screen title={t('menu_export')} backTo="/admin">
      <Field label={t('export_period')}>
        <Seg
          value={days}
          onChange={setDays}
          options={[
            { value: '7', label: t('period_7') },
            { value: '30', label: t('period_30') },
            { value: 'all', label: t('period_all') },
          ]}
        />
      </Field>
      <div class="btns mt-l">
        <Btn
          kind="primary"
          xl
          onClick={async () => {
            await api.post('/admin/export', { type: 'trips', days: days === 'all' ? null : Number(days) });
            haptic('success');
            toast(t('export_sent'));
          }}
        >
          {t('export_trips')}
        </Btn>
        <Btn
          kind="card-btn"
          xl
          onClick={async () => {
            await api.post('/admin/export', { type: 'fees' });
            haptic('success');
            toast(t('export_sent'));
          }}
        >
          {t('export_fees')}
        </Btn>
      </div>
      <div class="hint center mt">{t('export_sent')}</div>
    </Screen>
  );
}

export function AdminPhoneOrder() {
  const [mode, setMode] = useState<'local' | 'ic'>('local');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+998 ');
  const [from, setFrom] = useState<PickedPoint | null>(null);
  const [to, setTo] = useState<PickedPoint | null>(null);
  const [picking, setPicking] = useState<'from' | 'to' | 'pickup' | null>(null);
  const [note, setNote] = useState('');
  const [trips, setTrips] = useState<any[] | null>(null);
  const [trip, setTrip] = useState<any>(null);
  const [seats, setSeats] = useState(1);
  const [pickup, setPickup] = useState<PickedPoint | null>(null);
  const [pickText, setPickText] = useState('');

  useEffect(() => {
    if (mode === 'ic') api.get('/ic/trips').then(setTrips).catch(showError);
  }, [mode]);

  if (picking) {
    return (
      <Screen title={picking === 'from' ? t('from_title') : picking === 'to' ? t('to_title') : t('pickup')} backTo={false}>
        <Btn kind="ghost" onClick={() => setPicking(null)}>
          ← {t('back')}
        </Btn>
        <PlacePicker
          allowLocation={false}
          onPick={(p) => {
            if (picking === 'from') setFrom(p);
            else if (picking === 'to') setTo(p);
            else setPickup(p);
            setPicking(null);
          }}
        />
      </Screen>
    );
  }
  const phoneOk = phone.replace(/\D/g, '').length >= 9;
  return (
    <Screen title={t('po_title')} sub={t('po_text')} backTo="/admin">
      <Seg
        value={mode}
        onChange={setMode}
        options={[
          { value: 'local', label: t('po_local') },
          { value: 'ic', label: t('po_intercity') },
        ]}
      />
      <Field label={t('name')}>
        <Input value={name} onInput={setName} maxLength={60} />
      </Field>
      <Field label={t('phone')}>
        <Input value={phone} onInput={setPhone} inputMode="tel" />
      </Field>
      {mode === 'local' ? (
        <>
          <div class="list mt">
            <Item icon="🟢" title={from?.text || t('from_title')} end="›" onClick={() => setPicking('from')} />
            <Item icon="🏁" title={to?.text || t('to_title')} end="›" onClick={() => setPicking('to')} />
          </div>
          <Field label={t('landmark')}>
            <Input value={note} onInput={setNote} placeholder={t('landmark_ph')} />
          </Field>
          <BottomBar>
            <Btn
              kind="primary"
              xl
              disabled={!from || !to || !phoneOk}
              onClick={async () => {
                const o = await api.post('/admin/phone-order', { name, phone, from, to, note });
                haptic('success');
                toast(t('po_created'));
                go(`/order/${o.id}`);
              }}
            >
              {t('order_btn')}
            </Btn>
          </BottomBar>
        </>
      ) : (
        <>
          <div class="h2">{t('po_choose_trip')}</div>
          {!trips ? (
            <Skeleton />
          ) : trips.length ? (
            trips.map((tr) => (
              <div key={tr.id} style={{ outline: trip?.id === tr.id ? '3px solid var(--brand-strong)' : 'none', borderRadius: 'var(--radius)', marginBottom: '10px' }}>
                <TripCard tr={tr} onClick={() => (setTrip(tr), setSeats(1))} />
              </div>
            ))
          ) : (
            <Empty icon="🛣️" title={t('ic_empty')} />
          )}
          {trip && (
            <Card>
              <div class="row between">
                <b>{t('seats_count')}</b>
                <Stepper value={seats} min={1} max={Math.max(1, trip.free)} onChange={setSeats} />
              </div>
              <div class="list mt">
                <Item icon="📍" title={pickup?.text || t('pickup')} end="›" onClick={() => setPicking('pickup')} />
              </div>
              <Field label={t('landmark')}>
                <Input value={pickText} onInput={setPickText} placeholder={t('landmark_ph')} />
              </Field>
            </Card>
          )}
          <BottomBar>
            <Btn
              kind="primary"
              xl
              disabled={!trip || !phoneOk || !(pickup || pickText)}
              onClick={async () => {
                const b = await api.post('/admin/phone-booking', { tripId: trip.id, name, phone, seats, pickupPlaceId: pickup?.placeId || null, pickupText: pickText });
                haptic('success');
                window.alert(t('po_booked', { code: b.code }));
                go('/admin', true);
              }}
            >
              {trip ? t('book_btn', { total: sum(trip.price * seats) }) : t('book_title')}
            </Btn>
          </BottomBar>
        </>
      )}
    </Screen>
  );
}

export function AdminTrips() {
  const [kind, setKind] = useState<'local' | 'ic'>('local');
  const [rows, setRows] = useState<any[] | null>(null);
  const load = () => api.get(`/admin/trips?kind=${kind}`).then(setRows).catch(showError);
  useEffect(() => {
    setRows(null);
    load();
  }, [kind]);
  const stKind = (s: string) => (['completed'].includes(s) ? 'ok' : ['cancelled', 'expired'].includes(s) ? 'bad' : 'warn');
  return (
    <Screen title={t('menu_trips')} backTo="/admin">
      <Seg
        value={kind}
        onChange={setKind}
        options={[
          { value: 'local', label: t('trips_local') },
          { value: 'ic', label: t('trips_ic') },
        ]}
      />
      <div class="mt">
        {!rows ? (
          <Skeleton />
        ) : !rows.length ? (
          <Empty icon="🧾" title={t('no_data')} />
        ) : kind === 'local' ? (
          <div class="list">
            {rows.map((o) => (
              <Item
                key={o.id}
                icon={o.source === 'phone' ? '📞' : '🚕'}
                title={`${o.from_text} → ${o.to_text}`}
                sub={
                  <>
                    #{o.id} · {ddmm(o.created_at)} {hhmm(o.created_at)} · {o.driver_name || '—'} · <Badge kind={stKind(o.status)}>{t(`st_${o.status}` as any)}</Badge>{' '}
                    {o.is_demo && <Badge>{t('demo_badge')}</Badge>}
                  </>
                }
                end={sum(o.final_price ?? o.price)}
                onClick={() => go(`/order/${o.id}`)}
              />
            ))}
          </div>
        ) : (
          <div class="list">
            {rows.map((r) => (
              <Item
                key={r.id}
                icon="🛣️"
                title={routeTitle(r)}
                sub={
                  <>
                    #{r.id} · {whenText(r.depart_at)} · {r.driver_name} · {r.booked}/{r.seats_total} ·{' '}
                    <Badge kind={stKind(r.status)}>{t(`t_${r.status}` as any)}</Badge> {r.is_demo && <Badge>{t('demo_badge')}</Badge>}
                  </>
                }
              />
            ))}
          </div>
        )}
      </div>
    </Screen>
  );
}

export function AdminDemo() {
  const [c, setC] = useState<any>(null);
  const load = () => api.get('/admin/dashboard').then((d) => setC(d.demo));
  useEffect(() => {
    load();
  }, []);
  return (
    <Screen title={t('menu_demo')} backTo="/admin">
      <Card kind="info">
        <div>{t('demo_text')}</div>
        {c && <div class="mt" style={{ fontWeight: 700 }}>{t('demo_count', { drivers: c.drivers, trips: c.trips })}</div>}
      </Card>
      <div class="btns mt-l">
        {c && c.drivers > 0 ? (
          <Btn
            kind="danger"
            xl
            onClick={async () => {
              if (!(await confirmDialog(t('sure_q')))) return;
              const r = await api.post('/admin/demo', { action: 'remove' });
              setC(r);
              haptic('success');
              toast(t('demo_removed'));
            }}
          >
            {t('demo_remove')}
          </Btn>
        ) : (
          <Btn
            kind="card-btn"
            onClick={async () => {
              const r = await api.post('/admin/demo', { action: 'add' });
              setC(r);
              toast(t('demo_added'));
            }}
          >
            {t('demo_add')}
          </Btn>
        )}
      </div>
    </Screen>
  );
}

export function AdminDispatchers() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [qText, setQ] = useState('');
  const [found, setFound] = useState<any[]>([]);
  const load = () => api.get('/admin/dispatchers').then(setRows).catch(showError);
  useEffect(() => {
    load();
  }, []);
  useEffect(() => {
    if (qText.trim().length < 2) return setFound([]);
    const id = setTimeout(() => api.get(`/admin/users?q=${encodeURIComponent(qText)}`).then(setFound), 300);
    return () => clearTimeout(id);
  }, [qText]);
  return (
    <Screen title={t('menu_dispatchers')} sub={t('dp_text')} backTo="/admin">
      {!rows ? (
        <Skeleton />
      ) : rows.length ? (
        <div class="list">
          {rows.map((d) => (
            <Item
              key={d.id}
              icon="🧑‍💼"
              title={`${d.first_name} ${d.last_name}`}
              sub={prettyPhone(d.phone)}
              end={
                <button
                  class="link-btn"
                  style={{ color: 'var(--bad)' }}
                  onClick={async (e) => {
                    e.stopPropagation();
                    await api.post('/admin/dispatchers', { userId: d.id, remove: true });
                    load();
                  }}
                >
                  {t('dp_remove')}
                </button>
              }
            />
          ))}
        </div>
      ) : (
        <Card>
          <div class="hint center">{t('no_data')}</div>
        </Card>
      )}
      <div class="h2">{t('dp_add')}</div>
      <input class="input" value={qText} placeholder={`🔎 ${t('search_users')}`} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
      {found.length > 0 && (
        <div class="list mt">
          {found.map((u) => (
            <Item
              key={u.id}
              icon="👤"
              title={`${u.first_name} ${u.last_name}`}
              sub={prettyPhone(u.phone)}
              end="➕"
              onClick={async () => {
                await api.post('/admin/dispatchers', { userId: u.id });
                toast(t('saved'));
                setQ('');
                load();
              }}
            />
          ))}
        </div>
      )}
    </Screen>
  );
}
