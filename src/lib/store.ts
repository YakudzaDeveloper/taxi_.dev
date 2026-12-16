// Kichik global holat: foydalanuvchi ma'lumoti, katalog, oflayn holati, toast
import { useEffect, useState } from 'preact/hooks';

type Listener = () => void;
const listeners = new Set<Listener>();
function emit() {
  listeners.forEach((l) => l());
}

export interface Me {
  user: { id: number; name: string; first_name: string; phone: string | null; lang: string | null; blocked: boolean; blocked_reason: string | null; rating: number | null };
  driver: any | null;
  role: { admin: boolean; owner: boolean };
  settings: any;
  active: { order: any | null; bookings: any[] };
  bot: string;
}

export interface Catalog {
  places: { id: number; name: string; landmark: string; lat: number | null; lng: number | null }[];
  routes: any[];
}

export const state = {
  me: null as Me | null,
  catalog: null as Catalog | null,
  offline: false,
  toast: '' as string,
  version: 0,
};

export function setMe(me: Me) {
  state.me = me;
  state.version++;
  emit();
}
export function setCatalog(c: Catalog) {
  state.catalog = c;
  emit();
}
export function setOffline(v: boolean) {
  if (state.offline !== v) {
    state.offline = v;
    emit();
  }
}

let toastTimer: any;
export function toast(text: string) {
  state.toast = text;
  emit();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    state.toast = '';
    emit();
  }, 2600);
}

export function useStore() {
  const [, set] = useState(0);
  useEffect(() => {
    const l = () => set((x) => x + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return state;
}
