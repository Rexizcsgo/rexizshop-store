import { X, MessageCircle, Sparkles, CheckCircle2, Ban } from 'lucide-react';
import { formatBaht } from '../api.js';

export default function TftDetailModal({ chibi, onClose, onContact }) {
  if (!chibi) return null;
  const inStock = Boolean(chibi.in_stock);

  const handleBuy = () => {
    const pricePart = chibi.price_cash ? ` ราคา ${formatBaht(chibi.price_cash)}` : '';
    const notePart = chibi.note ? ` (${chibi.note})` : '';
    onContact(`สนใจ TFT Mythic Chibi: ${chibi.name}${pricePart}${notePart}`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0d1321] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative aspect-square w-full bg-[#070b13]">
          <img
            src={chibi.avatar_url}
            alt={chibi.name}
            className={`h-full w-full object-cover ${!inStock ? 'grayscale opacity-65' : ''}`}
          />
          <button
            type="button"
            onClick={onClose}
            className="absolute right-3 top-3 rounded-full bg-black/70 p-2 text-slate-200 backdrop-blur hover:bg-black"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-lg bg-black/75 px-2.5 py-1 text-xs font-bold text-amber-300 border border-amber-400/35">
            <Sparkles className="h-3.5 w-3.5" /> TFT Mythic Chibi
          </div>
        </div>

        <div className="space-y-4 p-5">
          <div>
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-display text-lg font-bold text-white">{chibi.name}</h3>
              {inStock ? (
                <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-1 text-xs font-bold text-emerald-300 border border-emerald-500/40">
                  <CheckCircle2 className="h-3.5 w-3.5" /> มีของ
                </span>
              ) : (
                <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-400 border border-slate-700">
                  <Ban className="h-3.5 w-3.5" /> หมด
                </span>
              )}
            </div>

            {chibi.price_cash && (
              <div className="mt-2 font-display text-2xl font-extrabold text-cyan-300">
                {formatBaht(chibi.price_cash)}
              </div>
            )}
          </div>

          {chibi.installment_text && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
              <strong>เงื่อนไขผ่อน:</strong> {chibi.installment_text}
            </div>
          )}

          {chibi.note && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5 text-xs text-slate-300">
              <strong>รายละเอียดเพิ่มเติม:</strong> {chibi.note}
            </div>
          )}

          <button
            type="button"
            disabled={!inStock}
            onClick={handleBuy}
            className={`flex w-full items-center justify-center gap-2 rounded-xl py-3.5 font-display text-sm font-bold transition ${
              inStock
                ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-lg shadow-cyan-500/25 hover:brightness-110'
                : 'cursor-not-allowed bg-slate-800 text-slate-500'
            }`}
          >
            <MessageCircle className="h-5 w-5" />
            {inStock ? 'ติดต่อซื้อจิบิตัวนี้' : 'สินค้าหมดชั่วคราว'}
          </button>
        </div>
      </div>
    </div>
  );
}
