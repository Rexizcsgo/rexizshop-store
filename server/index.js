import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import sharp from 'sharp';
import {
  db,
  UPLOADS_DIR,
  getSetting,
  setSetting,
  getPublicSettings,
  getAdminSettings,
  ADMIN_EDITABLE_SETTING_KEYS,
  hashPassword,
  verifyPassword,
  serializeListing,
} from './db.js';
import {
  signAdminToken,
  requireAdmin,
  signUserToken,
  requireUser,
  createRateLimiter,
  getClientIp,
  isTurnstileEnabled,
  verifyTurnstileToken,
} from './auth.js';
import {
  parsePosterFilename,
  mergeHandoffPayloads,
  buildListingSearchText,
  fuzzyMatchSearchText,
} from './handoffParser.js';
import {
  syncRiotMythicChibis,
  syncGoogleSheet,
  generateSheetTemplateCsv,
  importTftStockFromJson,
  clearAllTftStock,
  recalculateTftStockCounts,
} from './tftSync.js';
import {
  getActiveSlipProvider,
  verifyBankSlipImage,
  extractTrueMoneyVoucherHash,
  redeemTrueMoneyVoucher,
} from './topup.js';
import { registerRplusRoutes } from './rplus.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3002);
const CLIENT_DIST = path.resolve(__dirname, '../client/dist');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

if (process.env.ALLOWED_ORIGIN) {
  app.use(cors({ origin: process.env.ALLOWED_ORIGIN }));
} else {
  app.use(cors());
}

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' https://challenges.cloudflare.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https:",
      "frame-src https://challenges.cloudflare.com https://www.youtube.com https://www.youtube-nocookie.com",
      "connect-src 'self' https://challenges.cloudflare.com",
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
    ].join('; ')
  );
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

app.use(express.json({ limit: '2mb' }));

// Static uploaded images (persisted on Railway Volume under DATA_DIR/uploads)
app.use(
  '/uploads',
  express.static(UPLOADS_DIR, {
    maxAge: '365d',
    immutable: true,
  })
);

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

const uploadImagesMemory = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024, // 15 MB per image
    files: 12,
  },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_IMAGE_MIMES.has(file.mimetype)) cb(null, true);
    else cb(new Error('อนุญาตเฉพาะไฟล์รูปภาพ PNG, JPG, WEBP, GIF เท่านั้น'));
  },
});

const uploadJsonMemory = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB per JSON
    files: 15,
  },
});

const uploadBulkMemory = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024, // 15 MB per file
    files: 150,
  },
  fileFilter: (_req, file, cb) => {
    const isImg = ALLOWED_IMAGE_MIMES.has(file.mimetype);
    const isJson =
      file.mimetype === 'application/json' ||
      file.mimetype === 'text/plain' ||
      /\.json$/i.test(file.originalname || '');
    if (isImg || isJson) cb(null, true);
    else cb(new Error(`ไม่รองรับไฟล์ ${file.originalname}`));
  },
});

const publicApiLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 120,
});

const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
});

const adminActionLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  max: 60,
});

app.use('/api', publicApiLimiter);

// ========================
// PUBLIC API
// ========================

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'rexizshop-store', time: new Date().toISOString() });
});

function countFlashSaleOrdersToday(userId = null) {
  const thToday = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const rows = userId
    ? db
        .prepare(
          "SELECT created_at FROM orders WHERE user_id = ? AND status = 'completed' AND item_title LIKE '%[FLASH SALE]%'"
        )
        .all(userId)
    : db
        .prepare(
          "SELECT created_at FROM orders WHERE status = 'completed' AND item_title LIKE '%[FLASH SALE]%'"
        )
        .all();
  return rows.filter((o) => {
    const d = new Date(o.created_at);
    if (Number.isNaN(d.getTime())) return false;
    return new Date(d.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10) === thToday;
  }).length;
}

app.get('/api/public/settings', (_req, res) => {
  res.json({
    ...getPublicSettings(),
    turnstile_site_key: isTurnstileEnabled() ? process.env.TURNSTILE_SITE_KEY.trim() : '',
    slip_provider: getActiveSlipProvider(),
    flash_sale_used_today: countFlashSaleOrdersToday(),
  });
});

app.get('/api/listings', (req, res) => {
  const {
    game = '',
    q = '',
    status = '',
    installment_only = '',
    min_price = '',
    max_price = '',
    min_mythic = '',
    has_prestige = '',
    rank = '',
    sort = 'newest',
  } = req.query;

  const where = [];
  const params = [];

  if (game && game !== 'all') {
    where.push('game = ?');
    params.push(String(game));
  }
  if (status && ['available', 'reserved', 'sold'].includes(String(status))) {
    where.push('status = ?');
    params.push(String(status));
  }
  if (min_price !== '' && Number.isFinite(Number(min_price))) {
    where.push('price_cash >= ?');
    params.push(Number(min_price));
  }
  if (max_price !== '' && Number.isFinite(Number(max_price))) {
    where.push('price_cash <= ?');
    params.push(Number(max_price));
  }
  if (rank) {
    where.push('LOWER(rank_label) LIKE ?');
    params.push(`%${String(rank).trim().toLowerCase()}%`);
  }

  const sql = `
    SELECT * FROM listings
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY
      CASE status
        WHEN 'available' THEN 0
        WHEN 'reserved' THEN 1
        ELSE 2
      END ASC,
      sort_priority DESC,
      id DESC
  `;

  let rows = db.prepare(sql).all(...params).map(serializeListing);
  const minInstallmentPrice = Number(getSetting('installment_min_price', '3000')) || 0;

  // Apply OCR-tolerant fuzzy search query against normalized search_text
  const rawQ = String(q || '').trim();
  if (rawQ) {
    const rawSearchMap = new Map(
      db.prepare('SELECT id, search_text FROM listings').all().map((r) => [r.id, r.search_text || ''])
    );
    rows = rows.filter((item) => fuzzyMatchSearchText(rawSearchMap.get(item.id) || '', rawQ));
  }

  if (installment_only === '1' || installment_only === 'true') {
    rows = rows.filter((item) => {
      if (item.allow_installment === true) return true;
      if (item.allow_installment === false) return false;
      return item.price_cash >= minInstallmentPrice;
    });
  }

  if (has_prestige === '1' || has_prestige === 'true') {
    rows = rows.filter((item) => {
      const c = item.counts?.characters || {};
      return (c.Prestige || 0) + (c.Exalted || 0) > 0;
    });
  }

  if (min_mythic !== '' && Number.isFinite(Number(min_mythic)) && Number(min_mythic) > 0) {
    const minM = Number(min_mythic);
    rows = rows.filter((item) => {
      const m = item.counts?.characters?.Mythic;
      return typeof m === 'number' && m >= minM;
    });
  }

  // Always keep Available -> Reserved -> Sold at the very back, then apply sort mode
  const statusRank = { available: 0, reserved: 1, sold: 2 };
  const extractCodeNum = (code) => {
    const m = String(code || '').match(/(\d+)/);
    return m ? parseInt(m[1], 10) : 0;
  };
  const sortMode = String(sort || 'newest');
  rows.sort((a, b) => {
    const sa = statusRank[a.status] ?? 2;
    const sb = statusRank[b.status] ?? 2;
    if (sa !== sb) return sa - sb;

    const pa = Number(a.price_cash) || 0;
    const pb = Number(b.price_cash) || 0;
    if (sortMode === 'price_asc') {
      if (pa !== pb) return pa - pb;
    } else if (sortMode === 'price_desc') {
      if (pa !== pb) return pb - pa;
    } else if (sortMode === 'diamonds_desc') {
      const da = typeof a.counts?.diamonds === 'number' ? a.counts.diamonds : -1;
      const dbVal = typeof b.counts?.diamonds === 'number' ? b.counts.diamonds : -1;
      if (da !== dbVal) return dbVal - da;
    }

    // Default / tiebreaker: Newest Arrivals based on numeric ID (e.g. GS0067 > GS0066)
    const numDiff = extractCodeNum(b.code) - extractCodeNum(a.code);
    if (numDiff !== 0) return numDiff;
    return Number(b.id) - Number(a.id);
  });

  res.json({
    listings: rows,
    installment_min_price: minInstallmentPrice,
  });
});

function serializePost(r) {
  let images = [];
  let meta = {};
  try {
    images = JSON.parse(r.images_json || '[]');
    if (!Array.isArray(images)) images = [];
  } catch {
    images = [];
  }
  try {
    meta = JSON.parse(r.meta_json || '{}');
    if (!meta || typeof meta !== 'object') meta = {};
  } catch {
    meta = {};
  }
  return {
    ...r,
    images,
    meta,
    published: Boolean(r.published),
    pinned: Boolean(r.pinned),
  };
}

app.get('/api/posts', publicApiLimiter, (req, res) => {
  const type = String(req.query.type || '').trim().toLowerCase();
  let rows;
  if (type === 'event' || type === 'article') {
    rows = db
      .prepare(
        'SELECT * FROM posts WHERE type = ? AND published = 1 ORDER BY pinned DESC, id DESC'
      )
      .all(type);
  } else {
    rows = db
      .prepare('SELECT * FROM posts WHERE published = 1 ORDER BY pinned DESC, id DESC')
      .all();
  }
  res.json({
    posts: rows.map(serializePost),
  });
});

app.get('/api/listings/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM listings WHERE id = ?').get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'ไม่พบรายการสินค้านี้' });
  res.json(serializeListing(row));
});

app.get('/api/tft/chibis', (req, res) => {
  const showAll = req.query.show_all === '1' || req.query.show_all === 'true';
  const q = String(req.query.q || '').trim().toLowerCase();

  const allRows = db
    .prepare('SELECT * FROM tft_chibis ORDER BY in_stock DESC, stock_count DESC, name ASC')
    .all();

  const total = allRows.length;
  const inStockCount = allRows.filter((r) => r.in_stock === 1).length;

  let filtered = showAll ? allRows : allRows.filter((r) => r.in_stock === 1);
  if (q) {
    filtered = filtered.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.normalized_name.includes(q) ||
        (r.note || '').toLowerCase().includes(q)
    );
  }

  res.json({
    chibis: filtered.map((r) => ({
      ...r,
      in_stock: Boolean(r.in_stock),
    })),
    stats: {
      total,
      in_stock: inStockCount,
    },
    last_riot_sync: getSetting('tft_last_riot_sync', ''),
    last_sheet_sync: getSetting('tft_last_sheet_sync', ''),
  });
});

function isFlashSaleLiveNow(fsCfg) {
  if (!fsCfg?.enabled) return false;
  const now = new Date();
  if (fsCfg.schedule_mode === 'daily') {
    const startStr = String(fsCfg.daily_start_time || '00:00').trim();
    const endStr = String(fsCfg.daily_end_time || '02:00').trim();
    const parseMins = (hhmm) => {
      const m = hhmm.match(/^(\d{1,2}):(\d{2})$/);
      if (!m) return null;
      return Number(m[1]) * 60 + Number(m[2]);
    };
    const sMin = parseMins(startStr);
    const eMin = parseMins(endStr);
    if (sMin === null || eMin === null) return true;
    const thNow = new Date(now.getTime() + 7 * 60 * 60 * 1000);
    const curMin = thNow.getUTCHours() * 60 + thNow.getUTCMinutes();
    if (sMin === eMin) return true;
    if (sMin < eMin) return curMin >= sMin && curMin < eMin;
    // Overnight window e.g. 22:00 -> 02:00
    return curMin >= sMin || curMin < eMin;
  }
  const nowMs = now.getTime();
  const startMs = fsCfg.starts_at ? Date.parse(fsCfg.starts_at) : 0;
  const endMs = fsCfg.ends_at ? Date.parse(fsCfg.ends_at) : Infinity;
  return (
    (!startMs || !Number.isFinite(startMs) || nowMs >= startMs) &&
    (!endMs || !Number.isFinite(endMs) || nowMs <= endMs)
  );
}

function maskBuyerName(name = '') {
  const s = String(name || '').trim();
  if (!s) return 'ลูกค้าหน้าร้าน';
  if (s.length <= 2) return `${s[0]}*`;
  if (s.length <= 4) return `${s[0]}**${s[s.length - 1]}`;
  return `${s.slice(0, 2)}***${s.slice(-2)}`;
}

app.get('/api/public/recent-sales', (_req, res) => {
  try {
    const recentOrders = db
      .prepare(
        `SELECT o.id, o.item_code, o.item_title, o.price_points, o.created_at, COALESCE(u.username, '') as username
         FROM orders o
         LEFT JOIN users u ON u.id = o.user_id
         WHERE o.status = 'completed'
         ORDER BY o.id DESC
         LIMIT 12`
      )
      .all();

    const recentSoldListings = db
      .prepare(
        `SELECT id, game, code, title, price_cash, COALESCE(NULLIF(sold_at, ''), updated_at) as sold_time
         FROM listings
         WHERE status = 'sold'
         ORDER BY sold_time DESC, id DESC
         LIMIT 12`
      )
      .all();

    const recentManual = db
      .prepare(
        `SELECT id, section, title, revenue, sold_at
         FROM sales_records
         ORDER BY sold_at DESC, id DESC
         LIMIT 10`
      )
      .all();

    const items = [];
    for (const o of recentOrders) {
      const isRobloxOrder =
        String(o.item_code || '').toUpperCase() === 'RPLUS' ||
        /robux|roblox/i.test(String(o.item_title || ''));
      items.push({
        id: `ord-${o.id}`,
        game: isRobloxOrder ? 'roblox' : 'tft',
        game_label: isRobloxOrder ? 'Roblox' : 'TFT',
        title: String(o.item_title || '').replace(/\s*\[FLASH SALE\]\s*/g, '').trim(),
        is_flash: String(o.item_title || '').includes('[FLASH SALE]'),
        buyer: maskBuyerName(o.username),
        price: Number(o.price_points || 0),
        unit: 'point',
        sold_at: o.created_at,
      });
    }
    const flashPriceMap = new Map();
    try {
      const fsCfg = JSON.parse(getSetting('flash_sale_json', '{}') || '{}');
      for (const entry of Array.isArray(fsCfg.items) ? fsCfg.items : []) {
        if ((entry?.game === 'golden_spatula' || entry?.game === 'roblox') && entry?.ref_id) {
          const sp = Number(entry.sale_price || 0);
          if (sp > 0) {
            flashPriceMap.set(`${entry.game}:${String(entry.ref_id).toUpperCase()}`, sp);
          }
        }
      }
    } catch {
      // ignore invalid flash_sale_json
    }
    for (const l of recentSoldListings) {
      const gKey = l.game === 'roblox' ? 'roblox' : 'golden_spatula';
      const fsSp = flashPriceMap.get(`${gKey}:${String(l.code || '').toUpperCase()}`);
      const origPrice = Number(l.price_cash || 0);
      const useFlash = Boolean(fsSp && fsSp > 0 && (origPrice <= 0 || fsSp < origPrice));
      items.push({
        id: `lst-${l.id}`,
        game: gKey,
        game_label: gKey === 'roblox' ? 'Roblox' : 'Golden Spatula',
        title: `${l.code} — ${l.title}`,
        is_flash: useFlash,
        buyer: 'ลูกค้าหน้าร้าน',
        price: useFlash ? fsSp : origPrice,
        unit: 'baht',
        sold_at: l.sold_time,
      });
    }
    for (const m of recentManual) {
      items.push({
        id: `man-${m.id}`,
        game: m.section || 'roblox',
        game_label:
          m.section === 'tft'
            ? 'TFT'
            : m.section === 'golden_spatula'
            ? 'Golden Spatula'
            : 'Roblox',
        title: m.title,
        is_flash: false,
        buyer: 'ลูกค้าหน้าร้าน',
        price: Number(m.revenue || 0),
        unit: 'baht',
        sold_at: m.sold_at,
      });
    }

    items.sort((a, b) => Date.parse(b.sold_at || 0) - Date.parse(a.sold_at || 0));
    res.json({ items: items.slice(0, 12) });
  } catch (err) {
    res.json({ items: [] });
  }
});

