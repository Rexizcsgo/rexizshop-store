import { useEffect, useState } from 'react';
import { X, Wallet, QrCode, Gift, Clock, ShoppingBag } from 'lucide-react';

export default function WalletModal({
  open,
  initialTab = 'topup', // topup | topup_history | buy_history
  onClose,
  user,
  transactions = [],
  orders = [],
}) {
  const [activeTab, setActiveTab] = useState(initialTab);

  useEffect(() => {
    if (open) setActiveTab(initialTab);
  }, [open, initialTab]);

  if (!open || !user) return null;

  const tabs = [
    { id: 'topup', label: 'เติมบาท', icon: Wallet },
    { id: 'topup_history', label: `ประวัติเติมเงิน (${transactions.length})`, icon: Clock },
    { id: 'buy_history', label: `ประวัติสั่งซื้อ (${orders.length})`, icon: ShoppingBag },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0d1424] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <Wallet className="h-5 w-5 text-amber-400" />
            <h3 className="font-display text-base font-bold text-white">กระเป๋าบาท & ประวัติ</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-3 gap-1 border-b border-slate-800 bg-slate-950/60 p-1.5">
          {tabs.map((t) => {
            const Icon = t.icon;
            const on = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 px-2 text-[11px] sm:text-xs font-bold transition ${
                  on
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Balance Card */}
          <div className="rounded-2xl border border-amber-400/35 bg-gradient-to-br from-amber-500/15 via-slate-900 to-cyan-500/10 p-4 text-center">
            <div className="text-xs text-slate-400">
              บัญชีผู้ใช้: <strong className="text-white">{user.username}</strong>
              {user.email ? <span className="text-slate-500"> ({user.email})</span> : null}
            </div>
            <div className="mt-1 font-display text-3xl font-extrabold text-amber-300">
              {Number(user.points || 0).toLocaleString('th-TH')}{' '}
              <span className="text-base font-semibold text-amber-200">บาท</span>
            </div>
          </div>

          {/* TAB 1: TOP-UP */}
          {activeTab === 'topup' && (
            <div className="space-y-2.5">
              <div className="text-xs font-bold text-slate-300">เลือกช่องทางเติมบาทอัตโนมัติ</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-cyan-500/30 bg-slate-900/80 p-4 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <QrCode className="h-6 w-6 text-cyan-400" />
                    <span className="rounded-full bg-cyan-500/15 border border-cyan-500/30 px-2 py-0.5 text-[10px] font-bold text-cyan-300">
                      เร็วๆ นี้
                    </span>
                  </div>
                  <div className="font-display text-sm font-bold text-white">เช็กสลิปธนาคาร</div>
                  <div className="text-[11px] text-slate-400">
                    โอนพร้อมเพย์ 0% • อัปโหลดสลิปรับบาทอัตโนมัติทันที
                  </div>
                </div>

                <div className="rounded-xl border border-amber-500/30 bg-slate-900/80 p-4 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Gift className="h-6 w-6 text-amber-400" />
                    <span className="rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                      เร็วๆ นี้
                    </span>
                  </div>
                  <div className="font-display text-sm font-bold text-white">ซองอั่งเปา TrueMoney</div>
                  <div className="text-[11px] text-slate-400">
                    วางลิงก์ซองอั่งเปารับบาทอัตโนมัติทันที
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: TOP-UP HISTORY */}
          {activeTab === 'topup_history' && (
            <div className="space-y-2">
              {transactions.length === 0 ? (
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 py-10 text-center text-xs text-slate-500">
                  ยังไม่มีประวัติการเติมเงิน
                </div>
              ) : (
                transactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/60 px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-slate-200">{tx.note || tx.method}</div>
                      <div className="text-[10px] text-slate-500">
                        {new Date(tx.created_at).toLocaleString('th-TH')}
                        {tx.trans_ref ? ` • Ref: ${tx.trans_ref}` : ''}
                      </div>
                    </div>
                    <span
                      className={`font-display text-sm font-bold ${
                        tx.points_delta >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {tx.points_delta >= 0 ? `+${tx.points_delta}` : tx.points_delta}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 3: BUY HISTORY */}
          {activeTab === 'buy_history' && (
            <div className="space-y-2">
              {orders.length === 0 ? (
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 py-10 text-center text-xs text-slate-500">
                  ยังไม่มีประวัติการสั่งซื้อ
                </div>
              ) : (
                orders.map((ord) => (
                  <div
                    key={ord.id}
                    className="rounded-xl border border-slate-800 bg-slate-900/60 px-3.5 py-3 text-xs space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-display font-bold text-white">
                        {ord.item_code ? `[${ord.item_code}] ` : ''}
                        {ord.item_title}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {ord.status === 'failed_refunded' ? (
                          <>
                            <span className="text-[11px] text-slate-500 line-through">
                              -{Number(ord.price_points || 0).toLocaleString('th-TH')} บาท
                            </span>
                            <span className="rounded-full border border-emerald-400/45 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                              คืนเงินแล้ว
                            </span>
                          </>
                        ) : ord.status === 'partial_refunded' ? (
                          <>
                            <span className="font-display font-bold text-amber-300">
                              -{Number(ord.price_points || 0).toLocaleString('th-TH')} บาท
                            </span>
                            <span className="rounded-full border border-amber-400/45 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                              คืนเงินบางส่วน
                            </span>
                          </>
                        ) : (
                          <span className="font-display font-bold text-amber-300">
                            -{Number(ord.price_points || 0).toLocaleString('th-TH')} บาท
                          </span>
                        )}
                      </div>
                    </div>
                    {ord.delivery_note && (() => {
                      const parts = String(ord.delivery_note).split(':');
                      const hasCreds = parts.length >= 2 && parts[0].trim() && parts[1].trim();
                      const userPart = hasCreds ? parts[0].trim() : '';
                      const passPart = hasCreds ? parts[1].trim() : '';
                      return (
                        <div className="space-y-1.5 rounded-lg bg-slate-950 px-2.5 py-2 font-mono text-[11px] text-cyan-200 border border-slate-800">
                          <div className="break-all select-all">{ord.delivery_note}</div>
                          {hasCreds && (
                            <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-800/80 font-sans">
                              <button
                                type="button"
                                onClick={() => navigator.clipboard?.writeText(userPart)}
                                className="rounded bg-cyan-500/15 border border-cyan-500/30 px-2 py-0.5 text-[10px] font-bold text-cyan-300 hover:bg-cyan-500/25"
                              >
                                คัดลอก ID
                              </button>
                              <button
                                type="button"
                                onClick={() => navigator.clipboard?.writeText(passPart)}
                                className="rounded bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-bold text-amber-300 hover:bg-amber-500/25"
                              >
                                คัดลอกรหัสผ่าน
                              </button>
                              <button
                                type="button"
                                onClick={() => navigator.clipboard?.writeText(`${userPart}:${passPart}`)}
                                className="rounded bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/25"
                              >
                                คัดลอก ID:Pass
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    <div className="text-[10px] text-slate-500">
                      {new Date(ord.created_at).toLocaleString('th-TH')} • {ord.status}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
