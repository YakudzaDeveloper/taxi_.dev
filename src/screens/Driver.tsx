// Haydovchi bo'limi: ro'yxatdan o'tish, «Ishdaman», buyurtmalar, daromad, vznos, reyslar
import { useEffect, useState } from 'preact/hooks';
import { t, sum, nm } from '../lib/i18n';
import { go } from '../lib/router';
import { api } from '../lib/api';
import { useStore, toast } from '../lib/store';
import { confirmDialog, haptic, mapLink, openLink } from '../lib/tg';
import { ddmm, fromTz, hhmm, pad2, tzParts, tripSeatPrice } from '../../shared/core';
import {
  Badge,
  BottomBar,
  Btn,
  CallBtn,
  Card,
  Empty,
  Field,
  Input,
  Item,
  RatingText,
  Screen,
  Seats,
  Seg,
  Skeleton,
  Stars,
  Stepper,
  Switch,
  mmss,
  showError,
  useNow,
  usePoll,
} from '../ui';
import { StatusSteps } from './Local';
import { TripCard, routeTitle, whenText } from './Intercity';

// ——— Rasmni kichraytirish (sekin internet uchun) ———
function compress(file: File, max = 1100, quality = 0.72): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = reject;
    img.src = url;
  });
}

const DOCS = [
  { key: 'license', label: 'doc_license', icon: '🪪' },
  { key: 'techpass', label: 'doc_techpass', icon: '📄' },
  { key: 'car', label: 'doc_car', icon: '🚗' },
  { key: 'selfie', label: 'doc_selfie', icon: '🤳' },
] as const;

function Register(props: { reload: () => Promise<unknown> }) {
  const st = useStore();
  const [f, setF] = useState({ fullName: st.me?.user.name || '', carModel: '', carColor: '', carPlate: '' });
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  const ready = f.fullName && f.carModel && f.carColor && f.carPlate && DOCS.every((d) => photos[d.key]);
  return (
    <Screen title={t('drv_reg_title')} sub={t('drv_reg_text')} backTo="/">
      <Field label={t('full_name')}>
        <Input value={f.fullName} onInput={set('fullName')} maxLength={80} />
      </Field>
      <Field label={t('car_model')}>
        <Input value={f.carModel} onInput={set('carModel')} placeholder={t('car_model_ph')} maxLength={60} />
      </Field>
      <Field label={t('car_color')}>
        <Input value={f.carColor} onInput={set('carColor')} placeholder={t('car_color_ph')} maxLength={40} />
      </Field>
      <Field label={t('car_plate')}>
        <Input value={f.carPlate} onInput={(v) => set('carPlate')(v.toUpperCase())} placeholder={t('car_plate_ph')} maxLength={20} />
      </Field>
      <div class="h2">📷</div>
      <div class="photo-grid">
        {DOCS.map((d) => (
          <label key={d.key} class={`photo ${photos[d.key] ? 'has' : ''}`}>
            {photos[d.key] && <img src={photos[d.key]} alt="" />}
            <div class="lbl">
              {!photos[d.key] && <div style={{ fontSize: '30px' }}>{d.icon}</div>}
              {t(d.label)}
              {!photos[d.key] && <div class="hint small">{t('photo_take')}</div>}
            </div>
            <input
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const file = (e.target as HTMLInputElement).files?.[0];
                if (!file) return;
                try {
                  const data = await compress(file);
                  setPhotos((p) => ({ ...p, [d.key]: data }));
                  haptic('success');
                } catch (err) {
                  showError(err);
                }
              }}
            />
          </label>
        ))}
      </div>
      <BottomBar>
        <Btn
          kind="primary"
          xl
          disabled={!ready}
          onClick={async () => {
            await api.post('/driver/register', { ...f, photos });
            haptic('success');
            await props.reload();
          }}
        >
          {t('drv_submit')}
        </Btn>
      </BottomBar>
    </Screen>
  );
}

