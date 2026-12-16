// Shaharlararo: ochiq reyslar, bron qilish, posilka, bron holati (kod bilan)
import { useEffect, useMemo, useState } from 'preact/hooks';
import { t, sum, nm } from '../lib/i18n';
import { go } from '../lib/router';
import { api } from '../lib/api';
import { state, useStore, toast } from '../lib/store';
import { confirmDialog, getLocation, haptic } from '../lib/tg';
import { hhmm, ddmm, tzDayStart } from '../../shared/core';
import { PlacePicker, type PickedPoint } from '../PlacePicker';
import { Badge, BottomBar, Btn, Card, DriverCard, Empty, Field, Input, Item, RatingText, Screen, Seats, Seg, Skeleton, Stars, Stepper, Switch, showError, usePoll } from '../ui';

export function routeTitle(tr: { city: any; direction: string }) {
  const home = nm(state.me?.settings.homeName);
  const city = nm(tr.city);
  return tr.direction === 'in' ? `${city} → ${home}` : `${home} → ${city}`;
}

export function whenText(at: string) {
  const d = new Date(at);
  const diff = Math.round((tzDayStart(d).getTime() - tzDayStart().getTime()) / 86400000);
  const day = diff === 0 ? t('today') : diff === 1 ? t('tomorrow') : diff === -1 ? t('yesterday') : ddmm(d);
  return `${day}, ${hhmm(d)}`;
}

export function TripCard(props: { tr: any; onClick?: () => void; showStatus?: boolean; own?: boolean }) {
  const tr = props.tr;
  const full = tr.free <= 0;
  const live = ['open', 'full'].includes(tr.status);
  return (
    <Card onClick={props.onClick}>
      <div class="row between" style={{ alignItems: 'flex-start' }}>
        <div class="grow">
          <div class="card-title">{routeTitle(tr)}</div>
          <div style={{ fontSize: '20px', fontWeight: 800, marginTop: '2px' }}>🕐 {whenText(tr.depart_at)}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div class="num" style={{ fontSize: '22px', fontWeight: 800 }}>
            {sum(tr.price)}
          </div>
          <div class="hint small">{t('per_person')}</div>
        </div>
      </div>
      <div class="row between mt">
        {live ? (
          <div class="row">
            <Seats total={tr.seats_total} booked={tr.booked} big />
            <b style={{ color: full ? 'var(--bad)' : tr.free === 1 ? 'var(--warn)' : 'var(--ok)' }}>{full ? t('seats_full') : t('seats_left', { n: tr.free })}</b>
          </div>
        ) : (
          <span />
        )}
        {props.showStatus && <Badge>{t(`t_${tr.status}` as any)}</Badge>}
      </div>
      {!props.own && (
      <div class="hint mt" style={{ fontSize: '15px' }}>
        🧑‍✈️ {tr.driver.name} <RatingText value={tr.driver.rating} /> · 🚗 {[tr.driver.car_model, tr.driver.car_color].filter(Boolean).join(', ')}{' '}
        <span class="plate" style={{ fontSize: '13px', padding: '0 5px' }}>
          {tr.driver.car_plate}
        </span>
      </div>
      )}
      {(tr.night || tr.gas_off || tr.is_demo) && (
        <div class="row wrap mt" style={{ gap: '6px' }}>
          {tr.night && <Badge kind="info">{t('night_price_badge')}</Badge>}
          {tr.gas_off && <Badge kind="warn">{t('gas_off_badge')}</Badge>}
          {tr.is_demo && <Badge>{t('demo_badge')}</Badge>}
        </div>
      )}
    </Card>
  );
}

