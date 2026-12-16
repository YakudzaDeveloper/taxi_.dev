import type pg from 'pg';
import { DEFAULT_SETTINGS } from '../shared/core.js';
import { addDemo, type Exec } from './demo.js';

// Boshlang'ich mahalla/ovul ro'yxati — OpenStreetMap ma'lumotlari asosida (koordinatalari bilan).
// Admin paneldagi «Mahallalar» bo'limida tahrirlanadi.
export const SEED_PLACES: { name: string; landmark: string; lat: number; lng: number }[] = [
  { name: 'Kegeyli orayı', landmark: 'Hákimlik, oray', lat: 42.77465, lng: 59.61155 },
  { name: 'Kegeyli rayon kasalxanası', landmark: 'Oraylıq emlewxana', lat: 42.77155, lng: 59.61339 },
  { name: '1-mektep', landmark: 'Kegeyli', lat: 42.7753, lng: 59.60542 },
  { name: '5-mektep', landmark: 'Kegeyli', lat: 42.77902, lng: 59.61644 },
  { name: 'Sport mektebi', landmark: 'Kegeyli', lat: 42.77023, lng: 59.60862 },
  { name: 'Xalqabad', landmark: 'Oray', lat: 42.68969, lng: 59.73215 },
  { name: 'Xalqabad kasalxanası', landmark: 'Xalqabad gúzarı', lat: 42.69941, lng: 59.72877 },
  { name: 'Xaja awıl', landmark: '', lat: 42.74943, lng: 59.64924 },
  { name: 'Qandıq', landmark: '28-mektep', lat: 42.75742, lng: 59.63401 },
  { name: 'Jamansha', landmark: 'Xaja awıl', lat: 42.76811, lng: 59.65926 },
  { name: 'Tońmoyın', landmark: 'Xaja awıl', lat: 42.73059, lng: 59.65656 },
  { name: 'Qarasiyraq', landmark: '10-mektep', lat: 42.80171, lng: 59.63331 },
  { name: 'Esim awıl', landmark: '', lat: 42.82128, lng: 59.55388 },
  { name: 'Qarashoq', landmark: '12-mektep', lat: 42.74777, lng: 59.5543 },
  { name: 'Juzimbaǵ', landmark: 'Awıl vrachlıq punkti', lat: 42.62107, lng: 59.68741 },
  { name: 'Qazayaqlı awıl', landmark: 'Juzimbaǵ', lat: 42.62467, lng: 59.67289 },
  { name: 'Jaman awıl', landmark: 'Xalqabad', lat: 42.65845, lng: 59.77532 },
  { name: 'Qıysıq terek', landmark: 'Xalqabad', lat: 42.65866, lng: 59.77749 },
  { name: 'Qayshılı', landmark: 'Xalqabad', lat: 42.70842, lng: 59.8227 },
  { name: 'Mádeniyat (Qayıpdarǵa)', landmark: '38-mektep', lat: 42.74362, lng: 59.87708 },
  { name: 'Nazar awıl', landmark: '', lat: 42.77549, lng: 59.91608 },
];

// Shaharlararo yo'nalishlar. Nukusdan tashqari narxlar TAXMINIY — admin «Yo'nalishlar» bo'limida tuzatadi.
export const SEED_ROUTES = [
  { city: { kaa: 'Nókis', uz: 'Nukus', ru: 'Нукус', en: 'Nukus' }, km: 40, p: [15000, 25000, 20000, 30000], parcel: 10000 },
  { city: { kaa: 'Shımbay', uz: 'Chimboy', ru: 'Чимбай', en: 'Chimbay' }, km: 25, p: [15000, 25000, 20000, 30000], parcel: 10000 },
  { city: { kaa: 'Xojeli', uz: 'Xo‘jayli', ru: 'Ходжейли', en: 'Khojeli' }, km: 55, p: [20000, 30000, 25000, 35000], parcel: 10000 },
  { city: { kaa: 'Taqıyatas', uz: 'Taxiatosh', ru: 'Тахиаташ', en: 'Takhiatash' }, km: 60, p: [20000, 30000, 25000, 35000], parcel: 10000 },
  { city: { kaa: 'Shomanay', uz: 'Shumanay', ru: 'Шуманай', en: 'Shumanay' }, km: 70, p: [25000, 35000, 30000, 40000], parcel: 10000 },
  { city: { kaa: 'Qońırat', uz: 'Qo‘ng‘irot', ru: 'Кунград', en: 'Kungrad' }, km: 140, p: [50000, 60000, 60000, 70000], parcel: 20000 },
  { city: { kaa: 'Beruniy', uz: 'Beruniy', ru: 'Беруни', en: 'Beruniy' }, km: 170, p: [60000, 70000, 70000, 80000], parcel: 20000 },
  { city: { kaa: 'Úrgenish', uz: 'Urganch', ru: 'Ургенч', en: 'Urgench' }, km: 190, p: [70000, 80000, 80000, 90000], parcel: 20000 },
  { city: { kaa: 'Tórtkúl', uz: 'To‘rtko‘l', ru: 'Турткуль', en: 'Turtkul' }, km: 210, p: [70000, 80000, 80000, 90000], parcel: 20000 },
  { city: { kaa: 'Tashkent', uz: 'Toshkent', ru: 'Ташкент', en: 'Tashkent' }, km: 1150, p: [300000, 300000, 350000, 350000], parcel: 50000 },
];

export async function seedIfEmpty(pool: pg.Pool): Promise<void> {
  const exec: Exec = async (text, params = []) => (await pool.query(text, params as any[])).rows;

  await exec(`insert into kv(k, v) values ('settings', $1::jsonb) on conflict (k) do nothing`, [JSON.stringify(DEFAULT_SETTINGS)]);

  const places = await exec(`select count(*)::int as n from places`);
  if (places[0].n === 0) {
    let i = 0;
    for (const p of SEED_PLACES) {
      await exec(`insert into places(name, landmark, lat, lng, sort) values ($1,$2,$3,$4,$5)`, [p.name, p.landmark, p.lat, p.lng, i++]);
    }
  }

  const routes = await exec(`select count(*)::int as n from routes`);
  if (routes[0].n === 0) {
    let i = 0;
    for (const r of SEED_ROUTES) {
      await exec(
        `insert into routes(city, km, price_day, price_night, price_day_nogas, price_night_nogas, parcel_price, sort)
         values ($1::jsonb,$2,$3,$4,$5,$6,$7,$8)`,
        [JSON.stringify(r.city), r.km, r.p[0], r.p[1], r.p[2], r.p[3], r.parcel, i++],
      );
    }
  }

  // Namunaviy ma'lumotlar faqat birinchi marta qo'shiladi
  const seeded = await exec(`select v from kv where k = 'demo_seeded'`);
  if (!seeded.length) {
    await addDemo(exec);
    await exec(`insert into kv(k, v) values ('demo_seeded', 'true'::jsonb) on conflict (k) do nothing`);
  }
}