export function DriverRoot(props: { reload: () => Promise<unknown> }) {
  const st = useStore();
  const d = st.me?.driver;
  if (!d || d.status === 'rejected') {
    if (d?.status === 'rejected') {
      return (
        <Screen backTo="/">
          <Empty icon="😔" title={t('drv_rejected')}>
            <CallBtn phone={st.me?.settings.dispatcherPhone} label={t('contact_admin')} />
          </Empty>
          <Register reload={props.reload} />
        </Screen>
      );
    }
    return <Register reload={props.reload} />;
  }
  if (d.status === 'pending') {
    return (
      <Screen backTo="/">
        <Empty icon="⏳" title={t('drv_pending_title')} sub={t('drv_pending_text')} />
      </Screen>
    );
  }
  return <DriverHome reload={props.reload} />;
}

function DriverHome(props: { reload: () => Promise<unknown> }) {
  const st = useStore();
  const [h, setH] = useState<any>(null);
  const load = () =>
    api
      .get('/driver/home')
      .then(setH)
      .catch(() => null);
  usePoll(load, 5000, []);

  if (!h) {
    return (
      <Screen title={t('home_driver')} backTo="/">
        <Skeleton n={4} />
      </Screen>
    );
  }
  const d = h.driver;
  const blocked = d.status === 'blocked';
  const reason = d.block_reason === 'debt' ? t('reason_debt') : d.block_reason === 'no_show' ? t('reason_no_show') : t('reason_admin');

  return (
    <Screen title={t('home_driver')} backTo="/">
      {blocked ? (
        <Card kind="bad">
          <div class="card-title">🚫 {t('drv_blocked_title')}</div>
          <div class="mt">{t('drv_blocked_text', { reason })}</div>
          {st.me?.settings.dispatcherPhone && (
            <div class="mt">
              <CallBtn phone={st.me.settings.dispatcherPhone} label={t('contact_admin')} />
            </div>
          )}
        </Card>
      ) : (
        <Card kind={d.is_online ? 'ok' : ''}>
          <div class="row between">
            <div>
              <div style={{ fontSize: '24px', fontWeight: 800 }}>{d.is_online ? `🟢 ${t('on_duty')}` : `⚪ ${t('off_duty')}`}</div>
              <div class="hint">{d.is_online ? t('online_hint_on') : t('online_hint_off')}</div>
            </div>
            <Switch
              on={d.is_online}
              onChange={async (v) => {
                setH({ ...h, driver: { ...d, is_online: v } });
                try {
                  await api.post('/driver/online', { online: v });
                  haptic('success');
                  load();
                  props.reload();
                } catch (e) {
                  showError(e);
                  load();
                }
              }}
            />
          </div>
        </Card>
      )}

      {h.activeOrder && (
        <Card kind="brand" onClick={() => go(`/driver/order/${h.activeOrder.id}`)}>
          <div class="row">
            <div style={{ fontSize: '36px' }}>🚕</div>
            <div class="grow">
              <div class="card-title">{t(`st_${h.activeOrder.status}` as any)}</div>
              <div class="ellipsis">
                {h.activeOrder.from_text} → {h.activeOrder.to_text}
              </div>
            </div>
            <div style={{ fontSize: '26px' }}>›</div>
          </div>
        </Card>
      )}

      {!blocked && d.is_online && !h.activeOrder && (
        <>
          <div class="h2">{t('available_orders')}</div>
          {h.available.length ? (
            h.available.map((o: any) => (
              <Card key={o.id}>
                <div class="row between" style={{ alignItems: 'flex-start' }}>
                  <div class="grow">
                    <div class="card-title">
                      {o.from_text} → {o.to_text}
                    </div>
                    {o.note && <div class="hint">📝 {o.note}</div>}
                    <div class="hint small">
                      {hhmm(o.created_at)} · ~{o.distance_km} {t('km')}
                    </div>
                  </div>
                  <div class="price-big" style={{ fontSize: '24px' }}>
                    {sum(o.price)}
                  </div>
                </div>
                <div class="mt">
                  <Btn
                    kind="primary"
                    onClick={async () => {
                      await api.post(`/driver/orders/${o.id}/accept`);
                      haptic('success');
                      go(`/driver/order/${o.id}`);
                    }}
                  >
                    {t('accept')}
                  </Btn>
                </div>
              </Card>
            ))
          ) : (
            <Card>
              <div class="hint center">{t('no_orders')}</div>
            </Card>
          )}
        </>
      )}

      <div class="h2">{t('earnings')}</div>
      <div class="kpis">
        <div class="kpi hero">
          <div class="l">{t('today')}</div>
          <div class="v num">{sum(h.earnings?.today)}</div>
          <div class="l">{t('trips_n', { n: h.earnings?.today_n || 0 })}</div>
        </div>
        <div class="kpi">
          <div class="l">{t('week')}</div>
          <div class="v num" style={{ fontSize: '22px' }}>
            {sum(h.earnings?.week)}
          </div>
          <div class="l">{t('trips_n', { n: h.earnings?.week_n || 0 })}</div>
        </div>
        <div class="kpi">
          <div class="l">{t('month')}</div>
          <div class="v num" style={{ fontSize: '22px' }}>
            {sum(h.earnings?.month)}
          </div>
          <div class="l">{t('trips_n', { n: h.earnings?.month_n || 0 })}</div>
        </div>
      </div>
      {h.rating && (
        <div class="hint center mt">
          {t('stars_label')}: <RatingText value={h.rating} />
        </div>
      )}

      {h.fee && (
        <>
          <div class="h2">{t('fee_title')}</div>
          <Card kind={h.fee.debt > 0 ? 'bad' : 'ok'}>
            <div style={{ fontSize: '24px', fontWeight: 800, color: h.fee.debt > 0 ? 'var(--bad)' : 'var(--ok)' }}>
              {h.fee.debt > 0 ? t('fee_debt', { amount: sum(h.fee.debt) }) : h.fee.balance > 0 ? t('fee_prepaid', { amount: sum(h.fee.balance) }) : `✅ ${t('fee_ok')}`}
            </div>
            <div class="row between mt">
              <span>{t('fee_paid_total')}</span>
              <b class="num">{sum(h.fee.paid)}</b>
            </div>
            <div class="row between mt">
              <span>{t('fee_next', { date: ddmm(h.fee.next) })}</span>
              <b class="num">{t('fee_weekly', { amount: sum(h.fee.weekly) })}</b>
            </div>
          </Card>
        </>
      )}

      {!blocked && (
        <div class="mt-l">
          <Btn kind="primary" xl onClick={() => go('/driver/trip/new')}>
            {t('open_trip')}
          </Btn>
        </div>
      )}
      {h.trips.length > 0 && (
        <>
          <div class="h2">{t('my_trips')}</div>
          {h.trips.map((tr: any) => (
            <TripCard key={tr.id} tr={tr} showStatus own onClick={() => go(`/driver/trip/${tr.id}`)} />
          ))}
        </>
      )}
    </Screen>
  );
}

