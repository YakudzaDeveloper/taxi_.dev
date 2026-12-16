// Telegram webhook: /start, telefon raqam, inline tugmalar
import { q, q1 } from './db.js';
import { AppError } from './errors.js';
import { t, langOf, type Lang } from './i18n.js';
import { answerCallback, callApi, editMessage, esc, sendMessage } from './tg.js';
import { getSettings } from './settings.js';
import { env } from './env.js';
import { acceptOrder, retryOrder } from './local.js';
import { complainDriver, confirmGoing, passengerCancelBooking } from './intercity.js';
import { rate } from './ratings.js';
import { setDriverStatus } from './admin.js';
import { isDispatcher, isOwner, openAppBtn, phoneText, upsertTgUser } from './users.js';
import { isLang } from '../shared/i18n/index.js';

function guessLang(code?: string): Lang {
  if (code === 'ru') return 'ru';
  if (code === 'uz') return 'uz';
  if (code === 'en') return 'en';
  return 'kaa';
}

export function normalizePhone(p: string): string {
  let d = String(p || '').replace(/\D/g, '');
  if (d.length === 9) d = `998${d}`;
  return d;
}

export async function savePhone(userId: number, phone: string) {
  await q(`update users set phone = $2 where id = $1`, [userId, normalizePhone(phone)]);
}

async function welcome(chatId: number, L: Lang, hasPhone: boolean) {
  const s = await getSettings();
  await sendMessage(chatId, t(L, 'bot_welcome', { park: esc(s.parkName) }), {
    keyboard: [[{ text: t(L, 'bot_open_app'), web_app: { url: `${env.appUrl}/` } }]],
  });
  if (!hasPhone) {
    await sendMessage(chatId, t(L, 'bot_need_phone'), {
      replyKeyboard: { keyboard: [[{ text: t(L, 'bot_send_phone'), request_contact: true }]], resize_keyboard: true, one_time_keyboard: true },
    });
  }
}

export async function handleUpdate(update: any): Promise<void> {
  if (update.message) return handleMessage(update.message);
  if (update.callback_query) return handleCallback(update.callback_query);
}

async function handleMessage(m: any) {
  const from = m.from;
  if (!from || m.chat?.type !== 'private') return;
  const user = await upsertTgUser(from);
  const L: Lang = isLang(user.lang) ? user.lang : guessLang(from.language_code);

  if (m.contact) {
    // Faqat o'z raqamini qabul qilamiz
    if (m.contact.user_id === from.id && m.contact.phone_number) {
      await savePhone(from.id, m.contact.phone_number);
      await sendMessage(from.id, t(L, 'bot_phone_saved'), { replyKeyboard: { remove_keyboard: true } });
      await sendMessage(from.id, t(L, 'bot_open_app'), { keyboard: [[{ text: t(L, 'bot_open_app'), web_app: { url: `${env.appUrl}/` } }]] });
    }
    return;
  }

  const text: string = m.text || '';
  if (text.startsWith('/start')) {
    await welcome(from.id, L, !!user.phone);
    return;
  }
  if (text.startsWith('/admin') && (isOwner(from.id) || (await isDispatcher(from.id)))) {
    await sendMessage(from.id, t(L, 'adm_title'), { keyboard: [[openAppBtn(L, '/admin', t(L, 'adm_title'))]] });
    return;
  }
  const s = await getSettings();
  await sendMessage(from.id, t(L, 'bot_help', { phone: phoneText(s.dispatcherPhone) }), {
    keyboard: [[{ text: t(L, 'bot_open_app'), web_app: { url: `${env.appUrl}/` } }]],
  });
}

