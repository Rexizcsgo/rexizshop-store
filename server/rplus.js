import crypto from 'node:crypto';

const ROBLOX_LOOKUP_CACHE = new Map(); // key -> { expiresAt, data }
const ROBLOX_LOOKUP_TTL_MS = 60 * 1000;
const HEARTBEAT_TTL_MS = 90 * 1000;
const MAX_RPLUS_ROBUX = 5000;
const LEASE_SECONDS = 180;

export function initRplusSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS rplus_jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      idempotency_key TEXT UNIQUE,
      baht_amount INTEGER NOT NULL,
      rplus_rate REAL NOT NULL,
      robux_amount INTEGER NOT NULL,
      roblox_user_id TEXT NOT NULL,
      roblox_username TEXT NOT NULL,
      roblox_display_name TEXT NOT NULL DEFAULT '',
      roblox_avatar_url TEXT NOT NULL DEFAULT '',
      contact_info TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'queued',
      is_split INTEGER NOT NULL DEFAULT 0,
      split_confirmed INTEGER NOT NULL DEFAULT 0,
      split_plan_json TEXT NOT NULL DEFAULT '[]',
      robux_sent INTEGER NOT NULL DEFAULT 0,
      points_refunded INTEGER NOT NULL DEFAULT 0,
      worker_id TEXT NOT NULL DEFAULT '',
      lease_expires_at TEXT NOT NULL DEFAULT '',
      sender_account_label TEXT NOT NULL DEFAULT '',
      failure_code TEXT NOT NULL DEFAULT '',
      failure_reason_th TEXT NOT NULL DEFAULT '',
      screenshot_url TEXT NOT NULL DEFAULT '',
      refunded_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      completed_at TEXT NOT NULL DEFAULT ''
    );

    CREATE INDEX IF NOT EXISTS idx_rplus_jobs_status_created
      ON rplus_jobs (status, id ASC);

    CREATE INDEX IF NOT EXISTS idx_rplus_jobs_user_created
      ON rplus_jobs (user_id, id DESC);

    CREATE TABLE IF NOT EXISTS rplus_transfers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      job_id INTEGER NOT NULL REFERENCES rplus_jobs(id) ON DELETE CASCADE,
      seq_no INTEGER NOT NULL DEFAULT 1,
      robux_amount INTEGER NOT NULL,
      sender_account_label TEXT NOT NULL,
      roblox_tx_id TEXT NOT NULL,
      before_balance INTEGER,
      after_balance INTEGER,
      screenshot_url TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_rplus_transfers_unique_tx
      ON rplus_transfers (sender_account_label, roblox_tx_id);

    CREATE INDEX IF NOT EXISTS idx_rplus_transfers_job
      ON rplus_transfers (job_id, seq_no ASC);

    CREATE TABLE IF NOT EXISTS rplus_worker_state (
      worker_id TEXT PRIMARY KEY,
      status TEXT NOT NULL DEFAULT 'offline',
      active_job_id INTEGER,
      active_sender_label TEXT NOT NULL DEFAULT '',
      max_single_order_robux INTEGER NOT NULL DEFAULT 0,
      total_available_robux INTEGER NOT NULL DEFAULT 0,
      accounts_summary_json TEXT NOT NULL DEFAULT '[]',
      last_error TEXT NOT NULL DEFAULT '',
      last_heartbeat_at TEXT NOT NULL
    );
  `);
}

function getRobloxConfig(getSetting) {
  try {
    const raw = getSetting('roblox_config_json', '{}');
    const parsed = JSON.parse(raw || '{}');
    return {
      rplus_rate: Number(parsed.rplus_rate) > 0 ? Number(parsed.rplus_rate) : 4.5,
      rplus_packages: Array.isArray(parsed.rplus_packages) ? parsed.rplus_packages : [10, 20, 50, 100, 200, 500, 1000],
    };
  } catch {
    return { rplus_rate: 4.5, rplus_packages: [10, 20, 50, 100, 200, 500, 1000] };
  }
}

function getWorkerSecret(getSetting) {
  return (process.env.RPLUS_WORKER_SECRET || getSetting('rplus_worker_secret', '') || '').trim();
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function parseAccountsSummary(rawJson) {
  try {
    const arr = JSON.parse(rawJson || '[]');
    if (!Array.isArray(arr)) return [];
    return arr.map((a) => {
      const balance = Math.max(0, Math.floor(Number(a.balance) || 0));
      const dailyLeft = Math.max(0, Math.floor(Number(a.daily_left) || 0));
      const monthlyLeft = Math.max(0, Math.floor(Number(a.monthly_left) || 0));
      const status = String(a.status || 'ready');
      const usable = status === 'ready' ? Math.max(0, Math.min(balance, dailyLeft, monthlyLeft)) : 0;
      return {
        label: String(a.label || 'acc'),
        roblox_username: String(a.roblox_username || ''),
        balance,
        daily_left: dailyLeft,
        monthly_left: monthlyLeft,
        usable_robux: usable,
        status,
      };
    });
  } catch {
    return [];
  }
}

/**
 * Computes a split delivery plan across available accounts.
 * Prefer 1 account if any single account can cover the entire robuxAmount.
 * Otherwise greedily allocate from largest usable accounts first.
 */
export function planSplitChunks(robuxAmount, accounts = [], reservedRobux = 0) {
  const target = Math.floor(Number(robuxAmount) || 0);
  if (target <= 0) return null;

  // Build mutable pool of usable amounts sorted descending
  const pool = accounts
    .filter((a) => a.usable_robux > 0)
    .map((a) => ({ label: a.label, usable: a.usable_robux }))
    .sort((a, b) => b.usable - a.usable);

  // Deduct currently reserved queue robux from pool conservatively
  let toReserve = Math.max(0, Math.floor(Number(reservedRobux) || 0));
  for (const acc of pool) {
    if (toReserve <= 0) break;
    const take = Math.min(acc.usable, toReserve);
    acc.usable -= take;
    toReserve -= take;
  }

  const remainingPool = pool.filter((a) => a.usable > 0).sort((a, b) => b.usable - a.usable);
  const totalAvailable = remainingPool.reduce((sum, a) => sum + a.usable, 0);
  if (totalAvailable < target) return null;

  // Check if a single account can cover it completely
  const single = remainingPool.find((a) => a.usable >= target);
  if (single) {
    return {
      is_split: false,
      rounds: 1,
      chunks: [{ label: single.label, amount: target }],
    };
  }

  // Otherwise split across multiple accounts
  const chunks = [];
  let left = target;
  for (const acc of remainingPool) {
    if (left <= 0) break;
    const take = Math.min(acc.usable, left);
    if (take > 0) {
      chunks.push({ label: acc.label, amount: take });
      left -= take;
    }
  }
  if (left > 0) return null;

  return {
    is_split: chunks.length > 1,
    rounds: chunks.length,
    chunks,
  };
}

export function computeRplusAvailability(db, getSetting) {
  const paused = getSetting('rplus_paused', '0') === '1';
  const cfg = getRobloxConfig(getSetting);
  const worker = db
    .prepare('SELECT * FROM rplus_worker_state ORDER BY last_heartbeat_at DESC LIMIT 1')
    .get();

  const queueRow = db
    .prepare(
      `SELECT
         COUNT(*) AS queue_count,
         COALESCE(SUM(MAX(0, robux_amount - robux_sent)), 0) AS reserved_robux
       FROM rplus_jobs
       WHERE status IN ('queued', 'claimed', 'sending')`
    )
    .get();

  const queueCount = Number(queueRow?.queue_count || 0);
  const reservedRobux = Number(queueRow?.reserved_robux || 0);

  if (!worker) {
    return {
      online: false,
      reason: paused ? 'paused' : 'offline',
      paused,
      worker_status: 'offline',
      last_heartbeat_at: null,
      queue_count: queueCount,
      reserved_robux: reservedRobux,
      raw_total_robux: 0,
      available_total_robux: 0,
      max_single_account_robux: 0,
      max_order_robux: 0,
      rplus_rate: cfg.rplus_rate,
      accounts: [],
    };
  }

  const hbMs = Date.parse(worker.last_heartbeat_at || '');
  const hbFresh = Number.isFinite(hbMs) && Date.now() - hbMs <= HEARTBEAT_TTL_MS;
  const accounts = parseAccountsSummary(worker.accounts_summary_json);
  const rawTotal = accounts.reduce((sum, a) => sum + a.usable_robux, 0);
  const availableTotal = Math.max(0, rawTotal - reservedRobux);

  // Compute max single account after conservative reservation
  const poolAfterReserve = accounts
    .filter((a) => a.usable_robux > 0)
    .map((a) => a.usable_robux)
    .sort((a, b) => b - a);
  let rem = reservedRobux;
  for (let i = 0; i < poolAfterReserve.length && rem > 0; i += 1) {
    const take = Math.min(poolAfterReserve[i], rem);
    poolAfterReserve[i] -= take;
    rem -= take;
  }
  const maxSingle = poolAfterReserve.length > 0 ? Math.max(...poolAfterReserve) : 0;
  const maxOrderRobux = Math.min(MAX_RPLUS_ROBUX, availableTotal);

  let reason = 'online';
  if (paused) reason = 'paused';
  else if (!hbFresh || worker.status === 'offline') reason = 'offline';
  else if (worker.status === 'error') reason = 'worker_error';
  else if (availableTotal <= 0) reason = 'out_of_stock';

  const online = reason === 'online';

  return {
    online,
    reason,
    paused,
    worker_id: worker.worker_id,
    worker_status: hbFresh ? worker.status : 'offline',
    active_job_id: worker.active_job_id || null,
    active_sender_label: worker.active_sender_label || '',
    last_error: worker.last_error || '',
    last_heartbeat_at: worker.last_heartbeat_at,
    queue_count: queueCount,
    reserved_robux: reservedRobux,
    raw_total_robux: rawTotal,
    available_total_robux: availableTotal,
    max_single_account_robux: maxSingle,
    max_order_robux: maxOrderRobux,
    rplus_rate: cfg.rplus_rate,
    accounts,
  };
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 6500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: ctrl.signal });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

async function lookupRobloxUsers(rawQuery) {
  const q = String(rawQuery || '').trim().replace(/^@+/, '');
  if (!q || q.length < 2 || q.length > 30) {
    return { exact: null, candidates: [] };
  }

  const cacheKey = q.toLowerCase();
  const cached = ROBLOX_LOOKUP_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const [exactRes, searchRes] = await Promise.all([
    fetchJsonWithTimeout('https://users.roblox.com/v1/usernames/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usernames: [q], excludeBannedUsers: true }),
    }).catch(() => ({ ok: false, data: {} })),
    fetchJsonWithTimeout(
      `https://users.roblox.com/v1/users/search?keyword=${encodeURIComponent(q)}&limit=10`
    ).catch(() => ({ ok: false, data: {} })),
  ]);

  let exact = null;
  if (exactRes.ok && Array.isArray(exactRes.data?.data) && exactRes.data.data.length > 0) {
    const u = exactRes.data.data[0];
    exact = {
      id: String(u.id),
      username: String(u.name || ''),
      displayName: String(u.displayName || u.name || ''),
      avatarUrl: '',
    };
  }

  const candidates = [];
  const seen = new Set(exact ? [exact.id] : []);
  if (searchRes.ok && Array.isArray(searchRes.data?.data)) {
    for (const u of searchRes.data.data) {
      const id = String(u.id);
      if (seen.has(id)) continue;
      seen.add(id);
      candidates.push({
        id,
        username: String(u.name || ''),
        displayName: String(u.displayName || u.name || ''),
        avatarUrl: '',
      });
      if (candidates.length >= 5) break;
    }
  }

  const allIds = [...(exact ? [exact.id] : []), ...candidates.map((c) => c.id)];
  if (allIds.length > 0) {
    const thumbRes = await fetchJsonWithTimeout(
      `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${encodeURIComponent(
        allIds.join(',')
      )}&size=150x150&format=Png&isCircular=false`
    ).catch(() => ({ ok: false, data: {} }));

    if (thumbRes.ok && Array.isArray(thumbRes.data?.data)) {
      const thumbMap = new Map();
      for (const item of thumbRes.data.data) {
        if (item.targetId && item.imageUrl) {
          thumbMap.set(String(item.targetId), String(item.imageUrl));
        }
      }
      if (exact) exact.avatarUrl = thumbMap.get(exact.id) || '';
      for (const c of candidates) {
        c.avatarUrl = thumbMap.get(c.id) || '';
      }
    }
  }

  const result = { exact, candidates };
  ROBLOX_LOOKUP_CACHE.set(cacheKey, { expiresAt: Date.now() + ROBLOX_LOOKUP_TTL_MS, data: result });
  if (ROBLOX_LOOKUP_CACHE.size > 500) {
    const firstKey = ROBLOX_LOOKUP_CACHE.keys().next().value;
    if (firstKey) ROBLOX_LOOKUP_CACHE.delete(firstKey);
  }
  return result;
}