export function DriverOrder(props: { id: string }) {
  const [o, setO] = useState<any>(null);
  const [stars, setStars] = useState(0);
  useNow(1000);
  const load = () =>
    api
      .get(`/local/orders/${props.id}`)
      .then(setO)
      .catch(() => null);
  usePoll(load, 5000, [props.id]);
  if (!o) {
    return (
      <Screen backTo="/driver">
        <Skeleton />
      </Screen>
    );
  }
  const act = async (a: string) => {
    await api.post(`/driver/orders/${o.id}/${a}`);
    haptic('success');
    await load();
  };
  const waitStart = o.wait_started_at ? new Date(o.wait_started_at).getTime() : 0;
  const waitSec = (o.wait_seconds || 0) + (waitStart ? (Date.now() - waitStart) / 1000 : 0);
  const paidMin = Math.max(0, Math.ceil(waitSec / 60) - o.waitFreeMin);
  const waitCost = o.status === 'completed' ? o.wait_price : paidMin * o.waitPerMin;
  const active = ['accepted', 'arrived', 'in_progress'].includes(o.status);

  return (
    <Screen title={t('order_title', { id: o.id })} backTo="/driver">
      <Card>
        <div class="center card-title" style={{ fontSize: '22px' }}>
          {t(`st_${o.status}` as any)}
        </div>
        <StatusSteps status={o.status} />
      </Card>
      <Card>
        <div class="hint small">{t('passenger')}</div>
        <div class="card-title">{o.passenger_name || '—'}</div>
        {active && (
          <div class="mt">
            <CallBtn phone={o.passenger_phone} />
          </div>
        )}
      </Card>
      <Card>
        <div class="row" style={{ alignItems: 'flex-start' }}>
          <span style={{ fontSize: '20px' }}>🟢</span>
          <div class="grow">
            <b>{o.from_text}</b>
            {o.note && <div class="hint">📝 {o.note}</div>}
          </div>
          {o.from_lat && (
            <button class="link-btn" onClick={() => openLink(mapLink(o.from_lat, o.from_lng))}>
              🗺️
            </button>
          )}
        </div>
        <div class="row mt" style={{ alignItems: 'flex-start' }}>
          <span style={{ fontSize: '20px' }}>🏁</span>
          <div class="grow">
            <b>{o.to_text}</b>
          </div>
          {o.to_lat && (
            <button class="link-btn" onClick={() => openLink(mapLink(o.to_lat, o.to_lng))}>
              🗺️
            </button>
          )}
        </div>
      </Card>
      <Card kind={o.wait_started_at ? 'warn' : ''}>
        <div class="row between">
          <span>{t('ride_price')}</span>
          <b class="num">{sum(o.price)}</b>
        </div>
        {waitSec > 0 && (
          <div class="row between mt">
            <span>
              ⏱ {t('waiting_now')} <b class="num">{mmss(waitSec)}</b>
            </span>
            <b class="num">{sum(waitCost)}</b>
          </div>
        )}
        <div class="row between mt">
          <b>{t('total')}</b>
          <span class="price-big num" style={{ fontSize: '30px' }}>
            {sum(o.final_price ?? o.price + waitCost)}
          </span>
        </div>
      </Card>

      {o.status === 'completed' && o.passenger_id && !o.rated && (
        <Card>
          <div class="card-title center">{t('rate_passenger')}</div>
          <div class="mt">
            <Stars
              value={stars}
              onChange={async (n) => {
                setStars(n);
                try {
                  await api.post('/rate', { kind: 'op', id: o.id, stars: n });
                  toast(t('rate_thanks'));
                  load();
                } catch (e) {
                  showError(e);
                }
              }}
            />
          </div>
        </Card>
      )}

      {active && (
        <div class="btns mt">
          {['arrived', 'in_progress'].includes(o.status) && (
            <Btn kind="card-btn" onClick={() => act(o.wait_started_at ? 'wait_stop' : 'wait_start')}>
              {o.wait_started_at ? t('act_wait_stop') : t('act_wait_start')}
            </Btn>
          )}
          {o.status === 'accepted' && (
            <Btn kind="danger" onClick={async () => (await confirmDialog(t('sure_q'))) && act('cancel').then(() => go('/driver', true))}>
              {t('act_cancel_driver')}
            </Btn>
          )}
        </div>
      )}
      {active && (
        <BottomBar>
          {o.status === 'accepted' && (
            <Btn kind="primary" xl onClick={() => act('arrived')}>
              {t('act_arrived')}
            </Btn>
          )}
          {o.status === 'arrived' && (
            <Btn kind="primary" xl onClick={() => act('start')}>
              {t('act_start')}
            </Btn>
          )}
          {o.status === 'in_progress' && (
            <Btn kind="ok" xl onClick={() => act('complete')}>
              {t('act_complete')}
            </Btn>
          )}
        </BottomBar>
      )}
      {!active && (
        <div class="mt-l">
          <Btn kind="primary" onClick={() => go('/driver', true)}>
            {t('home_driver')}
          </Btn>
        </div>
      )}
    </Screen>
  );
}

