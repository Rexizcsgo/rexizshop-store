import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { db, UPLOADS_DIR } from './db.js';
import { mergeHandoffPayloads, buildListingSearchText } from './handoffParser.js';

const BASE_DIR = 'E:\\Golden spatula Capture\\GS-Artwork\\jpgpng';
const INFO_DIR = path.join(BASE_DIR, 'INFO JSON');
const PRICE_DIR = path.join(BASE_DIR, 'Price JSON');

// Vision-verified poster readings for files without Price JSON or ราคาและลำดับ.json
const VISION_PRICES = {
  GS0002: { price_cash: 499, allow_installment: false, rank_label: 'Master', bind_status: 'สะอาด ยกเมล์ไก่ สามารถยกเลิกผูก' },
  GS0003: { price_cash: 899, allow_installment: false, rank_label: 'Master', bind_status: 'สะอาด ยกเมล์ไก่ สามารถยกเลิกผูก' },
  GS0006: { price_cash: 799, allow_installment: false, rank_label: 'Master', bind_status: 'สะอาด ยกเมล์ไก่ สามารถยกเลิกผูก' },
  GS0010: { price_cash: 599, allow_installment: false, rank_label: '', bind_status: 'สะอาด ยกเมล์ไก่ สามารถยกเลิกผูก' },
  GS0016: { price_cash: 699, allow_installment: false, rank_label: 'Master', bind_status: 'สะอาด ยกเมล์ไก่ สามารถยกเลิกผูก' },
  GS0020: { price_cash: 549, allow_installment: false, rank_label: '', bind_status: 'สะอาด ยกเมล์ไก่ สามารถยกเลิกผูก' },
  GS0024: { price_cash: 1799, allow_installment: true, installment_down: 999, installment_months: 1, installment_monthly: 850, installment_interest: 50, rank_label: '', bind_status: 'สะอาด ยกเมล์ไก่ สามารถยกเลิกผูก' },
  GS0027: { price_cash: 749, allow_installment: false, rank_label: '', bind_status: 'สะอาด ยกเมล์ไก่ สามารถยกเลิกผูก' },
  GS0048: { price_cash: 699, allow_installment: false, rank_label: '', bind_status: 'สะอาด ยกเมล์ไก่ สามารถยกเลิกผูก' },
  GS0051: { price_cash: 899, allow_installment: true, installment_down: 799, installment_months: 1, installment_monthly: 700, installment_interest: 25, rank_label: '', bind_status: 'สะอาด ยกเมล์ไก่ สามารถยกเลิกผูก' },
  GS0028: { price_cash: 0, allow_installment: true, rank_label: '', bind_status: '' },
  GS0009: { price_cash: 1799, allow_installment: true, installment_down: 799, installment_months: 1, installment_monthly: 1050, installment_interest: 50, rank_label: '', bind_status: 'สะอาด ยกเมล์ไก่ สามารถยกเลิกผูก' },
  GS0041: { price_cash: 1999, allow_installment: true, installment_down: 1000, installment_months: 2, installment_monthly: 550, installment_interest: 50, installment_max_months: 3, rank_label: '', bind_status: 'สะอาด ยกเมล์ไก่ สามารถยกเลิกผูก' },
  GS0042: { price_cash: 5499, allow_installment: true, installment_down: 1650, installment_months: 4, installment_monthly: 1062, installment_interest: 100, installment_max_months: 6, rank_label: '', bind_status: 'สะอาด ยกเมล์ไก่ สามารถยกเลิกผูก' },
  GS0044: { price_cash: 799, allow_installment: false, rank_label: '', bind_status: 'สะอาด ยกเมล์ไก่ สามารถยกเลิกผูก' },
  GS0045: { price_cash: 3250, allow_installment: true, installment_down: 1625, installment_months: 3, installment_monthly: 642, installment_interest: 100, installment_max_months: 6, rank_label: '', bind_status: 'สะอาด ยกเมล์ไก่ สามารถยกเลิกผูก' },
};

const priceOrder = JSON.parse(
  fs.readFileSync(path.join(BASE_DIR, 'ราคาและลำดับ.json'), 'utf8').replace(/^\uFEFF/, '')
);
const orderPriceByCode = new Map();
for (const entry of priceOrder) {
  const m = String(entry.output || entry.path || '').match(/_(\d+)exported/i);
  if (m) orderPriceByCode.set('GS' + m[1].padStart(4, '0'), entry.price);
}