function attachTransfers(db, jobs) {
  if (!jobs || jobs.length === 0) return [];
  const ids = jobs.map((j) => j.id);
  const placeholders = ids.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT * FROM rplus_transfers WHERE job_id IN (${placeholders}) ORDER BY seq_no ASC, id ASC`
    )
    .all(...ids);
  const byJob = new Map();
  for (const r of rows) {
    if (!byJob.has(r.job_id)) byJob.set(r.job_id, []);
    byJob.get(r.job_id).push(r);
  }
  return jobs.map((j) => ({
    ...j,
    split_plan: (() => {
      try {
        return JSON.parse(j.split_plan_json || '[]');
      } catch {
        return [];
      }
    })(),
    transfers: byJob.get(j.id) || [],
  }));
}

function refundJobRemaining(db, job, { failureCode, failureReasonTh, screenshotUrl = '' }) {
  const now = new Date().toISOString();
  const alreadySent = Math.max(0, Math.floor(Number(job.robux_sent) || 0));
  const totalRobux = Math.max(1, Math.floor(Number(job.robux_amount) || 1));
  const unsentRobux = Math.max(0, totalRobux - alreadySent);

  let refundPoints = 0;
  let nextStatus = 'failed_refunded';
  let orderDeliveryNote = '';

  if (alreadySent <= 0) {
    refundPoints = Math.max(0, Math.floor(Number(job.baht_amount) || 0));
    nextStatus = 'failed_refunded';
    orderDeliveryNote = `ส่งไม่สำเร็จ (คืน ${refundPoints.toLocaleString('th-TH')} Points แล้ว) • สาเหตุ: ${failureReasonTh}`;
  } else {
    refundPoints = Math.min(
      Math.floor(Number(job.baht_amount) || 0),
      Math.max(1, Math.round((unsentRobux / totalRobux) * Number(job.baht_amount || 0)))
    );
    nextStatus = 'partial_refunded';
    orderDeliveryNote = `ส่งสำเร็จแล้ว ${alreadySent.toLocaleString('th-TH')}/${totalRobux.toLocaleString(
      'th-TH'
    )} R$ • คืนเงินส่วนที่เหลือ ${unsentRobux.toLocaleString('th-TH')} R$ (${refundPoints.toLocaleString(
      'th-TH'
    )} Points) • สาเหตุ: ${failureReasonTh}`;
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    const fresh = db.prepare('SELECT * FROM rplus_jobs WHERE id = ?').get(job.id);
    if (!fresh || ['completed', 'failed_refunded', 'partial_refunded'].includes(fresh.status)) {
      db.exec('ROLLBACK');
      return { already_finalized: true, job: fresh };
    }

    if (refundPoints > 0) {
      db.prepare('UPDATE users SET points = points + ?, updated_at = ? WHERE id = ?').run(
        refundPoints,
        now,
        fresh.user_id
      );
      db.prepare(
        'INSERT INTO topup_transactions (user_id, method, amount, points_delta, status, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(
        fresh.user_id,
        'refund',
        refundPoints,
        refundPoints,
        'completed',
        `คืนเงิน R+ ออเดอร์ #${fresh.order_id} (@${fresh.roblox_username}): ${failureReasonTh}`,
        now
      );
    }

    db.prepare(
      `UPDATE rplus_jobs
       SET status = ?, points_refunded = ?, failure_code = ?, failure_reason_th = ?,
           screenshot_url = CASE WHEN ? != '' THEN ? ELSE screenshot_url END,
           refunded_at = ?, updated_at = ?, completed_at = ?
       WHERE id = ?`
    ).run(
      nextStatus,
      refundPoints,
      failureCode || 'FAILED',
      failureReasonTh || 'ไม่สามารถจัดส่งได้',
      screenshotUrl,
      screenshotUrl,
      now,
      now,
      now,
      fresh.id
    );

    db.prepare('UPDATE orders SET status = ?, delivery_note = ? WHERE id = ?').run(
      nextStatus,
      orderDeliveryNote,
      fresh.order_id
    );

    db.exec('COMMIT');
    const updated = db.prepare('SELECT * FROM rplus_jobs WHERE id = ?').get(fresh.id);
    return { already_finalized: false, refund_points: refundPoints, job: updated };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    throw err;
  }
}