export function TripNew() {
  const st = useStore();
  const s = st.me!.settings;
  const routes = st.catalog?.routes || [];
  const now = tzParts(Date.now());
  const [dir, setDir] = useState<'out' | 'in'>('out');
  const [routeId, setRouteId] = useState<number | null>(routes[0]?.id ?? null);
  const [day, setDay] = useState(0);
  const nextHalf = new Date(Math.ceil((Date.now() + 20 * 60000) / (30 * 60000)) * 30 * 60000);
  const [time, setTime] = useState(`${pad2(tzParts(nextHalf).h)}:${pad2(tzParts(nextHalf).min)}`);
  const [seats, setSeats] = useState<number>(s.defaultSeats || 4);
  const [note, setNote] = useState('');
  const home = nm(s.homeName);
  const route = routes.find((r: any) => r.id === routeId);

  const departAt = (() => {
    const [hh, mm] = time.split(':').map(Number);
    const base = fromTz(now.y, now.m, now.d, hh || 0, mm || 0);
    return new Date(base.getTime() + day * 86400000);
  })();
  const price = route ? tripSeatPrice(route, departAt, s) : 0;

  return (
    <Screen title={t('trip_new_title')} backTo="/driver">
      <Field label={t('direction')}>
        <Seg
          value={dir}
          onChange={setDir}
          options={[
            { value: 'out', label: `${home} →` },
            { value: 'in', label: `→ ${home}` },
          ]}
        />
      </Field>
      <Field label={t('city')}>
        <div class="chip-grid">
          {routes.map((r: any) => (
            <button key={r.id} type="button" class={`chip ${routeId === r.id ? 'on' : ''}`} onClick={() => (haptic('light'), setRouteId(r.id))}>
              {nm(r.city)}
            </button>
          ))}
        </div>
      </Field>
      <Field label={t('depart_day')}>
        <Seg
          value={String(day) as any}
          onChange={(v: any) => setDay(Number(v))}
          options={[
            { value: '0' as any, label: t('today') },
            { value: '1' as any, label: t('tomorrow') },
            { value: '2' as any, label: ddmm(Date.now() + 2 * 86400000) },
          ]}
        />
      </Field>
      <Field label={t('depart_time')}>
        <div class="row">
          <select class="input num" style={{ fontSize: '26px', fontWeight: 800, textAlign: 'center' }} value={time.split(':')[0]} onChange={(e) => setTime(`${(e.target as HTMLSelectElement).value}:${time.split(':')[1]}`)}>
            {Array.from({ length: 24 }, (_, i) => pad2(i)).map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </select>
          <b style={{ fontSize: '26px' }}>:</b>
          <select class="input num" style={{ fontSize: '26px', fontWeight: 800, textAlign: 'center' }} value={time.split(':')[1]} onChange={(e) => setTime(`${time.split(':')[0]}:${(e.target as HTMLSelectElement).value}`)}>
            {['00', '10', '15', '20', '30', '40', '45', '50'].map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
      </Field>
      <Field label={t('seats_total')}>
        <Stepper value={seats} min={1} max={8} onChange={setSeats} />
      </Field>
      <Card kind="info" style={{ marginTop: '16px' }}>
        <div class="row between">
          <div>
            <div class="hint small">{t('price')}</div>
            <div class="price-big" style={{ fontSize: '30px' }}>
              {sum(price)} <span class="hint" style={{ fontSize: '15px', fontWeight: 600 }}>/ {t('per_person')}</span>
            </div>
          </div>
        </div>
        <div class="hint small mt">{t('price_auto')}</div>
      </Card>
      <Field label={`${t('trip_note')} (${t('optional')})`}>
        <Input value={note} onInput={setNote} placeholder={t('trip_note_ph')} maxLength={150} />
      </Field>
      <BottomBar>
        <Btn
          kind="primary"
          xl
          disabled={!routeId || departAt.getTime() < Date.now() - 5 * 60000}
          onClick={async () => {
            const tr = await api.post('/driver/trips', { routeId, direction: dir, departAt: departAt.toISOString(), seats, note });
            haptic('success');
            go(`/driver/trip/${tr.id}`, true);
          }}
        >
          {t('create_trip')}
        </Btn>
      </BottomBar>
    </Screen>
  );
}

function CodePad(props: { onSubmit: (code: string) => Promise<void> }) {
  const [code, setCode] = useState('');
  const push = async (dgt: string) => {
    haptic('light');
    const next = (code + dgt).slice(0, 4);
    setCode(next);
    if (next.length === 4) {
      try {
        await props.onSubmit(next);
      } catch (e) {
        showError(e);
      }
      setCode('');
    }
  };
  return (
    <div>
      <div class="code-input">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} class={code[i] ? 'f' : ''}>
            {code[i] || ''}
          </span>
        ))}
      </div>
      <div class="keypad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} type="button" onClick={() => push(d)}>
            {d}
          </button>
        ))}
        <button type="button" onClick={() => setCode('')}>
          ✕
        </button>
        <button type="button" onClick={() => push('0')}>
          0
        </button>
        <button type="button" onClick={() => setCode(code.slice(0, -1))}>
          ⌫
        </button>
      </div>
    </div>
  );
}

