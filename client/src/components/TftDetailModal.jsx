import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  X,
  MessageCircle,
  Sparkles,
  CheckCircle2,
  Ban,
  ShoppingCart,
  Check,
  Loader2,
  AlertCircle,
  Wallet,
  BookOpen,
  History,
  Info,
  Zap,
  Clock,
} from 'lucide-react';
import { api, formatPoints } from '../api.js';
import {
  getActiveFlashSalePrice,
  parseFlashSaleConfig,
  getFlashSalePhase,
  getCountdownParts,
  getFlashSaleScheduleText,
} from './FlashSaleSection.jsx';

export default function TftDetailModal({
  chibi,
  user,
  customerInfoText = '',
  flashSaleConfigRaw = '',
  onClose,
  onContact,
  onRequireAuth,
  onOpenGuide,
  onPurchased,
}) {
  const [confirming, setConfirming] = useState(false);
  const [buying, setBuying] = useState(false);
  const [error, setError] = useState('');
  const [insufficient, setInsufficient] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const showFlashTimer = Boolean(chibi?.is_flash_random && chibi?.use_timer && flashSaleConfigRaw);

  useEffect(() => {
    setConfirming(false);
    setBuying(false);
    setError('');
    setInsufficient(false);
    setReceipt(null);
  }, [chibi?.id]);

  useEffect(() => {
    if (!showFlashTimer) return;
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [showFlashTimer]);

  if (!chibi) return null;

  const fsCfg = showFlashTimer ? parseFlashSaleConfig(flashSaleConfigRaw) : null;
  const fsPhaseInfo = fsCfg ? getFlashSalePhase(fsCfg, nowMs) : null;
  const fsCountdown =
    fsPhaseInfo && fsPhaseInfo.targetMs ? getCountdownParts(fsPhaseInfo.targetMs, nowMs) : null;
  const fsIsLiveNow = showFlashTimer
    ? fsPhaseInfo?.phase === 'active'
    : Boolean(chibi.flash_is_live);

  const stockCount = Number(chibi.stock_count || 0);
  const inStock = Boolean(chibi.in_stock) && stockCount > 0;
  const origPrice = Number(chibi.price_cash || 0);
  const flashPrice = chibi.is_flash_random
    ? fsIsLiveNow
      ? Number(chibi.flash_sale_price || 0)
      : null
    : getActiveFlashSalePrice(flashSaleConfigRaw, 'tft', chibi.id);
  const isFlashDiscount = Boolean(flashPrice && (origPrice <= 0 || flashPrice < origPrice));
  const price = isFlashDiscount ? flashPrice : origPrice;
  const canInstantBuy = inStock && price > 0;

  const handleContact = () => {
    const pricePart = price > 0 ? ` ราคา ${formatPoints(price)}` : '';
    const notePart = chibi.note ? ` (${chibi.note})` : '';
    onContact(`สนใจ TFT Mythic Chibi: ${chibi.name}${pricePart}${notePart}`);
  };

  const handleStartBuy = () => {
    setError('');
    setInsufficient(false);
    if (!user) {
      onRequireAuth?.();
      return;
    }
    if (Number(user.points || 0) < price) {
      setInsufficient(true);
      setError(
        `บาทไม่เพียงพอ (ต้องใช้ ${formatPoints(price)} แต่คุณมียอดคงเหลือ ${formatPoints(user.points || 0)})`
      );
      return;
    }
    setConfirming(true);
  };

  const handleConfirmBuy = async () => {
    setBuying(true);
    setError('');
    setInsufficient(false);
    try {
      const res = chibi.is_flash_random
        ? await api.buyFlashSaleItem(chibi.flash_item_id)
        : await api.buyTftChibi(chibi.id);
      setReceipt(res);
      setConfirming(false);
      onPurchased?.(res);
    } catch (err) {
      setError(err.message || 'ทำรายการสั่งซื้อไม่สำเร็จ');
      if (String(err.message || '').includes('บาทไม่เพียงพอ')) {
        setInsufficient(true);
      }
      setConfirming(false);
    } finally {
      setBuying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-700/80 bg-[#0d1321] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="grid grid-cols-1 md:grid-cols-12">
          {/* Left Column: Artwork */}
          <div className="relative md:col-span-6 bg-[#070b13] flex flex-col justify-between border-b md:border-b-0 md:border-r border-slate-800">
            <div className="relative aspect-[4/3] md:aspect-auto md:h-full min-h-[240px] w-full overflow-hidden">
              <img
                src={chibi.avatar_url}
                alt={chibi.name}
                className={`h-full w-full object-cover ${!inStock && !receipt ? 'grayscale opacity-65' : ''}`}
              />
              <div className="absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-lg bg-black/75 px-2.5 py-1 text-xs font-bold text-amber-300 border border-amber-400/35 backdrop-blur">
                  <Sparkles className="h-3.5 w-3.5" /> TFT Mythic Chibi
                </span>
                {isFlashDiscount && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-rose-500 to-amber-500 px-2.5 py-1 text-xs font-black text-white shadow">
                    <Zap className="h-3.5 w-3.5 fill-current" /> FLASH SALE
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="md:hidden absolute right-3 top-3 rounded-full bg-black/70 p-2 text-slate-200 backdrop-blur hover:bg-black"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Right Column: Info & Buy */}
          <div className="md:col-span-6 space-y-4 p-5 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    {inStock ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300 border border-emerald-500/40">
                        <CheckCircle2 className="h-3.5 w-3.5" />{' '}
                        {chibi.is_flash_random ? 'พร้อมส่ง' : `พร้อมส่ง • เหลือ ${stockCount} ชิ้น`}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-bold text-slate-400 border border-slate-700">
                        <Ban className="h-3.5 w-3.5" />{' '}
                        {chibi.is_flash_random ? 'หมดชั่วคราว' : 'เหลือ 0 ชิ้น'}
                      </span>
                    )}
                  </div>
                  <h3 className="font-display text-lg sm:text-xl font-extrabold text-white leading-snug">
                    {chibi.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="hidden md:inline-flex shrink-0 rounded-full bg-slate-800/80 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {receipt ? (
                /* ================= PURCHASE RECEIPT VIEW ================= */
                <div className="space-y-4">
                  <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3.5">
                    <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-400" />
                    <div>
                      <div className="font-display text-sm font-extrabold text-emerald-300">
                        สั่งซื้อสำเร็จ! ส่งข้อมูลไปยังประวัติการสั่งซื้อแล้ว
                      </div>
                      <div className="text-[11px] text-emerald-200/80">
                        {receipt.chibi_name} • หัก {formatPoints(receipt.price_points)} (คงเหลือ{' '}
                        {formatPoints(receipt.remaining_points)})
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-cyan-500/30 bg-[#080d18] p-4 text-xs leading-relaxed text-slate-300">
                    ระบบได้จัดส่งข้อมูลไอดี (<code className="text-cyan-300">id:password:reward</code>) เข้าไปที่หน้า{' '}
                    <strong className="text-white">ประวัติการสั่งซื้อ</strong> ของบัญชีคุณเรียบร้อยแล้ว กดปุ่มด้านล่างเพื่อเข้าไปคัดลอกรหัสได้เลยครับ
                  </div>

                  <Link
                    to="/account/history"
                    onClick={onClose}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 py-3 font-display text-sm font-extrabold text-white shadow-lg shadow-cyan-500/25 hover:brightness-110 transition"
                  >
                    <History className="h-4 w-4" />
                    ไปดูรหัสที่ประวัติการสั่งซื้อ
                  </Link>

                  <button
                    type="button"
                    onClick={() => onOpenGuide?.()}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/15 py-2.5 text-xs font-bold text-amber-300 hover:bg-amber-400/25"
                  >
                    <BookOpen className="h-4 w-4" />
                    ตัวอย่าง / วิธีใช้งาน
                  </button>
                </div>
              ) : (
                /* ================= PRODUCT DETAIL & BUY VIEW ================= */
                <>
                  {showFlashTimer && fsCountdown && (
                    <div
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                        fsIsLiveNow
                          ? 'border-rose-500/45 bg-rose-500/15 text-rose-200'
                          : 'border-amber-400/45 bg-amber-400/15 text-amber-200'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-bold">
                        <Clock className="h-4 w-4 shrink-0" />
                        <span>
                          {fsIsLiveNow
                            ? 'กำลังลดราคา Flash Sale! เหลือเวลา:'
                            : `จะเริ่มลดราคาเหลือ ${formatPoints(chibi.flash_sale_price || 1)} ในอีก:`}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-lg bg-black/50 px-2.5 py-1 font-mono text-sm font-black tracking-wider text-white">
                          {fsCountdown.d > 0 ? `${fsCountdown.d}ว ` : ''}
                          {String(fsCountdown.h).padStart(2, '0')}:
                          {String(fsCountdown.m).padStart(2, '0')}:
                          {String(fsCountdown.s).padStart(2, '0')}
                        </span>
                        {fsCfg && (
                          <span className="text-[10px] opacity-80">
                            {getFlashSaleScheduleText(fsCfg)}
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {price > 0 && (
                    <div className="rounded-xl border border-slate-800 bg-[#090e1a] p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                            <span>{isFlashDiscount ? 'ราคา Flash Sale พิเศษ' : 'ราคาขาย'}</span>
                            {isFlashDiscount && origPrice > price && (
                              <span className="rounded-full bg-gradient-to-r from-rose-500 to-amber-500 px-2 py-0.5 text-[10px] font-black text-white shadow">
                                สินค้ากำลังลด{' '}
                                {Math.min(
                                  99,
                                  Math.max(1, Math.round(((origPrice - price) / origPrice) * 100))
                                )}
                                %
                              </span>
                            )}
                          </div>
                          <div className="flex items-baseline gap-2">
                            {isFlashDiscount && origPrice > price && (
                              <span className="text-xs text-slate-500 line-through">
                                {formatPoints(origPrice)}
                              </span>
                            )}
                            <span
                              className={`font-display text-2xl font-extrabold ${
                                isFlashDiscount ? 'text-amber-300' : 'text-cyan-300'
                              }`}
                            >
                              {formatPoints(price)}
                            </span>
                          </div>
                        </div>
                        {user && (
                          <div className="text-right text-xs text-slate-400">
                            <div>ยอดคงเหลือ</div>
                            <div className="font-bold text-amber-300">
                              {formatPoints(user.points || 0)}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Shared Customer Info Box (same for all TFT items, editable in Admin) */}
                  {customerInfoText && (
                    <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-3.5 space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-extrabold text-cyan-200">
                        <Info className="h-3.5 w-3.5 text-cyan-400" />
                        รายละเอียด
                      </div>
                      <div className="space-y-1 text-xs leading-relaxed text-slate-300">
                        {String(customerInfoText)
                          .split('\n')
                          .map((rawLine, idx) => {
                            const line = rawLine.trim();
                            if (!line) return <div key={idx} className="h-1" />;
                            const isClaimHeader = /^[-•*]?\s*เงื่อนไขการเค[ลร]ม/i.test(line);
                            const isWarrantyHeader = /^[-•*]?\s*การรับประกัน/i.test(line);
                            if (isClaimHeader) {
                              return (
                                <div
                                  key={idx}
                                  className="flex items-center gap-1.5 pt-2 mt-1 border-t border-cyan-500/15 text-xs font-extrabold text-amber-300"
                                >
                                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                                  {line.replace(/^[-•*]\s*/, '')}
                                </div>
                              );
                            }
                            if (isWarrantyHeader) {
                              return (
                                <div
                                  key={idx}
                                  className="flex items-center gap-1.5 pt-2 mt-1 border-t border-cyan-500/15 text-xs font-extrabold text-emerald-300"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                                  {line.replace(/^[-•*]\s*/, '')}
                                </div>
                              );
                            }
                            return <div key={idx}>{rawLine}</div>;
                          })}
                      </div>
                    </div>
                  )}

                  {chibi.installment_text && (
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                      <strong>เงื่อนไขผ่อน:</strong> {chibi.installment_text}
                    </div>
                  )}

                  {chibi.note && (
                    <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5 text-xs text-slate-300">
                      <strong>หมายเหตุเฉพาะตัวนี้:</strong> {chibi.note}
                    </div>
                  )}

                  {error && (
                    <div className="space-y-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                      <div className="flex items-start gap-2">
                        <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                        <span>{error}</span>
                      </div>
                      {insufficient && (
                        <Link
                          to="/account/topup"
                          onClick={onClose}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-400"
                        >
                          <Wallet className="h-3.5 w-3.5" />
                          ไปหน้าเติมเงินเข้ากระเป๋า
                        </Link>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            {!receipt && (
              <div className="space-y-2 pt-2">
                {/* Primary Buy Action */}
                {canInstantBuy ? (
                  confirming ? (
                    <div className="space-y-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5">
                      <div className="text-xs text-emerald-100 space-y-1">
                        <div>
                          ยืนยันการสั่งซื้อ <strong>{chibi.name}</strong> ราคา{' '}
                          <strong className="text-cyan-300">{formatPoints(price)}</strong>?
                        </div>
                        <div className="text-[11px] text-emerald-200/90 leading-relaxed">
                          ระบบจะส่งไอดีให้ช่องทางประวัติการสั่งซื้อ
                          <br />
                          Format ข้อความ <code className="text-cyan-300 font-bold">(ID:password:chibiที่ได้)</code>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={buying}
                          onClick={handleConfirmBuy}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
                        >
                          {buying ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Check className="h-4 w-4" />
                          )}
                          ยืนยันสั่งซื้อ
                        </button>
                        <button
                          type="button"
                          disabled={buying}
                          onClick={() => setConfirming(false)}
                          className="rounded-xl border border-slate-700 bg-slate-900 py-2.5 text-xs font-semibold text-slate-300 hover:bg-slate-800"
                        >
                          ยกเลิก
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={handleStartBuy}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 py-3 font-display text-sm font-extrabold text-slate-950 shadow-lg shadow-emerald-500/20 hover:brightness-110 transition"
                    >
                      <ShoppingCart className="h-5 w-5" />
                      {user
                        ? `ซื้อทันที (${formatPoints(price)}) — รับรหัสอัตโนมัติ`
                        : `เข้าสู่ระบบเพื่อซื้อทันที (${formatPoints(price)})`}
                    </button>
                  )
                ) : (
                  <button
                    type="button"
                    disabled={!inStock}
                    onClick={handleContact}
                    className={`flex w-full items-center justify-center gap-2 rounded-xl py-3 font-display text-sm font-bold transition ${
                      inStock
                        ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-lg shadow-cyan-500/25 hover:brightness-110'
                        : 'cursor-not-allowed bg-slate-800 text-slate-500'
                    }`}
                  >
                    <MessageCircle className="h-5 w-5" />
                    {inStock ? 'ติดต่อสอบถามราคา / สั่งซื้อ' : 'สินค้าหมดชั่วคราว'}
                  </button>
                )}

                {/* Secondary Row: Guide + Chat */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenGuide?.()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-400/10 py-2.5 text-xs font-bold text-amber-300 hover:bg-amber-400/20"
                  >
                    <BookOpen className="h-4 w-4" />
                    ตัวอย่าง / วิธีใช้งาน
                  </button>
                  <button
                    type="button"
                    onClick={handleContact}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 py-2.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white"
                  >
                    <MessageCircle className="h-4 w-4" />
                    ทักแชทสอบถาม
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
