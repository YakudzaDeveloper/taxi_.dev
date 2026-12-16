# Kegeyli Taksi — loyiha haqida (CLAUDE.md)

Telegram Mini App + Telegram bot + ilova ichidagi admin panel. Kegeyli tumani (Qoraqalpog'iston) uchun
tuman ichidagi taksi va shaharlararo «odam yig'ish» reyslari. Har bir mijozga (taksi parki egasiga)
alohida nusxa beriladi: o'z boti, o'z bazasi, o'z Vercel loyihasi.

## Loyiha nomi va manzil
- Vercel loyiha nomi: `kegeyli-taksi` → `https://kegeylitaksi.vercel.app` (`kegeyli-taksi.vercel.app` nomi band bo‘lgani uchun)
- Funksiya hududi: `fra1` (Frankfurt) — Neon bazasi ham Frankfurtda bo'lishi kerak.
- Bot: @kegeyli_taksi_bot. Ega (ADMIN_IDS): 8713362650.
- Baza: Vercel → Storage → Neon `kegeyli-taksi-db` (bepul tarif, fra1). `DATABASE_URL` Vercel tomonidan avtomatik qo'yilgan.
- Vercel loyihasi GitHub'ga ULANMAGAN (avtomatik deploy yo'q) — deploy faqat CLI orqali (pastda).
  Vercel'dagi alohida `taxi_.dev` loyihasi bu ilovaga aloqasi yo'q (bo'sh `main` shoxini yig'adi).