app.get('/api/public/recent-restocks', (_req, res) => {
  try {
    const recentTftRestocks = db
      .prepare(
        `SELECT
           s.chibi_id,
           c.name as chibi_name,
           c.price_cash,
           substr(s.created_at, 1, 10) as restock_day,
           COUNT(*) as qty,
           MAX(s.created_at) as restocked_at
         FROM tft_stock_items s
         JOIN tft_chibis c ON c.id = s.chibi_id
         GROUP BY substr(s.created_at, 1, 10), s.chibi_id
         ORDER BY restocked_at DESC
         LIMIT 12`
      )
      .all();

    const recentListingsAdded = db
      .prepare(
        `SELECT id, game, code, title, price_cash, created_at
         FROM listings
         ORDER BY created_at DESC, id DESC
         LIMIT 12`
      )
      .all();

    const items = [];
    for (const r of recentTftRestocks) {
      items.push({
        id: `tft-rs-${r.chibi_id}-${r.restock_day}`,
        game: 'tft',
        game_label: 'TFT',
        title: r.chibi_name,
        qty: Number(r.qty || 1),
        price: Number(r.price_cash || 0),
        restocked_at: r.restocked_at,
      });
    }
    for (const l of recentListingsAdded) {
      const gKey = l.game === 'roblox' ? 'roblox' : 'golden_spatula';
      items.push({
        id: `lst-rs-${l.id}`,
        game: gKey,
        game_label: gKey === 'roblox' ? 'Roblox' : 'Golden Spatula',
        title: `${l.code} — ${l.title}`,
        qty: 1,
        price: Number(l.price_cash || 0),
        restocked_at: l.created_at,
      });
    }

    items.sort((a, b) => Date.parse(b.restocked_at || 0) - Date.parse(a.restocked_at || 0));
    res.json({ items: items.slice(0, 12) });
  } catch (err) {
    res.json({ items: [] });
  }
});

app.post('/api/flash-sale/buy', requireUser, adminActionLimiter, (req, res) => {
  const flashItemId = String(req.body?.flash_item_id || '').trim();
  if (!flashItemId) {
    return res.status(400).json({ error: 'กรุณาระบุรายการ Flash Sale ที่ต้องการซื้อ' });
  }

  let fsCfg = null;
  try {
    fsCfg = JSON.parse(getSetting('flash_sale_json', '{}') || '{}');
  } catch {
    fsCfg = null;
  }
  if (!fsCfg?.enabled || !Array.isArray(fsCfg.items)) {
    return res.status(400).json({ error: 'ขณะนี้ยังไม่เปิดโปรโมชัน Flash Sale' });
  }

  const item = fsCfg.items.find((it) => String(it?.id || '') === flashItemId);
  if (!item || item.game !== 'tft_random') {
    return res.status(404).json({ error: 'ไม่พบรายการสินค้า Flash Sale นี้' });
  }
  if (item.status === 'hidden' || item.status === 'sold_out') {
    return res.status(409).json({ error: 'ขออภัย สินค้ารายการนี้หมดหรือปิดการขายชั่วคราว' });
  }

  const useTimer = item.use_timer !== undefined ? Boolean(item.use_timer) : true;
  const isLive = !useTimer || isFlashSaleLiveNow(fsCfg);
  const origPrice = Math.round(Number(item.orig_price || 9999));
  const salePrice = Math.round(Number(item.sale_price || 0));
  const price = isLive && salePrice > 0 ? salePrice : origPrice;
  if (!Number.isFinite(price) || price <= 0) {
    return res.status(400).json({ error: 'ราคาสินค้าไม่ถูกต้อง กรุณาติดต่อแอดมิน' });
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    if (isLive) {
      // 1. Global shop-wide daily quota (e.g. 1 ID/day total — first come, first served!)
      const dailyTotalLimit = Math.max(0, Math.round(Number(fsCfg.daily_total_limit ?? 1)));
      if (dailyTotalLimit > 0) {
        const totalUsedToday = countFlashSaleOrdersToday();
        if (totalUsedToday >= dailyTotalLimit) {
          db.exec('ROLLBACK');
          return res.status(409).json({
            error: 'ขออภัย สินค้าหมดแล้ว',
          });
        }
      }

      // 2. Per-user daily quota
      const dailyLimit = Math.max(0, Math.round(Number(fsCfg.daily_limit_per_user ?? 1)));
      if (dailyLimit > 0) {
        const usedToday = countFlashSaleOrdersToday(req.user.id);
        if (usedToday >= dailyLimit) {
          db.exec('ROLLBACK');
          return res.status(400).json({
            error: `คุณใช้สิทธิ์ซื้อราคา Flash Sale ครบกำหนดวันนี้แล้ว (จำกัด ${dailyLimit} สิทธิ์/คน/วัน)`,
          });
        }
      }
    }

    const sourceIds = Array.isArray(item.stock_source_chibi_ids)
      ? item.stock_source_chibi_ids.map((v) => String(v).trim()).filter(Boolean)
      : [];

    let stockItem;
    if (sourceIds.length > 0) {
      const placeholders = sourceIds.map(() => '?').join(',');
      stockItem = db
        .prepare(
          `SELECT s.id, s.chibi_id, s.delivery_line, COALESCE(c.name, '') as chibi_name
           FROM tft_stock_items s
           LEFT JOIN tft_chibis c ON c.id = s.chibi_id
           WHERE s.status = 'available' AND s.chibi_id IN (${placeholders})
           ORDER BY RANDOM()
           LIMIT 1`
        )
        .get(...sourceIds);
    } else {
      stockItem = db
        .prepare(
          `SELECT s.id, s.chibi_id, s.delivery_line, COALESCE(c.name, '') as chibi_name
           FROM tft_stock_items s
           LEFT JOIN tft_chibis c ON c.id = s.chibi_id
           WHERE s.status = 'available'
           ORDER BY RANDOM()
           LIMIT 1`
        )
        .get();
    }

    if (!stockItem) {
      db.exec('ROLLBACK');
      return res.status(409).json({ error: 'ขออภัย สต็อกไอดีสำหรับรายการสุ่มนี้หมดแล้ว' });
    }

    const user = db.prepare('SELECT id, username, points FROM users WHERE id = ?').get(req.user.id);
    if (!user) {
      db.exec('ROLLBACK');
      return res.status(401).json({ error: 'ไม่พบบัญชีผู้ใช้' });
    }
    if (user.points < price) {
      db.exec('ROLLBACK');
      return res.status(400).json({
        error: `ยอดเงินไม่เพียงพอ (ต้องใช้ ${price.toLocaleString('th-TH')} บาท แต่คุณมี ${user.points.toLocaleString('th-TH')} บาท)`,
        insufficient_points: true,
        required_points: price,
        current_points: user.points,
      });
    }

    const now = new Date().toISOString();
    const remainingPoints = user.points - price;
    db.prepare('UPDATE users SET points = ?, updated_at = ? WHERE id = ?').run(
      remainingPoints,
      now,
      user.id
    );

    const displayTitle = `${item.custom_title || 'ไก่Mythic แบบสุ่มได้ของ100%'} (${stockItem.chibi_name || 'TFT'})${
      isLive ? ' [FLASH SALE]' : ''
    }`;
    const orderInfo = db
      .prepare(
        'INSERT INTO orders (user_id, item_code, item_title, price_points, status, delivery_note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(user.id, 'TFT', displayTitle, price, 'completed', stockItem.delivery_line, now);
    const orderId = Number(orderInfo.lastInsertRowid);

    db.prepare(
      "UPDATE tft_stock_items SET status = 'sold', sold_to_user_id = ?, order_id = ?, sold_at = ? WHERE id = ?"
    ).run(user.id, orderId, now, stockItem.id);

    db.prepare(
      'INSERT INTO topup_transactions (user_id, method, amount, points_delta, status, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(user.id, 'purchase', price, -price, 'completed', `ซื้อ ${displayTitle}`, now);

    db.exec('COMMIT');
    recalculateTftStockCounts();

    res.json({
      ok: true,
      order_id: orderId,
      chibi_name: stockItem.chibi_name || item.custom_title || 'TFT Mythic Chibi',
      price_points: price,
      remaining_points: remainingPoints,
      delivery_line: stockItem.delivery_line,
    });
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    res.status(500).json({ error: err.message || 'ทำรายการสั่งซื้อไม่สำเร็จ' });
  }
});

app.post('/api/tft/buy', requireUser, adminActionLimiter, (req, res) => {
  const chibiId = String(req.body?.chibi_id || '').trim();
  if (!chibiId) {
    return res.status(400).json({ error: 'กรุณาระบุรายการสินค้าที่ต้องการซื้อ' });
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    const chibi = db
      .prepare('SELECT id, name, price_cash, in_stock, stock_count FROM tft_chibis WHERE id = ?')
      .get(chibiId);
    if (!chibi) {
      db.exec('ROLLBACK');
      return res.status(404).json({ error: 'ไม่พบรายการจิบิที่ต้องการซื้อ' });
    }

    // Check if an active Flash Sale (daily recurring or scheduled) applies to this TFT chibi
    let effectivePrice = Number(chibi.price_cash || 0);
    let appliedFlashSale = false;
    try {
      const fsCfg = JSON.parse(getSetting('flash_sale_json', '{}') || '{}');
      if (fsCfg?.enabled && Array.isArray(fsCfg.items)) {
        const match = fsCfg.items.find(
          (it) =>
            it?.status !== 'hidden' &&
            it?.status !== 'sold_out' &&
            it?.game === 'tft' &&
            String(it.ref_id) === String(chibi.id)
        );
        const matchUseTimer = match ? (match.use_timer !== undefined ? Boolean(match.use_timer) : true) : true;
        const matchIsLive = match && (!matchUseTimer || isFlashSaleLiveNow(fsCfg));
        const sp = matchIsLive ? Math.round(Number(match?.sale_price || 0)) : 0;
        if (Number.isFinite(sp) && sp > 0 && (effectivePrice <= 0 || sp < effectivePrice)) {
          const dailyTotalLimit = Math.max(0, Math.round(Number(fsCfg.daily_total_limit ?? 1)));
          if (dailyTotalLimit > 0) {
            const totalUsedToday = countFlashSaleOrdersToday();
            if (totalUsedToday >= dailyTotalLimit) {
              db.exec('ROLLBACK');
              return res.status(409).json({
                error: 'ขออภัย สินค้าหมดแล้ว',
              });
            }
          }
          const dailyLimit = Math.max(0, Math.round(Number(fsCfg.daily_limit_per_user ?? 1)));
          if (dailyLimit > 0) {
            const usedToday = countFlashSaleOrdersToday(req.user.id);
            if (usedToday >= dailyLimit) {
              db.exec('ROLLBACK');
              return res.status(400).json({
                error: `คุณใช้สิทธิ์ซื้อราคา Flash Sale ครบกำหนดวันนี้แล้ว (จำกัด ${dailyLimit} สิทธิ์/คน/วัน)`,
              });
            }
          }
          effectivePrice = sp;
          appliedFlashSale = true;
        }
      }
    } catch {
      // ignore flash sale parse error
    }

    const price = effectivePrice;
    if (!Number.isFinite(price) || price <= 0) {
      db.exec('ROLLBACK');
      return res.status(400).json({ error: 'รายการนี้ยังไม่ได้ตั้งราคาขาย กรุณาติดต่อแอดมิน' });
    }

    const stockItem = db
      .prepare(
        "SELECT id, delivery_line FROM tft_stock_items WHERE chibi_id = ? AND status = 'available' ORDER BY id ASC LIMIT 1"
      )
      .get(chibiId);
    if (!stockItem) {
      db.exec('ROLLBACK');
      return res.status(409).json({ error: 'ขออภัย สินค้ารายการนี้หมดสต็อกแล้ว' });
    }

    const user = db.prepare('SELECT id, username, points FROM users WHERE id = ?').get(req.user.id);
    if (!user) {
      db.exec('ROLLBACK');
      return res.status(401).json({ error: 'ไม่พบบัญชีผู้ใช้' });
    }

    if (user.points < price) {
      db.exec('ROLLBACK');
      return res.status(400).json({
        error: `บาทไม่เพียงพอ (ต้องใช้ ${price.toLocaleString('th-TH')} บาท แต่คุณมี ${user.points.toLocaleString('th-TH')} บาท)`,
        insufficient_points: true,
        required_points: price,
        current_points: user.points,
      });
    }

    const now = new Date().toISOString();
    const remainingPoints = user.points - price;

    db.prepare('UPDATE users SET points = ?, updated_at = ? WHERE id = ?').run(
      remainingPoints,
      now,
      user.id
    );

    const orderTitle = appliedFlashSale ? `${chibi.name} [FLASH SALE]` : chibi.name;
    const orderInfo = db
      .prepare(
        'INSERT INTO orders (user_id, item_code, item_title, price_points, status, delivery_note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(user.id, 'TFT', orderTitle, price, 'completed', stockItem.delivery_line, now);
    const orderId = Number(orderInfo.lastInsertRowid);

    db.prepare(
      "UPDATE tft_stock_items SET status = 'sold', sold_to_user_id = ?, order_id = ?, sold_at = ? WHERE id = ?"
    ).run(user.id, orderId, now, stockItem.id);

    const remainRow = db
      .prepare("SELECT COUNT(*) as c FROM tft_stock_items WHERE chibi_id = ? AND status = 'available'")
      .get(chibiId);
    const remainingStock = Number(remainRow?.c || 0);

    db.prepare('UPDATE tft_chibis SET stock_count = ?, in_stock = ?, updated_at = ? WHERE id = ?').run(
      remainingStock,
      remainingStock > 0 ? 1 : 0,
      now,
      chibiId
    );

    db.exec('COMMIT');

    res.json({
      ok: true,
      order_id: orderId,
      chibi_id: chibi.id,
      chibi_name: chibi.name,
      price_points: price,
      delivery_line: stockItem.delivery_line,
      remaining_points: remainingPoints,
      remaining_stock: remainingStock,
      created_at: now,
    });
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    res.status(500).json({ error: err.message || 'ทำรายการสั่งซื้อไม่สำเร็จ' });
  }
});

// ========================
// CUSTOMER AUTH & POINTS WALLET
// ========================

const authRegisterLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
});

const authLoginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
});

const authResetLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
});

async function sendRecoveryOtpEmail({ to, username, otp }) {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const fromAddr = (process.env.EMAIL_FROM || 'REXIZSHOP <noreply@rexiz.net>').trim();

  if (resendKey) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromAddr,
        to: [to],
        subject: `[REXIZSHOP] รหัส OTP กู้คืนบัญชี (${otp})`,
        html: `
          <div style="font-family:sans-serif;max-width:460px;margin:auto;padding:24px;background:#0d1424;color:#f1f5f9;border-radius:16px">
            <h2 style="color:#38bdf8;margin-top:0">REXIZSHOP — กู้คืนบัญชีผู้ใช้</h2>
            <p>ชื่อผู้ใช้ (Username) ของคุณคือ: <strong style="color:#fbbf24">${username}</strong></p>
            <p>รหัส OTP สำหรับตั้งรหัสผ่านใหม่ (ใช้ได้ภายใน 10 นาที):</p>
            <div style="font-size:28px;font-weight:800;letter-spacing:6px;padding:12px 20px;background:#1e293b;border-radius:12px;text-align:center;color:#38bdf8">${otp}</div>
            <p style="font-size:12px;color:#94a3b8;margin-top:16px">หากคุณไม่ได้ทำรายการนี้ สามารถเพิกเฉยอีเมลนี้ได้ทันที</p>
          </div>
        `,
      }),
    });
    if (!res.ok) {
      throw new Error('ส่งอีเมล OTP ไม่สำเร็จ กรุณาลองใหม่');
    }
    return { sent: true };
  }

  // Local dev / not configured yet: log OTP to server console cleanly
  console.log(`[OTP Recovery] email=${to} username=${username} otp=${otp}`);
  return { sent: false };
}

