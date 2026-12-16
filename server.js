/**
 * Telegram Stars invoice server for Factory Mini App
 *
 * 1. npm install
 * 2. Скопируй .env.example → .env и вставь BOT_TOKEN
 * 3. npm start
 * 4. В game.js укажи:
 *    DONATE_API_URL = 'https://твой-сервер.com'
 *    DONATE_API_SECRET = тот же API_SECRET
 *
 * Опционально: setWebhook на /telegram-webhook для successful_payment
 */

import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Simple .env loader (no dotenv dependency)
function loadEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const i = t.indexOf('=');
    if (i < 0) continue;
    const k = t.slice(0, i).trim();
    let v = t.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (!process.env[k]) process.env[k] = v;
  }
}
loadEnv();

const BOT_TOKEN = process.env.BOT_TOKEN || '';
const PORT = Number(process.env.PORT || 3000);
const API_SECRET = process.env.API_SECRET || 'change_me_to_random_string';
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/$/, '');

if (!BOT_TOKEN) {
  console.error('❌ Укажи BOT_TOKEN в bot/.env');
  process.exit(1);
}

const API = `https://api.telegram.org/bot${BOT_TOKEN}`;

const PRODUCTS = {
  vip: {
    title: 'VIP навсегда',
    description: 'VIP-статус в Фабрике: +50% к заработку, быстрее конвейер, золотая рамка',
    stars: 35,
    payload: 'vip'
  },
  pack_starter: {
    title: 'Стартовый набор',
    description: '25 000 монет + 3 ящика + VIP на 24 часа',
    stars: 59,
    payload: 'pack_starter'
  },
  pack_pro: {
    title: 'Про-набор',
    description: '100 000 монет + редкие ящики + VIP 3 дня',
    stars: 99,
    payload: 'pack_pro'
  },
  pack_mega: {
    title: 'Мега-набор',
    description: '350 000 монет + эпик/легенда ящики + VIP навсегда',
    stars: 149,
    payload: 'pack_mega'
  },
  pack_ultra: {
    title: 'Ультра-набор',
    description: '1 000 000 монет + divine ящики + VIP + перерождение',
    stars: 229,
    payload: 'pack_ultra'
  },
  pack_money_s: {
    title: 'Мешок монет',
    description: '+75 000 игровой валюты',
    stars: 39,
    payload: 'pack_money_s'
  },
  pack_money_m: {
    title: 'Сундук монет',
    description: '+250 000 игровой валюты',
    stars: 79,
    payload: 'pack_money_m'
  },
  pack_money_l: {
    title: 'Сейф монет',
    description: '+800 000 игровой валюты',
    stars: 139,
    payload: 'pack_money_l'
  },
  vip_conveyor: {
    title: 'VIP-конвейер 15 мин',
    description: '×5 к доходу, быстрый спавн, +15% редких деталей на 15 минут',
    stars: 26,
    payload: 'vip_conveyor'
  },
  theme_winter: {
    title: 'Новогодняя тема',
    description: 'Голубо-белая тема с падающим снегом',
    stars: 2,
    payload: 'theme_winter'
  }
};

