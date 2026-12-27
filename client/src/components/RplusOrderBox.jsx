import { useEffect, useState, useCallback, useRef } from 'react';
import {
  AlertTriangle,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  HelpCircle,
  Loader2,
  Lock,
  MessageCircle,
  RefreshCw,
  Search,
  ShieldAlert,
  Split,
  UserCheck,
  Wallet,
  XCircle,
  Zap,
} from 'lucide-react';
import { api } from '../api.js';
import { ROBUX_ICON_URL } from './Navbar.jsx';

const MAX_RPLUS_ROBUX = 5000;

function generateIdempotencyKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `rplus-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function RplusOrderBox({
  cfg,
  rplusRate,
  user,
  onOpenAuth,
  onOpenWallet,
  onRefreshUser,
  onContact,
}) {
  const [statusData, setStatusData] = useState(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [showRplusGuide, setShowRplusGuide] = useState(false);

  // Order form state
  const [bahtInput, setBahtInput] = useState('100');
  const [usernameQuery, setUsernameQuery] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [exactMatch, setExactMatch] = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [showCandidates, setShowCandidates] = useState(false);
  const [selectedProfile, setSelectedProfile] = useState(null);
  const [profileConfirmed, setProfileConfirmed] = useState(false);
  const [contactInfo, setContactInfo] = useState('');

  // Checkboxes
  const [chkAge, setChkAge] = useState(false);
  const [chkQuota, setChkQuota] = useState(false);
  const [chkUsername, setChkUsername] = useState(false);
  const [chkSplit, setChkSplit] = useState(false);

  // Submit & tracking state
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [duplicatePrompt, setDuplicatePrompt] = useState('');
  const [activeJob, setActiveJob] = useState(null);
  const idemKeyRef = useRef(generateIdempotencyKey());

  const fetchStatus = useCallback(async () => {
    try {
      const data = await api.getRplusStatus();
      setStatusData(data);
    } catch {
      // keep previous status
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus();
    const timer = setInterval(fetchStatus, 15000);
    return () => clearInterval(timer);
  }, [fetchStatus]);

  // Poll active job status until finalized
  useEffect(() => {
    if (!activeJob) return undefined;
    if (['completed', 'failed_refunded', 'partial_refunded', 'needs_review'].includes(activeJob.status)) {
      return undefined;
    }
    const timer = setInterval(async () => {
      try {
        const res = await api.getRplusOrder(activeJob.id);
        if (res?.job) {
          setActiveJob(res.job);
          if (['completed', 'failed_refunded', 'partial_refunded'].includes(res.job.status)) {
            onRefreshUser?.();
            fetchStatus();
          }
        }
      } catch {
        // ignore transient poll error
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [activeJob, onRefreshUser, fetchStatus]);

  // Integer-only Baht parsing
  const handleBahtChange = (raw) => {
    const cleaned = String(raw || '').replace(/[^\d]/g, '');
    setBahtInput(cleaned);
    setChkSplit(false);
    setSubmitError('');
    idemKeyRef.current = generateIdempotencyKey();
  };

  const bahtNum = /^\d+$/.test(bahtInput) ? parseInt(bahtInput, 10) : 0;
  const effectiveRate = Number(statusData?.rplus_rate) || Number(rplusRate) || 4.5;
  const calcRobux = bahtNum >= 1 ? Math.floor(bahtNum * effectiveRate) : 0;
  const belowMinBaht = bahtInput.trim() !== '' && bahtNum < 1;

  const isOnline = Boolean(statusData?.online);
  const isMystrixProvider = statusData?.provider === 'mystrix2';
  const availableTotal = Number(statusData?.available_total_robux || 0);
  const maxSingleAccount = Number(statusData?.max_single_account_robux || 0);
  const effectiveMaxPerTx = Math.min(
    MAX_RPLUS_ROBUX,
    Number(statusData?.max_robux_per_tx) || MAX_RPLUS_ROBUX
  );
  const maxOrderRobux = Math.min(effectiveMaxPerTx, availableTotal);
  const needsSplit =
    !isMystrixProvider &&
    isOnline &&
    calcRobux > 0 &&
    calcRobux <= maxOrderRobux &&
    calcRobux > maxSingleAccount;

  const exceedsLimit = calcRobux > effectiveMaxPerTx;
  const exceedsStock = isOnline && calcRobux > availableTotal;
  const profileIneligible = Boolean(
    selectedProfile?.eligibility && selectedProfile.eligibility.eligible === false
  );

  // Debounced Roblox lookup
  const runLookup = useCallback(async (rawName) => {
    const q = String(rawName || '').trim().replace(/^@+/, '');
    setProfileConfirmed(false);
    if (q.length < 2) {
      setExactMatch(null);
      setCandidates([]);
      setSelectedProfile(null);
      setLookupError('');
      setShowCandidates(false);
      return;
    }
    setLookupBusy(true);
    setLookupError('');
    try {
      const data = await api.lookupRobloxUser(q);
      const ex = data?.exact || null;
      const cands = Array.isArray(data?.candidates) ? data.candidates : [];
      setExactMatch(ex);
      setCandidates(cands);
      if (ex) {
        setSelectedProfile(ex);
        setShowCandidates(false);
      } else {
        setSelectedProfile(null);
        setShowCandidates(cands.length > 0);
        if (cands.length === 0) {
          setLookupError('ไม่พบบัญชี Roblox ที่ตรงกับชื่อนี้ กรุณาตรวจสอบการสะกดอีกครั้ง');
        }
      }
    } catch (err) {
      setLookupError(err.message || 'ค้นหาบัญชี Roblox ไม่สำเร็จ');
      setSelectedProfile(null);
    } finally {
      setLookupBusy(false);
    }
  }, []);

  useEffect(() => {
    if (profileConfirmed) return undefined;
    const q = usernameQuery.trim();
    if (!q || q.length < 2) {
      setExactMatch(null);
      setCandidates([]);
      setSelectedProfile(null);
      setLookupError('');
      return undefined;
    }
    const t = setTimeout(() => runLookup(q), 550);
    return () => clearTimeout(t);
  }, [usernameQuery, profileConfirmed, runLookup]);

  const canSubmit =
    isOnline &&
    bahtNum >= 1 &&
    calcRobux >= 1 &&
    !exceedsLimit &&
    !exceedsStock &&
    !profileIneligible &&
    Boolean(selectedProfile && profileConfirmed) &&
    chkAge &&
    chkQuota &&
    chkUsername &&
    (!needsSplit || chkSplit) &&
    !submitting;

  const submitOrder = async ({ confirmDuplicate = false } = {}) => {
    setSubmitError('');
    setDuplicatePrompt('');

    if (!user) {
      onOpenAuth?.('login');
      return;
    }
    if (user.points < bahtNum) {
      setSubmitError(
        `ยอดเงินคงเหลือไม่เพียงพอ (ต้องใช้ ${bahtNum.toLocaleString('th-TH')} บาท แต่คุณมี ${Number(
          user.points || 0
        ).toLocaleString('th-TH')} บาท)`
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.createRplusOrder({
        baht_amount: bahtNum,
        roblox_user_id: selectedProfile.id,
        roblox_username: selectedProfile.username,
        roblox_display_name: selectedProfile.displayName,
        roblox_avatar_url: selectedProfile.avatarUrl,
        contact_info: contactInfo.trim(),
        split_confirmed: needsSplit ? chkSplit : false,
        confirm_duplicate: confirmDuplicate,
        idempotency_key: idemKeyRef.current,
      });
      if (res?.job) {
        setActiveJob(res.job);
        idemKeyRef.current = generateIdempotencyKey();
        onRefreshUser?.();
        fetchStatus();
      }
    } catch (err) {
      if (err?.data?.requires_duplicate_confirm) {
        setDuplicatePrompt(err.message);
      } else if (err?.data?.insufficient_points) {
        setSubmitError(err.message);
      } else {
        setSubmitError(err.message || 'สั่งซื้อไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
        fetchStatus();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-800 bg-[#0e1526] p-5 space-y-5">
      {/* Header + Guide Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <img src={ROBUX_ICON_URL} alt="Robux" className="h-9 w-9 shrink-0 object-contain" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-lg font-bold text-white">เติมโรพลัส (R+ อัตโนมัติ 24 ชม.)</h3>
              {loadingStatus ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-[11px] font-bold text-slate-300">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  กำลังเช็กสถานะ...
                </span>
              ) : isOnline ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/50 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                  ระบบอัตโนมัติออนไลน์
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/50 bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-bold text-rose-300">
                  <span className="h-2 w-2 rounded-full bg-rose-400" />
                  ออฟไลน์ชั่วคราว
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              เรทปัจจุบัน: <strong className="text-cyan-300">1 บาท = {effectiveRate} Robux</strong> •
              ใช้แค่ชื่อผู้ใช้ ไม่ต้องให้รหัสผ่าน
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowRplusGuide((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-400/15 px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-amber-400/25 transition"
        >
          <HelpCircle className="h-4 w-4" />
          วิธีเช็กอายุ 16+ และ Limit Receiver
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showRplusGuide ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {/* Live Stock & Queue Bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
          isOnline
            ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-100'
            : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
        }`}
      >
        {isOnline ? (
          <>
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-1.5">
                <Zap className="h-4 w-4 text-emerald-400" />
                <span>
                  สต็อกพร้อมส่งรวมทั้งหมด:{' '}
                  <strong className="text-white text-sm">
                    {availableTotal.toLocaleString('th-TH')} R$
                  </strong>
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-slate-300">
                <Clock className="h-3.5 w-3.5 text-cyan-400" />
                <span>
                  คิวรอส่งตอนนี้: <strong className="text-white">{statusData?.queue_count || 0}</strong> ออเดอร์
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={fetchStatus}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25"
            >
              <RefreshCw className="h-3 w-3" />
              รีเฟรชสต็อก
            </button>
          </>
        ) : (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 shrink-0 text-rose-400" />
              <span>
                <strong className="text-rose-300">ระบบอัตโนมัติออฟไลน์ชั่วคราว กรุณาติดต่อแอดมิน</strong>{' '}
                {statusData?.reason === 'out_of_stock'
                  ? '(สต็อก R+ หมดชั่วคราว)'
                  : statusData?.reason === 'paused'
                    ? '(แอดมินหยุดรับออเดอร์ชั่วคราว)'
                    : '(เครื่องจัดส่งกำลังเชื่อมต่อใหม่)'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onContact?.('สอบถามสถานะเติม Robux R+ (ระบบอัตโนมัติออฟไลน์ชั่วคราว)')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500/25 border border-rose-400/40 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-500/35"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              ติดต่อแอดมิน
            </button>
          </div>
        )}
      </div>

      {/* Stepper */}
      <div className="flex items-center gap-2 text-[11px] font-bold text-slate-400">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/20 border border-cyan-400/40 px-2.5 py-1 text-cyan-200">
          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-cyan-400 text-[10px] font-extrabold text-slate-950">
            1
          </span>
          กรอกข้อมูล & ยืนยันบัญชี
        </span>
        <span className="text-slate-600">—</span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 border border-slate-800 px-2.5 py-1">
          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-slate-700 text-[10px] text-white">
            2
          </span>
          ตัดเงินในกระเป๋า
        </span>
        <span className="text-slate-600">—</span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 border border-slate-800 px-2.5 py-1">
          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-slate-700 text-[10px] text-white">
            3
          </span>
          รับ Robux อัตโนมัติ
        </span>
      </div>

      {showRplusGuide && (
        <div className="rounded-xl border border-amber-400/35 bg-[#080c14] p-4 text-xs sm:text-sm leading-relaxed text-slate-200 whitespace-pre-wrap">
          {cfg.rplus_check_guide}
        </div>
      )}

      {/* Active Order Live Tracker */}
      {activeJob && (
        <div className="rounded-2xl border border-cyan-400/45 bg-cyan-950/30 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-display text-sm font-bold text-white">
              {activeJob.status === 'completed' ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-400" />
              ) : activeJob.status === 'failed_refunded' || activeJob.status === 'partial_refunded' ? (
                <XCircle className="h-5 w-5 text-amber-400" />
              ) : activeJob.status === 'needs_review' ? (
                <ShieldAlert className="h-5 w-5 text-rose-400" />
              ) : (
                <Loader2 className="h-5 w-5 text-cyan-400 animate-spin" />
              )}
              <span>
                ออเดอร์ #{activeJob.order_id} • @{activeJob.roblox_username} (
                {Number(activeJob.robux_amount).toLocaleString('th-TH')} R$)
              </span>
            </div>
            <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-bold text-cyan-300 border border-cyan-500/30">
              {activeJob.status === 'queued' && 'รอคิว'}
              {activeJob.status === 'claimed' && 'กำลังเตรียมจัดส่ง'}
              {activeJob.status === 'sending' && 'กำลังโอน Robux...'}
              {activeJob.status === 'completed' && 'จัดส่งสำเร็จครบแล้ว'}
              {activeJob.status === 'partial_refunded' && 'ส่งสำเร็จบางส่วน • คืนเงินส่วนที่เหลือแล้ว'}
              {activeJob.status === 'failed_refunded' && 'ส่งไม่สำเร็จ • คืนเงินเข้ากระเป๋าแล้ว'}
              {activeJob.status === 'needs_review' && 'รอแอดมินตรวจสอบ'}
            </span>
          </div>

          {activeJob.status === 'queued' && (
            <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-100">
              บันทึกออเดอร์ #{activeJob.order_id} เข้าคิวโอนเรียบร้อยแล้ว ระบบกำลังโอนให้ @{activeJob.roblox_username} โดยอัตโนมัติ (หน้านี้จะอัปเดตสถานะตามผลจริงทันที)
            </div>
          )}

          <div className="text-xs text-slate-300 space-y-1">
            <div>
              จัดส่งแล้ว:{' '}
              <strong className="text-emerald-300">
                {Number(activeJob.robux_sent || 0).toLocaleString('th-TH')} /{' '}
                {Number(activeJob.robux_amount || 0).toLocaleString('th-TH')} R$
              </strong>
              {activeJob.points_refunded > 0 && (
                <span className="ml-2 text-amber-300">
                  • คืนเงินแล้ว {Number(activeJob.points_refunded).toLocaleString('th-TH')} บาท
                </span>
              )}
            </div>
            {activeJob.failure_reason_th && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-amber-200">
                <strong>หมายเหตุ:</strong> {activeJob.failure_reason_th}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Recommended Packages */}
      <div className="space-y-2">
        <div className="text-xs font-bold text-slate-300">แพ็กเกจแนะนำ (กดเลือกเพื่อคำนวณทันที)</div>
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-7 gap-2">
          {cfg.rplus_packages.map((pkg) => {
            const p = Math.floor(Number(pkg) || 0);
            if (p < 10) return null;
            const rb = Math.floor(p * effectiveRate);
            const active = bahtNum === p;
            return (
              <button
                key={p}
                type="button"
                onClick={() => handleBahtChange(String(p))}
                className={`rounded-xl border p-2.5 text-center transition ${
                  active
                    ? 'border-cyan-400 bg-cyan-500/20 shadow-sm shadow-cyan-500/20'
                    : 'border-slate-800 bg-[#080c14] hover:border-slate-700'
                }`}
              >
                <div className="font-display text-sm font-extrabold text-white">
                  {p.toLocaleString('th-TH')}฿
                </div>
                <div className="mt-0.5 text-[11px] font-bold text-cyan-300">
                  {rb.toLocaleString('th-TH')} R$
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Baht Input + Calculated Robux */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-xl border border-slate-800 bg-[#080c14] p-4">
        <div className="space-y-2">
          <label className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
            <Calculator className="h-4 w-4 text-cyan-400" />
            ระบุงบประมาณ (บาท — จำนวนเต็มขั้นต่ำ 1 บาท ห้ามใส่ทศนิยม)
          </label>
          <input
            type="text"
            inputMode="numeric"
            value={bahtInput}
            onChange={(e) => handleBahtChange(e.target.value)}
            placeholder="เช่น 100"
            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm font-bold text-white outline-none focus:border-cyan-400"
          />
          <div className="text-[11px] text-slate-400">
            ขั้นต่ำ 1 บาท • สูงสุดไม่เกิน {effectiveMaxPerTx.toLocaleString('th-TH')} R$ ต่อออเดอร์
            {isMystrixProvider && statusData?.mystrix_mode === 'SIMULATION' && (
              <span className="ml-1.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                โหมดทดสอบ SIMULATION
              </span>
            )}
          </div>
          {belowMinBaht && (
            <div className="text-xs font-bold text-rose-400">
              กรุณากรอกขั้นต่ำ 1 บาทขึ้นไป
            </div>
          )}
          {exceedsLimit && (
            <div className="text-xs font-bold text-rose-400">
              เกินลิมิตสูงสุด {effectiveMaxPerTx.toLocaleString('th-TH')} R$ ต่อออเดอร์ กรุณาลดงบประมาณลง
            </div>
          )}
          {!exceedsLimit && exceedsStock && (
            <div className="text-xs font-bold text-rose-400">
              สต็อกรวมคงเหลือ {availableTotal.toLocaleString('th-TH')} R$ ไม่พอกับยอดนี้
            </div>
          )}
        </div>

        <div className="flex flex-col justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-4 text-center">
          <div className="mx-auto mb-1.5 inline-flex items-center rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
            เรทปัจจุบัน: {effectiveRate} R$/บาท
          </div>
          <div className="text-xs text-cyan-200">จำนวน Robux ที่จะได้รับ (R+)</div>
          <div className="mt-1 font-display text-3xl font-extrabold text-white">
            {calcRobux.toLocaleString('th-TH')} <span className="text-base text-cyan-300">R$</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            หักจากกระเป๋าเว็บ: <strong className="text-white">{bahtNum.toLocaleString('th-TH')} บาท</strong>
          </div>
        </div>
      </div>

      {/* Roblox Username Lookup & Avatar Confirmation */}
      <div className="space-y-3 rounded-xl border border-slate-800 bg-[#080c14] p-4">
        <div className="flex items-center justify-between gap-2">
          <label className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
            <UserCheck className="h-4 w-4 text-cyan-400" />
            {profileConfirmed && selectedProfile
              ? 'บัญชี Roblox ที่ยืนยันแล้ว'
              : 'ชื่อผู้ใช้ Roblox (Username)'}
          </label>
          <span className="text-[11px] text-slate-400">ไม่ต้องใส่รหัสผ่าน</span>
        </div>

        {profileConfirmed && selectedProfile ? (
          /* Confirmed Profile Card (Search bar hidden) */
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/55 bg-emerald-500/12 p-3.5 shadow-inner shadow-emerald-500/10">
            <div className="flex items-center gap-3.5 min-w-0">
              {selectedProfile.avatarUrl ? (
                <img
                  src={selectedProfile.avatarUrl}
                  alt={selectedProfile.username}
                  className="h-14 w-14 rounded-full border-2 border-emerald-400/70 bg-slate-900 object-cover shadow"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-emerald-400/50 bg-slate-800 text-sm font-bold text-slate-300">
                  R
                </div>
              )}
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-base font-extrabold text-white truncate">
                    {selectedProfile.displayName}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/50 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                    <Check className="h-3 w-3" />
                    ยืนยันบัญชีแล้ว
                  </span>
                </div>
                <div className="text-xs font-medium text-emerald-300 truncate">
                  @{selectedProfile.username}
                </div>
                {selectedProfile.eligibility && (
                  <div
                    className={`mt-1 inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                      selectedProfile.eligibility.eligible
                        ? 'bg-emerald-500/15 text-emerald-200 border border-emerald-500/30'
                        : 'bg-rose-500/20 text-rose-200 border border-rose-500/40'
                    }`}
                  >
                    {selectedProfile.eligibility.eligible
                      ? '✓ ตรวจสอบแล้ว: บัญชีนี้พร้อมรับโอน R+ 100%'
                      : `⚠ รับโอนไม่ได้: ${selectedProfile.eligibility.message || 'ไม่ผ่านเงื่อนไข R+'}`}
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setProfileConfirmed(false);
                setShowCandidates(false);
              }}
              className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-cyan-400/60 hover:text-white transition"
            >
              เปลี่ยนบัญชี
            </button>
          </div>
        ) : (
          <>
            <div className="relative flex gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={usernameQuery}
                  onChange={(e) => {
                    setUsernameQuery(e.target.value);
                    setProfileConfirmed(false);
                  }}
                  placeholder="เช่น koonnoood555"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-3.5 pr-9 py-2.5 text-sm font-bold text-white outline-none focus:border-cyan-400"
                />
                <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2">
                  {lookupBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
                  ) : selectedProfile ? (
                    <Check className="h-4 w-4 text-amber-300" />
                  ) : (
                    <Search className="h-4 w-4 text-slate-500" />
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => runLookup(usernameQuery)}
                disabled={lookupBusy || usernameQuery.trim().length < 2}
                className="rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3.5 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
              >
                ค้นหา
              </button>
            </div>

            {lookupError && <div className="text-xs text-rose-400">{lookupError}</div>}

            {/* Pending Confirmation Profile Preview Card */}
            {selectedProfile && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/45 bg-amber-500/10 p-3">
                <div className="flex items-center gap-3 min-w-0">
                  {selectedProfile.avatarUrl ? (
                    <img
                      src={selectedProfile.avatarUrl}
                      alt={selectedProfile.username}
                      className="h-12 w-12 rounded-full border border-amber-400/60 bg-slate-900 object-cover"
                    />
                  ) : (
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-800 text-xs font-bold text-slate-300">
                      R
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="font-display text-sm font-bold text-white truncate">
                      {selectedProfile.displayName}
                    </div>
                    <div className="text-xs text-amber-200 truncate">@{selectedProfile.username}</div>
                    <div className="text-[10px] text-amber-300/80">
                      ตรวจสอบรูปและชื่อให้ตรง แล้วกดยืนยันบัญชีนี้
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setProfileConfirmed(true);
                      setShowCandidates(false);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 shadow shadow-emerald-500/25 hover:bg-emerald-400 transition"
                  >
                    <Check className="h-3.5 w-3.5" />
                    ยืนยันบัญชีนี้
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (candidates.length > 0) {
                        setShowCandidates((v) => !v);
                      } else {
                        setUsernameQuery('');
                        setSelectedProfile(null);
                        setExactMatch(null);
                      }
                    }}
                    className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-slate-300 hover:text-white"
                  >
                    {candidates.length > 0
                      ? showCandidates
                        ? 'ซ่อนตัวเลือกอื่น'
                        : 'ไม่ใช่บัญชีนี้?'
                      : 'ค้นหาใหม่'}
                  </button>
                </div>
              </div>
            )}

            {/* Up to 5 Alternative Candidates */}
            {showCandidates && candidates.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="text-[11px] font-bold text-amber-300">
                  เลือกบัญชีที่ตรงกับตัวละครของคุณ (แสดงสูงสุด 5 บัญชีใกล้เคียง):
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {candidates.slice(0, 5).map((c) => {
                    const isSel = selectedProfile?.id === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSelectedProfile(c);
                          setProfileConfirmed(true);
                          setShowCandidates(false);
                        }}
                        className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition ${
                          isSel
                            ? 'border-emerald-400 bg-emerald-500/15'
                            : 'border-slate-800 bg-slate-900/80 hover:border-cyan-400/60'
                        }`}
                      >
                        {c.avatarUrl ? (
                          <img
                            src={c.avatarUrl}
                            alt={c.username}
                            className="h-9 w-9 rounded-full border border-slate-700 object-cover bg-slate-800"
                          />
                        ) : (
                          <div className="h-9 w-9 rounded-full bg-slate-800" />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">{c.displayName}</div>
                          <div className="text-[11px] text-slate-400 truncate">@{c.username}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}

        {/* Optional Contact Info */}
        <div className="pt-2 space-y-1.5">
          <label className="block text-xs font-bold text-slate-300">
            ช่องทางติดต่อกลับ (ไม่บังคับ)
          </label>
          <input
            type="text"
            value={contactInfo}
            onChange={(e) => setContactInfo(e.target.value)}
            placeholder="LINE / Discord / เบอร์โทร"
            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-400"
          />
        </div>
      </div>

      {/* Split Delivery Warning & Required Confirmation */}
      {needsSplit && (
        <div className="rounded-xl border border-amber-400/50 bg-amber-500/10 p-4 space-y-2.5">
          <div className="flex items-start gap-2.5 text-xs text-amber-100">
            <Split className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold text-amber-300">
                แจ้งเตือน: ออเดอร์นี้จะถูกแบ่งส่งหลายรอบข้ามบัญชีส่ง (Split Delivery)
              </div>
              <p className="leading-relaxed text-amber-100/90">
                เนื่องจากยอด {calcRobux.toLocaleString('th-TH')} R$ เกินโควต้าคงเหลือของบัญชีส่ง 1 ตัว (สูงสุดต่อบัญชีตอนนี้{' '}
                {maxSingleAccount.toLocaleString('th-TH')} R$) ระบบจะโอนจากบัญชีแรกให้เต็มยอดที่ส่งได้ แล้วใช้อีกบัญชีส่งส่วนที่เหลือให้ครบอัตโนมัติ
                <strong className="text-white">
                  {' '}
                  หากรอบแรกส่งเข้าแล้วแต่รอบถัดไปส่งไม่ได้เนื่องจากบัญชีของคุณติดลิมิตรับ Robux ทางร้านจะคืนเป็นยอดเงินเข้ากระเป๋าเว็บ
                  ให้เฉพาะส่วนที่ยังไม่ได้รับเท่านั้น
                </strong>
              </p>
            </div>
          </div>
          <label className="flex items-start gap-2.5 cursor-pointer text-xs font-bold text-amber-200 pl-6">
            <input
              type="checkbox"
              checked={chkSplit}
              onChange={(e) => setChkSplit(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-amber-400"
            />
            <span>รับทราบและยืนยันการแบ่งส่งหลายรอบ รวมถึงเงื่อนไขคืนเงินเข้ากระเป๋าเว็บเฉพาะยอดที่ยังไม่ได้รับ</span>
          </label>
        </div>
      )}

      {/* 3 Required Confirmation Checkboxes */}
      <div className="space-y-2 rounded-xl border border-slate-800 bg-[#080c14] p-4 text-xs text-slate-300">
        <label className="flex items-start gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={chkAge}
            onChange={(e) => setChkAge(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded accent-cyan-400"
          />
          <span>บัญชีอายุ 16+ ปีขึ้นไป และสั่งไม่เกินสิทธิ์ลิมิตของบัญชี</span>
        </label>
        <label className="flex items-start gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={chkQuota}
            onChange={(e) => setChkQuota(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded accent-cyan-400"
          />
          <span>เช็คโควต้ารับ Robux รายวัน/รายเดือนคงเหลือแล้ว และยอมรับข้อตกลงร้าน</span>
        </label>
        <label className="flex items-start gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={chkUsername}
            onChange={(e) => setChkUsername(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded accent-cyan-400"
          />
          <span>ยืนยันชื่อ Username และรูปโปรไฟล์ถูกต้องแล้ว (ขอรับผิดชอบเองหากกรอกผิด)</span>
        </label>
      </div>

      {/* Wallet Balance Notice */}
      {user && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/60 px-3.5 py-2.5 text-xs">
          <span className="flex items-center gap-1.5 text-slate-300">
            <Wallet className="h-4 w-4 text-cyan-400" />
            ยอดคงเหลือของคุณ:{' '}
            <strong className="text-white">{Number(user.points || 0).toLocaleString('th-TH')} บาท</strong>
          </span>
          {user.points < bahtNum && (
            <button
              type="button"
              onClick={() => onOpenWallet?.()}
              className="rounded-lg bg-cyan-500/20 border border-cyan-400/40 px-2.5 py-1 text-[11px] font-bold text-cyan-200 hover:bg-cyan-500/30"
            >
              + เติมเงินเพิ่ม
            </button>
          )}
        </div>
      )}

      {submitError && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-500/45 bg-rose-500/10 p-3 text-xs text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
          <span>{submitError}</span>
        </div>
      )}

      {/* Duplicate Order Confirmation Box */}
      {duplicatePrompt && (
        <div className="rounded-xl border border-amber-400/50 bg-amber-500/15 p-3.5 space-y-2.5 text-xs text-amber-100">
          <div className="font-bold text-amber-300">{duplicatePrompt}</div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => submitOrder({ confirmDuplicate: true })}
              disabled={submitting}
              className="rounded-lg bg-amber-400 px-3.5 py-1.5 font-bold text-slate-950 hover:brightness-110"
            >
              ยืนยันสั่งเพิ่มอีกยอด
            </button>
            <button
              type="button"
              onClick={() => setDuplicatePrompt('')}
              className="rounded-lg border border-slate-600 bg-slate-900 px-3 py-1.5 font-bold text-slate-300 hover:text-white"
            >
              ยกเลิก
            </button>
          </div>
        </div>
      )}

      {/* Primary Submit Button */}
      {!isOnline ? (
        <button
          type="button"
          disabled
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/40 bg-slate-900 py-3.5 font-display text-sm font-bold text-rose-300 opacity-80 cursor-not-allowed"
        >
          <Lock className="h-4 w-4" />
          ระบบอัตโนมัติออฟไลน์ชั่วคราว กรุณาติดต่อแอดมิน
        </button>
      ) : !user ? (
        <button
          type="button"
          onClick={() => onOpenAuth?.('login')}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 py-3.5 font-display text-sm font-bold text-white shadow-lg shadow-cyan-500/25 hover:brightness-110 transition"
        >
          เข้าสู่ระบบเพื่อสั่งซื้อ Robux R+ ({bahtNum.toLocaleString('th-TH')} บาท)
        </button>
      ) : (
        <button
          type="button"
          disabled={!canSubmit}
          onClick={() => submitOrder({ confirmDuplicate: false })}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 py-3.5 font-display text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 hover:brightness-110 transition disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              กำลังสร้างออเดอร์...
            </>
          ) : (
            <>
              <Zap className="h-4 w-4" />
              ซื้อ {calcRobux.toLocaleString('th-TH')} R$ ({bahtNum.toLocaleString('th-TH')} บาท)
            </>
          )}
        </button>
      )}
    </div>
  );
}