export function registerRplusRoutes(
  app,
  { db, getSetting, setSetting, requireUser, requireAdmin, createRateLimiter }
) {
  initRplusSchema(db);

  const lookupLimiter = createRateLimiter({ windowMs: 60_000, max: 45 });
  const orderLimiter = createRateLimiter({ windowMs: 60_000, max: 12 });

  function requireWorker(req, res, next) {
    const configured = getWorkerSecret(getSetting);
    if (!configured) {
      return res.status(503).json({ error: 'RPLUS_WORKER_SECRET is not configured on server' });
    }
    const provided = String(req.headers['x-worker-secret'] || '').trim();
    if (!safeEqual(provided, configured)) {
      return res.status(401).json({ error: 'Invalid worker secret' });
    }
    next();
  }

  // ==================== PUBLIC / CUSTOMER ROUTES ====================

  app.get('/api/rplus/status', (_req, res) => {
    const avail = computeRplusAvailability(db, getSetting);
    res.json({
      online: avail.online,
      reason: avail.reason,
      queue_count: avail.queue_count,
      available_total_robux: avail.available_total_robux,
      max_single_account_robux: avail.max_single_account_robux,
      max_order_robux: avail.max_order_robux,
      rplus_rate: avail.rplus_rate,
      last_heartbeat_at: avail.last_heartbeat_at,
    });
  });

  app.get('/api/roblox/lookup', lookupLimiter, async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      if (!q || q.length < 2) {
        return res.status(400).json({ error: 'กรุณากรอกชื่อผู้ใช้ Roblox อย่างน้อย 2 ตัวอักษร' });
      }
      const result = await lookupRobloxUsers(q);
      res.json(result);
    } catch (err) {
      res.status(502).json({ error: `ไม่สามารถเชื่อมต่อ Roblox API ได้ชั่วคราว (${err.message})` });
    }
  });

  app.post('/api/rplus/orders', requireUser, orderLimiter, (req, res) => {
    try {
      const avail = computeRplusAvailability(db, getSetting);
      if (!avail.online) {
        return res.status(503).json({
          error: 'ระบบอัตโนมัติออฟไลน์ชั่วคราว กรุณาติดต่อแอดมิน',
          offline: true,
          reason: avail.reason,
        });
      }

      const rawBaht = req.body?.baht_amount;
      const bahtAmount = Number(rawBaht);
      if (!Number.isInteger(bahtAmount) || bahtAmount < 1) {
        return res.status(400).json({ error: 'กรุณากรอกงบประมาณเป็นจำนวนเต็มตั้งแต่ 1 บาทขึ้นไป (ห้ามใส่ทศนิยม)' });
      }

      const rate = avail.rplus_rate;
      const robuxAmount = Math.floor(bahtAmount * rate);
      if (robuxAmount < 1) {
        return res.status(400).json({ error: 'จำนวน Robux ที่คำนวณได้ต้องมากกว่า 0' });
      }
      if (robuxAmount > MAX_RPLUS_ROBUX) {
        return res.status(400).json({
          error: `สั่งได้สูงสุดไม่เกิน ${MAX_RPLUS_ROBUX.toLocaleString('th-TH')} R$ ต่อออเดอร์`,
        });
      }
      if (robuxAmount > avail.available_total_robux) {
        return res.status(400).json({
          error: `สต็อก Robux คงเหลือรวมไม่เพียงพอ (คงเหลือ ${avail.available_total_robux.toLocaleString('th-TH')} R$)`,
        });
      }

      const robloxUserId = String(req.body?.roblox_user_id || '').trim();
      const robloxUsername = String(req.body?.roblox_username || '').trim().replace(/^@+/, '');
      const robloxDisplayName = String(req.body?.roblox_display_name || robloxUsername).trim().slice(0, 64);
      const robloxAvatarUrl = String(req.body?.roblox_avatar_url || '').trim().slice(0, 400);
      const contactInfo = String(req.body?.contact_info || '').trim().slice(0, 120);
      const splitConfirmed = Boolean(req.body?.split_confirmed);
      const confirmDuplicate = Boolean(req.body?.confirm_duplicate);
      const idempotencyKey = String(req.body?.idempotency_key || '').trim().slice(0, 80) || null;

      if (!robloxUserId || !robloxUsername) {
        return res.status(400).json({ error: 'กรุณาค้นหาและยืนยันบัญชี Roblox ก่อนสั่งซื้อ' });
      }

      // Check idempotency key first
      if (idempotencyKey) {
        const existing = db
          .prepare('SELECT * FROM rplus_jobs WHERE idempotency_key = ? AND user_id = ?')
          .get(idempotencyKey, req.user.id);
        if (existing) {
          return res.json({ ok: true, deduplicated: true, job: attachTransfers(db, [existing])[0] });
        }
      }

      // Compute split plan
      const splitPlan = planSplitChunks(robuxAmount, avail.accounts, avail.reserved_robux);
      if (!splitPlan) {
        return res.status(400).json({
          error: `สต็อก Robux คงเหลือรวมไม่เพียงพอในขณะนี้ (คงเหลือ ${avail.available_total_robux.toLocaleString('th-TH')} R$)`,
        });
      }
      if (splitPlan.is_split && !splitConfirmed) {
        return res.status(409).json({
          error: `ออเดอร์นี้ต้องแบ่งส่ง ${splitPlan.rounds} รอบข้ามบัญชีส่ง กรุณากดยืนยันรับทราบเงื่อนไขก่อนสั่งซื้อ`,
          requires_split_confirm: true,
          split_plan: splitPlan,
        });
      }

      // Soft duplicate protection within 2 minutes
      if (!confirmDuplicate) {
        const twoMinAgo = new Date(Date.now() - 120_000).toISOString();
        const recentSame = db
          .prepare(
            `SELECT id, created_at FROM rplus_jobs
             WHERE user_id = ? AND roblox_user_id = ? AND robux_amount = ? AND created_at >= ?
             ORDER BY id DESC LIMIT 1`
          )
          .get(req.user.id, robloxUserId, robuxAmount, twoMinAgo);
        if (recentSame) {
          return res.status(409).json({
            error: `คุณเพิ่งสั่ง ${robuxAmount.toLocaleString('th-TH')} R$ ให้ @${robloxUsername} เมื่อสักครู่ ต้องการสั่งเพิ่มอีกยอดใช่ไหม?`,
            requires_duplicate_confirm: true,
          });
        }
      }

      const now = new Date().toISOString();
      db.exec('BEGIN IMMEDIATE');
      try {
        const user = db.prepare('SELECT id, points FROM users WHERE id = ?').get(req.user.id);
        if (!user) {
          db.exec('ROLLBACK');
          return res.status(401).json({ error: 'ไม่พบบัญชีผู้ใช้' });
        }
        if (user.points < bahtAmount) {
          db.exec('ROLLBACK');
          return res.status(400).json({
            error: `ยอด Points ไม่เพียงพอ (ต้องใช้ ${bahtAmount.toLocaleString('th-TH')} Points แต่คุณมี ${user.points.toLocaleString('th-TH')} Points)`,
            insufficient_points: true,
            required_points: bahtAmount,
            current_points: user.points,
          });
        }

        const remainingPoints = user.points - bahtAmount;
        db.prepare('UPDATE users SET points = ?, updated_at = ? WHERE id = ?').run(
          remainingPoints,
          now,
          user.id
        );

        const title = `เติม Robux R+ ${robuxAmount.toLocaleString('th-TH')} R$ (@${robloxUsername})${
          splitPlan.is_split ? ` [แบ่งส่ง ${splitPlan.rounds} รอบ]` : ''
        }`;
        const deliveryNote = splitPlan.is_split
          ? `รอคิวจัดส่งอัตโนมัติ (แบ่งส่ง ${splitPlan.rounds} รอบ) ไปยัง @${robloxUsername}`
          : `รอคิวจัดส่งอัตโนมัติ ไปยัง @${robloxUsername}`;

        const orderInfo = db
          .prepare(
            'INSERT INTO orders (user_id, item_code, item_title, price_points, status, delivery_note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
          )
          .run(user.id, 'RPLUS', title, bahtAmount, 'queued', deliveryNote, now);
        const orderId = Number(orderInfo.lastInsertRowid);

        const jobInfo = db
          .prepare(
            `INSERT INTO rplus_jobs (
               order_id, user_id, idempotency_key, baht_amount, rplus_rate, robux_amount,
               roblox_user_id, roblox_username, roblox_display_name, roblox_avatar_url,
               contact_info, status, is_split, split_confirmed, split_plan_json,
               created_at, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?)`
          )
          .run(
            orderId,
            user.id,
            idempotencyKey,
            bahtAmount,
            rate,
            robuxAmount,
            robloxUserId,
            robloxUsername,
            robloxDisplayName,
            robloxAvatarUrl,
            contactInfo,
            splitPlan.is_split ? 1 : 0,
            splitConfirmed ? 1 : 0,
            JSON.stringify(splitPlan.chunks),
            now,
            now
          );
        const jobId = Number(jobInfo.lastInsertRowid);

        db.prepare(
          'INSERT INTO topup_transactions (user_id, method, amount, points_delta, status, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
        ).run(user.id, 'purchase', bahtAmount, -bahtAmount, 'completed', title, now);

        db.exec('COMMIT');

        const createdJob = db.prepare('SELECT * FROM rplus_jobs WHERE id = ?').get(jobId);
        res.json({
          ok: true,
          order_id: orderId,
          remaining_points: remainingPoints,
          job: attachTransfers(db, [createdJob])[0],
        });
      } catch (innerErr) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
        throw innerErr;
      }
    } catch (err) {
      res.status(500).json({ error: err.message || 'สร้างออเดอร์ R+ ไม่สำเร็จ' });
    }
  });

  app.get('/api/rplus/orders/:id', requireUser, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid job ID' });
    const job = db
      .prepare('SELECT * FROM rplus_jobs WHERE (id = ? OR order_id = ?) AND user_id = ?')
      .get(id, id, req.user.id);
    if (!job) return res.status(404).json({ error: 'ไม่พบออเดอร์นี้' });
    res.json({ job: attachTransfers(db, [job])[0] });
  });

  app.get('/api/rplus/my-orders', requireUser, (req, res) => {
    const jobs = db
      .prepare('SELECT * FROM rplus_jobs WHERE user_id = ? ORDER BY id DESC LIMIT 30')
      .all(req.user.id);
    res.json({ jobs: attachTransfers(db, jobs) });
  });

  // ==================== DDC WORKER ROUTES ====================

  app.post('/api/worker/rplus/heartbeat', requireWorker, (req, res) => {
    const now = new Date().toISOString();
    const workerId = String(req.body?.worker_id || 'ddc-main').trim().slice(0, 64);
    const status = String(req.body?.status || 'online').trim().slice(0, 32);
    const activeJobId = req.body?.active_job_id ? Number(req.body.active_job_id) : null;
    const activeSenderLabel = String(req.body?.active_sender_label || '').trim().slice(0, 64);
    const lastError = String(req.body?.last_error || '').trim().slice(0, 300);
    const accounts = parseAccountsSummary(JSON.stringify(req.body?.accounts || []));
    const totalAvailable = accounts.reduce((sum, a) => sum + a.usable_robux, 0);
    const maxSingle = accounts.reduce((m, a) => Math.max(m, a.usable_robux), 0);

    db.prepare(
      `INSERT INTO rplus_worker_state (
         worker_id, status, active_job_id, active_sender_label,
         max_single_order_robux, total_available_robux, accounts_summary_json,
         last_error, last_heartbeat_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(worker_id) DO UPDATE SET
         status = excluded.status,
         active_job_id = excluded.active_job_id,
         active_sender_label = excluded.active_sender_label,
         max_single_order_robux = excluded.max_single_order_robux,
         total_available_robux = excluded.total_available_robux,
         accounts_summary_json = excluded.accounts_summary_json,
         last_error = excluded.last_error,
         last_heartbeat_at = excluded.last_heartbeat_at`
    ).run(
      workerId,
      status,
      activeJobId,
      activeSenderLabel,
      maxSingle,
      totalAvailable,
      JSON.stringify(accounts),
      lastError,
      now
    );

    // Recover expired 'claimed' leases (ONLY before sending started; never auto-requeue 'sending')
    db.prepare(
      `UPDATE rplus_jobs
       SET status = 'queued', worker_id = '', lease_expires_at = '', updated_at = ?
       WHERE status = 'claimed' AND lease_expires_at != '' AND lease_expires_at < ?`
    ).run(now, now);

    const paused = getSetting('rplus_paused', '0') === '1';
    res.json({ ok: true, paused, server_time: now });
  });

  app.post('/api/worker/rplus/claim', requireWorker, (req, res) => {
    if (getSetting('rplus_paused', '0') === '1') {
      return res.json({ ok: true, paused: true, job: null });
    }
    const workerId = String(req.body?.worker_id || 'ddc-main').trim().slice(0, 64);
    const now = new Date().toISOString();
    const leaseExpires = new Date(Date.now() + LEASE_SECONDS * 1000).toISOString();

    db.exec('BEGIN IMMEDIATE');
    try {
      // Recover expired claimed leases first
      db.prepare(
        `UPDATE rplus_jobs
         SET status = 'queued', worker_id = '', lease_expires_at = '', updated_at = ?
         WHERE status = 'claimed' AND lease_expires_at != '' AND lease_expires_at < ?`
      ).run(now, now);

      const job = db
        .prepare("SELECT * FROM rplus_jobs WHERE status = 'queued' ORDER BY id ASC LIMIT 1")
        .get();
      if (!job) {
        db.exec('COMMIT');
        return res.json({ ok: true, job: null });
      }

      db.prepare(
        `UPDATE rplus_jobs
         SET status = 'claimed', worker_id = ?, lease_expires_at = ?, updated_at = ?
         WHERE id = ?`
      ).run(workerId, leaseExpires, now, job.id);

      db.prepare("UPDATE orders SET status = 'processing', delivery_note = ? WHERE id = ?").run(
        `กำลังดำเนินการจัดส่งไปยัง @${job.roblox_username}`,
        job.order_id
      );

      db.exec('COMMIT');
      const claimed = db.prepare('SELECT * FROM rplus_jobs WHERE id = ?').get(job.id);
      res.json({ ok: true, job: attachTransfers(db, [claimed])[0] });
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/worker/rplus/jobs/:id/status', requireWorker, (req, res) => {
    const jobId = Number(req.params.id);
    const nextStatus = String(req.body?.status || '').trim();
    const senderLabel = String(req.body?.sender_account_label || '').trim().slice(0, 64);
    const now = new Date().toISOString();
    const leaseExpires = new Date(Date.now() + LEASE_SECONDS * 1000).toISOString();

    const allowed = new Set(['claimed', 'sending']);
    if (!allowed.has(nextStatus)) {
      return res.status(400).json({ error: 'Invalid status transition' });
    }

    db.prepare(
      `UPDATE rplus_jobs
       SET status = ?, sender_account_label = CASE WHEN ? != '' THEN ? ELSE sender_account_label END,
           lease_expires_at = ?, updated_at = ?
       WHERE id = ? AND status IN ('claimed', 'sending')`
    ).run(nextStatus, senderLabel, senderLabel, leaseExpires, now, jobId);

    res.json({ ok: true, lease_expires_at: leaseExpires });
  });

  app.post('/api/worker/rplus/jobs/:id/transfer-complete', requireWorker, (req, res) => {
    const jobId = Number(req.params.id);
    const robuxAmount = Math.floor(Number(req.body?.robux_amount) || 0);
    const senderLabel = String(req.body?.sender_account_label || '').trim().slice(0, 64);
    const robloxTxId = String(req.body?.roblox_tx_id || '').trim().slice(0, 120);
    const beforeBalance = req.body?.before_balance != null ? Math.floor(Number(req.body.before_balance)) : null;
    const afterBalance = req.body?.after_balance != null ? Math.floor(Number(req.body.after_balance)) : null;
    const screenshotUrl = String(req.body?.screenshot_url || '').trim().slice(0, 400);

    if (!Number.isInteger(jobId) || robuxAmount <= 0 || !senderLabel || !robloxTxId) {
      return res.status(400).json({ error: 'Missing required transfer fields' });
    }

    const now = new Date().toISOString();
    const leaseExpires = new Date(Date.now() + LEASE_SECONDS * 1000).toISOString();

    db.exec('BEGIN IMMEDIATE');
    try {
      const job = db.prepare('SELECT * FROM rplus_jobs WHERE id = ?').get(jobId);
      if (!job) {
        db.exec('ROLLBACK');
        return res.status(404).json({ error: 'Job not found' });
      }

      const seqRow = db
        .prepare('SELECT COALESCE(MAX(seq_no), 0) AS max_seq FROM rplus_transfers WHERE job_id = ?')
        .get(jobId);
      const nextSeq = Number(seqRow?.max_seq || 0) + 1;

      db.prepare(
        `INSERT INTO rplus_transfers (
           job_id, seq_no, robux_amount, sender_account_label, roblox_tx_id,
           before_balance, after_balance, screenshot_url, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        jobId,
        nextSeq,
        robuxAmount,
        senderLabel,
        robloxTxId,
        beforeBalance,
        afterBalance,
        screenshotUrl,
        now
      );

      const newSent = Math.min(job.robux_amount, Number(job.robux_sent || 0) + robuxAmount);
      const isFullyDone = newSent >= job.robux_amount;

      if (isFullyDone) {
        db.prepare(
          `UPDATE rplus_jobs
           SET robux_sent = ?, status = 'completed', sender_account_label = ?,
               screenshot_url = CASE WHEN ? != '' THEN ? ELSE screenshot_url END,
               updated_at = ?, completed_at = ?
           WHERE id = ?`
        ).run(newSent, senderLabel, screenshotUrl, screenshotUrl, now, now, jobId);

        const note =
          nextSeq > 1
            ? `จัดส่ง Robux R+ สำเร็จครบ ${newSent.toLocaleString('th-TH')} R$ (แบ่งส่ง ${nextSeq} รอบ) ไปยัง @${job.roblox_username}`
            : `จัดส่ง Robux R+ สำเร็จ ${newSent.toLocaleString('th-TH')} R$ ไปยัง @${job.roblox_username}`;

        db.prepare("UPDATE orders SET status = 'completed', delivery_note = ? WHERE id = ?").run(
          note,
          job.order_id
        );
      } else {
        db.prepare(
          `UPDATE rplus_jobs
           SET robux_sent = ?, status = 'claimed', sender_account_label = ?,
               lease_expires_at = ?, updated_at = ?
           WHERE id = ?`
        ).run(newSent, senderLabel, leaseExpires, now, jobId);

        db.prepare("UPDATE orders SET status = 'processing', delivery_note = ? WHERE id = ?").run(
          `ส่งแล้ว ${newSent.toLocaleString('th-TH')}/${job.robux_amount.toLocaleString('th-TH')} R$ • กำลังส่งรอบถัดไปยัง @${job.roblox_username}`,
          job.order_id
        );
      }

      db.exec('COMMIT');
      const updated = db.prepare('SELECT * FROM rplus_jobs WHERE id = ?').get(jobId);
      res.json({
        ok: true,
        completed: isFullyDone,
        remaining_robux: Math.max(0, job.robux_amount - newSent),
        job: attachTransfers(db, [updated])[0],
      });
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      if (/UNIQUE constraint failed/i.test(String(err.message || ''))) {
        return res.status(409).json({ error: 'Duplicate roblox_tx_id already recorded' });
      }
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/worker/rplus/jobs/:id/fail', requireWorker, (req, res) => {
    const jobId = Number(req.params.id);
    const refundable = Boolean(req.body?.refundable);
    const failureCode = String(req.body?.failure_code || 'UNKNOWN').trim().slice(0, 64);
    const failureReasonTh = String(
      req.body?.failure_reason_th || 'ไม่สามารถจัดส่งได้ กรุณาติดต่อแอดมิน'
    )
      .trim()
      .slice(0, 300);
    const screenshotUrl = String(req.body?.screenshot_url || '').trim().slice(0, 400);

    const job = db.prepare('SELECT * FROM rplus_jobs WHERE id = ?').get(jobId);
    if (!job) return res.status(404).json({ error: 'Job not found' });

    if (refundable) {
      const result = refundJobRemaining(db, job, { failureCode, failureReasonTh, screenshotUrl });
      return res.json({ ok: true, refunded: true, ...result });
    }

    // Non-refundable / uncertain outcome -> needs_review (NEVER auto-refund, NEVER auto-retry)
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE rplus_jobs
       SET status = 'needs_review', failure_code = ?, failure_reason_th = ?,
           screenshot_url = CASE WHEN ? != '' THEN ? ELSE screenshot_url END,
           updated_at = ?
       WHERE id = ?`
    ).run(failureCode, failureReasonTh, screenshotUrl, screenshotUrl, now, jobId);

    db.prepare("UPDATE orders SET status = 'needs_review', delivery_note = ? WHERE id = ?").run(
      `อยู่ระหว่างแอดมินตรวจสอบรายการ (${failureReasonTh})`,
      job.order_id
    );

    const updated = db.prepare('SELECT * FROM rplus_jobs WHERE id = ?').get(jobId);
    res.json({ ok: true, refunded: false, job: attachTransfers(db, [updated])[0] });
  });

  // ==================== ADMIN ROUTES ====================

  app.get('/api/admin/rplus/overview', requireAdmin, (_req, res) => {
    const availability = computeRplusAvailability(db, getSetting);
    const jobs = db
      .prepare(
        `SELECT j.*, u.username AS buyer_username
         FROM rplus_jobs j
         LEFT JOIN users u ON u.id = j.user_id
         ORDER BY j.id DESC
         LIMIT 100`
      )
      .all();

    res.json({
      availability,
      worker_secret_configured: Boolean(getWorkerSecret(getSetting)),
      jobs: attachTransfers(db, jobs),
    });
  });

  app.post('/api/admin/rplus/pause', requireAdmin, (req, res) => {
    const paused = Boolean(req.body?.paused);
    setSetting('rplus_paused', paused ? '1' : '0');
    res.json({ ok: true, paused });
  });

  app.post('/api/admin/rplus/worker-secret', requireAdmin, (req, res) => {
    const secret = String(req.body?.secret || '').trim();
    if (secret.length < 16) {
      return res.status(400).json({ error: 'Worker secret ต้องยาวอย่างน้อย 16 ตัวอักษร' });
    }
    setSetting('rplus_worker_secret', secret);
    res.json({ ok: true });
  });

  app.post('/api/admin/rplus/jobs/:id/resolve', requireAdmin, (req, res) => {
    const jobId = Number(req.params.id);
    const action = String(req.body?.action || '').trim(); // complete | refund_remaining | requeue
    const reasonTh = String(req.body?.reason_th || 'แอดมินตรวจสอบและคืนเงินให้เรียบร้อย').trim();
    const job = db.prepare('SELECT * FROM rplus_jobs WHERE id = ?').get(jobId);
    if (!job) return res.status(404).json({ error: 'ไม่พบงานนี้' });

    const now = new Date().toISOString();
    if (action === 'refund_remaining') {
      const result = refundJobRemaining(db, job, {
        failureCode: 'ADMIN_REFUND',
        failureReasonTh: reasonTh,
      });
      return res.json({ ok: true, ...result });
    }
    if (action === 'complete') {
      db.prepare(
        `UPDATE rplus_jobs
         SET status = 'completed', robux_sent = robux_amount, updated_at = ?, completed_at = ?
         WHERE id = ?`
      ).run(now, now, jobId);
      db.prepare("UPDATE orders SET status = 'completed', delivery_note = ? WHERE id = ?").run(
        `แอดมินยืนยันจัดส่ง Robux R+ ครบ ${job.robux_amount.toLocaleString('th-TH')} R$ ไปยัง @${job.roblox_username}`,
        job.order_id
      );
      return res.json({ ok: true });
    }
    if (action === 'requeue') {
      db.prepare(
        `UPDATE rplus_jobs
         SET status = 'queued', worker_id = '', lease_expires_at = '', failure_code = '', failure_reason_th = '', updated_at = ?
         WHERE id = ?`
      ).run(now, jobId);
      db.prepare("UPDATE orders SET status = 'queued', delivery_note = ? WHERE id = ?").run(
        `นำกลับเข้าคิวจัดส่งอัตโนมัติ ไปยัง @${job.roblox_username}`,
        job.order_id
      );
      return res.json({ ok: true });
    }
    res.status(400).json({ error: 'Invalid resolve action' });
  });
}
