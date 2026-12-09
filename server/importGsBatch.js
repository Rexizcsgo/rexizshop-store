import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { db, UPLOADS_DIR } from './db.js';
import { mergeHandoffPayloads, buildListingSearchText } from './handoffParser.js';

const BASE_DIR = process.argv[2] || 'E:\\Golden spatula Capture\\GS-Artwork\\jpgpng';
const INFO_DIR = path.join(BASE_DIR, 'INFO JSON');
const PRICE_DIR = path.join(BASE_DIR, 'Price JSON');

function toNullableInt(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

async function run() {
  if (!fs.existsSync(PRICE_DIR)) {
    throw new Error(`Price JSON directory not found: ${PRICE_DIR}`);
  }

  const priceFiles = fs
    .readdirSync(PRICE_DIR)
    .filter((f) => /^price_.*\.json$/i.test(f))
    .sort();

  const summary = {
    inserted: 0,
    updated: 0,
    skipped: 0,
    missingInfo: [],
    warnings: [],
    items: [],
  };

  for (const pf of priceFiles) {
    const pricePath = path.join(PRICE_DIR, pf);
    const priceData = JSON.parse(fs.readFileSync(pricePath, 'utf8').replace(/^\uFEFF/, ''));
    const code = String(priceData.account || '').trim().toUpperCase();
    const srcImgName = String(priceData.source_image || '').trim();
    const l = priceData.listing || {};

    if (!code || !srcImgName) {
      summary.skipped++;
      summary.warnings.push(`${pf}: missing account or source_image`);
      continue;
    }

    // Strict guard: only exported images, never ผ่อน or ขายแล้ว
    if (
      !/exported\./i.test(srcImgName) ||
      srcImgName.includes('ผ่อน') ||
      srcImgName.includes('ขายแล้ว')
    ) {
      summary.skipped++;
      summary.warnings.push(`${code}: skipped non-exported image (${srcImgName})`);
      continue;
    }

    const srcImgPath = path.join(BASE_DIR, srcImgName);
    if (!fs.existsSync(srcImgPath)) {
      summary.skipped++;
      summary.warnings.push(`${code}: image not found (${srcImgName})`);
      continue;
    }

    // Read & merge INFO JSON if present
    const infoPath = path.join(INFO_DIR, `${code}.json`);
    let counts = {};
    let owned_items = [];
    let title = `ไอดี Golden Spatula ${code}`;
    let hasInfo = false;

    if (fs.existsSync(infoPath)) {
      const infoRaw = JSON.parse(fs.readFileSync(infoPath, 'utf8').replace(/^\uFEFF/, ''));
      const merged = mergeHandoffPayloads([{ filename: `${code}.json`, data: infoRaw }]);
      counts = merged.counts || {};
      owned_items = merged.owned_items || [];
      title = merged.suggested_title || title;
      hasInfo = true;
    } else {
      summary.missingInfo.push(code);
    }

    // Compress poster image to WebP in UPLOADS_DIR
    const imgBuf = fs.readFileSync(srcImgPath);
    const shortHash = crypto.createHash('sha1').update(imgBuf).digest('hex').slice(0, 10);
    const outName = `${code.toLowerCase()}-${shortHash}.webp`;
    const outPath = path.join(UPLOADS_DIR, outName);
    if (!fs.existsSync(outPath)) {
      await sharp(imgBuf)
        .rotate()
        .resize({ width: 1600, height: 2400, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 84 })
        .toFile(outPath);
    }
    const imageUrl = `/uploads/${outName}`;

    const price_cash = Math.max(0, parseInt(l.price_cash, 10) || 0);
    const allow_installment =
      typeof l.allow_installment === 'boolean' ? (l.allow_installment ? 1 : 0) : null;
    const installment_down = toNullableInt(l.installment_down);
    const installment_months = toNullableInt(l.installment_months);
    const installment_monthly = toNullableInt(l.installment_monthly);
    const installment_interest = toNullableInt(l.installment_interest);
    const installment_max_months = toNullableInt(l.installment_max_months);
    const installment_note = String(l.installment_note || '').trim();
    const rank_label = String(l.rank_label || '').trim();
    const bind_status = String(l.bind_status || '').trim();
    const description = '';

    const search_text = buildListingSearchText({
      code,
      title,
      rank_label,
      bind_status,
      description,
      owned_items,
    });

    const now = new Date().toISOString();
    const existing = db
      .prepare('SELECT id, images_json FROM listings WHERE game = ? AND UPPER(code) = ?')
      .get('golden_spatula', code);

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
        JSON.stringify([imageUrl]),
        JSON.stringify(counts),
        JSON.stringify(owned_items),
        search_text,
        now,
        existing.id
      );
      summary.updated++;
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
        code,
        title,
        'available',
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
        JSON.stringify([imageUrl]),
        JSON.stringify(counts),
        JSON.stringify(owned_items),
        search_text,
        0,
        now,
        now
      );
      summary.inserted++;
    }

    summary.items.push({
      code,
      price_cash,
      installment: allow_installment === 1 ? 'yes' : 'no',
      hasInfo,
      ownedCount: owned_items.length,
    });
  }

  console.log(
    JSON.stringify(
      {
        inserted: summary.inserted,
        updated: summary.updated,
        skipped: summary.skipped,
        total_in_db: db.prepare('SELECT COUNT(*) as c FROM listings').get().c,
        missingInfo: summary.missingInfo,
        warnings: summary.warnings,
      },
      null,
      2
    )
  );
}

run().catch((err) => {
  console.error('Import failed:', err);
  process.exit(1);
});
