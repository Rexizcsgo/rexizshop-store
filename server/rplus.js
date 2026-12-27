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

function normalizeMystrixBaseUrl(raw = '') {
  const s = String(raw || '').trim();
  if (!s) return 'https://social24.mystrix2.me';
  try {
    const u = new URL(s);
    return u.origin;
  } catch {
    return s.replace(/\/+$/, '');
  }
}

function getRplusProviderConfig(getSetting) {
  const providerRaw = String(getSetting('rplus_provider', 'ddc_worker') || 'ddc_worker').trim();
  const provider = providerRaw === 'mystrix2' ? 'mystrix2' : 'ddc_worker';
  const baseUrl = normalizeMystrixBaseUrl(
    getSetting('rplus_mystrix_base_url', 'https://social24.mystrix2.me') || 'https://social24.mystrix2.me'
  );
  const apiKey = String(
    getSetting('rplus_mystrix_api_key', '') || process.env.RPLUS_MYSTRIX_API_KEY || ''
  ).trim();
  const modeRaw = String(getSetting('rplus_mystrix_mode', 'LIVE') || 'LIVE').trim().toUpperCase();
  const mode = modeRaw === 'SIMULATION' ? 'SIMULATION' : 'LIVE';
  return { provider, baseUrl, apiKey, mode };
}

function maskApiKey(key = '') {
  const s = String(key || '').trim();
  if (!s) return '';
  if (s.length <= 12) return `${s.slice(0, 4)}••••`;
  return `${s.slice(0, 10)}••••••${s.slice(-4)}`;
}

const mystrixCache = {
  fetchedAt: 0,
  keyHash: '',
  data: null,
};

export function clearMystrixCache() {
  mystrixCache.fetchedAt = 0;
  mystrixCache.keyHash = '';
  mystrixCache.data = null;
}

