import crypto from 'node:crypto';
import { db, getSetting, setSetting } from './db.js';

const CDRAGON_COMPANIONS_URL =
  'https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/companions.json';
const CDRAGON_ASSET_BASE =
  'https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/';

export function normalizeChibiName(name = '') {
  return String(name)
    .toLowerCase()
    .replace(/[^a-z0-9ก-๙]+/g, ' ')
    .trim();
}

function toCdragonUrl(loadoutsIcon = '') {
  if (!loadoutsIcon) return '';
  if (/^https?:\/\//i.test(loadoutsIcon)) return loadoutsIcon;
  const cleaned = loadoutsIcon
    .replace(/^\/?lol-game-data\/assets\//i, '')
    .replace(/^\/+/, '')
    .toLowerCase();
  return `${CDRAGON_ASSET_BASE}${cleaned}`;
}

/**
 * Fetches all official TFT Mythic-only Chibis (excluding Prestige) from CommunityDragon.
 * Preserves existing stock / price / note columns synced from Google Sheets.
 */
export async function syncRiotMythicChibis() {
  const res = await fetch(CDRAGON_COMPANIONS_URL, {
    headers: { 'User-Agent': 'Rexizshop-Store/1.0' },
  });
  if (!res.ok) {
    throw new Error(`ดึงข้อมูล Riot CommunityDragon ไม่สำเร็จ (HTTP ${res.status})`);
  }
  const companions = await res.json();
  if (!Array.isArray(companions)) {
    throw new Error('รูปแบบข้อมูล companions.json ไม่ถูกต้อง');
  }

  // Filter strictly for Mythic-only Chibis (exclude Base, Prestige, and Exalted).
  // Note: On newer TFT patches Riot leaves new Mythic Chibis as rarity="Default" in companions.json,
  // so we identify Mythic Chibis as all level-1 non-base, non-Prestige, non-Exalted Chibi skins.
  const seenNames = new Set();
  const mythicChibis = [];

  for (const item of companions) {
    const name = String(item?.name || '').trim();
    const species = String(item?.speciesName || '').trim();
    const icon = String(item?.loadoutsIcon || '').trim();
    const level = Number(item?.level || 1);

    if (!name || !icon) continue;
    const nameLower = name.toLowerCase();
    const speciesLower = species.toLowerCase();
    const iconLower = icon.toLowerCase();

    // Must be Chibi
    const isChibi = nameLower.includes('chibi') || speciesLower.includes('chibi');
    if (!isChibi) continue;

    // Exclude unreleased FPO placeholder entries (real released TFT avatars live under /loadouts/companions/)
    if (!iconLower.includes('/loadouts/companions/')) continue;

    // Exclude Base Chibis (e.g. "Chibi Jinx" / "_base_" icon)
    const isBase =
      (speciesLower && nameLower === `chibi ${speciesLower}`) ||
      iconLower.includes('_base_');
    if (isBase) continue;

    // Exclude Prestige & Exalted (Mythic only)
    if (nameLower.includes('prestige') || nameLower.includes('exalted')) continue;

    // Prefer level 1 / deduplicate by normalized name
    if (level > 1) continue;
    const norm = normalizeChibiName(name);
    if (seenNames.has(norm)) continue;
    seenNames.add(norm);

    const id = String(item.contentId || item.itemId || norm);
    mythicChibis.push({
      id,
      name,
      normalized_name: norm,
      avatar_url: toCdragonUrl(icon),
    });
  }

  const now = new Date().toISOString();
  const upsert = db.prepare(`
    INSERT INTO tft_chibis (id, name, normalized_name, avatar_url, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      normalized_name = excluded.normalized_name,
      avatar_url = excluded.avatar_url,
      updated_at = excluded.updated_at
  `);

  db.exec('BEGIN');
  try {
    // Clean up any previously synced unreleased FPO placeholder entries (non-/loadouts/companions/)
    db.prepare(
      "DELETE FROM tft_chibis WHERE avatar_url LIKE '%raw.communitydragon.org%' AND avatar_url NOT LIKE '%/loadouts/companions/%'"
    ).run();
    for (const c of mythicChibis) {
      upsert.run(c.id, c.name, c.normalized_name, c.avatar_url, now);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  setSetting('tft_last_riot_sync', now);
  return { count: mythicChibis.length, synced_at: now };
}

/**
 * RFC-4180 compliant CSV parser supporting quotes, commas in quotes, and UTF-8 BOM.
 */
export function parseCsv(text = '') {
  const cleaned = String(text).replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field.trim());
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field.trim());
        rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field.trim());
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell !== ''));
}

