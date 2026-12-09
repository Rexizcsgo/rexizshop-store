import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const DATA_DIR = path.resolve(
  process.env.DATA_DIR || path.join(__dirname, 'data')
);
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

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
`);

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
  contract_site_url: '',
  tft_sheet_csv_url: '',
  tft_last_riot_sync: '',
  tft_last_sheet_sync: '',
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

// If we just auto-seeded on a fresh Railway Volume and DEFAULT_ADMIN_PASSWORD is set in env,
// apply that password & rotate auth_secret so the Railway env password works immediately.
if (didAutoSeed && process.env.DEFAULT_ADMIN_PASSWORD) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run('admin_password_hash', hashPassword(process.env.DEFAULT_ADMIN_PASSWORD));
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run('auth_secret', crypto.randomBytes(32).toString('hex'));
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
  'contract_site_url',
  'tft_last_riot_sync',
  'tft_last_sheet_sync',
  'faq_items_json',
];

export const ADMIN_EDITABLE_SETTING_KEYS = [
  ...PUBLIC_SETTING_KEYS,
  'tft_sheet_csv_url',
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
