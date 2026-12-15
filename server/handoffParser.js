/**
 * Golden Spatula autocapture handoff.json merger & poster filename parser.
 * Mirrors the per-category latest-round merge logic from layout_core.py.
 */

export function parsePosterFilename(filename = '') {
  const base = String(filename).split(/[\\/]/).pop() || '';
  // Format: <8-digit-price>_<id>exported.png e.g. 00000649_0026exported.png
  const match = base.match(/^(\d{6,10})_([A-Za-z]*\d+)exported\./i);
  if (match) {
    const price = parseInt(match[1], 10);
    const rawId = match[2].toUpperCase();
    const code = rawId.startsWith('GS') ? rawId : `GS${rawId}`;
    return { price: Number.isFinite(price) ? price : null, code };
  }
  // Fallback: detect GSxxxx anywhere in filename
  const gsMatch = base.match(/\b(GS#?\d{3,6})\b/i);
  if (gsMatch) {
    return { price: null, code: gsMatch[1].toUpperCase().replace('#', '') };
  }
  return { price: null, code: null };
}

export function normalizeSearchToken(text = '') {
  const raw = String(text || '').trim();
  if (!raw) return '';
  // Insert spaces between camelCase / OCR-joined words like "ChibiPrestige" -> "Chibi Prestige", "T1Seraphine" -> "T1 Seraphine"
  const spaced = raw
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/(\d)([A-Za-z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2')
    .replace(/[_\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  const compact = raw.toLowerCase().replace(/[^a-z0-9ก-๙]+/g, '');
  return compact && compact !== spaced ? `${spaced} ${compact}` : spaced;
}

export function buildListingSearchText({ code, title, rank_label, bind_status, description, owned_items }) {
  const parts = [
    code,
    code ? code.replace(/^GS/i, 'GS#') : '',
    title,
    rank_label,
    bind_status,
    description,
    ...(Array.isArray(owned_items) ? owned_items.map((it) => it?.name || '') : []),
  ];
  return parts
    .filter(Boolean)
    .map((p) => normalizeSearchToken(p))
    .join(' ');
}

function editDistanceAtMost(a, b, maxDist) {
  if (Math.abs(a.length - b.length) > maxDist) return false;
  const m = a.length;
  const n = b.length;
  let prev = new Array(n + 1);
  let curr = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > maxDist) return false;
    [prev, curr] = [curr, prev];
  }
  return prev[n] <= maxDist;
}

function normalizeOcrConfusions(str = '') {
  return String(str || '')
    .toLowerCase()
    .replace(/\beco\b/g, 'ego')
    .replace(/\b(?:lonic|lonie|ionie|1onic)\b/g, 'ionic')
    .replace(/\bchbi\b/g, 'chibi');
}

/**
 * OCR-tolerant search matcher:
 * - Normalizes known OCR typos (e.g. ECO -> EGO, lonic/lonie -> ionic)
 * - Exact substring match for all tokens
 * - Allows Levenshtein distance <= 1 only for longer Latin words (>= 5 chars) to avoid 3-letter false positives.
 */
export function fuzzyMatchSearchText(searchText, rawQuery) {
  const cleanQuery = normalizeOcrConfusions(rawQuery)
    .replace(/['’\-_]+/g, ' ')
    .trim();
  if (!cleanQuery) return true;

  const rawTokens = cleanQuery.split(/\s+/).filter(Boolean);
  if (!rawTokens.length) return true;

  const hay = normalizeOcrConfusions(searchText);
  const hayWords = hay.split(/[^a-z0-9ก-๙]+/).filter((w) => w.length >= 4);

  return rawTokens.every((tok) => {
    if (hay.includes(tok)) return true;
    if (/^[a-z0-9]{5,}$/.test(tok)) {
      const maxDist = tok.length >= 8 ? 2 : 1;
      return hayWords.some((w) => {
        if (w.length < 4) return false;
        if (w.includes(tok)) return true;
        return editDistanceAtMost(tok, w, maxDist);
      });
    }
    return false;
  });
}

function extractRoundTimestamp(filename, data) {
  const pathMatch = String(filename || '').match(/(\d{8}_\d{6}(?:_\d+)?)/);
  if (pathMatch) return pathMatch[1];
  const capturedAt = data?.steps?.rp_weekly?.captured_at;
  if (typeof capturedAt === 'string' && capturedAt) return capturedAt;
  return '';
}

function preserveNullableInt(val) {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number' && Number.isInteger(val) && val >= 0) return val;
  return null;
}

function normalizeCharacterItem(raw) {
  let group = raw.group || raw.tier || 'Unknown';
  const banner = raw.banner || 'Unknown';
  const nameLower = String(raw.name || '').toLowerCase();
  if (raw.tier === 'Exalted' || raw.group === 'Exalted') {
    group = 'Exalted';
  } else if (group === 'Prestige' || banner === 'Prestige' || nameLower.includes('prestige')) {
    group = 'Prestige';
  }
  return {
    name: String(raw.name || '').trim(),
    kind: 'character',
    tier: raw.tier || group,
    group,
    banner,
  };
}

function normalizeArenaItem(raw) {
  return {
    name: String(raw.name || '').trim(),
    kind: 'arena',
    tier: raw.tier || 'Unknown',
    group: raw.tier || 'Unknown',
    banner: raw.banner || 'Unknown',
  };
}

/**
 * Merges one or more handoff.json payloads for a single Golden Spatula account.
 * @param {Array<{ filename?: string, data: object }>} rawInputs
 */
export function mergeHandoffPayloads(rawInputs = []) {
  const sessions = [];
  for (let i = 0; i < rawInputs.length; i++) {
    const entry = rawInputs[i];
    const data = entry?.data;
    if (!data || !Array.isArray(data.items) || typeof data.steps !== 'object' || !data.steps) {
      continue;
    }
    const ts = extractRoundTimestamp(entry.filename, data);
    sessions.push({
      label: entry.filename || `round_${i + 1}`,
      ts,
      index: i,
      data,
    });
  }

  if (sessions.length === 0) {
    throw new Error('ไม่พบข้อมูล handoff.json ที่ถูกต้อง (ต้องมี items และ steps)');
  }

  // Newest round first (same as layout_core.py reverse=True on timestamp folder names)
  sessions.sort((a, b) => {
    if (a.ts && b.ts && a.ts !== b.ts) return b.ts.localeCompare(a.ts);
    return b.index - a.index;
  });

  const account = String(sessions[0].data.account || '').trim();
  const sameAccountSessions = account
    ? sessions.filter((s) => !s.data.account || String(s.data.account).trim() === account)
    : sessions;

  const counts = {
    characters: {
      Exalted: null,
      Prestige: null,
      Mythic: null,
      Heroic: null,
      Legendary: null,
    },
    arena: {
      Mythic: null,
      Heroic: null,
      Legendary: null,
      Rare: null,
    },
    diamonds: null,
    rp: null,
    weekly_days: null,
    animated_avatars: null,
    animated_frames: null,
  };

  const ownedCharacters = [];
  const ownedArenas = [];
  const sources = {};
  const warnings = [];

  // 1. Characters
  for (const s of sameAccountSessions) {
    const step = s.data.steps?.characters || {};
    if (step.state === 'completed' || step.state === 'needs_review') {
      const c = s.data.counts?.characters || {};
      counts.characters = {
        Exalted: preserveNullableInt(c.Exalted),
        Prestige: preserveNullableInt(c.Prestige),
        Mythic: preserveNullableInt(c.Mythic),
        Heroic: preserveNullableInt(c.Heroic),
        Legendary: preserveNullableInt(c.Legendary),
      };
      // Strictly filter status === 'owned'
      const seen = new Set();
      for (const item of s.data.items) {
        if (item?.kind !== 'character' || item?.status !== 'owned') continue;
        const norm = normalizeCharacterItem(item);
        if (!norm.name) continue;
        const key = `${norm.group}|${norm.name.toLowerCase()}|${item.fingerprint || item.sort_index || ''}`;
        if (!seen.has(key)) {
          seen.add(key);
          ownedCharacters.push(norm);
        }
      }
      sources.characters = s.label;
      if (step.state === 'needs_review' || step.complete === false) {
        warnings.push('characters: รอบแคปนี้มีสถานะ needs_review');
      }
      break;
    }
  }

  // 2. Arena
  for (const s of sameAccountSessions) {
    const step = s.data.steps?.arena || {};
    if (step.state === 'completed' || step.state === 'needs_review') {
      const a = s.data.counts?.arena || {};
      counts.arena = {
        Mythic: preserveNullableInt(a.Mythic),
        Heroic: preserveNullableInt(a.Heroic),
        Legendary: preserveNullableInt(a.Legendary),
        Rare: preserveNullableInt(a.Rare),
      };
      const seen = new Set();
      for (const item of s.data.items) {
        if (item?.kind !== 'arena' || item?.status !== 'owned') continue;
        const norm = normalizeArenaItem(item);
        if (!norm.name) continue;
        const key = `${norm.tier}|${norm.name.toLowerCase()}|${item.fingerprint || item.sort_index || ''}`;
        if (!seen.has(key)) {
          seen.add(key);
          ownedArenas.push(norm);
        }
      }
      sources.arena = s.label;
      if (step.state === 'needs_review' || step.complete === false) {
        warnings.push('arena: รอบแคปนี้มีสถานะ needs_review');
      }
      break;
    }
  }

  // 3. Diamonds (หินกาชา)
  for (const s of sameAccountSessions) {
    const step = s.data.steps?.diamonds || {};
    const total = s.data.counts?.diamonds;
    if (
      (step.state === 'completed' || step.state === 'needs_review') &&
      typeof total === 'number' &&
      Number.isInteger(total) &&
      total >= 0 &&
      step.complete !== false
    ) {
      counts.diamonds = total;
      sources.diamonds = s.label;
      break;
    }
  }

  // 4. Avatars / Frames
  for (const s of sameAccountSessions) {
    const step = s.data.steps?.avatars || {};
    if (step.state === 'completed' || step.state === 'needs_review') {
      counts.animated_avatars = preserveNullableInt(s.data.counts?.animated_avatars);
      counts.animated_frames = preserveNullableInt(s.data.counts?.animated_frames);
      sources.avatars = s.label;
      break;
    }
  }

  // 5. RP & Weekly Pass
  for (const s of sameAccountSessions) {
    const step = s.data.steps?.rp_weekly || {};
    if (['completed', 'needs_review', 'error', 'stopped'].includes(step.state)) {
      counts.rp = preserveNullableInt(s.data.counts?.rp);
      counts.weekly_days = preserveNullableInt(step.days);
      sources.rp_weekly = s.label;
      break;
    }
  }

  // Sort owned items: Exalted & Prestige > Mythic > Heroic > Legendary > Rare > Unknown, then A-Z
  const rankOrder = { Exalted: 0, Prestige: 0, Mythic: 1, Heroic: 2, Legendary: 3, Rare: 4, Unknown: 5 };
  const compareItems = (a, b, key) => {
    const diff = (rankOrder[a[key]] ?? 9) - (rankOrder[b[key]] ?? 9);
    if (diff !== 0) return diff;
    return String(a.name || '').localeCompare(String(b.name || ''), 'en', { sensitivity: 'base' });
  };
  ownedCharacters.sort((a, b) => compareItems(a, b, 'group'));
  ownedArenas.sort((a, b) => compareItems(a, b, 'tier'));

  const owned_items = [...ownedCharacters, ...ownedArenas];

  // Auto-generate a nice default title
  const prestigeTotal = (counts.characters.Exalted || 0) + (counts.characters.Prestige || 0);
  const mythicChars = counts.characters.Mythic;
  const mythicArenas = counts.arena.Mythic;
  const titleParts = [];
  if (prestigeTotal > 0) titleParts.push(`${prestigeTotal} Prestige`);
  if (mythicChars !== null && mythicChars > 0) titleParts.push(`${mythicChars} Mythic จิบิ`);
  if (mythicArenas !== null && mythicArenas > 0) titleParts.push(`${mythicArenas} สนาม Mythic`);
  const suggested_title =
    titleParts.length > 0
      ? `ไอดี Golden Spatula (${titleParts.join(' • ')})`
      : account
        ? `ไอดี Golden Spatula ${account}`
        : 'ไอดี Golden Spatula';

  return {
    account,
    suggested_title,
    counts,
    owned_items,
    sources,
    warnings,
  };
}