function isTruthyStock(val) {
  const s = String(val || '').trim().toLowerCase();
  if (!s) return false;
  if (['true', '1', 'yes', 'y', 'on', 'ok', 'มี', 'มีของ', 'ว่าง', 'in stock', 'available', '✓', '✔', 'x'].includes(s)) {
    return true;
  }
  const num = Number(s);
  return Number.isFinite(num) && num > 0;
}

function parsePrice(val) {
  const digits = String(val || '').replace(/[^\d]/g, '');
  if (!digits) return null;
  const n = parseInt(digits, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Syncs TFT Mythic Chibi stock/price/note from a published Google Sheet CSV URL.
 */
export async function syncGoogleSheet(overrideUrl) {
  const csvUrl = (overrideUrl ?? getSetting('tft_sheet_csv_url', '')).trim();
  if (!csvUrl) {
    throw new Error('ยังไม่ได้ตั้งค่าลิงก์ Google Sheet CSV');
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(csvUrl);
  } catch {
    throw new Error('รูปแบบลิงก์ Google Sheet CSV ไม่ถูกต้อง');
  }
  const allowedHosts = ['docs.google.com', 'sheets.googleapis.com'];
  const isGoogleUserContent = parsedUrl.hostname.endsWith('.googleusercontent.com');
  if (
    parsedUrl.protocol !== 'https:' ||
    (!allowedHosts.includes(parsedUrl.hostname) && !isGoogleUserContent)
  ) {
    throw new Error('อนุญาตเฉพาะลิงก์ HTTPS จาก docs.google.com เท่านั้น');
  }

  const res = await fetch(csvUrl, {
    headers: { 'User-Agent': 'Rexizshop-Store/1.0' },
  });
  if (!res.ok) {
    throw new Error(`ดึงข้อมูล Google Sheet ไม่สำเร็จ (HTTP ${res.status})`);
  }
  const csvText = await res.text();
  const rows = parseCsv(csvText);
  if (rows.length < 2) {
    throw new Error('ไฟล์ Google Sheet ไม่มีข้อมูล (ต้องมีแถวหัวตารางและข้อมูลอย่างน้อย 1 แถว)');
  }

  const headers = rows[0].map((h) => h.toLowerCase().trim());
  const findCol = (candidates, fallback) => {
    const idx = headers.findIndex((h) => candidates.some((c) => h.includes(c)));
    return idx >= 0 ? idx : fallback;
  };

  const nameIdx = findCol(['chibi', 'name', 'ชื่อ'], 0);
  const stockIdx = findCol(['stock', 'มีของ', 'สถานะ', 'status', 'available'], 1);
  const priceIdx = findCol(['price', 'ราคา'], 2);
  const installIdx = findCol(['installment', 'ผ่อน'], 3);
  const noteIdx = findCol(['note', 'หมายเหตุ', 'เซิร์ฟ', 'server'], 4);
  const imageIdx = findCol(['image', 'avatar', 'img', 'รูป'], -1);

  const existing = db.prepare('SELECT id, normalized_name FROM tft_chibis').all();
  const byNorm = new Map(existing.map((r) => [r.normalized_name, r.id]));

  const now = new Date().toISOString();
  const resetAll = db.prepare('UPDATE tft_chibis SET in_stock = 0');
  const updateOne = db.prepare(`
    UPDATE tft_chibis
    SET in_stock = ?, price_cash = ?, installment_text = ?, note = ?,
        avatar_url = COALESCE(NULLIF(?, ''), avatar_url),
        updated_at = ?
    WHERE id = ?
  `);
  const insertCustom = db.prepare(`
    INSERT OR REPLACE INTO tft_chibis (id, name, normalized_name, avatar_url, in_stock, price_cash, installment_text, note, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let matched = 0;
  let inStockCount = 0;
  let unmatched = [];

  db.exec('BEGIN');
  try {
    resetAll.run();
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const rawName = r[nameIdx] || '';
      if (!rawName) continue;
      const norm = normalizeChibiName(rawName);
      const chibiId = byNorm.get(norm);
      const inStock = isTruthyStock(r[stockIdx]) ? 1 : 0;
      const price = priceIdx < r.length ? parsePrice(r[priceIdx]) : null;
      const installmentText = installIdx < r.length ? String(r[installIdx] || '').trim() : '';
      const note = noteIdx < r.length ? String(r[noteIdx] || '').trim() : '';
      const customImg =
        imageIdx >= 0 && imageIdx < r.length ? String(r[imageIdx] || '').trim() : '';

      if (!chibiId) {
        if (customImg && /^https?:\/\//i.test(customImg)) {
          const customId = `custom-${norm.replace(/\s+/g, '-')}`;
          insertCustom.run(customId, rawName, norm, customImg, inStock, price, installmentText, note, now);
          matched++;
          if (inStock) inStockCount++;
        } else {
          unmatched.push(rawName);
        }
        continue;
      }

      updateOne.run(inStock, price, installmentText, note, customImg, now, chibiId);
      matched++;
      if (inStock) inStockCount++;
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  setSetting('tft_last_sheet_sync', now);
  return {
    total_rows: rows.length - 1,
    matched,
    in_stock: inStockCount,
    unmatched: unmatched.slice(0, 20),
    synced_at: now,
  };
}

export function generateSheetTemplateCsv() {
  const rows = db
    .prepare('SELECT name, in_stock, price_cash, installment_text, note FROM tft_chibis ORDER BY name ASC')
    .all();
  const escape = (v) => {
    const s = String(v ?? '');
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = ['Chibi Name,In Stock,Price,Installment,Note'];
  for (const r of rows) {
    lines.push(
      [
        escape(r.name),
        r.in_stock ? 'TRUE' : 'FALSE',
        r.price_cash ?? '',
        escape(r.installment_text || ''),
        escape(r.note || ''),
      ].join(',')
    );
  }
  return '\uFEFF' + lines.join('\r\n');
}

// ========================
// OCR FUZZY MATCHING & JSON STOCK IMPORT (NEVER STORES CREDENTIALS)
// ========================

function stripChibiPrefix(str = '') {
  return String(str)
    .toLowerCase()
    .replace(/^ch[il1b]{1,4}\s+/i, '')
    .replace(/^chibi\s*/i, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function compactAlphaNum(str = '') {
  return stripChibiPrefix(str).replace(/\s+/g, '');
}

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = new Array(n + 1);
  let curr = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[n];
}

function levSim(a, b) {
  const maxLen = Math.max(a.length, b.length);
  if (!maxLen) return 0;
  return 1 - levenshtein(a, b) / maxLen;
}

function orderedSubseqRatio(shortStr, longStr) {
  if (!shortStr.length || !longStr.length) return 0;
  let i = 0;
  for (let j = 0; j < longStr.length && i < shortStr.length; j++) {
    if (shortStr[i] === longStr[j]) i++;
  }
  return i / shortStr.length;
}

function bestWordMatchScore(candWord, rawWords) {
  let best = 0;
  for (const rw of rawWords) {
    if (!rw) continue;
    if (rw === candWord) return 1.0;
    const sim = levSim(rw, candWord);
    if (sim > best) best = sim;
    // Substring match for OCR-clipped prefix/suffix (e.g. "ark" in "dark", "pirit" in "spirit")
    if (rw.length >= 3 && candWord.includes(rw)) {
      const subScore = 0.72 + 0.28 * (rw.length / candWord.length);
      if (subScore > best) best = subScore;
    } else if (candWord.length >= 3 && rw.includes(candWord)) {
      const subScore = 0.75 + 0.25 * (candWord.length / rw.length);
      if (subScore > best) best = subScore;
    }
  }
  return best;
}

export function fuzzyMatchTftChibi(rawReward, candidates) {
  const rawClean = stripChibiPrefix(rawReward);
  const rawCompact = compactAlphaNum(rawReward);
  if (!rawCompact || rawCompact.length < 3) return null;

  const rawWordsAll = rawClean.split(' ').filter(Boolean);
  // Filter out 1-char OCR noise tokens (e.g. "L", "I", "E", "D") when longer tokens exist
  const rawWordsClean = rawWordsAll.filter((w) => w.length >= 2);
  const rawWords = rawWordsClean.length > 0 ? rawWordsClean : rawWordsAll;
  const rawLast = rawWords[rawWords.length - 1] || '';
  const rawLast2 = rawWords.length >= 2 ? `${rawWords[rawWords.length - 2]} ${rawLast}` : '';

  // Pre-count how many candidates share each 1-word / 2-word champion tail (e.g. "lee sin" -> unique!)
  const tail1Counts = new Map();
  const tail2Counts = new Map();
  for (const c of candidates) {
    const cw = stripChibiPrefix(c.name).split(' ').filter(Boolean);
    const t1 = cw[cw.length - 1] || '';
    const t2 = cw.length >= 2 ? `${cw[cw.length - 2]} ${t1}` : '';
    if (t1) tail1Counts.set(t1, (tail1Counts.get(t1) || 0) + 1);
    if (t2) tail2Counts.set(t2, (tail2Counts.get(t2) || 0) + 1);
  }

  let best = null;
  for (const c of candidates) {
    if (c.compact === rawCompact) {
      return { chibi: c, score: 1.0 };
    }

    const candWords = stripChibiPrefix(c.name).split(' ').filter(Boolean);
    const candTail1 = candWords[candWords.length - 1] || '';
    const candTail2 = candWords.length >= 2 ? `${candWords[candWords.length - 2]} ${candTail1}` : '';

    const simCompact = levSim(rawCompact, c.compact);
    const shorter = rawCompact.length <= c.compact.length ? rawCompact : c.compact;
    const longer = rawCompact.length <= c.compact.length ? c.compact : rawCompact;
    const subseq = orderedSubseqRatio(shorter, longer);
    const lastSim = rawLast && c.lastWord ? levSim(rawLast, c.lastWord) : 0;

    // 1. Order-sensitive score (good for dropped letters in order)
    const orderScore = simCompact * 0.52 + subseq * 0.28 + lastSim * 0.2;

    // 2. Order-independent token-bag score (handles scrambled OCR like "L < Cosmic I ark Lux" or "Si Blossom pirit E Sett")
    let bagScore = 0;
    if (candWords.length > 0 && rawWords.length > 0) {
      const wordScores = candWords.map((cw) => bestWordMatchScore(cw, rawWords));
      const avgCand = wordScores.reduce((s, v) => s + v, 0) / wordScores.length;
      const tailMatch =
        candTail2 && rawLast2 && levSim(rawLast2, candTail2) >= 0.85
          ? 1.0
          : lastSim;
      bagScore = avgCand * 0.72 + tailMatch * 0.28;
    }

    // 3. Unique champion-tail fallback (e.g. "Chibi I Lee Sin" when only 1 Mythic Lee Sin exists)
    let uniqueTailScore = 0;
    if (candTail2 && rawLast2 && levSim(rawLast2, candTail2) >= 0.88 && tail2Counts.get(candTail2) === 1) {
      uniqueTailScore = 0.82;
    } else if (candTail1 && rawLast && levSim(rawLast, candTail1) >= 0.9 && tail1Counts.get(candTail1) === 1) {
      uniqueTailScore = 0.76;
    }

    const score = Math.max(orderScore, bagScore, uniqueTailScore);
    if (!best || score > best.score) {
      best = { chibi: c, score };
    }
  }

  return best && best.score >= 0.56 ? best : null;
}

export function recalculateTftStockCounts() {
  const now = new Date().toISOString();
  db.prepare('UPDATE tft_chibis SET in_stock = 0, stock_count = 0').run();
  const counts = db
    .prepare("SELECT chibi_id, COUNT(*) as c FROM tft_stock_items WHERE status = 'available' GROUP BY chibi_id")
    .all();
  const upd = db.prepare('UPDATE tft_chibis SET in_stock = 1, stock_count = ?, updated_at = ? WHERE id = ?');
  for (const row of counts) {
    upd.run(row.c, now, row.chibi_id);
  }
  return counts.length;
}

export function clearAllTftStock(chibiId = null) {
  db.exec('BEGIN IMMEDIATE');
  try {
    let deleted = 0;
    if (chibiId) {
      const info = db
        .prepare("DELETE FROM tft_stock_items WHERE chibi_id = ? AND status = 'available'")
        .run(chibiId);
      deleted = Number(info.changes || 0);
    } else {
      const info = db
        .prepare("DELETE FROM tft_stock_items WHERE status = 'available'")
        .run();
      deleted = Number(info.changes || 0);
    }
    recalculateTftStockCounts();
    db.exec('COMMIT');
    return { deleted };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/**
 * Imports TFT auto-delivery stock items from an array of account/reward objects.
 * Expected format: { line: "id:password:reward", id, password, reward, ... }
 * Only stores `delivery_line` ("id:password:reward") in `tft_stock_items` (never exposed publicly;
 * delivered exclusively to the buyer after purchase).
 */
export function importTftStockFromJson(entries = [], { mode = 'add', default_price = null } = {}) {
  if (!Array.isArray(entries)) {
    throw new Error('ไฟล์ JSON ต้องเป็นรูปแบบ Array ([ ... ])');
  }

  const dbRows = db.prepare('SELECT id, name FROM tft_chibis').all();
  if (!dbRows.length) {
    throw new Error('ยังไม่มีรายชื่อ TFT Mythic Chibi ในระบบ กรุณากดซิงค์ข้อมูลจาก Riot ก่อน');
  }

  const candidates = dbRows.map((r) => {
    const clean = stripChibiPrefix(r.name);
    const words = clean.split(' ').filter(Boolean);
    return {
      id: r.id,
      name: r.name,
      compact: clean.replace(/\s+/g, ''),
      lastWord: words[words.length - 1] || '',
    };
  });

  const parsedItems = [];
  const unmatchedEntries = [];
  const matchLog = new Map(); // rawReward -> { raw, matched_name, score, count }
  const unmatched = [];
  let invalidLineCount = 0;

  for (const item of entries) {
    let rawId = '';
    let rawPassword = '';
    let rawReward = '';

    if (typeof item === 'string') {
      const parts = item.trim().split(':');
      if (parts.length >= 3) {
        rawId = parts[0].trim();
        rawPassword = parts[1].trim();
        rawReward = parts.slice(2).join(':').trim();
      } else {
        rawReward = item.trim();
      }
    } else if (item && typeof item === 'object') {
      rawId = String(item.id || '').trim();
      rawPassword = String(item.password || '').trim();
      rawReward = String(item.reward || item.chibi || item.name || '').trim();

      if ((!rawId || !rawPassword || !rawReward) && typeof item.line === 'string') {
        const parts = item.line.trim().split(':');
        if (parts.length >= 3) {
          if (!rawId) rawId = parts[0].trim();
          if (!rawPassword) rawPassword = parts[1].trim();
          if (!rawReward) rawReward = parts.slice(2).join(':').trim();
        }
      }
    }

    if (!rawReward) continue;

    const hit = fuzzyMatchTftChibi(rawReward, candidates);
    if (!hit) {
      unmatched.push(rawReward);
      if (rawId && rawPassword) {
        const dedupeKey = crypto
          .createHash('sha256')
          .update(`${rawId.toLowerCase()}:${rawPassword}`)
          .digest('hex');
        unmatchedEntries.push({
          raw_id: rawId,
          raw_password: rawPassword,
          raw_reward: rawReward,
          raw_line: `${rawId}:${rawPassword}:${rawReward}`,
          dedupe_key: dedupeKey,
        });
      }
      continue;
    }

    if (!rawId || !rawPassword) {
      invalidLineCount++;
      continue;
    }

    const deliveryLine = `${rawId}:${rawPassword}:${hit.chibi.name}`;
    const dedupeKey = crypto
      .createHash('sha256')
      .update(`${rawId.toLowerCase()}:${rawPassword}`)
      .digest('hex');

    parsedItems.push({
      chibi_id: hit.chibi.id,
      chibi_name: hit.chibi.name,
      delivery_line: deliveryLine,
      dedupe_key: dedupeKey,
    });

    const prev = matchLog.get(rawReward);
    if (prev) {
      prev.count += 1;
    } else {
      matchLog.set(rawReward, {
        raw: rawReward,
        matched_name: hit.chibi.name,
        score: Math.round(hit.score * 100),
        count: 1,
      });
    }
  }

  const now = new Date().toISOString();
  const parsedPrice =
    default_price !== null && default_price !== '' && Number.isFinite(Number(default_price))
      ? Math.max(100, Math.round(Number(default_price)))
      : 100;

  let addedEntries = 0;
  let duplicateSkipped = 0;
  let unmatchedSaved = 0;
  const touchedChibiIds = new Set();

  db.exec('BEGIN IMMEDIATE');
  try {
    if (mode === 'replace') {
      db.prepare("DELETE FROM tft_stock_items WHERE status = 'available'").run();
    }

    const insertStock = db.prepare(`
      INSERT OR IGNORE INTO tft_stock_items (chibi_id, delivery_line, dedupe_key, status, created_at)
      VALUES (?, ?, ?, 'available', ?)
    `);
    const deleteUnmatchedByKey = db.prepare('DELETE FROM tft_unmatched_stock WHERE dedupe_key = ?');

    for (const p of parsedItems) {
      const info = insertStock.run(p.chibi_id, p.delivery_line, p.dedupe_key, now);
      if (Number(info.changes || 0) > 0) {
        addedEntries++;
        touchedChibiIds.add(p.chibi_id);
      } else {
        duplicateSkipped++;
      }
      // If this account was previously stuck in unmatched, remove it now that it's matched
      deleteUnmatchedByKey.run(p.dedupe_key);
    }

    if (unmatchedEntries.length > 0) {
      const existsInStock = db.prepare('SELECT 1 FROM tft_stock_items WHERE dedupe_key = ? LIMIT 1');
      const insertUnmatched = db.prepare(`
        INSERT OR IGNORE INTO tft_unmatched_stock (raw_id, raw_password, raw_reward, raw_line, dedupe_key, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      for (const u of unmatchedEntries) {
        if (existsInStock.get(u.dedupe_key)) continue;
        const info = insertUnmatched.run(
          u.raw_id,
          u.raw_password,
          u.raw_reward,
          u.raw_line,
          u.dedupe_key,
          now
        );
        if (Number(info.changes || 0) > 0) unmatchedSaved++;
      }
    }

    if (touchedChibiIds.size > 0) {
      const setPriceStmt = db.prepare(
        'UPDATE tft_chibis SET price_cash = CASE WHEN price_cash IS NULL OR price_cash < 100 THEN ? ELSE price_cash END, updated_at = ? WHERE id = ?'
      );
      for (const chibiId of touchedChibiIds) {
        setPriceStmt.run(parsedPrice, now, chibiId);
      }
    }

    recalculateTftStockCounts();
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const inStockUnique = db
    .prepare('SELECT COUNT(*) as c FROM tft_chibis WHERE in_stock = 1')
    .get().c;

  setSetting('tft_last_sheet_sync', now);

  return {
    total_entries: entries.length,
    matched_entries: parsedItems.length,
    added_entries: addedEntries,
    duplicate_skipped: duplicateSkipped,
    invalid_line_count: invalidLineCount,
    unique_chibis_in_stock: inStockUnique,
    matched_details: [...matchLog.values()],
    unmatched,
    unmatched_saved: unmatchedSaved,
    synced_at: now,
  };
}
