// Bosh sahifa, sozlamalar, safarlar tarixi
import { useEffect, useState } from 'preact/hooks';
import { t, sum, nm, lang } from '../lib/i18n';
import { go } from '../lib/router';
import { useStore } from '../lib/store';
import { api } from '../lib/api';
import { LANGS } from '../../shared/i18n/index';
import { prettyPhone, hhmm, ddmm } from '../../shared/core';
import { Badge, Btn, CallBtn, Card, Empty, Item, Screen, Seats, Skeleton } from '../ui';
import { LangScreen } from './Onboarding';
import { routeTitle, whenText } from './Intercity';

const ORDER_EMOJI: Record<string, string> = { searching: '🔎', accepted: '🚕', arrived: '📍', in_progress: '🛣️', completed: '🏁', cancelled: '❌', expired: '😔' };

export function Home() {
  const st = useStore();
  const me = st.me!;
  const s = me.settings;
  const order = me.active.order;
  const bookings = me.active.bookings || [];
  const d = me.driver;

  return (
    <Screen backTo={false}>
      <div class="row between" style={{ margin: '4px 4px 2px' }}>
        <div class="hint" style={{ fontWeight: 700 }}>🚕 {s.parkName}</div>
        <button class="link-btn" style={{ fontSize: '24px' }} onClick={() => go('/settings')} aria-label={t('settings')}>
          ⚙️
        </button>
      </div>
      <div class="title">{t('home_hello', { name: me.user.first_name || '' })}</div>

      {me.user.blocked && (
        <Card kind="bad">
          <div class="card-title">🚫 {t('blocked_title')}</div>
          <div class="mt">{t('blocked_text')}</div>
          {s.dispatcherPhone && (
            <div class="mt">
              <CallBtn phone={s.dispatcherPhone} label={t('contact_admin')} />
            </div>
          )}
        </Card>
      )}

      {order && (
        <Card kind="brand" onClick={() => go(`/order/${order.id}`)}>
          <div class="row">
            <div style={{ fontSize: '38px' }} class={order.status === 'searching' ? 'pulse' : ''}>
              {ORDER_EMOJI[order.status] || '🚕'}
            </div>
            <div class="grow">
              <div style={{ fontSize: '14px', fontWeight: 700, opacity: 0.7 }}>{t('home_active_order')}</div>
              <div class="card-title">{t(`st_${order.status}` as any)}</div>
              <div class="ellipsis" style={{ fontSize: '15px' }}>
                {order.from_text} → {order.to_text}
              </div>
            </div>
            <div style={{ fontSize: '26px' }}>›</div>
          </div>
        </Card>
      )}

      {bookings.map((b: any) => (
        <Card key={b.id} kind="brand" onClick={() => go(`/booking/${b.id}`)}>
          <div class="row">
            <div style={{ fontSize: '38px' }}>{b.is_parcel ? '📦' : '🎫'}</div>
            <div class="grow">
              <div style={{ fontSize: '14px', fontWeight: 700, opacity: 0.7 }}>{t('home_active_booking')}</div>
              <div class="card-title ellipsis">{routeTitle(b.trip)}</div>
              <div style={{ fontSize: '15px' }}>
                {whenText(b.trip.depart_at)} · {t('your_code')}: <b>{b.code}</b>
              </div>
            </div>
            <div style={{ fontSize: '26px' }}>›</div>
          </div>
        </Card>
      ))}

      <div class="h2">{t('home_question')}</div>
      <div class="tiles">
        <button class="tile brand" onClick={() => go('/local')}>
          <div class="ico">🚕</div>
          <div>
            <div class="t1">{t('home_local')}</div>
            <div class="t2">{t('home_local_sub')}</div>
          </div>
          <div class="chev">›</div>
        </button>
        <button class="tile" onClick={() => go('/ic')}>
          <div class="ico">🛣️</div>
          <div>
            <div class="t1">{t('home_intercity')}</div>
            <div class="t2">{t('home_intercity_sub')}</div>
          </div>
          <div class="chev">›</div>
        </button>
      </div>

      <div class="list mt-l">
        {me.role.admin && <Item icon="📊" title={t('home_admin')} onClick={() => go('/admin')} end="›" />}
        {d ? (
          <Item
            icon="🧑‍✈️"
            title={t('home_driver')}
            sub={d.status === 'pending' ? t('drv_pending_title') : d.status === 'blocked' ? t('drv_blocked_title') : undefined}
            end={d.status === 'approved' ? <Badge kind={d.is_online ? 'ok' : ''}>{d.is_online ? t('on_duty') : t('off_duty')}</Badge> : '›'}
            onClick={() => go('/driver')}
          />
        ) : (
          <Item icon="🧑‍✈️" title={t('home_become_driver')} onClick={() => go('/driver')} end="›" />
        )}
        <Item icon="🧾" title={t('home_history')} onClick={() => go('/history')} end="›" />
        <Item icon="⚙️" title={t('settings')} onClick={() => go('/settings')} end="›" />
      </div>

      {s.dispatcherPhone && (
        <div class="mt-l">
          <CallBtn phone={s.dispatcherPhone} label={`📞 ${t('dispatcher_word')}`} />
        </div>
      )}
    </Screen>
  );
}

