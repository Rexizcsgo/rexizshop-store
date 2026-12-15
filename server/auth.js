import crypto from 'node:crypto';
import { db, getSetting } from './db.js';

const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export function signAdminToken() {
  const secret = getSetting('auth_secret');
  const payload = Buffer.from(
    JSON.stringify({ role: 'admin', exp: Date.now() + TOKEN_TTL_MS })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyAdminToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return false;
  const [payload, sig] = token.split('.');
  const secret = getSetting('auth_secret');
  const expected = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return parsed.role === 'admin' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

export function requireAdmin(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (verifyAdminToken(token)) {
    return next();
  }
  // Also allow logged-in user whose DB role is 'admin' (e.g. username "rexiz")
  const user = verifyUserToken(token);
  if (user) {
    const row = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(user.id);
    if (row && row.role === 'admin') {
      req.user = row;
      return next();
    }
  }
  return res.status(401).json({ error: 'กรุณาเข้าสู่ระบบแอดมินก่อน' });
}

const USER_TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days

export function signUserToken(user) {
  const secret = getSetting('auth_secret');
  const payload = Buffer.from(
    JSON.stringify({
      role: 'user',
      uid: user.id,
      username: user.username,
      userRole: user.role || 'user',
      exp: Date.now() + USER_TOKEN_TTL_MS,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyUserToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const secret = getSetting('auth_secret');
  const expected = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (
      parsed.role === 'user' &&
      typeof parsed.uid === 'number' &&
      typeof parsed.exp === 'number' &&
      parsed.exp > Date.now()
    ) {
      return { id: parsed.uid, username: parsed.username };
    }
    return null;
  } catch {
    return null;
  }
}

export function requireUser(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const user = verifyUserToken(token);
  if (!user) {
    return res.status(401).json({ error: 'กรุณาเข้าสู่ระบบสมาชิกก่อน' });
  }
  req.user = user;
  next();
}

export function getClientIp(req) {
  return (
    (req.headers['cf-connecting-ip'] || '').toString().trim() ||
    (req.headers['x-forwarded-for'] || '').toString().split(',')[0].trim() ||
    req.socket?.remoteAddress ||
    'unknown'
  );
}

export function isTurnstileEnabled() {
  return Boolean(
    (process.env.TURNSTILE_SITE_KEY || '').trim() &&
      (process.env.TURNSTILE_SECRET_KEY || '').trim()
  );
}

export async function verifyTurnstileToken(token, ip) {
  if (!isTurnstileEnabled()) return { ok: true };
  if (!token || typeof token !== 'string') {
    return { ok: false, error: 'กรุณายืนยันตัวตน Cloudflare Anti-Bot ก่อนเข้าสู่ระบบ' };
  }
  try {
    const form = new URLSearchParams();
    form.set('secret', process.env.TURNSTILE_SECRET_KEY.trim());
    form.set('response', token.trim());
    if (ip && ip !== 'unknown') form.set('remoteip', ip);

    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    const data = await res.json();
    if (!data?.success) {
      return { ok: false, error: 'การยืนยัน Cloudflare Anti-Bot ไม่ผ่าน กรุณาลองใหม่' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'ไม่สามารถเชื่อมต่อระบบ Cloudflare Anti-Bot ได้' };
  }
}

export function createRateLimiter({ windowMs, max }) {
  const buckets = new Map();
  // Periodic cleanup to prevent memory growth under distributed bot traffic
  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of buckets.entries()) {
      if (v.resetAt <= now) buckets.delete(k);
    }
  }, Math.max(60_000, windowMs));
  cleanup.unref?.();

  return (req, res, next) => {
    const ip = getClientIp(req);
    const now = Date.now();
    const record = buckets.get(ip);
    if (!record || record.resetAt <= now) {
      buckets.set(ip, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (record.count >= max) {
      const retrySec = Math.ceil((record.resetAt - now) / 1000);
      return res.status(429).json({
        error: `ส่งคำขอถี่เกินไป กรุณารอ ${retrySec} วินาทีแล้วลองใหม่`,
      });
    }
    record.count += 1;
    next();
  };
}