async function run() {
  const files = fs.readdirSync(BASE_DIR).filter((f) => /\.(png|jpg|jpeg|webp)$/i.test(f));
  const targets = files.filter(
    (f) =>
      f.startsWith('ขายแล้ว') ||
      f.startsWith('ผ่อน') ||
      f.startsWith('ติดผ่อน') ||
      f.startsWith('ออกแล้ว')
  );

  let inserted = 0;
  let updated = 0;

  for (const filename of targets) {
    const m = filename.match(/(\d{2,4})/);
    if (!m) continue;
    const code = 'GS' + m[1].padStart(4, '0');
    const status = filename.startsWith('ขายแล้ว') || filename.startsWith('ออกแล้ว') ? 'sold' : 'reserved';

    // Load INFO JSON
    const infoPath = path.join(INFO_DIR, `${code}.json`);
    let counts = {};
    let owned_items = [];
    let title = `ไอดี Golden Spatula ${code}`;
    if (fs.existsSync(infoPath)) {
      const infoRaw = JSON.parse(fs.readFileSync(infoPath, 'utf8').replace(/^\uFEFF/, ''));
      const merged = mergeHandoffPayloads([{ filename: `${code}.json`, data: infoRaw }]);
      counts = merged.counts || {};
      owned_items = merged.owned_items || [];
      title = merged.suggested_title || title;
    }

    // Resolve price/installment/rank/bind: Price JSON -> Vision -> ราคาและลำดับ.json
    let meta = {};
    const priceJsonPath = path.join(PRICE_DIR, `price_${code}.json`);
    if (fs.existsSync(priceJsonPath)) {
      const pj = JSON.parse(fs.readFileSync(priceJsonPath, 'utf8').replace(/^\uFEFF/, ''));
      meta = pj.listing || {};
    } else if (VISION_PRICES[code]) {
      meta = VISION_PRICES[code];
    } else if (orderPriceByCode.has(code)) {
      const p = orderPriceByCode.get(code);
      meta = {
        price_cash: p,
        allow_installment: p >= 1000,
        bind_status: 'สะอาด ยกเมล์ไก่ สามารถยกเลิกผูก',
      };
    }

    // Compress poster image to WebP
    const imgBuf = fs.readFileSync(path.join(BASE_DIR, filename));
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

    const price_cash = Math.max(0, parseInt(meta.price_cash, 10) || 0);
    const allow_installment =
      typeof meta.allow_installment === 'boolean' ? (meta.allow_installment ? 1 : 0) : null;
    const installment_down = meta.installment_down ?? null;
    const installment_months = meta.installment_months ?? null;
    const installment_monthly = meta.installment_monthly ?? null;
    const installment_interest = meta.installment_interest ?? null;
    const installment_max_months = meta.installment_max_months ?? null;
    const installment_note = String(meta.installment_note || '').trim();
    const rank_label = String(meta.rank_label || '').trim();
    const bind_status = String(meta.bind_status || '').trim();

    const search_text = buildListingSearchText({
      code,
      title,
      rank_label,
      bind_status,
      description: '',
      owned_items,
    });

    const now = new Date().toISOString();
    const existing = db
      .prepare('SELECT id FROM listings WHERE game = ? AND UPPER(code) = ?')
      .get('golden_spatula', code);

    if (existing) {
      db.prepare(`
        UPDATE listings SET
          status = ?, title = ?, price_cash = ?, allow_installment = ?,
          installment_down = ?, installment_months = ?, installment_monthly = ?,
          installment_interest = ?, installment_max_months = ?, installment_note = ?,
          rank_label = ?, bind_status = ?,
          images_json = ?, counts_json = ?, owned_items_json = ?, search_text = ?,
          updated_at = ?
        WHERE id = ?
      `).run(
        status,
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
      updated++;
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
        '',
        JSON.stringify([imageUrl]),
        JSON.stringify(counts),
        JSON.stringify(owned_items),
        search_text,
        0,
        now,
        now
      );
      inserted++;
    }
  }

  const countsByStatus = db
    .prepare('SELECT status, COUNT(*) as c FROM listings GROUP BY status')
    .all();
  console.log({ inserted, updated, countsByStatus });
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
