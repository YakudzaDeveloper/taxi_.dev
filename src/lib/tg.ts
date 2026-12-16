// Telegram WebApp bilan ishlash (tugmalar, tebranish, kontakt, joylashuv, mavzu)
/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    Telegram?: { WebApp?: any };
  }
}

export const tg: any = typeof window !== 'undefined' ? window.Telegram?.WebApp : undefined;

export function initData(): string {
  return tg?.initData || '';
}

export function setupTelegram() {
  if (!tg) return;
  try {
    tg.ready();
    tg.expand();
    tg.disableVerticalSwipes?.();
    applyTheme();
    tg.onEvent?.('themeChanged', applyTheme);
  } catch {
    /* ignore */
  }
}

export function applyTheme() {
  const dark = tg?.colorScheme === 'dark' || (!tg && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  try {
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
    if (tg?.setHeaderColor && tg.themeParams?.secondary_bg_color) tg.setHeaderColor('secondary_bg_color');
    else if (tg?.setHeaderColor && bg.startsWith('#')) tg.setHeaderColor(bg);
    tg?.setBackgroundColor?.('secondary_bg_color');
  } catch {
    /* ignore */
  }
}

export function haptic(kind: 'light' | 'medium' | 'success' | 'error' | 'warning' = 'light') {
  try {
    if (kind === 'success' || kind === 'error' || kind === 'warning') tg?.HapticFeedback?.notificationOccurred(kind);
    else tg?.HapticFeedback?.impactOccurred(kind);
  } catch {
    /* ignore */
  }
}

let backHandler: (() => void) | null = null;
export function setBackButton(handler: (() => void) | null) {
  if (!tg?.BackButton) return;
  if (backHandler) tg.BackButton.offClick(backHandler);
  backHandler = handler;
  if (handler) {
    tg.BackButton.onClick(handler);
    tg.BackButton.show();
  } else {
    tg.BackButton.hide();
  }
}

export function confirmDialog(text: string): Promise<boolean> {
  return new Promise((resolve) => {
    if (tg?.showConfirm && tg.isVersionAtLeast?.('6.2')) {
      try {
        tg.showConfirm(text, (ok: boolean) => resolve(!!ok));
        return;
      } catch {
        /* fall through */
      }
    }
    resolve(window.confirm(text));
  });
}

export function alertDialog(text: string): Promise<void> {
  return new Promise((resolve) => {
    if (tg?.showAlert && tg.isVersionAtLeast?.('6.2')) {
      try {
        tg.showAlert(text, () => resolve());
        return;
      } catch {
        /* fall through */
      }
    }
    window.alert(text);
    resolve();
  });
}

/** Telefon raqamini so'rash. Imzolangan javobni qaytaradi (server tekshiradi). */
export function requestContact(): Promise<{ ok: boolean; response?: string }> {
  return new Promise((resolve) => {
    if (!tg?.requestContact) return resolve({ ok: false });
    try {
      tg.requestContact((ok: boolean, res: any) => resolve({ ok: !!ok, response: res?.response }));
    } catch {
      resolve({ ok: false });
    }
  });
}

/** Joylashuvni olish: avval Telegram LocationManager, keyin brauzer geolokatsiyasi. */
export function getLocation(): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    const done = (v: { lat: number; lng: number } | null) => resolve(v);
    const browser = () => {
      if (!navigator.geolocation) return done(null);
      navigator.geolocation.getCurrentPosition(
        (p) => done({ lat: p.coords.latitude, lng: p.coords.longitude }),
        () => done(null),
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
      );
    };
    const lm = tg?.LocationManager;
    if (lm && tg.isVersionAtLeast?.('8.0')) {
      try {
        lm.init(() => {
          if (!lm.isLocationAvailable) return browser();
          lm.getLocation((loc: any) => {
            if (loc) done({ lat: loc.latitude, lng: loc.longitude });
            else if (!lm.isAccessGranted && lm.isAccessRequested) {
              lm.openSettings?.();
              done(null);
            } else browser();
          });
        });
        return;
      } catch {
        /* fall through */
      }
    }
    browser();
  });
}

export function openLink(url: string) {
  try {
    if (tg?.openLink) return tg.openLink(url);
  } catch {
    /* ignore */
  }
  window.open(url, '_blank');
}

export function mapLink(lat: number, lng: number) {
  return `https://maps.google.com/?q=${lat},${lng}`;
}