export function TripsList() {
  const st = useStore();
  const [dir, setDir] = useState<'out' | 'in'>((sessionStorage.getItem('ic-dir') as any) || 'out');
  const [route, setRoute] = useState<number | null>(null);
  const [trips, setTrips] = useState<any[] | null>(null);
  const home = nm(st.me?.settings.homeName);
  const routes = st.catalog?.routes || [];

  const load = () =>
    api
      .get(`/ic/trips?dir=${dir}${route ? `&route=${route}` : ''}`)
      .then(setTrips)
      .catch(() => null);
  usePoll(load, 8000, [dir, route]);

  return (
    <Screen title={t('ic_title')} backTo="/">
      <Seg
        value={dir}
        onChange={(v) => {
          setDir(v);
          sessionStorage.setItem('ic-dir', v);
          setTrips(null);
        }}
        options={[
          { value: 'out', label: `${home} →` },
          { value: 'in', label: `→ ${home}` },
        ]}
      />
      <div class="chips mt">
        <button class={`chip ${route === null ? 'on' : ''}`} onClick={() => (setRoute(null), setTrips(null))}>
          {t('ic_all_cities')}
        </button>
        {routes.map((r: any) => (
          <button key={r.id} class={`chip ${route === r.id ? 'on' : ''}`} onClick={() => (setRoute(r.id), setTrips(null))}>
            {nm(r.city)}
          </button>
        ))}
      </div>
      <div class="mt">
        {!trips ? (
          <Skeleton n={3} />
        ) : trips.length ? (
          trips.map((tr) => <TripCard key={tr.id} tr={tr} onClick={() => go(`/ic/trip/${tr.id}`)} />)
        ) : (
          <Empty icon="🛣️" title={t('ic_empty')} sub={t('ic_empty_sub')} />
        )}
      </div>
    </Screen>
  );
}

