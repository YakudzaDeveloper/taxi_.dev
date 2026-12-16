// Umumiy qoidalar: narx, vaqt (Asia/Tashkent), masofa. Server ham, ilova ham shu faylni ishlatadi.
import type { I18nName } from './i18n/index.js';

export const TZ = 'Asia/Tashkent';
export const TZ_OFFSET_MIN = 5 * 60; // Toshkentda yozgi vaqt yo'q: doim UTC+5

export interface Settings {
  parkName: string;
  dispatcherPhone: string;
  homeName: I18nName; // tuman markazi nomi (Kegeyli)
  gasOff: boolean;
  local: {
    baseKm: number; // dastlabki masofa (2 km)
    base: number; // dastlabki masofa narxi (8 000)
    perKm: number; // keyingi har km (3 000)
    nogasBase: number; // «Gaz yo'q» rejimida
    nogasPerKm: number;
    waitPerMin: number; // kutishning har daqiqasi
    waitFreeMin: number; // bepul kutish daqiqalari
    roadCoef: number; // to'g'ri chiziq → yo'l masofasi koeffitsiyenti
  };
  roundTo: number; // narx shu songa yaxlitlanadi (500)
  dayStartHour: number; // 5  → 05:00 dan kunduzgi narx
  nightStartHour: number; // 19 → 19:00 dan tungi narx
  weeklyFee: number; // 50 000
  noShowLimit: number; // 3 marta «kelmadi» → blok
  noShowWaitMin: number; // yo'lovchini kutish, daqiqa
  freeCancelMin: number; // shundan kam qolganda bekor qilish «kech» hisoblanadi
  orderTimeoutMin: number; // haydovchi topilmasa necha daqiqada xabar
  defaultSeats: number;
}

export const DEFAULT_SETTINGS: Settings = {
  parkName: 'Kegeyli Taksi',
  dispatcherPhone: '',
  homeName: { kaa: 'Kegeyli', uz: 'Kegeyli', ru: 'Кегейли', en: 'Kegeyli' },
  gasOff: false,
  local: {
    baseKm: 2,
    base: 8000,
    perKm: 3000,
    nogasBase: 10000,
    nogasPerKm: 4000,
    waitPerMin: 500,
    waitFreeMin: 3,
    roadCoef: 1.3,
  },
  roundTo: 500,
  dayStartHour: 5,
  nightStartHour: 19,
  weeklyFee: 50000,
  noShowLimit: 3,
  noShowWaitMin: 10,
  freeCancelMin: 30,
  orderTimeoutMin: 3,
  defaultSeats: 4,
};

export function mergeSettings(saved: Partial<Settings> | null | undefined): Settings {
  const s = saved || {};
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    homeName: { ...DEFAULT_SETTINGS.homeName, ...(s.homeName || {}) },
    local: { ...DEFAULT_SETTINGS.local, ...(s.local || {}) },
  };
}

export interface RoutePrices {
  price_day: number;
  price_night: number;
  price_day_nogas: number;
  price_night_nogas: number;
  parcel_price: number;
}

// ——— Yaxlitlash va pul ko'rinishi ———
export function roundPrice(n: number, step = 500): number {
  if (!isFinite(n) || n <= 0) return 0;
  const s = step > 0 ? step : 1;
  return Math.round(Math.round(n) / s) * s;
}

