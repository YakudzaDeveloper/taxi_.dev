// Telegram Bot API bilan ishlash
import { env } from './env.js';

/** Demo va test foydalanuvchilar (haqiqiy Telegram akkaunti yo'q) — ularga xabar yuborilmaydi. */
export function isFakeId(id: number | null | undefined): boolean {
  return !id || id >= 900000000000;
}

export const outbox: { method: string; params: any }[] = [];

export async function callApi<T = any>(method: string, params: Record<string, unknown> = {}): Promise<T | null> {
  if (env.mockTelegram) {
    outbox.push({ method, params });
    if (outbox.length > 2000) outbox.splice(0, outbox.length - 2000);
    return { message_id: outbox.length, ok: true } as any;
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${env.botToken}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(8000),
    });
    const data: any = await res.json().catch(() => null);
    if (!data?.ok) {
      // 403 = foydalanuvchi botni bloklagan; 400 "message is not modified" — oddiy holat
      const d = String(data?.description || res.status);
      if (!/not modified|bot was blocked|chat not found|user is deactivated/i.test(d)) console.warn(`tg ${method} failed: ${d}`);
      return null;
    }
    return data.result as T;
  } catch (e: any) {
    console.warn(`tg ${method} error: ${e?.message}`);
    return null;
  }
}

export interface Btn {
  text: string;
  callback_data?: string;
  url?: string;
  web_app?: { url: string };
}
export type Keyboard = Btn[][];

export async function sendMessage(
  chatId: number,
  text: string,
  opts: { keyboard?: Keyboard; replyKeyboard?: any; silent?: boolean } = {},
): Promise<number | null> {
  if (isFakeId(chatId)) {
    if (env.mockTelegram) outbox.push({ method: 'sendMessage', params: { chat_id: chatId, text, fake: true } });
    return null;
  }
  const params: Record<string, unknown> = {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    disable_notification: !!opts.silent,
  };
  if (opts.keyboard) params.reply_markup = { inline_keyboard: opts.keyboard };
  else if (opts.replyKeyboard) params.reply_markup = opts.replyKeyboard;
  const r = await callApi<{ message_id: number }>('sendMessage', params);
  return r?.message_id ?? null;
}

export async function editMessage(chatId: number, messageId: number, text: string, keyboard?: Keyboard): Promise<void> {
  if (isFakeId(chatId) || !messageId) return;
  await callApi('editMessageText', {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    reply_markup: keyboard ? { inline_keyboard: keyboard } : undefined,
  });
}

export async function answerCallback(id: string, text?: string, alert = false): Promise<void> {
  await callApi('answerCallbackQuery', { callback_query_id: id, text, show_alert: alert });
}

export async function sendDocument(chatId: number, data: Uint8Array, filename: string, caption?: string): Promise<boolean> {
  if (isFakeId(chatId)) return false;
  if (env.mockTelegram) {
    outbox.push({ method: 'sendDocument', params: { chat_id: chatId, filename, size: data.length, caption } });
    return true;
  }
  const form = new FormData();
  form.append('chat_id', String(chatId));
  if (caption) form.append('caption', caption);
  form.append('document', new Blob([new Uint8Array(data)]), filename);
  try {
    const res = await fetch(`https://api.telegram.org/bot${env.botToken}/sendDocument`, { method: 'POST', body: form, signal: AbortSignal.timeout(20000) });
    const j: any = await res.json();
    if (!j.ok) console.warn('sendDocument failed', j.description);
    return !!j.ok;
  } catch (e: any) {
    console.warn('sendDocument error', e?.message);
    return false;
  }
}

/** HTML uchun xavfsiz matn */
export function esc(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
