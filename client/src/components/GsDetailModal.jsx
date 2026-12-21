import { useEffect, useState } from 'react';
import {
  X,
  ZoomIn,
  MessageCircle,
  Crown,
  Sparkles,
  Shield,
  Gem,
  Calendar,
  Search,
  CheckCircle2,
  Ban,
  Map,
} from 'lucide-react';
import { formatBaht, isInstallmentAllowed } from '../api.js';
import { getFlashSaleDisplayPrice, getFlashSaleEntryPrice } from './FlashSaleSection.jsx';
import LightboxModal from './LightboxModal.jsx';

function getItemRarity(item) {
  const g = String(item?.group || item?.tier || '').toLowerCase();
  const t = String(item?.tier || '').toLowerCase();
  if (g === 'exalted' || t === 'exalted') return 'Exalted';
  if (g === 'prestige' || t === 'prestige') return 'Prestige';
  if (g === 'mythic' || t === 'mythic') return 'Mythic';
  if (g === 'heroic' || t === 'heroic') return 'Heroic';
  if (g === 'legendary' || t === 'legendary') return 'Legendary';
  if (g === 'rare' || t === 'rare') return 'Rare';
  return 'Unknown';
}

const RARITY_ORDER = {
  Exalted: 0,
  Prestige: 0,
  Mythic: 1,
  Heroic: 2,
  Legendary: 3,
  Rare: 4,
  Unknown: 5,
};

function sortByRarityThenAZ(items) {
  return [...items].sort((a, b) => {
    const ra = RARITY_ORDER[getItemRarity(a)] ?? 9;
    const rb = RARITY_ORDER[getItemRarity(b)] ?? 9;
    if (ra !== rb) return ra - rb;
    return String(a?.name || '').localeCompare(String(b?.name || ''), 'en', {
      sensitivity: 'base',
    });
  });
}

function getRarityBadgeClass(item) {
  const r = getItemRarity(item);
  if (r === 'Exalted' || r === 'Prestige') {
    return 'border-amber-500/45 bg-amber-500/15 text-amber-200';
  }
  if (r === 'Mythic') {
    return 'border-purple-500/45 bg-purple-500/15 text-purple-200';
  }
  if (r === 'Heroic') {
    return 'border-blue-500/45 bg-blue-500/15 text-blue-300';
  }
  if (r === 'Legendary') {
    return 'border-red-500/45 bg-red-500/15 text-red-300';
  }
  return 'border-slate-700 bg-slate-800/70 text-slate-300';
}

