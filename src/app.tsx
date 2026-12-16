import { useEffect, useState } from 'preact/hooks';
import { api, ApiError } from './lib/api';
import { setLang, t } from './lib/i18n';
import { go, match, useRoute } from './lib/router';
import { setCatalog, setMe, useStore, type Me } from './lib/store';
import { initData, setupTelegram, tg } from './lib/tg';
import { Btn } from './ui';
import { LangScreen, NotTelegram, PhoneScreen } from './screens/Onboarding';
import { History, Home, Settings } from './screens/Home';
import { LocalOrder, OrderView } from './screens/Local';
import { BookingView, TripBook, TripsList } from './screens/Intercity';
import { DriverOrder, DriverRoot, TripManage, TripNew } from './screens/Driver';
import { AdminComplaints, AdminDriver, AdminDrivers, AdminFees, AdminHome, AdminUsers } from './screens/AdminMain';
import { AdminBroadcast, AdminDemo, AdminDispatchers, AdminExport, AdminPhoneOrder, AdminPlaces, AdminRoutes, AdminSettings, AdminTrips } from './screens/AdminMore';

async function loadMe(): Promise<Me> {
  const me = await api.get<Me>('/me');
  await setLang(me.user.lang);
  setMe(me);
  return me;
}

export function App() {
  const st = useStore();
  const path = useRoute();
  const [boot, setBoot] = useState<'loading' | 'ready' | 'error' | 'notg'>('loading');
  const [, force] = useState(0);

  const start = async () => {
    setBoot('loading');
    try {
      const [me, cat] = await Promise.all([loadMe(), api.get('/catalog')]);
      setCatalog(cat);
      // Bot xabaridagi tugma orqali ochilganda kerakli sahifaga o'tamiz
      const p = new URLSearchParams(location.search).get('p') || startParamPath();
      if (p && p.startsWith('/')) {
        history.replaceState(null, '', `${location.pathname}#${p}`);
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      }
      void me;
      setBoot('ready');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setBoot('notg');
      else setBoot('error');
    }
  };

  useEffect(() => {
    setupTelegram();
    if (!initData()) {
      setBoot('notg');
      return;
    }
    start();
  }, []);

  const reload = async () => {
    await loadMe();
    force((x) => x + 1);
  };

  if (boot === 'notg') return <NotTelegram />;
  if (boot === 'loading') {
    return (
      <div class="splash">
        <div>
          <div class="logo pulse">🚕</div>
          <div class="hint mt">{t('loading')}</div>
        </div>
      </div>
    );
  }
  if (boot === 'error' || !st.me) {
    return (
      <div class="splash">
        <div>
          <div class="logo">📡</div>
          <p style={{ fontSize: '18px', fontWeight: 600 }}>{st.offline ? t('offline') : t('error_generic')}</p>
          <Btn kind="primary" onClick={start}>
            {t('retry')}
          </Btn>
        </div>
      </div>
    );
  }

  const me = st.me;
  let screen;
  if (!me.user.lang) screen = <LangScreen onDone={reload} />;
  else if (!me.user.phone)
    screen = (
      <PhoneScreen
        onDone={async () => {
          const m = await loadMe();
          return !!m.user.phone;
        }}
      />
    );
  else screen = route(path, reload, me);

  return (
    <>
      {st.offline && (
        <div class="offline-bar" onClick={() => reload().catch(() => null)}>
          📡 {t('offline')}
        </div>
      )}
      {screen}
      {st.toast && <div class="toast">{st.toast}</div>}
    </>
  );
}

function startParamPath(): string | null {
  const sp: string | undefined = tg?.initDataUnsafe?.start_param;
  if (!sp) return null;
  // t.me/bot/app?startapp=order_12 → /order/12
  return `/${sp.replace(/_/g, '/')}`;
}

function route(path: string, reload: () => Promise<void>, me: Me) {
  let m: Record<string, string> | null;
  const admin = me.role.admin;
  const p = path.split('?')[0];
  if (p === '/' || p === '') return <Home />;
  if (p === '/settings') return <Settings reload={reload} />;
  if (p === '/history') return <History />;
  if (p === '/local') return <LocalOrder reload={reload} />;
  if ((m = match('/order/:id', p))) return <OrderView id={m.id} reload={reload} />;
  if (p === '/ic') return <TripsList />;
  if ((m = match('/ic/trip/:id', p))) return <TripBook id={m.id} reload={reload} />;
  if ((m = match('/booking/:id', p))) return <BookingView id={m.id} reload={reload} />;
  if (p === '/driver') return <DriverRoot reload={reload} />;
  if ((m = match('/driver/order/:id', p))) return <DriverOrder id={m.id} />;
  if (p === '/driver/trip/new') return <TripNew />;
  if ((m = match('/driver/trip/:id', p))) return <TripManage id={m.id} />;
  if (admin) {
    if (p === '/admin') return <AdminHome />;
    if (p === '/admin/drivers') return <AdminDrivers />;
    if ((m = match('/admin/driver/:id', p))) return <AdminDriver id={m.id} />;
    if (p === '/admin/fees') return <AdminFees />;
    if (p === '/admin/users') return <AdminUsers />;
    if (p === '/admin/complaints') return <AdminComplaints />;
    if (p === '/admin/settings') return <AdminSettings />;
    if (p === '/admin/routes') return <AdminRoutes />;
    if (p === '/admin/places') return <AdminPlaces />;
    if (p === '/admin/broadcast') return <AdminBroadcast />;
    if (p === '/admin/export') return <AdminExport />;
    if (p === '/admin/phone') return <AdminPhoneOrder />;
    if (p === '/admin/trips') return <AdminTrips />;
    if (p === '/admin/demo') return <AdminDemo />;
    if (p === '/admin/dispatchers') return <AdminDispatchers />;
  }
  setTimeout(() => go('/', true));
  return null;
}