app.post('/api/auth/register', authRegisterLimiter, async (req, res) => {
  const { username, email, password, turnstile_token } = req.body || {};

  const turnstileCheck = await verifyTurnstileToken(turnstile_token, getClientIp(req));
  if (!turnstileCheck.ok) {
    return res.status(400).json({ error: turnstileCheck.error });
  }

  const cleanUser = String(username || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();

  if (!/^[a-zA-Z0-9_]{3,24}$/.test(cleanUser)) {
    return res
      .status(400)
      .json({ error: 'ชื่อผู้ใช้ต้องเป็นภาษาอังกฤษ ตัวเลข หรือ _ ความยาว 3–24 ตัวอักษร' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res
      .status(400)
      .json({ error: 'กรุณากรอกอีเมลให้ถูกต้อง (สำหรับรับรหัส OTP กู้คืนบัญชี)' });
  }
  if (typeof password !== 'string' || password.length < 6 || password.length > 72) {
    return res.status(400).json({ error: 'รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(cleanUser);
  if (existing) {
    return res.status(409).json({ error: 'ชื่อผู้ใช้นี้มีคนใช้งานแล้ว กรุณาใช้ชื่ออื่น' });
  }
  const existingEmail = db
    .prepare("SELECT id FROM users WHERE LOWER(email) = ? AND email != ''")
    .get(cleanEmail);
  if (existingEmail) {
    return res.status(409).json({ error: 'อีเมลนี้ถูกใช้สมัครสมาชิกแล้ว' });
  }

  // Automatically grant admin role to owner username "rexiz"
  const role = cleanUser.toLowerCase() === 'rexiz' ? 'admin' : 'user';
  const now = new Date().toISOString();
  const info = db
    .prepare(
      'INSERT INTO users (username, email, role, password_hash, points, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)'
    )
    .run(cleanUser, cleanEmail, role, hashPassword(password), now, now);

  const user = { id: Number(info.lastInsertRowid), username: cleanUser, email: cleanEmail, role, points: 0 };
  const token = signUserToken(user);
  res.status(201).json({ token, user });
});

app.post('/api/auth/login', authLoginLimiter, async (req, res) => {
  const { username, password, turnstile_token } = req.body || {};

  const turnstileCheck = await verifyTurnstileToken(turnstile_token, getClientIp(req));
  if (!turnstileCheck.ok) {
    return res.status(400).json({ error: turnstileCheck.error });
  }

  const cleanIdent = String(username || '').trim();
  const row = db
    .prepare(
      "SELECT id, username, email, role, password_hash, points FROM users WHERE username = ? OR (LOWER(email) = ? AND email != '')"
    )
    .get(cleanIdent, cleanIdent.toLowerCase());

  if (!row || !verifyPassword(String(password || ''), row.password_hash)) {
    return res.status(401).json({ error: 'ชื่อผู้ใช้ / อีเมล หรือรหัสผ่านไม่ถูกต้อง' });
  }

  const user = {
    id: row.id,
    username: row.username,
    email: row.email || '',
    role: row.role || 'user',
    points: row.points,
  };
  const token = signUserToken(user);
  res.json({ token, user });
});

app.post('/api/auth/forgot-password', authResetLimiter, async (req, res) => {
  const { email, turnstile_token } = req.body || {};
  const turnstileCheck = await verifyTurnstileToken(turnstile_token, getClientIp(req));
  if (!turnstileCheck.ok) {
    return res.status(400).json({ error: turnstileCheck.error });
  }

  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ error: 'กรุณากรอกอีเมลให้ถูกต้อง' });
  }

  const user = db
    .prepare("SELECT id, username, email FROM users WHERE LOWER(email) = ? AND email != ''")
    .get(cleanEmail);

  // Always return generic success to prevent email enumeration
  if (!user) {
    return res.json({
      ok: true,
      message: 'หากอีเมลนี้ลงทะเบียนไว้ ระบบได้ส่งรหัส OTP 6 หลักพร้อมชื่อผู้ใช้ไปที่อีเมลแล้ว',
    });
  }

  const otp = String(crypto.randomInt(100000, 999999));
  const otpHash = crypto.createHash('sha256').update(otp).digest('hex');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 10 * 60 * 1000).toISOString();

  db.prepare(
    'INSERT INTO password_resets (user_id, email, otp_hash, expires_at, used, created_at) VALUES (?, ?, ?, ?, 0, ?)'
  ).run(user.id, cleanEmail, otpHash, expiresAt, now.toISOString());

  try {
    const mail = await sendRecoveryOtpEmail({ to: cleanEmail, username: user.username, otp });
    res.json({
      ok: true,
      email_configured: mail.sent,
      message: mail.sent
        ? 'ส่งรหัส OTP 6 หลัก (พร้อมชื่อผู้ใช้) ไปที่อีเมลของคุณแล้ว กรุณาตรวจสอบกล่องจดหมาย'
        : 'สร้างรหัส OTP แล้ว (ยังไม่ได้ตั้งค่า RESEND_API_KEY บนเซิร์ฟเวอร์ — ดูรหัส OTP ได้ใน Server Log สำหรับทดสอบ)',
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'ส่งอีเมล OTP ไม่สำเร็จ' });
  }
});

app.post('/api/auth/reset-password', authResetLimiter, (req, res) => {
  const { email, otp, new_password } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanOtp = String(otp || '').trim();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ error: 'กรุณากรอกอีเมลให้ถูกต้อง' });
  }
  if (!/^\d{6}$/.test(cleanOtp)) {
    return res.status(400).json({ error: 'รหัส OTP ต้องเป็นตัวเลข 6 หลัก' });
  }
  if (typeof new_password !== 'string' || new_password.length < 6 || new_password.length > 72) {
    return res.status(400).json({ error: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร' });
  }

  const otpHash = crypto.createHash('sha256').update(cleanOtp).digest('hex');
  const record = db
    .prepare(
      'SELECT * FROM password_resets WHERE LOWER(email) = ? AND otp_hash = ? AND used = 0 ORDER BY id DESC LIMIT 1'
    )
    .get(cleanEmail, otpHash);

  if (!record || new Date(record.expires_at).getTime() < Date.now()) {
    return res.status(400).json({ error: 'รหัส OTP ไม่ถูกต้องหรือหมดอายุแล้ว กรุณาขอรหัสใหม่' });
  }

  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
      hashPassword(new_password),
      now,
      record.user_id
    );
    db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').run(record.id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const user = db.prepare('SELECT username FROM users WHERE id = ?').get(record.user_id);
  res.json({
    ok: true,
    username: user?.username || '',
    message: `ตั้งรหัสผ่านใหม่สำเร็จ! สามารถเข้าสู่ระบบด้วยชื่อผู้ใช้ "${user?.username || ''}" ได้เลย`,
  });
});

app.get('/api/auth/me', requireUser, (req, res) => {
  const row = db
    .prepare('SELECT id, username, email, role, points, created_at FROM users WHERE id = ?')
    .get(req.user.id);
  if (!row) return res.status(404).json({ error: 'ไม่พบบัญชีผู้ใช้' });

  const transactions = db
    .prepare(
      'SELECT id, method, trans_ref, amount, points_delta, status, note, created_at FROM topup_transactions WHERE user_id = ? ORDER BY id DESC LIMIT 30'
    )
    .all(row.id);

  const orders = db
    .prepare(
      'SELECT id, item_code, item_title, price_points, status, delivery_note, created_at FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 30'
    )
    .all(row.id);

  res.json({ user: row, transactions, orders });
});

app.put('/api/auth/profile', requireUser, (req, res) => {
  const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ error: 'กรุณากรอกอีเมลให้ถูกต้อง' });
  }
  const taken = db
    .prepare('SELECT id FROM users WHERE LOWER(email) = ? AND id != ?')
    .get(cleanEmail, req.user.id);
  if (taken) {
    return res.status(409).json({ error: 'อีเมลนี้ถูกใช้งานโดยบัญชีอื่นแล้ว' });
  }
  db.prepare('UPDATE users SET email = ?, updated_at = ? WHERE id = ?').run(
    cleanEmail,
    new Date().toISOString(),
    req.user.id
  );
  const updated = db
    .prepare('SELECT id, username, email, role, points, created_at FROM users WHERE id = ?')
    .get(req.user.id);
  res.json({ ok: true, user: updated });
});

app.post('/api/auth/change-password', requireUser, (req, res) => {
  const { current_password, new_password } = req.body || {};
  const row = db.prepare('SELECT id, password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!row || !verifyPassword(String(current_password || ''), row.password_hash)) {
    return res.status(400).json({ error: 'รหัสผ่านเดิมไม่ถูกต้อง' });
  }
  if (typeof new_password !== 'string' || new_password.length < 6 || new_password.length > 72) {
    return res.status(400).json({ error: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร' });
  }
  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
    hashPassword(new_password),
    new Date().toISOString(),
    req.user.id
  );
  res.json({ ok: true, message: 'เปลี่ยนรหัสผ่านเรียบร้อยแล้ว' });
});

// ========================
// AUTOMATIC TOP-UP: BANK SLIP (SLIP2GO / RDCW) & TRUEMONEY ANGPAO
// ========================

const topupLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  max: 15,
});

app.post(
  '/api/topup/slip',
  requireUser,
  topupLimiter,
  uploadImagesMemory.single('slip'),
  async (req, res) => {
    try {
      if (!req.file?.buffer) {
        return res.status(400).json({ error: 'กรุณาอัปโหลดรูปภาพสลิปโอนเงิน' });
      }

      const accountName = getSetting('topup_account_name', 'สุรศักดิ์ ทิวบุญเลี้ยง');
      const accountNo = getSetting('topup_account_no', '9790561431');
      const promptpay = getSetting('topup_promptpay', '0638794275');
      const maxAgeMinutes = Math.max(0, Number(getSetting('topup_slip_max_age_min', '15')) || 15);

      const slip = await verifyBankSlipImage({
        buffer: req.file.buffer,
        mimetype: req.file.mimetype,
        originalname: req.file.originalname || 'slip.jpg',
        accountName,
        accountNo,
        promptpay,
        maxAgeMinutes,
      });

      const transRefKey = `SLIP:${slip.transRef}`;
      const pointsToAdd = Math.floor(slip.amount);
      if (pointsToAdd <= 0) {
        return res.status(400).json({ error: 'ยอดเงินในสลิปต้องอย่างน้อย 1 บาท' });
      }

      const now = new Date().toISOString();
      db.exec('BEGIN IMMEDIATE');
      try {
        const dup = db
          .prepare('SELECT id FROM topup_transactions WHERE trans_ref = ?')
          .get(transRefKey);
        if (dup) {
          db.exec('ROLLBACK');
          return res.status(409).json({ error: 'สลิปนี้ถูกใช้งานไปแล้ว ไม่สามารถใช้ซ้ำได้' });
        }

        const user = db.prepare('SELECT id, points FROM users WHERE id = ?').get(req.user.id);
        if (!user) {
          db.exec('ROLLBACK');
          return res.status(401).json({ error: 'ไม่พบบัญชีผู้ใช้' });
        }

        const nextPoints = Number(user.points || 0) + pointsToAdd;
        db.prepare('UPDATE users SET points = ?, updated_at = ? WHERE id = ?').run(
          nextPoints,
          now,
          user.id
        );
        db.prepare(
          'INSERT INTO topup_transactions (user_id, method, trans_ref, amount, points_delta, status, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        ).run(
          user.id,
          `slip_${slip.provider}`,
          transRefKey,
          Math.round(slip.amount),
          pointsToAdd,
          'completed',
          `เติมบาทด้วยสลิปธนาคาร (${slip.provider.toUpperCase()})`,
          now
        );
        db.exec('COMMIT');

        res.json({
          ok: true,
          provider: slip.provider,
          amount: slip.amount,
          points_added: pointsToAdd,
          total_points: nextPoints,
          trans_ref: slip.transRef,
        });
      } catch (err) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
        if (/UNIQUE constraint failed/i.test(String(err?.message || ''))) {
          return res.status(409).json({ error: 'สลิปนี้ถูกใช้งานไปแล้ว ไม่สามารถใช้ซ้ำได้' });
        }
        throw err;
      }
    } catch (err) {
      res.status(400).json({ error: err.message || 'ตรวจสอบสลิปไม่สำเร็จ' });
    }
  }
);

app.post('/api/topup/truemoney', requireUser, topupLimiter, async (req, res) => {
  if (process.env.ENABLE_TRUEMONEY_TOPUP !== 'true') {
    return res.status(503).json({
      error: 'ช่องทาง TrueMoney ซองอั่งเปา ปิดปรับปรุงชั่วคราว กรุณาใช้การโอนเงิน / สลิปธนาคาร (0%) แทน',
    });
  }
  try {
    const voucherUrl = String(req.body?.voucher_url || '').trim();
    const hash = extractTrueMoneyVoucherHash(voucherUrl);
    if (!hash) {
      return res
        .status(400)
        .json({ error: 'กรุณาวางลิงก์ซองอั่งเปา TrueMoney ที่ถูกต้อง (https://gift.truemoney.com/campaign/?v=...)' });
    }

    const transRefKey = `TMN:${hash}`;
    const existing = db
      .prepare('SELECT id FROM topup_transactions WHERE trans_ref = ?')
      .get(transRefKey);
    if (existing) {
      return res.status(409).json({ error: 'ซองอั่งเปานี้ถูกใช้งานไปแล้ว' });
    }

    const shopPhone = (
      process.env.TRUEMONEY_PHONE || getSetting('topup_truemoney_phone', '0638794275')
    ).trim();

    const result = await redeemTrueMoneyVoucher(voucherUrl, shopPhone);
    if (result.points_credited <= 0) {
      return res.status(400).json({ error: 'ยอดบาทหลังหักค่าธรรมเนียมต้องมากกว่า 0' });
    }

    const now = new Date().toISOString();
    db.exec('BEGIN IMMEDIATE');
    try {
      const dup = db
        .prepare('SELECT id FROM topup_transactions WHERE trans_ref = ?')
        .get(transRefKey);
      if (dup) {
        db.exec('ROLLBACK');
        return res.status(409).json({ error: 'ซองอั่งเปานี้ถูกใช้งานไปแล้ว' });
      }

      const user = db.prepare('SELECT id, points FROM users WHERE id = ?').get(req.user.id);
      if (!user) {
        db.exec('ROLLBACK');
        return res.status(401).json({ error: 'ไม่พบบัญชีผู้ใช้' });
      }

      const nextPoints = Number(user.points || 0) + result.points_credited;
      db.prepare('UPDATE users SET points = ?, updated_at = ? WHERE id = ?').run(
        nextPoints,
        now,
        user.id
      );
      db.prepare(
        'INSERT INTO topup_transactions (user_id, method, trans_ref, amount, points_delta, status, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(
        user.id,
        'truemoney_angpao',
        transRefKey,
        Math.round(result.amount_baht),
        result.points_credited,
        'completed',
        `ซองอั่งเปา TrueMoney ฿${result.amount_baht} (หักค่าธรรมเนียม ${result.fee} บาท)`,
        now
      );
      db.exec('COMMIT');

      res.json({
        ok: true,
        amount_baht: result.amount_baht,
        fee: result.fee,
        points_added: result.points_credited,
        total_points: nextPoints,
      });
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      if (/UNIQUE constraint failed/i.test(String(err?.message || ''))) {
        return res.status(409).json({ error: 'ซองอั่งเปานี้ถูกใช้งานไปแล้ว' });
      }
      throw err;
    }
  } catch (err) {
    res.status(400).json({ error: err.message || 'แลกซองอั่งเปาไม่สำเร็จ' });
  }
});

app.post(
  '/api/admin/topup/blacklist-slip',
  requireAdmin,
  adminActionLimiter,
  uploadImagesMemory.single('slip'),
  async (req, res) => {
    try {
      let transRef = String(req.body?.trans_ref || '').trim();
      let amount = 0;

      if (req.file?.buffer) {
        const slip = await verifyBankSlipImage({
          buffer: req.file.buffer,
          mimetype: req.file.mimetype,
          originalname: req.file.originalname || 'slip.jpg',
          skipReceiverAndAgeCheck: true,
        });
        transRef = slip.transRef;
        amount = Math.round(slip.amount || 0);
      }

      if (!transRef) {
        return res.status(400).json({ error: 'กรุณาอัปโหลดรูปสลิปหรือระบุรหัสอ้างอิง transRef' });
      }

      const transRefKey = transRef.startsWith('SLIP:') ? transRef : `SLIP:${transRef}`;
      const existing = db
        .prepare('SELECT id FROM topup_transactions WHERE trans_ref = ?')
        .get(transRefKey);
      if (existing) {
        return res.json({ ok: true, already_locked: true, trans_ref: transRef });
      }

      const adminUser =
        db.prepare("SELECT id FROM users WHERE LOWER(username) = 'rexiz' LIMIT 1").get() ||
        db.prepare('SELECT id FROM users ORDER BY id ASC LIMIT 1').get();
      if (!adminUser) {
        return res.status(400).json({ error: 'ต้องมีบัญชีผู้ใช้อย่างน้อย 1 บัญชีในระบบก่อน' });
      }

      const now = new Date().toISOString();
      db.prepare(
        'INSERT INTO topup_transactions (user_id, method, trans_ref, amount, points_delta, status, note, created_at) VALUES (?, ?, ?, ?, 0, ?, ?, ?)'
      ).run(
        adminUser.id,
        'slip_blacklist',
        transRefKey,
        amount,
        'blacklisted',
        String(req.body?.note || 'ล็อกสลิปโอนตรงทางแชทกันเติมซ้ำ').trim(),
        now
      );

      res.json({ ok: true, locked: true, trans_ref: transRef, amount });
    } catch (err) {
      res.status(400).json({ error: err.message || 'ล็อกสลิปไม่สำเร็จ' });
    }
  }
);

// ========================
// ADMIN AUTH & SETTINGS
// ========================

