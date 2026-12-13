import { useEffect, useState, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck,
  LogOut,
  Plus,
  List,
  Sparkles,
  Settings,
  Upload,
  FileJson,
  Trash2,
  Pencil,
  RefreshCw,
  Download,
  ExternalLink,
  Check,
  AlertTriangle,
  Loader2,
  ArrowLeft,
  ArrowRight,
  Lock,
  ArrowUpDown,
  Search,
  Layers,
  X,
} from 'lucide-react';
import { api, getAdminToken, setAdminToken, formatBaht } from '../api.js';

const EMPTY_FORM = {
  id: null,
  game: 'golden_spatula',
  code: '',
  title: '',
  status: 'available',
  price_cash: '',
  allow_installment: 'auto', // auto | true | false
  installment_down: '',
  installment_months: '',
  installment_monthly: '',
  installment_interest: '',
  installment_max_months: '',
  installment_note: '',
  rank_label: '',
  bind_status: '',
  description: '',
  images: [],
  counts: {},
  owned_items: [],
};

export default function AdminPage() {
  const [authed, setAuthed] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [turnstileSiteKey, setTurnstileSiteKey] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const turnstileRef = useRef(null);
  const turnstileWidgetId = useRef(null);

  const [tab, setTab] = useState('listings'); // listings | editor | tft | settings
  const [toast, setToast] = useState(null);

  // Listings
  const [listings, setListings] = useState([]);
  const [loadingListings, setLoadingListings] = useState(false);
  const [adminSort, setAdminSort] = useState('id_desc'); // id_desc | id_asc | price_asc | price_desc | status
  const [adminSearch, setAdminSearch] = useState('');

  // Bulk Add modal
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkFiles, setBulkFiles] = useState([]); // Array<{ file, kind: 'image'|'info'|'price'|'unknown', code, price }>
  const [bulkImporting, setBulkImporting] = useState(false);
  const [bulkReport, setBulkReport] = useState(null);

  // Editor
  const [form, setForm] = useState(EMPTY_FORM);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [imageNameMap, setImageNameMap] = useState({});
  const [parsingHandoff, setParsingHandoff] = useState(false);
  const [uploadedHandoffFiles, setUploadedHandoffFiles] = useState([]);
  const [handoffWarnings, setHandoffWarnings] = useState([]);
  const [priceJsonText, setPriceJsonText] = useState('');
  const [uploadedPriceFileName, setUploadedPriceFileName] = useState('');
  const [savingListing, setSavingListing] = useState(false);

  // TFT Sync
  const [tftStats, setTftStats] = useState({ total: 0, in_stock: 0 });
  const [sheetUrl, setSheetUrl] = useState('');
  const [syncingRiot, setSyncingRiot] = useState(false);
  const [syncingSheet, setSyncingSheet] = useState(false);
  const [sheetSyncReport, setSheetSyncReport] = useState(null);

  // Settings
  const [settings, setSettings] = useState({});
  const [savingSettings, setSavingSettings] = useState(false);
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [changingPw, setChangingPw] = useState(false);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    if (!getAdminToken()) {
      setCheckingAuth(false);
      return;
    }
    api
      .adminMe()
      .then(() => setAuthed(true))
      .catch(() => setAdminToken(''))
      .finally(() => setCheckingAuth(false));
  }, []);

  const loadDashboardData = useCallback(async () => {
    setLoadingListings(true);
    try {
      const [listData, setData, tftData] = await Promise.all([
        api.getAdminListings(),
        api.getAdminSettings(),
        api.getTftChibis({ show_all: true }),
      ]);
      setListings(listData.listings || []);
      setSettings(setData || {});
      setSheetUrl(setData?.tft_sheet_csv_url || '');
      setTftStats(tftData.stats || { total: 0, in_stock: 0 });
    } catch (err) {
      if (err.status === 401) {
        setAdminToken('');
        setAuthed(false);
      }
    } finally {
      setLoadingListings(false);
    }
  }, []);

  useEffect(() => {
    if (authed) loadDashboardData();
  }, [authed, loadDashboardData]);

  useEffect(() => {
    api
      .getPublicSettings()
      .then((s) => {
        if (s?.turnstile_site_key) setTurnstileSiteKey(s.turnstile_site_key);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (authed || checkingAuth || !turnstileSiteKey || !turnstileRef.current) return;

    const renderWidget = () => {
      if (!window.turnstile || !turnstileRef.current) return;
      if (turnstileWidgetId.current !== null) {
        try {
          window.turnstile.remove(turnstileWidgetId.current);
        } catch {
          // ignore
        }
      }
      turnstileWidgetId.current = window.turnstile.render(turnstileRef.current, {
        sitekey: turnstileSiteKey,
        theme: 'dark',
        callback: (token) => setTurnstileToken(token),
        'expired-callback': () => setTurnstileToken(''),
        'error-callback': () => setTurnstileToken(''),
      });
    };

    if (window.turnstile) {
      renderWidget();
      return;
    }

    const existing = document.querySelector('script[data-turnstile="1"]');
    if (existing) {
      existing.addEventListener('load', renderWidget);
      return () => existing.removeEventListener('load', renderWidget);
    }

    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.dataset.turnstile = '1';
    script.onload = renderWidget;
    document.head.appendChild(script);
  }, [authed, checkingAuth, turnstileSiteKey]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError('');
    if (turnstileSiteKey && !turnstileToken) {
      setLoginError('กรุณายืนยันตัวตน Cloudflare Anti-Bot ด้านล่างก่อน');
      return;
    }
    setLoggingIn(true);
    try {
      const { token } = await api.adminLogin(password, turnstileToken);
      setAdminToken(token);
      setPassword('');
      setTurnstileToken('');
      setAuthed(true);
    } catch (err) {
      setLoginError(err.message || 'เข้าสู่ระบบไม่สำเร็จ');
      if (window.turnstile && turnstileWidgetId.current !== null) {
        try {
          window.turnstile.reset(turnstileWidgetId.current);
          setTurnstileToken('');
        } catch {
          // ignore
        }
      }
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = () => {
    setAdminToken('');
    setAuthed(false);
  };

  // ========================
  // LISTINGS HANDLERS
  // ========================

  const handleQuickStatus = async (id, status) => {
    try {
      const updated = await api.updateListingStatus(id, status);
      setListings((prev) => prev.map((it) => (it.id === id ? updated : it)));
      showToast(`อัปเดตสถานะ ${updated.code} เรียบร้อย`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`ยืนยันลบรายการ ${item.code} (${item.title})?`)) return;
    try {
      await api.deleteListing(item.id);
      setListings((prev) => prev.filter((it) => it.id !== item.id));
      showToast(`ลบ ${item.code} แล้ว`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const startNewListing = () => {
    setForm(EMPTY_FORM);
    setImageNameMap({});
    setUploadedHandoffFiles([]);
    setHandoffWarnings([]);
    setPriceJsonText('');
    setUploadedPriceFileName('');
    setTab('editor');
  };

  const detectClientCode = (filename = '') => {
    const base = String(filename).split(/[\\/]/).pop() || '';
    const exported = base.match(/^(\d{6,10})_([A-Za-z]*\d+)exported\./i);
    if (exported) {
      const rawId = exported[2].toUpperCase();
      return {
        code: rawId.startsWith('GS') ? rawId : `GS${rawId.padStart(4, '0')}`,
        price: parseInt(exported[1], 10),
      };
    }
    const gs = base.match(/GS#?(\d{2,6})/i);
    if (gs) return { code: `GS${gs[1].padStart(4, '0')}`, price: null };
    const num = base.match(/(?:^|[_\-\s])(\d{3,4})(?:\D|$)/);
    if (num) return { code: `GS${num[1].padStart(4, '0')}`, price: null };
    return { code: null, price: null };
  };

  const handleBulkFilesSelected = async (e, hintKind) => {
    const picked = Array.from(e.target.files || []);
    if (!picked.length) return;
    const entries = [];
    for (const file of picked) {
      if (file.type.startsWith('image/') || hintKind === 'image') {
        const det = detectClientCode(file.name);
        entries.push({ file, kind: 'image', code: det.code, price: det.price });
      } else {
        let code = detectClientCode(file.name).code;
        let kind = hintKind || 'unknown';
        let price = null;
        try {
          const parsed = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
          if (parsed?.account) code = String(parsed.account).trim().toUpperCase();
          if (Array.isArray(parsed?.items) && typeof parsed?.steps === 'object') {
            kind = 'info';
          } else if (parsed?.listing || 'price_cash' in (parsed || {}) || /^price_/i.test(file.name)) {
            kind = 'price';
            const src = parsed?.listing || parsed;
            if (src?.price_cash != null) price = Number(src.price_cash);
          }
        } catch {
          kind = 'unknown';
        }
        entries.push({ file, kind, code, price });
      }
    }
    setBulkFiles((prev) => [...prev, ...entries]);
    setBulkReport(null);
    e.target.value = '';
  };

  const handleRunBulkImport = async () => {
    if (!bulkFiles.length) return;
    setBulkImporting(true);
    setBulkReport(null);
    try {
      const res = await api.bulkImportListings(bulkFiles.map((x) => x.file));
      setBulkReport(res);
      showToast(`นำเข้าสำเร็จ: เพิ่มใหม่ ${res.inserted} ไอดี • อัปเดต ${res.updated} ไอดี`);
      setBulkFiles([]);
      await loadDashboardData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBulkImporting(false);
    }
  };

  const startEditListing = (item) => {
    setForm({
      id: item.id,
      game: item.game || 'golden_spatula',
      code: item.code || '',
      title: item.title || '',
      status: item.status || 'available',
      price_cash: item.price_cash ?? '',
      allow_installment:
        item.allow_installment === null || item.allow_installment === undefined
          ? 'auto'
          : item.allow_installment
            ? 'true'
            : 'false',
      installment_down: item.installment_down ?? '',
      installment_months: item.installment_months ?? '',
      installment_monthly: item.installment_monthly ?? '',
      installment_interest: item.installment_interest ?? '',
      installment_max_months: item.installment_max_months ?? '',
      installment_note: item.installment_note || '',
      rank_label: item.rank_label || '',
      bind_status: item.bind_status || '',
      description: item.description || '',
      images: item.images || [],
      counts: item.counts || {},
      owned_items: item.owned_items || [],
    });
    setImageNameMap({});
    setUploadedHandoffFiles([]);
    setHandoffWarnings([]);
    setPriceJsonText('');
    setUploadedPriceFileName('');
    setTab('editor');
  };

  const handleImageUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setUploadingImages(true);
    try {
      const res = await api.uploadImages(files);
      const addedNames = {};
      if (Array.isArray(res.uploaded_files) && res.uploaded_files.length) {
        for (const item of res.uploaded_files) {
          if (item?.url && item?.original_name) addedNames[item.url] = item.original_name;
        }
      } else {
        (res.images || []).forEach((url, idx) => {
          if (files[idx]?.name) addedNames[url] = files[idx].name;
        });
      }
      setImageNameMap((prev) => ({ ...prev, ...addedNames }));
      setForm((prev) => ({
        ...prev,
        images: [...prev.images, ...(res.images || [])],
        code: prev.code || res.detected?.code || '',
        price_cash:
          prev.price_cash !== '' && prev.price_cash !== null
            ? prev.price_cash
            : res.detected?.price != null
              ? String(res.detected.price)
              : '',
      }));
      const detectedMsg =
        res.detected?.code || res.detected?.price != null
          ? ` (อ่านชื่อไฟล์อัตโนมัติ: ${res.detected.code || '-'} / ราคา ${res.detected.price ?? '-'})`
          : '';
      showToast(`อัปโหลด ${res.images.length} รูปสำเร็จ${detectedMsg}`);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setUploadingImages(false);
      e.target.value = '';
    }
  };

  const handleHandoffUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setParsingHandoff(true);
    try {
      const merged = await api.parseHandoffFiles(files);
      setUploadedHandoffFiles(files.map((f) => f.webkitRelativePath || f.name));
      setForm((prev) => ({
        ...prev,
        code: prev.code || merged.account || '',
        title: prev.title || merged.suggested_title || '',
        counts: merged.counts || {},
        owned_items: merged.owned_items || [],
      }));
      setHandoffWarnings(merged.warnings || []);
      showToast(
        `อ่าน handoff.json สำเร็จ: ${merged.account || 'OK'} (พบรายการที่ครอบครอง ${merged.owned_items?.length || 0} รายการ)`
      );
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setParsingHandoff(false);
      e.target.value = '';
    }
  };

  const applyPriceJsonObject = (raw, sourceLabel = 'JSON ราคา') => {
    const parsed = typeof raw === 'string' ? JSON.parse(raw.replace(/^\uFEFF/, '')) : raw;
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('รูปแบบ JSON ราคาไม่ถูกต้อง');
    }
    const src = parsed.listing && typeof parsed.listing === 'object' ? parsed.listing : parsed;
    const toStr = (v) => (v === null || v === undefined || v === '' ? '' : String(v));

    setForm((prev) => ({
      ...prev,
      code: prev.code || String(parsed.account || src.account || src.code || '').trim(),
      price_cash: src.price_cash != null && src.price_cash !== '' ? String(src.price_cash) : prev.price_cash,
      allow_installment:
        typeof src.allow_installment === 'boolean'
          ? src.allow_installment
            ? 'true'
            : 'false'
          : prev.allow_installment,
      installment_down:
        src.installment_down !== undefined ? toStr(src.installment_down) : prev.installment_down,
      installment_months:
        src.installment_months !== undefined ? toStr(src.installment_months) : prev.installment_months,
      installment_monthly:
        src.installment_monthly !== undefined ? toStr(src.installment_monthly) : prev.installment_monthly,
      installment_interest:
        src.installment_interest !== undefined
          ? toStr(src.installment_interest)
          : prev.installment_interest,
      installment_max_months:
        src.installment_max_months !== undefined
          ? toStr(src.installment_max_months)
          : prev.installment_max_months,
      installment_note:
        src.installment_note !== undefined ? String(src.installment_note || '') : prev.installment_note,
      rank_label:
        src.rank_label !== undefined && src.rank_label !== null
          ? String(src.rank_label)
          : prev.rank_label,
      bind_status:
        src.bind_status !== undefined && src.bind_status !== null
          ? String(src.bind_status)
          : prev.bind_status,
    }));
    showToast(`นำเข้าข้อมูลจาก ${sourceLabel} เรียบร้อย`);
  };

  const handlePriceJsonFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setPriceJsonText(text);
      setUploadedPriceFileName(file.name);
      applyPriceJsonObject(text, file.name);
    } catch (err) {
      showToast(`อ่านไฟล์ราคาไม่สำเร็จ: ${err.message}`, 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleApplyPastedPriceJson = () => {
    if (!priceJsonText.trim()) {
      showToast('กรุณาวางข้อความ JSON ราคาก่อน', 'error');
      return;
    }
    try {
      applyPriceJsonObject(priceJsonText, uploadedPriceFileName || 'JSON ราคาที่วาง');
    } catch (err) {
      showToast(`รูปแบบ JSON ไม่ถูกต้อง: ${err.message}`, 'error');
    }
  };

  const moveImage = (idx, dir) => {
    setForm((prev) => {
      const imgs = [...prev.images];
      const target = idx + dir;
      if (target < 0 || target >= imgs.length) return prev;
      [imgs[idx], imgs[target]] = [imgs[target], imgs[idx]];
      return { ...prev, images: imgs };
    });
  };

  const removeImage = (idx) => {
    setForm((prev) => ({
      ...prev,
      images: prev.images.filter((_, i) => i !== idx),
    }));
  };

  const handleSaveListing = async (e) => {
    e.preventDefault();
    setSavingListing(true);
    try {
      const payload = {
        ...form,
        price_cash: parseInt(form.price_cash, 10) || 0,
        allow_installment:
          form.allow_installment === 'auto'
            ? null
            : form.allow_installment === 'true',
      };
      if (form.id) {
        await api.updateListing(form.id, payload);
        showToast(`บันทึกการแก้ไข ${form.code} เรียบร้อย`);
      } else {
        await api.createListing(payload);
        showToast(`เพิ่มไอดี ${form.code} เข้าหน้าร้านเรียบร้อย`);
      }
      await loadDashboardData();
      setForm(EMPTY_FORM);
      setTab('listings');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingListing(false);
    }
  };

  // ========================
  // TFT SYNC HANDLERS
  // ========================

  const handleSyncRiot = async () => {
    setSyncingRiot(true);
    try {
      const res = await api.syncRiotChibis();
      showToast(`ซิงค์ข้อมูล Riot สำเร็จ: พบ Mythic Chibi ทั้งหมด ${res.count} ตัว`);
      await loadDashboardData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSyncingRiot(false);
    }
  };

  const handleSyncSheet = async () => {
    setSyncingSheet(true);
    setSheetSyncReport(null);
    try {
      const res = await api.syncGoogleSheet(sheetUrl);
      setSheetSyncReport(res);
      showToast(`ซิงค์ Google Sheet สำเร็จ: มีของ ${res.in_stock} ตัว`);
      await loadDashboardData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSyncingSheet(false);
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      const blob = await api.downloadTftTemplate();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'rexizshop-tft-mythic-chibis.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // ========================
  // SETTINGS HANDLERS
  // ========================

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const updated = await api.saveAdminSettings(settings);
      setSettings(updated);
      showToast('บันทึกการตั้งค่าร้านเรียบร้อย');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setChangingPw(true);
    try {
      const res = await api.adminChangePassword(curPw, newPw);
      setAdminToken(res.token);
      setCurPw('');
      setNewPw('');
      showToast('เปลี่ยนรหัสผ่านแอดมินเรียบร้อย');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setChangingPw(false);
    }
  };

  // ========================
  // LOGIN VIEW
  // ========================

  if (checkingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-cyan-400" />
      </div>
    );
  }

  if (!authed) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm space-y-5 rounded-2xl border border-slate-800 bg-[#0d1424] p-6 shadow-2xl"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-400">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-white">REXIZSHOP Admin</h1>
              <p className="text-xs text-slate-400">จัดการสต็อกหน้าร้านจากมือถือหรือคอม</p>
            </div>
          </div>

          {loginError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
              {loginError}
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              รหัสผ่านแอดมิน
            </label>
            <input
              type="password"
              required
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="กรอกรหัสผ่าน..."
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white outline-none focus:border-cyan-400"
            />
          </div>

          {turnstileSiteKey && (
            <div className="flex justify-center">
              <div ref={turnstileRef} />
            </div>
          )}

          <button
            type="submit"
            disabled={loggingIn || (Boolean(turnstileSiteKey) && !turnstileToken)}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 py-3 font-display text-sm font-bold text-white shadow-lg shadow-cyan-500/20 hover:brightness-110 disabled:opacity-60"
          >
            {loggingIn ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
            เข้าสู่ระบบแอดมิน
          </button>

          <div className="text-center">
            <Link to="/" className="text-xs text-slate-400 hover:text-cyan-300">
              ← กลับไปหน้าหน้าร้าน
            </Link>
          </div>
        </form>
      </div>
    );
  }

  // ========================
  // MAIN ADMIN SHELL
  // ========================

  const navItems = [
    { id: 'listings', label: 'รายการ GS', icon: List },
    { id: 'editor', label: form.id ? 'แก้ไขไอดี' : 'เพิ่มไอดี', icon: Plus },
    { id: 'tft', label: 'TFT Sync', icon: Sparkles },
    { id: 'settings', label: 'ตั้งค่าร้าน', icon: Settings },
  ];

  return (
    <div className="min-h-screen pb-16">
      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-4 z-50 flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold shadow-2xl ${
            toast.type === 'error'
              ? 'border-rose-500/50 bg-rose-950/95 text-rose-200'
              : 'border-emerald-500/50 bg-emerald-950/95 text-emerald-200'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          ) : (
            <Check className="h-4 w-4 shrink-0" />
          )}
          <span>{toast.msg}</span>
        </div>
      )}

      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#080c14]/95 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-3 sm:px-6 py-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-cyan-400" />
            <span className="font-display text-base font-bold text-white">REXIZSHOP Admin</span>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/"
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-slate-800"
            >
              ดูหน้าร้าน <ExternalLink className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-400 hover:text-rose-300"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">ออก</span>
            </button>
          </div>
        </div>

        {/* Mobile-friendly tabs */}
        <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-3 sm:px-6 pb-2.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => (item.id === 'editor' && !form.id ? startNewListing() : setTab(item.id))}
                className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/50'
                    : 'border border-transparent text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-3 sm:px-6 py-5">
        {/* ==================== TAB 1: LISTINGS ==================== */}
        {tab === 'listings' && (() => {
          const extractNum = (code) => {
            const m = String(code || '').match(/(\d+)/);
            return m ? parseInt(m[1], 10) : 0;
          };
          const statusRank = { available: 0, reserved: 1, sold: 2 };
          const q = adminSearch.trim().toLowerCase();
          const displayedListings = listings
            .filter(
              (it) =>
                !q ||
                String(it.code || '').toLowerCase().includes(q) ||
                String(it.title || '').toLowerCase().includes(q)
            )
            .sort((a, b) => {
              if (adminSort === 'id_asc') return extractNum(a.code) - extractNum(b.code);
              if (adminSort === 'id_desc') return extractNum(b.code) - extractNum(a.code);
              if (adminSort === 'price_asc') return (Number(a.price_cash) || 0) - (Number(b.price_cash) || 0);
              if (adminSort === 'price_desc') return (Number(b.price_cash) || 0) - (Number(a.price_cash) || 0);
              // status sort
              const sd = (statusRank[a.status] ?? 2) - (statusRank[b.status] ?? 2);
              if (sd !== 0) return sd;
              return extractNum(b.code) - extractNum(a.code);
            });

          return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-lg font-bold text-white">
                รายการ Golden Spatula ({displayedListings.length})
              </h2>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <div className="relative flex-1 min-w-[150px] sm:w-48">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={adminSearch}
                    onChange={(e) => setAdminSearch(e.target.value)}
                    placeholder="ค้นหารหัส (GS0065)..."
                    className="w-full rounded-xl border border-slate-800 bg-slate-900 py-2 pl-8 pr-2.5 text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-500"
                  />
                </div>

                <div className="relative inline-flex items-center">
                  <ArrowUpDown className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-cyan-400" />
                  <select
                    value={adminSort}
                    onChange={(e) => setAdminSort(e.target.value)}
                    className="rounded-xl border border-slate-800 bg-slate-900 py-2 pl-8 pr-3 text-xs font-semibold text-slate-200 outline-none focus:border-cyan-500"
                  >
                    <option value="id_desc">รหัส: ใหม่ → เก่า (ID มาก → น้อย)</option>
                    <option value="id_asc">รหัส: เก่า → ใหม่ (ID น้อย → มาก)</option>
                    <option value="price_asc">ราคา: ต่ำ → สูง</option>
                    <option value="price_desc">ราคา: สูง → ต่ำ</option>
                    <option value="status">สถานะ (ว่าง → กำลังผ่อน → ขายแล้ว)</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setBulkReport(null);
                    setBulkOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-400/15 px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-amber-400/25"
                >
                  <Layers className="h-4 w-4" />
                  นำเข้าหลายไอดี (Bulk Add)
                </button>

                <button
                  type="button"
                  onClick={startNewListing}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2 text-xs font-bold text-white shadow hover:brightness-110"
                >
                  <Plus className="h-4 w-4" />
                  เพิ่มไอดีใหม่
                </button>
              </div>
            </div>

            {loadingListings ? (
              <div className="flex justify-center py-14">
                <Loader2 className="h-6 w-6 animate-spin text-cyan-400" />
              </div>
            ) : displayedListings.length === 0 ? (
              <div className="rounded-2xl border border-slate-800 bg-[#0d1424] py-14 text-center text-sm text-slate-400">
                {adminSearch
                  ? 'ไม่พบไอดีที่ค้นหา'
                  : 'ยังไม่มีไอดี Golden Spatula — กดปุ่ม "เพิ่มไอดีใหม่" เพื่ออัปโหลดรูปและ handoff.json ได้เลย'}
              </div>
            ) : (
              <div className="space-y-3">
                {displayedListings.map((item) => (
                  <div
                    key={item.id}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border p-3.5 transition ${
                      item.status === 'sold'
                        ? 'border-slate-800/70 bg-[#0a0f1a] opacity-70'
                        : 'border-slate-800 bg-[#0e1526]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-16 w-14 shrink-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
                        {item.images?.[0] ? (
                          <img
                            src={item.images[0]}
                            alt={item.code}
                            className={`h-full w-full object-cover ${
                              item.status === 'sold' ? 'grayscale' : ''
                            }`}
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-[10px] text-slate-600">
                            No Img
                          </div>
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-amber-400/15 px-1.5 py-0.5 font-display text-xs font-bold text-amber-300">
                            {item.code}
                          </span>
                          <span className="font-display text-sm font-bold text-cyan-300">
                            {formatBaht(item.price_cash)}
                          </span>
                          {item.rank_label && (
                            <span className="text-[11px] text-slate-400">• {item.rank_label}</span>
                          )}
                        </div>
                        <div className="truncate text-sm font-medium text-white mt-0.5">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Owned items: {item.owned_items?.length || 0} • รูปภาพ: {item.images?.length || 0}
                        </div>
                      </div>
                    </div>

                    {/* 1-tap Status Switcher + Edit/Delete */}
                    <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 border-t sm:border-t-0 border-slate-800 pt-2.5 sm:pt-0">
                      <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950 p-1">
                        {[
                          { val: 'available', label: 'ว่าง', activeCls: 'bg-emerald-500 text-slate-950' },
                          { val: 'reserved', label: 'กำลังผ่อน', activeCls: 'bg-amber-400 text-slate-950' },
                          { val: 'sold', label: 'ขายแล้ว', activeCls: 'bg-slate-600 text-white' },
                        ].map((s) => (
                          <button
                            key={s.val}
                            type="button"
                            onClick={() => handleQuickStatus(item.id, s.val)}
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                              item.status === s.val
                                ? s.activeCls
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => startEditListing(item)}
                          className="rounded-xl border border-slate-700 bg-slate-800 p-2 text-slate-200 hover:border-cyan-500 hover:text-cyan-300"
                          title="แก้ไข"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          className="rounded-xl border border-slate-700 bg-slate-800 p-2 text-slate-300 hover:border-rose-500 hover:text-rose-400"
                          title="ลบ"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          );
        })()}

        {/* ==================== TAB 2: ADD / EDIT GS LISTING ==================== */}
        {tab === 'editor' && (
          <form onSubmit={handleSaveListing} className="space-y-5 max-w-3xl mx-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">
                {form.id ? `แก้ไขไอดี ${form.code}` : 'เพิ่มไอดี Golden Spatula ใหม่'}
              </h2>
              {form.id && (
                <button
                  type="button"
                  onClick={startNewListing}
                  className="text-xs text-cyan-400 hover:underline"
                >
                  + สร้างรายการใหม่แทน
                </button>
              )}
            </div>

            {/* Step A: Upload Poster & Screenshots */}
            <div className="rounded-2xl border border-slate-800 bg-[#0e1526] p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-white">
                    1. อัปโหลดรูปโปสเตอร์ / ภาพแคป (บีบอัดเป็น WebP อัตโนมัติ)
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    ถ้าชื่อไฟล์เป็นแบบ <code className="text-cyan-300">00000649_0026exported.png</code> ระบบจะดึงรหัสไอดีและราคาสดให้อัตโนมัติ
                  </p>
                </div>
                <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-cyan-500/20 border border-cyan-500/40 px-3.5 py-2 text-xs font-bold text-cyan-300 hover:bg-cyan-500/30">
                  {uploadingImages ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4" />
                  )}
                  เลือกรูปภาพ
                  <input
                    type="file"
                    multiple
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </label>
              </div>

              {form.images.length > 0 && (
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5 pt-2">
                  {form.images.map((src, idx) => {
                    const displayName = imageNameMap[src] || src.split('/').pop();
                    return (
                      <div
                        key={idx}
                        className="relative overflow-hidden rounded-xl border border-slate-700 bg-slate-950"
                      >
                        <img src={src} alt={displayName} className="aspect-[4/5] w-full object-cover" />
                        {idx === 0 && (
                          <span className="absolute left-1.5 top-1.5 rounded bg-cyan-500 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                            ปกหลัก
                          </span>
                        )}
                        <div
                          title={displayName}
                          className="truncate border-t border-slate-800 bg-slate-900/95 px-2 py-1 text-[10px] font-medium text-cyan-200"
                        >
                          {displayName}
                        </div>
                        <div className="flex items-center justify-between bg-black/80 px-1.5 py-1">
                          <button
                            type="button"
                            onClick={() => moveImage(idx, -1)}
                            disabled={idx === 0}
                            className="p-1 text-slate-300 disabled:opacity-30"
                          >
                            <ArrowLeft className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeImage(idx)}
                            className="p-1 text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveImage(idx, 1)}
                            disabled={idx === form.images.length - 1}
                            className="p-1 text-slate-300 disabled:opacity-30"
                          >
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Step B: Import handoff.json */}
            <div className="rounded-2xl border border-slate-800 bg-[#0e1526] p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-white">
                    2. นำเข้าไฟล์ handoff.json (รองรับเลือกหลายรอบเพื่อ Merge อัตโนมัติ)
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    ดึงยอด Prestige / Mythic / Arena / หินกาชา / RP และรายชื่อจิบิที่ <code className="text-emerald-300">owned</code> สำหรับระบบค้นหา
                  </p>
                </div>
                <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-amber-500/20 border border-amber-500/40 px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/30">
                  {parsingHandoff ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FileJson className="h-4 w-4" />
                  )}
                  เลือก handoff.json
                  <input
                    type="file"
                    multiple
                    accept=".json,application/json"
                    onChange={handleHandoffUpload}
                    className="hidden"
                  />
                </label>
              </div>

              {uploadedHandoffFiles.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-400">ไฟล์ที่นำเข้าล่าสุด:</span>
                  {uploadedHandoffFiles.map((fname, idx) => (
                    <span
                      key={idx}
                      title={fname}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-200"
                    >
                      <FileJson className="h-3 w-3 shrink-0" />
                      {fname}
                    </span>
                  ))}
                </div>
              )}

              {form.counts?.characters && (
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300 flex flex-wrap gap-2">
                  <span>Exalted: <strong>{form.counts.characters.Exalted ?? 'ยังไม่ยืนยัน'}</strong></span>
                  <span>• Prestige: <strong>{form.counts.characters.Prestige ?? 'ยังไม่ยืนยัน'}</strong></span>
                  <span>• Mythic: <strong>{form.counts.characters.Mythic ?? 'ยังไม่ยืนยัน'}</strong></span>
                  <span>• Heroic: <strong>{form.counts.characters.Heroic ?? 'ยังไม่ยืนยัน'}</strong></span>
                  <span>• Legendary: <strong>{form.counts.characters.Legendary ?? 'ยังไม่ยืนยัน'}</strong></span>
                  <span>• สนาม Mythic: <strong>{form.counts.arena?.Mythic ?? 'ยังไม่ยืนยัน'}</strong></span>
                  <span>• หินกาชา: <strong>{form.counts.diamonds ?? 'ยังไม่ยืนยัน'}</strong></span>
                  <span>• ค้นหาได้: <strong className="text-cyan-300">{form.owned_items?.length || 0} รายการ</strong></span>
                </div>
              )}

              {handoffWarnings.length > 0 && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200 space-y-1">
                  {handoffWarnings.map((w, i) => (
                    <div key={i}>⚠ {w}</div>
                  ))}
                </div>
              )}
            </div>

            {/* Step C: Price JSON (OCR output) */}
            <div className="rounded-2xl border border-slate-800 bg-[#0e1526] p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-white">
                    3. นำเข้า / วาง JSON ราคา (price_GSXXXX.json จาก OCR)
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    เลือกไฟล์ <code className="text-emerald-300">price_GSXXXX.json</code> หรือวางข้อความ JSON ด้านล่างเพื่อกรอกราคาสด / ผ่อน / ดอกเบี้ย / แรงค์ / สถานะผูกอัตโนมัติ
                  </p>
                </div>
                <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500/20 border border-emerald-500/40 px-3.5 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/30">
                  <FileJson className="h-4 w-4" />
                  เลือกไฟล์ JSON ราคา
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={handlePriceJsonFileUpload}
                    className="hidden"
                  />
                </label>
              </div>

              {uploadedPriceFileName && (
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-400">ไฟล์ราคาล่าสุด:</span>
                  <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-200">
                    <FileJson className="h-3 w-3 shrink-0" />
                    {uploadedPriceFileName}
                  </span>
                </div>
              )}

              <textarea
                rows={4}
                value={priceJsonText}
                onChange={(e) => setPriceJsonText(e.target.value)}
                placeholder={'วาง JSON ราคาที่นี่ เช่น {"account":"GS0017","listing":{"price_cash":2999,"installment_down":1299,"installment_months":3,"installment_monthly":642,"installment_interest":75,"installment_max_months":3,"rank_label":"","bind_status":"สะอาด ยกเมล์ไก่ สามารถยกเลิกผูก"}}'}
                className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 font-mono text-xs text-emerald-100 placeholder-slate-500 outline-none focus:border-emerald-400"
              />

              <div className="flex items-center justify-end gap-2">
                {priceJsonText && (
                  <button
                    type="button"
                    onClick={() => {
                      setPriceJsonText('');
                      setUploadedPriceFileName('');
                    }}
                    className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-400 hover:text-white"
                  >
                    ล้างช่อง
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleApplyPastedPriceJson}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                >
                  <Check className="h-3.5 w-3.5" />
                  นำข้อมูล JSON ราคาลงฟอร์ม
                </button>
              </div>
            </div>

            {/* Step D: Details & Pricing */}
            <div className="rounded-2xl border border-slate-800 bg-[#0e1526] p-4 sm:p-5 space-y-4">
              <h3 className="font-display text-sm font-bold text-white">
                4. รายละเอียดไอดี ราคา และเงื่อนไขการผ่อน
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-400">รหัสไอดี *</label>
                  <input
                    required
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    placeholder="เช่น GS0065"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">ราคาสด (บาท) *</label>
                  <input
                    required
                    type="number"
                    min="0"
                    value={form.price_cash}
                    onChange={(e) => setForm({ ...form, price_cash: e.target.value })}
                    placeholder="เช่น 649 หรือ 24999"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">สถานะ</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                  >
                    <option value="available">ว่าง (พร้อมขาย)</option>
                    <option value="reserved">กำลังผ่อน</option>
                    <option value="sold">ขายแล้ว</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs text-slate-400">ชื่อหัวข้อรายการ *</label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="เช่น ไอดี Golden Spatula (2 Prestige • 20 Mythic จิบิ • 3 สนาม Mythic)"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-400">แรงค์ปัจจุบัน (กรอกเอง)</label>
                  <input
                    value={form.rank_label}
                    onChange={(e) => setForm({ ...form, rank_label: e.target.value })}
                    placeholder="เช่น Master, Diamond, Unranked"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">สถานะการผูกไอดี (กรอกเอง)</label>
                  <input
                    value={form.bind_status}
                    onChange={(e) => setForm({ ...form, bind_status: e.target.value })}
                    placeholder="เช่น สะอาด ยกเมล์ไก่ สามารถยกเลิกผูก"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                  />
                </div>
              </div>

              {/* Installment settings */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-amber-300">การผ่อนชำระ</span>
                  <select
                    value={form.allow_installment}
                    onChange={(e) => setForm({ ...form, allow_installment: e.target.value })}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200"
                  >
                    <option value="auto">
                      อัตโนมัติ (ผ่อนได้เมื่อราคา ≥ {formatBaht(settings.installment_min_price || 0)})
                    </option>
                    <option value="true">บังคับให้ผ่อนได้</option>
                    <option value="false">บังคับซื้อสดเท่านั้น</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <input
                    type="number"
                    min="0"
                    value={form.installment_down}
                    onChange={(e) => setForm({ ...form, installment_down: e.target.value })}
                    placeholder="ดาวน์ (฿)"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    type="number"
                    min="0"
                    value={form.installment_months}
                    onChange={(e) => setForm({ ...form, installment_months: e.target.value })}
                    placeholder="ผ่อน (เดือน)"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    type="number"
                    min="0"
                    value={form.installment_monthly}
                    onChange={(e) => setForm({ ...form, installment_monthly: e.target.value })}
                    placeholder="เดือนละ (฿)"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    type="number"
                    min="0"
                    value={form.installment_interest}
                    onChange={(e) => setForm({ ...form, installment_interest: e.target.value })}
                    placeholder="ดอกเบี้ย/เดือน"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    type="number"
                    min="0"
                    value={form.installment_max_months}
                    onChange={(e) => setForm({ ...form, installment_max_months: e.target.value })}
                    placeholder="สูงสุด (เดือน)"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <input
                  value={form.installment_note}
                  onChange={(e) => setForm({ ...form, installment_note: e.target.value })}
                  placeholder="หมายเหตุการผ่อนเพิ่มเติม (ถ้ามี)"
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs text-slate-400">รายละเอียดเพิ่มเติม</label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="ระบุข้อมูลเพิ่มเติมที่อยากบอกลูกค้า..."
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setTab('listings')}
                  className="rounded-xl border border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-300 hover:bg-slate-800"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={savingListing}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-6 py-2.5 font-display text-sm font-bold text-white shadow-lg hover:brightness-110 disabled:opacity-60"
                >
                  {savingListing && <Loader2 className="h-4 w-4 animate-spin" />}
                  {form.id ? 'บันทึกการแก้ไข' : 'ลงขายบนหน้าร้าน'}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* ==================== TAB 3: TFT MYTHIC CHIBI SYNC ==================== */}
        {tab === 'tft' && (
          <div className="space-y-5 max-w-3xl mx-auto">
            <div className="rounded-2xl border border-slate-800 bg-[#0e1526] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    1. ดึงรายชื่อ & รูปจิบิ Mythic อัตโนมัติจาก Riot
                  </h2>
                  <p className="text-xs text-slate-400">
                    ดึงเฉพาะระดับ Mythic (ไม่รวม Prestige) พร้อมรูป Avatar อัปเดตล่าสุดจาก CommunityDragon
                  </p>
                </div>
                <span className="rounded-xl bg-cyan-500/15 px-3 py-1.5 text-xs font-bold text-cyan-300 border border-cyan-500/30">
                  ในระบบ: {tftStats.total} ตัว • มีของ {tftStats.in_stock} ตัว
                </span>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={syncingRiot}
                  onClick={handleSyncRiot}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow hover:brightness-110 disabled:opacity-60"
                >
                  <RefreshCw className={`h-4 w-4 ${syncingRiot ? 'animate-spin' : ''}`} />
                  ซิงค์ข้อมูลจิบิจาก Riot ทันที
                </button>

                <button
                  type="button"
                  disabled={tftStats.total === 0}
                  onClick={handleDownloadTemplate}
                  className="inline-flex items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-xs font-bold text-amber-300 hover:bg-amber-400/20 disabled:opacity-40"
                >
                  <Download className="h-4 w-4" />
                  ดาวน์โหลดเทมเพลต CSV สำหรับ Google Sheet
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#0e1526] p-5 space-y-4">
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  2. เชื่อมต่อ Google Sheet เพื่อเช็กสต็อกอัตโนมัติ
                </h2>
                <ol className="mt-2 list-decimal list-inside space-y-1 text-xs text-slate-400">
                  <li>ดาวน์โหลดไฟล์เทมเพลต CSV ด้านบน แล้ว Import เข้า Google Sheets</li>
                  <li>ติ๊กหรือพิมพ์ <code className="text-emerald-300">TRUE</code> (หรือ <code className="text-emerald-300">มีของ</code>) ในคอลัมน์ <strong>In Stock</strong> และใส่ราคา / หมายเหตุ</li>
                  <li>ไปที่เมนู <strong>ไฟล์ → แชร์ → เผยแพร่ไปยังเว็บ → เลือกรูปแบบ CSV (.csv)</strong> แล้วคัดลอกลิงก์มาวางด้านล่าง</li>
                </ol>
              </div>

              <div className="space-y-2.5">
                <label className="block text-xs font-medium text-slate-300">
                  ลิงก์ Google Sheet (Published CSV URL)
                </label>
                <input
                  type="url"
                  value={sheetUrl}
                  onChange={(e) => setSheetUrl(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/e/.../pub?output=csv"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-xs text-white outline-none focus:border-cyan-400"
                />
                <button
                  type="button"
                  disabled={syncingSheet || !sheetUrl.trim()}
                  onClick={handleSyncSheet}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  <RefreshCw className={`h-4 w-4 ${syncingSheet ? 'animate-spin' : ''}`} />
                  บันทึกและซิงค์สต็อกจากชีตทันที
                </button>
              </div>

              {sheetSyncReport && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-200 space-y-1">
                  <div>
                    ซิงค์สำเร็จ: จับคู่ได้ <strong>{sheetSyncReport.matched}</strong> /{' '}
                    {sheetSyncReport.total_rows} แถว • มีของ{' '}
                    <strong>{sheetSyncReport.in_stock}</strong> ตัว
                  </div>
                  {sheetSyncReport.unmatched?.length > 0 && (
                    <div className="text-amber-300">
                      ชื่อที่ไม่ตรงในระบบ ({sheetSyncReport.unmatched.length}):{' '}
                      {sheetSyncReport.unmatched.join(', ')}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== TAB 4: SHOP SETTINGS ==================== */}
        {tab === 'settings' && (
          <div className="space-y-6 max-w-3xl mx-auto">
            <form
              onSubmit={handleSaveSettings}
              className="rounded-2xl border border-slate-800 bg-[#0e1526] p-5 space-y-4"
            >
              <h2 className="font-display text-lg font-bold text-white">ตั้งค่าหน้าร้าน & ช่องทางติดต่อ</h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-400">ชื่อร้าน</label>
                  <input
                    value={settings.shop_name || ''}
                    onChange={(e) => setSettings({ ...settings, shop_name: e.target.value })}
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-amber-300 font-semibold">
                    ราคาขั้นต่ำที่ให้ผ่อนได้ (บาท)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={settings.installment_min_price ?? 3000}
                    onChange={(e) =>
                      setSettings({ ...settings, installment_min_price: e.target.value })
                    }
                    className="w-full rounded-xl border border-amber-500/40 bg-slate-900 px-3 py-2 text-sm text-white"
                  />
                  <p className="mt-1 text-[11px] text-slate-400">
                    ไอดีที่ราคาต่ำกว่านี้จะแสดง &quot;ซื้อสดเท่านั้น&quot; โดยอัตโนมัติ
                  </p>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs text-slate-400">คำโปรยหน้าร้าน (Tagline)</label>
                <input
                  value={settings.shop_tagline || ''}
                  onChange={(e) => setSettings({ ...settings, shop_tagline: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs text-slate-400">แถบประกาศด้านบน</label>
                <input
                  value={settings.announcement || ''}
                  onChange={(e) => setSettings({ ...settings, announcement: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                />
              </div>

              <hr className="border-slate-800" />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-400">ชื่อปุ่ม Fanpage</label>
                  <input
                    value={settings.contact_fanpage_name || ''}
                    onChange={(e) =>
                      setSettings({ ...settings, contact_fanpage_name: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">ลิงก์ Messenger / Fanpage</label>
                  <input
                    value={settings.contact_fanpage_url || ''}
                    onChange={(e) =>
                      setSettings({ ...settings, contact_fanpage_url: e.target.value })
                    }
                    placeholder="https://m.me/yourpage"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs text-slate-400">ชื่อปุ่ม Facebook</label>
                  <input
                    value={settings.contact_facebook_name || ''}
                    onChange={(e) =>
                      setSettings({ ...settings, contact_facebook_name: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">ลิงก์ Facebook (เว้นว่างถ้าไม่แสดง)</label>
                  <input
                    value={settings.contact_facebook_url || ''}
                    onChange={(e) =>
                      setSettings({ ...settings, contact_facebook_url: e.target.value })
                    }
                    placeholder="https://facebook.com/..."
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs text-slate-400">ชื่อปุ่ม LINE</label>
                  <input
                    value={settings.contact_line_name || ''}
                    onChange={(e) => setSettings({ ...settings, contact_line_name: e.target.value })}
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">ลิงก์ LINE (เว้นว่างถ้าไม่แสดง)</label>
                  <input
                    value={settings.contact_line_url || ''}
                    onChange={(e) => setSettings({ ...settings, contact_line_url: e.target.value })}
                    placeholder="https://lin.ee/..."
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs text-slate-400">
                  ลิงก์เว็บทำสัญญาผ่อนออนไลน์ (ไม่บังคับ)
                </label>
                <input
                  value={settings.contract_site_url || ''}
                  onChange={(e) => setSettings({ ...settings, contract_site_url: e.target.value })}
                  placeholder="https://your-contract-site.up.railway.app"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                />
              </div>

              <hr className="border-slate-800" />

              {/* FAQ Editor */}
              {(() => {
                let faqs = [];
                try {
                  faqs = JSON.parse(settings.faq_items_json || '[]');
                  if (!Array.isArray(faqs)) faqs = [];
                } catch {
                  faqs = [];
                }
                const setFaqs = (next) =>
                  setSettings({ ...settings, faq_items_json: JSON.stringify(next) });
                return (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="font-display text-sm font-bold text-white">
                          คำถามที่พบบ่อย (FAQ ด้านล่างหน้าเว็บ)
                        </h3>
                        <p className="text-[11px] text-slate-400">
                          เพิ่ม แก้ไข หรือลบคำถาม-คำตอบได้ตลอดเวลา (กด &quot;บันทึกการตั้งค่าร้าน&quot; ด้านล่างเพื่ออัปเดต)
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setFaqs([...faqs, { q: '', a: '' }])}
                        className="inline-flex items-center gap-1 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-bold text-cyan-300 hover:bg-cyan-500/25"
                      >
                        <Plus className="h-3.5 w-3.5" /> เพิ่มคำถาม
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      {faqs.map((item, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-2"
                        >
                          <div className="flex items-center gap-2">
                            <input
                              value={item.q || ''}
                              onChange={(e) => {
                                const next = [...faqs];
                                next[idx] = { ...next[idx], q: e.target.value };
                                setFaqs(next);
                              }}
                              placeholder={`คำถามข้อที่ ${idx + 1}...`}
                              className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                            />
                            <button
                              type="button"
                              onClick={() => setFaqs(faqs.filter((_, i) => i !== idx))}
                              className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-rose-400 hover:border-rose-500"
                              title="ลบข้อนี้"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <textarea
                            rows={2}
                            value={item.a || ''}
                            onChange={(e) => {
                              const next = [...faqs];
                              next[idx] = { ...next[idx], a: e.target.value };
                              setFaqs(next);
                            }}
                            placeholder="คำตอบ..."
                            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-6 py-2.5 font-display text-sm font-bold text-white shadow hover:brightness-110 disabled:opacity-60"
              >
                {savingSettings && <Loader2 className="h-4 w-4 animate-spin" />}
                บันทึกการตั้งค่าร้าน
              </button>
            </form>

            {/* Change Admin Password */}
            <form
              onSubmit={handleChangePassword}
              className="rounded-2xl border border-slate-800 bg-[#0e1526] p-5 space-y-4"
            >
              <h2 className="font-display text-base font-bold text-white">เปลี่ยนรหัสผ่านแอดมิน</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="password"
                  required
                  value={curPw}
                  onChange={(e) => setCurPw(e.target.value)}
                  placeholder="รหัสผ่านเดิม"
                  className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  placeholder="รหัสผ่านใหม่ (อย่างน้อย 8 ตัว)"
                  className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                />
              </div>
              <button
                type="submit"
                disabled={changingPw}
                className="rounded-xl border border-amber-400/40 bg-amber-400/15 px-5 py-2 text-xs font-bold text-amber-300 hover:bg-amber-400/25 disabled:opacity-50"
              >
                อัปเดตรหัสผ่านแอดมิน
              </button>
            </form>
          </div>
        )}
      </main>

      {/* ==================== BULK ADD MODAL ==================== */}
      {bulkOpen && (() => {
        const existingCodeSet = new Set(listings.map((l) => String(l.code || '').toUpperCase()));
        const grouped = new Map();
        const unmatchedFiles = [];
        for (const entry of bulkFiles) {
          if (!entry.code) {
            unmatchedFiles.push(entry.file.name);
            continue;
          }
          if (!grouped.has(entry.code)) {
            grouped.set(entry.code, {
              code: entry.code,
              images: 0,
              infos: 0,
              hasPriceJson: false,
              price: null,
              isUpdate: existingCodeSet.has(entry.code),
            });
          }
          const g = grouped.get(entry.code);
          if (entry.kind === 'image') {
            g.images++;
            if (entry.price != null && g.price == null) g.price = entry.price;
          } else if (entry.kind === 'info') {
            g.infos++;
          } else if (entry.kind === 'price') {
            g.hasPriceJson = true;
            if (entry.price != null) g.price = entry.price;
          }
        }
        const previewRows = [...grouped.values()].sort((a, b) => b.code.localeCompare(a.code));

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4 backdrop-blur-sm"
            onClick={() => !bulkImporting && setBulkOpen(false)}
          >
            <div
              className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-[#0d1424] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
                <div className="flex items-center gap-2">
                  <Layers className="h-5 w-5 text-amber-400" />
                  <div>
                    <h3 className="font-display text-base font-bold text-white">
                      นำเข้าหลายไอดีพร้อมกัน (Bulk Add)
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      เลือกรูปโปสเตอร์ + INFO JSON + Price JSON หลายไฟล์พร้อมกัน ระบบจับคู่ตามรหัส GSXXXX อัตโนมัติ
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={bulkImporting}
                  onClick={() => setBulkOpen(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {/* 3 Quick Pickers */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-cyan-500/50 bg-cyan-500/10 p-3.5 text-center hover:bg-cyan-500/15 transition">
                    <Upload className="h-5 w-5 text-cyan-300" />
                    <span className="text-xs font-bold text-cyan-200">1. เลือกรูปโปสเตอร์</span>
                    <span className="text-[10px] text-slate-400">เลือกทีเดียวหลายใบได้</span>
                    <input
                      type="file"
                      multiple
                      accept="image/*"
                      onChange={(e) => handleBulkFilesSelected(e, 'image')}
                      className="hidden"
                    />
                  </label>

                  <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-amber-500/50 bg-amber-500/10 p-3.5 text-center hover:bg-amber-500/15 transition">
                    <FileJson className="h-5 w-5 text-amber-300" />
                    <span className="text-xs font-bold text-amber-200">2. เลือก INFO JSON</span>
                    <span className="text-[10px] text-slate-400">GSXXXX.json / handoff.json</span>
                    <input
                      type="file"
                      multiple
                      accept=".json,application/json"
                      onChange={(e) => handleBulkFilesSelected(e, 'info')}
                      className="hidden"
                    />
                  </label>

                  <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-emerald-500/50 bg-emerald-500/10 p-3.5 text-center hover:bg-emerald-500/15 transition">
                    <FileJson className="h-5 w-5 text-emerald-300" />
                    <span className="text-xs font-bold text-emerald-200">3. เลือก Price JSON</span>
                    <span className="text-[10px] text-slate-400">price_GSXXXX.json</span>
                    <input
                      type="file"
                      multiple
                      accept=".json,application/json"
                      onChange={(e) => handleBulkFilesSelected(e, 'price')}
                      className="hidden"
                    />
                  </label>
                </div>

                {/* Preview Table */}
                {previewRows.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-300">
                        จับคู่ได้ทั้งหมด {previewRows.length} ไอดี ({bulkFiles.length} ไฟล์)
                      </span>
                      <button
                        type="button"
                        onClick={() => setBulkFiles([])}
                        className="text-rose-400 hover:underline"
                      >
                        ล้างรายการที่เลือก
                      </button>
                    </div>
                    <div className="max-h-60 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/80 divide-y divide-slate-800/80">
                      {previewRows.map((r) => (
                        <div
                          key={r.code}
                          className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <span className="rounded bg-amber-400/15 px-2 py-0.5 font-display font-bold text-amber-300">
                              {r.code}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                r.isUpdate
                                  ? 'bg-cyan-500/15 text-cyan-300'
                                  : 'bg-emerald-500/15 text-emerald-300'
                              }`}
                            >
                              {r.isUpdate ? 'อัปเดต' : 'สร้างใหม่'}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            <span className={r.images ? 'text-cyan-300' : 'text-slate-500'}>
                              รูป: {r.images ? `✅ (${r.images})` : '—'}
                            </span>
                            <span className={r.infos ? 'text-amber-300' : 'text-slate-500'}>
                              INFO: {r.infos ? `✅ (${r.infos})` : '—'}
                            </span>
                            <span className={r.hasPriceJson ? 'text-emerald-300' : 'text-slate-400'}>
                              ราคา: {r.price != null ? formatBaht(r.price) : '—'}
                              {r.hasPriceJson ? ' (JSON)' : ''}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {unmatchedFiles.length > 0 && (
                  <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200">
                    ไฟล์ที่ไม่พบรหัส GSXXXX ({unmatchedFiles.length}): {unmatchedFiles.join(', ')}
                  </div>
                )}

                {bulkReport && (
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs text-emerald-200 space-y-1">
                    <div className="font-bold">
                      นำเข้าเสร็จสิ้น: สร้างใหม่ {bulkReport.inserted} ไอดี • อัปเดต {bulkReport.updated} ไอดี
                    </div>
                    {bulkReport.unmatched?.length > 0 && (
                      <div className="text-amber-300">
                        ข้ามไฟล์ที่จับคู่ไม่ได้: {bulkReport.unmatched.join(', ')}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-800 px-5 py-3.5">
                <button
                  type="button"
                  disabled={bulkImporting}
                  onClick={() => setBulkOpen(false)}
                  className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
                >
                  ปิด
                </button>
                <button
                  type="button"
                  disabled={bulkImporting || previewRows.length === 0}
                  onClick={handleRunBulkImport}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-2 font-display text-xs font-extrabold text-slate-950 shadow hover:brightness-110 disabled:opacity-45"
                >
                  {bulkImporting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  นำเข้าทั้งหมด ({previewRows.length} ไอดี)
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
