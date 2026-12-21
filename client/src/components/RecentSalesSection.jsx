import { useEffect, useState } from 'react';
import { ShoppingBag, CheckCircle2, Zap, Clock, PackagePlus, Calendar } from 'lucide-react';
import { api, formatBaht } from '../api.js';

function formatRelativeThai(iso) {
  if (!iso) return 'ล่าสุด';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return String(iso).slice(0, 10);
  const diffSec = Math.max(0, Math.floor((Date.now() - t) / 1000));
  if (diffSec < 60) return 'เมื่อสักครู่';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} นาทีที่แล้ว`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} ชม. ที่แล้ว`;
  const days = Math.floor(diffSec / 86400);
  if (days <= 30) return `${days} วันที่แล้ว`;
  return new Date(t).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
}

function formatThaiDateTime(iso) {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return String(iso).slice(0, 10);
  const d = new Date(t);
  const datePart = d.toLocaleDateString('th-TH', {
    day: 'numeric',
    month: 'short',
    year: '2-digit',
  });
  const timePart = d.toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${datePart} ${timePart} น.`;
}

function getGameBadgeClass(game) {
  if (game === 'tft') return 'border-cyan-500/35 bg-cyan-500/15 text-cyan-300';
  if (game === 'roblox') return 'border-indigo-500/35 bg-indigo-500/15 text-indigo-300';
  return 'border-amber-400/35 bg-amber-400/15 text-amber-300';
}

export default function RecentSalesSection() {
  const [sales, setSales] = useState([]);
  const [restocks, setRestocks] = useState([]);

  useEffect(() => {
    let mounted = true;
    Promise.all([
      api.getRecentSales().catch(() => ({ items: [] })),
      api.getRecentRestocks().catch(() => ({ items: [] })),
    ]).then(([salesRes, restockRes]) => {
      if (!mounted) return;
      setSales(Array.isArray(salesRes?.items) ? salesRes.items : []);
      setRestocks(Array.isArray(restockRes?.items) ? restockRes.items : []);
    });
    return () => {
      mounted = false;
    };
  }, []);

  if (sales.length === 0 && restocks.length === 0) return null;

  const hasBoth = sales.length > 0 && restocks.length > 0;

  return (
    <section className={hasBoth ? 'grid grid-cols-1 lg:grid-cols-2 gap-6 items-start' : 'space-y-4'}>
      {/* ================= LEFT: RECENT SALES ================= */}
      {sales.length > 0 && (
        <div className="space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300">
                <ShoppingBag className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-white flex items-center gap-2">
                  รายการสั่งซื้อล่าสุด
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    อัปเดตสด
                  </span>
                </h2>
                <p className="text-[11px] text-slate-400">
                  ยอดสั่งซื้อจริงจากลูกค้าในระบบ REXIZSHOP
                </p>
              </div>
            </div>
          </div>

          <div className={hasBoth ? 'space-y-2' : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5'}>
            {sales.slice(0, hasBoth ? 6 : 9).map((it) => (
              <div
                key={it.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-800/90 bg-[#0d1424]/90 px-3.5 py-2.5 transition hover:border-slate-700"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${getGameBadgeClass(it.game)}`}
                    >
                      {it.game_label}
                    </span>
                    {it.is_flash && (
                      <span className="inline-flex items-center gap-0.5 rounded-md bg-rose-500/20 border border-rose-500/40 px-1.5 py-0.5 text-[9px] font-extrabold text-rose-300">
                        <Zap className="h-2.5 w-2.5 fill-current" />
                        FLASH
                      </span>
                    )}
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-400 font-semibold">
                      <CheckCircle2 className="h-3 w-3" />
                      สำเร็จ
                    </span>
                  </div>
                  <div className="truncate font-display text-xs sm:text-sm font-bold text-white">
                    {it.title}
                  </div>
                  <div className="flex items-center gap-2 text-[10px] text-slate-400">
                    <span className="truncate">โดย {it.buyer}</span>
                    <span>•</span>
                    <span className="inline-flex items-center gap-0.5 shrink-0">
                      <Clock className="h-2.5 w-2.5" />
                      {formatRelativeThai(it.sold_at)}
                    </span>
                  </div>
                </div>

                <div className="shrink-0 text-right">
                  <div className="font-display text-xs sm:text-sm font-extrabold text-emerald-300">
                    {it.unit === 'point'
                      ? `${Number(it.price || 0).toLocaleString('th-TH')} บาท`
                      : formatBaht(it.price)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ================= RIGHT: RECENT RESTOCKS WITH DATE ================= */}
      {restocks.length > 0 && (
        <div className="space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-500/15 border border-cyan-500/35 text-cyan-300">
                <PackagePlus className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-white flex items-center gap-2">
                  อัปเดตเติมสต็อกล่าสุด
                  <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/15 border border-cyan-500/35 px-2 py-0.5 text-[10px] font-bold text-cyan-300">
                    ของเข้าใหม่
                  </span>
                </h2>
                <p className="text-[11px] text-slate-400">
                  รายการไอดีและสต็อกที่เพิ่งเติมเข้าหน้าร้านพร้อมวันที่
                </p>
              </div>
            </div>
          </div>

          <div className={hasBoth ? 'space-y-2' : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5'}>
            {restocks.slice(0, hasBoth ? 6 : 9).map((it) => (
              <div
                key={it.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-800/90 bg-[#0d1424]/90 px-3.5 py-2.5 transition hover:border-cyan-500/40"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${getGameBadgeClass(it.game)}`}
                    >
                      {it.game_label}
                    </span>
                    <span className="inline-flex items-center gap-0.5 rounded-md border border-cyan-500/35 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] font-bold text-cyan-200">
                      +{Number(it.qty || 1).toLocaleString('th-TH')} ไอดี
                    </span>
                  </div>
                  <div className="truncate font-display text-xs sm:text-sm font-bold text-white">
                    {it.title}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
                    <span className="inline-flex items-center gap-1 text-cyan-300/90 font-medium">
                      <Calendar className="h-2.5 w-2.5" />
                      {formatThaiDateTime(it.restocked_at)}
                    </span>
                    <span>•</span>
                    <span className="inline-flex items-center gap-0.5 shrink-0">
                      <Clock className="h-2.5 w-2.5" />
                      {formatRelativeThai(it.restocked_at)}
                    </span>
                  </div>
                </div>

                {Number(it.price || 0) > 0 && (
                  <div className="shrink-0 text-right">
                    <div className="font-display text-xs sm:text-sm font-extrabold text-amber-300">
                      {formatBaht(it.price)}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
