import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  X,
  MessageCircle,
  Sparkles,
  CheckCircle2,
  Ban,
  ShoppingCart,
  Copy,
  Check,
  Loader2,
  AlertCircle,
  Wallet,
  BookOpen,
  History,
} from 'lucide-react';
import { api, formatPoints } from '../api.js';

export default function TftDetailModal({
  chibi,
  user,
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
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setConfirming(false);
    setBuying(false);
    setError('');
    setInsufficient(false);
    setReceipt(null);
    setCopied(false);
  }, [chibi?.id]);

  if (!chibi) return null;

  const stockCount = Number(chibi.stock_count || 0);
  const inStock = Boolean(chibi.in_stock) && stockCount > 0;
  const price = Number(chibi.price_cash || 0);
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
        `พอยต์ไม่เพียงพอ (ต้องใช้ ${formatPoints(price)} แต่คุณมียอดคงเหลือ ${formatPoints(user.points || 0)})`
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
      const res = await api.buyTftChibi(chibi.id);
      setReceipt(res);
      setConfirming(false);
      onPurchased?.(res);
    } catch (err) {
      setError(err.message || 'ทำรายการสั่งซื้อไม่สำเร็จ');
      if (String(err.message || '').includes('พอยต์ไม่เพียงพอ')) {
        setInsufficient(true);
      }
      setConfirming(false);
    } finally {
      setBuying(false);
    }
  };

  const handleCopyLine = async () => {
    if (!receipt?.delivery_line) return;
    try {
      await navigator.clipboard.writeText(receipt.delivery_line);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-700/80 bg-[#0d1321] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top image */}
        <div className="relative aspect-[16/11] w-full bg-[#070b13]">
          <img
            src={chibi.avatar_url}
            alt={chibi.name}
            className={`h-full w-full object-cover ${!inStock && !receipt ? 'grayscale opacity-65' : ''}`}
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
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-display text-lg font-bold text-white">{chibi.name}</h3>
                  {inStock ? (
                    <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-1 text-xs font-bold text-emerald-300 border border-emerald-500/40">
                      <CheckCircle2 className="h-3.5 w-3.5" /> เหลือ {stockCount} ชิ้น
                    </span>
                  ) : (
                    <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-400 border border-slate-700">
                      <Ban className="h-3.5 w-3.5" /> เหลือ 0 ชิ้น
                    </span>
                  )}
                </div>

                {price > 0 && (
                  <div className="mt-2 flex items-baseline justify-between">
                    <div className="font-display text-2xl font-extrabold text-cyan-300">
                      {formatPoints(price)}
                    </div>
                    {user && (
                      <div className="text-xs text-slate-400">
                        พอยต์ของคุณ:{' '}
                        <span className="font-bold text-amber-300">
                          {formatPoints(user.points || 0)}
                        </span>
                      </div>
                    )}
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

              {/* Primary Buy Action */}
              {canInstantBuy ? (
                confirming ? (
                  <div className="space-y-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5">
                    <div className="text-xs text-emerald-100">
                      ยืนยันสั่งซื้อ <strong>{chibi.name}</strong> ราคา{' '}
                      <strong className="text-cyan-300">{formatPoints(price)}</strong>?
                      <div className="mt-0.5 text-[11px] text-emerald-200/80">
                        ระบบจะหักพอยต์และส่งรหัส <code>id:password:reward</code> ไปที่หน้าประวัติการสั่งซื้อทันที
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
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 py-3.5 font-display text-sm font-extrabold text-slate-950 shadow-lg shadow-emerald-500/20 hover:brightness-110 transition"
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
                  className={`flex w-full items-center justify-center gap-2 rounded-xl py-3.5 font-display text-sm font-bold transition ${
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
            </>
          )}
        </div>
      </div>
    </div>
  );
}
