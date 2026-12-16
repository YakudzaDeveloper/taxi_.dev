# Kalitlar, deploy va har daqiqalik eslatmalar

## Kerakli 3 ta kalit
1. **Telegram bot tokeni** — @BotFather → `/newbot` → nom → username (`..._bot`) → `7712345678:AAH...` ko'rinishidagi qator.
2. **Admin Telegram ID** — @userinfobot → Start → `Id: 123456789`. Dispetcher bo'lsa — uni ilova ichida «Dispetcherlar» bo'limidan qo'shasiz.
3. **Neon Postgres manzili** — neon.tech → Sign up (Google) → Project name `kegeyli-taksi`, Region **AWS Europe Central 1 (Frankfurt)** →
   **Connect** → «Connection pooling» yoqilgan → `postgresql://...-pooler...neon.tech/neondb?sslmode=require` qatorini nusxalash.

Vercel tokeni kerak emas — akkaunt sessiyaga ulangan.

## cron-job.org (bepul) — har daqiqalik eslatmalar uchun
Vercel'ning bepul tarifida Cron kuniga faqat 1 marta ishlaydi. Jo'nashdan 30 va 10 daqiqa oldingi eslatmalar,
«haydovchi topilmadi» xabari aniq vaqtda kelishi uchun quyidagini bir marta sozlang (3 daqiqa):

1. **cron-job.org** saytini oching → **Sign up** (bepul) → emailni tasdiqlang.
2. **Dashboard** → **CREATE CRONJOB** tugmasini bosing.
3. **Title:** `Kegeyli Taksi`
4. **URL:** men deploydan keyin beradigan manzil, masalan:
   `https://kegeyli-taksi.vercel.app/api/cron?key=MAXFIY_KALIT`
5. **Execution schedule:** **Every 1 minute(s)** ni tanlang.
6. **CREATE** ni bosing. Tamom.

Tekshirish: cron-job.org'da «Last execution» yonida **200 OK** yozuvi chiqishi kerak.

> cron-job.org sozlanmasa ham ilova ishlaydi: har bir foydalanuvchi harakatida tekshiruv o'tadi
> va kuniga bir marta Vercel Cron ishlaydi. Lekin tunda hech kim ilovani ochmasa, eslatma kechikishi mumkin.

## Keyinchalik yangi mijoz (boshqa park) uchun nusxa
1. Yangi bot (BotFather), yangi Neon loyiha, egasining Telegram ID si.
2. Vercel'da yangi loyiha nomi (masalan `chimboy-taksi`) va o'sha 5 ta muhit o'zgaruvchisi.
3. Deploy → `/api/setup?key=...` → admin paneldan park nomi, dispetcher telefoni, mahallalar va narxlarni o'zgartirish.