export function Settings(props: { reload: () => Promise<unknown> }) {
  const st = useStore();
  const me = st.me!;
  const [pickLang, setPickLang] = useState(false);
  if (pickLang) {
    return (
      <LangScreen
        current={lang()}
        backTo="/settings"
        onDone={async () => {
          await props.reload();
          setPickLang(false);
        }}
      />
    );
  }
  const cur = LANGS.find((l) => l.code === lang());
  return (
    <Screen title={t('settings')} backTo="/">
      <div class="list">
        <Item icon="🌐" title={t('settings_lang')} end={`${cur?.flag} ${cur?.label} ›`} onClick={() => setPickLang(true)} />
        <Item icon="📱" title={t('settings_phone')} end={prettyPhone(me.user.phone)} />
        {me.user.rating ? <Item icon="⭐" title={t('stars_label')} end={me.user.rating.toFixed(1)} /> : null}
      </div>
      {me.settings.dispatcherPhone && (
        <div class="mt-l">
          <CallBtn phone={me.settings.dispatcherPhone} label={`📞 ${t('dispatcher_word')}`} />
        </div>
      )}
      <div class="hint center mt-l small">{me.settings.parkName} · v1.0</div>
    </Screen>
  );
}

export function History() {
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    api.get('/history').then(setData).catch(() => setData({ orders: [], bookings: [] }));
  }, []);
  if (!data) {
    return (
      <Screen title={t('home_history')} backTo="/">
        <Skeleton />
      </Screen>
    );
  }
  const items = [
    ...data.orders.map((o: any) => ({ kind: 'o', at: o.created_at, o })),
    ...data.bookings.map((b: any) => ({ kind: 'b', at: b.depart_at, b })),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  return (
    <Screen title={t('home_history')} backTo="/">
      {!items.length ? (
        <Empty icon="🧾" title={t('history_empty')} />
      ) : (
        <div class="list">
          {items.map((x) =>
            x.kind === 'o' ? (
              <Item
                key={`o${x.o.id}`}
                icon="🚕"
                title={`${x.o.from_text} → ${x.o.to_text}`}
                sub={`${ddmm(x.o.created_at)} ${hhmm(x.o.created_at)} · ${t(`st_${x.o.status}` as any)}`}
                end={sum(x.o.final_price ?? x.o.price)}
                onClick={() => go(`/order/${x.o.id}`)}
              />
            ) : (
              <Item
                key={`b${x.b.id}`}
                icon={x.b.is_parcel ? '📦' : '🛣️'}
                title={routeTitle({ city: x.b.city, direction: x.b.direction })}
                sub={`${ddmm(x.b.depart_at)} ${hhmm(x.b.depart_at)} · ${t(`b_${x.b.status}` as any)}`}
                end={sum(x.b.total)}
                onClick={() => go(`/booking/${x.b.id}`)}
              />
            ),
          )}
        </div>
      )}
    </Screen>
  );
}

export { Seats, nm };