async function mystrixRequest(cfg, path, { method = 'GET', body = null, timeoutMs = 20000 } = {}) {
  if (!cfg.apiKey) {
    const err = new Error('ยังไม่ได้ตั้งค่า X-API-Key สำหรับ Social24 Mystrix2');
    err.code = 'MISSING_API_KEY';
    throw err;
  }
  const url = `${cfg.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = {
      Accept: 'application/json',
      'X-API-Key': cfg.apiKey,
    };
    const opts = { method, headers, signal: controller.signal };
    if (body !== null) {
      headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(url, opts);
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!res.ok || (json && json.success === false)) {
      const code = json?.error?.code || json?.code || `HTTP_${res.status}`;
      const msg = json?.error?.message || json?.message || json?.error || `Mystrix2 API HTTP ${res.status}`;
      const err = new Error(String(msg));
      err.status = res.status;
      err.code = String(code);
      err.data = json;
      err.isTimeout = false;
      throw err;
    }
    return json;
  } catch (err) {
    if (err?.name === 'AbortError') {
      const tErr = new Error('Mystrix2 API timeout');
      tErr.code = 'TIMEOUT';
      tErr.isTimeout = true;
      throw tErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function mapMystrixErrorTh(code, fallbackMsg = '') {
  const c = String(code || '').toUpperCase();
  const map = {
    MISSING_API_KEY: 'ระบบยังไม่ได้ตั้งค่า API Key กรุณาติดต่อแอดมิน',
    INVALID_API_KEY: 'API Key ไม่ถูกต้องหรือถูกเพิกถอน กรุณาติดต่อแอดมิน',
    IP_NOT_ALLOWED: 'IP เซิร์ฟเวอร์ไม่ได้รับอนุญาตใน IP Allowlist ของ API Key',
    PACKAGE_REQUIRED: 'แพ็กเกจระบบโอน R+ หมดอายุหรือยังไม่ได้เปิดใช้งาน',
    PACKAGE_EXPIRED: 'แพ็กเกจระบบโอน R+ หมดอายุแล้ว กรุณาแจ้งแอดมิน',
    API_NOT_INCLUDED: 'แพ็กเกจปัจจุบันไม่รองรับ API กรุณาอัปเกรดเป็น RBX_STARTER ขึ้นไป',
    PER_TX_LIMIT_EXCEEDED: 'ยอด Robux ต่อบิลเกินเพดานสูงสุดของแพ็กเกจ',
    MONTHLY_LIMIT_EXCEEDED: 'โควต้าส่ง Robux รายเดือนของร้านเต็มแล้ว',
    API_RATE_LIMIT_EXCEEDED: 'มีคำสั่งซื้อเข้ามาพร้อมกันจำนวนมาก กรุณาลองใหม่อีก 1 นาที',
    INSUFFICIENT_ROBUX: 'สต็อก Robux คงเหลือไม่เพียงพอในขณะนี้',
    ROBLOX_CHALLENGE_REQUIRED: 'บัญชีผู้โอนติดตรวจสอบความปลอดภัยชั่วคราว กรุณาลองใหม่',
    ROBLOX_TRANSFER_RECEIVERNOTALLOWED: 'บัญชีผู้รับไม่สามารถรับโอน Robux R+ ได้ (อายุต่ำกว่า 16+ หรือติดลิมิตรับรายวัน/รายเดือน)',
  };
  const base = map[c] || fallbackMsg || 'ไม่สามารถโอน Robux R+ ได้ในขณะนี้';
  if (map[c] && fallbackMsg && fallbackMsg !== base) {
    return `${base} (${fallbackMsg})`;
  }
  return base;
}

async function computeMystrixAvailability(
  db,
  getSetting,
  { forceRefresh = false, allowStale = false } = {}
) {
  const paused = getSetting('rplus_paused', '0') === '1';
  const rCfg = getRobloxConfig(getSetting);
  const pCfg = getRplusProviderConfig(getSetting);
  const activeQueueRow = db
    .prepare(
      `SELECT COUNT(*) AS c,
              COALESCE(SUM(CASE WHEN robux_amount > robux_sent THEN robux_amount - robux_sent ELSE 0 END), 0) AS reserved
       FROM rplus_jobs
       WHERE status IN ('queued','claimed','sending')`
    )
    .get();
  const queueCount = Number(activeQueueRow?.c || 0);
  const reservedRobux = Math.max(0, Math.floor(Number(activeQueueRow?.reserved || 0)));

  if (!pCfg.apiKey) {
    return {
      provider: 'mystrix2',
      mystrix_mode: pCfg.mode,
      online: false,
      paused,
      reason: 'mystrix_api_key_missing',
      queue_count: queueCount,
      reserved_robux: reservedRobux,
      available_total_robux: 0,
      max_single_account_robux: 0,
      max_robux_per_tx: 500,
      max_order_robux: 0,
      rplus_rate: rCfg.rplus_rate,
      last_heartbeat_at: '',
      accounts: [],
      mystrix_meta: null,
    };
  }

  const keyHash = crypto.createHash('sha1').update(`${pCfg.baseUrl}|${pCfg.apiKey}`).digest('hex').slice(0, 12);
  const cacheAge = Date.now() - mystrixCache.fetchedAt;
  const maxCacheMs = allowStale ? 120_000 : 20_000;
  let meData = null;
  let quotasData = null;

  if (!forceRefresh && mystrixCache.data && mystrixCache.keyHash === keyHash && cacheAge < maxCacheMs) {
    meData = mystrixCache.data.me;
    quotasData = mystrixCache.data.quotas;
    // If stale (> 20s) during fast enqueue, refresh asynchronously in background without blocking!
    if (allowStale && cacheAge >= 20_000) {
      setImmediate(() => {
        computeMystrixAvailability(db, getSetting, { forceRefresh: false, allowStale: false }).catch(() => {});
      });
    }
  } else {
    try {
      const meRes = await mystrixRequest(pCfg, '/api/v1/client/roblox/me', {
        timeoutMs: allowStale ? 6000 : 12000,
      });
      meData = meRes?.data || meRes || {};
      const qPath = forceRefresh
        ? '/api/v1/client/roblox/quotas?refresh=1'
        : '/api/v1/client/roblox/quotas?auto_refresh=1';
      try {
        const quotasRes = await mystrixRequest(pCfg, qPath, {
          timeoutMs: allowStale ? 6000 : 20000,
        });
        quotasData = quotasRes?.data || quotasRes || {};
      } catch {
        try {
          const accRes = await mystrixRequest(pCfg, '/api/v1/client/roblox/accounts', {
            timeoutMs: allowStale ? 5000 : 15000,
          });
          quotasData = accRes?.data || accRes || {};
        } catch {
          quotasData = {};
        }
      }
      mystrixCache.fetchedAt = Date.now();
      mystrixCache.keyHash = keyHash;
      mystrixCache.data = { me: meData, quotas: quotasData };
    } catch (err) {
      return {
        provider: 'mystrix2',
        mystrix_mode: pCfg.mode,
        online: false,
        paused,
        reason: err.code || 'mystrix_unreachable',
        error_message: err.message,
        queue_count: queueCount,
        reserved_robux: reservedRobux,
        available_total_robux: 0,
        max_single_account_robux: 0,
        max_robux_per_tx: 500,
        max_order_robux: 0,
        rplus_rate: rCfg.rplus_rate,
        last_heartbeat_at: '',
        accounts: [],
        mystrix_meta: null,
      };
    }
  }

  const rawAccounts = Array.isArray(quotasData?.accounts) ? quotasData.accounts : [];
  const mappedAccounts = rawAccounts.map((a, idx) => {
    const lq = a.live_quota || {};
    const bal = Math.max(0, Math.floor(Number(a.robux_balance ?? a.balance ?? 0) || 0));
    const dailyLeft = Math.max(0, Math.floor(Number(lq.daily_remaining ?? bal) || 0));
    const monthlyLeft = Math.max(0, Math.floor(Number(lq.monthly_remaining ?? bal) || 0));
    const maxNow =
      lq.has_data && lq.max_sendable_now !== undefined && lq.max_sendable_now !== null
        ? Math.max(0, Math.floor(Number(lq.max_sendable_now) || 0))
        : bal;
    const isActive =
      String(a.status || 'ACTIVE').toUpperCase() === 'ACTIVE' && !a.paused && maxNow > 0;
    return {
      label: a.username || a.display_name || `Account #${a.id || idx + 1}`,
      roblox_username: String(a.username || ''),
      balance: bal,
      daily_left: dailyLeft,
      monthly_left: monthlyLeft,
      usable_robux: isActive ? maxNow : 0,
      status: isActive ? 'ready' : String(a.status || 'paused').toLowerCase(),
    };
  });

  const summary = quotasData?.live_quota_summary || meData?.live_quota_summary || {};
  const totalFromSummary = Number(summary.total_max_sendable_now);
  const totalFromStock = Number(quotasData?.total_stock_robux ?? meData?.total_stock_robux ?? 0);
  const sumMapped = mappedAccounts.reduce((s, a) => s + a.usable_robux, 0);
  const rawAvailableTotal = Number.isFinite(totalFromSummary) && totalFromSummary >= 0
    ? Math.floor(totalFromSummary)
    : sumMapped > 0
      ? sumMapped
      : Math.max(0, Math.floor(totalFromStock));
  const availableTotal = Math.max(0, rawAvailableTotal - reservedRobux);

  const maxSingle = mappedAccounts.reduce((m, a) => Math.max(m, a.usable_robux), 0) || availableTotal;
  const maxPerTxRaw = Number(
    meData?.max_robux_per_tx ??
      meData?.package?.max_robux_per_tx ??
      meData?.limits?.max_robux_per_tx ??
      quotasData?.package_quota?.max_robux_per_tx ??
      500
  );
  const maxRobuxPerTx = Number.isFinite(maxPerTxRaw) && maxPerTxRaw > 0 ? Math.floor(maxPerTxRaw) : 500;
  const monthlyInfo = meData?.monthly_robux_amount || {};
  const monthlyExhausted =
    monthlyInfo.unlimited === false &&
    monthlyInfo.remaining !== undefined &&
    Number(monthlyInfo.remaining) <= 0;

  let reason = 'ok';
  if (paused) reason = 'paused_by_admin';
  else if (monthlyExhausted) reason = 'monthly_limit_exceeded';
  else if (availableTotal <= 0) reason = 'no_stock_or_quota';

  const online = !paused && !monthlyExhausted && availableTotal > 0;

  return {
    provider: 'mystrix2',
    mystrix_mode: pCfg.mode,
    online,
    paused,
    reason,
    queue_count: queueCount,
    reserved_robux: reservedRobux,
    available_total_robux: availableTotal,
    max_single_account_robux: maxSingle,
    max_robux_per_tx: maxRobuxPerTx,
    max_order_robux: Math.min(MAX_RPLUS_ROBUX, maxRobuxPerTx, availableTotal),
    rplus_rate: rCfg.rplus_rate,
    last_heartbeat_at: new Date(mystrixCache.fetchedAt || Date.now()).toISOString(),
    accounts: mappedAccounts,
    mystrix_meta: {
      package_code: meData?.package_code || '',
      days_remaining: meData?.days_remaining ?? null,
      expires_at: meData?.expires_at || '',
      max_robux_per_tx: maxRobuxPerTx,
      monthly_robux_amount: monthlyInfo,
      live_quota_summary: summary,
      issue_summary: quotasData?.issue_summary || meData?.issue_summary || null,
    },
  };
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
    orderDeliveryNote = `ส่งไม่สำเร็จ (คืน ${refundPoints.toLocaleString('th-TH')} บาท แล้ว) • สาเหตุ: ${failureReasonTh}`;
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
    )} บาท) • สาเหตุ: ${failureReasonTh}`;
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

  // ==================== ASYNC MYSTRIX2 BACKGROUND QUEUE WORKER ====================
  let mystrixQueueBusy = false;

  function recordMystrixTransferLegs(jobId, robuxAmount, d, doneNow) {
    const rxtId = String(d?.transfer_request_id || `MYSTRIX-${d?.job_id || jobId}`);
    const legs =
      Array.isArray(d?.legs) && d.legs.length > 0
        ? d.legs
        : [{ amount: robuxAmount, transfer_request_id: rxtId }];
    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i];
      const legTx = String(leg.transfer_request_id || `${rxtId}-${i + 1}`);
      try {
        db.prepare(
          `INSERT OR IGNORE INTO rplus_transfers (
             job_id, seq_no, robux_amount, sender_account_label, roblox_tx_id, created_at
           ) VALUES (?, ?, ?, ?, ?, ?)`
        ).run(
          jobId,
          i + 1,
          Math.max(1, Math.floor(Number(leg.amount || robuxAmount))),
          String(leg.sender_username || leg.account_id || 'mystrix2'),
          legTx,
          doneNow
        );
      } catch {
        // ignore duplicate transfer leg
      }
    }
    return rxtId;
  }

  function finalizeMystrixSuccess(job, robuxAmount, d, mode) {
    const doneNow = new Date().toISOString();
    const rxtId = recordMystrixTransferLegs(job.id, robuxAmount, d, doneNow);
    const modeSuffix = mode === 'SIMULATION' ? ' [โหมดทดสอบ SIMULATION]' : '';
    db.prepare(
      `UPDATE rplus_jobs
       SET status = 'completed', robux_sent = ?, updated_at = ?, completed_at = ?
       WHERE id = ? AND status IN ('queued','claimed','sending')`
    ).run(robuxAmount, doneNow, doneNow, job.id);

    db.prepare("UPDATE orders SET status = 'completed', delivery_note = ? WHERE id = ?").run(
      `จัดส่ง Robux R+ สำเร็จ ${robuxAmount.toLocaleString('th-TH')} R$ ไปยัง @${job.roblox_username} (Ref: ${rxtId})${modeSuffix}`,
      job.order_id
    );
  }

  function markMystrixNeedsReview(job, failureCode, failureReasonTh) {
    const nowIso = new Date().toISOString();
    db.prepare(
      `UPDATE rplus_jobs
       SET status = 'needs_review', failure_code = ?, failure_reason_th = ?, updated_at = ?
       WHERE id = ? AND status IN ('queued','claimed','sending')`
    ).run(String(failureCode || 'NEEDS_REVIEW').slice(0, 64), failureReasonTh, nowIso, job.id);
    db.prepare("UPDATE orders SET status = 'needs_review', delivery_note = ? WHERE id = ?").run(
      `รอแอดมินตรวจสอบรายการ (${failureReasonTh})`,
      job.order_id
    );
  }

  async function processNextMystrixJob() {
    if (mystrixQueueBusy) return false;
    const pCfg = getRplusProviderConfig(getSetting);
    if (pCfg.provider !== 'mystrix2' || !pCfg.apiKey) return false;
    if (getSetting('rplus_paused', '0') === '1') return false;

    mystrixQueueBusy = true;
    let claimedJob = null;
    try {
      const claimNow = new Date().toISOString();
      const leaseUntil = new Date(Date.now() + LEASE_SECONDS * 1000).toISOString();
      const workerTag = `mystrix2:${pCfg.mode}`;

      db.exec('BEGIN IMMEDIATE');
      try {
        const candidate = db
          .prepare(
            `SELECT * FROM rplus_jobs
             WHERE status = 'queued' AND (worker_id = '' OR worker_id LIKE 'mystrix2:%')
             ORDER BY id ASC
             LIMIT 1`
          )
          .get();
        if (!candidate) {
          db.exec('COMMIT');
          return false;
        }
        const upd = db
          .prepare(
            `UPDATE rplus_jobs
             SET status = 'sending', worker_id = ?, lease_expires_at = ?, updated_at = ?
             WHERE id = ? AND status = 'queued'`
          )
          .run(workerTag, leaseUntil, claimNow, candidate.id);
        if (upd.changes !== 1) {
          db.exec('COMMIT');
          return false;
        }
        db.prepare("UPDATE orders SET status = 'sending', delivery_note = ? WHERE id = ?").run(
          `กำลังโอน Robux R+ อัตโนมัติ ไปยัง @${candidate.roblox_username}...`,
          candidate.order_id
        );
        db.exec('COMMIT');
        claimedJob = db.prepare('SELECT * FROM rplus_jobs WHERE id = ?').get(candidate.id);
      } catch (claimErr) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
        throw claimErr;
      }

      if (!claimedJob) return false;

      const tStart = performance.now();
      let eligMs = 0;
      let transferMs = 0;
      let outcome = 'unknown';

      // Step 1: Background eligibility pre-check (if ineligible, auto-refund 100% before transfer)
      const tElig = performance.now();
      try {
        const chk = await mystrixRequest(pCfg, '/api/v1/client/roblox/users/check', {
          method: 'POST',
          body: { target: claimedJob.roblox_username, check_transfer_eligibility: true },
          timeoutMs: 10000,
        });
        eligMs = Math.round(performance.now() - tElig);
        const elig = chk?.data?.transfer_eligibility;
        if (elig && elig.eligible === false) {
          const reasonMsg = elig.message || elig.failure_reason || 'บัญชีนี้ยังไม่ผ่านเงื่อนไขรับโอน R+';
          refundJobRemaining(db, claimedJob, {
            failureCode: 'RECEIVER_INELIGIBLE',
            failureReasonTh: `บัญชี @${claimedJob.roblox_username} ไม่สามารถรับโอน R+ ได้ (${reasonMsg})`,
          });
          outcome = 'failed_refunded_ineligible';
          console.log(
            `[RPLUS][bg] job=#${claimedJob.id} order=#${claimedJob.order_id} elig=${eligMs}ms transfer=0ms outcome=${outcome}`
          );
          return true;
        }
      } catch (eligErr) {
        eligMs = Math.round(performance.now() - tElig);
        if (eligErr.status === 400 || eligErr.status === 404) {
          refundJobRemaining(db, claimedJob, {
            failureCode: String(eligErr.code || 'USER_CHECK_FAILED').slice(0, 64),
            failureReasonTh: mapMystrixErrorTh(eligErr.code, eligErr.message),
          });
          outcome = 'failed_refunded_user_check';
          console.log(
            `[RPLUS][bg] job=#${claimedJob.id} order=#${claimedJob.order_id} elig=${eligMs}ms transfer=0ms outcome=${outcome}`
          );
          return true;
        }
        // Transient network error on pre-check -> proceed to idempotent transfer
      }

      // Step 2: Execute idempotent transfer via Mystrix2 API
      const txIdemKey = claimedJob.idempotency_key || `REXIZ_RPLUS_${claimedJob.id}`;
      const tTx = performance.now();
      try {
        const txRes = await mystrixRequest(pCfg, '/api/v1/client/roblox/transfers/robux', {
          method: 'POST',
          body: {
            target: claimedJob.roblox_user_id || claimedJob.roblox_username,
            amount: claimedJob.robux_amount,
            idempotency_key: txIdemKey,
            account_id: 0,
            mode: pCfg.mode,
          },
          timeoutMs: 45000,
        });
        transferMs = Math.round(performance.now() - tTx);
        clearMystrixCache();

        const d = txRes?.data || {};
        const statusUpper = String(d.status || 'COMPLETED').toUpperCase();
        const isPartial =
          Boolean(d.partial) &&
          Number(d.amount_sent || 0) > 0 &&
          Number(d.amount_sent || 0) < claimedJob.robux_amount;

        if (isPartial) {
          const sentAmt = Math.max(0, Math.floor(Number(d.amount_sent || 0)));
          const nowIso = new Date().toISOString();
          recordMystrixTransferLegs(claimedJob.id, sentAmt, d, nowIso);
          db.prepare('UPDATE rplus_jobs SET robux_sent = ?, updated_at = ? WHERE id = ?').run(
            sentAmt,
            nowIso,
            claimedJob.id
          );
          const freshJob = db.prepare('SELECT * FROM rplus_jobs WHERE id = ?').get(claimedJob.id);
          refundJobRemaining(db, freshJob, {
            failureCode: 'PARTIAL_SEND',
            failureReasonTh: `โอนได้บางส่วน ${sentAmt.toLocaleString('th-TH')}/${claimedJob.robux_amount.toLocaleString('th-TH')} R$`,
          });
          outcome = 'partial_refunded';
        } else if (statusUpper === 'COMPLETED' || statusUpper === 'SUCCESS') {
          finalizeMystrixSuccess(claimedJob, claimedJob.robux_amount, d, pCfg.mode);
          outcome = 'completed';
        } else if (statusUpper === 'FAILED' || statusUpper === 'REJECTED') {
          refundJobRemaining(db, claimedJob, {
            failureCode: String(d.error_code || 'TRANSFER_FAILED').slice(0, 64),
            failureReasonTh: mapMystrixErrorTh(d.error_code, d.message || 'โอน Robux ไม่สำเร็จ'),
          });
          outcome = 'failed_refunded';
        } else {
          // Never mark completed if provider returned a non-final/ambiguous status
          markMystrixNeedsReview(
            claimedJob,
            `UNCONFIRMED_${statusUpper}`,
            `สถานะการโอนยังไม่ยืนยัน (${statusUpper})`
          );
          outcome = 'needs_review';
        }
      } catch (txErr) {
        transferMs = Math.round(performance.now() - tTx);
        clearMystrixCache();

        const isAmbiguous =
          Boolean(txErr?.isTimeout) ||
          !txErr?.status ||
          Number(txErr.status) >= 500 ||
          txErr?.code === 'TIMEOUT';

        if (isAmbiguous) {
          // Timeout or 5xx: NEVER blindly re-send! Reconcile with Mystrix2 by idempotency_key first.
          try {
            const verifyRes = await mystrixRequest(
              pCfg,
              `/api/v1/client/roblox/transfers/${encodeURIComponent(txIdemKey)}?refresh=1`,
              { method: 'GET', timeoutMs: 12000 }
            );
            const vd = verifyRes?.data || {};
            const vStatus = String(vd.status || '').toUpperCase();
            if (vStatus === 'COMPLETED' || vStatus === 'SUCCESS') {
              finalizeMystrixSuccess(claimedJob, claimedJob.robux_amount, vd, pCfg.mode);
              outcome = 'completed_after_reconcile';
            } else if (vStatus === 'FAILED' || vStatus === 'REJECTED') {
              refundJobRemaining(db, claimedJob, {
                failureCode: String(vd.error_code || 'RECONCILED_FAILED').slice(0, 64),
                failureReasonTh: mapMystrixErrorTh(vd.error_code, vd.message || 'โอน Robux ไม่สำเร็จ'),
              });
              outcome = 'failed_refunded_after_reconcile';
            } else {
              markMystrixNeedsReview(
                claimedJob,
                'TIMEOUT_UNCONFIRMED',
                'การเชื่อมต่อหมดเวลาระหว่างโอน กรุณารอแอดมินตรวจสอบ (ไม่โอนซ้ำ)'
              );
              outcome = 'needs_review_timeout';
            }
          } catch (verifyErr) {
            if (verifyErr?.status === 404) {
              // Provider confirmed no transfer record exists for this idempotency_key -> safe to refund
              refundJobRemaining(db, claimedJob, {
                failureCode: 'TIMEOUT_NO_TRANSFER',
                failureReasonTh: 'การเชื่อมต่อหมดเวลาก่อนเริ่มโอน ระบบคืนเงินให้เรียบร้อยแล้ว',
              });
              outcome = 'failed_refunded_not_found';
            } else {
              markMystrixNeedsReview(
                claimedJob,
                'TIMEOUT_UNVERIFIED',
                'การเชื่อมต่อหมดเวลาระหว่างโอนและยังตรวจสอบสถานะไม่ได้ รอแอดมินตรวจสอบ'
              );
              outcome = 'needs_review_unverified';
            }
          }
        } else {
          // Definitive 4xx rejection from Mystrix2 -> 100% safe to auto-refund
          const reasonTh = mapMystrixErrorTh(txErr.code, txErr.message);
          refundJobRemaining(db, claimedJob, {
            failureCode: String(txErr.code || 'MYSTRIX_ERROR').slice(0, 64),
            failureReasonTh: reasonTh,
          });
          outcome = `failed_refunded_${txErr.code || txErr.status}`;
        }
      }

      const totalBgMs = Math.round(performance.now() - tStart);
      console.log(
        `[RPLUS][bg] job=#${claimedJob.id} order=#${claimedJob.order_id} elig=${eligMs}ms transfer=${transferMs}ms total=${totalBgMs}ms outcome=${outcome}`
      );
      return true;
    } finally {
      mystrixQueueBusy = false;
    }
  }

  function kickMystrixQueue() {
    setImmediate(async () => {
      try {
        let processed = true;
        while (processed) {
          processed = await processNextMystrixJob();
        }
      } catch (err) {
        console.error('[RPLUS][bg] queue processor error:', err?.message || err);
      }
    });
  }

  const bgPoller = setInterval(() => {
    const pCfg = getRplusProviderConfig(getSetting);
    if (pCfg.provider === 'mystrix2' && pCfg.apiKey && !mystrixQueueBusy) {
      kickMystrixQueue();
    }
  }, 3000);
  if (typeof bgPoller.unref === 'function') bgPoller.unref();

  // ==================== PUBLIC / CUSTOMER ROUTES ====================

  app.get('/api/rplus/status', async (_req, res) => {
    const pCfg = getRplusProviderConfig(getSetting);
    const avail =
      pCfg.provider === 'mystrix2'
        ? await computeMystrixAvailability(db, getSetting)
        : computeRplusAvailability(db, getSetting);
    res.json({
      provider: pCfg.provider,
      mystrix_mode: pCfg.provider === 'mystrix2' ? pCfg.mode : null,
      online: avail.online,
      reason: avail.reason,
      queue_count: avail.queue_count,
      available_total_robux: avail.available_total_robux,
      max_single_account_robux: avail.max_single_account_robux,
      max_robux_per_tx: avail.max_robux_per_tx || MAX_RPLUS_ROBUX,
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
      const pCfg = getRplusProviderConfig(getSetting);
      if (pCfg.provider === 'mystrix2' && pCfg.apiKey) {
        try {
          const chk = await mystrixRequest(pCfg, '/api/v1/client/roblox/users/check', {
            method: 'POST',
            body: { target: q.replace(/^@+/, ''), check_transfer_eligibility: true },
            timeoutMs: 12000,
          });
          const u = chk?.data?.user;
          if (u && (u.user_id || u.username)) {
            const elig = chk?.data?.transfer_eligibility || null;
            return res.json({
              exact: {
                id: String(u.user_id || ''),
                username: String(u.username || q.replace(/^@+/, '')),
                displayName: String(u.display_name || u.username || ''),
                avatarUrl: String(u.avatar_url || ''),
                eligibility: elig
                  ? {
                      eligible: elig.eligible !== false,
                      message: String(elig.message || elig.failure_reason || ''),
                      failure_reason: String(elig.failure_reason || ''),
                      min_amount: elig.min_amount ?? null,
                      max_amount: elig.max_amount ?? null,
                    }
                  : null,
              },
              candidates: [],
            });
          }
        } catch {
          // Fallback to public Roblox lookup for partial/candidate matches
        }
      }
      const result = await lookupRobloxUsers(q);
      res.json(result);
    } catch (err) {
      res.status(502).json({ error: `ไม่สามารถเชื่อมต่อ Roblox API ได้ชั่วคราว (${err.message})` });
    }
  });

  app.post('/api/rplus/orders', requireUser, orderLimiter, async (req, res) => {
    const tReqStart = performance.now();
    try {
      const pCfg = getRplusProviderConfig(getSetting);
      const isMystrix = pCfg.provider === 'mystrix2';

      const tAvailStart = performance.now();
      const avail = isMystrix
        ? await computeMystrixAvailability(db, getSetting, { allowStale: true })
        : computeRplusAvailability(db, getSetting);
      const availMs = Math.round(performance.now() - tAvailStart);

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
        return res.status(400).json({ error: 'กรุณากรอกงบประมาณเป็นจำนวนเต็มขั้นต่ำ 1 บาทขึ้นไป (ห้ามใส่ทศนิยม)' });
      }

      const rate = avail.rplus_rate;
      const robuxAmount = Math.floor(bahtAmount * rate);
      if (robuxAmount < 1) {
        return res.status(400).json({ error: 'จำนวน Robux ที่คำนวณได้ต้องมากกว่า 0' });
      }
      const maxPerOrder = Math.min(MAX_RPLUS_ROBUX, Number(avail.max_robux_per_tx || MAX_RPLUS_ROBUX));
      if (robuxAmount > maxPerOrder) {
        return res.status(400).json({
          error: `สั่งได้สูงสุดไม่เกิน ${maxPerOrder.toLocaleString('th-TH')} R$ ต่อออเดอร์`,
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

      // Compute split plan (for DDC worker; Mystrix2 handles routing & split-send automatically)
      const splitPlan = isMystrix
        ? { is_split: false, rounds: 1, chunks: [{ label: 'mystrix2', amount: robuxAmount }] }
        : planSplitChunks(robuxAmount, avail.accounts, avail.reserved_robux);
      if (!splitPlan) {
        return res.status(400).json({
          error: `สต็อก Robux คงเหลือรวมไม่เพียงพอในขณะนี้ (คงเหลือ ${avail.available_total_robux.toLocaleString('th-TH')} R$)`,
        });
      }
      if (!isMystrix && splitPlan.is_split && !splitConfirmed) {
        return res.status(409).json({
          error: `ออเดอร์นี้ต้องแบ่งส่ง ${splitPlan.rounds} รอบข้ามบัญชีส่ง กรุณากดยืนยันรับทราบเงื่อนไขก่อนสั่งซื้อ`,
          requires_split_confirm: true,
          split_plan: splitPlan,
        });
      }

      const now = new Date().toISOString();
      const tDbStart = performance.now();
      let orderId = 0;
      let jobId = 0;
      let remainingPoints = 0;
      let deduplicatedJob = null;

      db.exec('BEGIN IMMEDIATE');
      try {
        // Atomic idempotency check inside transaction (prevents duplicate orders on concurrent retries)
        if (idempotencyKey) {
          const existing = db
            .prepare('SELECT * FROM rplus_jobs WHERE idempotency_key = ? AND user_id = ?')
            .get(idempotencyKey, req.user.id);
          if (existing) {
            db.exec('ROLLBACK');
            deduplicatedJob = existing;
          }
        }

        if (!deduplicatedJob) {
          // Soft duplicate protection within 2 minutes (only when not deduplicated by idempotency_key)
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
              db.exec('ROLLBACK');
              return res.status(409).json({
                error: `คุณเพิ่งสั่ง ${robuxAmount.toLocaleString('th-TH')} R$ ให้ @${robloxUsername} เมื่อสักครู่ ต้องการสั่งเพิ่มอีกยอดใช่ไหม?`,
                requires_duplicate_confirm: true,
              });
            }
          }

          const user = db.prepare('SELECT id, points FROM users WHERE id = ?').get(req.user.id);
          if (!user) {
            db.exec('ROLLBACK');
            return res.status(401).json({ error: 'ไม่พบบัญชีผู้ใช้' });
          }
          if (user.points < bahtAmount) {
            db.exec('ROLLBACK');
            return res.status(400).json({
              error: `ยอดเงินคงเหลือไม่เพียงพอ (ต้องใช้ ${bahtAmount.toLocaleString('th-TH')} บาท แต่คุณมี ${user.points.toLocaleString('th-TH')} บาท)`,
              insufficient_points: true,
              required_points: bahtAmount,
              current_points: user.points,
            });
          }

          remainingPoints = user.points - bahtAmount;
          db.prepare('UPDATE users SET points = ?, updated_at = ? WHERE id = ?').run(
            remainingPoints,
            now,
            user.id
          );

          const simTag = isMystrix && pCfg.mode === 'SIMULATION' ? ' [SIMULATION]' : '';
          const title = `เติม Robux R+ ${robuxAmount.toLocaleString('th-TH')} R$ (@${robloxUsername})${
            !isMystrix && splitPlan.is_split ? ` [แบ่งส่ง ${splitPlan.rounds} รอบ]` : ''
          }${simTag}`;
          const deliveryNote =
            !isMystrix && splitPlan.is_split
              ? `รอคิวจัดส่งอัตโนมัติ (แบ่งส่ง ${splitPlan.rounds} รอบ) ไปยัง @${robloxUsername}`
              : `รอคิวจัดส่งอัตโนมัติ ไปยัง @${robloxUsername}`;

          const orderInfo = db
            .prepare(
              'INSERT INTO orders (user_id, item_code, item_title, price_points, status, delivery_note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
            )
            .run(user.id, 'RPLUS', title, bahtAmount, 'queued', deliveryNote, now);
          orderId = Number(orderInfo.lastInsertRowid);

          const jobInfo = db
            .prepare(
              `INSERT INTO rplus_jobs (
                 order_id, user_id, idempotency_key, baht_amount, rplus_rate, robux_amount,
                 roblox_user_id, roblox_username, roblox_display_name, roblox_avatar_url,
                 contact_info, status, worker_id, is_split, split_confirmed, split_plan_json,
                 created_at, updated_at
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?, ?)`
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
              isMystrix ? 'mystrix2:queued' : '',
              splitPlan.is_split ? 1 : 0,
              splitConfirmed ? 1 : 0,
              JSON.stringify(splitPlan.chunks),
              now,
              now
            );
          jobId = Number(jobInfo.lastInsertRowid);

          db.prepare(
            'INSERT INTO topup_transactions (user_id, method, amount, points_delta, status, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
          ).run(user.id, 'purchase', bahtAmount, -bahtAmount, 'completed', title, now);

          db.exec('COMMIT');
        }
      } catch (innerErr) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
        if (idempotencyKey && /UNIQUE constraint failed/i.test(String(innerErr?.message || ''))) {
          const existing = db
            .prepare('SELECT * FROM rplus_jobs WHERE idempotency_key = ? AND user_id = ?')
            .get(idempotencyKey, req.user.id);
          if (existing) {
            deduplicatedJob = existing;
          } else {
            throw innerErr;
          }
        } else {
          throw innerErr;
        }
      }

      const dbEnqueueMs = Math.round(performance.now() - tDbStart);
      const totalMs = Math.round(performance.now() - tReqStart);

      if (deduplicatedJob) {
        return res.json({
          ok: true,
          deduplicated: true,
          order_id: deduplicatedJob.order_id,
          timings_ms: { avail_ms: availMs, db_enqueue_ms: dbEnqueueMs, total_ms: totalMs },
          job: attachTransfers(db, [deduplicatedJob])[0],
        });
      }

      console.log(
        `[RPLUS][enqueue] order=#${orderId} job=#${jobId} provider=${pCfg.provider} avail=${availMs}ms db=${dbEnqueueMs}ms total=${totalMs}ms status=queued`
      );

      // Immediately trigger async background Mystrix2 transfer (non-blocking!)
      if (isMystrix) {
        kickMystrixQueue();
      }

      const createdJob = db.prepare('SELECT * FROM rplus_jobs WHERE id = ?').get(jobId);
      res.json({
        ok: true,
        order_id: orderId,
        remaining_points: remainingPoints,
        timings_ms: { avail_ms: availMs, db_enqueue_ms: dbEnqueueMs, total_ms: totalMs },
        job: attachTransfers(db, [createdJob])[0],
      });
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

  app.get('/api/admin/rplus/overview', requireAdmin, async (req, res) => {
    const pCfg = getRplusProviderConfig(getSetting);
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const availability =
      pCfg.provider === 'mystrix2'
        ? await computeMystrixAvailability(db, getSetting, { forceRefresh })
        : computeRplusAvailability(db, getSetting);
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
      provider: pCfg.provider,
      mystrix_config: {
        base_url: pCfg.baseUrl,
        mode: pCfg.mode,
        has_api_key: Boolean(pCfg.apiKey),
        masked_api_key: maskApiKey(pCfg.apiKey),
      },
      availability,
      worker_secret_configured: Boolean(getWorkerSecret(getSetting)),
      jobs: attachTransfers(db, jobs),
    });
  });

  app.post('/api/admin/rplus/provider-config', requireAdmin, (req, res) => {
    const provider = req.body?.provider === 'mystrix2' ? 'mystrix2' : 'ddc_worker';
    const rawBase = String(req.body?.base_url || 'https://social24.mystrix2.me').trim();
    const mode = String(req.body?.mode || 'LIVE').trim().toUpperCase() === 'SIMULATION' ? 'SIMULATION' : 'LIVE';
    const apiKey = String(req.body?.api_key || '').trim();

    if (rawBase && !/^https?:\/\//i.test(rawBase)) {
      return res.status(400).json({ error: 'Base URL ต้องขึ้นต้นด้วย https:// หรือ http://' });
    }
    const baseUrl = normalizeMystrixBaseUrl(rawBase);
    setSetting('rplus_provider', provider);
    if (baseUrl) setSetting('rplus_mystrix_base_url', baseUrl);
    setSetting('rplus_mystrix_mode', mode);
    if (apiKey) setSetting('rplus_mystrix_api_key', apiKey);
    clearMystrixCache();

    const updated = getRplusProviderConfig(getSetting);
    res.json({
      ok: true,
      provider: updated.provider,
      mystrix_config: {
        base_url: updated.baseUrl,
        mode: updated.mode,
        has_api_key: Boolean(updated.apiKey),
        masked_api_key: maskApiKey(updated.apiKey),
      },
    });
  });

  app.post('/api/admin/rplus/mystrix-test', requireAdmin, async (_req, res) => {
    const pCfg = getRplusProviderConfig(getSetting);
    if (!pCfg.apiKey) {
      return res.status(400).json({ error: 'กรุณาใส่และบันทึก X-API-Key ก่อนทดสอบการเชื่อมต่อ' });
    }
    try {
      const avail = await computeMystrixAvailability(db, getSetting, { forceRefresh: true });
      if (!avail.mystrix_meta) {
        const msg = mapMystrixErrorTh(avail.reason, avail.error_message);
        return res.status(400).json({
          error: `${msg} (${avail.reason || 'ERROR'})`,
        });
      }
      res.json({ ok: true, availability: avail });
    } catch (err) {
      res.status(400).json({ error: err.message || 'เชื่อมต่อ Mystrix2 ไม่สำเร็จ' });
    }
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
      const pCfg = getRplusProviderConfig(getSetting);
      db.prepare(
        `UPDATE rplus_jobs
         SET status = 'queued', worker_id = ?, lease_expires_at = '', failure_code = '', failure_reason_th = '', updated_at = ?
         WHERE id = ?`
      ).run(pCfg.provider === 'mystrix2' ? 'mystrix2:queued' : '', now, jobId);
      db.prepare("UPDATE orders SET status = 'queued', delivery_note = ? WHERE id = ?").run(
        `นำกลับเข้าคิวจัดส่งอัตโนมัติ ไปยัง @${job.roblox_username}`,
        job.order_id
      );
      if (pCfg.provider === 'mystrix2') {
        kickMystrixQueue();
      }
      return res.json({ ok: true });
    }
    res.status(400).json({ error: 'Invalid resolve action' });
  });

  return {
    processNextMystrixJob,
    kickMystrixQueue,
    stopBackgroundPoller: () => clearInterval(bgPoller),
  };
}
