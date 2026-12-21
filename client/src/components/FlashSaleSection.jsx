import { useEffect, useState } from 'react';
import {
  Zap,
  Clock,
  ArrowRight,
  Flame,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { formatBaht } from '../api.js';

export function parseFlashSaleConfig(raw) {
  const fallback = {
    enabled: false,
    title: 'FLASH SALE ดีลเดือดจำกัดเวลา',
    schedule_mode: 'daily', // daily | once
    daily_start_time: '00:00',
    daily_end_time: '01:00',
    daily_total_limit: 1,
    daily_limit_per_user: 1,
    starts_at: '',
    ends_at: '',
    items: [],
  };
  if (!raw) return fallback;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return {
      enabled: Boolean(parsed?.enabled),
      title: String(parsed?.title || fallback.title),
      schedule_mode: parsed?.schedule_mode === 'once' ? 'once' : 'daily',
      daily_start_time: String(parsed?.daily_start_time || '00:00'),
      daily_end_time: String(parsed?.daily_end_time || '01:00'),
      daily_total_limit: Math.max(0, Number(parsed?.daily_total_limit ?? 1)),
      daily_limit_per_user: Math.max(0, Number(parsed?.daily_limit_per_user ?? 1)),
      starts_at: String(parsed?.starts_at || ''),
      ends_at: String(parsed?.ends_at || ''),
      items: Array.isArray(parsed?.items) ? parsed.items : [],
    };
  } catch {
    return fallback;
  }
}

function parseHhMmToSec(hhmm) {
  const m = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60;
}

export function getFlashSalePhase(cfg, nowMs = Date.now()) {
  if (!cfg?.enabled) return { phase: 'off', targetMs: null };

  if (cfg.schedule_mode === 'daily') {
    const sSec = parseHhMmToSec(cfg.daily_start_time);
    const eSec = parseHhMmToSec(cfg.daily_end_time);
    if (sSec === null || eSec === null || sSec === eSec) {
      return { phase: 'active', targetMs: null };
    }
    const thNow = new Date(nowMs + 7 * 3600 * 1000);
    const curSec =
      thNow.getUTCHours() * 3600 + thNow.getUTCMinutes() * 60 + thNow.getUTCSeconds();

    let isLive = false;
    let remainingSec = 0;

    if (sSec < eSec) {
      if (curSec >= sSec && curSec < eSec) {
        isLive = true;
        remainingSec = eSec - curSec;
      } else {
        isLive = false;
        remainingSec = curSec < sSec ? sSec - curSec : 86400 - curSec + sSec;
      }
    } else {
      if (curSec >= sSec || curSec < eSec) {
        isLive = true;
        remainingSec = curSec >= sSec ? 86400 - curSec + eSec : eSec - curSec;
      } else {
        isLive = false;
        remainingSec = sSec - curSec;
      }
    }

    return {
      phase: isLive ? 'active' : 'upcoming',
      targetMs: nowMs + remainingSec * 1000,
    };
  }

  const startMs = cfg.starts_at ? Date.parse(cfg.starts_at) : 0;
  const endMs = cfg.ends_at ? Date.parse(cfg.ends_at) : 0;

  if (startMs && Number.isFinite(startMs) && nowMs < startMs) {
    return { phase: 'upcoming', targetMs: startMs };
  }
  if (endMs && Number.isFinite(endMs) && nowMs > endMs) {
    return { phase: 'expired', targetMs: null };
  }
  return { phase: 'active', targetMs: endMs && Number.isFinite(endMs) ? endMs : null };
}

export function itemUsesTimer(entry) {
  if (!entry) return false;
  if (typeof entry.use_timer === 'boolean') return entry.use_timer;
  return entry.game === 'tft_random';
}

