import crypto from 'node:crypto';

function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var ${name}`);
  return v;
}

export const env = {
  get botToken(): string {
    return req('BOT_TOKEN');
  },
  get databaseUrl(): string {
    return req('DATABASE_URL');
  },
  /** Egalar (to'liq huquqli adminlar) — vergul bilan ajratilgan Telegram ID lar */
  get ownerIds(): number[] {
    return (process.env.ADMIN_IDS || '')
      .split(/[,\s]+/)
      .map((x) => Number(x.trim()))
      .filter((x) => Number.isFinite(x) && x > 0);
  },
  /** Ilova manzili (https://xxx.vercel.app) */
  get appUrl(): string {
    const u = process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '');
    return u.replace(/\/$/, '');
  },
  /** Cron va setup uchun maxfiy kalit */
  get cronSecret(): string {
    return process.env.CRON_SECRET || crypto.createHash('sha256').update(`cron:${this.botToken}`).digest('hex').slice(0, 40);
  },
  /** Telegram webhook maxfiy kaliti (tokendan hosil qilinadi) */
  get webhookSecret(): string {
    return crypto.createHash('sha256').update(`webhook:${this.botToken}`).digest('hex').slice(0, 48);
  },
  /** Test rejimi: Telegram'ga haqiqatda yubormaydi, faqat logga yozadi */
  get mockTelegram(): boolean {
    return process.env.TELEGRAM_MOCK === '1';
  },
};