async function tg(method, body) {
  const res = await fetch(`${API}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  if (!data.ok) {
    const msg = data.description || JSON.stringify(data);
    const err = new Error(msg);
    err.telegram = data;
    throw err;
  }
  return data.result;
}

async function createStarsInvoiceLink(productId, telegramUserId) {
  const p = PRODUCTS[productId];
  if (!p) throw new Error('Unknown product');

  // payload: productId:userId:timestamp (для проверки на клиенте/сервере)
  const payload = `${p.payload}:${telegramUserId || 0}:${Date.now()}`;

  const link = await tg('createInvoiceLink', {
    title: p.title.slice(0, 32),
    description: p.description.slice(0, 255),
    payload: payload.slice(0, 128),
    currency: 'XTR', // Telegram Stars
    prices: [{ label: p.title.slice(0, 32), amount: p.stars }],
    // provider_token пустой для Stars
  });
  return { link, payload, stars: p.stars, productId };
}

const app = express();
app.use(cors());
app.use(express.json());

function checkSecret(req, res, next) {
  const s = req.headers['x-api-secret'] || req.query.secret || '';
  if (API_SECRET && s !== API_SECRET) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  next();
}

app.get('/', (_req, res) => {
  res.type('html').send(`
    <h2>Factory Stars Bot</h2>
    <p>OK. Products: ${Object.keys(PRODUCTS).join(', ')}</p>
    <p>POST /invoice { productId, userId } with header X-Api-Secret</p>
  `);
});

app.get('/health', (_req, res) => res.json({ ok: true }));

/** Создать invoice link для Stars */
app.post('/invoice', checkSecret, async (req, res) => {
  try {
    const productId = req.body.productId || req.query.productId;
    const userId = req.body.userId || req.query.userId || 0;
    if (!productId || !PRODUCTS[productId]) {
      return res.status(400).json({ error: 'invalid productId', products: Object.keys(PRODUCTS) });
    }
    const result = await createStarsInvoiceLink(productId, userId);
    res.json({ ok: true, ...result });
  } catch (e) {
    console.error('invoice error', e.message, e.telegram || '');
    res.status(500).json({ error: e.message, detail: e.telegram || null });
  }
});

/** Кастомный донат создателю — любая сумма Stars */
app.post('/invoice-custom', checkSecret, async (req, res) => {
  try {
    let amount = Math.floor(Number(req.body.amount || req.query.amount || 0));
    const userId = req.body.userId || req.query.userId || 0;
    if (!amount || amount < 1) {
      return res.status(400).json({ error: 'invalid amount' });
    }
    if (amount > 10000) amount = 10000;
    const payload = `donate_custom:${userId}:${amount}:${Date.now()}`.slice(0, 128);
    const link = await tg('createInvoiceLink', {
      title: 'Донат создателю'.slice(0, 32),
      description: `Поддержка разработки Фабрики — ${amount} ⭐`.slice(0, 255),
      payload,
      currency: 'XTR',
      prices: [{ label: `${amount} Stars`, amount }],
    });
    res.json({ ok: true, link, payload, stars: amount, productId: 'donate_custom' });
  } catch (e) {
    console.error('invoice-custom error', e.message, e.telegram || '');
    res.status(500).json({ error: e.message, detail: e.telegram || null });
  }
});

app.get('/invoice/:productId', checkSecret, async (req, res) => {
  try {
    const productId = req.params.productId;
    const userId = req.query.userId || 0;
    if (!PRODUCTS[productId]) {
      return res.status(400).json({ error: 'invalid productId' });
    }
    const result = await createStarsInvoiceLink(productId, userId);
    res.json({ ok: true, ...result });
  } catch (e) {
    console.error('invoice error', e.message);
    res.status(500).json({ error: e.message });
  }
});

/** Список продуктов (публично) */
app.get('/products', (_req, res) => {
  res.json({
    products: Object.entries(PRODUCTS).map(([id, p]) => ({
      id,
      title: p.title,
      description: p.description,
      stars: p.stars
    }))
  });
});

// ====================== Scheduled notifications ======================
const NOTIF_FILE = path.join(__dirname, 'notifications.json');
const MINI_APP_URL = (process.env.MINI_APP_URL || '').trim();

function loadNotifs() {
  try {
    if (!fs.existsSync(NOTIF_FILE)) return [];
    const data = JSON.parse(fs.readFileSync(NOTIF_FILE, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function saveNotifs(list) {
  try {
    fs.writeFileSync(NOTIF_FILE, JSON.stringify(list.slice(-5000), null, 0));
  } catch (e) {
    console.warn('saveNotifs', e.message);
  }
}

function openAppKeyboard() {
  if (!MINI_APP_URL) return undefined;
  return {
    inline_keyboard: [[{ text: '🏭 Открыть Фабрику', web_app: { url: MINI_APP_URL } }]]
  };
}

/**
 * Запланировать уведомление
 * body: { userId, type, fireAt, text, title? }
 * type: roulette | merchant | calendar | events | boss | custom
 * Один userId+type — перезаписывается (не дублируется)
 */
app.post('/notify/schedule', checkSecret, (req, res) => {
  try {
    const userId = Number(req.body.userId || 0);
    const type = String(req.body.type || 'custom').slice(0, 32);
    const fireAt = Number(req.body.fireAt || 0);
    const text = String(req.body.text || '').slice(0, 500);
    const title = String(req.body.title || '').slice(0, 80);
    if (!userId || !fireAt || !text) {
      return res.status(400).json({ error: 'userId, fireAt, text required' });
    }
    if (fireAt < Date.now() - 60_000) {
      return res.status(400).json({ error: 'fireAt in the past' });
    }
    // не дальше 7 дней
    if (fireAt > Date.now() + 7 * 24 * 60 * 60 * 1000) {
      return res.status(400).json({ error: 'fireAt too far' });
    }
    let list = loadNotifs();
    list = list.filter(n => !(n.userId === userId && n.type === type && !n.sent));
    list.push({
      id: `${userId}_${type}_${fireAt}`,
      userId,
      type,
      fireAt,
      text,
      title: title || undefined,
      sent: false,
      createdAt: Date.now()
    });
    saveNotifs(list);
    res.json({ ok: true, scheduled: true, fireAt, type });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/** Отменить по типу: { userId, type } или type='*' */
app.post('/notify/cancel', checkSecret, (req, res) => {
  try {
    const userId = Number(req.body.userId || 0);
    const type = String(req.body.type || '*');
    if (!userId) return res.status(400).json({ error: 'userId required' });
    let list = loadNotifs();
    const before = list.length;
    list = list.filter(n => {
      if (n.userId !== userId || n.sent) return true;
      if (type === '*') return false;
      return n.type !== type;
    });
    saveNotifs(list);
    res.json({ ok: true, removed: before - list.length });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/** Список pending для отладки */
app.get('/notify/list', checkSecret, (req, res) => {
  const userId = Number(req.query.userId || 0);
  let list = loadNotifs().filter(n => !n.sent);
  if (userId) list = list.filter(n => n.userId === userId);
  res.json({ ok: true, count: list.length, items: list.slice(0, 100) });
});

/** Сразу отправить тестовое сообщение */
app.post('/notify/test', checkSecret, async (req, res) => {
  try {
    const userId = Number(req.body.userId || 0);
    if (!userId) return res.status(400).json({ error: 'userId required' });
    await tg('sendMessage', {
      chat_id: userId,
      text: '🔔 Тест уведомлений Фабрики.\nЕсли это пришло — бот может писать вам.',
      reply_markup: openAppKeyboard()
    });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({
      error: e.message,
      hint: 'Пользователь должен нажать /start у бота'
    });
  }
});

async function flushDueNotifications() {
  const now = Date.now();
  let list = loadNotifs();
  let changed = false;
  for (const n of list) {
    if (n.sent || n.fireAt > now) continue;
    try {
      const body = n.title ? `🔔 ${n.title}\n\n${n.text}` : `🔔 ${n.text}`;
      await tg('sendMessage', {
        chat_id: n.userId,
        text: body.slice(0, 4000),
        reply_markup: openAppKeyboard()
      });
      n.sent = true;
      n.sentAt = Date.now();
      changed = true;
    } catch (e) {
      // 403 = бот заблокирован / нет /start — помечаем sent, чтобы не долбить
      const desc = e.message || '';
      if (/blocked|chat not found|forbidden|deactivated/i.test(desc)) {
        n.sent = true;
        n.error = desc.slice(0, 120);
        changed = true;
      } else {
        // временная ошибка — попробуем позже, но не чаще чем раз в минуту
        n.fireAt = now + 60_000;
        changed = true;
      }
    }
  }
  // чистим старые sent (>2 дней)
  const cut = now - 2 * 24 * 60 * 60 * 1000;
  const pruned = list.filter(n => !n.sent || (n.sentAt || n.fireAt) > cut);
  if (pruned.length !== list.length) changed = true;
  if (changed) saveNotifs(pruned);
}

/** Webhook Telegram (опционально) */
app.post('/telegram-webhook', async (req, res) => {
  res.sendStatus(200);
  try {
    const update = req.body;
    if (update.message?.successful_payment) {
      const pay = update.message.successful_payment;
      console.log('✅ paid', pay.invoice_payload, pay.total_amount, 'XTR', 'from', update.message.from?.id);
    }
    if (update.message?.text?.startsWith('/start')) {
      const chatId = update.message.chat.id;
      const parts = update.message.text.split(/\s+/);
      const startPayload = parts[1] || '';
      if (startPayload.startsWith('buy_')) {
        const productId = startPayload.slice(4);
        if (PRODUCTS[productId]) {
          try {
            const { link } = await createStarsInvoiceLink(productId, update.message.from?.id);
            await tg('sendMessage', {
              chat_id: chatId,
              text: `Оплата «${PRODUCTS[productId].title}» — ${PRODUCTS[productId].stars} ⭐\nНажмите кнопку ниже:`,
              reply_markup: {
                inline_keyboard: [[{ text: `Оплатить ${PRODUCTS[productId].stars} ⭐`, url: link }]]
              }
            });
          } catch (e) {
            await tg('sendMessage', { chat_id: chatId, text: 'Ошибка счёта: ' + e.message });
          }
          return;
        }
      }
      await tg('sendMessage', {
        chat_id: chatId,
        text:
          '🏭 Фабрика\n\n' +
          'Уведомления включены: рулетка, торговец, календарь, ивенты.\n' +
          'Откройте игру кнопкой меню или ниже.\n\n' +
          'Команды:\n/notify_on — напоминание, что уведомления активны\n/help — помощь',
        reply_markup: openAppKeyboard()
      });
    }
    if (update.message?.text === '/notify_on' || update.message?.text === '/help') {
      const chatId = update.message.chat.id;
      await tg('sendMessage', {
        chat_id: chatId,
        text:
          '🔔 Как работают уведомления:\n' +
          '1) Откройте Фабрику\n' +
          '2) Настройки → включите нужные пункты\n' +
          '3) Один раз напишите боту /start\n\n' +
          'Бот напомнит: рулетка готова, торговец в городе, календарь, босс/ивенты.',
        reply_markup: openAppKeyboard()
      });
    }
  } catch (e) {
    console.error('webhook', e);
  }
});

app.listen(PORT, () => {
  console.log(`⭐ Factory Stars bot on :${PORT}`);
  console.log(`   POST /invoice  header X-Api-Secret: ${API_SECRET.slice(0, 4)}…`);
  console.log(`   POST /notify/schedule  /notify/cancel  /notify/test`);
  if (PUBLIC_URL) {
    console.log(`   Webhook: ${PUBLIC_URL}/telegram-webhook`);
    tg('setWebhook', { url: `${PUBLIC_URL}/telegram-webhook` })
      .then(() => console.log('   Webhook set'))
      .catch((e) => console.warn('   Webhook failed:', e.message));
  } else {
    console.log('   (PUBLIC_URL не задан — webhook не ставится, invoice links работают и так)');
  }
  // тик уведомлений каждые 20 сек
  setInterval(() => {
    flushDueNotifications().catch((e) => console.warn('notif flush', e.message));
  }, 20_000);
  flushDueNotifications().catch(() => {});
});
