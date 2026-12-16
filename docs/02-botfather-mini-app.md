# Botni Mini App sifatida ulash (BotFather) — qadamma-qadam

> Deploydan keyin men botning **menyu tugmasini** va **webhookni** avtomatik sozlab qo'yaman
> (chat pastidagi «🚕 Taksi» tugmasi). Quyidagi qadamlar esa botga **to'liq Mini App** sifatida
> ro'yxatdan o'tish uchun: shunda `t.me/BOT/taksi` ko'rinishidagi havola paydo bo'ladi va uni
> reklamada, Instagramda, e'lonlarda tarqatish mumkin.

Ilova manzili: **https://kegeyli-taksi.vercel.app** (men deploydan keyin aniq manzilni yozaman).

## 1. Menyu tugmasini tekshirish (ixtiyoriy)
1. Telegram'da **@BotFather** ni oching.
2. `/mybots` deb yozing → o'z botingizni bosing.
3. **Bot Settings** → **Menu Button** ni bosing.
4. U yerda `https://kegeyli-taksi.vercel.app` turgan bo'lishi kerak. Agar yo'q bo'lsa:
   - **Configure menu button** (yoki «Edit menu button URL») ni bosing,
   - manzilni yuboring: `https://kegeyli-taksi.vercel.app`
   - tugma nomini yuboring: `🚕 Taksi`

## 2. Mini App yaratish (havola uchun)
1. @BotFather ga `/newapp` deb yozing.
2. Botingizni tanlang (ro'yxatdan bosing).
3. **Title** (nomi) so'raladi → `Kegeyli Taksi` deb yozing.
4. **Description** (tavsif) so'raladi → masalan:
   `Rayon ishinde hám qalalar aralıq taksi. Nókis, Shımbay hám basqa qalalarǵa.`
5. **Photo** so'raladi → 640×360 o'lchamdagi rasm yuboring (logotip yoki taksi surati).
   Rasm bo'lmasa, istalgan chiroyli taksi rasmini yuboring — keyin almashtirsa bo'ladi.
6. **GIF** so'raladi → `/empty` deb yozing (kerak emas).
7. **Web App URL** so'raladi → `https://kegeyli-taksi.vercel.app` ni yuboring.
8. **Short name** so'raladi → `taksi` deb yozing (faqat lotin harflari).
9. BotFather havolani beradi: `https://t.me/BOTINGIZ_NOMI/taksi` — shu havolani tarqating.

## 3. Bot rasmi va nomi (ixtiyoriy, lekin tavsiya qilinadi)
1. `/mybots` → bot → **Edit Bot** → **Edit Botpic** → logotip rasmini yuboring.
2. **Edit Name** → `Kegeyli Taksi`.
3. Bot tavsifini men avtomatik qo'ydim (4 tilda). O'zgartirmoqchi bo'lsangiz: **Edit Description**.

## 4. Tekshirish
1. Botingizni oching → **Start** bosing.
2. «📱 Nomerdi jiberiw» tugmasi chiqadi → bosing → «Jiberiw» (Отправить).
3. Pastdagi **🚕 Taksi** tugmasini bosing — ilova ochiladi, til tanlaysiz.
4. Siz admin bo'lsangiz, bosh sahifada **«Admin panel»** qatori ko'rinadi.

## Muammo bo'lsa
- **Tugma bosilganda oq ekran** — internetni tekshiring, ilovani yopib qayta oching.
- **«Ilovanı Telegram arqalı ashıń»** — ilova brauzerda ochilgan. Faqat bot ichidagi tugma orqali oching.
- **Admin panel ko'rinmayapti** — Vercel'dagi `ADMIN_IDS` ga sizning ID raqamingiz to'g'ri yozilganini tekshiring (@userinfobot).
