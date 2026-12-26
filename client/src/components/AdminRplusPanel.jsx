import { useEffect, useState, useCallback } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Loader2,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Wallet,
  Zap,
} from 'lucide-react';
import { api } from '../api.js';

const STATUS_META = {
  queued: { label: 'รอคิว', cls: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200' },
  claimed: { label: 'Worker รับงานแล้ว', cls: 'border-blue-500/40 bg-blue-500/15 text-blue-200' },
  sending: { label: 'กำลังกด Send...', cls: 'border-indigo-500/40 bg-indigo-500/15 text-indigo-200' },
  completed: { label: 'สำเร็จ', cls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200' },
  partial_refunded: { label: 'ส่งบางส่วน + คืนเงินส่วนที่เหลือ', cls: 'border-amber-500/40 bg-amber-500/15 text-amber-200' },
  failed_refunded: { label: 'ส่งไม่สำเร็จ + คืนเงินแล้ว', cls: 'border-slate-600 bg-slate-800 text-slate-300' },
  needs_review: { label: 'ต้องตรวจสอบด่วน', cls: 'border-rose-500/50 bg-rose-500/20 text-rose-200' },
};

export default function AdminRplusPanel({ onToast }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState('');
  const [secretInput, setSecretInput] = useState('');
  const [provider, setProvider] = useState('ddc_worker');
  const [mystrixBaseUrl, setMystrixBaseUrl] = useState('https://social24.mystrix2.me');
  const [mystrixApiKey, setMystrixApiKey] = useState('');
  const [mystrixMode, setMystrixMode] = useState('LIVE');
  const [configHydrated, setConfigHydrated] = useState(false);

  const load = useCallback(async (forceRefresh = false) => {
    try {
      const res = await api.getAdminRplusOverview(forceRefresh);
      setData(res);
      if (!configHydrated && res) {
        setProvider(res.provider === 'mystrix2' ? 'mystrix2' : 'ddc_worker');
        if (res.mystrix_config?.base_url) setMystrixBaseUrl(res.mystrix_config.base_url);
        if (res.mystrix_config?.mode) setMystrixMode(res.mystrix_config.mode);
        setConfigHydrated(true);
      }
    } catch (err) {
      onToast?.(err.message || 'โหลดข้อมูล R+ ไม่สำเร็จ', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast, configHydrated]);

  useEffect(() => {
    load(false);
    const t = setInterval(() => load(false), 15000);
    return () => clearInterval(t);
  }, [load]);

  const handleSaveProviderConfig = async () => {
    setBusyAction('provider');
    try {
      await api.saveAdminRplusProviderConfig({
        provider,
        base_url: mystrixBaseUrl.trim() || 'https://social24.mystrix2.me',
        mode: mystrixMode,
        api_key: mystrixApiKey.trim(),
      });
      setMystrixApiKey('');
      onToast?.(
        provider === 'mystrix2'
          ? `บันทึกตั้งค่า Social24 Mystrix2 API (${mystrixMode}) เรียบร้อย`
          : 'สลับกลับไปใช้ระบบ DDC Worker เรียบร้อย'
      );
      await load(true);
    } catch (err) {
      onToast?.(err.message || 'บันทึกการตั้งค่าไม่สำเร็จ', 'error');
    } finally {
      setBusyAction('');
    }
  };

  const handleTestMystrix = async () => {
    setBusyAction('mystrix_test');
    try {
      const res = await api.testAdminRplusMystrix();
      const meta = res?.availability?.mystrix_meta;
      onToast?.(
        `เชื่อมต่อ Mystrix2 สำเร็จ! แพ็กเกจ ${meta?.package_code || '-'} • พร้อมส่ง ${Number(
          res?.availability?.available_total_robux || 0
        ).toLocaleString('th-TH')} R$ (สูงสุด ${meta?.max_robux_per_tx || 500} R$/บิล)`
      );
      await load(false);
    } catch (err) {
      onToast?.(err.message || 'ทดสอบเชื่อมต่อ Mystrix2 ไม่สำเร็จ', 'error');
    } finally {
      setBusyAction('');
    }
  };

  const handleTogglePause = async () => {
    const nextPaused = !data?.availability?.paused;
    setBusyAction('pause');
    try {
      await api.setAdminRplusPause(nextPaused);
      onToast?.(nextPaused ? 'หยุดรับออเดอร์ R+ อัตโนมัติชั่วคราวแล้ว' : 'เปิดรับออเดอร์ R+ อัตโนมัติแล้ว');
      await load();
    } catch (err) {
      onToast?.(err.message || 'อัปเดตสถานะไม่สำเร็จ', 'error');
    } finally {
      setBusyAction('');
    }
  };

  const handleSaveSecret = async () => {
    if (secretInput.trim().length < 16) {
      onToast?.('Worker Secret ต้องยาวอย่างน้อย 16 ตัวอักษร', 'error');
      return;
    }
    setBusyAction('secret');
    try {
      await api.setAdminRplusWorkerSecret(secretInput.trim());
      setSecretInput('');
      onToast?.('บันทึก RPLUS Worker Secret เรียบร้อยแล้ว');
      await load();
    } catch (err) {
      onToast?.(err.message || 'บันทึก Secret ไม่สำเร็จ', 'error');
    } finally {
      setBusyAction('');
    }
  };

  const handleResolve = async (jobId, action) => {
    const labelMap = {
      complete: 'ยืนยันว่าส่ง Robux ครบแล้ว?',
      refund_remaining: 'ยืนยันคืน Points ส่วนที่ยังไม่ถูกส่งให้ลูกค้า?',
      requeue: 'นำออเดอร์นี้กลับเข้าคิวให้ DDC Worker ทำใหม่?',
    };
    if (!window.confirm(labelMap[action] || 'ยืนยันดำเนินการ?')) return;
    setBusyAction(`job-${jobId}`);
    try {
      await api.resolveAdminRplusJob(jobId, action);
      onToast?.('ดำเนินการกับออเดอร์เรียบร้อยแล้ว');
      await load();
    } catch (err) {
      onToast?.(err.message || 'ดำเนินการไม่สำเร็จ', 'error');
    } finally {
      setBusyAction('');
    }
  };

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-16 text-slate-400 text-sm gap-2">
        <Loader2 className="h-5 w-5 animate-spin text-cyan-400" />
        กำลังโหลดระบบคิว R+ อัตโนมัติ...
      </div>
    );
  }

  const avail = data?.availability || {};
  const accounts = avail.accounts || [];
  const jobs = data?.jobs || [];

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header + Emergency Pause */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg sm:text-xl font-extrabold text-white flex items-center gap-2">
            <Zap className="h-5 w-5 text-emerald-400" />
            ระบบคิว Robux R+ อัตโนมัติ (DDC Worker)
          </h2>
          <p className="text-xs text-slate-400">
            มอนิเตอร์เครื่อง DDC, สต็อกโควต้าทั้ง 4 ไอดี, ปุ่ม Emergency Stop และจัดการงานที่ต้องตรวจสอบ
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => load(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            รีเฟรชสต็อกสด
          </button>
          <button
            type="button"
            disabled={busyAction === 'pause'}
            onClick={handleTogglePause}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              avail.paused
                ? 'bg-emerald-500 text-slate-950 hover:brightness-110'
                : 'bg-rose-500/20 border border-rose-500/50 text-rose-200 hover:bg-rose-500/30'
            }`}
          >
            {avail.paused ? <PlayCircle className="h-4 w-4" /> : <PauseCircle className="h-4 w-4" />}
            {avail.paused ? 'เปิดรับออเดอร์ R+ ต่อ' : 'หยุดรับออเดอร์ชั่วคราว (Emergency Stop)'}
          </button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-slate-800 bg-[#0e1526] p-4">
          <div className="text-[11px] text-slate-400">สถานะหน้าร้าน</div>
          <div className={`mt-1 font-display text-base font-extrabold ${avail.online ? 'text-emerald-300' : 'text-rose-300'}`}>
            {avail.online ? '🟢 ออนไลน์' : `🔴 ออฟไลน์ (${avail.reason || '-'})`}
          </div>
          <div className="mt-1 text-[10px] text-slate-500 truncate">
            Heartbeat: {avail.last_heartbeat_at ? new Date(avail.last_heartbeat_at).toLocaleTimeString('th-TH') : 'ยังไม่เคยเชื่อมต่อ'}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#0e1526] p-4">
          <div className="text-[11px] text-slate-400">สต็อกพร้อมส่งรวม</div>
          <div className="mt-1 font-display text-xl font-extrabold text-white">
            {Number(avail.available_total_robux || 0).toLocaleString('th-TH')}{' '}
            <span className="text-xs text-cyan-300">R$</span>
          </div>
          <div className="mt-1 text-[10px] text-slate-500">
            สูงสุด/1 ไอดี: {Number(avail.max_single_account_robux || 0).toLocaleString('th-TH')} R$
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#0e1526] p-4">
          <div className="text-[11px] text-slate-400">คิวที่กำลังรอ/ส่ง</div>
          <div className="mt-1 font-display text-xl font-extrabold text-cyan-300">
            {Number(avail.queue_count || 0)} ออเดอร์
          </div>
          <div className="mt-1 text-[10px] text-slate-500">
            จองยอดไว้: {Number(avail.reserved_robux || 0).toLocaleString('th-TH')} R$
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#0e1526] p-4">
          <div className="text-[11px] text-slate-400">Worker Secret</div>
          <div className={`mt-1 font-display text-base font-extrabold ${data?.worker_secret_configured ? 'text-emerald-300' : 'text-amber-300'}`}>
            {data?.worker_secret_configured ? 'ตั้งค่าแล้ว' : 'ยังไม่ตั้งค่า'}
          </div>
          <div className="mt-1 text-[10px] text-slate-500">
            ใช้ยืนยันตัวตนระหว่าง DDC & Railway
          </div>
        </div>
      </div>

      {/* Provider & Social24 Mystrix2 API Config */}
      <div className="rounded-2xl border border-cyan-500/35 bg-[#0e1526] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-extrabold text-white flex items-center gap-2">
              <Zap className="h-4 w-4 text-cyan-400" />
              เลือกช่องทางจัดส่ง Robux R+ อัตโนมัติ (Provider)
            </h3>
            <p className="text-[11px] text-slate-400">
              สลับระหว่าง Social24 Mystrix2 API (แนะนำ — โอนผ่าน API 100% ไม่ต้องเปิดเครื่อง DDC) หรือ DDC Worker เดิม
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-slate-700 bg-slate-900 p-1">
            <button
              type="button"
              onClick={() => setProvider('mystrix2')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                provider === 'mystrix2'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Social24 Mystrix2 API
            </button>
            <button
              type="button"
              onClick={() => setProvider('ddc_worker')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                provider === 'ddc_worker'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              DDC Worker (เดิม)
            </button>
          </div>
        </div>

        {provider === 'mystrix2' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-300">
                X-API-Key (rbx_live_...)
              </label>
              <input
                type="password"
                value={mystrixApiKey}
                onChange={(e) => setMystrixApiKey(e.target.value)}
                placeholder={
                  data?.mystrix_config?.has_api_key
                    ? `บันทึกแล้ว: ${data.mystrix_config.masked_api_key} (เว้นว่างถ้าไม่เปลี่ยน)`
                    : 'วาง rbx_live_... ที่นี่'
                }
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-300">
                โหมดการโอน (Mode)
              </label>
              <select
                value={mystrixMode}
                onChange={(e) => setMystrixMode(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white outline-none focus:border-cyan-400"
              >
                <option value="LIVE">LIVE — โอน Robux จริง</option>
                <option value="SIMULATION">SIMULATION — โหมดทดสอบ (ไม่ตัด Robux จริง)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-300">
                Base URL
              </label>
              <input
                type="text"
                value={mystrixBaseUrl}
                onChange={(e) => setMystrixBaseUrl(e.target.value)}
                placeholder="https://social24.mystrix2.me"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
              />
            </div>
          </div>
        )}

        {avail.mystrix_meta && data?.provider === 'mystrix2' && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>
              แพ็กเกจ: <strong>{avail.mystrix_meta.package_code || '-'}</strong>
              {avail.mystrix_meta.days_remaining != null && ` (เหลือ ${avail.mystrix_meta.days_remaining} วัน)`}
            </span>
            <span>•</span>
            <span>
              เพดานต่อบิล: <strong>{Number(avail.mystrix_meta.max_robux_per_tx || 500).toLocaleString('th-TH')} R$</strong>
            </span>
            {avail.mystrix_meta.monthly_robux_amount && (
              <>
                <span>•</span>
                <span>
                  โควต้ารายเดือน:{' '}
                  <strong>
                    {avail.mystrix_meta.monthly_robux_amount.unlimited
                      ? 'ไม่จำกัด'
                      : `เหลือ ${Number(avail.mystrix_meta.monthly_robux_amount.remaining || 0).toLocaleString('th-TH')} R$`}
                  </strong>
                </span>
              </>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyAction === 'provider'}
            onClick={handleSaveProviderConfig}
            className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-extrabold text-slate-950 hover:brightness-110 disabled:opacity-50"
          >
            {busyAction === 'provider' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            บันทึกการตั้งค่า Provider
          </button>
          {provider === 'mystrix2' && (
            <button
              type="button"
              disabled={busyAction === 'mystrix_test'}
              onClick={handleTestMystrix}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/45 bg-emerald-500/15 px-4 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
            >
              {busyAction === 'mystrix_test' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              ทดสอบเชื่อมต่อ & ดึงสต็อกสด
            </button>
          )}
        </div>
      </div>

      {/* Worker Secret Config */}
      <div className="rounded-2xl border border-slate-800 bg-[#0e1526] p-4 space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
          <KeyRound className="h-4 w-4 text-amber-400" />
          ตั้งค่า RPLUS Worker Secret (หรือกำหนดผ่าน Railway ENV: <code className="text-cyan-300">RPLUS_WORKER_SECRET</code>)
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            type="password"
            value={secretInput}
            onChange={(e) => setSecretInput(e.target.value)}
            placeholder="กรอกรหัสลับอย่างน้อย 16 ตัวอักษร เพื่อเชื่อมต่อ DDC Worker..."
            className="flex-1 min-w-[220px] rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
          />
          <button
            type="button"
            disabled={busyAction === 'secret'}
            onClick={handleSaveSecret}
            className="rounded-xl bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 hover:brightness-110 disabled:opacity-50"
          >
            บันทึก Secret
          </button>
        </div>
      </div>

      {/* 4 Sender Accounts Table */}
      <div className="rounded-2xl border border-slate-800 bg-[#0e1526] p-4 space-y-3">
        <div className="font-display text-sm font-bold text-white">
          สถานะไอดีส่งบน DDC ({accounts.length} บัญชี)
        </div>
        {accounts.length === 0 ? (
          <div className="text-xs text-slate-400 py-3">
            ยังไม่ได้รับข้อมูลบัญชีจาก DDC Worker (เมื่อรัน Worker บนเครื่อง DDC ข้อมูลยอดคงเหลือและโควต้า 5k/วัน, 10k/เดือน ของทั้ง 4 ไอดีจะขึ้นที่นี่อัตโนมัติ)
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {accounts.map((acc) => (
              <div key={acc.label} className="rounded-xl border border-slate-800 bg-[#080c14] p-3 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white">{acc.label}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      acc.status === 'ready'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {acc.status}
                  </span>
                </div>
                {acc.roblox_username && (
                  <div className="text-[11px] text-slate-400">@{acc.roblox_username}</div>
                )}
                <div className="pt-1 text-slate-300 space-y-0.5 text-[11px]">
                  <div>คงเหลือ: <strong className="text-white">{acc.balance.toLocaleString('th-TH')} R$</strong></div>
                  <div>โควต้าวันนี้เหลือ: <strong className="text-cyan-300">{acc.daily_left.toLocaleString('th-TH')} R$</strong></div>
                  <div>โควต้า 30 วันเหลือ: <strong className="text-amber-300">{acc.monthly_left.toLocaleString('th-TH')} R$</strong></div>
                  <div className="pt-1 border-t border-slate-800">
                    พร้อมส่งจริง: <strong className="text-emerald-300">{acc.usable_robux.toLocaleString('th-TH')} R$</strong>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Jobs Queue Table */}
      <div className="rounded-2xl border border-slate-800 bg-[#0e1526] p-4 space-y-3">
        <div className="font-display text-sm font-bold text-white">
          รายการคิว R+ ล่าสุด ({jobs.length})
        </div>
        {jobs.length === 0 ? (
          <div className="text-xs text-slate-400 py-4 text-center">ยังไม่มีออเดอร์ R+</div>
        ) : (
          <div className="space-y-2.5">
            {jobs.map((job) => {
              const meta = STATUS_META[job.status] || { label: job.status, cls: 'border-slate-700 bg-slate-800 text-slate-300' };
              const canResolve = ['needs_review', 'queued', 'claimed', 'sending'].includes(job.status);
              return (
                <div
                  key={job.id}
                  className="rounded-xl border border-slate-800 bg-[#080c14] p-3.5 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display font-bold text-white">
                        #{job.order_id} • @{job.roblox_username}
                      </span>
                      <span className="text-cyan-300 font-bold">
                        {Number(job.robux_sent || 0).toLocaleString('th-TH')}/{Number(job.robux_amount || 0).toLocaleString('th-TH')} R$
                      </span>
                      <span className="text-slate-400">
                        ({Number(job.baht_amount || 0).toLocaleString('th-TH')} Points • ผู้ซื้อ: {job.buyer_username || `#${job.user_id}`})
                      </span>
                      {job.is_split ? (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                          Split
                        </span>
                      ) : null}
                    </div>
                    <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${meta.cls}`}>
                      {meta.label}
                    </span>
                  </div>

                  {job.transfers && job.transfers.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-300">
                      {job.transfers.map((tr) => (
                        <span
                          key={tr.id}
                          className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5"
                        >
                          รอบ {tr.seq_no}: {tr.sender_account_label} ส่ง {Number(tr.robux_amount).toLocaleString('th-TH')} R$ (Tx: {tr.roblox_tx_id})
                        </span>
                      ))}
                    </div>
                  )}

                  {job.failure_reason_th && (
                    <div className="flex items-start gap-1.5 text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400 mt-0.5" />
                      <span>
                        {job.failure_reason_th}
                        {job.points_refunded > 0 && ` (คืน ${job.points_refunded} Points แล้ว)`}
                      </span>
                    </div>
                  )}

                  {canResolve && (
                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-800/80">
                      <button
                        type="button"
                        disabled={busyAction === `job-${job.id}`}
                        onClick={() => handleResolve(job.id, 'complete')}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 border border-emerald-500/40 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/30"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        ยืนยันส่งครบแล้ว
                      </button>
                      <button
                        type="button"
                        disabled={busyAction === `job-${job.id}`}
                        onClick={() => handleResolve(job.id, 'refund_remaining')}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 border border-amber-500/40 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/30"
                      >
                        <Wallet className="h-3.5 w-3.5" />
                        คืน Points ส่วนที่เหลือ
                      </button>
                      <button
                        type="button"
                        disabled={busyAction === `job-${job.id}`}
                        onClick={() => handleResolve(job.id, 'requeue')}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:bg-slate-700"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        ส่งเข้าคิวใหม่
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