export function getActiveFlashSalePrice(configRaw, game, refId) {
  const cfg = parseFlashSaleConfig(configRaw);
  if (!cfg.enabled) return null;
  const { phase } = getFlashSalePhase(cfg);
  if (phase === 'expired' || phase === 'off') return null;
  const want = String(refId || '').toUpperCase();
  const match = (cfg.items || []).find(
    (it) =>
      it?.status !== 'hidden' &&
      it?.status !== 'sold_out' &&
      it?.game === game &&
      String(it.ref_id || '').toUpperCase() === want
  );
  if (!match) return null;
  if (itemUsesTimer(match) && phase !== 'active') return null;
  const sp = Number(match?.sale_price || 0);
  return Number.isFinite(sp) && sp > 0 ? sp : null;
}

export function getFlashSaleScheduleText(cfg) {
  if (!cfg) return '';
  if (cfg.schedule_mode === 'daily') {
    return `ลดเวลา ${cfg.daily_start_time || '00:00'}-${cfg.daily_end_time || '02:00'} น.`;
  }
  if (cfg.starts_at) {
    const d = new Date(cfg.starts_at);
    if (!Number.isNaN(d.getTime())) {
      const timeStr = d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
      const dateStr = d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
      return `เริ่มลด ${dateStr} ${timeStr} น.`;
    }
  }
  return 'ลดราคาพิเศษ';
}

export function getFlashSaleDisplayPrice(configRaw, game, refId) {
  return getActiveFlashSalePrice(configRaw, game, refId);
}

export function getFlashSaleEntryPrice(configRaw, game, refId) {
  const cfg = parseFlashSaleConfig(configRaw);
  const want = String(refId || '').toUpperCase();
  const match = (cfg.items || []).find(
    (it) =>
      it &&
      it.game === game &&
      String(it.ref_id || '').toUpperCase() === want
  );
  const sp = Number(match?.sale_price || 0);
  return Number.isFinite(sp) && sp > 0 ? sp : null;
}

export function buildTftRandomVirtualItems(configRaw, tftChibis = [], flashUsedToday = 0) {
  const cfg = parseFlashSaleConfig(configRaw);
  if (!cfg.enabled) return [];
  const { phase } = getFlashSalePhase(cfg);
  if (phase === 'expired' || phase === 'off') return [];
  const isUpcoming = phase === 'upcoming';

  return (cfg.items || [])
    .filter((entry) => entry && entry.game === 'tft_random' && entry.status !== 'hidden')
    .map((entry, idx) => {
      const useTimer = itemUsesTimer(entry);
      const itemLive = !useTimer || !isUpcoming;
      const quotaExhausted =
        itemLive && cfg.daily_total_limit > 0 && Number(flashUsedToday || 0) >= cfg.daily_total_limit;
      const origPrice = Number(entry.orig_price) || 9999;
      const salePrice = Number(entry.sale_price) || 1;
      const forceSoldOut = entry.status === 'sold_out' || quotaExhausted;
      const poolStock = computePoolStockCount(tftChibis, entry.stock_source_chibi_ids);
      const soldOut = forceSoldOut || poolStock <= 0;
      const title = String(entry.custom_title || 'ไก่Mythic แบบสุ่มได้ของ100%').trim();
      const img = entry.custom_image || '/flash-mythic-random.webp';
      return {
        id: `flash-${entry.id || idx}`,
        flash_item_id: entry.id,
        is_flash_random: true,
        use_timer: useTimer,
        name: title,
        avatar_url: img,
        price_cash: origPrice,
        flash_sale_price: salePrice > 0 ? salePrice : origPrice,
        flash_is_live: itemLive,
        quota_exhausted: quotaExhausted,
        stock_count: forceSoldOut ? 0 : poolStock,
        in_stock: !soldOut,
        note:
          Array.isArray(entry.stock_source_chibi_ids) && entry.stock_source_chibi_ids.length > 0
            ? `สุ่มจากคลัง Mythic Chibi ที่คัดไว้ (${entry.stock_source_chibi_ids.length} แบบ) การันตีได้ของ 100%`
            : 'สุ่มจากคลัง TFT Mythic Chibi พร้อมส่งในระบบ การันตีได้ของ 100%',
      };
    });
}