export default function GsDetailModal({
  listing,
  minInstallmentPrice,
  flashSaleConfigRaw = '',
  onClose,
  onContact,
}) {
  const [activeImgIdx, setActiveImgIdx] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [itemTab, setItemTab] = useState('chibi'); // chibi | arena
  const [itemFilter, setItemFilter] = useState('');

  const ownedItems = listing?.owned_items || [];
  const chibiItems = sortByRarityThenAZ(ownedItems.filter((it) => it.kind !== 'arena'));
  const arenaItems = sortByRarityThenAZ(ownedItems.filter((it) => it.kind === 'arena'));

  useEffect(() => {
    setActiveImgIdx(0);
    setItemFilter('');
    setItemTab(chibiItems.length > 0 || arenaItems.length === 0 ? 'chibi' : 'arena');
  }, [listing?.id]);

  if (!listing) return null;

  const isSold = listing.status === 'sold';
  const isReserved = listing.status === 'reserved';
  const isRoblox = listing.game === 'roblox';
  const canInstallment = !isRoblox && isInstallmentAllowed(listing, minInstallmentPrice);
  const flashPrice = isSold
    ? getFlashSaleEntryPrice(
        flashSaleConfigRaw,
        isRoblox ? 'roblox' : 'golden_spatula',
        listing.code
      )
    : getFlashSaleDisplayPrice(
        flashSaleConfigRaw,
        isRoblox ? 'roblox' : 'golden_spatula',
        listing.code
      );
  const isFlashDiscount = Boolean(flashPrice && flashPrice < Number(listing.price_cash || 0));
  const displayPrice = isFlashDiscount ? flashPrice : listing.price_cash;

  const images = listing.images || [];
  const chars = listing.counts?.characters || {};
  const arena = listing.counts?.arena || {};
  const prestigeTotal = (chars.Exalted || 0) + (chars.Prestige || 0);

  const activeList = itemTab === 'arena' ? arenaItems : chibiItems;
  const filteredItems = itemFilter.trim()
    ? activeList.filter((it) =>
        String(it.name || '')
          .toLowerCase()
          .includes(itemFilter.trim().toLowerCase())
      )
    : activeList;

  const handleBuyClick = () => {
    const mode = canInstallment ? 'ซื้อสด / สอบถามผ่อน' : 'ซื้อสด';
    const gameTitle = isRoblox ? 'Roblox' : 'Golden Spatula';
    const flashNote = isFlashDiscount ? ' [FLASH SALE]' : '';
    const text = `สนใจไอดี ${gameTitle} [${listing.code}] ${listing.title}${flashNote}\nราคาสด: ${formatBaht(
      displayPrice
    )} (${mode})`;
    onContact(text);
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4 backdrop-blur-sm"
        onClick={onClose}
      >
        <div
          className="relative flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0c1220] shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-800 px-4 sm:px-6 py-3.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="shrink-0 rounded-lg bg-amber-400/15 px-2.5 py-1 font-display text-xs font-bold text-amber-300 border border-amber-400/30">
                {listing.code}
              </span>
              <h2 className="truncate font-display text-base sm:text-lg font-bold text-white">
                {listing.title}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Left: Poster Gallery */}
              <div className="lg:col-span-5 space-y-3">
                <div
                  onClick={() => images.length && setLightboxOpen(true)}
                  className={`group relative aspect-[4/5] w-full overflow-hidden rounded-xl border border-slate-800 bg-[#070b13] ${
                    images.length ? 'cursor-zoom-in' : ''
                  }`}
                >
                  {images[activeImgIdx] ? (
                    <>
                      <img
                        src={images[activeImgIdx]}
                        alt={listing.title}
                        className="h-full w-full object-contain"
                      />
                      <div className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-lg bg-black/75 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md border border-slate-700 group-hover:border-cyan-400/60">
                        <ZoomIn className="h-3.5 w-3.5 text-cyan-400" />
                        กดเพื่อขยายดูชัดๆ
                      </div>
                    </>
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-slate-500">
                      ไม่มีรูปภาพ
                    </div>
                  )}
                </div>

                {images.length > 1 && (
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {images.map((src, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setActiveImgIdx(idx)}
                        className={`h-16 w-14 shrink-0 overflow-hidden rounded-lg border-2 transition ${
                          idx === activeImgIdx
                            ? 'border-cyan-400'
                            : 'border-slate-800 opacity-60 hover:opacity-100'
                        }`}
                      >
                        <img src={src} alt="" className="h-full w-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Right: Pricing, Specs, Owned Items */}
              <div className="lg:col-span-7 space-y-5">
                {/* Status + Pricing Box */}
                <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                        <span>{isFlashDiscount ? 'ราคา Flash Sale พิเศษ' : 'ราคาซื้อสด'}</span>
                        {isFlashDiscount && Number(listing.price_cash) > Number(displayPrice) && (
                          <span className="rounded-full bg-gradient-to-r from-rose-500 to-amber-500 px-2.5 py-0.5 text-[10px] font-black text-white shadow">
                            สินค้ากำลังลด{' '}
                            {Math.min(
                              99,
                              Math.max(
                                1,
                                Math.round(
                                  ((Number(listing.price_cash) - Number(displayPrice)) /
                                    Number(listing.price_cash)) *
                                    100
                                )
                              )
                            )}
                            %
                          </span>
                        )}
                      </div>
                      <div className="flex items-baseline gap-2">
                        {isFlashDiscount && (
                          <span className="text-sm text-slate-500 line-through">
                            {formatBaht(listing.price_cash)}
                          </span>
                        )}
                        <div
                          className={`font-display text-3xl font-extrabold ${
                            isFlashDiscount ? 'text-amber-300' : 'text-white'
                          }`}
                        >
                          {formatBaht(displayPrice)}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {listing.status === 'available' && (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500 px-3.5 py-1.5 font-display text-sm font-extrabold text-slate-950 shadow-lg shadow-emerald-500/35">
                          <CheckCircle2 className="h-4 w-4" /> พร้อมขาย
                        </span>
                      )}
                      {isReserved && (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-3.5 py-1.5 font-display text-sm font-extrabold text-slate-950 shadow-lg shadow-amber-400/40">
                          กำลังผ่อน
                        </span>
                      )}
                      {isSold && (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-3.5 py-1.5 font-display text-sm font-extrabold text-white shadow-lg shadow-rose-600/40">
                          <Ban className="h-4 w-4" /> ขายแล้ว
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Installment Block (Golden Spatula only) */}
                  {!isRoblox && (canInstallment ? (
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs space-y-1.5">
                      <div className="font-display text-sm font-bold text-amber-300">
                        รองรับการผ่อนชำระ (ทำสัญญาออนไลน์กับ REXIZSHOP)
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-amber-100">
                        {listing.installment_down != null && (
                          <span>
                            ดาวน์: <strong>{formatBaht(listing.installment_down)}</strong>
                          </span>
                        )}
                        {listing.installment_months != null && (
                          <span>
                            ผ่อน: <strong>{listing.installment_months} เดือน</strong>
                          </span>
                        )}
                        {listing.installment_monthly != null && (
                          <span>
                            เดือนละ: <strong>{formatBaht(listing.installment_monthly)}</strong>
                          </span>
                        )}
                        {listing.installment_interest != null && (
                          <span>
                            ดอกเบี้ยเดือนละ:{' '}
                            <strong>{formatBaht(listing.installment_interest)}</strong>
                          </span>
                        )}
                      </div>
                      <div className="text-amber-200/90 font-medium">
                        • สามารถยื่นระยะเวลาผ่อนได้ ดาวน์ขั้นต่ำ 30% ของราคาป้าย
                      </div>
                      <div className="text-cyan-200/95 font-semibold">
                        • &quot;ผ่อนไปเล่นไปได้&quot; หรือ &quot;ผ่อนครบรับไอดีได้&quot;
                      </div>
                      {listing.installment_note && (
                        <div className="text-amber-200/80">{listing.installment_note}</div>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/10 px-3.5 py-2.5 text-xs text-cyan-100 space-y-1">
                      <div className="font-semibold text-cyan-200">
                        สอบถามได้ถ้าต้องการผ่อน
                      </div>
                      <div className="text-amber-200/90">
                        • &quot;ผ่อนไปเล่นไปได้&quot; หรือ &quot;ผ่อนครบรับไอดีได้&quot;
                      </div>
                    </div>
                  ))}

                  {/* CTA Button */}
                  <button
                    type="button"
                    disabled={isSold}
                    onClick={handleBuyClick}
                    className={`flex w-full items-center justify-center gap-2 rounded-xl py-3.5 font-display text-sm font-bold transition ${
                      isSold
                        ? 'cursor-not-allowed bg-slate-800 text-slate-500'
                        : 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-lg shadow-cyan-500/25 hover:brightness-110'
                    }`}
                  >
                    <MessageCircle className="h-5 w-5" />
                    {isSold ? 'รายการนี้ขายแล้ว' : 'ติดต่อซื้อ / สอบถามไอดีนี้'}
                  </button>
                </div>

                {/* Rank & Bind Info */}
                {(listing.rank_label || listing.bind_status) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {listing.rank_label && (
                      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                        <div className="text-[11px] text-slate-400">แรงค์ปัจจุบัน</div>
                        <div className="mt-0.5 font-display text-sm font-bold text-cyan-300">
                          {listing.rank_label}
                        </div>
                      </div>
                    )}
                    {listing.bind_status && (
                      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                        <div className="flex items-center gap-1 text-[11px] text-slate-400">
                          <Shield className="h-3.5 w-3.5 text-emerald-400" />
                          สถานะการผูกไอดี
                        </div>
                        <div className="mt-0.5 text-sm font-semibold text-emerald-300">
                          {listing.bind_status}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Parsed Counts Grid */}
                <div className="space-y-2">
                  <h4 className="pl-2 font-display text-xs font-bold uppercase tracking-wider text-slate-400">
                    ข้อมูลในไอดี (จากระบบสแกน)
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {prestigeTotal > 0 && (
                      <StatBox
                        icon={Crown}
                        color="text-amber-300"
                        label="Prestige"
                        value={prestigeTotal}
                      />
                    )}
                    {chars.Mythic != null && (
                      <StatBox
                        icon={Sparkles}
                        color="text-purple-300"
                        label="Mythic จิบิ"
                        value={chars.Mythic}
                      />
                    )}
                    {chars.Heroic != null && (
                      <StatBox color="text-blue-400" label="Heroic จิบิ" value={chars.Heroic} />
                    )}
                    {chars.Legendary != null && (
                      <StatBox
                        color="text-red-400"
                        label="Legendary จิบิ"
                        value={chars.Legendary}
                      />
                    )}
                    {arena.Mythic != null && (
                      <StatBox color="text-purple-300" label="สนาม Mythic" value={arena.Mythic} />
                    )}
                    {arena.Heroic != null && (
                      <StatBox color="text-blue-400" label="สนาม Heroic" value={arena.Heroic} />
                    )}
                    {arena.Legendary != null && (
                      <StatBox
                        color="text-red-400"
                        label="สนาม Legendary"
                        value={arena.Legendary}
                      />
                    )}
                    {listing.counts?.diamonds != null && (
                      <StatBox
                        icon={Gem}
                        color="text-sky-300"
                        label="หินกาชา"
                        value={listing.counts.diamonds.toLocaleString()}
                      />
                    )}
                    {listing.counts?.rp != null && (
                      <StatBox
                        color="text-emerald-300"
                        label="RP"
                        value={listing.counts.rp.toLocaleString()}
                      />
                    )}
                    {listing.counts?.weekly_days != null && listing.counts.weekly_days > 0 && (
                      <StatBox
                        icon={Calendar}
                        color="text-cyan-200"
                        label="บัตรรายสัปดาห์"
                        value={`${listing.counts.weekly_days} วัน`}
                      />
                    )}
                  </div>
                </div>

                {/* Extra description */}
                {listing.description && (
                  <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3.5 text-sm leading-relaxed text-slate-300 whitespace-pre-wrap">
                    {listing.description}
                  </div>
                )}

                {/* Owned Chibis & Arenas separated by Tabs (Rarity -> A-Z) */}
                {ownedItems.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {/* Chibi / Arena Tabs */}
                      <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950 p-1">
                        <button
                          type="button"
                          onClick={() => setItemTab('chibi')}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                            itemTab === 'chibi'
                              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                              : 'text-slate-400 hover:text-slate-200 border border-transparent'
                          }`}
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          จิบิ ({chibiItems.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setItemTab('arena')}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                            itemTab === 'arena'
                              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                              : 'text-slate-400 hover:text-slate-200 border border-transparent'
                          }`}
                        >
                          <Map className="h-3.5 w-3.5" />
                          สนาม ({arenaItems.length})
                        </button>
                      </div>

                      <div className="relative w-full sm:w-56">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                        <input
                          type="text"
                          value={itemFilter}
                          onChange={(e) => setItemFilter(e.target.value)}
                          placeholder={
                            itemTab === 'arena' ? 'ค้นหาชื่อสนาม...' : 'ค้นหาชื่อจิบิ...'
                          }
                          className="w-full rounded-lg border border-slate-700 bg-slate-900 py-1.5 pl-8 pr-2.5 text-xs text-slate-200 placeholder-slate-500 outline-none focus:border-cyan-500"
                        />
                      </div>
                    </div>

                    {/* Rarity color legend */}
                    <div className="pl-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-semibold text-slate-400">
                      <span className="inline-flex items-center gap-1 text-amber-300">
                        <span className="h-2 w-2 rounded-full bg-amber-400" /> Exalted / Prestige
                      </span>
                      <span className="inline-flex items-center gap-1 text-purple-300">
                        <span className="h-2 w-2 rounded-full bg-purple-400" /> Mythic
                      </span>
                      <span className="inline-flex items-center gap-1 text-blue-300">
                        <span className="h-2 w-2 rounded-full bg-blue-400" /> Heroic
                      </span>
                      <span className="inline-flex items-center gap-1 text-red-300">
                        <span className="h-2 w-2 rounded-full bg-red-400" /> Legendary
                      </span>
                      <span className="text-slate-500">• เรียงตามความแรร์ &gt; A-Z</span>
                    </div>

                    <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-800 bg-[#080c14] p-2.5 flex flex-wrap gap-1.5">
                      {filteredItems.map((it, idx) => (
                        <span
                          key={idx}
                          className={`rounded-md border px-2 py-1 text-[11px] font-medium ${getRarityBadgeClass(
                            it
                          )}`}
                        >
                          {it.name}
                        </span>
                      ))}
                      {!filteredItems.length && (
                        <div className="w-full py-4 text-center text-xs text-slate-500">
                          {activeList.length === 0
                            ? itemTab === 'arena'
                              ? 'ไม่มีรายการสนามในข้อมูลสแกนของไอดีนี้'
                              : 'ไม่มีรายการจิบิในข้อมูลสแกนของไอดีนี้'
                            : 'ไม่พบชื่อที่ค้นหาในหมวดนี้'}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {lightboxOpen && (
        <LightboxModal
          images={images}
          startIndex={activeImgIdx}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </>
  );
}

function StatBox({ icon: Icon, color = 'text-white', label, value }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2">
      <div className="flex items-center gap-1 text-[11px] text-slate-400">
        {Icon && <Icon className={`h-3 w-3 ${color}`} />}
        <span>{label}</span>
      </div>
      <div className={`mt-0.5 font-display text-base font-bold ${color}`}>{value}</div>
    </div>
  );
}
