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
  createRateLimiter,
  getClientIp,
  isTurnstileEnabled,
  verifyTurnstileToken,
} from './auth.js';
import {
  parsePosterFilename,
  mergeHandoffPayloads,
  buildListingSearchText,
  normalizeSearchToken,
} from './handoffParser.js';
import {
  syncRiotMythicChibis,
  syncGoogleSheet,
  generateSheetTemplateCsv,
} from './tftSync.js';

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
      "frame-src https://challenges.cloudflare.com",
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

app.get('/api/public/settings', (_req, res) => {
  res.json({
    ...getPublicSettings(),
    turnstile_site_key: isTurnstileEnabled() ? process.env.TURNSTILE_SITE_KEY.trim() : '',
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

  // Apply search query (token-based against normalized search_text)
  const rawQ = String(q || '').trim();
  if (rawQ) {
    const tokens = normalizeSearchToken(rawQ).split(/\s+/).filter(Boolean);
    const rawSearchMap = new Map(
      db.prepare('SELECT id, search_text FROM listings').all().map((r) => [r.id, r.search_text || ''])
    );
    rows = rows.filter((item) => {
      const hay = rawSearchMap.get(item.id) || '';
      return tokens.every((tok) => hay.includes(tok));
    });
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

app.get('/api/listings/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM listings WHERE id = ?').get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'ไม่พบรายการสินค้านี้' });
  res.json(serializeListing(row));
});

app.get('/api/tft/chibis', (req, res) => {
  const showAll = req.query.show_all === '1' || req.query.show_all === 'true';
  const q = String(req.query.q || '').trim().toLowerCase();

  const allRows = db
    .prepare('SELECT * FROM tft_chibis ORDER BY in_stock DESC, name ASC')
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
      res.status(400).json({ error: err.message || 'อ่านไฟล์ handoff.json ไม่สำเร็จ' });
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

        const outName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.webp`;
        const outPath = path.join(UPLOADS_DIR, outName);

        await sharp(file.buffer)
          .rotate()
          .resize({ width: 1600, height: 2400, fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 84 })
          .toFile(outPath);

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

function detectBulkCodeFromFilename(filename = '') {
  const base = String(filename).split(/[\\/]/).pop() || '';
  const fromPoster = parsePosterFilename(base);
  if (fromPoster.code) return { code: fromPoster.code.toUpperCase(), price: fromPoster.price };
  const gsMatch = base.match(/GS#?(\d{2,6})/i);
  if (gsMatch) return { code: `GS${gsMatch[1].padStart(4, '0')}`, price: null };
  const numMatch = base.match(/(?:^|[_\-\s])(\d{3,4})(?:\D|$)/);
  if (numMatch) return { code: `GS${numMatch[1].padStart(4, '0')}`, price: null };
  return { code: null, price: null };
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
  uploadBulkMemory.array('files', 150),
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
          // Parse JSON file (either INFO/handoff JSON or Price JSON)
          let parsed;
          try {
            parsed = JSON.parse(file.buffer.toString('utf8').replace(/^\uFEFF/, ''));
          } catch {
            unmatched.push(`${file.originalname} (JSON เสีย)`);
            continue;
          }

          const isHandoff = Array.isArray(parsed?.items) && typeof parsed?.steps === 'object';
          const isPrice =
            Boolean(parsed?.listing && typeof parsed.listing === 'object') ||
            /^price_/i.test(file.originalname) ||
            ('price_cash' in (parsed || {}));

          const rawCode =
            String(parsed?.account || parsed?.listing?.account || '').trim().toUpperCase() ||
            detectBulkCodeFromFilename(file.originalname).code;

          if (!rawCode) {
            unmatched.push(file.originalname);
            continue;
          }
          const g = ensureGroup(rawCode);
          if (isHandoff) {
            g.infoPayloads.push({ filename: file.originalname, data: parsed });
          } else if (isPrice) {
            g.priceObj = parsed.listing && typeof parsed.listing === 'object' ? parsed.listing : parsed;
          } else {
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

// ========================
// STATIC FRONTEND (PRODUCTION)
// ========================

if (fs.existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(CLIENT_DIST, 'index.html'));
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