app.post('/api/admin/login', loginLimiter, async (req, res) => {
  const { password, turnstile_token } = req.body || {};

  const turnstileCheck = await verifyTurnstileToken(turnstile_token, getClientIp(req));
  if (!turnstileCheck.ok) {
    return res.status(400).json({ error: turnstileCheck.error });
  }

  const storedHash = getSetting('admin_password_hash');
  if (!verifyPassword(String(password || ''), storedHash)) {
    return res.status(401).json({ error: 'รหัสผ่านแอดมินไม่ถูกต้อง' });
  }
  const token = signAdminToken();
  res.json({ token });
});

app.get('/api/admin/me', requireAdmin, (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/admin/change-password', requireAdmin, (req, res) => {
  const { current_password, new_password } = req.body || {};
  const storedHash = getSetting('admin_password_hash');
  if (!verifyPassword(String(current_password || ''), storedHash)) {
    return res.status(400).json({ error: 'รหัสผ่านเดิมไม่ถูกต้อง' });
  }
  if (typeof new_password !== 'string' || new_password.length < 8) {
    return res.status(400).json({ error: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 8 ตัวอักษร' });
  }
  setSetting('admin_password_hash', hashPassword(new_password));
  setSetting('auth_secret', crypto.randomBytes(32).toString('hex'));
  const token = signAdminToken();
  res.json({ ok: true, token });
});

app.get('/api/admin/settings', requireAdmin, (_req, res) => {
  res.json(getAdminSettings());
});

app.put('/api/admin/settings', requireAdmin, (req, res) => {
  const body = req.body || {};
  for (const key of ADMIN_EDITABLE_SETTING_KEYS) {
    if (key in body) {
      if (key === 'installment_min_price') {
        const num = Math.max(0, parseInt(body[key], 10) || 0);
        setSetting(key, String(num));
      } else {
        setSetting(key, String(body[key] ?? '').trim());
      }
    }
  }
  res.json(getAdminSettings());
});

// ========================
// ADMIN GOLDEN SPATULA IMPORT & CRUD
// ========================

app.post(
  '/api/admin/parse-handoff',
  requireAdmin,
  adminActionLimiter,
  uploadJsonMemory.array('files', 15),
  (req, res) => {
    try {
      const payloads = [];
      for (const file of req.files || []) {
        const text = file.buffer.toString('utf8').replace(/^\uFEFF/, '');
        const parsed = JSON.parse(text);
        payloads.push({ filename: file.originalname, data: parsed });
      }
      if (req.body?.raw_json) {
        const parsed = JSON.parse(String(req.body.raw_json).replace(/^\uFEFF/, ''));
        payloads.push({ filename: 'pasted.json', data: parsed });
      }
      const merged = mergeHandoffPayloads(payloads);
      res.json(merged);
    } catch (err) {
      res.status(400).json({ error: err.message || 'อ่านไฟล์ detail.json ไม่สำเร็จ' });
    }
  }
);

app.post(
  '/api/admin/upload-images',
  requireAdmin,
  adminActionLimiter,
  uploadImagesMemory.array('images', 12),
  async (req, res) => {
    try {
      const files = req.files || [];
      if (!files.length) {
        return res.status(400).json({ error: 'กรุณาเลือกรูปภาพอย่างน้อย 1 รูป' });
      }

      const uploaded = [];
      const uploadedFiles = [];
      let detectedFromFilename = { price: null, code: null };

      for (const file of files) {
        if (!detectedFromFilename.code || detectedFromFilename.price === null) {
          const parsed = parsePosterFilename(file.originalname);
          if (parsed.code && !detectedFromFilename.code) detectedFromFilename.code = parsed.code;
          if (parsed.price !== null && detectedFromFilename.price === null) {
            detectedFromFilename.price = parsed.price;
          }
        }

        const origExt = path.extname(file.originalname || '').toLowerCase();
        const isGif = file.mimetype === 'image/gif' || origExt === '.gif';
        let isAnimatedWebp = false;
        if (!isGif && (file.mimetype === 'image/webp' || origExt === '.webp')) {
          try {
            const meta = await sharp(file.buffer, { animated: true }).metadata();
            if ((meta.pages || 1) > 1) isAnimatedWebp = true;
          } catch {
            // fallback to normal sharp processing
          }
        }

        let outName;
        if (isGif) {
          outName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.gif`;
          fs.writeFileSync(path.join(UPLOADS_DIR, outName), file.buffer);
        } else if (isAnimatedWebp) {
          outName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.webp`;
          fs.writeFileSync(path.join(UPLOADS_DIR, outName), file.buffer);
        } else {
          outName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.webp`;
          const outPath = path.join(UPLOADS_DIR, outName);
          await sharp(file.buffer)
            .rotate()
            .resize({ width: 1600, height: 2400, fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 84 })
            .toFile(outPath);
        }

        const url = `/uploads/${outName}`;
        uploaded.push(url);
        uploadedFiles.push({ url, original_name: file.originalname });
      }

      res.json({ images: uploaded, uploaded_files: uploadedFiles, detected: detectedFromFilename });
    } catch (err) {
      res.status(400).json({ error: `อัปโหลดรูปภาพไม่สำเร็จ: ${err.message}` });
    }
  }
);

app.get('/api/admin/listings', requireAdmin, (_req, res) => {
  const rows = db
    .prepare(`
      SELECT * FROM listings
      ORDER BY
        CASE status
          WHEN 'available' THEN 0
          WHEN 'reserved' THEN 1
          ELSE 2
        END ASC,
        sort_priority DESC,
        id DESC
    `)
    .all()
    .map(serializeListing);
  res.json({ listings: rows });
});

function sanitizeNullableInt(v) {
  if (v === '' || v === null || v === undefined) return null;
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function sanitizeAllowInstallment(v) {
  if (v === null || v === undefined || v === '' || v === 'auto') return null;
  if (v === true || v === 1 || v === '1' || v === 'true') return 1;
  return 0;
}

app.post('/api/admin/listings', requireAdmin, (req, res) => {
  const b = req.body || {};
  const game = String(b.game || 'golden_spatula').trim();
  const code = String(b.code || '').trim();
  const title = String(b.title || '').trim();
  const status = ['available', 'reserved', 'sold'].includes(b.status) ? b.status : 'available';

  if (!code) return res.status(400).json({ error: 'กรุณาระบุรหัสไอดี (เช่น GS0065)' });
  if (!title) return res.status(400).json({ error: 'กรุณาระบุชื่อรายการสินค้า' });

  const price_cash = Math.max(0, parseInt(b.price_cash, 10) || 0);
  const allow_installment = sanitizeAllowInstallment(b.allow_installment);
  const installment_down = sanitizeNullableInt(b.installment_down);
  const installment_months = sanitizeNullableInt(b.installment_months);
  const installment_monthly = sanitizeNullableInt(b.installment_monthly);
  const installment_interest = sanitizeNullableInt(b.installment_interest);
  const installment_max_months = sanitizeNullableInt(b.installment_max_months);
  const installment_note = String(b.installment_note || '').trim();
  const rank_label = String(b.rank_label || '').trim();
  const bind_status = String(b.bind_status || '').trim();
  const description = String(b.description || '').trim();
  const images = Array.isArray(b.images) ? b.images.filter((u) => typeof u === 'string') : [];
  const counts = b.counts && typeof b.counts === 'object' ? b.counts : {};
  const owned_items = Array.isArray(b.owned_items) ? b.owned_items : [];
  const sort_priority = parseInt(b.sort_priority, 10) || 0;

  const search_text = buildListingSearchText({
    code,
    title,
    rank_label,
    bind_status,
    description,
    owned_items,
  });

  const now = new Date().toISOString();
  const info = db
    .prepare(`
      INSERT INTO listings (
        game, code, title, status, price_cash,
        allow_installment, installment_down, installment_months, installment_monthly,
        installment_interest, installment_max_months, installment_note,
        rank_label, bind_status, description,
        images_json, counts_json, owned_items_json, search_text,
        sort_priority, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      game,
      code,
      title,
      status,
      price_cash,
      allow_installment,
      installment_down,
      installment_months,
      installment_monthly,
      installment_interest,
      installment_max_months,
      installment_note,
      rank_label,
      bind_status,
      description,
      JSON.stringify(images),
      JSON.stringify(counts),
      JSON.stringify(owned_items),
      search_text,
      sort_priority,
      now,
      now
    );

  const created = db.prepare('SELECT * FROM listings WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(serializeListing(created));
});

function normalizeBulkCode(raw = '') {
  const s = String(raw || '').trim().toUpperCase();
  if (!s) return null;
  const gs = s.match(/^GS#?(\d{1,6})$/i);
  if (gs) return `GS${gs[1].padStart(4, '0')}`;
  if (/^[A-Z]{2,6}\d{2,6}$/.test(s)) return s;
  return null;
}

function detectBulkCodeFromFilename(filename = '') {
  const full = String(filename || '');
  const base = full.split(/[\\/]/).pop() || '';
  const fromPoster = parsePosterFilename(base);
  if (fromPoster.code) return { code: fromPoster.code.toUpperCase(), price: fromPoster.price };
  const gsMatch = full.match(/GS#?(\d{2,6})/i);
  if (gsMatch) return { code: `GS${gsMatch[1].padStart(4, '0')}`, price: null };
  const numMatch = base.match(/(?:^|[_\-\s])(\d{3,4})(?:\D|$)/);
  if (numMatch) return { code: `GS${numMatch[1].padStart(4, '0')}`, price: null };
  return { code: null, price: null };
}

function isDetailJsonObj(obj) {
  return Boolean(obj && typeof obj === 'object' && !Array.isArray(obj) && Array.isArray(obj.items) && typeof obj.steps === 'object');
}

function isPriceJsonObj(obj, filename = '') {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  if (obj.listing && typeof obj.listing === 'object') return true;
  if (
    'price_cash' in obj ||
    'allow_installment' in obj ||
    'installment_down' in obj ||
    'installment_monthly' in obj ||
    'rank_label' in obj ||
    'bind_status' in obj
  ) {
    return true;
  }
  return /^price_/i.test(String(filename).split(/[\\/]/).pop() || '');
}

function ingestBulkJsonEntry(entry, filename, fallbackCode, ensureGroup) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
  const rawCode =
    normalizeBulkCode(entry?.account || entry?.code || entry?.listing?.account || entry?.listing?.code) ||
    fallbackCode;
  if (!rawCode) return false;

  if (isDetailJsonObj(entry)) {
    const g = ensureGroup(rawCode);
    g.infoPayloads.push({ filename, data: entry });
    return true;
  }
  if (isPriceJsonObj(entry, filename)) {
    const g = ensureGroup(rawCode);
    g.priceObj = entry.listing && typeof entry.listing === 'object' ? entry.listing : entry;
    return true;
  }
  return false;
}

function detectBulkStatusFromFilename(filename = '') {
  const base = String(filename);
  if (base.includes('ขายแล้ว') || base.includes('ออกแล้ว')) return 'sold';
  if (base.includes('ผ่อน') || base.includes('ติดผ่อน')) return 'reserved';
  return 'available';
}

app.post(
  '/api/admin/listings/bulk-import',
  requireAdmin,
  adminActionLimiter,
  uploadBulkMemory.array('files', 300),
  async (req, res) => {
    try {
      const files = req.files || [];
      if (!files.length) {
        return res.status(400).json({ error: 'กรุณาเลือกไฟล์รูปภาพหรือ JSON อย่างน้อย 1 ไฟล์' });
      }

      // Group files by normalized account code (GSXXXX)
      const groups = new Map();
      const unmatched = [];

      const ensureGroup = (code) => {
        const key = code.toUpperCase();
        if (!groups.has(key)) {
          groups.set(key, {
            code: key,
            images: [],
            infoPayloads: [],
            priceObj: null,
            filenamePrice: null,
            filenameStatus: 'available',
          });
        }
        return groups.get(key);
      };

      for (const file of files) {
        const isImg = ALLOWED_IMAGE_MIMES.has(file.mimetype);
        if (isImg) {
          const { code, price } = detectBulkCodeFromFilename(file.originalname);
          if (!code) {
            unmatched.push(file.originalname);
            continue;
          }
          const g = ensureGroup(code);
          g.images.push(file);
          if (price !== null && g.filenamePrice === null) g.filenamePrice = price;
          const st = detectBulkStatusFromFilename(file.originalname);
          if (st !== 'available') g.filenameStatus = st;
        } else {
          // Parse JSON file (detail.json / handoff.json, Price JSON, or batch arrays/maps)
          let parsed;
          try {
            parsed = JSON.parse(file.buffer.toString('utf8').replace(/^\uFEFF/, ''));
          } catch {
            unmatched.push(`${file.originalname} (JSON เสีย)`);
            continue;
          }

          const fileCode = detectBulkCodeFromFilename(file.originalname).code;
          let matchedAny = false;

          if (Array.isArray(parsed)) {
            for (const item of parsed) {
              if (ingestBulkJsonEntry(item, file.originalname, null, ensureGroup)) {
                matchedAny = true;
              }
            }
          } else if (parsed && typeof parsed === 'object') {
            if (isDetailJsonObj(parsed) || isPriceJsonObj(parsed, file.originalname)) {
              matchedAny = ingestBulkJsonEntry(parsed, file.originalname, fileCode, ensureGroup);
            } else if (Array.isArray(parsed.listings) || Array.isArray(parsed.accounts)) {
              const list = Array.isArray(parsed.listings) ? parsed.listings : parsed.accounts;
              for (const item of list) {
                if (ingestBulkJsonEntry(item, file.originalname, null, ensureGroup)) {
                  matchedAny = true;
                }
              }
            } else {
              // Support map keyed by GS code: { "GS0001": { price_cash: 1500, ... }, ... }
              for (const [k, v] of Object.entries(parsed)) {
                const keyCode = normalizeBulkCode(k);
                if (keyCode && v && typeof v === 'object') {
                  if (ingestBulkJsonEntry(v, file.originalname, keyCode, ensureGroup)) {
                    matchedAny = true;
                  }
                }
              }
            }
          }

          if (!matchedAny) {
            unmatched.push(file.originalname);
          }
        }
      }

      const results = { inserted: 0, updated: 0, items: [], unmatched };
      const now = new Date().toISOString();

      for (const g of groups.values()) {
        // Compress & save images
        const imageUrls = [];
        for (const imgFile of g.images) {
          const hash = crypto.createHash('sha1').update(imgFile.buffer).digest('hex').slice(0, 10);
          const outName = `${g.code.toLowerCase()}-${hash}.webp`;
          const outPath = path.join(UPLOADS_DIR, outName);
          if (!fs.existsSync(outPath)) {
            await sharp(imgFile.buffer)
              .rotate()
              .resize({ width: 1600, height: 2400, fit: 'inside', withoutEnlargement: true })
              .webp({ quality: 84 })
              .toFile(outPath);
          }
          imageUrls.push(`/uploads/${outName}`);
        }

        // Merge INFO / handoff JSON if provided
        let merged = null;
        if (g.infoPayloads.length > 0) {
          merged = mergeHandoffPayloads(g.infoPayloads);
        }

        const existing = db
          .prepare('SELECT * FROM listings WHERE game = ? AND UPPER(code) = ?')
          .get('golden_spatula', g.code);

        const p = g.priceObj || {};
        const price_cash =
          p.price_cash !== undefined && p.price_cash !== null && p.price_cash !== ''
            ? Math.max(0, parseInt(p.price_cash, 10) || 0)
            : g.filenamePrice !== null
              ? g.filenamePrice
              : existing
                ? existing.price_cash
                : 0;

        const allow_installment =
          'allow_installment' in p
            ? sanitizeAllowInstallment(p.allow_installment)
            : existing
              ? existing.allow_installment
              : null;

        const installment_down =
          'installment_down' in p
            ? sanitizeNullableInt(p.installment_down)
            : existing
              ? existing.installment_down
              : null;
        const installment_months =
          'installment_months' in p
            ? sanitizeNullableInt(p.installment_months)
            : existing
              ? existing.installment_months
              : null;
        const installment_monthly =
          'installment_monthly' in p
            ? sanitizeNullableInt(p.installment_monthly)
            : existing
              ? existing.installment_monthly
              : null;
        const installment_interest =
          'installment_interest' in p
            ? sanitizeNullableInt(p.installment_interest)
            : existing
              ? existing.installment_interest
              : null;
        const installment_max_months =
          'installment_max_months' in p
            ? sanitizeNullableInt(p.installment_max_months)
            : existing
              ? existing.installment_max_months
              : null;
        const installment_note =
          'installment_note' in p
            ? String(p.installment_note || '').trim()
            : existing
              ? existing.installment_note
              : '';
        const rank_label =
          'rank_label' in p && p.rank_label !== null
            ? String(p.rank_label).trim()
            : existing
              ? existing.rank_label
              : '';
        const bind_status =
          'bind_status' in p && p.bind_status !== null
            ? String(p.bind_status).trim()
            : existing
              ? existing.bind_status
              : 'สะอาด ยกเมล์ไก่ สามารถยกเลิกผูก';
        const description = existing ? existing.description : '';

        const finalImages =
          imageUrls.length > 0
            ? imageUrls
            : existing
              ? JSON.parse(existing.images_json || '[]')
              : [];
        const finalCounts = merged
          ? merged.counts
          : existing
            ? JSON.parse(existing.counts_json || '{}')
            : {};
        const finalOwned = merged
          ? merged.owned_items
          : existing
            ? JSON.parse(existing.owned_items_json || '[]')
            : [];
        const title = merged?.suggested_title
          ? merged.suggested_title
          : existing
            ? existing.title
            : `ไอดี Golden Spatula ${g.code}`;
        const status = existing ? existing.status : g.filenameStatus;

        const search_text = buildListingSearchText({
          code: g.code,
          title,
          rank_label,
          bind_status,
          description,
          owned_items: finalOwned,
        });

        if (existing) {
          db.prepare(`
            UPDATE listings SET
              title = ?, price_cash = ?, allow_installment = ?,
              installment_down = ?, installment_months = ?, installment_monthly = ?,
              installment_interest = ?, installment_max_months = ?, installment_note = ?,
              rank_label = ?, bind_status = ?,
              images_json = ?, counts_json = ?, owned_items_json = ?, search_text = ?,
              updated_at = ?
            WHERE id = ?
          `).run(
            title,
            price_cash,
            allow_installment,
            installment_down,
            installment_months,
            installment_monthly,
            installment_interest,
            installment_max_months,
            installment_note,
            rank_label,
            bind_status,
            JSON.stringify(finalImages),
            JSON.stringify(finalCounts),
            JSON.stringify(finalOwned),
            search_text,
            now,
            existing.id
          );
          results.updated++;
          results.items.push({ code: g.code, action: 'updated', price_cash });
        } else {
          db.prepare(`
            INSERT INTO listings (
              game, code, title, status, price_cash,
              allow_installment, installment_down, installment_months, installment_monthly,
              installment_interest, installment_max_months, installment_note,
              rank_label, bind_status, description,
              images_json, counts_json, owned_items_json, search_text,
              sort_priority, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            'golden_spatula',
            g.code,
            title,
            status,
            price_cash,
            allow_installment,
            installment_down,
            installment_months,
            installment_monthly,
            installment_interest,
            installment_max_months,
            installment_note,
            rank_label,
            bind_status,
            description,
            JSON.stringify(finalImages),
            JSON.stringify(finalCounts),
            JSON.stringify(finalOwned),
            search_text,
            0,
            now,
            now
          );
          results.inserted++;
          results.items.push({ code: g.code, action: 'inserted', price_cash });
        }
      }

      res.json(results);
    } catch (err) {
      res.status(400).json({ error: `นำเข้าหลายไอดีไม่สำเร็จ: ${err.message}` });
    }
  }
);

app.put('/api/admin/listings/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM listings WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'ไม่พบรายการสินค้า' });

  const b = req.body || {};
  const game = String(b.game ?? existing.game).trim();
  const code = String(b.code ?? existing.code).trim();
  const title = String(b.title ?? existing.title).trim();
  const status = ['available', 'reserved', 'sold'].includes(b.status) ? b.status : existing.status;

  if (!code) return res.status(400).json({ error: 'กรุณาระบุรหัสไอดี' });
  if (!title) return res.status(400).json({ error: 'กรุณาระบุชื่อรายการสินค้า' });

  const price_cash =
    b.price_cash !== undefined ? Math.max(0, parseInt(b.price_cash, 10) || 0) : existing.price_cash;
  const allow_installment =
    'allow_installment' in b
      ? sanitizeAllowInstallment(b.allow_installment)
      : existing.allow_installment;
  const installment_down =
    'installment_down' in b ? sanitizeNullableInt(b.installment_down) : existing.installment_down;
  const installment_months =
    'installment_months' in b
      ? sanitizeNullableInt(b.installment_months)
      : existing.installment_months;
  const installment_monthly =
    'installment_monthly' in b
      ? sanitizeNullableInt(b.installment_monthly)
      : existing.installment_monthly;
  const installment_interest =
    'installment_interest' in b
      ? sanitizeNullableInt(b.installment_interest)
      : existing.installment_interest;
  const installment_max_months =
    'installment_max_months' in b
      ? sanitizeNullableInt(b.installment_max_months)
      : existing.installment_max_months;
  const installment_note =
    b.installment_note !== undefined ? String(b.installment_note).trim() : existing.installment_note;
  const rank_label =
    b.rank_label !== undefined ? String(b.rank_label).trim() : existing.rank_label;
  const bind_status =
    b.bind_status !== undefined ? String(b.bind_status).trim() : existing.bind_status;
  const description =
    b.description !== undefined ? String(b.description).trim() : existing.description;
  const images = Array.isArray(b.images)
    ? b.images.filter((u) => typeof u === 'string')
    : JSON.parse(existing.images_json || '[]');
  const counts =
    b.counts && typeof b.counts === 'object'
      ? b.counts
      : JSON.parse(existing.counts_json || '{}');
  const owned_items = Array.isArray(b.owned_items)
    ? b.owned_items
    : JSON.parse(existing.owned_items_json || '[]');
  const sort_priority =
    b.sort_priority !== undefined ? parseInt(b.sort_priority, 10) || 0 : existing.sort_priority;

  const search_text = buildListingSearchText({
    code,
    title,
    rank_label,
    bind_status,
    description,
    owned_items,
  });

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE listings SET
      game = ?, code = ?, title = ?, status = ?, price_cash = ?,
      allow_installment = ?, installment_down = ?, installment_months = ?, installment_monthly = ?,
      installment_interest = ?, installment_max_months = ?, installment_note = ?,
      rank_label = ?, bind_status = ?, description = ?,
      images_json = ?, counts_json = ?, owned_items_json = ?, search_text = ?,
      sort_priority = ?, updated_at = ?
    WHERE id = ?
  `).run(
    game,
    code,
    title,
    status,
    price_cash,
    allow_installment,
    installment_down,
    installment_months,
    installment_monthly,
    installment_interest,
    installment_max_months,
    installment_note,
    rank_label,
    bind_status,
    description,
    JSON.stringify(images),
    JSON.stringify(counts),
    JSON.stringify(owned_items),
    search_text,
    sort_priority,
    now,
    id
  );

  const updated = db.prepare('SELECT * FROM listings WHERE id = ?').get(id);
  res.json(serializeListing(updated));
});

app.patch('/api/admin/listings/:id/status', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body || {};
  if (!['available', 'reserved', 'sold'].includes(status)) {
    return res.status(400).json({ error: 'สถานะไม่ถูกต้อง' });
  }
  const existing = db.prepare('SELECT id FROM listings WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'ไม่พบรายการสินค้า' });

  db.prepare('UPDATE listings SET status = ?, updated_at = ? WHERE id = ?').run(
    status,
    new Date().toISOString(),
    id
  );
  const updated = db.prepare('SELECT * FROM listings WHERE id = ?').get(id);
  res.json(serializeListing(updated));
});

app.delete('/api/admin/listings/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM listings WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'ไม่พบรายการสินค้า' });

  db.prepare('DELETE FROM listings WHERE id = ?').run(id);

  // Clean up local uploaded files for this listing
  try {
    const imgs = JSON.parse(existing.images_json || '[]');
    for (const url of imgs) {
      if (typeof url === 'string' && url.startsWith('/uploads/')) {
        const filename = path.basename(url);
        const full = path.join(UPLOADS_DIR, filename);
        if (fs.existsSync(full)) fs.unlinkSync(full);
      }
    }
  } catch {
    // ignore cleanup error
  }

  res.json({ ok: true });
});

// ========================
// ADMIN STATUS SYNC (gs-status.json V3 > V2 > V1) & USER POINTS
// ========================

app.post('/api/admin/listings/sync-status', requireAdmin, adminActionLimiter, (req, res) => {
  try {
    const rawInput = req.body?.data ?? (req.body?.raw_json ? JSON.parse(String(req.body.raw_json).replace(/^\uFEFF/, '')) : req.body);
    if (!rawInput || typeof rawInput !== 'object') {
      return res.status(400).json({ error: 'ข้อมูล JSON สถานะไม่ถูกต้อง' });
    }

    const statusMap = {
      'พร้อมขาย': 'available',
      'ว่าง': 'available',
      available: 'available',
      'กำลังผ่อน': 'reserved',
      'จองแล้ว': 'reserved',
      reserved: 'reserved',
      'ขายแล้ว': 'sold',
      sold: 'sold',
    };

    const records = Array.isArray(rawInput)
      ? rawInput
      : rawInput.by_code && typeof rawInput.by_code === 'object'
        ? Object.values(rawInput.by_code)
        : Array.isArray(rawInput.items)
          ? rawInput.items
          : [];

    const bestByCode = new Map();
    for (const item of records) {
      if (!item || typeof item !== 'object') continue;
      const rawTag = String(item.tag || item.title || item.code || item.account || '').trim();
      const m = rawTag.match(/GS#?(\d{2,6})(?:\s*V(\d+))?/i);
      if (!m) continue;
      const code = `GS${m[1].padStart(4, '0')}`;
      const ver =
        typeof item.version === 'number' && Number.isFinite(item.version)
          ? item.version
          : m[2]
            ? parseInt(m[2], 10)
            : 1;
      const rawSt = String(item.status || item.status_th || '').trim();
      const mapped = statusMap[rawSt.toLowerCase()] || statusMap[rawSt];
      if (!mapped) continue;

      const prev = bestByCode.get(code);
      if (!prev || ver > prev.ver) {
        bestByCode.set(code, {
          code,
          ver,
          tag: rawTag,
          status: mapped,
          cost: Number.isFinite(Number(item.cost)) ? Math.max(0, Math.round(Number(item.cost))) : null,
          sell_price: Number.isFinite(Number(item.sell_price)) && Number(item.sell_price) > 0
            ? Math.round(Number(item.sell_price))
            : null,
          sold_at: item.sold_at ? String(item.sold_at).trim() : '',
        });
      }
    }

    const now = new Date().toISOString();
    const updateFullStmt = db.prepare(
      'UPDATE listings SET status = ?, cost_price = COALESCE(?, cost_price), sold_at = ?, updated_at = ? WHERE id = ?'
    );
    const updateCostOnlyStmt = db.prepare(
      'UPDATE listings SET cost_price = COALESCE(?, cost_price), sold_at = ? WHERE id = ?'
    );
    const existingRows = db.prepare('SELECT id, code, status, cost_price, sold_at FROM listings').all();
    const byUpper = new Map(existingRows.map((r) => [r.code.toUpperCase(), r]));

    const changes = [];
    let unchanged = 0;
    let costUpdated = 0;

    db.exec('BEGIN');
    try {
      for (const [code, info] of bestByCode.entries()) {
        const row = byUpper.get(code);
        if (!row) continue;
        const nextSoldAt = info.sold_at || row.sold_at || '';
        const costChanged = info.cost !== null && info.cost !== Number(row.cost_price || 0);
        const soldAtChanged = nextSoldAt !== String(row.sold_at || '');
        if (row.status === info.status) {
          if (costChanged || soldAtChanged) {
            updateCostOnlyStmt.run(info.cost, nextSoldAt, row.id);
            costUpdated++;
          } else {
            unchanged++;
          }
          continue;
        }
        updateFullStmt.run(info.status, info.cost, nextSoldAt, now, row.id);
        changes.push({ code, from: row.status, to: info.status, tag: info.tag, version: info.ver });
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({
      total_parsed: bestByCode.size,
      updated: changes.length,
      cost_updated: costUpdated,
      unchanged,
      changes,
    });
  } catch (err) {
    res.status(400).json({ error: `อัปเดตสถานะไม่สำเร็จ: ${err.message}` });
  }
});

app.get('/api/admin/users', requireAdmin, (_req, res) => {
  const users = db
    .prepare(`
      SELECT u.id, u.username, u.email, u.role, u.points, u.created_at, u.updated_at,
        (SELECT COUNT(*) FROM topup_transactions t WHERE t.user_id = u.id) as tx_count,
        (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) as order_count
      FROM users u
      ORDER BY CASE u.role WHEN 'admin' THEN 0 WHEN 'staff' THEN 1 ELSE 2 END ASC, u.id DESC
    `)
    .all();
  res.json({ users });
});

app.delete('/api/admin/orders/:id', requireAdmin, adminActionLimiter, (req, res) => {
  const orderId = parseInt(req.params.id, 10);
  if (!Number.isFinite(orderId) || orderId <= 0) {
    return res.status(400).json({ error: 'รหัสออเดอร์ไม่ถูกต้อง' });
  }
  const existing = db.prepare('SELECT id FROM orders WHERE id = ?').get(orderId);
  if (!existing) return res.status(404).json({ error: 'ไม่พบออเดอร์นี้' });
  db.prepare('DELETE FROM orders WHERE id = ?').run(orderId);
  res.json({ ok: true, deleted_id: orderId });
});

app.get('/api/admin/users/:id/details', requireAdmin, (req, res) => {
  const userId = Number(req.params.id);
  const user = db
    .prepare('SELECT id, username, email, role, points, created_at, updated_at FROM users WHERE id = ?')
    .get(userId);
  if (!user) return res.status(404).json({ error: 'ไม่พบบัญชีสมาชิกนี้' });

  const orders = db
    .prepare(
      'SELECT id, item_code, item_title, price_points, status, delivery_note, created_at FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 100'
    )
    .all(userId);

  const transactions = db
    .prepare(
      'SELECT id, method, trans_ref, amount, points_delta, status, note, created_at FROM topup_transactions WHERE user_id = ? ORDER BY id DESC LIMIT 100'
    )
    .all(userId);

  res.json({ user, orders, transactions });
});

app.patch('/api/admin/users/:id', requireAdmin, adminActionLimiter, (req, res) => {
  const userId = Number(req.params.id);
  const existing = db
    .prepare('SELECT id, username, email, role, points FROM users WHERE id = ?')
    .get(userId);
  if (!existing) return res.status(404).json({ error: 'ไม่พบบัญชีสมาชิกนี้' });

  const { username, email, new_password } = req.body || {};
  let nextUsername = existing.username;
  let nextEmail = existing.email || '';

  if (username !== undefined) {
    const cleanUser = String(username || '').trim();
    if (!/^[a-zA-Z0-9_]{3,24}$/.test(cleanUser)) {
      return res
        .status(400)
        .json({ error: 'ชื่อผู้ใช้ต้องเป็นภาษาอังกฤษ ตัวเลข หรือ _ ความยาว 3–24 ตัวอักษร' });
    }
    if (existing.username.toLowerCase() === 'rexiz' && cleanUser.toLowerCase() !== 'rexiz') {
      return res.status(400).json({ error: 'ไม่สามารถเปลี่ยนชื่อบัญชีหลัก rexiz ได้' });
    }
    const dupUser = db
      .prepare('SELECT id FROM users WHERE LOWER(username) = ? AND id != ?')
      .get(cleanUser.toLowerCase(), userId);
    if (dupUser) {
      return res.status(409).json({ error: 'ชื่อผู้ใช้นี้มีคนใช้งานแล้ว' });
    }
    nextUsername = cleanUser;
  }

  if (email !== undefined) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'รูปแบบอีเมลไม่ถูกต้อง' });
    }
    if (cleanEmail) {
      const dupEmail = db
        .prepare("SELECT id FROM users WHERE LOWER(email) = ? AND email != '' AND id != ?")
        .get(cleanEmail, userId);
      if (dupEmail) {
        return res.status(409).json({ error: 'อีเมลนี้ถูกใช้งานโดยบัญชีอื่นแล้ว' });
      }
    }
    nextEmail = cleanEmail;
  }

  let nextPwHash = null;
  if (new_password !== undefined && String(new_password) !== '') {
    const pw = String(new_password);
    if (pw.length < 6 || pw.length > 72) {
      return res.status(400).json({ error: 'รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 6 ตัวอักษร' });
    }
    nextPwHash = hashPassword(pw);
  }

  const now = new Date().toISOString();
  if (nextPwHash) {
    db.prepare(
      'UPDATE users SET username = ?, email = ?, password_hash = ?, updated_at = ? WHERE id = ?'
    ).run(nextUsername, nextEmail, nextPwHash, now, userId);
  } else {
    db.prepare('UPDATE users SET username = ?, email = ?, updated_at = ? WHERE id = ?').run(
      nextUsername,
      nextEmail,
      now,
      userId
    );
  }

  const updated = db
    .prepare('SELECT id, username, email, role, points, created_at, updated_at FROM users WHERE id = ?')
    .get(userId);
  res.json({ ok: true, user: updated });
});

app.patch('/api/admin/users/:id/role', requireAdmin, adminActionLimiter, (req, res) => {
  const userId = Number(req.params.id);
  const nextRole = String(req.body?.role || '').trim().toLowerCase();
  if (!['user', 'staff', 'admin'].includes(nextRole)) {
    return res.status(400).json({ error: 'บทบาทไม่ถูกต้อง (user / staff / admin)' });
  }
  const user = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(userId);
  if (!user) return res.status(404).json({ error: 'ไม่พบบัญชีสมาชิกนี้' });
  if (user.username.toLowerCase() === 'rexiz' && nextRole !== 'admin') {
    return res.status(400).json({ error: 'ไม่สามารถลดสิทธิ์บัญชีหลัก rexiz ได้' });
  }
  db.prepare('UPDATE users SET role = ?, updated_at = ? WHERE id = ?').run(
    nextRole,
    new Date().toISOString(),
    userId
  );
  res.json({ ok: true, user: { ...user, role: nextRole } });
});

app.post('/api/admin/users/:id/points', requireAdmin, adminActionLimiter, (req, res) => {
  const userId = Number(req.params.id);
  const delta = parseInt(req.body?.delta, 10);
  const note = String(req.body?.note || 'ปรับบาทโดยแอดมิน').trim();

  if (!Number.isFinite(delta) || delta === 0) {
    return res.status(400).json({ error: 'กรุณาระบุจำนวนบาทที่ไม่ใช่ 0' });
  }

  const user = db.prepare('SELECT id, username, points FROM users WHERE id = ?').get(userId);
  if (!user) return res.status(404).json({ error: 'ไม่พบบัญชีสมาชิกนี้' });

  const nextPoints = user.points + delta;
  if (nextPoints < 0) {
    return res.status(400).json({ error: 'ยอดบาทไม่สามารถติดลบได้' });
  }

  const now = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('UPDATE users SET points = ?, updated_at = ? WHERE id = ?').run(nextPoints, now, userId);
    db.prepare(
      'INSERT INTO topup_transactions (user_id, method, trans_ref, amount, points_delta, status, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(userId, 'admin_adjust', null, Math.abs(delta), delta, 'completed', note, now);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.json({ ok: true, user: { ...user, points: nextPoints } });
});

// ========================
// ADMIN TFT SYNC
// ========================

app.post('/api/admin/tft/sync-riot', requireAdmin, async (_req, res) => {
  try {
    const result = await syncRiotMythicChibis();
    res.json(result);
  } catch (err) {
    res.status(502).json({ error: err.message || 'ซิงค์ข้อมูล Riot ไม่สำเร็จ' });
  }
});

app.post('/api/admin/tft/sync-sheet', requireAdmin, async (req, res) => {
  try {
    const overrideUrl = req.body?.csv_url;
    if (typeof overrideUrl === 'string' && overrideUrl.trim()) {
      setSetting('tft_sheet_csv_url', overrideUrl.trim());
    }
    const result = await syncGoogleSheet(overrideUrl);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message || 'ซิงค์ Google Sheet ไม่สำเร็จ' });
  }
});

app.get('/api/admin/tft/template.csv', requireAdmin, (_req, res) => {
  const csv = generateSheetTemplateCsv();
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="rexizshop-tft-mythic-chibis.csv"');
  res.send(csv);
});

app.post('/api/admin/tft/import-json', requireAdmin, adminActionLimiter, (req, res) => {
  try {
    const { entries, raw_json, mode = 'add', default_price = null } = req.body || {};
    let list = entries;
    if (!list && raw_json) {
      list = JSON.parse(String(raw_json).replace(/^\uFEFF/, ''));
    }
    const result = importTftStockFromJson(list, { mode, default_price });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message || 'นำเข้า JSON สต็อก TFT ไม่สำเร็จ' });
  }
});

app.get('/api/admin/tft/chibis', requireAdmin, (_req, res) => {
  recalculateTftStockCounts();
  const rows = db
    .prepare(`
      SELECT c.*,
        (SELECT COUNT(*) FROM tft_stock_items s WHERE s.chibi_id = c.id AND s.status = 'available') as available_stock,
        (SELECT COUNT(*) FROM tft_stock_items s WHERE s.chibi_id = c.id AND s.status = 'sold') as sold_count
      FROM tft_chibis c
      ORDER BY c.in_stock DESC, c.stock_count DESC, c.name ASC
    `)
    .all();

  const totalAvailable = rows.reduce((sum, r) => sum + Number(r.available_stock || 0), 0);
  const totalSold = rows.reduce((sum, r) => sum + Number(r.sold_count || 0), 0);

  res.json({
    chibis: rows.map((r) => ({
      ...r,
      in_stock: Boolean(r.in_stock),
      stock_count: Number(r.available_stock || 0),
      sold_count: Number(r.sold_count || 0),
    })),
    stats: {
      total_chibis: rows.length,
      in_stock_chibis: rows.filter((r) => r.in_stock === 1).length,
      total_available_items: totalAvailable,
      total_sold_items: totalSold,
    },
  });
});

app.patch('/api/admin/tft/chibis/:id', requireAdmin, adminActionLimiter, (req, res) => {
  const id = String(req.params.id || '').trim();
  const existing = db.prepare('SELECT * FROM tft_chibis WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'ไม่พบรายการจิบิ' });

  const b = req.body || {};
  let priceCash = existing.price_cash;
  if ('price_cash' in b) {
    if (b.price_cash === '' || b.price_cash === null) {
      priceCash = 100;
    } else {
      const n = Math.round(Number(b.price_cash));
      if (!Number.isFinite(n) || n < 100) {
        return res.status(400).json({ error: 'ราคาขั้นต่ำสำหรับ TFT คือ 100 บาท' });
      }
      priceCash = n;
    }
  }
  const note = b.note !== undefined ? String(b.note).trim() : existing.note;
  const installmentText =
    b.installment_text !== undefined ? String(b.installment_text).trim() : existing.installment_text;

  const now = new Date().toISOString();
  db.prepare(
    'UPDATE tft_chibis SET price_cash = ?, note = ?, installment_text = ?, updated_at = ? WHERE id = ?'
  ).run(priceCash, note, installmentText, now, id);

  const updated = db.prepare('SELECT * FROM tft_chibis WHERE id = ?').get(id);
  res.json({ ...updated, in_stock: Boolean(updated.in_stock) });
});

app.post('/api/admin/tft/chibis/bulk-price', requireAdmin, adminActionLimiter, (req, res) => {
  const { scope = 'in_stock', price_cash, updates } = req.body || {};
  const now = new Date().toISOString();

  if (Array.isArray(updates) && updates.length > 0) {
    for (const u of updates) {
      if (!u?.id) continue;
      if (u.price_cash !== '' && u.price_cash !== null && u.price_cash !== undefined) {
        const p = Math.round(Number(u.price_cash));
        if (!Number.isFinite(p) || p < 100) {
          return res.status(400).json({ error: 'ราคาขั้นต่ำสำหรับ TFT คือ 100 บาททุกรายการ' });
        }
      }
    }
    const stmt = db.prepare('UPDATE tft_chibis SET price_cash = ?, updated_at = ? WHERE id = ?');
    let count = 0;
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const u of updates) {
        if (!u?.id) continue;
        const p =
          u.price_cash === '' || u.price_cash === null || u.price_cash === undefined
            ? null
            : Math.round(Number(u.price_cash));
        const finalPrice = p !== null && Number.isFinite(p) && p >= 100 ? p : null;
        const info = stmt.run(finalPrice, now, String(u.id));
        count += Number(info.changes || 0);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      return res.status(500).json({ error: err.message });
    }
    return res.json({ ok: true, updated: count });
  }

  const parsed = Math.round(Number(price_cash));
  if (!Number.isFinite(parsed) || parsed < 100) {
    return res.status(400).json({ error: 'ราคาขั้นต่ำสำหรับ TFT คือ 100 บาท' });
  }

  let info;
  if (scope === 'all') {
    info = db.prepare('UPDATE tft_chibis SET price_cash = ?, updated_at = ?').run(parsed, now);
  } else {
    info = db
      .prepare('UPDATE tft_chibis SET price_cash = ?, updated_at = ? WHERE in_stock = 1')
      .run(parsed, now);
  }
  res.json({ ok: true, updated: Number(info.changes || 0), price_cash: parsed, scope });
});

app.get('/api/admin/tft/stock/export', requireAdmin, (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const chibiId = String(req.query.chibi_id || '').trim();
  const status = String(req.query.status || 'available').trim(); // available | sold | all
  const idsRaw = String(req.query.ids || '').trim();

  const where = [];
  const params = [];

  if (idsRaw) {
    const idList = idsRaw
      .split(',')
      .map((v) => Number(v.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (idList.length > 0) {
      where.push(`s.id IN (${idList.map(() => '?').join(',')})`);
      params.push(...idList);
    }
  }
  if (chibiId) {
    where.push('s.chibi_id = ?');
    params.push(chibiId);
  }
  if (status === 'available' || status === 'sold') {
    where.push('s.status = ?');
    params.push(status);
  }
  if (q) {
    where.push(
      '(LOWER(s.delivery_line) LIKE ? OR LOWER(COALESCE(c.name, \'\')) LIKE ? OR LOWER(COALESCE(u.username, \'\')) LIKE ?)'
    );
    const like = `%${q}%`;
    params.push(like, like, like);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT s.id, s.chibi_id, s.delivery_line, s.status, s.created_at, s.sold_at,
              COALESCE(c.name, '') as chibi_name,
              COALESCE(u.username, '') as buyer_username
       FROM tft_stock_items s
       LEFT JOIN tft_chibis c ON c.id = s.chibi_id
       LEFT JOIN users u ON u.id = s.sold_to_user_id
       ${whereSql}
       ORDER BY COALESCE(c.name, '') ASC, s.id ASC`
    )
    .all(...params);

  const items = rows.map((r) => {
    const parts = String(r.delivery_line || '').split(':');
    const accId = (parts[0] || '').trim();
    const accPass = (parts[1] || '').trim();
    const reward = parts.slice(2).join(':').trim() || r.chibi_name || '';
    return {
      stock_id: r.id,
      chibi_id: r.chibi_id,
      chibi_name: r.chibi_name,
      status: r.status,
      id: accId,
      password: accPass,
      reward,
      line: r.delivery_line,
      buyer_username: r.buyer_username || '',
      created_at: r.created_at,
      sold_at: r.sold_at,
    };
  });

  res.json({ count: items.length, items });
});

app.get('/api/admin/tft/stock', requireAdmin, (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const chibiId = String(req.query.chibi_id || '').trim();
  const status = String(req.query.status || 'all').trim(); // all | available | sold

  const where = [];
  const params = [];

  if (chibiId) {
    where.push('s.chibi_id = ?');
    params.push(chibiId);
  }
  if (status === 'available' || status === 'sold') {
    where.push('s.status = ?');
    params.push(status);
  }
  if (q) {
    where.push(
      '(LOWER(s.delivery_line) LIKE ? OR LOWER(COALESCE(c.name, \'\')) LIKE ? OR LOWER(COALESCE(u.username, \'\')) LIKE ?)'
    );
    const like = `%${q}%`;
    params.push(like, like, like);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const items = db
    .prepare(
      `SELECT s.id, s.chibi_id, s.delivery_line, s.status, s.sold_to_user_id, s.order_id, s.created_at, s.sold_at,
              COALESCE(c.name, '') as chibi_name,
              COALESCE(c.avatar_url, '') as chibi_avatar,
              COALESCE(u.username, '') as buyer_username
       FROM tft_stock_items s
       LEFT JOIN tft_chibis c ON c.id = s.chibi_id
       LEFT JOIN users u ON u.id = s.sold_to_user_id
       ${whereSql}
       ORDER BY CASE WHEN s.status = 'available' THEN 0 ELSE 1 END, s.id DESC
       LIMIT 300`
    )
    .all(...params);

  const counts = db
    .prepare(
      `SELECT
         SUM(CASE WHEN status = 'available' THEN 1 ELSE 0 END) as available,
         SUM(CASE WHEN status = 'sold' THEN 1 ELSE 0 END) as sold
       FROM tft_stock_items`
    )
    .get();

  res.json({
    items,
    total_available: Number(counts?.available || 0),
    total_sold: Number(counts?.sold || 0),
  });
});

app.delete('/api/admin/tft/stock/:itemId', requireAdmin, adminActionLimiter, (req, res) => {
  const itemId = Number(req.params.itemId);
  if (!Number.isFinite(itemId) || itemId <= 0) {
    return res.status(400).json({ error: 'รหัสสต็อกไม่ถูกต้อง' });
  }
  const existing = db.prepare('SELECT id, status FROM tft_stock_items WHERE id = ?').get(itemId);
  if (!existing) {
    return res.status(404).json({ error: 'ไม่พบรายการสต็อกนี้' });
  }
  if (existing.status === 'sold') {
    return res.status(400).json({ error: 'ไม่สามารถลบไอดีที่ขายไปแล้วได้ (เก็บเป็นประวัติออเดอร์)' });
  }
  db.prepare('DELETE FROM tft_stock_items WHERE id = ?').run(itemId);
  recalculateTftStockCounts();
  res.json({ ok: true, deleted_id: itemId });
});

app.delete('/api/admin/tft/stock', requireAdmin, adminActionLimiter, (req, res) => {
  const chibiId = req.query.chibi_id ? String(req.query.chibi_id).trim() : null;
  const result = clearAllTftStock(chibiId);
  res.json({ ok: true, ...result });
});

app.get('/api/admin/tft/unmatched', requireAdmin, (_req, res) => {
  const rows = db
    .prepare('SELECT id, raw_id, raw_password, raw_reward, raw_line, created_at FROM tft_unmatched_stock ORDER BY id DESC')
    .all();
  res.json({ items: rows, total: rows.length });
});

app.post('/api/admin/tft/unmatched/:id/assign', requireAdmin, adminActionLimiter, (req, res) => {
  const itemId = Number(req.params.id);
  const chibiId = String(req.body?.chibi_id || '').trim();
  if (!Number.isFinite(itemId) || itemId <= 0 || !chibiId) {
    return res.status(400).json({ error: 'กรุณาเลือกจิบิที่ต้องการจับคู่' });
  }
  const row = db.prepare('SELECT * FROM tft_unmatched_stock WHERE id = ?').get(itemId);
  if (!row) return res.status(404).json({ error: 'ไม่พบไอดีค้างจับคู่นี้' });
  const chibi = db.prepare('SELECT id, name, price_cash FROM tft_chibis WHERE id = ?').get(chibiId);
  if (!chibi) return res.status(404).json({ error: 'ไม่พบจิบิที่เลือกในแคตตาล็อก' });

  const now = new Date().toISOString();
  const deliveryLine = `${row.raw_id}:${row.raw_password}:${chibi.name}`;
  db.exec('BEGIN IMMEDIATE');
  try {
    const info = db
      .prepare(
        `INSERT OR IGNORE INTO tft_stock_items (chibi_id, delivery_line, dedupe_key, status, created_at)
         VALUES (?, ?, ?, 'available', ?)`
      )
      .run(chibi.id, deliveryLine, row.dedupe_key, now);
    db.prepare('DELETE FROM tft_unmatched_stock WHERE id = ?').run(itemId);
    if (!chibi.price_cash || Number(chibi.price_cash) < 100) {
      db.prepare('UPDATE tft_chibis SET price_cash = 100, updated_at = ? WHERE id = ?').run(now, chibi.id);
    }
    recalculateTftStockCounts();
    db.exec('COMMIT');
    res.json({
      ok: true,
      added: Number(info.changes || 0) > 0,
      chibi_name: chibi.name,
    });
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    res.status(500).json({ error: err.message || 'ย้ายเข้าสต็อกไม่สำเร็จ' });
  }
});

app.delete('/api/admin/tft/unmatched/:id', requireAdmin, adminActionLimiter, (req, res) => {
  const itemId = Number(req.params.id);
  if (!Number.isFinite(itemId) || itemId <= 0) {
    return res.status(400).json({ error: 'รหัสรายการไม่ถูกต้อง' });
  }
  db.prepare('DELETE FROM tft_unmatched_stock WHERE id = ?').run(itemId);
  res.json({ ok: true, deleted_id: itemId });
});

app.delete('/api/admin/tft/unmatched', requireAdmin, adminActionLimiter, (_req, res) => {
  const info = db.prepare('DELETE FROM tft_unmatched_stock').run();
  res.json({ ok: true, deleted: Number(info.changes || 0) });
});

// ========================
// ADMIN POSTS (EVENTS & ARTICLES)
// ========================

app.get('/api/admin/posts', requireAdmin, (_req, res) => {
  const rows = db.prepare('SELECT * FROM posts ORDER BY pinned DESC, id DESC').all();
  res.json({
    posts: rows.map(serializePost),
  });
});

app.post('/api/admin/posts', requireAdmin, adminActionLimiter, (req, res) => {
  const b = req.body || {};
  const type = b.type === 'article' ? 'article' : 'event';
  const title = String(b.title || '').trim();
  const summary = String(b.summary || '').trim();
  const content = String(b.content || '').trim();
  const coverImage = String(b.cover_image || '').trim();
  const images = Array.isArray(b.images) ? b.images.filter((u) => typeof u === 'string' && u.trim()) : [];
  const meta = b.meta && typeof b.meta === 'object' ? b.meta : {};
  const published = b.published === false ? 0 : 1;
  const pinned = b.pinned ? 1 : 0;

  if (!title) return res.status(400).json({ error: 'กรุณาระบุหัวข้อ' });

  const now = new Date().toISOString();
  const info = db
    .prepare(
      'INSERT INTO posts (type, title, summary, content, cover_image, images_json, meta_json, published, pinned, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      type,
      title,
      summary,
      content,
      coverImage,
      JSON.stringify(images),
      JSON.stringify(meta),
      published,
      pinned,
      now,
      now
    );

  const created = db.prepare('SELECT * FROM posts WHERE id = ?').get(Number(info.lastInsertRowid));
  res.status(201).json(serializePost(created));
});

app.put('/api/admin/posts/:id', requireAdmin, adminActionLimiter, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM posts WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'ไม่พบโพสต์นี้' });

  const b = req.body || {};
  const type = b.type === 'article' ? 'article' : b.type === 'event' ? 'event' : existing.type;
  const title = b.title !== undefined ? String(b.title).trim() : existing.title;
  const summary = b.summary !== undefined ? String(b.summary).trim() : existing.summary;
  const content = b.content !== undefined ? String(b.content).trim() : existing.content;
  const coverImage = b.cover_image !== undefined ? String(b.cover_image).trim() : existing.cover_image;
  const images = Array.isArray(b.images)
    ? b.images.filter((u) => typeof u === 'string' && u.trim())
    : JSON.parse(existing.images_json || '[]');
  const meta =
    b.meta && typeof b.meta === 'object' ? b.meta : JSON.parse(existing.meta_json || '{}');
  const published = b.published !== undefined ? (b.published ? 1 : 0) : existing.published;
  const pinned = b.pinned !== undefined ? (b.pinned ? 1 : 0) : existing.pinned;

  if (!title) return res.status(400).json({ error: 'กรุณาระบุหัวข้อ' });

  const now = new Date().toISOString();
  db.prepare(
    'UPDATE posts SET type = ?, title = ?, summary = ?, content = ?, cover_image = ?, images_json = ?, meta_json = ?, published = ?, pinned = ?, updated_at = ? WHERE id = ?'
  ).run(
    type,
    title,
    summary,
    content,
    coverImage,
    JSON.stringify(images),
    JSON.stringify(meta),
    published,
    pinned,
    now,
    id
  );

  const updated = db.prepare('SELECT * FROM posts WHERE id = ?').get(id);
  res.json(serializePost(updated));
});

app.delete('/api/admin/posts/:id', requireAdmin, adminActionLimiter, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM posts WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'ไม่พบโพสต์นี้' });

  db.prepare('DELETE FROM posts WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ========================
// ADMIN SALES & PROFIT DASHBOARD
// ========================

app.get('/api/admin/dashboard', requireAdmin, (req, res) => {
  const now = new Date();
  // Use Thailand local date (UTC+7)
  const thNow = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const defaultToday = thNow.toISOString().slice(0, 10); // YYYY-MM-DD
  const todayStr = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date || ''))
    ? String(req.query.date)
    : defaultToday;
  const defaultMonth = todayStr.slice(0, 7); // YYYY-MM
  const monthStr = /^\d{4}-\d{2}$/.test(String(req.query.month || ''))
    ? String(req.query.month)
    : defaultMonth;

  const manualTftUnitCost = Math.max(0, Number(getSetting('tft_unit_cost', '0')) || 0);
  let tftCostCfg = {
    rentals: [],
    signup_logs: [],
    extra_signup_total: 0,
    signup_cost_per_id: 0,
    note: '',
  };
  try {
    const parsedCfg = JSON.parse(getSetting('tft_cost_config_json', '{}') || '{}');
    let rentals = Array.isArray(parsedCfg.rentals) ? parsedCfg.rentals : [];
    // Backward compatibility with legacy single rental_cost
    if (rentals.length === 0 && Number(parsedCfg.rental_cost) > 0) {
      rentals = [
        {
          id: 'legacy-1',
          label: parsedCfg.note || 'เครื่องเช่า #1',
          cost: Number(parsedCfg.rental_cost) || 0,
          start_date: '',
          expires_at: String(parsedCfg.rental_expires_at || '').trim(),
        },
      ];
    }
    let signupLogs = Array.isArray(parsedCfg.signup_logs) ? parsedCfg.signup_logs : [];
    if (signupLogs.length === 0 && Number(parsedCfg.extra_signup_total) > 0) {
      signupLogs = [
        {
          id: 'legacy-signup-1',
          label: 'ค่าสมัคร/ซื้อไอดี (ยอดเดิม)',
          cost: Math.max(0, Number(parsedCfg.extra_signup_total) || 0),
          account_count: 0,
          date: '',
        },
      ];
    }
    const normalizedSignupLogs = signupLogs.map((s, i) => ({
      id: String(s?.id || `sig-${i + 1}`),
      label: String(s?.label || `ล็อตสมัคร/ซื้อไอดี #${i + 1}`).trim(),
      cost: Math.max(0, Number(s?.cost) || 0),
      account_count: Math.max(0, Math.round(Number(s?.account_count) || 0)),
      date: String(s?.date || '').trim(),
    }));
    const computedExtraSignupTotal = normalizedSignupLogs.reduce((sum, s) => sum + s.cost, 0);
    tftCostCfg = {
      rentals: rentals.map((r, i) => ({
        id: String(r?.id || `ddc-${i + 1}`),
        label: String(r?.label || `เครื่องเช่า #${i + 1}`).trim(),
        cost: Math.max(0, Number(r?.cost) || 0),
        start_date: String(r?.start_date || '').trim(),
        expires_at: String(r?.expires_at || '').trim(),
      })),
      signup_logs: normalizedSignupLogs,
      extra_signup_total: computedExtraSignupTotal,
      signup_cost_per_id: Math.max(0, Number(parsedCfg.signup_cost_per_id) || 0),
      note: String(parsedCfg.note || '').trim(),
    };
  } catch {
    // keep defaults
  }

  const tftStockTotals = db
    .prepare(
      `SELECT
         COUNT(*) as total,
         SUM(CASE WHEN status = 'available' THEN 1 ELSE 0 END) as available,
         SUM(CASE WHEN status = 'sold' THEN 1 ELSE 0 END) as sold
       FROM tft_stock_items`
    )
    .get();
  const totalTftAccounts = Number(tftStockTotals?.total || 0);
  const availableTftAccounts = Number(tftStockTotals?.available || 0);
  const soldTftAccounts = Number(tftStockTotals?.sold || 0);
  const totalRentalCost = tftCostCfg.rentals.reduce((sum, r) => sum + r.cost, 0);
  const totalSignupAccounts = tftCostCfg.signup_logs.reduce((sum, s) => sum + s.account_count, 0);
  const totalPoolCost = totalRentalCost + tftCostCfg.extra_signup_total;
  const hasAutoRentalCost = totalPoolCost > 0 || tftCostCfg.signup_cost_per_id > 0;
  const avgPerIdFromPool = totalTftAccounts > 0 ? totalPoolCost / totalTftAccounts : 0;
  const tftUnitCost = hasAutoRentalCost
    ? Math.round((avgPerIdFromPool + tftCostCfg.signup_cost_per_id) * 100) / 100
    : manualTftUnitCost;

  const todayParts = defaultToday.split('-').map(Number);
  const todayUtcDay = Date.UTC(todayParts[0], todayParts[1] - 1, todayParts[2]);
  const rentalsWithDays = tftCostCfg.rentals.map((r) => {
    let days_remaining = null;
    const dm = String(r.expires_at || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (dm) {
      const expUtcDay = Date.UTC(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]));
      days_remaining = Math.round((expUtcDay - todayUtcDay) / (24 * 60 * 60 * 1000));
    }
    return { ...r, days_remaining };
  });
  const activeDaysList = rentalsWithDays
    .map((r) => r.days_remaining)
    .filter((d) => d !== null);
  const rentalDaysRemaining = activeDaysList.length > 0 ? Math.min(...activeDaysList) : null;

  const toThDate = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
    return new Date(d.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  };

  const makeBucket = () => ({
    today: { count: 0, revenue: 0, cost: 0, profit: 0 },
    month: { count: 0, revenue: 0, cost: 0, profit: 0 },
    total: { count: 0, revenue: 0, cost: 0, profit: 0 },
  });

  const sections = {
    tft: makeBucket(),
    golden_spatula: makeBucket(),
    roblox: makeBucket(),
  };

  const addEntry = (secKey, dateIso, revenue, cost) => {
    const b = sections[secKey];
    if (!b) return;
    const rev = Number(revenue) || 0;
    const cst = Number(cost) || 0;
    const prof = rev - cst;
    const thDate = toThDate(dateIso);

    b.total.count += 1;
    b.total.revenue += rev;
    b.total.cost += cst;
    b.total.profit += prof;

    if (thDate.startsWith(monthStr)) {
      b.month.count += 1;
      b.month.revenue += rev;
      b.month.cost += cst;
      b.month.profit += prof;
    }
    if (thDate === todayStr) {
      b.today.count += 1;
      b.today.revenue += rev;
      b.today.cost += cst;
      b.today.profit += prof;
    }
  };

  // 1. TFT automated orders
  const tftOrders = db
    .prepare("SELECT price_points, created_at FROM orders WHERE item_code = 'TFT' AND status = 'completed'")
    .all();
  for (const o of tftOrders) {
    addEntry('tft', o.created_at, o.price_points, tftUnitCost);
  }

  // 2. Sold Golden Spatula & Roblox listings
  const soldListings = db
    .prepare(
      "SELECT game, price_cash, cost_price, COALESCE(NULLIF(sold_at, ''), updated_at) as effective_sold_at FROM listings WHERE status = 'sold'"
    )
    .all();
  for (const l of soldListings) {
    const secKey = l.game === 'roblox' ? 'roblox' : 'golden_spatula';
    addEntry(secKey, l.effective_sold_at, l.price_cash, l.cost_price || 0);
  }

  // 3. Manual sales records (Robux, Gamepass, extra GS/TFT sales)
  const manualSales = db
    .prepare('SELECT * FROM sales_records ORDER BY sold_at DESC, id DESC LIMIT 200')
    .all();
  for (const s of manualSales) {
    const secKey = ['tft', 'golden_spatula', 'roblox'].includes(s.section) ? s.section : 'roblox';
    addEntry(secKey, s.sold_at, s.revenue, s.cost);
  }

  const sumPeriod = (period) => {
    const count =
      sections.tft[period].count +
      sections.golden_spatula[period].count +
      sections.roblox[period].count;
    const revenue =
      sections.tft[period].revenue +
      sections.golden_spatula[period].revenue +
      sections.roblox[period].revenue;
    const cost =
      sections.tft[period].cost +
      sections.golden_spatula[period].cost +
      sections.roblox[period].cost;
    return { count, revenue, cost, profit: revenue - cost };
  };

  const monthlyExpenses = db
    .prepare("SELECT * FROM monthly_expenses WHERE month = '' OR month = ? ORDER BY id DESC")
    .all(monthStr);
  const monthlyExpensesTotal = monthlyExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const allExpensesTotal = db
    .prepare('SELECT COALESCE(SUM(amount), 0) as total FROM monthly_expenses')
    .get().total;

  // Unsold inventory cost (money currently tied up in unsold / installment accounts + unsold TFT stock)
  const unsoldGsRow = db
    .prepare(
      "SELECT COUNT(*) as c, COALESCE(SUM(cost_price), 0) as cost, COALESCE(SUM(price_cash), 0) as potential_rev FROM listings WHERE game = 'golden_spatula' AND status != 'sold'"
    )
    .get();
  const unsoldRobloxRow = db
    .prepare(
      "SELECT COUNT(*) as c, COALESCE(SUM(cost_price), 0) as cost, COALESCE(SUM(price_cash), 0) as potential_rev FROM listings WHERE game = 'roblox' AND status != 'sold'"
    )
    .get();
  const unsoldTftRow = db
    .prepare("SELECT COUNT(*) as c FROM tft_stock_items WHERE status = 'available'")
    .get();
  const unsoldTftCost = Number(unsoldTftRow?.c || 0) * tftUnitCost;

  const unsoldTotalCost =
    Number(unsoldGsRow?.cost || 0) + Number(unsoldRobloxRow?.cost || 0) + unsoldTftCost;
  const totalSummary = sumPeriod('total');
  const totalSpentAll = totalSummary.cost + unsoldTotalCost + Number(allExpensesTotal || 0);
  const netCashFlow = totalSummary.revenue - totalSpentAll;

  const monthSummary = sumPeriod('month');
  const netProfitAfterExpenses = monthSummary.profit - monthlyExpensesTotal;

  // Member registration stats (total, selected day, selected month in UTC+7)
  const allUserRows = db.prepare('SELECT created_at FROM users').all();
  let membersToday = 0;
  let membersMonth = 0;
  for (const u of allUserRows) {
    const thDate = toThDate(u.created_at);
    if (thDate === todayStr) membersToday += 1;
    if (thDate.startsWith(monthStr)) membersMonth += 1;
  }

  res.json({
    today: todayStr,
    month: monthStr,
    tft_unit_cost: tftUnitCost,
    tft_cost_summary: {
      mode: hasAutoRentalCost ? 'auto_rental' : 'manual',
      rentals: rentalsWithDays,
      rental_cost: totalRentalCost,
      days_remaining: rentalDaysRemaining,
      extra_signup_total: tftCostCfg.extra_signup_total,
      signup_cost_per_id: tftCostCfg.signup_cost_per_id,
      note: tftCostCfg.note,
      total_pool_cost: totalPoolCost,
      total_accounts: totalTftAccounts,
      available_accounts: availableTftAccounts,
      sold_accounts: soldTftAccounts,
      avg_cost_per_account: tftUnitCost,
      manual_unit_cost: manualTftUnitCost,
    },
    members: {
      total: allUserRows.length,
      today: membersToday,
      month: membersMonth,
    },
    summary: {
      today: sumPeriod('today'),
      month: {
        ...monthSummary,
        expenses: monthlyExpensesTotal,
        net_profit: netProfitAfterExpenses,
      },
      total: totalSummary,
    },
    cashflow: {
      total_revenue: totalSummary.revenue,
      sold_cost: totalSummary.cost,
      unsold_gs_count: Number(unsoldGsRow?.c || 0),
      unsold_gs_cost: Number(unsoldGsRow?.cost || 0),
      unsold_gs_potential_rev: Number(unsoldGsRow?.potential_rev || 0),
      unsold_roblox_count: Number(unsoldRobloxRow?.c || 0),
      unsold_roblox_cost: Number(unsoldRobloxRow?.cost || 0),
      unsold_tft_count: Number(unsoldTftRow?.c || 0),
      unsold_tft_cost: unsoldTftCost,
      unsold_total_cost: unsoldTotalCost,
      expenses_total: Number(allExpensesTotal || 0),
      total_spent: totalSpentAll,
      net_cashflow: netCashFlow,
    },
    sections,
    manual_sales: manualSales,
    monthly_expenses: monthlyExpenses,
  });
});

app.post('/api/admin/expenses', requireAdmin, adminActionLimiter, (req, res) => {
  const b = req.body || {};
  const title = String(b.title || '').trim();
  const amount = Math.max(0, Math.round(Number(b.amount) || 0));
  const month = /^\d{4}-\d{2}$/.test(String(b.month || '')) ? String(b.month) : '';
  const note = String(b.note || '').trim();

  if (!title) return res.status(400).json({ error: 'กรุณาระบุชื่อค่าใช้จ่าย' });
  if (amount <= 0) return res.status(400).json({ error: 'กรุณาระบุจำนวนเงินที่มากกว่า 0' });

  const now = new Date().toISOString();
  const info = db
    .prepare(
      'INSERT INTO monthly_expenses (title, amount, month, note, created_at) VALUES (?, ?, ?, ?, ?)'
    )
    .run(title, amount, month, note, now);

  const created = db
    .prepare('SELECT * FROM monthly_expenses WHERE id = ?')
    .get(Number(info.lastInsertRowid));
  res.status(201).json(created);
});

app.delete('/api/admin/expenses/:id', requireAdmin, adminActionLimiter, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id FROM monthly_expenses WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'ไม่พบรายการค่าใช้จ่ายนี้' });
  db.prepare('DELETE FROM monthly_expenses WHERE id = ?').run(id);
  res.json({ ok: true });
});

