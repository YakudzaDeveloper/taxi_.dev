// Tuman ichidagi taksi: qayerdan → qayerga → narx → buyurtma; buyurtma holati
import { useEffect, useState } from 'preact/hooks';
import { t, sum } from '../lib/i18n';
import { go } from '../lib/router';
import { api } from '../lib/api';
import { useStore, toast } from '../lib/store';
import { confirmDialog, haptic } from '../lib/tg';
import { PlacePicker, type PickedPoint } from '../PlacePicker';
import { Badge, BottomBar, Btn, CallBtn, Card, DriverCard, Field, Input, Screen, Skeleton, Stars, mmss, showError, useNow, usePoll } from '../ui';

export function LocalOrder(props: { reload: () => Promise<unknown> }) {
  const st = useStore();
  const [step, setStep] = useState<'from' | 'to' | 'confirm'>('from');
  const [from, setFrom] = useState<PickedPoint | null>(null);
  const [to, setTo] = useState<PickedPoint | null>(null);
  const [quote, setQuote] = useState<any>(null);
  const [note, setNote] = useState('');
  const s = st.me!.settings;

  useEffect(() => {
    if (st.me?.active.order) go(`/order/${st.me.active.order.id}`, true);
  }, []);

  useEffect(() => {
    if (step === 'confirm' && from && to) {
      setQuote(null);
      api
        .post('/local/quote', { from, to })
        .then(setQuote)
        .catch((e) => {
          showError(e);
          setStep('to');
        });
    }
  }, [step, from, to]);

  if (st.me!.user.blocked) {
    go('/', true);
    return null;
  }

  if (step === 'from') {
    return (
      <Screen title={t('from_title')} backTo="/">
        <PlacePicker
          selectedId={from?.placeId}
          onPick={(p) => {
            setFrom(p);
            setStep('to');
            window.scrollTo(0, 0);
          }}
        />
      </Screen>
    );
  }
  if (step === 'to') {
    return (
      <Screen title={t('to_title')} sub={`📍 ${from?.text}`} backTo="/local">
        <Btn kind="ghost" onClick={() => setStep('from')}>
          ← {t('from_title')}
        </Btn>
        <PlacePicker
          allowLocation={false}
          exclude={from?.placeId}
          selectedId={to?.placeId}
          onPick={(p) => {
            setTo(p);
            setStep('confirm');
            window.scrollTo(0, 0);
          }}
        />
      </Screen>
    );
  }
  return (
    <Screen title={t('home_local')} backTo="/">
      <Card>
        <div class="row" style={{ alignItems: 'flex-start' }}>
          <div style={{ fontSize: '22px', lineHeight: '30px' }}>🟢</div>
          <div class="grow">
            <div class="hint small">{t('from_title')}</div>
            <div class="card-title">{quote?.from?.text || from?.text}</div>
          </div>
          <button class="link-btn" onClick={() => setStep('from')}>
            {t('edit')}
          </button>
        </div>
        <div class="row mt" style={{ alignItems: 'flex-start' }}>
          <div style={{ fontSize: '22px', lineHeight: '30px' }}>🏁</div>
          <div class="grow">
            <div class="hint small">{t('to_title')}</div>
            <div class="card-title">{quote?.to?.text || to?.text}</div>
          </div>
          <button class="link-btn" onClick={() => setStep('to')}>
            {t('edit')}
          </button>
        </div>
      </Card>

      <Card>
        {quote ? (
          <div class="center">
            <div class="hint">{t('price')}</div>
            <div class="price-big">{sum(quote.price)}</div>
            <div class="hint mt">
              {t('distance')}: ~{quote.distanceKm} {t('km')}
              {quote.gasOff && (
                <>
                  {' '}
                  · <Badge kind="warn">{t('gas_off_badge')}</Badge>
                </>
              )}
            </div>
            <div class="hint small mt">{t('price_wait_note', { price: sum(s.local.waitPerMin), free: s.local.waitFreeMin })}</div>
          </div>
        ) : (
          <div class="skeleton" style={{ height: '110px' }} />
        )}
      </Card>

      <Field label={`${t('landmark')} (${t('optional')})`}>
        <Input value={note} onInput={setNote} placeholder={t('landmark_ph')} maxLength={150} />
      </Field>

      <BottomBar>
        <Btn
          kind="primary"
          xl
          disabled={!quote}
          onClick={async () => {
            const o = await api.post('/local/orders', { from, to, note });
            haptic('success');
            await props.reload();
            go(`/order/${o.id}`, true);
          }}
        >
          {t('order_btn')}
        </Btn>
      </BottomBar>
    </Screen>
  );
}

const STEPS = ['searching', 'accepted', 'arrived', 'in_progress', 'completed'] as const;