async function handleCallback(cb: any) {
  const from = cb.from;
  const data: string = cb.data || '';
  const user = await upsertTgUser(from);
  const L = langOf(user);
  const chatId = cb.message?.chat?.id;
  const msgId = cb.message?.message_id;
  const [cmd, a, b, c] = data.split(':');
  const appendDone = async (extra: string) => {
    if (chatId && msgId) {
      const old = esc(cb.message?.text || '');
      await editMessage(chatId, msgId, `${old}\n\n${extra}`);
    }
  };
  try {
    switch (cmd) {
      case 'acc': {
        const o = await acceptOrder(from.id, Number(a));
        await answerCallback(cb.id, t(L, 'bot_done'));
        if (chatId && msgId) await editMessage(chatId, msgId, `${esc(cb.message?.text || '')}\n\n✅ ${t(L, 'order_title', { id: o.id })}`, [[openAppBtn(L, `/driver/order/${o.id}`)]]);
        return;
      }
      case 'rate': {
        const r = await rate(from.id, a, Number(b), Number(c));
        await answerCallback(cb.id, t(L, 'bot_rate_thanks', { stars: r.stars }));
        await appendDone(t(L, 'bot_rate_thanks', { stars: '⭐'.repeat(r.stars) }));
        return;
      }
      case 'go': {
        await confirmGoing(from.id, Number(a));
        await answerCallback(cb.id, t(L, 'bot_going_ok'));
        await appendDone(t(L, 'bot_going_ok'));
        return;
      }
      case 'bc': {
        await passengerCancelBooking(from.id, Number(a));
        await answerCallback(cb.id, t(L, 'bot_cancel_ok'));
        await appendDone(t(L, 'bot_cancel_ok'));
        return;
      }
      case 'retry': {
        await retryOrder(from.id, Number(a));
        await answerCallback(cb.id, t(L, 'st_searching'));
        await appendDone(`🔄 ${t(L, 'st_searching')}…`);
        return;
      }
      case 'cmp': {
        await complainDriver(from.id, Number(a));
        await answerCallback(cb.id, t(L, 'complain_sent'), true);
        await appendDone(t(L, 'complain_sent'));
        return;
      }
      case 'dapp':
      case 'drej': {
        if (!isOwner(from.id) && !(await isDispatcher(from.id))) {
          await answerCallback(cb.id, t(L, 'err_forbidden'), true);
          return;
        }
        await setDriverStatus(Number(a), cmd === 'dapp' ? 'approve' : 'reject');
        await answerCallback(cb.id, t(L, 'bot_done'));
        await appendDone(cmd === 'dapp' ? t(L, 'approve') : t(L, 'reject'));
        return;
      }
      default:
        await answerCallback(cb.id);
    }
  } catch (e: any) {
    if (e instanceof AppError) {
      await answerCallback(cb.id, t(L, e.key), true);
      if (cmd === 'acc' && e.key === 'order_taken' && chatId && msgId) {
        await editMessage(chatId, msgId, t(L, 'bot_order_taken', { id: a }));
      }
    } else {
      console.error('callback error', e);
      await answerCallback(cb.id, t(L, 'error_generic'), true);
    }
  }
}

/** Botni sozlash: webhook, menyu tugmasi, buyruqlar, tavsif. */
export async function setupBot(appUrl: string) {
  const s = await getSettings();
  const results: Record<string, unknown> = {};
  results.webhook = await callApi('setWebhook', {
    url: `${appUrl}/api/bot`,
    secret_token: env.webhookSecret,
    allowed_updates: ['message', 'callback_query'],
    drop_pending_updates: false,
  });
  results.menu = await callApi('setChatMenuButton', {
    menu_button: { type: 'web_app', text: '🚕 Taksi', web_app: { url: `${appUrl}/` } },
  });
  const cmds: Record<Lang, string> = { kaa: 'Baslaw', uz: 'Boshlash', ru: 'Начать', en: 'Start' };
  results.commands = await callApi('setMyCommands', { commands: [{ command: 'start', description: cmds.kaa }] });
  for (const lc of ['uz', 'ru', 'en'] as const) {
    await callApi('setMyCommands', { commands: [{ command: 'start', description: cmds[lc] }], language_code: lc });
  }
  const desc: Record<Lang, string> = {
    kaa: `${s.parkName} — rayon ishinde hám qalalar aralıq taksi. Nókis, Shımbay hám basqa qalalarǵa jol.`,
    uz: `${s.parkName} — tuman ichida va shaharlararo taksi. Nukus, Chimboy va boshqa shaharlarga.`,
    ru: `${s.parkName} — такси по району и межгород. Нукус, Чимбай и другие города.`,
    en: `${s.parkName} — district and intercity taxi. Nukus, Chimbay and other cities.`,
  };
  await callApi('setMyDescription', { description: desc.kaa });
  await callApi('setMyShortDescription', { short_description: desc.kaa.slice(0, 120) });
  for (const lc of ['uz', 'ru', 'en'] as const) {
    await callApi('setMyDescription', { description: desc[lc], language_code: lc });
    await callApi('setMyShortDescription', { short_description: desc[lc].slice(0, 120), language_code: lc });
  }
  results.me = await callApi('getMe');
  return results;
}

export async function botUsername(): Promise<string> {
  const cached = await q1(`select v from kv where k = 'bot_username'`);
  if (cached?.v) return cached.v;
  const me: any = await callApi('getMe');
  if (me?.username) await q(`insert into kv(k, v) values ('bot_username', $1::jsonb) on conflict (k) do update set v = excluded.v`, [JSON.stringify(me.username)]);
  return me?.username || '';
}