export function TripBook(props: { id: string; reload: () => Promise<unknown> }) {
  const st = useStore();
  const [tr, setTr] = useState<any>(null);
  const [mode, setMode] = useState<'seat' | 'parcel'>('seat');
  const [seats, setSeats] = useState(1);
  const [front, setFront] = useState(false);
  const [pickup, setPickup] = useState<PickedPoint | null>(null);
  const [pickText, setPickText] = useState('');
  const [desc, setDesc] = useState('');
  const [choosing, setChoosing] = useState(false);

  useEffect(() => {
    api
      .get(`/ic/trips/${props.id}`)
      .then((x) => {
        setTr(x);
        if (x.my_booking) go(`/booking/${x.my_booking}`, true);
      })
      .catch(showError);
  }, [props.id]);

  const total = useMemo(() => (tr ? (mode === 'parcel' ? tr.parcel_price : tr.price * seats) : 0), [tr, seats, mode]);

  if (!tr) {
    return (
      <Screen backTo="/ic">
        <Skeleton />
      </Screen>
    );
  }
  const outbound = tr.direction === 'out';

  if (choosing) {
    return (
      <Screen title={t('pickup')} backTo={false}>
        <Btn kind="ghost" onClick={() => setChoosing(false)}>
          ← {t('back')}
        </Btn>
        <PlacePicker
          selectedId={pickup?.placeId}
          onPick={(p) => {
            setPickup(p);
            setChoosing(false);
          }}
        />
      </Screen>
    );
  }

  const canBook = mode === 'parcel' ? desc.trim().length > 0 && (pickup || pickText.trim()) : !!(pickup || pickText.trim()) && tr.free >= seats;

  return (
    <Screen title={mode === 'parcel' ? t('parcel_title') : t('book_title')} backTo="/ic">
      <TripCard tr={tr} />

      {mode === 'seat' ? (
        <>
          <Card>
            <div class="row between">
              <div class="card-title">{t('seats_count')}</div>
              <Stepper value={seats} min={1} max={Math.max(1, tr.free)} onChange={setSeats} />
            </div>
            <div class="row between mt">
              <div>
                <div style={{ fontWeight: 600 }}>💺 {t('front_seat')}</div>
                {tr.front_taken && <div class="hint small">{t('front_seat_taken')}</div>}
              </div>
              {!tr.front_taken && <Switch on={front} onChange={setFront} />}
            </div>
          </Card>
        </>
      ) : (
        <>
          <Card kind="info">
            <div>{t('parcel_note')}</div>
          </Card>
          <Field label={t('parcel_desc')}>
            <Input value={desc} onInput={setDesc} placeholder={t('parcel_desc_ph')} maxLength={150} />
          </Field>
        </>
      )}

      <div class="h2">{t('pickup')}</div>
      {outbound ? (
        <div class="list">
          <Item icon="📍" title={pickup ? pickup.text : t('search_place')} sub={pickup ? undefined : t('my_location')} end="›" onClick={() => setChoosing(true)} />
        </div>
      ) : (
        <Btn
          kind="card-btn"
          onClick={async () => {
            const loc = await getLocation();
            if (!loc) return toast(t('location_fail'));
            haptic('success');
            setPickup({ lat: loc.lat, lng: loc.lng, text: t('my_location_label') });
          }}
        >
          {pickup ? `✅ ${pickup.text}` : t('my_location')}
        </Btn>
      )}
      <Field label={`${t('landmark')}${outbound ? ` (${t('optional')})` : ''}`}>
        <Input value={pickText} onInput={setPickText} placeholder={outbound ? t('landmark_ph') : t('pickup_text_ph')} maxLength={150} />
      </Field>

      {mode === 'seat' && (
        <div class="mt-l">
          <Btn kind="ghost" onClick={() => setMode('parcel')}>
            {t('parcel_btn')} · {sum(tr.parcel_price)}
          </Btn>
        </div>
      )}
      {mode === 'parcel' && (
        <div class="mt-l">
          <Btn kind="ghost" onClick={() => setMode('seat')}>
            ← {t('book_title')}
          </Btn>
        </div>
      )}

      <BottomBar>
        <Btn
          kind="primary"
          xl
          disabled={!canBook || st.me!.user.blocked}
          onClick={async () => {
            const b = await api.post(`/ic/trips/${tr.id}/book`, {
              seats,
              front,
              pickupPlaceId: pickup?.placeId || null,
              pickupLat: pickup?.placeId ? null : (pickup?.lat ?? null),
              pickupLng: pickup?.placeId ? null : (pickup?.lng ?? null),
              pickupText: pickText,
              parcel: mode === 'parcel' ? { desc } : null,
            });
            haptic('success');
            await props.reload();
            go(`/booking/${b.id}`, true);
          }}
        >
          {mode === 'parcel' ? t('parcel_send_btn', { total: sum(total) }) : t('book_btn', { total: sum(total) })}
        </Btn>
      </BottomBar>
    </Screen>
  );
}

const B_EMOJI: Record<string, string> = { booked: '🎫', boarded: '✅', completed: '🏁', cancelled: '❌', no_show: '⚠️', missed: '😔' };