## Texnologiyalar
- Ilova (frontend): Preact + Vite (TypeScript), yengil: asosiy JS ~37 KB (gzip). `src/`
- Server: bitta Vercel funksiyasi `api/index.ts` → Hono router `server/app.ts`. `vercel.json` hamma `/api/*` ni shu funksiyaga yo'naltiradi.
- Baza: Postgres (Neon). Jadvallar birinchi so'rovda avtomatik yaratiladi (`server/schema.ts`), boshlang'ich ma'lumotlar `server/seed.ts`, namunaviy ma'lumotlar `server/demo.ts`.
- Bot: webhook `/api/bot` (maxfiy kalit sarlavhasi bilan). Botni sozlash: `/api/setup?key=CRON_SECRET`.
- Davriy ishlar: `/api/cron` (eslatmalar, vaqti o'tgan buyurtmalar, vznos). Vercel Hobby'da Cron kuniga 1 marta
  (`vercel.json → crons`, 04:00 UTC = 09:00 Toshkent). Har daqiqalik ishlar uchun cron-job.org `/api/cron?key=CRON_SECRET`
  ni har daqiqada chaqiradi. Bundan tashqari, har bir API so'rovi 50 soniyada bir marta tekshiruvni ishga tushiradi (`server/tick.ts`).

## Muhit o'zgaruvchilari (Vercel → Settings → Environment Variables)
| Nomi | Nima | Majburiy |
|---|---|---|
| `BOT_TOKEN` | BotFather bergan token | ha |
| `DATABASE_URL` | Neon Postgres manzili (pooled) | ha |
| `ADMIN_IDS` | Ega(lar)ning Telegram ID si, vergul bilan | ha |
| `APP_URL` | `https://kegeylitaksi.vercel.app` | ha |
| `CRON_SECRET` | tasodifiy uzun satr (cron va setup uchun) | ha |
| `TELEGRAM_MOCK` | `1` — faqat mahalliy test (Telegram'ga yubormaydi) | yo'q |

## Deploy tartibi
```bash
npm install
npm run typecheck
npm run build
npx vercel link --yes --project kegeyli-taksi
npx vercel env add BOT_TOKEN production   # va boshqalar
npx vercel deploy --prod --yes --token "$VERCEL_TOKEN"
curl "https://kegeylitaksi.vercel.app/api/setup?key=$CRON_SECRET"   # webhook, menyu tugmasi, tavsif
```
Deploydan keyin test: `BASE=https://kegeylitaksi.vercel.app BOT_TOKEN=... ADMIN_ID=... npx tsx scripts/e2e.ts`
(sinov foydalanuvchilari 9800000000xx ID larida yaratiladi va oxirida o'chiriladi; ularga Telegram xabari yuborilmaydi).

## Mahalliy ishga tushirish
```bash
# Postgres kerak (masalan, localhost:5433/taksi)
export DATABASE_URL=postgres://postgres@localhost:5433/taksi BOT_TOKEN=123456:TEST ADMIN_IDS=1001 TELEGRAM_MOCK=1 APP_URL=http://localhost:8787
npm run build && npx tsx scripts/dev-server.ts            # http://localhost:8787
BASE=http://localhost:8787 BOT_TOKEN=123456:TEST ADMIN_ID=1001 MOCK=1 npx tsx scripts/e2e.ts
```

## Narx qoidalari (hammasini admin paneldan o'zgartirish mumkin)
**Tuman ichi**
- Birinchi 2 km — 8 000 so'm, keyin har km — 3 000 so'm (km ulushi bilan hisoblanadi).
- «Gaz yo'q» rejimida: birinchi 2 km — 10 000 so'm, keyin har km — 4 000 so'm.
- Masofa: ikki nuqta orasidagi to'g'ri chiziq × 1,3 (yo'l koeffitsiyenti). Koordinatasiz mahalla uchun narx hisoblanmaydi.
- Narx 500 so'mga yaxlitlanadi (`roundTo`), har doim butun son va «so'm» bilan ko'rsatiladi.
- Kutish: birinchi 3 daqiqa bepul, keyin har boshlangan daqiqa 500 so'm. Haydovchi «Kutish» tugmasi bilan yoqib/o'chiradi.
- Haydovchi 3 daqiqada topilmasa — yo'lovchiga «Qayta qidirish» tugmasi, dispetcherga xabar.

**Shaharlararo** (har yo'nalish uchun alohida, «Yo'nalishlar» bo'limida)
- Kunduzi 05:00–19:00, kechasi 19:00–05:00 — reysning JO'NASH vaqti bo'yicha.
- Kegeyli ↔ Nukus: kunduzi 15 000, kechasi 25 000; «Gaz yo'q»: 20 000 / 30 000 so'm (bir kishi uchun).
- Boshqa yo'nalishlar narxi — taxminiy, admin tuzatadi. Posilka — alohida narx, joy egallamaydi.
- Narx haydovchi kiritmaydi — admin tarifidan avtomatik olinadi. «Gaz yo'q» yoqilsa, ochiq reyslar narxi darhol o'zgaradi;
  yo'lovchi o'tirgan paytdagi narx saqlanadi.
- Mashina to'lganda hamma yo'lovchiga «Mashina to'ldi» xabari. To'lmasdan jo'nash — tasdiq bilan, yo'lovchilarga xabar.
- Har bronga 4 xonali kod. Haydovchi kodni kiritgandagina «O'tirdi». Jo'nashdan 30 va 10 daqiqa oldin eslatma («Boraman»/«Bekor qilaman»).
- «Kelmadi»: jo'nash vaqti (yoki haydovchi «Keldim» bosgan vaqt) + 10 daqiqadan keyin. Joy avtomatik bo'shaydi.
- 3 marta «kelmadi» (yo'lovchi yoki haydovchi) → vaqtincha blok; admin shikoyatni «Hisobga olmaslik» qilsa blokdan chiqadi.
- Bronni jo'nashga 30 daqiqadan kam qolganda bekor qilish «kech bekor qilish» deb hisoblanadi (blok emas, faqat statistika).

**Vznos**
- Haftalik 50 000 so'm, har dushanba (Toshkent) hisoblanadi; yangi haydovchi tasdiqlangan kuni shu hafta uchun hisoblanadi.
- Yakshanba kuni «ertaga vznos» eslatmasi, dushanba kuni qarzdorlarga eslatma. Admin «To'landi» bosadi (naqd).
- Qarzdor haydovchini admin qo'lda bloklaydi (avtomatik blok yo'q).

## Rollar
- Yo'lovchi — hamma. Telefon raqam bot orqali («Raqamni yuborish») olinadi, parol yo'q.
- Haydovchi — ariza (4 ta rasm) → admin tasdiqlaydi. Yoki admin mavjud foydalanuvchini haydovchi qiladi.
- Ega (`ADMIN_IDS`) — hamma narsa. Dispetcher (ega qo'shadi) — telefon buyurtma, haydovchilar, shikoyatlar; narxlarni o'zgartira olmaydi.

## Loyiha tuzilishi
```
api/index.ts            Vercel funksiyasi (hamma /api/*)
server/app.ts           API yo'llari, avtorizatsiya (initData), admin tekshiruvi
server/bot.ts           Telegram webhook: /start, raqam, inline tugmalar; setupBot
server/local.ts         Tuman ichi: narx, tarqatish, holatlar, kutish
server/intercity.ts     Shaharlararo: reys, bron, kod, «kelmadi», eslatmalar
server/fees.ts          Vznos hisobi va eslatmalari
server/stats.ts         Admin raqamlari, grafiklar, haydovchi daromadi
server/admin.ts         Haydovchilar, yo'lovchilar, shikoyatlar, mahalla/yo'nalishlar, e'lon
server/exporter.ts      Excel (exceljs) — fayl bot orqali adminga yuboriladi
server/tick.ts          Davriy ishlar
server/schema.ts seed.ts demo.ts   Baza tuzilishi, boshlang'ich va namunaviy ma'lumotlar
shared/core.ts          Narx, vaqt (Asia/Tashkent), masofa — server va ilova uchun umumiy
shared/i18n/*.ts        TARJIMALAR: kaa (asosiy), uz, ru, en — matnlarni shu yerda tuzating
src/                    Mini App (Preact): screens/, ui.tsx, charts.tsx, styles.css
scripts/e2e.ts          To'liq avtomatik test
docs/                   Egasi, haydovchilar va admin uchun qo'llanmalar
```

## Qoidalar (keyingi ishlar uchun)
- Barcha matnlar faqat `shared/i18n/*.ts` da. Yangi kalit qo'shilsa — 4 tilga ham qo'shiladi (TypeScript tekshiradi).
- Qoraqalpoq matnlari: lotin 2016 alifbosi (á, ó, ú, ı, ń, ǵ), qozoq/o'zbek so'zlari aralashmasin.
- Vaqt hisoblari doim Asia/Tashkent (UTC+5) — `shared/core.ts` dagi funksiyalar bilan.
- Bazaga yangi ustun: `server/schema.ts` oxiriga `alter table ... add column if not exists`, `SCHEMA_VERSION` +1.
- Hobby tarifda 12 tadan ortiq funksiya bo'lmasin — hamma yo'l bitta `api/index.ts` orqali.