export function StatusSteps(props: { status: string }) {
  const idx = STEPS.indexOf(props.status as any);
  return (
    <div class="steps">
      {STEPS.map((s, i) => (
        <div key={s} class={`s ${i < idx || props.status === 'completed' ? 'done' : i === idx ? 'cur' : ''}`}>
          <div class="dot" />
          {t(`step_${s}` as any)}
        </div>
      ))}
    </div>
  );
}

const EMOJI: Record<string, string> = { searching: '🔎', accepted: '🚕', arrived: '📍', in_progress: '🛣️', completed: '🏁', cancelled: '❌', expired: '😔' };

export function OrderView(props: { id: string; reload: () => Promise<unknown> }) {
  const st = useStore();
  const [o, setO] = useState<any>(null);
  const [stars, setStars] = useState(0);
  useNow(1000);
  const load = () =>
    api
      .get(`/local/orders/${props.id}`)
      .then(setO)
      .catch(() => null);
  usePoll(load, 4000, [props.id]);

  if (!o) {
    return (
      <Screen backTo="/">
        <Skeleton />
      </Screen>
    );
  }
  const active = ['searching', 'accepted', 'arrived', 'in_progress'].includes(o.status);
  const waitStart = o.wait_started_at ? new Date(o.wait_started_at).getTime() : 0;
  const waitSec = (o.wait_seconds || 0) + (waitStart ? (Date.now() - waitStart) / 1000 : 0);
  const showWait = waitSec > 0;

  return (
    <Screen title={t('order_title', { id: o.id })} backTo="/">
      <Card>
        <div class="status-hero">
          <div class={`emoji ${o.status === 'searching' ? 'pulse' : ''}`}>{EMOJI[o.status]}</div>
          <div class="st">{t(`st_${o.status}` as any)}</div>
          {o.status === 'searching' && <div class="hint mt">{t('searching_hint')}</div>}
          {o.status === 'expired' && <div class="hint mt">{t('expired_hint')}</div>}
        </div>
        {!['cancelled', 'expired'].includes(o.status) && <StatusSteps status={o.status} />}
      </Card>

      {o.driver && <DriverCard d={o.driver} phone={active ? o.driver.phone : null} />}

      <Card>
        <div class="row between">
          <span class="hint">{t('from_title')}</span>
          <b class="ellipsis" style={{ maxWidth: '65%' }}>
            {o.from_text}
          </b>
        </div>
        <div class="row between mt">
          <span class="hint">{t('to_title')}</span>
          <b class="ellipsis" style={{ maxWidth: '65%' }}>
            {o.to_text}
          </b>
        </div>
        {o.note && <div class="hint mt">📝 {o.note}</div>}
        <hr style={{ border: 0, borderTop: '1px solid var(--line)', margin: '14px 0' }} />
        <div class="row between">
          <span>{t('ride_price')}</span>
          <b class="num">{sum(o.price)}</b>
        </div>
        {showWait && (
          <div class="row between mt">
            <span>
              {t('wait_cost')} ⏱ {mmss(waitSec)}
            </span>
            <b class="num">{sum(o.status === 'completed' ? o.wait_price : o.wait_price_live)}</b>
          </div>
        )}
        <div class="row between mt">
          <span style={{ fontWeight: 700 }}>{t('total')}</span>
          <span class="price-big" style={{ fontSize: '28px' }}>
            {sum(o.final_price ?? o.total_live)}
          </span>
        </div>
      </Card>

      {o.status === 'completed' && o.driver && !o.rated && (
        <Card>
          <div class="card-title center">{t('rate_driver')}</div>
          <div class="mt">
            <Stars
              value={stars}
              onChange={async (n) => {
                setStars(n);
                try {
                  await api.post('/rate', { kind: 'o', id: o.id, stars: n });
                  haptic('success');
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
        {o.status === 'expired' && (
          <Btn
            kind="primary"
            xl
            onClick={async () => {
              await api.post(`/local/orders/${o.id}/retry`);
              await load();
            }}
          >
            {t('retry_search')}
          </Btn>
        )}
        {['searching', 'accepted', 'arrived'].includes(o.status) && (
          <Btn
            kind="danger"
            onClick={async () => {
              if (!(await confirmDialog(t('cancel_order_q')))) return;
              await api.post(`/local/orders/${o.id}/cancel`);
              await props.reload();
              await load();
            }}
          >
            {t('cancel_order')}
          </Btn>
        )}
        {!active && (
          <Btn
            kind={o.status === 'expired' ? 'card-btn' : 'primary'}
            onClick={async () => {
              await props.reload();
              go('/local', true);
            }}
          >
            {t('new_order_btn')}
          </Btn>
        )}
        {o.status === 'expired' && <CallBtn phone={st.me?.settings.dispatcherPhone} label={`📞 ${t('dispatcher_word')}`} />}
      </div>
    </Screen>
  );
}