/** 14000 → "14 000 so'm" */
export function money(n: number | null | undefined, currency: string): string {
  const v = Math.round(Number(n) || 0);
  const sign = v < 0 ? '−' : '';
  const digits = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${sign}${digits} ${currency}`;
}

// ——— Masofa ———
export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Yo'l masofasi (taxminiy): to'g'ri chiziq × koeffitsiyent, 0.1 km aniqlikda. */
export function roadKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }, s: Settings): number {
  return Math.round(haversineKm(a, b) * s.local.roadCoef * 10) / 10;
}

/** Tuman ichidagi narx: dastlabki km uchun base, keyin har km perKm. */
export function localPrice(distanceKm: number, s: Settings): number {
  const base = s.gasOff ? s.local.nogasBase : s.local.base;
  const perKm = s.gasOff ? s.local.nogasPerKm : s.local.perKm;
  const extra = Math.max(0, distanceKm - s.local.baseKm);
  return roundPrice(base + extra * perKm, s.roundTo);
}

/** Kutish narxi: bepul daqiqalardan keyin har boshlangan daqiqa uchun. */
export function waitPrice(waitSeconds: number, s: Settings): number {
  const minutes = Math.ceil(Math.max(0, waitSeconds) / 60);
  const paid = Math.max(0, minutes - s.local.waitFreeMin);
  return paid * s.local.waitPerMin;
}

// ——— Vaqt (Toshkent) ———
export interface TzParts {
  y: number;
  m: number; // 1..12
  d: number;
  h: number;
  min: number;
  dow: number; // 0=yakshanba … 6=shanba
}

export function tzParts(date: Date | string | number): TzParts {
  const t = new Date(date).getTime() + TZ_OFFSET_MIN * 60000;
  const u = new Date(t);
  return { y: u.getUTCFullYear(), m: u.getUTCMonth() + 1, d: u.getUTCDate(), h: u.getUTCHours(), min: u.getUTCMinutes(), dow: u.getUTCDay() };
}

/** Toshkent vaqtidagi sana+soatdan haqiqiy vaqt (UTC) yasaydi. */
export function fromTz(y: number, m: number, d: number, h = 0, min = 0): Date {
  return new Date(Date.UTC(y, m - 1, d, h, min) - TZ_OFFSET_MIN * 60000);
}

export function isNight(date: Date | string | number, s: Settings): boolean {
  const h = tzParts(date).h;
  const day = s.dayStartHour;
  const night = s.nightStartHour;
  // Kunduz: [day, night). Qolgani — tun.
  return !(h >= day && h < night);
}

export function tripSeatPrice(r: RoutePrices, departAt: Date | string | number, s: Settings): number {
  const night = isNight(departAt, s);
  if (s.gasOff) return night ? r.price_night_nogas : r.price_day_nogas;
  return night ? r.price_night : r.price_day;
}

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function hhmm(date: Date | string | number): string {
  const p = tzParts(date);
  return `${pad2(p.h)}:${pad2(p.min)}`;
}

export function ddmm(date: Date | string | number): string {
  const p = tzParts(date);
  return `${pad2(p.d)}.${pad2(p.m)}`;
}

/** Toshkent bo'yicha bugungi kun boshlanishi. */
export function tzDayStart(date: Date | string | number = Date.now()): Date {
  const p = tzParts(date);
  return fromTz(p.y, p.m, p.d);
}

/** Keyingi dushanba (vznos kuni) — Toshkent bo'yicha. */
export function nextMonday(date: Date | string | number = Date.now()): Date {
  const p = tzParts(date);
  const add = ((8 - p.dow) % 7) || 7;
  const start = fromTz(p.y, p.m, p.d);
  return new Date(start.getTime() + add * 86400000);
}

/** Shu haftaning dushanbasi (YYYY-MM-DD, Toshkent). */
export function weekStartISO(date: Date | string | number = Date.now()): string {
  const p = tzParts(date);
  const back = (p.dow + 6) % 7;
  const start = new Date(fromTz(p.y, p.m, p.d).getTime() - back * 86400000);
  const q = tzParts(start);
  return `${q.y}-${pad2(q.m)}-${pad2(q.d)}`;
}

/** 4 xonali kod */
export function randomCode(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

/** Telefonni chiroyli ko'rsatish: +998 90 123 45 67 */
export function prettyPhone(p: string | null | undefined): string {
  if (!p) return '';
  const d = p.replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('998')) {
    return `+998 ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8, 10)} ${d.slice(10)}`;
  }
  return p.startsWith('+') ? p : `+${d}`;
}

export function telHref(p: string | null | undefined): string {
  const d = (p || '').replace(/\D/g, '');
  return d ? `tel:+${d}` : '';
}

/** "42.77, 59.61" yoki Google Maps havolasidan koordinata ajratadi. */
export function parseCoords(text: string): { lat: number; lng: number } | null {
  if (!text) return null;
  const at = text.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  const q = text.match(/[?&](?:q|query|ll)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/);
  const plain = text.match(/(-?\d{1,3}\.\d+)\s*[,; ]\s*(-?\d{1,3}\.\d+)/);
  const m = at || q || plain;
  if (!m) return null;
  const lat = parseFloat(m[1]);
  const lng = parseFloat(m[2]);
  if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}
