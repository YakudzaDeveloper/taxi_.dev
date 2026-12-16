// Birinchi kirish: til tanlash va telefon raqam
import { useState } from 'preact/hooks';
import { LANGS } from '../../shared/i18n/index';
import { api } from '../lib/api';
import { setLang, t } from '../lib/i18n';
import { haptic, requestContact } from '../lib/tg';
import { toast } from '../lib/store';
import { Btn, Card, Screen } from '../ui';

export function LangScreen(props: { onDone: () => void; current?: string | null; backTo?: string | false }) {
  return (
    <Screen backTo={props.backTo ?? false}>
      <div class="center" style={{ padding: '26px 0 10px' }}>
        <div style={{ fontSize: '64px' }}>🚕</div>
        <div class="title" style={{ marginTop: '8px' }}>Tildi tańlań</div>
        <div class="hint">Tilni tanlang · Выберите язык · Choose language</div>
      </div>
      <div class="btns mt">
        {LANGS.map((l, i) => (
          <Btn
            key={l.code}
            kind={i === 0 || props.current === l.code ? 'primary' : 'card-btn'}
            xl
            onClick={async () => {
              await api.post('/me/lang', { lang: l.code });
              await setLang(l.code);
              haptic('success');
              props.onDone();
            }}
          >
            <span style={{ fontSize: '26px' }}>{l.flag}</span> {l.label}
          </Btn>
        ))}
      </div>
    </Screen>
  );
}

export function PhoneScreen(props: { onDone: () => Promise<boolean> }) {
  const [waiting, setWaiting] = useState(false);
  return (
    <Screen backTo={false}>
      <div class="center" style={{ padding: '30px 0 10px' }}>
        <div style={{ fontSize: '72px' }}>📱</div>
        <div class="title" style={{ marginTop: '10px' }}>{t('phone_title')}</div>
      </div>
      <Card>
        <div style={{ fontSize: '18px' }}>{t('phone_text')}</div>
      </Card>
      <div class="mt-l">
        <Btn
          kind="primary"
          xl
          onClick={async () => {
            setWaiting(true);
            const r = await requestContact();
            if (r.response) await api.post('/me/contact', { response: r.response }).catch(() => null);
            // Raqam bot orqali ham keladi — bir necha marta tekshiramiz
            for (let i = 0; i < 8; i++) {
              if (await props.onDone()) return;
              await new Promise((res) => setTimeout(res, 1500));
            }
            setWaiting(false);
            toast(t('phone_fail'));
          }}
        >
          {t('phone_btn')}
        </Btn>
        {waiting && <div class="hint center mt">{t('phone_waiting')}</div>}
      </div>
    </Screen>
  );
}

export function NotTelegram(props: { bot?: string }) {
  return (
    <div class="splash">
      <div>
        <div class="logo">🚕</div>
        <div class="title">Kegeyli Taksi</div>
        <p class="hint">{t('err_unauthorized')}</p>
        {props.bot && (
          <a class="btn primary" href={`https://t.me/${props.bot}`}>
            Telegram
          </a>
        )}
      </div>
    </div>
  );
}