export function TripManage(props: { id: string }) {
  const [tr, setTr] = useState<any>(null);
  const [showPad, setShowPad] = useState(false);
  const now = useNow(5000);
  const load = () =>
    api
      .get(`/driver/trips/${props.id}`)
      .then(setTr)
      .catch(() => null);
  usePoll(load, 6000, [props.id]);
  useEffect(() => setShowPad(false), [props.id]);

  if (!tr) {
    return (
      <Screen backTo="/driver">
        <Skeleton />
      </Screen>
    );
  }
  const live = ['open', 'full', 'departed'].includes(tr.status);
  const people = tr.bookings.filter((b: any) => !b.is_parcel);
  const parcels = tr.bookings.filter((b: any) => b.is_parcel);
  const waiting = tr.bookings.filter((b: any) => b.status === 'booked');

  const BookingCard = ({ b }: { b: any }) => {
    const noShowAt = new Date(b.noshow_at).getTime();
    const canNoShow = now >= noShowAt;
    return (
      <Card>
        <div class="row between" style={{ alignItems: 'flex-start' }}>
          <div class="grow">
            <div class="card-title">
              {b.is_parcel ? '📦 ' : ''}
              {b.passenger_name || '—'}
            </div>
            <div class="hint">
              {b.is_parcel ? b.parcel_desc : `${b.seats} ${t('seats_word')}${b.front ? ` · 💺 ${t('front_seat')}` : ''}`} · {sum(b.is_parcel ? b.price_live : b.price_live * b.seats)}
            </div>
            <div style={{ marginTop: '4px' }}>📍 {b.pickup_text || '—'}</div>
          </div>
          <div class="stack" style={{ textAlign: 'right' }}>
            {b.status === 'boarded' || b.status === 'completed' ? (
              <Badge kind="ok">✅ {t('boarded_word')}</Badge>
            ) : b.status === 'booked' ? (
              <Badge kind={b.confirmed ? 'info' : 'warn'}>{b.confirmed ? `👍 ${t('i_am_going').replace('✅ ', '')}` : t('waiting_word')}</Badge>
            ) : (
              <Badge kind="bad">{t(`b_${b.status}` as any)}</Badge>
            )}
            {b.rating && (
              <div class="small">
                <RatingText value={b.rating} />
              </div>
            )}
          </div>
        </div>
        {b.status === 'booked' && live && (
          <div class="btns mt">
            <div class={b.pickup_lat ? 'btns two' : 'btns'}>
              <CallBtn phone={b.passenger_phone} small />
              {b.pickup_lat && (
                <Btn kind="card-btn" small onClick={() => openLink(mapLink(b.pickup_lat, b.pickup_lng))}>
                  🗺️
                </Btn>
              )}
            </div>
            <div class="btns two">
              <Btn
                kind="card-btn"
                small
                disabled={!!b.driver_arrived_at}
                onClick={async () => {
                  await api.post(`/driver/bookings/${b.id}/arrived`);
                  load();
                }}
              >
                📍 {t('mark_arrived')}
              </Btn>
              <Btn
                kind="danger"
                small
                disabled={!canNoShow}
                onClick={async () => {
                  if (!(await confirmDialog(`${b.passenger_name}: ${t('mark_noshow')}?`))) return;
                  await api.post(`/driver/bookings/${b.id}/noshow`);
                  load();
                }}
              >
                {canNoShow ? `⚠️ ${t('mark_noshow')}` : noShowAt - now > 3600000 ? `⏳ ${hhmm(noShowAt)}` : `⏳ ${mmss((noShowAt - now) / 1000)}`}
              </Btn>
            </div>
            <Btn
              kind="ghost"
              small
              onClick={async () => {
                if (!(await confirmDialog(`${t('remove_booking')}?`))) return;
                await api.post(`/driver/bookings/${b.id}/remove`);
                load();
              }}
            >
              {t('remove_booking')}
            </Btn>
          </div>
        )}
        {['boarded', 'completed'].includes(b.status) && b.passenger_id && !b.rated && tr.status === 'completed' && (
          <div class="mt">
            <div class="hint center small">{t('rate_passenger')}</div>
            <Stars
              value={0}
              onChange={async (n) => {
                try {
                  await api.post('/rate', { kind: 'bd', id: b.id, stars: n });
                  toast(t('rate_thanks'));
                  load();
                } catch (e) {
                  showError(e);
                }
              }}
            />
          </div>
        )}
      </Card>
    );
  };

  return (
    <Screen title={t('trip_title', { id: tr.id })} backTo="/driver">
      <Card kind={tr.status === 'full' ? 'ok' : ''}>
        <div class="row between">
          <div class="card-title">{routeTitle(tr)}</div>
          <Badge kind={tr.status === 'full' ? 'ok' : tr.status === 'cancelled' ? 'bad' : ''}>{t(`t_${tr.status}` as any)}</Badge>
        </div>
        <div style={{ fontSize: '22px', fontWeight: 800 }}>🕐 {whenText(tr.depart_at)}</div>
        <div class="row between mt">
          <Seats total={tr.seats_total} booked={tr.booked} big />
          <b>
            {tr.booked}/{tr.seats_total} · {sum(tr.price)}
          </b>
        </div>
      </Card>

      {live && waiting.length > 0 && (
        <Card kind="brand">
          {!showPad ? (
            <Btn kind="card-btn" xl onClick={() => setShowPad(true)}>
              🔑 {t('enter_code')}
            </Btn>
          ) : (
            <>
              <div class="card-title center">{t('enter_code')}</div>
              <div class="mt">
                <CodePad
                  onSubmit={async (code) => {
                    const b = await api.post(`/driver/trips/${tr.id}/board`, { code });
                    haptic('success');
                    toast(t('board_ok', { name: b.passenger_name }));
                    await load();
                  }}
                />
              </div>
            </>
          )}
        </Card>
      )}

      <div class="h2">
        {t('passengers_word')} ({people.reduce((a: number, b: any) => a + (['booked', 'boarded', 'completed'].includes(b.status) ? b.seats : 0), 0)}/{tr.seats_total})
      </div>
      {people.length ? people.map((b: any) => <BookingCard key={b.id} b={b} />) : <Card><div class="hint center">{t('no_bookings')}</div></Card>}
      {parcels.length > 0 && (
        <>
          <div class="h2">📦 {t('parcel_word')}</div>
          {parcels.map((b: any) => (
            <BookingCard key={b.id} b={b} />
          ))}
        </>
      )}

      {live && (
        <div class="btns mt-l">
          {['open', 'full'].includes(tr.status) && (
            <Btn
              kind="danger"
              onClick={async () => {
                if (!(await confirmDialog(t('cancel_trip_q')))) return;
                await api.post(`/driver/trips/${tr.id}/cancel`);
                load();
              }}
            >
              {t('cancel_trip')}
            </Btn>
          )}
        </div>
      )}
      {live && (
        <BottomBar>
          {['open', 'full'].includes(tr.status) && (
            <Btn
              kind={tr.status === 'full' && !waiting.length ? 'ok' : 'primary'}
              xl
              onClick={async () => {
                let r = await api.post(`/driver/trips/${tr.id}/depart`, { force: false });
                if (r.needConfirm) {
                  let msg = '';
                  if (r.booked < r.total) msg += t('depart_not_full_q', { booked: r.booked, total: r.total });
                  if (r.notBoarded) msg += `${msg ? '\n\n' : ''}${t('not_boarded_warn', { n: r.notBoarded })}`;
                  if (!(await confirmDialog(msg || t('sure_q')))) return;
                  r = await api.post(`/driver/trips/${tr.id}/depart`, { force: true });
                }
                haptic('success');
                load();
              }}
            >
              {t('depart_btn')}
            </Btn>
          )}
          {tr.status === 'departed' && (
            <Btn
              kind="ok"
              xl
              onClick={async () => {
                await api.post(`/driver/trips/${tr.id}/complete`);
                haptic('success');
                load();
              }}
            >
              {t('complete_trip')}
            </Btn>
          )}
        </BottomBar>
      )}
    </Screen>
  );
}

export { Item };
