import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const DATA_DIR = path.resolve(
  process.env.RAILWAY_VOLUME_MOUNT_PATH || process.env.DATA_DIR || path.join(__dirname, 'data')
);
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

console.log(
  `[DB] Using DATA_DIR=${DATA_DIR} (RAILWAY_VOLUME_MOUNT_PATH=${process.env.RAILWAY_VOLUME_MOUNT_PATH || '-'}, DATA_DIR_ENV=${process.env.DATA_DIR || '-'})`
);

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// Auto-seed on first boot when DATA_DIR (e.g. fresh Railway Volume /data) is empty
const DB_PATH = path.join(DATA_DIR, 'store.db');
const SEED_DIR = path.resolve(__dirname, 'seed_data');
const SEED_DB_PATH = path.join(SEED_DIR, 'store.db');
let didAutoSeed = false;

if (!fs.existsSync(DB_PATH) && fs.existsSync(SEED_DB_PATH)) {
  fs.copyFileSync(SEED_DB_PATH, DB_PATH);
  const seedUploads = path.join(SEED_DIR, 'uploads');
  if (fs.existsSync(seedUploads)) {
    for (const file of fs.readdirSync(seedUploads)) {
      const dest = path.join(UPLOADS_DIR, file);
      if (!fs.existsSync(dest)) {
        fs.copyFileSync(path.join(seedUploads, file), dest);
      }
    }
  }
  didAutoSeed = true;
  console.log(`[Auto-Seed] Initialized ${DATA_DIR} from server/seed_data/`);
}

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS listings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    game TEXT NOT NULL DEFAULT 'golden_spatula',
    code TEXT NOT NULL,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'available',
    price_cash INTEGER NOT NULL DEFAULT 0,
    allow_installment INTEGER,
    installment_down INTEGER,
    installment_months INTEGER,
    installment_monthly INTEGER,
    installment_interest INTEGER,
    installment_max_months INTEGER,
    installment_note TEXT NOT NULL DEFAULT '',
    rank_label TEXT NOT NULL DEFAULT '',
    bind_status TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    images_json TEXT NOT NULL DEFAULT '[]',
    counts_json TEXT NOT NULL DEFAULT '{}',
    owned_items_json TEXT NOT NULL DEFAULT '[]',
    search_text TEXT NOT NULL DEFAULT '',
    sort_priority INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_listings_game_status ON listings (game, status);

  CREATE TABLE IF NOT EXISTS tft_chibis (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    normalized_name TEXT NOT NULL,
    avatar_url TEXT NOT NULL,
    in_stock INTEGER NOT NULL DEFAULT 0,
    price_cash INTEGER,
    installment_text TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_tft_chibis_stock ON tft_chibis (in_stock, name);

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    email TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'user',
    password_hash TEXT NOT NULL,
    points INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS topup_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    method TEXT NOT NULL,
    trans_ref TEXT UNIQUE,
    amount INTEGER NOT NULL DEFAULT 0,
    points_delta INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'completed',
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_topup_user_created ON topup_transactions (user_id, id DESC);

  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_code TEXT NOT NULL DEFAULT '',
    item_title TEXT NOT NULL,
    price_points INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'completed',
    delivery_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_orders_user_created ON orders (user_id, id DESC);

  CREATE TABLE IF NOT EXISTS password_resets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    otp_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tft_stock_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chibi_id TEXT NOT NULL REFERENCES tft_chibis(id) ON DELETE CASCADE,
    delivery_line TEXT NOT NULL,
    dedupe_key TEXT UNIQUE,
    status TEXT NOT NULL DEFAULT 'available',
    sold_to_user_id INTEGER,
    order_id INTEGER,
    created_at TEXT NOT NULL,
    sold_at TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_tft_stock_chibi_status ON tft_stock_items (chibi_id, status, id ASC);

  CREATE TABLE IF NOT EXISTS tft_unmatched_stock (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    raw_id TEXT NOT NULL,
    raw_password TEXT NOT NULL,
    raw_reward TEXT NOT NULL,
    raw_line TEXT NOT NULL,
    dedupe_key TEXT UNIQUE,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_tft_unmatched_created ON tft_unmatched_stock (id DESC);

  CREATE TABLE IF NOT EXISTS posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL DEFAULT 'event',
    title TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL DEFAULT '',
    cover_image TEXT NOT NULL DEFAULT '',
    published INTEGER NOT NULL DEFAULT 1,
    pinned INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_posts_type_pub ON posts (type, published, pinned DESC, id DESC);

  CREATE TABLE IF NOT EXISTS sales_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    section TEXT NOT NULL DEFAULT 'roblox',
    title TEXT NOT NULL,
    revenue INTEGER NOT NULL DEFAULT 0,
    cost INTEGER NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    sold_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_sales_section_date ON sales_records (section, sold_at DESC);

  CREATE TABLE IF NOT EXISTS monthly_expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    amount INTEGER NOT NULL DEFAULT 0,
    month TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
`);

// Safe migrations for existing DBs
try {
  const userCols = db.prepare('PRAGMA table_info(users)').all();
  if (!userCols.some((c) => c.name === 'email')) {
    db.exec("ALTER TABLE users ADD COLUMN email TEXT NOT NULL DEFAULT ''");
  }
  if (!userCols.some((c) => c.name === 'role')) {
    db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'");
  }
  // Ensure owner username "rexiz" always has admin role if already registered
  db.prepare("UPDATE users SET role = 'admin' WHERE LOWER(username) = 'rexiz'").run();
} catch {
  // ignore
}

// Safe migration: add stock_count to tft_chibis if missing
try {
  const cols = db.prepare('PRAGMA table_info(tft_chibis)').all();
  if (!cols.some((c) => c.name === 'stock_count')) {
    db.exec('ALTER TABLE tft_chibis ADD COLUMN stock_count INTEGER NOT NULL DEFAULT 0');
  }
} catch {
  // ignore
}

// Safe migration: add images_json & meta_json to posts if missing
try {
  const postCols = db.prepare('PRAGMA table_info(posts)').all();
  if (!postCols.some((c) => c.name === 'images_json')) {
    db.exec("ALTER TABLE posts ADD COLUMN images_json TEXT NOT NULL DEFAULT '[]'");
  }
  if (!postCols.some((c) => c.name === 'meta_json')) {
    db.exec("ALTER TABLE posts ADD COLUMN meta_json TEXT NOT NULL DEFAULT '{}'");
  }
} catch {
  // ignore
}

// Safe migration: add cost_price & sold_at to listings if missing
try {
  const listCols = db.prepare('PRAGMA table_info(listings)').all();
  if (!listCols.some((c) => c.name === 'cost_price')) {
    db.exec('ALTER TABLE listings ADD COLUMN cost_price INTEGER NOT NULL DEFAULT 0');
  }
  if (!listCols.some((c) => c.name === 'sold_at')) {
    db.exec("ALTER TABLE listings ADD COLUMN sold_at TEXT NOT NULL DEFAULT ''");
  }
} catch {
  // ignore
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

const DEFAULT_SETTINGS = {
  shop_name: 'REXIZSHOP',
  shop_tagline: 'จำหน่ายสินค้าไอดีเกม/เกมพาส/เติมโรบัค เกมต่างๆแมพต่างๆ ราคาถูก ปลอดภัย 100%',
  announcement: 'สนใจหรือต้องการสอบถาม สามารถกดปุ่ม "ทักแชทสอบถาม" ได้เลย',
  installment_min_price: '3000',
  contact_fanpage_name: 'Fanpage REXIZSHOP (Messenger)',
  contact_fanpage_url: 'https://m.me/',
  contact_facebook_name: 'Facebook ส่วนตัว',
  contact_facebook_url: '',
  contact_line_name: 'LINE Official',
  contact_line_url: '',
  contact_discord_name: 'Discord REXIZSHOP',
  contact_discord_url: '',
  contract_site_url: '',
  home_slides_json: '[]',
  tft_unit_cost: '0',
  topup_bank_name: 'ธนาคารกรุงไทย (KTB)',
  topup_account_name: 'สุรศักดิ์ ทิวบุญเลี้ยง',
  topup_account_no: '9790561431',
  topup_promptpay: '0638794275',
  topup_truemoney_phone: '0638794275',
  topup_slip_max_age_min: '15',
  recommended_items_json: JSON.stringify({
    show_gs: true,
    show_tft: true,
    show_roblox: true,
    show_robux: true,
    gs_codes: [],
    tft_ids: [],
    roblox_codes: [],
  }),
  roblox_config_json: JSON.stringify({
    groups: [
      { name: 'REXIZSHOP Group 1', url: 'https://www.roblox.com/groups/' },
    ],
    group_rate: 5,
    group_note: 'ลูกค้าต้องเข้ากลุ่ม Roblox ครบ 14 วันก่อน จึงจะสามารถรับโรบัคแบบกลุ่มได้',
    rplus_rate: 4.5,
    rplus_packages: [10, 20, 50, 100, 200, 500, 1000],
    rplus_note: 'บัญชี Roblox ต้องมีอายุบัญชี 16+ ปีขึ้นไป และต้องไม่ติด Limit Receiver',
    rplus_check_guide:
      'วิธีเช็กอายุบัญชี 16+ และ Limit Receiver:\n1. เข้าแอปหรือเว็บ Roblox → ไปที่ Settings (การตั้งค่า) → Account Info (ข้อมูลบัญชี)\n2. ตรวจสอบวันเกิด (Birthday) ว่าอายุเกิน 16 ปีบริบูรณ์ขึ้นไปหรือไม่\n3. หากเพิ่งรับ Robux แบบ R+ ไปจำนวนมากภายในเดือนเดียวกัน อาจติด Limit Receiver ให้แคปหน้าจอหรือทักสอบถามแอดมินเพื่อช่วยเช็กก่อนสั่งซื้อครับ',
    gamepass_rate: 5,
    account_maps: [
      { map: 'Blox Fruits', image: '/map-bloxfruits.jpg' },
      { map: 'King Legacy', image: '/map-kinglegacy.jpg' },
    ],
    gamepass_maps: [
      {
        map: 'Blox Fruits',
        image: '/map-bloxfruits.jpg',
        items: [
          { name: '2x Mastery', robux: 450, image: '' },
          { name: '2x Money', robux: 450, image: '' },
          { name: 'Fast Boats', robux: 350, image: '' },
          { name: '2x Boss Drops', robux: 350, image: '' },
          { name: '+1 Fruit Storage', robux: 400, image: '' },
          { name: 'Dark Blade', robux: 1200, image: '' },
          { name: 'Fruit Notifier', robux: 2700, image: '' },
        ],
      },
      {
        map: 'King Legacy',
        image: '/map-kinglegacy.jpg',
        items: [
          { name: '2x Money', robux: 350, image: '' },
          { name: '2x Drop', robux: 450, image: '' },
          { name: 'Fruit Position', robux: 1500, image: '' },
        ],
      },
    ],
  }),
  tft_sheet_csv_url: '',
  tft_last_riot_sync: '',
  tft_last_sheet_sync: '',
  tft_cost_config_json: JSON.stringify({
    rentals: [],
    extra_signup_total: 0,
    signup_cost_per_id: 0,
    note: '',
  }),
  flash_sale_json: JSON.stringify({
    enabled: true,
    title: 'FLASH SALE ดีลเดือดจำกัดเวลา',
    schedule_mode: 'daily',
    daily_start_time: '00:00',
    daily_end_time: '01:00',
    daily_total_limit: 1,
    daily_limit_per_user: 1,
    starts_at: '',
    ends_at: '',
    items: [
      {
        id: 'fs-mythic-random-1',
        game: 'tft_random',
        ref_id: '',
        custom_title: 'ไก่Mythic แบบสุ่มได้ของ100%',
        custom_category: 'TFT Flash Sale',
        orig_price: 9999,
        sale_price: 1,
        custom_image: '/flash-mythic-random.webp',
        badge: 'สุ่ม 100%',
        status: 'available',
        stock_source_chibi_ids: [],
      },
    ],
  }),
  tft_customer_info_text:
    '• ไอดีช่องทาง Riot ไม่เคยผูกเมล์ ไม่ผ่านการเติม ไอดีสะอาดไม่โดนดึง 100%\n• Token 550 (ถ้าเหลือ 500 ให้เปิดแจ้งเตือนใน TFT Mobile)\n\nเงื่อนไขการเคลม\n• ต้องมีคลิปวิดีโอตั้งแต่เริ่มซื้อจนเข้าใช้งานได้สำเร็จ\n• ไม่มีคลิปวิดีโอ = ไม่รับเคลมไอดี\n• เมื่อเข้าใช้งานครั้งแรกสำเร็จและตรวจสอบแล้วว่าของครบถ้วน ถือว่าสิ้นสุดการรับประกันการเข้าสู่ระบบทันที\n\nการรับประกัน\n• หากเข้าสินค้าไม่ได้หรือได้รับสินค้าไม่ครบ สามารถแจ้งเคลมโดยใช้วิดีโอเป็นหลักฐาน\n• สินค้าทุกชิ้นรับประกัน 1 วัน หากพบปัญหาต้องแจ้งเคลมภายในระยะเวลาที่กำหนด',
  tft_guide_text:
    '1. กดสั่งซื้อจิบิที่ต้องการ อย่าลืมอัดวิดีโอก่อนสั่งซื้อ*\n2. ระบบจะทำการส่ง Format ข้อความ (ID:Pass:chibi) ที่ช่องทางประวัติการสั่งซื้อ\n3. กดที่ขวาบน > เลือกประวัติการสั่งซื้อ เพื่อเข้าไปดูไอดีที่ได้รับ\n4. จากนั้นเข้าเกมโดยใช้รหัสผ่านที่ได้จากทางร้าน',
  tft_guide_youtube_url: '',
  how_to_buy_gs_text: '1. เลือกไอดี Golden Spatula ที่ต้องการจากหน้า "สินค้าทั้งหมด" (สามารถค้นหาชื่อจิบิ, สนาม, หรือกรองระดับความแรร์ได้)\n2. กดปุ่ม "ติดต่อซื้อ / สอบถามไอดีนี้" ระบบจะคัดลอกรหัสไอดีและราคาให้อัตโนมัติ\n3. กดทักแชท Facebook ส่วนตัว (ตอบเร็วที่สุด) หรือ Fanpage REXIZSHOP แล้ววางข้อความส่งให้แอดมิน\n4. กรณีต้องการผ่อนชำระ: ดาวน์ขั้นต่ำ 30% ของราคาป้าย สามารถยื่นระยะเวลาผ่อนได้ และสามารถตรวจสอบตัวอย่างสัญญาผ่อนได้ก่อนตัดสินใจ',
  faq_items_json: JSON.stringify([
    {
      q: 'สั่งซื้อไอดีกับทางร้านต้องทำอย่างไร?',
      a: 'เลือกไอดีที่สนใจ กดปุ่ม "ติดต่อซื้อ / สอบถามไอดีนี้" ระบบจะคัดลอกรหัสไอดีและราคาให้อัตโนมัติ จากนั้นกดทักแชท Facebook ส่วนตัวหรือ Fanpage REXIZSHOP แล้ววางข้อความส่งให้แอดมินได้เลยครับ',
    },
    {
      q: '"ผ่อนไปเล่นไปได้" กับ "ผ่อนครบรับไอดีได้" ต่างกันอย่างไร?',
      a: 'สามารถทักแชทสอบถามเงื่อนไขกับแอดมินได้เลยครับ (ดาวน์ขั้นต่ำ 30% ของราคาป้าย และสามารถยื่นระยะเวลาผ่อนได้)',
    },
    {
      q: 'ไอดีปลอดภัยไหม เปลี่ยนรหัสผ่านได้หรือไม่?',
      a: 'ไอดีทุกตัวคัดสรรและตรวจสอบสถานะการผูกก่อนลงขาย (เช่น สะอาด ยกเมล์ไก่ สามารถยกเลิกผูกได้) มีแอดมินดูแลตั้งแต่ต้นจนเปลี่ยนข้อมูลเรียบร้อยครับ',
    },
  ]),
  admin_password_hash: hashPassword(process.env.DEFAULT_ADMIN_PASSWORD || 'admin1234'),
  auth_secret: crypto.randomBytes(32).toString('hex'),
};

const insertSettingIfMissing = db.prepare(
  'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)'
);
for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
  insertSettingIfMissing.run(key, value);
}

// One-time migration (2026-12-20): apply new TFT warranty/claim text & ensure Mythic random Flash Sale item
if (!db.prepare('SELECT value FROM settings WHERE key = ?').get('migrated_tft_info_flash_20261220_v2')) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run('tft_customer_info_text', DEFAULT_SETTINGS.tft_customer_info_text);

  const mythicItem = {
    id: 'fs-mythic-random-1',
    game: 'tft_random',
    ref_id: '',
    custom_title: 'ไก่Mythic แบบสุ่มได้ของ100%',
    custom_category: 'TFT Flash Sale',
    orig_price: 9999,
    sale_price: 1,
    custom_image: '/flash-mythic-random.webp',
    badge: 'สุ่ม 100%',
    status: 'available',
    stock_source_chibi_ids: [],
  };

  const existingFs = db.prepare('SELECT value FROM settings WHERE key = ?').get('flash_sale_json');
  let fsObj = null;
  try {
    fsObj = existingFs?.value ? JSON.parse(existingFs.value) : null;
  } catch {
    fsObj = null;
  }
  if (!fsObj || typeof fsObj !== 'object') {
    fsObj = JSON.parse(DEFAULT_SETTINGS.flash_sale_json);
  } else {
    fsObj.enabled = true;
    if (!Array.isArray(fsObj.items)) fsObj.items = [];
    if (!fsObj.items.some((it) => it?.id === 'fs-mythic-random-1')) {
      fsObj.items.unshift(mythicItem);
    }
  }
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run('flash_sale_json', JSON.stringify(fsObj));
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run('migrated_tft_info_flash_20261220_v2', '1');
}

// One-time migration (2026-12-20 v3): apply updated 4-step TFT guide text
if (!db.prepare('SELECT value FROM settings WHERE key = ?').get('migrated_tft_guide_20261220_v3')) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run('tft_guide_text', DEFAULT_SETTINGS.tft_guide_text);
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run('migrated_tft_guide_20261220_v3', '1');
}

// If we just auto-seeded on a fresh Railway Volume and DEFAULT_ADMIN_PASSWORD is set in env,
// apply that password & rotate auth_secret so the Railway env password works immediately.
if (didAutoSeed && process.env.DEFAULT_ADMIN_PASSWORD) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run('admin_password_hash', hashPassword(process.env.DEFAULT_ADMIN_PASSWORD));
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run('auth_secret', crypto.randomBytes(32).toString('hex'));
}

// Incremental seed sync: when new listings are added to server/seed_data/store.db and deployed
// to an existing Railway Volume, insert ONLY brand-new codes that have never been seeded before
// (never overwrites existing listings, status changes, deletions, or settings).
if (fs.existsSync(SEED_DB_PATH) && path.resolve(DB_PATH) !== path.resolve(SEED_DB_PATH)) {
  try {
    const seedDb = new DatabaseSync(SEED_DB_PATH, { readOnly: true });
    const appliedRow = db.prepare('SELECT value FROM settings WHERE key = ?').get('applied_seed_codes');
    const appliedCodes = new Set(appliedRow ? JSON.parse(appliedRow.value || '[]') : []);
    const existingCodes = new Set(
      db.prepare('SELECT UPPER(code) as c FROM listings').all().map((r) => r.c)
    );
    // Mark all currently existing codes as applied so deleted ones never re-appear
    for (const c of existingCodes) appliedCodes.add(c);

    const seedRows = seedDb.prepare('SELECT * FROM listings').all();
    const seedUploads = path.join(SEED_DIR, 'uploads');
    const insertListing = db.prepare(`
      INSERT INTO listings (
        game, code, title, status, price_cash, cost_price, sold_at,
        allow_installment, installment_down, installment_months, installment_monthly,
        installment_interest, installment_max_months, installment_note,
        rank_label, bind_status, description,
        images_json, counts_json, owned_items_json, search_text,
        sort_priority, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    let added = 0;
    for (const row of seedRows) {
      const upper = String(row.code || '').toUpperCase();
      if (!upper || appliedCodes.has(upper) || existingCodes.has(upper)) continue;

      // Copy referenced upload files if missing
      try {
        for (const u of JSON.parse(row.images_json || '[]')) {
          if (typeof u === 'string' && u.startsWith('/uploads/')) {
            const fn = path.basename(u);
            const src = path.join(seedUploads, fn);
            const dst = path.join(UPLOADS_DIR, fn);
            if (fs.existsSync(src) && !fs.existsSync(dst)) {
              fs.copyFileSync(src, dst);
            }
          }
        }
      } catch {
        // ignore image copy error
      }

      insertListing.run(
        row.game, row.code, row.title, row.status, row.price_cash,
        Number(row.cost_price || 0), row.sold_at || '',
        row.allow_installment, row.installment_down, row.installment_months, row.installment_monthly,
        row.installment_interest, row.installment_max_months, row.installment_note || '',
        row.rank_label || '', row.bind_status || '', row.description || '',
        row.images_json || '[]', row.counts_json || '{}', row.owned_items_json || '[]', row.search_text || '',
        row.sort_priority || 0, row.created_at, row.updated_at
      );
      appliedCodes.add(upper);
      added++;
    }

    // One-time status & cost_price sync from local snapshot (2026-12-16)
    const SYNC_FLAG = 'seed_status_sync_20261216';
    const alreadySynced = db.prepare('SELECT value FROM settings WHERE key = ?').get(SYNC_FLAG);
    if (!alreadySynced) {
      const updateExisting = db.prepare(`
        UPDATE listings
        SET status = ?, price_cash = ?, cost_price = ?, sold_at = ?, title = ?, updated_at = ?
        WHERE UPPER(code) = ?
      `);
      let updatedCount = 0;
      for (const row of seedRows) {
        const upper = String(row.code || '').toUpperCase();
        if (!upper || !existingCodes.has(upper)) continue;
        updateExisting.run(
          row.status,
          row.price_cash,
          Number(row.cost_price || 0),
          row.sold_at || '',
          row.title,
          row.updated_at || new Date().toISOString(),
          upper
        );
        updatedCount++;
      }
      db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
        .run(SYNC_FLAG, '1');
      if (updatedCount > 0) {
        console.log(`[Auto-Seed] Synced status/cost_price for ${updatedCount} existing listings (${SYNC_FLAG})`);
      }
    }

    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run('applied_seed_codes', JSON.stringify([...appliedCodes]));
    seedDb.close();
    if (added > 0) {
      console.log(`[Auto-Seed] Added ${added} new listings from server/seed_data/`);
    }
  } catch (err) {
    console.warn('[Auto-Seed] incremental sync skipped:', err.message);
  }
}

export function getSetting(key, fallback = '') {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

export function setSetting(key, value) {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, String(value ?? ''));
}

export const PUBLIC_SETTING_KEYS = [
  'shop_name',
  'shop_tagline',
  'announcement',
  'installment_min_price',
  'contact_fanpage_name',
  'contact_fanpage_url',
  'contact_facebook_name',
  'contact_facebook_url',
  'contact_line_name',
  'contact_line_url',
  'contact_discord_name',
  'contact_discord_url',
  'contract_site_url',
  'home_slides_json',
  'recommended_items_json',
  'flash_sale_json',
  'roblox_config_json',
  'tft_last_riot_sync',
  'tft_last_sheet_sync',
  'tft_guide_text',
  'tft_guide_youtube_url',
  'tft_customer_info_text',
  'how_to_buy_gs_text',
  'topup_bank_name',
  'topup_account_name',
  'topup_account_no',
  'topup_promptpay',
  'topup_slip_max_age_min',
  'faq_items_json',
];

export const ADMIN_EDITABLE_SETTING_KEYS = [
  ...PUBLIC_SETTING_KEYS,
  'tft_sheet_csv_url',
  'tft_unit_cost',
  'tft_cost_config_json',
  'topup_truemoney_phone',
];

export function getPublicSettings() {
  const result = {};
  for (const key of PUBLIC_SETTING_KEYS) {
    result[key] = getSetting(key, '');
  }
  result.installment_min_price = Number(result.installment_min_price) || 0;
  return result;
}

export function getAdminSettings() {
  const result = getPublicSettings();
  result.tft_sheet_csv_url = getSetting('tft_sheet_csv_url', '');
  result.tft_unit_cost = getSetting('tft_unit_cost', '0');
  result.tft_cost_config_json = getSetting('tft_cost_config_json', DEFAULT_SETTINGS.tft_cost_config_json);
  result.topup_truemoney_phone = getSetting('topup_truemoney_phone', '0638794275');
  return result;
}

export function serializeListing(row) {
  if (!row) return null;
  let images = [];
  let counts = {};
  let owned_items = [];
  try { images = JSON.parse(row.images_json || '[]'); } catch { images = []; }
  try { counts = JSON.parse(row.counts_json || '{}'); } catch { counts = {}; }
  try { owned_items = JSON.parse(row.owned_items_json || '[]'); } catch { owned_items = []; }

  return {
    id: row.id,
    game: row.game,
    code: row.code,
    title: row.title,
    status: row.status,
    price_cash: row.price_cash,
    allow_installment: row.allow_installment === null ? null : Boolean(row.allow_installment),
    installment_down: row.installment_down,
    installment_months: row.installment_months,
    installment_monthly: row.installment_monthly,
    installment_interest: row.installment_interest,
    installment_max_months: row.installment_max_months,
    installment_note: row.installment_note || '',
    rank_label: row.rank_label || '',
    bind_status: row.bind_status || '',
    description: row.description || '',
    images,
    counts,
    owned_items,
    sort_priority: row.sort_priority || 0,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}
