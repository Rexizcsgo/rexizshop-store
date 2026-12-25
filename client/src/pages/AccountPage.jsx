import { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutGrid,
  ReceiptText,
  Wallet,
  Clock,
  Settings,
  ShieldCheck,
  ArrowLeft,
  QrCode,
  Gift,
  Plus,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Lock,
  Mail,
  LogOut,
  Copy,
  Check,
  Upload,
} from 'lucide-react';
import { api, getUserToken, setUserToken } from '../api.js';
import Navbar from '../components/Navbar.jsx';
import AuthModal from '../components/AuthModal.jsx';


export default function AccountPage({ section = 'overview' }) {
  const navigate = useNavigate();
  const location = useLocation();

  const [settings, setSettings] = useState(null);
  const [user, setUser] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [authOpen, setAuthOpen] = useState(false);

  // Top-up UI state
  const [method, setMethod] = useState('slip'); // slip | truemoney
  const [voucherUrl, setVoucherUrl] = useState('');
  const [slipFile, setSlipFile] = useState(null);
  const [slipPreview, setSlipPreview] = useState('');
  const [topupBusy, setTopupBusy] = useState(false);
  const [topupMsg, setTopupMsg] = useState(null); // { type: 'ok' | 'err', text }
  const [copiedBankKey, setCopiedBankKey] = useState('');

  // Account settings state
  const [emailInput, setEmailInput] = useState('');
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [statusMsg, setStatusMsg] = useState(null);
  const [saving, setSaving] = useState(false);
  const [copiedOrderId, setCopiedOrderId] = useState(null);

  const loadSession = useCallback(async () => {
    if (!getUserToken()) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const data = await api.userMe();
      setUser(data.user || null);
      setEmailInput(data.user?.email || '');
      setTransactions(data.transactions || []);
      setOrders(data.orders || []);
    } catch {
      setUserToken('');
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    api.getPublicSettings().then(setSettings).catch(() => {});
    loadSession();
  }, [loadSession]);

  useEffect(() => {
    setStatusMsg(null);
  }, [location.pathname]);

  const handleLogout = () => {
    setUserToken('');
    setUser(null);
    navigate('/');
  };

  const handleCopyBank = async (key, value) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedBankKey(key);
      setTimeout(() => setCopiedBankKey(''), 2000);
    } catch {
      // ignore
    }
  };

  const handleSelectSlipFile = (e) => {
    const f = e.target.files?.[0];
    setTopupMsg(null);
    if (!f) {
      setSlipFile(null);
      setSlipPreview('');
      return;
    }
    setSlipFile(f);
    setSlipPreview(URL.createObjectURL(f));
  };

  const handleSubmitSlip = async () => {
    if (!slipFile) {
      setTopupMsg({ type: 'err', text: 'กรุณาเลือกรูปภาพสลิปโอนเงินก่อน' });
      return;
    }
    setTopupBusy(true);
    setTopupMsg(null);
    try {
      const res = await api.topupSlip(slipFile);
      setTopupMsg({
        type: 'ok',
        text: `เติมบาทสำเร็จ! ได้รับ +${Number(res.points_added || 0).toLocaleString('th-TH')} บาท (คงเหลือ ${Number(res.total_points || 0).toLocaleString('th-TH')} บาท)`,
      });
      setSlipFile(null);
      setSlipPreview('');
      await loadSession();
    } catch (err) {
      setTopupMsg({ type: 'err', text: err.message || 'ตรวจสอบสลิปไม่สำเร็จ' });
    } finally {
      setTopupBusy(false);
    }
  };

  const handleSubmitTrueMoney = async (e) => {
    e.preventDefault();
    if (!voucherUrl.trim()) {
      setTopupMsg({ type: 'err', text: 'กรุณาวางลิงก์ซองอั่งเปา TrueMoney ก่อน' });
      return;
    }
    setTopupBusy(true);
    setTopupMsg(null);
    try {
      const res = await api.topupTrueMoney(voucherUrl.trim());
      setTopupMsg({
        type: 'ok',
        text: `แลกซองอั่งเปาสำเร็จ! ยอด ฿${Number(res.amount_baht || 0).toLocaleString('th-TH')} (หักค่าธรรมเนียม ${res.fee} บาท) ได้รับ +${Number(res.points_added || 0).toLocaleString('th-TH')} บาท`,
      });
      setVoucherUrl('');
      await loadSession();
    } catch (err) {
      setTopupMsg({ type: 'err', text: err.message || 'แลกซองอั่งเปาไม่สำเร็จ' });
    } finally {
      setTopupBusy(false);
    }
  };

  const handleSaveEmail = async (e) => {
    e.preventDefault();
    setStatusMsg(null);
    setSaving(true);
    try {
      const res = await api.userUpdateProfile(emailInput.trim());
      setUser(res.user);
      setStatusMsg({ type: 'ok', text: 'บันทึกอีเมลเรียบร้อยแล้ว' });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleChangePw = async (e) => {
    e.preventDefault();
    setStatusMsg(null);
    setSaving(true);
    try {
      const res = await api.userChangePassword(curPw, newPw);
      setCurPw('');
      setNewPw('');
      setStatusMsg({ type: 'ok', text: res.message || 'เปลี่ยนรหัสผ่านสำเร็จ' });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const navLinks = [
    { id: 'overview', to: '/account', label: 'ภาพรวม', icon: LayoutGrid },
    { id: 'history', to: '/account/history', label: 'ประวัติคำสั่งซื้อ', icon: ReceiptText },
    { id: 'topup', to: '/account/topup', label: 'กระเป๋าเงิน / เติมเงิน', icon: Wallet },
    { id: 'topup_history', to: '/account/topup-history', label: 'ประวัติการเติมเงิน', icon: Clock },
    { id: 'settings', to: '/account/settings', label: 'ตั้งค่า', icon: Settings },
  ];


  return (
    <div className="min-h-screen flex flex-col">
      <Navbar
        shopName={settings?.shop_name || 'REXIZSHOP'}
        activeTab=""
        onTabChange={() => navigate('/')}
        user={user}
        onOpenAuth={() => setAuthOpen(true)}
        onLogoutUser={handleLogout}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-3 sm:px-6 py-6">
        {loading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="h-7 w-7 animate-spin text-cyan-400" />
          </div>
        ) : !user ? (
          <div className="mx-auto max-w-md rounded-2xl border border-slate-800 bg-[#0d1424] p-8 text-center space-y-4">
            <Wallet className="mx-auto h-10 w-10 text-cyan-400" />
            <h1 className="font-display text-xl font-bold text-white">กรุณาเข้าสู่ระบบสมาชิก</h1>
            <p className="text-xs text-slate-400">
              เข้าสู่ระบบเพื่อดูยอดบาท เติมเงิน และเช็กประวัติคำสั่งซื้อของคุณ
            </p>
            <button
              type="button"
              onClick={() => setAuthOpen(true)}
              className="rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-6 py-2.5 font-display text-sm font-bold text-white shadow hover:brightness-110"
            >
              เข้าสู่ระบบ / สมัครสมาชิก
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* ==================== LEFT SIDEBAR ==================== */}
            <aside className="lg:col-span-4 xl:col-span-3 space-y-4">
              {/* Profile & Balance Card */}
              <div className="rounded-2xl border border-slate-800 bg-[#0d1424] p-4 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-cyan-500/25 to-blue-600/25 border border-cyan-500/40 font-display text-base font-extrabold uppercase text-cyan-300">
                    {user.username?.[0] || 'U'}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-display text-sm font-bold text-white">
                        {user.username}
                      </span>
                      {user.role === 'admin' && (
                        <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 border border-amber-400/40">
                          ADMIN
                        </span>
                      )}
                    </div>
                    <div className="truncate text-[11px] text-slate-400">
                      {user.email || 'ยังไม่ได้ผูกอีเมล'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#080c14] p-3">
                  <div>
                    <div className="text-[11px] text-slate-400">บาทคงเหลือ</div>
                    <div className="font-display text-lg font-extrabold text-white">
                      {Number(user.points || 0).toLocaleString('th-TH')}{' '}
                      <span className="text-xs font-bold text-cyan-300">บาท</span>
                    </div>
                  </div>
                  <Link
                    to="/account/topup"
                    className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-3 py-2 text-xs font-bold text-white shadow hover:brightness-110"
                  >
                    <Plus className="h-3.5 w-3.5" /> เติมบาท
                  </Link>
                </div>
              </div>

              {/* Navigation Menu Card */}
              <nav className="rounded-2xl border border-slate-800 bg-[#0d1424] p-2 space-y-1">
                {navLinks.map((item) => {
                  const Icon = item.icon;
                  const active = section === item.id;
                  return (
                    <Link
                      key={item.id}
                      to={item.to}
                      className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-semibold transition ${
                        active
                          ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/35'
                          : 'text-slate-300 hover:bg-slate-800/70 hover:text-white border border-transparent'
                      }`}
                    >
                      <Icon className={`h-4 w-4 ${active ? 'text-cyan-400' : 'text-slate-400'}`} />
                      {item.label}
                    </Link>
                  );
                })}

                {user.role === 'admin' && (
                  <Link
                    to="/admin"
                    className="flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-bold text-amber-300 hover:bg-amber-500/15 border border-transparent transition"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    ระบบหลังบ้าน (Admin)
                  </Link>
                )}

                <div className="my-1 border-t border-slate-800" />
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-medium text-rose-400 hover:bg-rose-500/10 transition"
                >
                  <LogOut className="h-4 w-4" />
                  ออกจากระบบ
                </button>
              </nav>
            </aside>

            {/* ==================== RIGHT MAIN CONTENT ==================== */}
            <section className="lg:col-span-8 xl:col-span-9 space-y-5">
              {/* OVERVIEW (/account) */}
              {section === 'overview' && (
                <div className="space-y-4">
                  <h1 className="font-display text-2xl font-extrabold text-white">ภาพรวมบัญชี</h1>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div className="rounded-2xl border border-slate-800 bg-[#0d1424] p-4">
                      <div className="text-xs text-slate-400">ยอดบาทคงเหลือ</div>
                      <div className="mt-1 font-display text-2xl font-extrabold text-amber-300">
                        {Number(user.points || 0).toLocaleString('th-TH')}{' '}
                        <span className="text-sm font-bold">บาท</span>
                      </div>
                    </div>
                    <div className="rounded-2xl border border-slate-800 bg-[#0d1424] p-4">
                      <div className="text-xs text-slate-400">คำสั่งซื้อทั้งหมด</div>
                      <div className="mt-1 font-display text-2xl font-extrabold text-white">
                        {orders.length} รายการ
                      </div>
                    </div>
                    <div className="rounded-2xl border border-slate-800 bg-[#0d1424] p-4">
                      <div className="text-xs text-slate-400">ประวัติการเติมเงิน</div>
                      <div className="mt-1 font-display text-2xl font-extrabold text-cyan-300">
                        {transactions.length} ครั้ง
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TOP-UP (/account/topup) */}
              {section === 'topup' && (
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <Link
                      to="/"
                      className="rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-400 hover:text-white"
                    >
                      <ArrowLeft className="h-4 w-4" />
                    </Link>
                    <h1 className="font-display text-2xl font-extrabold text-white">
                      เติมบาทเข้ากระเป๋า
                    </h1>
                  </div>

                  {/* Payment Method */}
                  <div className="rounded-2xl border border-slate-800 bg-[#0d1424] p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-slate-300">เลือกช่องทางชำระเงิน</div>
                      <div className="text-[11px] text-cyan-300/90">
                        ระบบเติมเงินเข้ากระเป๋าอัตโนมัติตามยอดโอนจริง
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => setMethod('slip')}
                        className={`flex items-center justify-between gap-3 rounded-xl border p-4 text-left transition ${
                          method === 'slip'
                            ? 'border-cyan-400 bg-cyan-500/10'
                            : 'border-slate-800 bg-[#080c14] hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                            <QrCode className="h-5 w-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="font-display text-sm font-bold text-white">
                              โอนเงิน / สลิปธนาคาร
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              พร้อมเพย์ 0% • อัปโหลดสลิปตรวจสอบอัตโนมัติ
                            </div>
                          </div>
                        </div>
                        <span
                          className={`h-4 w-4 shrink-0 rounded-full border-2 ${
                            method === 'slip' ? 'border-cyan-400 bg-cyan-400' : 'border-slate-600'
                          }`}
                        />
                      </button>

                      <button
                        type="button"
                        disabled
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-[#080c14]/70 p-4 text-left opacity-55 cursor-not-allowed"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-800 text-slate-400 border border-slate-700">
                            <Gift className="h-5 w-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 font-display text-sm font-bold text-slate-300">
                              <span>TrueMoney ซองอั่งเปา</span>
                              <span className="rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                                ปิดปรับปรุงชั่วคราว
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              ยังไม่เปิดให้บริการชั่วคราว • แนะนำโอนพร้อมเพย์ 0%
                            </div>
                          </div>
                        </div>
                        <span className="h-4 w-4 shrink-0 rounded-full border-2 border-slate-700" />
                      </button>
                    </div>

                    {/* Topup Result Alert */}
                    {topupMsg && (
                      <div
                        className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${
                          topupMsg.type === 'ok'
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                            : 'border-rose-500/40 bg-rose-500/15 text-rose-200'
                        }`}
                      >
                        {topupMsg.type === 'ok' ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
                        ) : (
                          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                        )}
                        <span>{topupMsg.text}</span>
                      </div>
                    )}

                    {/* Method Action Panel */}
                    {method === 'truemoney' ? (
                      <form
                        onSubmit={handleSubmitTrueMoney}
                        className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="block text-xs font-bold text-amber-200">
                            วางลิงก์ซองอั่งเปา TrueMoney
                          </label>
                          <span className="rounded-full bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-300 border border-amber-400/30">
                            หักค่าธรรมเนียม 2.9% (สูงสุด 20 บาท)
                          </span>
                        </div>
                        <input
                          type="url"
                          required
                          value={voucherUrl}
                          onChange={(e) => setVoucherUrl(e.target.value)}
                          placeholder="https://gift.truemoney.com/campaign/?v=..."
                          className="w-full rounded-xl border border-slate-700 bg-[#080c14] px-3.5 py-2.5 text-xs text-white placeholder-slate-500 outline-none focus:border-amber-400"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-200/80">
                          <span>* สร้างซองแบบ &quot;แบ่งจำนวนเงินเท่ากัน&quot; จำนวน 1 คน แล้วคัดลอกลิงก์มาวาง</span>
                          <button
                            type="submit"
                            disabled={topupBusy || !voucherUrl.trim()}
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-5 py-2.5 font-display text-xs font-extrabold text-slate-950 shadow hover:brightness-110 disabled:opacity-50"
                          >
                            {topupBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                            แลกซองอั่งเปาทันที
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-4 space-y-4">
                        {/* Bank Account Info Card */}
                        <div className="rounded-xl border border-slate-800 bg-[#080c14] p-4 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
                            <span className="font-display text-xs sm:text-sm font-bold text-cyan-300">
                              {settings?.topup_bank_name || 'ธนาคารกรุงไทย (KTB)'}
                            </span>
                            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300 border border-emerald-500/30">
                              ฟรีค่าธรรมเนียม 0%
                            </span>
                          </div>
                          <div className="text-xs text-slate-300">
                            ชื่อบัญชี:{' '}
                            <strong className="text-white">
                              {settings?.topup_account_name || 'สุรศักดิ์ ทิวบุญเลี้ยง'}
                            </strong>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2">
                              <div>
                                <div className="text-[10px] text-slate-400">เลขบัญชีธนาคาร</div>
                                <div className="font-mono text-xs sm:text-sm font-bold text-white">
                                  {settings?.topup_account_no || '9790561431'}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopyBank('acc', settings?.topup_account_no || '9790561431')
                                }
                                className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/20 px-2.5 py-1 text-[11px] font-bold text-cyan-300 hover:bg-cyan-500/30"
                              >
                                {copiedBankKey === 'acc' ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-300" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                                {copiedBankKey === 'acc' ? 'คัดลอกแล้ว' : 'คัดลอก'}
                              </button>
                            </div>

                            <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2">
                              <div>
                                <div className="text-[10px] text-slate-400">พร้อมเพย์ (PromptPay)</div>
                                <div className="font-mono text-xs sm:text-sm font-bold text-white">
                                  {settings?.topup_promptpay || '0638794275'}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopyBank('pp', settings?.topup_promptpay || '0638794275')
                                }
                                className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/20 px-2.5 py-1 text-[11px] font-bold text-cyan-300 hover:bg-cyan-500/30"
                              >
                                {copiedBankKey === 'pp' ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-300" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                                {copiedBankKey === 'pp' ? 'คัดลอกแล้ว' : 'คัดลอก'}
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Slip Upload Box */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-cyan-500/45 bg-cyan-500/15 px-4 py-2.5 text-xs font-bold text-cyan-300 hover:bg-cyan-500/25">
                              <Upload className="h-4 w-4" />
                              {slipFile ? 'เปลี่ยนรูปสลิป' : 'เลือกรูปสลิปโอนเงิน'}
                              <input
                                type="file"
                                accept="image/*"
                                onChange={handleSelectSlipFile}
                                className="hidden"
                              />
                            </label>
                            {slipPreview && (
                              <img
                                src={slipPreview}
                                alt="Slip preview"
                                className="h-12 w-12 rounded-lg object-cover border border-slate-700"
                              />
                            )}
                            <span className="truncate text-[11px] text-slate-400">
                              {slipFile
                                ? slipFile.name
                                : `อัปโหลดสลิปที่มี QR ชัดเจน (อายุสลิปไม่เกิน ${settings?.topup_slip_max_age_min || 15} นาที)`}
                            </span>
                          </div>

                          <button
                            type="button"
                            disabled={topupBusy || !slipFile}
                            onClick={handleSubmitSlip}
                            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2.5 font-display text-xs font-bold text-white shadow hover:brightness-110 disabled:opacity-50"
                          >
                            {topupBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                            ตรวจสอบสลิปและรับบาท
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 px-3.5 py-2.5 text-[11px] text-amber-200/90 space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        บาทเข้ากระเป๋าทันทีหลังทำรายการสำเร็จ
                      </div>
                      <div className="text-slate-400">
                        * หมายเหตุ (ToS): บาทเป็นเครดิตสำหรับใช้แลกซื้อสินค้าภายในเว็บไซต์ REXIZSHOP เท่านั้น ไม่สามารถแลกเปลี่ยน โอนออก หรือขอคืนเป็นเงินสดได้
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* PURCHASE HISTORY (/account/history) */}
              {section === 'history' && (
                <div className="space-y-4">
                  <div>
                    <h1 className="font-display text-2xl font-extrabold text-white">
                      ประวัติการสั่งซื้อ
                    </h1>
                    <p className="mt-1 text-xs text-slate-400">
                      ดูสถานะคำสั่งซื้อและข้อมูลไอดีที่สั่งซื้อทั้งหมดได้จากที่นี่
                    </p>
                  </div>

                  {orders.length === 0 ? (
                    <div className="rounded-2xl border border-slate-800 bg-[#0d1424] py-16 px-4 text-center space-y-3">
                      <ReceiptText className="mx-auto h-10 w-10 text-slate-600" />
                      <div className="font-display text-base font-bold text-white">
                        ยังไม่มีคำสั่งซื้อ
                      </div>
                      <p className="text-xs text-slate-400">
                        เลือกไอดีหรือเกมที่อยากซื้อ แล้วรายการจะขึ้นมาแสดงที่นี่
                      </p>
                      <Link
                        to="/"
                        className="inline-flex items-center justify-center rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2.5 font-display text-xs font-bold text-white shadow hover:brightness-110"
                      >
                        ไปเลือกเกม
                      </Link>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {orders.map((ord) => (
                        <div
                          key={ord.id}
                          className="rounded-2xl border border-slate-800 bg-[#0d1424] p-4 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-display text-sm font-bold text-white">
                              {ord.item_code ? `[${ord.item_code}] ` : ''}
                              {ord.item_title}
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              {ord.status === 'failed_refunded' ? (
                                <>
                                  <span className="font-display text-xs font-semibold text-slate-500 line-through">
                                    -{Number(ord.price_points || 0).toLocaleString('th-TH')} บาท
                                  </span>
                                  <span className="rounded-full border border-emerald-400/45 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                                    คืนเงินแล้ว
                                  </span>
                                </>
                              ) : ord.status === 'partial_refunded' ? (
                                <>
                                  <span className="font-display text-sm font-bold text-amber-300">
                                    -{Number(ord.price_points || 0).toLocaleString('th-TH')} บาท
                                  </span>
                                  <span className="rounded-full border border-amber-400/45 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-200">
                                    คืนเงินบางส่วน
                                  </span>
                                </>
                              ) : (
                                <>
                                  <span className="font-display text-sm font-bold text-amber-300">
                                    -{Number(ord.price_points || 0).toLocaleString('th-TH')} บาท
                                  </span>
                                  {ord.status === 'completed' ? (
                                    <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                                      สำเร็จ
                                    </span>
                                  ) : ord.status === 'needs_review' ? (
                                    <span className="rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                                      รอตรวจสอบ
                                    </span>
                                  ) : (
                                    <span className="rounded-full border border-cyan-500/35 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-bold text-cyan-300">
                                      กำลังดำเนินการ
                                    </span>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                          {ord.delivery_note && ord.item_code === 'RPLUS' ? (
                            <div
                              className={`rounded-xl px-3 py-2.5 border text-xs leading-relaxed ${
                                ord.status === 'completed'
                                  ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                                  : ord.status === 'partial_refunded' || ord.status === 'failed_refunded'
                                    ? 'bg-amber-500/10 border-amber-500/35 text-amber-200'
                                    : ord.status === 'needs_review'
                                      ? 'bg-rose-500/10 border-rose-500/35 text-rose-200'
                                      : 'bg-cyan-500/10 border-cyan-500/35 text-cyan-200'
                              }`}
                            >
                              {ord.delivery_note}
                            </div>
                          ) : ord.delivery_note && (() => {
                            const parts = String(ord.delivery_note).split(':');
                            const hasCreds = parts.length >= 2 && parts[0].trim() && parts[1].trim();
                            const userPart = hasCreds ? parts[0].trim() : '';
                            const passPart = hasCreds ? parts[1].trim() : '';
                            const bothPart = hasCreds ? `${userPart}:${passPart}` : String(ord.delivery_note);
                            const copyVal = async (val, key) => {
                              try {
                                await navigator.clipboard.writeText(val);
                                setCopiedOrderId(key);
                                setTimeout(() => setCopiedOrderId(null), 2000);
                              } catch {
                                // ignore
                              }
                            };
                            return (
                              <div className="space-y-2 rounded-xl bg-[#080c14] px-3 py-2.5 border border-cyan-500/30">
                                <code className="block break-all font-mono text-xs text-cyan-200 select-all">
                                  {ord.delivery_note}
                                </code>
                                {hasCreds ? (
                                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-800/80">
                                    <button
                                      type="button"
                                      onClick={() => copyVal(userPart, `${ord.id}-user`)}
                                      className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/15 border border-cyan-500/40 px-2.5 py-1 text-[11px] font-bold text-cyan-300 hover:bg-cyan-500/25"
                                    >
                                      {copiedOrderId === `${ord.id}-user` ? (
                                        <>
                                          <Check className="h-3 w-3 text-emerald-300" />
                                          คัดลอก ID แล้ว
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="h-3 w-3" />
                                          คัดลอก ID
                                        </>
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => copyVal(passPart, `${ord.id}-pass`)}
                                      className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 border border-amber-500/40 px-2.5 py-1 text-[11px] font-bold text-amber-300 hover:bg-amber-500/25"
                                    >
                                      {copiedOrderId === `${ord.id}-pass` ? (
                                        <>
                                          <Check className="h-3 w-3 text-emerald-300" />
                                          คัดลอกรหัสแล้ว
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="h-3 w-3" />
                                          คัดลอกรหัสผ่าน
                                        </>
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => copyVal(bothPart, `${ord.id}-both`)}
                                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/25"
                                    >
                                      {copiedOrderId === `${ord.id}-both` ? (
                                        <>
                                          <Check className="h-3 w-3 text-emerald-300" />
                                          คัดลอก ID:Pass แล้ว
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="h-3 w-3" />
                                          คัดลอก ID:Pass
                                        </>
                                      )}
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => copyVal(ord.delivery_note, `${ord.id}-full`)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/20 border border-cyan-500/40 px-2.5 py-1 text-[11px] font-bold text-cyan-300 hover:bg-cyan-500/30"
                                  >
                                    {copiedOrderId === `${ord.id}-full` ? (
                                      <>
                                        <Check className="h-3.5 w-3.5 text-emerald-300" />
                                        คัดลอกแล้ว
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-3.5 w-3.5" />
                                        คัดลอก
                                      </>
                                    )}
                                  </button>
                                )}
                              </div>
                            );
                          })()}
                          <div className="text-[11px] text-slate-500">
                            {new Date(ord.created_at).toLocaleString('th-TH')} • {ord.status}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TOP-UP HISTORY (/account/topup-history) */}
              {section === 'topup_history' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h1 className="font-display text-2xl font-extrabold text-white">
                        ประวัติการเติมเงิน
                      </h1>
                      <p className="mt-1 text-xs text-slate-400">
                        รายการเติมบาทและการปรับยอดทั้งหมดในบัญชีของคุณ
                      </p>
                    </div>
                    <Link
                      to="/account/topup"
                      className="inline-flex items-center gap-1 rounded-xl bg-cyan-500/20 border border-cyan-500/40 px-3.5 py-2 text-xs font-bold text-cyan-300 hover:bg-cyan-500/30"
                    >
                      <Plus className="h-3.5 w-3.5" /> เติมบาท
                    </Link>
                  </div>

                  {transactions.length === 0 ? (
                    <div className="rounded-2xl border border-slate-800 bg-[#0d1424] py-16 px-4 text-center space-y-3">
                      <Clock className="mx-auto h-10 w-10 text-slate-600" />
                      <div className="font-display text-base font-bold text-white">
                        ยังไม่มีประวัติการเติมเงิน
                      </div>
                      <Link
                        to="/account/topup"
                        className="inline-flex items-center justify-center rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2.5 font-display text-xs font-bold text-white shadow hover:brightness-110"
                      >
                        ไปหน้าเติมเงิน
                      </Link>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {transactions.map((tx) => (
                        <div
                          key={tx.id}
                          className="flex items-center justify-between rounded-2xl border border-slate-800 bg-[#0d1424] px-4 py-3.5"
                        >
                          <div>
                            <div className="text-sm font-semibold text-white">
                              {tx.note || tx.method}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {new Date(tx.created_at).toLocaleString('th-TH')}
                              {tx.trans_ref ? ` • Ref: ${tx.trans_ref}` : ''}
                            </div>
                          </div>
                          <span
                            className={`font-display text-base font-extrabold ${
                              tx.points_delta >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {tx.points_delta >= 0 ? '+' : '-'}
                            {Math.abs(Number(tx.points_delta || 0)).toLocaleString('th-TH')} บาท
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* ACCOUNT SETTINGS (/account/settings) */}
              {section === 'settings' && (
                <div className="space-y-5">
                  <h1 className="font-display text-2xl font-extrabold text-white">ตั้งค่าบัญชี</h1>

                  {statusMsg && (
                    <div
                      className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${
                        statusMsg.type === 'err'
                          ? 'border-rose-500/50 bg-rose-500/15 text-rose-300'
                          : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      }`}
                    >
                      {statusMsg.type === 'err' ? (
                        <AlertCircle className="h-4 w-4 shrink-0" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                      )}
                      {statusMsg.text}
                    </div>
                  )}

                  <form
                    noValidate
                    onSubmit={handleSaveEmail}
                    className="rounded-2xl border border-slate-800 bg-[#0d1424] p-5 space-y-3.5"
                  >
                    <h2 className="font-display text-sm font-bold text-white flex items-center gap-2">
                      <Mail className="h-4 w-4 text-cyan-400" />
                      อีเมลสำหรับกู้คืนบัญชี (OTP)
                    </h2>
                    <input
                      type="email"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="example@gmail.com"
                      className="w-full rounded-xl border border-slate-700 bg-[#080c14] px-3.5 py-2.5 text-sm text-white outline-none focus:border-cyan-400"
                    />
                    <button
                      type="submit"
                      disabled={saving}
                      className="rounded-xl bg-cyan-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
                    >
                      บันทึกอีเมล
                    </button>
                  </form>

                  <form
                    noValidate
                    onSubmit={handleChangePw}
                    className="rounded-2xl border border-slate-800 bg-[#0d1424] p-5 space-y-3.5"
                  >
                    <h2 className="font-display text-sm font-bold text-white flex items-center gap-2">
                      <Lock className="h-4 w-4 text-amber-400" />
                      เปลี่ยนรหัสผ่าน
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="password"
                        value={curPw}
                        onChange={(e) => setCurPw(e.target.value)}
                        placeholder="รหัสผ่านเดิม"
                        className="rounded-xl border border-slate-700 bg-[#080c14] px-3.5 py-2.5 text-sm text-white outline-none focus:border-cyan-400"
                      />
                      <input
                        type="password"
                        value={newPw}
                        onChange={(e) => setNewPw(e.target.value)}
                        placeholder="รหัสผ่านใหม่ (อย่างน้อย 6 ตัว)"
                        className="rounded-xl border border-slate-700 bg-[#080c14] px-3.5 py-2.5 text-sm text-white outline-none focus:border-cyan-400"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={saving}
                      className="rounded-xl border border-amber-400/40 bg-amber-400/15 px-5 py-2 text-xs font-bold text-amber-300 hover:bg-amber-400/25 disabled:opacity-50"
                    >
                      อัปเดตรหัสผ่าน
                    </button>
                  </form>
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      <AuthModal
        open={authOpen}
        turnstileSiteKey={settings?.turnstile_site_key || ''}
        onClose={() => setAuthOpen(false)}
        onAuthed={(u) => {
          setUser(u);
          loadSession();
        }}
      />
    </div>
  );
}