export function isItemInFlashSale(configRaw, game, refId) {
  const cfg = parseFlashSaleConfig(configRaw);
  if (!cfg.enabled) return false;
  const { phase } = getFlashSalePhase(cfg);
  if (phase === 'expired' || phase === 'off') return false;
  const want = String(refId || '').toUpperCase();
  return (cfg.items || []).some(
    (it) =>
      it?.status !== 'hidden' &&
      it?.game === game &&
      String(it.ref_id || '').toUpperCase() === want
  );
}

export function computePoolStockCount(tftChibis = [], sourceIds = []) {
  const cleanIds = Array.isArray(sourceIds)
    ? sourceIds.map((v) => String(v).trim()).filter(Boolean)
    : [];
  if (cleanIds.length === 0) {
    return tftChibis.reduce((sum, c) => sum + (Number(c.stock_count) || 0), 0);
  }
  const set = new Set(cleanIds);
  return tftChibis.reduce(
    (sum, c) => (set.has(String(c.id)) ? sum + (Number(c.stock_count) || 0) : sum),
    0
  );
}

export function getCountdownParts(targetMs, nowMs) {
  if (!targetMs || !Number.isFinite(targetMs)) return null;
  const diff = Math.max(0, targetMs - nowMs);
  const totalSec = Math.floor(diff / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return { d, h, m, s };
}

export default function FlashSaleSection({
  configRaw,
  flashUsedToday = 0,
  gsListings = [],
  robloxListings = [],
  tftChibis = [],
  onSelectGs,
  onSelectRoblox,
  onSelectTft,
  onContactCustom,
  compact = false,
}) {
  const cfg = parseFlashSaleConfig(configRaw);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [activeIdx, setActiveIdx] = useState(0);
  const [hoverPaused, setHoverPaused] = useState(false);

  useEffect(() => {
    if (!cfg.enabled) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [cfg.enabled, cfg.schedule_mode, cfg.daily_start_time, cfg.daily_end_time, cfg.starts_at, cfg.ends_at]);

  const visibleCount = (cfg.items || []).filter((e) => e && e.status !== 'hidden').length;
  useEffect(() => {
    if (!compact || hoverPaused || visibleCount <= 2) return;
    const t = setInterval(() => {
      setActiveIdx((i) => (i + 1) % visibleCount);
    }, 3800);
    return () => clearInterval(t);
  }, [compact, hoverPaused, visibleCount]);

  if (!cfg.enabled || !cfg.items || cfg.items.length === 0) return null;

  const { phase, targetMs } = getFlashSalePhase(cfg, nowMs);
  if (phase === 'expired' || phase === 'off') return null;

  const isUpcoming = phase === 'upcoming';
  const quotaExhausted =
    !isUpcoming && cfg.daily_total_limit > 0 && Number(flashUsedToday || 0) >= cfg.daily_total_limit;
  const countdown = getCountdownParts(targetMs, nowMs);

  const gsMap = new Map(gsListings.map((l) => [String(l.code || '').toUpperCase(), l]));
  const rbMap = new Map(robloxListings.map((l) => [String(l.code || '').toUpperCase(), l]));
  const tftMap = new Map(tftChibis.map((c) => [String(c.id), c]));

  const resolvedItems = cfg.items
    .filter((entry) => entry && entry.status !== 'hidden')
    .map((entry, idx) => {
      const salePrice = Number(entry.sale_price) || 0;
      const forceSoldOut = entry.status === 'sold_out';
      const useTimer = itemUsesTimer(entry);
      const itemLive = !useTimer || !isUpcoming;

      if (entry.game === 'tft_random') {
        const origPrice = Number(entry.orig_price) || 9999;
        const poolStock = computePoolStockCount(tftChibis, entry.stock_source_chibi_ids);
        const soldOut = forceSoldOut || (itemLive && quotaExhausted) || poolStock <= 0;
        const pct =
          origPrice > salePrice && salePrice > 0
            ? Math.min(99, Math.max(1, Math.round(((origPrice - salePrice) / origPrice) * 100)))
            : 0;
        const title = String(entry.custom_title || 'ไก่Mythic แบบสุ่มได้ของ100%').trim();
        const img = entry.custom_image || '/flash-mythic-random.webp';
        const virtualChibi = {
          id: `flash-${entry.id || idx}`,
          flash_item_id: entry.id,
          is_flash_random: true,
          use_timer: useTimer,
          name: title,
          avatar_url: img,
          price_cash: origPrice,
          flash_sale_price: salePrice > 0 ? salePrice : origPrice,
          flash_is_live: itemLive,
          quota_exhausted: itemLive && quotaExhausted,
          stock_count: forceSoldOut ? 0 : poolStock,
          in_stock: !soldOut,
          note:
            Array.isArray(entry.stock_source_chibi_ids) && entry.stock_source_chibi_ids.length > 0
              ? `สุ่มจากคลัง Mythic Chibi ที่คัดไว้ (${entry.stock_source_chibi_ids.length} แบบ) การันตีได้ของ 100%`
              : 'สุ่มจากคลัง TFT Mythic Chibi พร้อมส่งในระบบ การันตีได้ของ 100%',
        };
        return {
          key: `tftrnd-${entry.id || idx}`,
          game: 'tft_random',
          gameLabel: 'TFT Flash Sale',
          title,
          image: img,
          origPrice,
          salePrice: salePrice > 0 ? salePrice : origPrice,
          pct,
          useTimer,
          itemLive,
          soldOut,
          onClick: () => onSelectTft?.(virtualChibi),
        };
      }

      if (entry.game === 'custom') {
        const origPrice = Number(entry.orig_price) || 0;
        const pct =
          origPrice > salePrice && salePrice > 0
            ? Math.min(99, Math.max(1, Math.round(((origPrice - salePrice) / origPrice) * 100)))
            : 0;
        const title = String(entry.custom_title || 'สินค้าโปรโมชันพิเศษ').trim();
        const shownPrice = !itemLive && origPrice > 0 ? origPrice : salePrice > 0 ? salePrice : origPrice;
        return {
          key: `custom-${entry.id || idx}`,
          game: 'custom',
          gameLabel: entry.custom_category || 'ดีลพิเศษ',
          title,
          image: entry.custom_image || '/rexizshop-logo.png',
          origPrice,
          salePrice: salePrice > 0 ? salePrice : origPrice,
          pct,
          useTimer,
          itemLive,
          soldOut: forceSoldOut,
          onClick: () =>
            onContactCustom?.(`สนใจสินค้า Flash Sale: ${title} ราคา ${formatBaht(shownPrice)}`),
        };
      }

      if (entry.game === 'golden_spatula') {
        const item = gsMap.get(String(entry.ref_id || '').toUpperCase());
        if (!item || item.status !== 'available') return null;
        const origPrice = Number(item.price_cash) || 0;
        const pct =
          origPrice > salePrice && salePrice > 0
            ? Math.min(99, Math.max(1, Math.round(((origPrice - salePrice) / origPrice) * 100)))
            : 0;
        return {
          key: `gs-${item.code}-${idx}`,
          game: 'golden_spatula',
          gameLabel: 'Golden Spatula',
          title: entry.custom_title || `${item.code} — ${item.title}`,
          image: entry.custom_image || item.images?.[0] || '/gs-icon.png',
          origPrice,
          salePrice: salePrice > 0 ? salePrice : origPrice,
          pct,
          useTimer,
          itemLive,
          soldOut: forceSoldOut,
          onClick: () => onSelectGs?.(item),
        };
      }

      if (entry.game === 'roblox') {
        const item = rbMap.get(String(entry.ref_id || '').toUpperCase());
        if (!item || item.status !== 'available') return null;
        const origPrice = Number(item.price_cash) || 0;
        const pct =
          origPrice > salePrice && salePrice > 0
            ? Math.min(99, Math.max(1, Math.round(((origPrice - salePrice) / origPrice) * 100)))
            : 0;
        return {
          key: `rb-${item.code}-${idx}`,
          game: 'roblox',
          gameLabel: 'Roblox',
          title: entry.custom_title || `${item.code} — ${item.title}`,
          image: entry.custom_image || item.images?.[0] || '/roblox-icon.png',
          origPrice,
          salePrice: salePrice > 0 ? salePrice : origPrice,
          pct,
          useTimer,
          itemLive,
          soldOut: forceSoldOut,
          onClick: () => onSelectRoblox?.(item),
        };
      }

      if (entry.game === 'tft') {
        const chibi = tftMap.get(String(entry.ref_id || ''));
        if (!chibi) return null;
        const origPrice = Number(chibi.price_cash) || 0;
        const pct =
          origPrice > salePrice && salePrice > 0
            ? Math.min(99, Math.max(1, Math.round(((origPrice - salePrice) / origPrice) * 100)))
            : 0;
        return {
          key: `tft-${chibi.id}-${idx}`,
          game: 'tft',
          gameLabel: 'TFT Chibi',
          title: entry.custom_title || chibi.name,
          image: entry.custom_image || chibi.avatar_url || '/tft-icon.jpg',
          origPrice,
          salePrice: salePrice > 0 ? salePrice : origPrice,
          pct,
          useTimer,
          itemLive,
          soldOut: forceSoldOut || !chibi.in_stock || Number(chibi.stock_count || 0) <= 0,
          stockCount: Number(chibi.stock_count || 0),
          onClick: () => onSelectTft?.(chibi),
        };
      }
      return null;
    })
    .filter(Boolean);

  if (resolvedItems.length === 0) return null;

  const pad = (n) => String(n).padStart(2, '0');
  const total = resolvedItems.length;
  const startIdx = total > 0 ? activeIdx % total : 0;
  const displayPair =
    total <= 2
      ? resolvedItems
      : [resolvedItems[startIdx], resolvedItems[(startIdx + 1) % total]];

  // Compact right-of-slider vertical 2-card widget (matching reference img2 scale)
  if (compact) {
    return (
      <div
        onMouseEnter={() => setHoverPaused(true)}
        onMouseLeave={() => setHoverPaused(false)}
        className={`relative flex h-auto lg:h-[300px] flex-col justify-between overflow-hidden rounded-2xl border p-3 shadow-xl ${
          isUpcoming
            ? 'border-amber-400/40 bg-gradient-to-br from-[#14132a] via-[#101629] to-[#0b1120] shadow-amber-500/10'
            : 'border-rose-500/50 bg-gradient-to-br from-[#231024] via-[#15152b] to-[#0c1322] shadow-rose-500/15'
        }`}
      >
        {/* Compact Top Header Bar */}
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-slate-950 ${
                isUpcoming
                  ? 'bg-gradient-to-br from-amber-300 to-orange-500'
                  : 'bg-gradient-to-br from-rose-500 to-amber-400 animate-pulse'
              }`}
            >
              {isUpcoming ? (
                <Zap className="h-3.5 w-3.5 fill-current" />
              ) : (
                <Flame className="h-3.5 w-3.5 fill-current" />
              )}
            </span>
            <span className="font-display text-xs sm:text-sm font-black tracking-tight bg-gradient-to-r from-amber-300 to-orange-300 bg-clip-text text-transparent">
              Flash Sale
            </span>
          </div>

          {total > 2 && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setActiveIdx((i) => (i - 1 + total) % total)}
                className="flex h-6 w-6 items-center justify-center rounded-full border border-slate-700 bg-slate-900/90 text-slate-300 hover:border-amber-400/60 hover:text-white transition"
                aria-label="เลื่อนขึ้น"
              >
                <ArrowUp className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => setActiveIdx((i) => (i + 1) % total)}
                className="flex h-6 w-6 items-center justify-center rounded-full border border-slate-700 bg-slate-900/90 text-slate-300 hover:border-amber-400/60 hover:text-white transition"
                aria-label="เลื่อนลง"
              >
                <ArrowDown className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>

        {/* 2 Compact Horizontal Cards Stacked Vertically (exact img2 style) */}
        <div className="mt-2.5 flex flex-1 flex-col justify-center gap-2.5 overflow-hidden">
          {displayPair.map((it) => (
            <button
              key={it.key}
              type="button"
              onClick={it.onClick}
              className="group flex items-center gap-3 overflow-hidden rounded-xl border border-slate-800 bg-[#0b1020] p-2 text-left transition hover:border-amber-400/65 hover:bg-[#111830]"
            >
              {/* Small Square Thumbnail */}
              <div className="relative h-20 w-20 sm:h-[88px] sm:w-[88px] shrink-0 overflow-hidden rounded-lg bg-slate-900 border border-slate-800">
                <img
                  src={it.image}
                  alt={it.title}
                  className={`h-full w-full object-cover transition duration-300 group-hover:scale-105 ${
                    it.soldOut ? 'grayscale opacity-60' : ''
                  }`}
                />
                {it.itemLive && it.pct > 0 && (
                  <span className="absolute left-1 top-1 rounded bg-gradient-to-r from-rose-500 to-amber-500 px-1.5 py-0.5 text-[9px] font-black text-white shadow">
                    ลด {it.pct}%
                  </span>
                )}
              </div>

              {/* Compact Info Right Side */}
              <div className="flex min-w-0 flex-1 flex-col justify-between self-stretch py-0.5">
                <div className="space-y-1">
                  <div className="line-clamp-2 font-display text-sm sm:text-[15px] font-extrabold leading-tight text-white drop-shadow group-hover:text-amber-300 transition-colors">
                    {it.title}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {it.itemLive && it.pct > 0 && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-gradient-to-r from-rose-500/25 to-amber-500/25 border border-rose-400/45 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-200">
                        สินค้ากำลังลด {it.pct}%
                      </span>
                    )}
                    {it.useTimer && countdown && (
                      <span
                        className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-extrabold ${
                          it.itemLive && quotaExhausted
                            ? 'border-rose-500/45 bg-rose-500/20 text-rose-200'
                            : !it.itemLive
                            ? 'border-amber-400/40 bg-amber-400/10 text-amber-200'
                            : 'border-rose-500/45 bg-rose-500/20 text-rose-200 animate-pulse'
                        }`}
                      >
                        <Clock className="h-2.5 w-2.5" />
                        {it.itemLive && quotaExhausted
                          ? 'สินค้าหมดแล้ว'
                          : `${!it.itemLive ? 'ลดใน ' : 'เหลือ '}${countdown.d > 0 ? `${countdown.d}ว ` : ''}${pad(
                              countdown.h
                            )}:${pad(countdown.m)}:${pad(countdown.s)}`}
                      </span>
                    )}
                    {typeof it.stockCount === 'number' && (
                      <span className="text-[10px] font-bold text-emerald-300">
                        เหลือ {it.stockCount} ชิ้น
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-end justify-between gap-1 pt-1">
                  <div className="leading-tight">
                    {!it.itemLive ? (
                      <div className="font-display text-sm sm:text-base font-black text-amber-300">
                        {formatBaht(it.origPrice)}
                      </div>
                    ) : (
                      <div className="flex items-baseline gap-1.5">
                        {it.origPrice > it.salePrice && (
                          <span className="text-[10px] text-slate-500 line-through">
                            {formatBaht(it.origPrice)}
                          </span>
                        )}
                        <span className="font-display text-sm sm:text-base font-black text-amber-300">
                          {formatBaht(it.salePrice)}
                        </span>
                      </div>
                    )}
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-extrabold text-amber-300 group-hover:translate-x-0.5 transition">
                    ดูเลย
                    <ArrowRight className="h-3 w-3" />
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  return null;
}