app.post('/api/admin/sales', requireAdmin, adminActionLimiter, (req, res) => {
  const b = req.body || {};
  const section = ['tft', 'golden_spatula', 'roblox'].includes(b.section) ? b.section : 'roblox';
  const title = String(b.title || '').trim();
  const revenue = Math.max(0, Math.round(Number(b.revenue) || 0));
  const cost = Math.max(0, Math.round(Number(b.cost) || 0));
  const note = String(b.note || '').trim();
  const soldAt = b.sold_at ? String(b.sold_at).trim() : new Date().toISOString();

  if (!title) return res.status(400).json({ error: 'กรุณาระบุชื่อรายการขาย' });

  const now = new Date().toISOString();
  const info = db
    .prepare(
      'INSERT INTO sales_records (section, title, revenue, cost, note, sold_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
    .run(section, title, revenue, cost, note, soldAt, now);

  const created = db
    .prepare('SELECT * FROM sales_records WHERE id = ?')
    .get(Number(info.lastInsertRowid));
  res.status(201).json(created);
});

app.delete('/api/admin/sales/:id', requireAdmin, adminActionLimiter, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id FROM sales_records WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'ไม่พบรายการขายนี้' });
  db.prepare('DELETE FROM sales_records WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ========================
// SEO: ROBOTS.TXT, SITEMAP.XML & ROUTE META INJECTION
// ========================

const SEO_ROUTES = {
  '/': {
    title: 'REXIZSHOP — ขายไอดี Golden Spatula, TFT Mythic Chibi, Roblox เติมโรบัค กดเกมพาส',
    desc: 'จำหน่ายไอดีเกม Golden Spatula, Teamfight Tactics (TFT) Mythic Chibi, ไอดี Roblox แมพต่างๆ, เติมโรบัค (Group/R+) และกดเกมพาส ราคาถูก ปลอดภัย 100%',
  },
  '/products': {
    title: 'สินค้าทั้งหมด | REXIZSHOP',
    desc: 'รวมสินค้าไอดีเกม Golden Spatula, TFT Mythic Chibi และบริการ Roblox ครบวงจรที่ REXIZSHOP',
  },
  '/golden-spatula': {
    title: 'ไอดีเกม Golden Spatula (สด/ผ่อน) | REXIZSHOP',
    desc: 'คลังไอดีเกม Golden Spatula คัดสรรทุกไอดี มีภาพสรุป ค้นหาชื่อจิบิและสนามได้ รองรับทั้งซื้อสดและผ่อนชำระ ปลอดภัย 100%',
  },
  '/gs': {
    title: 'ไอดีเกม Golden Spatula (สด/ผ่อน) | REXIZSHOP',
    desc: 'คลังไอดีเกม Golden Spatula คัดสรรทุกไอดี มีภาพสรุป ค้นหาชื่อจิบิและสนามได้ รองรับทั้งซื้อสดและผ่อนชำระ ปลอดภัย 100%',
  },
  '/tft': {
    title: 'ไอดีเกม TFT (Teamfight Tactics) ระบบอัตโนมัติ 24 ชม. | REXIZSHOP',
    desc: 'ซื้อไอดีเกม TFT (Teamfight Tactics) Mythic Chibi ด้วยบาท รับรหัส id:password:reward อัตโนมัติทันทีตลอด 24 ชม.',
  },
  '/roblox': {
    title: 'Roblox บริการขายไอดี, เติมโรบัค, กดเกมพาส | REXIZSHOP',
    desc: 'ศูนย์รวมบริการ Roblox ครบวงจร: ขายไอดีแมพต่างๆ, ลิงค์และเรทเติมโรกลุ่ม, เรทเติมโรพลัส (R+), และกดเกมพาส ปลอดภัย 100%',
  },
  '/roblox/accounts': {
    title: 'ขายไอดี Roblox แมพต่างๆ (Blox Fruits, Anime Vanguards) | REXIZSHOP',
    desc: 'เลือกซื้อไอดีเกม Roblox แมพต่างๆ พร้อมภาพประกอบและรายละเอียดครบถ้วน ปลอดภัย 100%',
  },
  '/roblox/topup': {
    title: 'เติมโรบัค Roblox (แบบกลุ่ม Group / แบบ R+) เรทถูก | REXIZSHOP',
    desc: 'บริการเติมโรบัค Roblox แบบกลุ่ม (เข้ากลุ่ม 14 วัน) และแบบส่งพลัส R+ พร้อมเครื่องคำนวณเรทอัตโนมัติ',
  },
  '/topup': {
    title: 'เติมโรบัค Roblox (แบบกลุ่ม Group / แบบ R+) เรทถูก | REXIZSHOP',
    desc: 'บริการเติมโรบัค Roblox แบบกลุ่ม (เข้ากลุ่ม 14 วัน) และแบบส่งพลัส R+ พร้อมเครื่องคำนวณเรทอัตโนมัติ',
  },
  '/roblox/gamepass': {
    title: 'กดเกมพาส Roblox (Gift Gamepass) เลือกแมพหรือคำนวณเองได้ | REXIZSHOP',
    desc: 'บริการกดเกมพาส Roblox ทุกแมพ (Blox Fruits, Anime Vanguards และแมพอื่นๆ) พร้อมเครื่องคำนวณราคาเกมพาส',
  },
  '/rb-gamepass': {
    title: 'กดเกมพาส Roblox (Gift Gamepass) เลือกแมพหรือคำนวณเองได้ | REXIZSHOP',
    desc: 'บริการกดเกมพาส Roblox ทุกแมพ (Blox Fruits, Anime Vanguards และแมพอื่นๆ) พร้อมเครื่องคำนวณราคาเกมพาส',
  },
  '/events': {
    title: 'กิจกรรม & โปรโมชันพิเศษ | REXIZSHOP',
    desc: 'ติดตามกิจกรรมแจกของรางวัลและโปรโมชันพิเศษจากร้าน REXIZSHOP',
  },
  '/articles': {
    title: 'บทความ & คู่มือเกม | REXIZSHOP',
    desc: 'บทความแนะนำการเลือกซื้อไอดี วิธีดูแลความปลอดภัย และข่าวอัปเดตเกมจาก REXIZSHOP',
  },
  '/how-to-buy': {
    title: 'วิธีการสั่งซื้อ & ใช้งานระบบ | REXIZSHOP',
    desc: 'ขั้นตอนการสั่งซื้อไอดี Golden Spatula, การเติมบาทซื้อ TFT อัตโนมัติ และตัวอย่างสัญญาผ่อนชำระ',
  },
  '/tos': {
    title: 'ข้อกำหนดและเงื่อนไขการใช้บริการ (ToS) | REXIZSHOP',
    desc: 'ข้อกำหนดและเงื่อนไขการใช้บริการเว็บไซต์ REXIZSHOP (rexiz.net) ระบบบาท การสั่งซื้อไอดีเกม และสัญญาผ่อนชำระ',
  },
  '/terms': {
    title: 'ข้อกำหนดและเงื่อนไขการใช้บริการ (ToS) | REXIZSHOP',
    desc: 'ข้อกำหนดและเงื่อนไขการใช้บริการเว็บไซต์ REXIZSHOP (rexiz.net)',
  },
  '/privacy': {
    title: 'นโยบายความเป็นส่วนตัว (PDPA) | REXIZSHOP',
    desc: 'นโยบายความเป็นส่วนตัวและการคุ้มครองข้อมูลส่วนบุคคลตาม พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA) ของร้าน REXIZSHOP',
  },
  '/refund': {
    title: 'นโยบายการคืนสินค้าและคืนเงิน | REXIZSHOP',
    desc: 'นโยบายการคืนสินค้าดิจิทัล การคืนบาท และการคืนเงินของร้าน REXIZSHOP (rexiz.net)',
  },
};

function getSiteOrigin(req) {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/+$/, '');
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'rexiz.net';
  return `${proto}://${host}`;
}

