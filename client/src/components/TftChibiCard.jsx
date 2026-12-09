import { formatBaht } from '../api.js';

export default function TftChibiCard({ chibi, onSelect }) {
  const inStock = Boolean(chibi.in_stock);

  return (
    <button
      type="button"
      onClick={() => onSelect(chibi)}
      className={`group relative flex flex-col overflow-hidden rounded-2xl border text-left transition-all duration-200 ${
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
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/95 px-2 py-0.5 text-[10px] font-bold text-slate-950 shadow">
              <span className="h-1.5 w-1.5 rounded-full bg-slate-950" />
              มีของ
            </span>
          ) : (
            <span className="rounded-full bg-slate-800/90 px-2 py-0.5 text-[10px] font-bold text-slate-300 border border-slate-700">
              หมด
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
      <div className="flex flex-1 flex-col justify-between gap-1.5 p-2.5 sm:p-3">
        <div className="line-clamp-2 font-display text-xs sm:text-[13px] font-bold leading-snug text-white group-hover:text-amber-300 transition-colors">
          {chibi.name}
        </div>

        <div className="flex items-center justify-between gap-1 pt-1 border-t border-slate-800/80">
          {inStock && chibi.price_cash ? (
            <span className="font-display text-sm font-extrabold text-cyan-300">
              {formatBaht(chibi.price_cash)}
            </span>
          ) : (
            <span className="text-[11px] font-medium text-slate-400">
              {inStock ? 'สอบถามราคา' : 'สินค้าหมด'}
            </span>
          )}
          {inStock && chibi.installment_text && (
            <span className="truncate max-w-[90px] rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
              ผ่อนได้
            </span>
          )}
        </div>
      </div>
    </button>
  );
}