export function BookingView(props: { id: string; reload: () => Promise<unknown> }) {
  const [b, setB] = useState<any>(null);
  const [stars, setStars] = useState(0);
  const load = () =>
    api
      .get(`/bookings/${props.id}`)
      .then(setB)
      .catch(() => null);
  usePoll(load, 6000, [props.id]);

  if (!b) {
    return (
      <Screen backTo="/">
        <Skeleton />
      </Screen>
    );
  }
  const tr = b.trip;
  const minutesLeft = (new Date(tr.depart_at).getTime() - Date.now()) / 60000;
  return (
    <Screen title={t('booking_title', { id: b.id })} backTo="/">
      {b.status === 'booked' && (
        <Card kind="brand">
          <div class="center">
            <div style={{ fontWeight: 700 }}>🔑 {t('your_code')}</div>
            <div class="code-box">
              {String(b.code)
                .split('')
                .map((c: string, i: number) => (
                  <span key={i} style={{ color: 'var(--text)' }}>
                    {c}
                  </span>
                ))}
            </div>
            <div style={{ fontSize: '16px', fontWeight: 600 }}>{t('code_hint')}</div>
          </div>
        </Card>
      )}
      <Card>
        <div class="status-hero" style={{ padding: '10px' }}>
          <div class="emoji">{B_EMOJI[b.status] || '🎫'}</div>
          <div class="st">{t(`b_${b.status}` as any)}</div>
          {b.status === 'booked' && tr.status === 'full' && (
            <div class="mt">
              <Badge kind="ok">{t('trip_full_badge')}</Badge>
            </div>
          )}
          {b.status === 'booked' && tr.status === 'open' && <div class="hint mt">{t('filling', { booked: tr.booked, total: tr.seats_total })}</div>}
        </div>
      </Card>

      <Card>
        <div class="card-title">{routeTitle(tr)}</div>
        <div style={{ fontSize: '20px', fontWeight: 800 }}>🕐 {whenText(tr.depart_at)}</div>
        <div class="row mt">
          <Seats total={tr.seats_total} booked={tr.booked} big />
        </div>
        <hr style={{ border: 0, borderTop: '1px solid var(--line)', margin: '14px 0' }} />
        {b.is_parcel ? (
          <div class="row between">
            <span>📦 {t('parcel_word')}</span>
            <b>{b.parcel_desc}</b>
          </div>
        ) : (
          <div class="row between">
            <span>💺 {b.front ? t('front_seat') : ''}</span>
            <b>
              {b.seats} {t('seats_word')}
            </b>
          </div>
        )}
        <div class="row between mt">
          <span>📍</span>
          <b class="ellipsis" style={{ maxWidth: '80%' }}>
            {b.pickup_text || '—'}
          </b>
        </div>
        <div class="row between mt">
          <span style={{ fontWeight: 700 }}>{t('total')}</span>
          <span class="price-big" style={{ fontSize: '28px' }}>
            {sum(b.total_live)}
          </span>
        </div>
      </Card>

      <DriverCard d={{ ...tr.driver, full_name: tr.driver.name }} phone={['booked', 'boarded'].includes(b.status) ? tr.driver.phone : null} />

      {['boarded', 'completed'].includes(b.status) && !b.rated && tr.status !== 'open' && (
        <Card>
          <div class="card-title center">{t('rate_driver')}</div>
          <div class="mt">
            <Stars
              value={stars}
              onChange={async (n) => {
                setStars(n);
                try {
                  await api.post('/rate', { kind: 'b', id: b.id, stars: n });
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

      <div class="btns mt-l">
        {b.status === 'booked' && !b.confirmed && minutesLeft < 60 && (
          <Btn
            kind="ok"
            onClick={async () => {
              await api.post(`/bookings/${b.id}/going`);
              toast(t('confirmed_going'));
              load();
            }}
          >
            {t('i_am_going')}
          </Btn>
        )}
        {b.can_complain && (
          <Btn
            kind="danger"
            onClick={async () => {
              await api.post(`/bookings/${b.id}/complain`);
              toast(t('complain_sent'));
              load();
            }}
          >
            {t('complain_driver')}
          </Btn>
        )}
        {b.status === 'booked' && (
          <Btn
            kind="danger"
            onClick={async () => {
              const warn = minutesLeft < b.late_cancel_min ? `${t('cancel_late_warn', { min: b.late_cancel_min })}\n\n` : '';
              if (!(await confirmDialog(warn + t('cancel_booking_q')))) return;
              await api.post(`/bookings/${b.id}/cancel`);
              await props.reload();
              load();
            }}
          >
            {t('cancel_booking')}
          </Btn>
        )}
        {!['booked', 'boarded'].includes(b.status) && (
          <Btn kind="primary" onClick={() => go('/ic', true)}>
            {t('ic_title')}
          </Btn>
        )}
      </div>
    </Screen>
  );
}