// Discord domain verification
app.get('/.well-known/discord', (_req, res) => {
  res.type('text/plain').send('dh=7059e435babd4e03254a90fb45085ad1aaecd75c');
});

app.get('/robots.txt', (req, res) => {
  const origin = getSiteOrigin(req);
  res.type('text/plain').send(
    [
      'User-agent: *',
      'Allow: /',
      'Disallow: /admin',
      'Disallow: /api/',
      'Disallow: /account/',
      `Sitemap: ${origin}/sitemap.xml`,
    ].join('\n')
  );
});

function slugifySeo(text = '') {
  return String(text || '')
    .toLowerCase()
    .replace(/['’/]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function resolveDynamicSeoMeta(cleanPath, origin) {
  // 1. TFT Chibi sub-route: /tft/chibi-blood-moon-aatrox
  const tftMatch = cleanPath.match(/^\/tft\/([a-z0-9-]+)$/i);
  if (tftMatch) {
    const slug = tftMatch[1].toLowerCase();
    const chibis = db.prepare('SELECT name, avatar_url, price_cash, stock_count, in_stock FROM tft_chibis').all();
    const found = chibis.find((c) => slugifySeo(c.name) === slug);
    if (found) {
      const priceTxt = found.price_cash ? `ราคา ${Number(found.price_cash).toLocaleString('th-TH')} บาท` : 'สอบถามราคา';
      const stockTxt = found.in_stock && found.stock_count > 0 ? `พร้อมส่งทันที (${found.stock_count} ไอดี)` : 'สินค้าหมดชั่วคราว';
      return {
        title: `${found.name} — ไอดี TFT Mythic Chibi | REXIZSHOP`,
        desc: `ซื้อไอดี ${found.name} เกม Teamfight Tactics (TFT) ${priceTxt} • ${stockTxt} ส่งไอดีอัตโนมัติ 24 ชม. ที่ REXIZSHOP`,
        image: found.avatar_url || '',
      };
    }
  }

  // 2. Golden Spatula item sub-route: /golden-spatula/gs0077 or /gs/gs0077
  const gsMatch = cleanPath.match(/^\/(?:golden-spatula|gs)\/([a-z0-9_-]+)$/i);
  if (gsMatch) {
    const code = gsMatch[1].toUpperCase();
    const row = db
      .prepare("SELECT code, title, status, price_cash, images_json, description FROM listings WHERE game = 'golden_spatula' AND UPPER(code) = ?")
      .get(code);
    if (row) {
      let imgs = [];
      try { imgs = JSON.parse(row.images_json || '[]'); } catch {}
      const firstImg = imgs[0] ? (imgs[0].startsWith('http') ? imgs[0] : `${origin}${imgs[0]}`) : '';
      const statusTxt = row.status === 'available' ? 'พร้อมขาย' : row.status === 'reserved' ? 'กำลังผ่อน' : 'ขายแล้ว';
      return {
        title: `${row.code} ${row.title} — ไอดี Golden Spatula | REXIZSHOP`,
        desc: `ไอดี Golden Spatula รหัส ${row.code} (${statusTxt}) ราคา ฿${Number(row.price_cash || 0).toLocaleString('th-TH')} คัดสรรปลอดภัย 100% ที่ REXIZSHOP`,
        image: firstImg,
      };
    }
  }

  // 3. Roblox item sub-route: /roblox/item/rb0001
  const rbMatch = cleanPath.match(/^\/roblox\/item\/([a-z0-9_-]+)$/i);
  if (rbMatch) {
    const code = rbMatch[1].toUpperCase();
    const row = db
      .prepare("SELECT code, title, status, price_cash, images_json FROM listings WHERE game = 'roblox' AND UPPER(code) = ?")
      .get(code);
    if (row) {
      let imgs = [];
      try { imgs = JSON.parse(row.images_json || '[]'); } catch {}
      const firstImg = imgs[0] ? (imgs[0].startsWith('http') ? imgs[0] : `${origin}${imgs[0]}`) : '';
      const statusTxt = row.status === 'available' ? 'พร้อมขาย' : 'ขายแล้ว';
      return {
        title: `${row.code} ${row.title} — ไอดี Roblox | REXIZSHOP`,
        desc: `ไอดีเกม Roblox รหัส ${row.code} (${statusTxt}) ราคา ฿${Number(row.price_cash || 0).toLocaleString('th-TH')} ซื้อขายปลอดภัยที่ REXIZSHOP`,
        image: firstImg,
      };
    }
  }

  return null;
}

app.get('/sitemap.xml', (req, res) => {
  const origin = getSiteOrigin(req);
  const paths = [
    '/',
    '/products',
    '/golden-spatula',
    '/tft',
    '/roblox',
    '/roblox/accounts',
    '/roblox/topup',
    '/roblox/gamepass',
    '/topup',
    '/rb-gamepass',
    '/events',
    '/articles',
    '/how-to-buy',
    '/tos',
    '/privacy',
    '/refund',
  ];

  // Append individual TFT chibi SEO pages
  try {
    const chibis = db.prepare('SELECT name FROM tft_chibis ORDER BY in_stock DESC, name ASC').all();
    for (const c of chibis) {
      const slug = slugifySeo(c.name);
      if (slug) paths.push(`/tft/${slug}`);
    }
  } catch {
    // ignore
  }

  // Append individual Golden Spatula & Roblox listing SEO pages
  try {
    const allListings = db.prepare('SELECT game, code FROM listings ORDER BY id DESC').all();
    for (const l of allListings) {
      const codeSlug = String(l.code || '').trim().toLowerCase();
      if (!codeSlug) continue;
      if (l.game === 'roblox') {
        paths.push(`/roblox/item/${codeSlug}`);
      } else {
        paths.push(`/golden-spatula/${codeSlug}`);
      }
    }
  } catch {
    // ignore
  }

  const today = new Date().toISOString().slice(0, 10);
  const urlsXml = paths
    .map(
      (p) =>
        `  <url><loc>${origin}${p}</loc><lastmod>${today}</lastmod><changefreq>${
          p === '/' || p === '/golden-spatula' || p === '/tft' ? 'daily' : 'weekly'
        }</changefreq><priority>${p === '/' ? '1.0' : p.split('/').length <= 2 ? '0.8' : '0.7'}</priority></url>`
    )
    .join('\n');
  res
    .type('application/xml')
    .send(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlsXml}\n</urlset>`
    );
});

// ========================
// ROBLOX R+ AUTOMATION ROUTES
// ========================
registerRplusRoutes(app, {
  db,
  getSetting,
  setSetting,
  requireUser,
  requireAdmin,
  createRateLimiter,
});

// ========================
// STATIC FRONTEND (PRODUCTION)
// ========================

if (fs.existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST, { index: false }));
  app.get('/{*splat}', (req, res) => {
    const indexPath = path.join(CLIENT_DIST, 'index.html');
    const cleanPath = (req.path || '/').replace(/\/+$/, '') || '/';
    const origin = getSiteOrigin(req);
    const meta = SEO_ROUTES[cleanPath] || resolveDynamicSeoMeta(cleanPath, origin);
    if (!meta) {
      return res.sendFile(indexPath);
    }
    try {
      const escapeAttr = (s) =>
        String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
      let html = fs.readFileSync(indexPath, 'utf8');
      html = html.replace(/<title>[^<]*<\/title>/i, `<title>${escapeAttr(meta.title)}</title>`);
      const ogTags = [
        `<meta name="description" content="${escapeAttr(meta.desc)}" />`,
        `<meta property="og:title" content="${escapeAttr(meta.title)}" />`,
        `<meta property="og:description" content="${escapeAttr(meta.desc)}" />`,
        meta.image ? `<meta property="og:image" content="${escapeAttr(meta.image)}" />` : '',
        `<meta property="og:url" content="${escapeAttr(origin + cleanPath)}" />`,
        `<meta property="og:type" content="website" />`,
        `<link rel="canonical" href="${escapeAttr(origin + cleanPath)}" />`,
      ]
        .filter(Boolean)
        .join('\n    ');
      html = html.replace('</head>', `    ${ogTags}\n  </head>`);
      res.type('html').send(html);
    } catch {
      res.sendFile(indexPath);
    }
  });
}

// Background auto-refresh of TFT Google Sheet every 10 minutes if configured
setInterval(async () => {
  const url = getSetting('tft_sheet_csv_url', '').trim();
  if (!url) return;
  try {
    await syncGoogleSheet(url);
  } catch (err) {
    console.warn('[TFT Auto-Sync] failed:', err.message);
  }
}, 10 * 60 * 1000);

app.listen(PORT, () => {
  console.log(`Rexizshop Storefront server listening on http://localhost:${PORT}`);
});
