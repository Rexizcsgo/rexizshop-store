import { ShoppingCart } from 'lucide-react';
import { formatPoints } from '../api.js';

export default function TftChibiCard({ chibi, flashSalePrice = null, onSelect }) {
  const stockCount = Number(chibi.stock_count || 0);
  const inStock = Boolean(chibi.in_stock) && stockCount > 0;
  const origPrice = Number(chibi.price_cash || 0);
  const activeSalePrice = chibi.is_flash_random
    ? chibi.flash_is_live
      ? Number(chibi.flash_sale_price || 0)
      : null
    : Number(flashSalePrice || 0) || null;
  const hasDiscount = Boolean(
    inStock && activeSalePrice && origPrice > activeSalePrice && activeSalePrice > 0
  );
  const discountPct = hasDiscount
    ? Math.min(99, Math.max(1, Math.round(((origPrice - activeSalePrice) / origPrice) * 100)))
    : 0;
  const canInstantBuy = inStock && (hasDiscount ? activeSalePrice : origPrice) > 0;

  return (
    <button
      type="button"
      onClick={() => onSelect(chibi)}
      className={`group relative flex h-full w-full flex-col overflow-hidden rounded-2xl border text-left transition-all duration-200 ${
        inStock
          ? 'border-amber-500/35 bg-[#0e1526] hover:-translate-y-1 hover:border-amber-400 hover:shadow-lg hover:shadow-amber-500/15'
          : 'border-slate-800/80 bg-[#0b101b]/70 opacity-55 grayscale hover:opacity-80'
      }`}
    >
      {/* Square Official Riot Avatar */}
      <div className="relative aspect-square w-full overflow-hidden bg-[#070b13]">
        <img
          src={chibi.avatar_url}
          alt={chibi.name}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />

        {/* Stock pill */}
        <div className="absolute right-2 top-2">
          {inStock ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/95 px-2.5 py-0.5 text-[10px] font-extrabold text-slate-950 shadow">
              <span className="h-1.5 w-1.5 rounded-full bg-slate-950" />
              พร้อมขาย
            </span>
          ) : (
            <span className="rounded-full bg-slate-800/90 px-2 py-0.5 text-[10px] font-bold text-slate-300 border border-slate-700">
              สินค้าหมด
            </span>
          )}
        </div>

        {/* Mythic tag */}
        <div className="absolute left-2 top-2">
          <span className="rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 backdrop-blur-sm border border-amber-400/30">
            Mythic
          </span>
        </div>
      </div>

      {/* Body */}
      <div className="flex flex-1 flex-col justify-between gap-2 p-2.5 sm:p-3">
        <div className="min-h-[2.4rem] line-clamp-2 font-display text-xs sm:text-[13px] font-bold leading-snug text-white group-hover:text-amber-300 transition-colors">
          {chibi.name}
        </div>

        <div className="mt-auto space-y-2 pt-1.5 border-t border-slate-800/80">
          {hasDiscount && (
            <div className="inline-block rounded-full bg-gradient-to-r from-rose-500 to-amber-500 px-2 py-0.5 text-[9px] font-black text-white shadow">
              สินค้ากำลังลด {discountPct}%
            </div>
          )}
          <div className="flex items-center justify-between gap-1">
            {inStock && origPrice > 0 ? (
              hasDiscount ? (
                <div className="flex items-baseline gap-1">
                  <span className="text-[10px] text-slate-500 line-through">
                    {formatPoints(origPrice)}
                  </span>
                  <span className="font-display text-sm font-extrabold text-amber-300">
                    {formatPoints(activeSalePrice)}
                  </span>
                </div>
              ) : (
                <span className="font-display text-sm font-extrabold text-cyan-300">
                  {formatPoints(origPrice)}
                </span>
              )
            ) : (
              <span className="text-[11px] font-medium text-slate-400">
                {inStock ? 'สอบถามราคา' : 'สินค้าหมด'}
              </span>
            )}
            {!chibi.is_flash_random && (
              <span
                className={`text-[10px] font-semibold ${
                  inStock ? 'text-emerald-300' : 'text-slate-500'
                }`}
              >
                เหลือ {stockCount} ชิ้น
              </span>
            )}
          </div>

          {canInstantBuy && (
            <div className="flex items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 py-1.5 font-display text-[11px] font-extrabold text-slate-950 shadow-sm shadow-emerald-500/20 group-hover:brightness-110 transition">
              <ShoppingCart className="h-3.5 w-3.5" />
              ซื้อทันที
            </div>
          )}
        </div>
      </div>
    </button>
  );
}
