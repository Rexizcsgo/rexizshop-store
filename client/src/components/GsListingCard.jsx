import { Crown, Sparkles, Map, Gem, Image as ImageIcon } from 'lucide-react';
import { formatBaht, isInstallmentAllowed } from '../api.js';

export default function GsListingCard({ listing, minInstallmentPrice, flashSalePrice = null, onSelect }) {
  const isSold = listing.status === 'sold';
  const isReserved = listing.status === 'reserved';
  const isMutedCard = isSold || isReserved;
  const canInstallment = isInstallmentAllowed(listing, minInstallmentPrice);
  const hasValidFlashPrice =
    Number.isFinite(Number(flashSalePrice)) &&
    Number(flashSalePrice) > 0 &&
    Number(flashSalePrice) < Number(listing.price_cash || 0);
  const hasFlashDiscount = !isSold && hasValidFlashPrice;
  const soldAtFlashPrice = isSold && hasValidFlashPrice;

  const chars = listing.counts?.characters || {};
  const arena = listing.counts?.arena || {};
  const prestigeTotal = (chars.Exalted || 0) + (chars.Prestige || 0);
  const mythicChars = chars.Mythic;
  const mythicArenas = arena.Mythic;
  const diamonds = listing.counts?.diamonds;
  const cover = listing.images?.[0];

  return (
    <button
      type="button"
      onClick={() => onSelect(listing)}
      className={`group relative flex flex-col overflow-hidden rounded-2xl border text-left transition-all duration-200 ${
        isSold
          ? 'border-rose-500/35 bg-[#0c111d] hover:border-rose-400/60'
          : isReserved
            ? 'border-amber-400/35 bg-[#0d1322] hover:border-amber-400/70'
            : 'border-slate-800 bg-[#0e1526] hover:-translate-y-1 hover:border-cyan-500/60 hover:shadow-xl hover:shadow-cyan-950/40'
      }`}
    >
      {/* Portrait 4:5 Poster Frame */}
      <div className="relative aspect-[4/5] w-full overflow-hidden bg-[#070b13]">
        {cover ? (
          <img
            src={cover}
            alt={listing.title}
            loading="lazy"
            className={`h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03] ${
              isMutedCard ? 'grayscale opacity-65' : ''
            }`}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-slate-600">
            <ImageIcon className="h-10 w-10" />
            <span className="text-xs">ยังไม่มีรูปภาพ</span>
          </div>
        )}

        {/* Top Badges */}
        <div className="absolute left-2.5 top-2.5 flex flex-wrap items-center gap-1.5">
          <span className="rounded-lg bg-black/80 px-2.5 py-0.5 font-display text-xs font-bold text-amber-300 backdrop-blur-md border border-amber-400/40">
            {listing.code}
          </span>
          {listing.rank_label && (
            <span className="rounded-lg bg-black/80 px-2 py-0.5 text-[11px] font-semibold text-cyan-200 backdrop-blur-md border border-cyan-400/30">
              {listing.rank_label}
            </span>
          )}
        </div>

        {/* Status Pill Top Right — vibrant & larger */}
        <div className="absolute right-2.5 top-2.5">
          {listing.status === 'available' && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500 px-3 py-1 font-display text-xs sm:text-[13px] font-extrabold text-slate-950 shadow-lg shadow-emerald-500/40 ring-1 ring-emerald-200/70">
              <span className="h-2 w-2 rounded-full bg-slate-950" />
              พร้อมขาย
            </span>
          )}
          {isReserved && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-3 py-1 font-display text-xs sm:text-[13px] font-extrabold text-slate-950 shadow-lg shadow-amber-400/50 ring-1 ring-amber-100/80">
              <span className="h-2 w-2 rounded-full bg-slate-950" />
              กำลังผ่อน
            </span>
          )}
          {isSold && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-3 py-1 font-display text-xs sm:text-[13px] font-extrabold text-white shadow-lg shadow-rose-600/50 ring-1 ring-rose-300/70">
              <span className="h-2 w-2 rounded-full bg-white" />
              ขายแล้ว
            </span>
          )}
        </div>

        {/* Sold / Reserved Vibrant Stamp Overlay */}
        {isSold && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/35">
            <span className="-rotate-12 rounded-xl border-2 border-rose-500 bg-rose-950/90 px-5 py-2 font-display text-xl sm:text-2xl font-extrabold tracking-widest text-rose-300 shadow-xl shadow-rose-600/40">
              ขายแล้ว
            </span>
          </div>
        )}
        {isReserved && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/30">
            <span className="-rotate-12 rounded-xl border-2 border-amber-400 bg-amber-950/90 px-5 py-2 font-display text-xl sm:text-2xl font-extrabold tracking-wider text-amber-300 shadow-xl shadow-amber-500/40">
              กำลังผ่อน
            </span>
          </div>
        )}

        {/* Bottom gradient fade */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#0e1526] to-transparent" />
      </div>

      {/* Info Body */}
      <div className="flex flex-1 flex-col justify-between gap-2.5 p-3.5">
        <div>
          <h3 className="line-clamp-2 font-display text-sm font-bold leading-snug text-white group-hover:text-cyan-300 transition-colors">
            {listing.title}
          </h3>

          {/* Compact spec chips */}
          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold">
            {prestigeTotal > 0 && (
              <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-amber-300 border border-amber-500/30">
                <Crown className="h-3 w-3" /> {prestigeTotal} Prestige
              </span>
            )}
            {mythicChars !== null && mythicChars !== undefined && (
              <span className="inline-flex items-center gap-1 rounded-md bg-purple-500/15 px-1.5 py-0.5 text-purple-300 border border-purple-500/30">
                <Sparkles className="h-3 w-3" /> {mythicChars} Mythic
              </span>
            )}
            {mythicArenas !== null && mythicArenas !== undefined && mythicArenas > 0 && (
              <span className="inline-flex items-center gap-1 rounded-md bg-cyan-500/15 px-1.5 py-0.5 text-cyan-300 border border-cyan-500/30">
                <Map className="h-3 w-3" /> {mythicArenas} สนาม
              </span>
            )}
            {diamonds !== null && diamonds !== undefined && diamonds > 0 && (
              <span className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 px-1.5 py-0.5 text-sky-300 border border-sky-500/30">
                <Gem className="h-3 w-3" /> {diamonds.toLocaleString()}
              </span>
            )}
          </div>
        </div>

        {/* Price & Installment Footer */}
        <div className="space-y-2 border-t border-slate-800/80 pt-2.5">
          <div className="flex items-end justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-medium text-slate-400">
                <span>
                  {hasFlashDiscount
                    ? 'ราคา Flash Sale'
                    : soldAtFlashPrice
                      ? 'ราคาขาย (Flash Sale)'
                      : 'ราคาสด'}
                </span>
                {hasFlashDiscount && (
                  <span className="rounded-full bg-gradient-to-r from-rose-500 to-amber-500 px-1.5 py-0.5 text-[9px] font-black text-white">
                    สินค้ากำลังลด{' '}
                    {Math.min(
                      99,
                      Math.max(
                        1,
                        Math.round(
                          ((Number(listing.price_cash) - Number(flashSalePrice)) /
                            Number(listing.price_cash)) *
                            100
                        )
                      )
                    )}
                    %
                  </span>
                )}
              </div>
              {hasFlashDiscount || soldAtFlashPrice ? (
                <div className="flex items-baseline gap-1.5">
                  <span className="text-xs text-slate-500 line-through">
                    {formatBaht(listing.price_cash)}
                  </span>
                  <span
                    className={`font-display text-lg font-extrabold ${
                      soldAtFlashPrice ? 'text-slate-300' : 'text-amber-300'
                    }`}
                  >
                    {formatBaht(flashSalePrice)}
                  </span>
                </div>
              ) : (
                <div className="font-display text-lg font-extrabold text-white">
                  {formatBaht(listing.price_cash)}
                </div>
              )}
            </div>

            {!isSold &&
              (canInstallment ? (
                <span className="rounded-lg border border-amber-400/40 bg-amber-400/15 px-2 py-1 text-[11px] font-bold text-amber-300">
                  {listing.installment_down
                    ? `ผ่อนได้ ดาวน์ ${formatBaht(listing.installment_down)}`
                    : 'ผ่อนได้'}
                </span>
              ) : (
                <span className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2 py-1 text-[10px] font-semibold text-cyan-200">
                  สอบถามได้ถ้าต้องการผ่อน
                </span>
              ))}
          </div>

          {!isSold && (
            <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-2 py-1 text-center text-[10px] font-medium text-amber-200/90">
              &quot;ผ่อนไปเล่นไปได้&quot; หรือ &quot;ผ่อนครบรับไอดีได้&quot;
            </div>
          )}
        </div>
      </div>
    </button>
  );
}
