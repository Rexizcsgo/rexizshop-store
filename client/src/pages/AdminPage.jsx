import { useEffect, useState, useCallback, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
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
  Users,
  BookOpen,
  Youtube,
  Save,
  DollarSign,
  ReceiptText,
  Wallet,
  KeyRound,
  Eye,
  Gamepad2,
  BarChart3,
  TrendingUp,
  TrendingDown,
  Copy,
  Zap,
} from 'lucide-react';
import {
  api,
  getAdminToken,
  setAdminToken,
  getUserToken,
  formatBaht,
  getYoutubeEmbedUrl,
} from '../api.js';
import { parseRobloxConfig } from '../components/RobloxSection.jsx';
import { parseFlashSaleConfig } from '../components/FlashSaleSection.jsx';
import RichPostContent from '../components/RichPostContent.jsx';
import AdminRplusPanel from '../components/AdminRplusPanel.jsx';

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
  const navigate = useNavigate();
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
  const [bulkFiles, setBulkFiles] = useState([]); // Array<{ file, displayName, rows: Array<{ kind: 'image'|'info'|'price'|'unknown', code, price }> }>
  const [bulkPasteJson, setBulkPasteJson] = useState('');
  const [bulkImporting, setBulkImporting] = useState(false);
  const [bulkReport, setBulkReport] = useState(null);
  const [syncingStatusJson, setSyncingStatusJson] = useState(false);

  // Admin Users & Points
  const [usersList, setUsersList] = useState([]);
  const [userSearch, setUserSearch] = useState('');
  const [adjustingUserId, setAdjustingUserId] = useState(null);
  const [pointsDeltaMap, setPointsDeltaMap] = useState({});
  const [pointsNoteMap, setPointsNoteMap] = useState({});
  const [selectedUserModal, setSelectedUserModal] = useState(null); // { user, orders, transactions }
  const [loadingUserModal, setLoadingUserModal] = useState(false);
  const [userModalTab, setUserModalTab] = useState('edit'); // edit | orders | topups
  const [editUsername, setEditUsername] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editNewPassword, setEditNewPassword] = useState('');
  const [savingUserEdit, setSavingUserEdit] = useState(false);

  // Admin Posts (Events & Articles)
  const EMPTY_POST = {
    id: null,
    type: 'event',
    title: '',
    summary: '',
    content: '',
    cover_image: '',
    images: [],
    meta: { reward: '', duration: '', schedule: '', join_label: '', join_url: '' },
    published: true,
    pinned: false,
  };
  const [postsList, setPostsList] = useState([]);
  const [postForm, setPostForm] = useState(EMPTY_POST);
  const [postFilter, setPostFilter] = useState('all'); // all | event | article
  const [savingPost, setSavingPost] = useState(false);
  const [uploadingPostCover, setUploadingPostCover] = useState(false);
  const [uploadingPostImages, setUploadingPostImages] = useState(false);
  const [showPostPreview, setShowPostPreview] = useState(false);
  const postContentRef = useRef(null);

  const insertPostMarkup = (before, after = '', placeholder = '') => {
    const el = postContentRef.current;
    const current = postForm.content || '';
    if (!el) {
      setPostForm((p) => ({ ...p, content: current + `${before}${placeholder}${after}` }));
      return;
    }
    const start = el.selectionStart ?? current.length;
    const end = el.selectionEnd ?? current.length;
    const selected = current.slice(start, end) || placeholder;
    const next = current.slice(0, start) + before + selected + after + current.slice(end);
    setPostForm((p) => ({ ...p, content: next }));
    setTimeout(() => {
      el.focus();
      const cursor = start + before.length + selected.length;
      el.setSelectionRange(cursor, cursor);
    }, 0);
  };

  // Admin Home Banner Slides
  const [homeSlides, setHomeSlides] = useState([]);
  const [uploadingSlide, setUploadingSlide] = useState(false);
  const [savingSlides, setSavingSlides] = useState(false);

  // Admin Recommended Items
  const [recShowGs, setRecShowGs] = useState(true);
  const [recShowTft, setRecShowTft] = useState(true);
  const [recShowRoblox, setRecShowRoblox] = useState(true);
  const [recShowRobux, setRecShowRobux] = useState(true);
  const [recGsText, setRecGsText] = useState('');
  const [recTftText, setRecTftText] = useState('');
  const [recRobloxText, setRecRobloxText] = useState('');
  const [savingRec, setSavingRec] = useState(false);

  // Admin AI Post JSON Importer
  const [aiPostJsonText, setAiPostJsonText] = useState('');

  // Admin Sales & Profit Dashboard
  const [dashDate, setDashDate] = useState(() => {
    const th = new Date(Date.now() + 7 * 60 * 60 * 1000);
    return th.toISOString().slice(0, 10);
  });
  const [dashMonth, setDashMonth] = useState(() => {
    const th = new Date(Date.now() + 7 * 60 * 60 * 1000);
    return th.toISOString().slice(0, 7);
  });
  const [dashData, setDashData] = useState(null);
  const [loadingDash, setLoadingDash] = useState(false);
  const [tftUnitCostInput, setTftUnitCostInput] = useState('0');
  const [saleForm, setSaleForm] = useState({
    section: 'roblox',
    title: '',
    revenue: '',
    cost: '',
    note: '',
    sold_at: new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10),
  });
  const [savingSale, setSavingSale] = useState(false);
  const [expenseForm, setExpenseForm] = useState({
    title: '',
    amount: '',
    recurring: true,
    note: '',
  });
  const [savingExpense, setSavingExpense] = useState(false);

  // Admin Roblox Config
  const [robloxCfg, setRobloxCfg] = useState(() => parseRobloxConfig(''));
  const [robloxPackagesText, setRobloxPackagesText] = useState('10, 20, 50, 100, 200, 500, 1000');
  const [robloxMapsJsonText, setRobloxMapsJsonText] = useState('[]');
  const [savingRobloxCfg, setSavingRobloxCfg] = useState(false);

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

  // TFT Sync & Price/Stock Manager
  const [tftStats, setTftStats] = useState({ total: 0, in_stock: 0, total_available_items: 0, total_sold_items: 0 });
  const [tftChibisAdmin, setTftChibisAdmin] = useState([]);
  const [tftPriceMap, setTftPriceMap] = useState({});
  const [tftSearch, setTftSearch] = useState('');
  const [tftStockFilter, setTftStockFilter] = useState('all'); // all | in_stock
  const [tftBulkPrice, setTftBulkPrice] = useState('');
  const [savingTftPriceId, setSavingTftPriceId] = useState(null);
  const [savingAllTftPrices, setSavingAllTftPrices] = useState(false);
  const [savingTftBulk, setSavingTftBulk] = useState(false);
  const [tftStockItems, setTftStockItems] = useState([]);
  const [tftStockLoading, setTftStockLoading] = useState(false);
  const [tftStockQuery, setTftStockQuery] = useState('');
  const [tftStockStatusFilter, setTftStockStatusFilter] = useState('all'); // all | available | sold
  const [tftStockChibiFilter, setTftStockChibiFilter] = useState('');
  const [tftStockCounts, setTftStockCounts] = useState({ available: 0, sold: 0 });
  const [selectedTftStockIds, setSelectedTftStockIds] = useState([]);
  const [tftExportFormat, setTftExportFormat] = useState('line'); // line | userpass | json
  const [exportingTftStock, setExportingTftStock] = useState(false);
  const [clearingTftStock, setClearingTftStock] = useState(false);
  const [savingTftGuide, setSavingTftGuide] = useState(false);
  const [sheetUrl, setSheetUrl] = useState('');
  const [syncingRiot, setSyncingRiot] = useState(false);
  const [syncingSheet, setSyncingSheet] = useState(false);
  const [sheetSyncReport, setSheetSyncReport] = useState(null);
  const [tftJsonText, setTftJsonText] = useState('');
  const [tftJsonMode, setTftJsonMode] = useState('add');
  const [tftJsonDefaultPrice, setTftJsonDefaultPrice] = useState('');
  const [importingTftJson, setImportingTftJson] = useState(false);
  const [tftJsonReport, setTftJsonReport] = useState(null);
  const [tftUnmatched, setTftUnmatched] = useState([]);
  const [unmatchedPickMap, setUnmatchedPickMap] = useState({});
  const [assigningUnmatchedId, setAssigningUnmatchedId] = useState(null);
  const [clearingUnmatched, setClearingUnmatched] = useState(false);

  // Settings
  const [settings, setSettings] = useState({});
  const [savingSettings, setSavingSettings] = useState(false);
  const [tftCostCfg, setTftCostCfg] = useState({
    rentals: [],
    signup_logs: [],
    extra_signup_total: '',
    signup_cost_per_id: '',
    note: '',
  });
  const [ddcForm, setDdcForm] = useState({
    label: '',
    cost: '',
    start_date: '',
    expires_at: '',
  });
  const [signupForm, setSignupForm] = useState({
    label: '',
    cost: '',
    account_count: '',
    date: '',
  });
  const [savingTftCostCfg, setSavingTftCostCfg] = useState(false);
  const [flashSaleCfg, setFlashSaleCfg] = useState({
    enabled: false,
    title: 'FLASH SALE ดีลเดือดจำกัดเวลา',
    schedule_mode: 'daily',
    daily_start_time: '00:00',
    daily_end_time: '01:00',
    daily_total_limit: 1,
    daily_limit_per_user: 1,
    starts_at: '',
    ends_at: '',
    items: [],
  });
  const [flashAddForm, setFlashAddForm] = useState({
    game: 'golden_spatula',
    ref_id: '',
    sale_price: '',
    badge: '',
    custom_title: '',
    custom_category: 'ดีลพิเศษ',
    orig_price: '',
    custom_image: '',
  });
  const [flashItemSearch, setFlashItemSearch] = useState('');
  const [uploadingFlashImg, setUploadingFlashImg] = useState(false);
  const [savingFlashSale, setSavingFlashSale] = useState(false);
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [changingPw, setChangingPw] = useState(false);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    if (!getAdminToken() && !getUserToken()) {
      setCheckingAuth(false);
      return;
    }
    api
      .adminMe()
      .then(() => setAuthed(true))
      .catch(() => {
        if (getAdminToken()) setAdminToken('');
      })
      .finally(() => setCheckingAuth(false));
  }, []);

  const loadDashboardData = useCallback(async () => {
    setLoadingListings(true);
    try {
      const [listData, setData, tftData, unmatchedData, userData, postsData] = await Promise.all([
        api.getAdminListings(),
        api.getAdminSettings(),
        api.getAdminTftChibis().catch(() => ({ chibis: [], stats: {} })),
        api.getAdminTftUnmatched().catch(() => ({ items: [] })),
        api.getAdminUsers().catch(() => ({ users: [] })),
        api.getAdminPosts().catch(() => ({ posts: [] })),
      ]);
      setListings(listData.listings || []);
      setSettings(setData || {});
      setSheetUrl(setData?.tft_sheet_csv_url || '');
      const rCfg = parseRobloxConfig(setData?.roblox_config_json);
      setRobloxCfg(rCfg);
      setRobloxPackagesText((rCfg.rplus_packages || []).join(', '));
      setRobloxMapsJsonText(JSON.stringify(rCfg.gamepass_maps || [], null, 2));
      try {
        const sl = JSON.parse(setData?.home_slides_json || '[]');
        setHomeSlides(Array.isArray(sl) ? sl : []);
      } catch {
        setHomeSlides([]);
      }
      try {
        const rec = JSON.parse(setData?.recommended_items_json || '{}');
        setRecShowGs(rec.show_gs !== false);
        setRecShowTft(rec.show_tft !== false);
        setRecShowRoblox(rec.show_roblox !== false);
        setRecShowRobux(rec.show_robux !== false);
        setRecGsText(Array.isArray(rec.gs_codes) ? rec.gs_codes.join(', ') : '');
        setRecTftText(Array.isArray(rec.tft_ids) ? rec.tft_ids.join(', ') : '');
        setRecRobloxText(Array.isArray(rec.roblox_codes) ? rec.roblox_codes.join(', ') : '');
      } catch {
        setRecShowGs(true);
        setRecShowTft(true);
        setRecShowRoblox(true);
        setRecShowRobux(true);
        setRecGsText('');
        setRecTftText('');
        setRecRobloxText('');
      }
      setTftUnitCostInput(String(setData?.tft_unit_cost ?? '0'));
      try {
        const parsedCost = JSON.parse(setData?.tft_cost_config_json || '{}');
        let rentals = Array.isArray(parsedCost.rentals) ? parsedCost.rentals : [];
        if (rentals.length === 0 && Number(parsedCost.rental_cost) > 0) {
          rentals = [
            {
              id: 'legacy-1',
              label: parsedCost.note || 'เครื่องเช่า #1',
              cost: Number(parsedCost.rental_cost) || 0,
              start_date: '',
              expires_at: String(parsedCost.rental_expires_at || ''),
            },
          ];
        }
        let signupLogs = Array.isArray(parsedCost.signup_logs) ? parsedCost.signup_logs : [];
        if (signupLogs.length === 0 && Number(parsedCost.extra_signup_total) > 0) {
          signupLogs = [
            {
              id: 'legacy-signup-1',
              label: 'ค่าสมัคร/ซื้อไอดี (ยอดเดิม)',
              cost: Number(parsedCost.extra_signup_total) || 0,
              account_count: 0,
              date: '',
            },
          ];
        }
        setTftCostCfg({
          rentals,
          signup_logs: signupLogs,
          extra_signup_total: parsedCost.extra_signup_total ? String(parsedCost.extra_signup_total) : '',
          signup_cost_per_id: parsedCost.signup_cost_per_id ? String(parsedCost.signup_cost_per_id) : '',
          note: String(parsedCost.note || ''),
        });
      } catch {
        setTftCostCfg({ rentals: [], signup_logs: [], extra_signup_total: '', signup_cost_per_id: '', note: '' });
      }
      setFlashSaleCfg(parseFlashSaleConfig(setData?.flash_sale_json));
      const chibisList = tftData.chibis || [];
      setTftChibisAdmin(chibisList);
      setTftPriceMap((prev) => {
        const next = { ...prev };
        for (const c of chibisList) {
          next[c.id] = c.price_cash ?? '';
        }
        return next;
      });
      setTftStats({
        total: tftData.stats?.total_chibis ?? chibisList.length,
        in_stock: tftData.stats?.in_stock_chibis ?? 0,
        total_available_items: tftData.stats?.total_available_items ?? 0,
        total_sold_items: tftData.stats?.total_sold_items ?? 0,
      });
      setTftUnmatched(unmatchedData?.items || []);
      setUsersList(userData.users || []);
      setPostsList(postsData.posts || []);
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
        size: 'normal',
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
    navigate('/', { replace: true });
  };

  const openUserManager = async (u, initialTab = 'edit') => {
    setUserModalTab(initialTab);
    setEditUsername(u.username || '');
    setEditEmail(u.email || '');
    setEditNewPassword('');
    setSelectedUserModal({ user: u, orders: [], transactions: [] });
    setLoadingUserModal(true);
    try {
      const data = await api.getAdminUserDetails(u.id);
      setSelectedUserModal(data);
      setEditUsername(data.user?.username || '');
      setEditEmail(data.user?.email || '');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoadingUserModal(false);
    }
  };

  const handleSaveUserEdit = async (e) => {
    e.preventDefault();
    if (!selectedUserModal?.user?.id) return;
    setSavingUserEdit(true);
    try {
      const payload = {
        username: editUsername.trim(),
        email: editEmail.trim(),
      };
      if (editNewPassword.trim()) {
        payload.new_password = editNewPassword;
      }
      const res = await api.updateAdminUser(selectedUserModal.user.id, payload);
      setSelectedUserModal((prev) => (prev ? { ...prev, user: res.user } : prev));
      setEditNewPassword('');
      showToast('บันทึกข้อมูลสมาชิกเรียบร้อย');
      await loadDashboardData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingUserEdit(false);
    }
  };

  const handleUploadPostCover = async (e) => {
    const files = e.target.files;
    if (!files?.length) return;
    setUploadingPostCover(true);
    try {
      const res = await api.uploadImages([files[0]]);
      const url = (res.images || res.urls || [])[0] || '';
      if (url) {
        setPostForm((p) => ({ ...p, cover_image: url }));
        showToast('อัปโหลดรูปปกเรียบร้อย');
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setUploadingPostCover(false);
      e.target.value = '';
    }
  };

  const handleUploadPostImages = async (e) => {
    const files = e.target.files;
    if (!files?.length) return;
    setUploadingPostImages(true);
    try {
      const res = await api.uploadImages(Array.from(files));
      const urls = res.images || res.urls || [];
      if (urls.length > 0) {
        setPostForm((p) => ({ ...p, images: [...(p.images || []), ...urls] }));
        showToast(`อัปโหลดรูปประกอบเพิ่ม ${urls.length} รูปเรียบร้อย`);
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setUploadingPostImages(false);
      e.target.value = '';
    }
  };

  const handleUploadHomeSlide = async (e) => {
    const files = e.target.files;
    if (!files?.length) return;
    setUploadingSlide(true);
    try {
      const res = await api.uploadImages(Array.from(files));
      const urls = res.images || res.urls || [];
      if (urls.length > 0) {
        setHomeSlides((prev) => [
          ...prev,
          ...urls.map((u) => ({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            image_url: u,
            link_url: '',
            title: '',
          })),
        ]);
        showToast(`อัปโหลดรูปสไลด์ ${urls.length} รูปแล้ว (อย่าลืมกดบันทึกสไลด์)`);
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setUploadingSlide(false);
      e.target.value = '';
    }
  };

  const handleSaveHomeSlides = async () => {
    setSavingSlides(true);
    try {
      const cleaned = homeSlides.filter((s) => s.image_url && s.image_url.trim());
      const updated = await api.saveAdminSettings({
        home_slides_json: JSON.stringify(cleaned),
      });
      setSettings(updated);
      setHomeSlides(cleaned);
      showToast('บันทึกสไลด์แบนเนอร์หน้าแรกเรียบร้อย');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingSlides(false);
    }
  };

  const handleSaveRecommended = async () => {
    setSavingRec(true);
    try {
      const splitList = (txt) =>
        String(txt || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      const payload = {
        show_gs: recShowGs,
        show_tft: recShowTft,
        show_roblox: recShowRoblox,
        show_robux: recShowRobux,
        gs_codes: splitList(recGsText),
        tft_ids: splitList(recTftText),
        roblox_codes: splitList(recRobloxText),
      };
      const updated = await api.saveAdminSettings({
        recommended_items_json: JSON.stringify(payload),
      });
      setSettings(updated);
      showToast('บันทึกการตั้งค่าสินค้าแนะนำหน้าแรกเรียบร้อย');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingRec(false);
    }
  };

  const toggleCsvToken = (currentText, setter, token, maxCount = 4) => {
    const list = String(currentText || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const existsIdx = list.findIndex((x) => x.toLowerCase() === token.toLowerCase());
    if (existsIdx >= 0) {
      list.splice(existsIdx, 1);
    } else {
      if (list.length >= maxCount) {
        showToast(`เลือกได้สูงสุด ${maxCount} รายการต่อหมวด`, 'error');
        return;
      }
      list.push(token);
    }
    setter(list.join(', '));
  };

  const loadDashboardStats = useCallback(async (monthVal, dateVal) => {
    setLoadingDash(true);
    try {
      const data = await api.getAdminDashboard(monthVal, dateVal);
      setDashData(data);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoadingDash(false);
    }
  }, []);

  useEffect(() => {
    if (authed && tab === 'dashboard') {
      loadDashboardStats(dashMonth, dashDate);
    }
  }, [authed, tab, dashMonth, dashDate, loadDashboardStats]);

  const persistTftCostCfg = async (cfgToSave, toastMsg = 'บันทึกต้นทุนเฉลี่ย TFT เรียบร้อย') => {
    setSavingTftCostCfg(true);
    try {
      const cleanSignupLogs = (cfgToSave.signup_logs || []).map((s) => ({
        id: String(s.id || ''),
        label: String(s.label || '').trim(),
        cost: Math.max(0, Number(s.cost) || 0),
        account_count: Math.max(0, Math.round(Number(s.account_count) || 0)),
        date: String(s.date || '').trim(),
      }));
      const signupLogsTotal = cleanSignupLogs.reduce((sum, s) => sum + s.cost, 0);
      const payload = {
        rentals: (cfgToSave.rentals || []).map((r) => ({
          id: String(r.id || ''),
          label: String(r.label || '').trim(),
          cost: Math.max(0, Number(r.cost) || 0),
          start_date: String(r.start_date || '').trim(),
          expires_at: String(r.expires_at || '').trim(),
        })),
        signup_logs: cleanSignupLogs,
        extra_signup_total: signupLogsTotal,
        signup_cost_per_id: Math.max(0, Number(cfgToSave.signup_cost_per_id) || 0),
        note: String(cfgToSave.note || '').trim(),
      };
      const val = Math.max(0, Math.round(Number(tftUnitCostInput) || 0));
      const updated = await api.saveAdminSettings({
        tft_unit_cost: String(val),
        tft_cost_config_json: JSON.stringify(payload),
      });
      setSettings(updated);
      if (toastMsg) showToast(toastMsg);
      loadDashboardStats(dashMonth, dashDate);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingTftCostCfg(false);
    }
  };

  const handleAddDdcRental = async () => {
    const costNum = Math.max(0, Number(ddcForm.cost) || 0);
    if (costNum <= 0) {
      showToast('กรุณากรอกค่าเช่าเครื่องคอมพ์ (DDC) ที่มากกว่า 0', 'error');
      return;
    }
    const nextItem = {
      id: `ddc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: String(ddcForm.label || '').trim() || `เครื่องเช่า #${(tftCostCfg.rentals?.length || 0) + 1}`,
      cost: costNum,
      start_date: String(ddcForm.start_date || '').trim(),
      expires_at: String(ddcForm.expires_at || '').trim(),
    };
    const nextCfg = {
      ...tftCostCfg,
      rentals: [...(tftCostCfg.rentals || []), nextItem],
    };
    setTftCostCfg(nextCfg);
    setDdcForm({ label: '', cost: '', start_date: '', expires_at: '' });
    await persistTftCostCfg(nextCfg, 'เพิ่มและบันทึกรายการเครื่องเช่า DDC เรียบร้อย');
  };

  const handleAddSignupLog = async () => {
    const costNum = Math.max(0, Number(signupForm.cost) || 0);
    const accNum = Math.max(0, Math.round(Number(signupForm.account_count) || 0));
    if (costNum <= 0) {
      showToast('กรุณากรอกค่าสมัคร/ซื้อไอดีที่มากกว่า 0', 'error');
      return;
    }
    const todayTh = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
    const nextItem = {
      id: `sig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label:
        String(signupForm.label || '').trim() ||
        `ซื้อ/สมัครไอดี #${(tftCostCfg.signup_logs?.length || 0) + 1}`,
      cost: costNum,
      account_count: accNum,
      date: String(signupForm.date || '').trim() || todayTh,
    };
    const nextCfg = {
      ...tftCostCfg,
      signup_logs: [...(tftCostCfg.signup_logs || []), nextItem],
    };
    setTftCostCfg(nextCfg);
    setSignupForm({ label: '', cost: '', account_count: '', date: '' });
    await persistTftCostCfg(nextCfg, 'เพิ่มและบันทึกรายการค่าสมัคร/ซื้อไอดีเรียบร้อย');
  };

  const handleSaveTftUnitCost = async () => {
    await persistTftCostCfg(tftCostCfg, 'บันทึกต้นทุนเฉลี่ย TFT เรียบร้อย');
  };

  const handleUploadFlashCustomImg = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFlashImg(true);
    try {
      const res = await api.uploadImages([file]);
      const urls = res.images || res.urls || [];
      if (urls[0]) {
        setFlashAddForm((p) => ({ ...p, custom_image: urls[0] }));
        showToast('อัปโหลดรูปสินค้า Flash Sale แล้ว');
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setUploadingFlashImg(false);
      e.target.value = '';
    }
  };

  const handleUpdateFlashItem = (idx, patch) => {
    setFlashSaleCfg((prev) => ({
      ...prev,
      items: (prev.items || []).map((it, i) => (i === idx ? { ...it, ...patch } : it)),
    }));
  };

  const handleToggleFlashItemSourceChibi = (idx, chibiId) => {
    setFlashSaleCfg((prev) => ({
      ...prev,
      items: (prev.items || []).map((it, i) => {
        if (i !== idx) return it;
        const cur = Array.isArray(it.stock_source_chibi_ids) ? it.stock_source_chibi_ids : [];
        const next = cur.includes(chibiId)
          ? cur.filter((x) => x !== chibiId)
          : [...cur, chibiId];
        return { ...it, stock_source_chibi_ids: next };
      }),
    }));
  };

  const handleUploadFlashExistingItemImg = async (idx, e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFlashImg(true);
    try {
      const res = await api.uploadImages([file]);
      const urls = res.images || res.urls || [];
      if (urls[0]) {
        const nextCfg = {
          ...flashSaleCfg,
          items: (flashSaleCfg.items || []).map((it, i) =>
            i === idx ? { ...it, custom_image: urls[0] } : it
          ),
        };
        setFlashSaleCfg(nextCfg);
        const updated = await api.saveAdminSettings({
          flash_sale_json: JSON.stringify(nextCfg),
        });
        setSettings(updated);
        showToast('อัปโหลดและบันทึกรูป Flash Sale เรียบร้อย');
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setUploadingFlashImg(false);
      e.target.value = '';
    }
  };

  const handleAddFlashSaleItem = () => {
    const sp = Math.max(0, Number(flashAddForm.sale_price) || 0);
    if (sp <= 0) {
      showToast('กรุณากรอกราคา Flash Sale ที่มากกว่า 0', 'error');
      return;
    }
    if (flashAddForm.game === 'custom' || flashAddForm.game === 'tft_random') {
      if (!String(flashAddForm.custom_title || '').trim()) {
        showToast('กรุณากรอกชื่อสินค้าก่อน', 'error');
        return;
      }
      setFlashSaleCfg((prev) => ({
        ...prev,
        items: [
          ...(prev.items || []),
          {
            id: `fs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            game: flashAddForm.game,
            ref_id: '',
            custom_title: String(flashAddForm.custom_title || '').trim(),
            custom_category:
              flashAddForm.game === 'tft_random'
                ? 'TFT Flash Sale'
                : String(flashAddForm.custom_category || 'ดีลพิเศษ').trim(),
            orig_price: Math.max(0, Number(flashAddForm.orig_price) || 9999),
            sale_price: sp,
            custom_image:
              String(flashAddForm.custom_image || '').trim() ||
              (flashAddForm.game === 'tft_random' ? '/flash-mythic-random.webp' : ''),
            badge: String(flashAddForm.badge || '').trim(),
            status: 'available',
            use_timer: flashAddForm.game === 'tft_random',
            stock_source_chibi_ids: [],
          },
        ],
      }));
      setFlashAddForm((p) => ({
        ...p,
        custom_title: '',
        orig_price: '',
        sale_price: '',
        custom_image: '',
        badge: '',
      }));
      return;
    }

    if (!flashAddForm.ref_id) {
      showToast('กรุณาเลือกรายการสินค้าก่อน', 'error');
      return;
    }
    setFlashSaleCfg((prev) => ({
      ...prev,
      items: [
        ...(prev.items || []),
        {
          id: `fs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          game: flashAddForm.game,
          ref_id: flashAddForm.ref_id,
          sale_price: sp,
          badge: String(flashAddForm.badge || '').trim(),
          status: 'available',
          use_timer: false,
        },
      ],
    }));
    setFlashAddForm((p) => ({ ...p, ref_id: '', sale_price: '', badge: '' }));
  };

  const handleSaveFlashSale = async () => {
    setSavingFlashSale(true);
    try {
      const updated = await api.saveAdminSettings({
        flash_sale_json: JSON.stringify(flashSaleCfg),
      });
      setSettings(updated);
      showToast('บันทึกการตั้งค่า Flash Sale หน้าแรกเรียบร้อย');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingFlashSale(false);
    }
  };

  const handleAddSaleRecord = async (e) => {
    e.preventDefault();
    if (!saleForm.title.trim()) {
      showToast('กรุณาระบุชื่อรายการขาย', 'error');
      return;
    }
    setSavingSale(true);
    try {
      await api.createSaleRecord({
        ...saleForm,
        revenue: Number(saleForm.revenue) || 0,
        cost: Number(saleForm.cost) || 0,
      });
      setSaleForm((p) => ({ ...p, title: '', revenue: '', cost: '', note: '' }));
      showToast('บันทึกรายการขายเรียบร้อย');
      loadDashboardStats(dashMonth, dashDate);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingSale(false);
    }
  };

  const handleDeleteSaleRecord = async (id) => {
    if (!window.confirm('ยืนยันลบรายการขายนี้?')) return;
    try {
      await api.deleteSaleRecord(id);
      showToast('ลบรายการขายแล้ว');
      loadDashboardStats(dashMonth, dashDate);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleAddMonthlyExpense = async (e) => {
    e.preventDefault();
    if (!expenseForm.title.trim() || !Number(expenseForm.amount)) {
      showToast('กรุณากรอกชื่อค่าใช้จ่ายและจำนวนเงิน', 'error');
      return;
    }
    setSavingExpense(true);
    try {
      await api.createMonthlyExpense({
        title: expenseForm.title.trim(),
        amount: Number(expenseForm.amount),
        month: expenseForm.recurring ? '' : dashMonth,
        note: expenseForm.note.trim(),
      });
      setExpenseForm({ title: '', amount: '', recurring: true, note: '' });
      showToast('เพิ่มค่าใช้จ่ายรายเดือนเรียบร้อย');
      loadDashboardStats(dashMonth, dashDate);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingExpense(false);
    }
  };

  const [dashSyncingJson, setDashSyncingJson] = useState(false);
  const [blacklistingSlip, setBlacklistingSlip] = useState(false);

  const handleBlacklistSlipFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBlacklistingSlip(true);
    try {
      const res = await api.blacklistSlip({ file });
      showToast(
        res.already_locked
          ? `สลิปนี้ (${res.trans_ref}) ถูกล็อกไว้ในระบบแล้ว`
          : `ล็อกสลิป ${res.trans_ref} เรียบร้อย (กันลูกค้านำมาเติมซ้ำในเว็บได้ 100%)`
      );
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBlacklistingSlip(false);
      e.target.value = '';
    }
  };

  const handleDashUploadStatusJson = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDashSyncingJson(true);
    try {
      const text = await file.text();
      const res = await api.syncListingsStatusJson(text);
      showToast(
        `ซิงค์ gs-status.json สำเร็จ: สถานะเปลี่ยน ${res.updated} • อัปเดตต้นทุน/วันที่ ${res.cost_updated || 0} รายการ`
      );
      await loadDashboardData();
      await loadDashboardStats(dashMonth, dashDate);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setDashSyncingJson(false);
      e.target.value = '';
    }
  };

  const handleDeleteMonthlyExpense = async (id) => {
    if (!window.confirm('ยืนยันลบค่าใช้จ่ายนี้?')) return;
    try {
      await api.deleteMonthlyExpense(id);
      showToast('ลบค่าใช้จ่ายแล้ว');
      loadDashboardStats(dashMonth, dashDate);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const AI_ARTICLE_PROMPT = `ช่วยเขียนบทความ/กิจกรรมสำหรับเว็บ REXIZSHOP โดยตอบกลับเป็น JSON Object รูปแบบด้านล่างนี้เท่านั้น (ห้ามมีข้อความอื่นนอก JSON):

{
  "type": "article",
  "title": "หัวข้อบทความภาษาไทยที่น่าสนใจ",
  "summary": "คำอธิบายสั้นๆ 1-2 บรรทัด",
  "cover_image": "https://ลิงก์รูปหน้าปก.jpg",
  "content": "## หัวข้อย่อยที่ 1\\nเนื้อหาทั่วไป **ข้อความตัวหนา** และ [yellow]เน้นสีเหลืองทอง[/yellow] หรือ [cyan]เน้นสีฟ้า[/cyan]\\n\\n[img]https://ลิงก์รูปประกอบแทรกกลางบทความ.jpg[/img]\\n\\n## วิดีโอแนะนำ\\n[video]https://www.youtube.com/watch?v=VIDEO_ID[/video]\\n\\nดูเพิ่มเติมที่ [link=https://rexiz.net/tft]คลิกที่นี่[/link]",
  "images": [
    "https://ลิงก์รูปแกลเลอรีท้ายบทความ1.jpg",
    "https://ลิงก์รูปแกลเลอรีท้ายบทความ2.jpg"
  ],
  "meta": {
    "reward": "(ใส่เฉพาะถ้า type เป็น event)",
    "duration": "(ใส่เฉพาะถ้า type เป็น event)",
    "schedule": "(ใส่เฉพาะถ้า type เป็น event)",
    "join_label": "ร่วมสนุกผ่านช่องทาง Facebook Page",
    "join_url": ""
  },
  "published": true,
  "pinned": false
}

หมายเหตุแท็กที่รองรับใน content:
- ## หัวข้อย่อย
- **ตัวหนา**
- [yellow]...[/yellow], [cyan]...[/cyan], [green]...[/green], [red]...[/red]
- [img]URL[/img] (แทรกรูปได้ไม่จำกัด)
- [video]YouTube_URL หรือ MP4_URL[/video]
- [link=URL]ข้อความลิงก์[/link]`;

  const handleCopyAiPostPrompt = async () => {
    try {
      await navigator.clipboard.writeText(AI_ARTICLE_PROMPT);
      showToast('คัดลอก Prompt + รูปแบบ JSON สำหรับ AI แล้ว! เอาไปวางให้ AI เขียนบทความได้เลย');
    } catch {
      showToast('คัดลอกไม่สำเร็จ', 'error');
    }
  };

  const handleImportAiPostJson = () => {
    try {
      let cleaned = String(aiPostJsonText || '').trim();
      cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
      const obj = JSON.parse(cleaned);
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
        throw new Error('JSON ต้องเป็น Object ({ ... })');
      }
      setPostForm({
        id: postForm.id,
        type: obj.type === 'event' ? 'event' : 'article',
        title: String(obj.title || ''),
        summary: String(obj.summary || ''),
        content: String(obj.content || ''),
        cover_image: String(obj.cover_image || ''),
        images: Array.isArray(obj.images) ? obj.images.filter((u) => typeof u === 'string' && u.trim()) : [],
        meta: {
          reward: String(obj.meta?.reward || ''),
          duration: String(obj.meta?.duration || ''),
          schedule: String(obj.meta?.schedule || ''),
          join_label: String(obj.meta?.join_label || ''),
          join_url: String(obj.meta?.join_url || ''),
        },
        published: obj.published !== false,
        pinned: Boolean(obj.pinned),
      });
      setShowPostPreview(true);
      showToast('นำเข้าบทความจาก AI JSON ลงฟอร์ม + เปิดตัวอย่างเรียบร้อย!');
    } catch (err) {
      showToast(`อ่าน JSON ไม่สำเร็จ: ${err.message}`, 'error');
    }
  };

  const handleSavePost = async (e) => {
    e.preventDefault();
    if (!postForm.title.trim()) {
      showToast('กรุณากรอกหัวข้อ', 'error');
      return;
    }
    setSavingPost(true);
    try {
      if (postForm.id) {
        await api.updatePost(postForm.id, postForm);
        showToast('อัปเดตโพสต์เรียบร้อย');
      } else {
        await api.createPost(postForm);
        showToast('สร้างโพสต์ใหม่เรียบร้อย');
      }
      setPostForm(EMPTY_POST);
      await loadDashboardData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingPost(false);
    }
  };

  const handleDeletePost = async (post) => {
    if (!window.confirm(`ยืนยันลบ "${post.title}"?`)) return;
    try {
      await api.deletePost(post.id);
      if (postForm.id === post.id) setPostForm(EMPTY_POST);
      showToast('ลบโพสต์เรียบร้อย');
      await loadDashboardData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleSaveRobloxCfg = async (e) => {
    e.preventDefault();
    let parsedMaps = [];
    try {
      parsedMaps = JSON.parse(robloxMapsJsonText || '[]');
      if (!Array.isArray(parsedMaps)) throw new Error('ข้อมูลแมพเกมพาสต้องเป็น JSON Array');
    } catch (err) {
      showToast(`JSON แมพเกมพาสไม่ถูกต้อง: ${err.message}`, 'error');
      return;
    }

    const pkgs = robloxPackagesText
      .split(/[,\s]+/)
      .map((v) => Number(v.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);

    const cleanedGroups = (robloxCfg.groups || [])
      .map((g) => ({ name: String(g?.name || '').trim(), url: String(g?.url || '').trim() }))
      .filter((g) => g.name || g.url);

    const payloadCfg = {
      ...robloxCfg,
      groups: cleanedGroups,
      group_rate: Number(robloxCfg.group_rate) || 5,
      rplus_rate: Number(robloxCfg.rplus_rate) || 4.5,
      rplus_packages: pkgs.length > 0 ? pkgs : [10, 20, 50, 100, 200, 500, 1000],
      gamepass_rate: Number(robloxCfg.gamepass_rate) || 5,
      gamepass_maps: parsedMaps,
    };

    setSavingRobloxCfg(true);
    try {
      const updated = await api.saveAdminSettings({
        roblox_config_json: JSON.stringify(payloadCfg),
      });
      setSettings(updated);
      setRobloxCfg(payloadCfg);
      showToast('บันทึกการตั้งค่า Roblox เรียบร้อย');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingRobloxCfg(false);
    }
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
    const gs = String(filename || '').match(/GS#?(\d{2,6})/i);
    if (gs) return { code: `GS${gs[1].padStart(4, '0')}`, price: null };
    const num = base.match(/(?:^|[_\-\s])(\d{3,4})(?:\D|$)/);
    if (num) return { code: `GS${num[1].padStart(4, '0')}`, price: null };
    return { code: null, price: null };
  };

  const normalizeClientBulkCode = (raw) => {
    const s = String(raw || '').trim().toUpperCase();
    if (!s) return null;
    const gs = s.match(/^GS#?(\d{1,6})$/i);
    if (gs) return `GS${gs[1].padStart(4, '0')}`;
    if (/^[A-Z]{2,6}\d{2,6}$/.test(s)) return s;
    return null;
  };

  const extractClientJsonRows = (parsed, fileName, fallbackCode, hintKind) => {
    const rows = [];
    const inspectOne = (obj, codeFallback) => {
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
      const code =
        normalizeClientBulkCode(obj?.account || obj?.code || obj?.listing?.account || obj?.listing?.code) ||
        codeFallback;
      if (!code) return false;
      const isDetail = Array.isArray(obj.items) && typeof obj.steps === 'object';
      const isPrice =
        Boolean(obj.listing && typeof obj.listing === 'object') ||
        'price_cash' in obj ||
        'allow_installment' in obj ||
        'installment_down' in obj ||
        'installment_monthly' in obj ||
        'rank_label' in obj ||
        'bind_status' in obj ||
        /^price_/i.test(String(fileName).split(/[\\/]/).pop() || '') ||
        hintKind === 'price';
      if (isDetail) {
        rows.push({ kind: 'info', code, price: null });
        return true;
      }
      if (isPrice) {
        const src = obj.listing && typeof obj.listing === 'object' ? obj.listing : obj;
        const price = src?.price_cash != null && src.price_cash !== '' ? Number(src.price_cash) : null;
        rows.push({ kind: 'price', code, price: Number.isFinite(price) ? price : null });
        return true;
      }
      return false;
    };

    if (Array.isArray(parsed)) {
      for (const item of parsed) inspectOne(item, null);
    } else if (parsed && typeof parsed === 'object') {
      if (!inspectOne(parsed, fallbackCode)) {
        if (Array.isArray(parsed.listings) || Array.isArray(parsed.accounts)) {
          const list = Array.isArray(parsed.listings) ? parsed.listings : parsed.accounts;
          for (const item of list) inspectOne(item, null);
        } else {
          for (const [k, v] of Object.entries(parsed)) {
            const keyCode = normalizeClientBulkCode(k);
            if (keyCode && v && typeof v === 'object') {
              inspectOne(v, keyCode);
            }
          }
        }
      }
    }
    return rows;
  };

  const handleBulkFilesSelected = async (e, hintKind) => {
    const picked = Array.from(e.target.files || []);
    if (!picked.length) return;
    const entries = [];
    for (const file of picked) {
      const displayName = file.webkitRelativePath || file.name;
      const isJsonFile = /\.json$/i.test(file.name) || file.type === 'application/json';
      const isImageFile = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(file.name);

      // When picking a whole folder, ignore non-image / non-json system files (like desktop.ini / .DS_Store)
      if (hintKind === 'folder' && !isJsonFile && !isImageFile) continue;

      if (isImageFile && (hintKind === 'image' || hintKind === 'folder' || !isJsonFile)) {
        const det = detectClientCode(displayName);
        entries.push({
          file,
          displayName,
          rows: [{ kind: 'image', code: det.code, price: det.price }],
        });
      } else {
        const fallbackCode = detectClientCode(displayName).code;
        let rows = [];
        try {
          const parsed = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
          rows = extractClientJsonRows(parsed, displayName, fallbackCode, hintKind);
        } catch {
          rows = [];
        }
        entries.push({
          file,
          displayName,
          rows: rows.length > 0 ? rows : [{ kind: 'unknown', code: null, price: null }],
        });
      }
    }
    setBulkFiles((prev) => [...prev, ...entries]);
    setBulkReport(null);
    e.target.value = '';
  };

  const handleBulkAddPastedJson = () => {
    const raw = bulkPasteJson.trim();
    if (!raw) return;
    let parsed;
    try {
      parsed = JSON.parse(raw.replace(/^\uFEFF/, ''));
    } catch {
      showToast('รูปแบบ JSON ไม่ถูกต้อง กรุณาตรวจสอบเครื่องหมายปีกกาหรือคอมมา', 'error');
      return;
    }
    const displayName = `pasted_${Date.now()}.json`;
    const rows = extractClientJsonRows(parsed, displayName, null, null);
    if (!rows.length) {
      showToast('ไม่พบรหัสไอดี (GSXXXX) หรือข้อมูล detail.json / JSON ราคา ในข้อความที่วาง', 'error');
      return;
    }
    const file = new File([raw], displayName, { type: 'application/json' });
    setBulkFiles((prev) => [...prev, { file, displayName, rows }]);
    setBulkPasteJson('');
    setBulkReport(null);
    showToast(`เพิ่มข้อมูลจาก JSON ที่วางแล้ว (${rows.length} รายการ)`);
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

  const handleStatusJsonUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSyncingStatusJson(true);
    try {
      const text = await file.text();
      const res = await api.syncListingsStatusJson(text);
      showToast(`อัปเดตสถานะสำเร็จ: เปลี่ยน ${res.updated} ไอดี (คงเดิม ${res.unchanged} ไอดี)`);
      await loadDashboardData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSyncingStatusJson(false);
      e.target.value = '';
    }
  };

  const handleChangeRole = async (userId, nextRole) => {
    try {
      await api.updateUserRole(userId, nextRole);
      showToast(`อัปเดตสิทธิ์ผู้ใช้เป็น ${nextRole.toUpperCase()} เรียบร้อย`);
      await loadDashboardData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleAdjustPoints = async (userId) => {
    const delta = parseInt(pointsDeltaMap[userId], 10);
    if (!Number.isFinite(delta) || delta === 0) {
      showToast('กรุณากรอกจำนวนบาท (+ หรือ - เช่น 100 หรือ -50)', 'error');
      return;
    }
    setAdjustingUserId(userId);
    try {
      await api.adjustUserPoints(userId, delta, pointsNoteMap[userId] || 'ปรับบาทโดยแอดมิน');
      setPointsDeltaMap((p) => ({ ...p, [userId]: '' }));
      setPointsNoteMap((p) => ({ ...p, [userId]: '' }));
      showToast(`ปรับบาท ${delta > 0 ? `+${delta}` : delta} เรียบร้อย`);
      await loadDashboardData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setAdjustingUserId(null);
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
        `อ่าน detail.json สำเร็จ: ${merged.account || 'OK'} (พบรายการที่ครอบครอง ${merged.owned_items?.length || 0} รายการ)`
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

  const handleTftJsonFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setTftJsonText(text);
      showToast(`โหลดไฟล์ ${file.name} แล้ว กดปุ่ม "นำเข้าและจับคู่ชื่อ" ด้านล่างได้เลย`);
    } catch (err) {
      showToast(`อ่านไฟล์ไม่สำเร็จ: ${err.message}`, 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleImportTftJson = async () => {
    if (!tftJsonText.trim()) {
      showToast('กรุณาเลือกไฟล์หรือวาง JSON สต็อก TFT ก่อน', 'error');
      return;
    }
    setImportingTftJson(true);
    setTftJsonReport(null);
    try {
      const res = await api.importTftJson({
        raw_json: tftJsonText,
        mode: tftJsonMode,
        default_price: tftJsonDefaultPrice ? Number(tftJsonDefaultPrice) : null,
      });
      setTftJsonReport(res);
      showToast(
        `นำเข้าสต็อก TFT สำเร็จ: เพิ่มใหม่ ${res.added_entries} ไอดี${
          res.duplicate_skipped ? ` (ข้ามซ้ำ ${res.duplicate_skipped})` : ''
        }${res.unmatched_saved ? ` • เก็บจับคู่ไม่ได้ ${res.unmatched_saved} ไอดี` : ''}`
      );
      await loadDashboardData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setImportingTftJson(false);
    }
  };

  const handleAssignUnmatched = async (item) => {
    const chibiId = unmatchedPickMap[item.id] || '';
    if (!chibiId) {
      showToast('กรุณาเลือกชื่อจิบิที่ต้องการจับคู่ก่อน', 'error');
      return;
    }
    setAssigningUnmatchedId(item.id);
    try {
      const res = await api.assignAdminTftUnmatched(item.id, chibiId);
      showToast(
        res.added
          ? `ย้าย ${item.raw_id} เข้าสต็อก "${res.chibi_name}" แล้ว`
          : `ไอดี ${item.raw_id} มีอยู่ในสต็อกแล้ว (ลบออกจากคิวค้างแล้ว)`
      );
      setUnmatchedPickMap((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      await loadDashboardData();
    } catch (err) {
      showToast(err.message || 'ย้ายเข้าสต็อกไม่สำเร็จ', 'error');
    } finally {
      setAssigningUnmatchedId(null);
    }
  };

  const handleDeleteUnmatched = async (itemId) => {
    try {
      await api.deleteAdminTftUnmatched(itemId);
      setTftUnmatched((prev) => prev.filter((x) => x.id !== itemId));
      showToast('ลบรายการออกจากคิวค้างจับคู่แล้ว');
    } catch (err) {
      showToast(err.message || 'ลบไม่สำเร็จ', 'error');
    }
  };

  const handleClearUnmatched = async () => {
    if (!window.confirm(`ต้องการล้างไอดีที่จับคู่ไม่ได้ทั้งหมด (${tftUnmatched.length} ไอดี) ใช่ไหม?`)) return;
    setClearingUnmatched(true);
    try {
      await api.clearAdminTftUnmatched();
      setTftUnmatched([]);
      showToast('ล้างรายการค้างจับคู่ทั้งหมดแล้ว');
    } catch (err) {
      showToast(err.message || 'ล้างไม่สำเร็จ', 'error');
    } finally {
      setClearingUnmatched(false);
    }
  };

  const handleCopyAllUnmatched = async () => {
    if (!tftUnmatched.length) return;
    const text = tftUnmatched.map((x) => x.raw_line || `${x.raw_id}:${x.raw_password}:${x.raw_reward}`).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      showToast(`คัดลอกไอดีค้างจับคู่ทั้งหมด ${tftUnmatched.length} บรรทัดแล้ว`);
    } catch {
      showToast('คัดลอกไม่สำเร็จ', 'error');
    }
  };

  const loadTftStockLookup = useCallback(async (opts = {}) => {
    setTftStockLoading(true);
    try {
      const res = await api.getAdminTftStock({
        q: opts.q !== undefined ? opts.q : tftStockQuery,
        chibi_id: opts.chibi_id !== undefined ? opts.chibi_id : tftStockChibiFilter,
        status: opts.status !== undefined ? opts.status : tftStockStatusFilter,
      });
      setTftStockItems(res.items || []);
      setTftStockCounts({
        available: Number(res.total_available || 0),
        sold: Number(res.total_sold || 0),
      });
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setTftStockLoading(false);
    }
  }, [tftStockQuery, tftStockChibiFilter, tftStockStatusFilter]);

  useEffect(() => {
    if (authed && tab === 'tft') {
      loadTftStockLookup();
    }
  }, [authed, tab, tftStockStatusFilter, tftStockChibiFilter]);

  const toggleSelectTftStockId = (id) => {
    setSelectedTftStockIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleExportTftStock = async ({
    mode = 'download', // download | copy
    scope = 'all_available', // all_available | filtered | selected | chibi
    chibiId = '',
    chibiName = '',
  } = {}) => {
    if (scope === 'selected' && selectedTftStockIds.length === 0) {
      showToast('กรุณาติ๊กเลือกรายการไอดีที่ต้องการดึงก่อน', 'error');
      return;
    }
    setExportingTftStock(true);
    try {
      const params =
        scope === 'all_available'
          ? { status: 'available' }
          : scope === 'selected'
          ? { status: 'all', ids: selectedTftStockIds }
          : scope === 'chibi'
          ? { status: 'available', chibi_id: chibiId }
          : {
              q: tftStockQuery,
              chibi_id: tftStockChibiFilter,
              status: tftStockStatusFilter,
            };

      const res = await api.exportAdminTftStock(params);
      const items = res.items || [];
      if (items.length === 0) {
        showToast('ไม่พบรายการไอดีในสต็อกตามเงื่อนไขที่เลือก', 'error');
        return;
      }

      let content = '';
      let ext = 'txt';
      let mime = 'text/plain;charset=utf-8';
      if (tftExportFormat === 'json') {
        content = JSON.stringify(
          items.map((it) => ({
            line: it.line,
            id: it.id,
            password: it.password,
            reward: it.reward,
          })),
          null,
          2
        );
        ext = 'json';
        mime = 'application/json;charset=utf-8';
      } else if (tftExportFormat === 'userpass') {
        content = items.map((it) => `${it.id}:${it.password}`).join('\n');
      } else {
        content = items.map((it) => it.line).join('\n');
      }

      if (mode === 'copy') {
        await navigator.clipboard.writeText(content);
        showToast(`คัดลอกสต็อก TFT เรียบร้อย (${items.length} ไอดี)`);
        return;
      }

      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10);
      const safeName = chibiName
        ? chibiName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
        : scope;
      a.href = url;
      a.download = `tft-stock-${safeName}-${stamp}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast(`ดึงไฟล์สต็อก TFT สำเร็จ (${items.length} ไอดี)`);
    } catch (err) {
      showToast(err.message || 'ดึงสต็อกไม่สำเร็จ', 'error');
    } finally {
      setExportingTftStock(false);
    }
  };

  const handleSaveAllTftPrices = async () => {
    const changed = [];
    for (const c of tftChibisAdmin) {
      const raw = tftPriceMap[c.id];
      const currentStr = c.price_cash ? String(c.price_cash) : '';
      const nextStr = raw === undefined || raw === null ? '' : String(raw).trim();
      if (nextStr === currentStr) continue;
      if (nextStr !== '') {
        const num = Number(nextStr);
        if (!Number.isFinite(num) || num < 100) {
          showToast(`ราคาของ "${c.name}" ต้องไม่ต่ำกว่า 100 บาท`, 'error');
          return;
        }
        changed.push({ id: c.id, price_cash: Math.round(num) });
      } else {
        changed.push({ id: c.id, price_cash: null });
      }
    }

    // If nothing differs, save all chibis that currently have a valid price >= 100
    const payloadUpdates =
      changed.length > 0
        ? changed
        : tftChibisAdmin
            .map((c) => {
              const num = Number(tftPriceMap[c.id]);
              return Number.isFinite(num) && num >= 100 ? { id: c.id, price_cash: Math.round(num) } : null;
            })
            .filter(Boolean);

    if (payloadUpdates.length === 0) {
      showToast('ไม่มีรายการราคาที่ต้องบันทึก', 'error');
      return;
    }

    setSavingAllTftPrices(true);
    try {
      const res = await api.bulkUpdateTftPrices({ updates: payloadUpdates });
      showToast(`บันทึกราคาทั้งหมดเรียบร้อย (${res.updated} รายการ)`);
      await loadDashboardData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingAllTftPrices(false);
    }
  };

  const handleDeleteSingleTftStockItem = async (item) => {
    if (!window.confirm(`ยืนยันลบไอดี "${item.delivery_line}" ออกจากสต็อก?`)) return;
    try {
      await api.deleteAdminTftStockItem(item.id);
      showToast('ลบไอดีออกจากสต็อกแล้ว');
      await Promise.all([loadDashboardData(), loadTftStockLookup()]);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleInspectChibiStock = (chibiId) => {
    setTftStockChibiFilter(chibiId);
    setTftStockStatusFilter('all');
    loadTftStockLookup({ chibi_id: chibiId, status: 'all' });
    setTimeout(() => {
      document.getElementById('tft-stock-lookup')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };

  const handleSaveSingleTftPrice = async (chibiId) => {
    const val = tftPriceMap[chibiId];
    const num = Number(val);
    if (!Number.isFinite(num) || num < 100) {
      showToast('ราคาขั้นต่ำสำหรับ TFT คือ ฿100', 'error');
      return;
    }
    setSavingTftPriceId(chibiId);
    try {
      await api.updateAdminTftChibi(chibiId, { price_cash: Math.round(num) });
      showToast('บันทึกราคาเรียบร้อย');
      await loadDashboardData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingTftPriceId(null);
    }
  };

  const handleBulkSetTftPrice = async (scope) => {
    const num = Number(tftBulkPrice);
    if (!Number.isFinite(num) || num < 100) {
      showToast('ราคาขั้นต่ำสำหรับ TFT คือ ฿100', 'error');
      return;
    }
    const label = scope === 'all' ? 'จิบิทั้งหมดทุกตัว' : 'เฉพาะจิบิที่มีของในสต็อก';
    if (!window.confirm(`ยืนยันตั้งราคา ${formatBaht(num)} ให้${label}?`)) return;
    setSavingTftBulk(true);
    try {
      const res = await api.bulkUpdateTftPrices({ scope, price_cash: num });
      showToast(`อัปเดตราคาสำเร็จ ${res.updated} รายการ (${formatBaht(num)})`);
      await loadDashboardData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingTftBulk(false);
    }
  };

  const handleClearTftStock = async (chibiId = '', chibiName = '') => {
    const msg = chibiId
      ? `ยืนยันล้างสต็อกที่ยังไม่ขายของ "${chibiName}" ทั้งหมด?`
      : 'ยืนยันล้างสต็อก TFT ที่ยังไม่ขายทั้งหมดในระบบ? (ประวัติที่ขายไปแล้วจะยังคงอยู่)';
    if (!window.confirm(msg)) return;
    setClearingTftStock(true);
    try {
      const res = await api.clearTftStock(chibiId);
      showToast(`ล้างสต็อกเรียบร้อย (ลบออก ${res.deleted} ไอดี)`);
      await loadDashboardData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setClearingTftStock(false);
    }
  };

  const handleSaveTftGuide = async () => {
    setSavingTftGuide(true);
    try {
      const updated = await api.saveAdminSettings({
        tft_guide_text: settings.tft_guide_text || '',
        tft_guide_youtube_url: settings.tft_guide_youtube_url || '',
        tft_customer_info_text: settings.tft_customer_info_text || '',
      });
      setSettings(updated);
      showToast('บันทึกข้อความตัวอย่าง / ลิงก์ YouTube เรียบร้อย');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingTftGuide(false);
    }
  };

  // ========================
  // SETTINGS HANDLERS
  // ========================

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      // Never overwrite dedicated JSON settings (DDC/TFT cost, Flash Sale, Roblox, Slides, Recommended) from generic store settings form
      const {
        tft_cost_config_json: _ignoreTftCost,
        tft_unit_cost: _ignoreTftUnit,
        flash_sale_json: _ignoreFlash,
        roblox_config_json: _ignoreRoblox,
        home_slides_json: _ignoreSlides,
        recommended_items_json: _ignoreRec,
        ...generalSettings
      } = settings || {};
      const updated = await api.saveAdminSettings(generalSettings);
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
            <div className="w-full overflow-x-auto">
              <div ref={turnstileRef} className="mx-auto block w-[300px] min-h-[65px]" />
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
    { id: 'dashboard', label: 'แดชบอร์ดยอดขาย', icon: BarChart3 },
    { id: 'listings', label: 'รายการไอดี', icon: List },
    { id: 'editor', label: form.id ? 'แก้ไขไอดี' : 'เพิ่มไอดี', icon: Plus },
    { id: 'tft', label: 'TFT สต็อก & ราคา', icon: Sparkles },
    { id: 'rplus', label: 'คิว R+ อัตโนมัติ', icon: Zap },
    { id: 'roblox', label: 'ตั้งค่า Roblox', icon: Gamepad2 },
    { id: 'posts', label: `กิจกรรม & บทความ (${postsList.length})`, icon: BookOpen },
    { id: 'users', label: `สมาชิก (${usersList.length})`, icon: Users },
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
        {/* ==================== TAB R+: AUTOMATED ROBUX QUEUE ==================== */}
        {tab === 'rplus' && <AdminRplusPanel onToast={showToast} />}

        {/* ==================== TAB 0: SALES & PROFIT DASHBOARD ==================== */}
        {tab === 'dashboard' && (
          <div className="space-y-6 max-w-5xl mx-auto">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-extrabold text-white flex items-center gap-2">
                  <BarChart3 className="h-5 w-5 text-cyan-400" />
                  แดชบอร์ดยอดขาย &amp; กำไร-ขาดทุน
                </h2>
                <p className="text-xs text-slate-400">
                  สรุปจำนวนที่ขายได้ รายวัน / รายเดือน แยกหมวด TFT, Golden Spatula และ Roblox พร้อมคำนวณกำไรสุทธิ
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-400">
                  <span>รายวัน:</span>
                  <input
                    type="date"
                    value={dashDate}
                    onChange={(e) => {
                      const d = e.target.value;
                      setDashDate(d);
                      if (d && d.length >= 7) setDashMonth(d.slice(0, 7));
                    }}
                    className="bg-transparent text-xs font-bold text-white outline-none"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-400">
                  <span>รายเดือน:</span>
                  <input
                    type="month"
                    value={dashMonth}
                    onChange={(e) => setDashMonth(e.target.value)}
                    className="bg-transparent text-xs font-bold text-white outline-none"
                  />
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-rose-500/45 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-500/25">
                  {blacklistingSlip ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Lock className="h-3.5 w-3.5" />
                  )}
                  ล็อกสลิปใช้แล้ว
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleBlacklistSlipFile}
                    className="hidden"
                  />
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-400/15 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-400/25">
                  {dashSyncingJson ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileJson className="h-3.5 w-3.5" />
                  )}
                  อัปโหลด gs-status.json
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={handleDashUploadStatusJson}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => loadDashboardStats(dashMonth, dashDate)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:text-white"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingDash ? 'animate-spin' : ''}`} />
                  รีเฟรช
                </button>
              </div>
            </div>

            {loadingDash && !dashData ? (
              <div className="flex justify-center py-14">
                <Loader2 className="h-7 w-7 animate-spin text-cyan-400" />
              </div>
            ) : dashData && (
              <>
                {/* Member Stats Row: Total / Daily / Monthly */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="rounded-2xl border border-indigo-500/30 bg-[#0e1526] p-4 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-slate-400">ยอดสมาชิกทั้งหมด</div>
                      <div className="mt-1 font-display text-2xl font-extrabold text-white">
                        {(dashData.members?.total || 0).toLocaleString('th-TH')}{' '}
                        <span className="text-sm font-bold text-slate-400">คน</span>
                      </div>
                    </div>
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-indigo-400/30 bg-indigo-500/15 text-indigo-300">
                      <Users className="h-5 w-5" />
                    </div>
                  </div>
                  <div className="rounded-2xl border border-cyan-500/30 bg-[#0e1526] p-4 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-slate-400">
                        สมาชิกใหม่วันที่ {dashData.today}
                      </div>
                      <div className="mt-1 font-display text-2xl font-extrabold text-cyan-300">
                        +{(dashData.members?.today || 0).toLocaleString('th-TH')}{' '}
                        <span className="text-sm font-bold text-slate-400">คน</span>
                      </div>
                    </div>
                    <span className="rounded-full border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-bold text-cyan-300">
                      รายวัน
                    </span>
                  </div>
                  <div className="rounded-2xl border border-emerald-500/30 bg-[#0e1526] p-4 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-slate-400">
                        สมาชิกใหม่เดือน {dashData.month}
                      </div>
                      <div className="mt-1 font-display text-2xl font-extrabold text-emerald-300">
                        +{(dashData.members?.month || 0).toLocaleString('th-TH')}{' '}
                        <span className="text-sm font-bold text-slate-400">คน</span>
                      </div>
                    </div>
                    <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
                      รายเดือน
                    </span>
                  </div>
                </div>

                {/* Top 3 Period Summary Cards: Today / Month / Total */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {[
                    { key: 'today', label: `ยอดขายวันที่ ${dashData.today}` },
                    { key: 'month', label: `ยอดขายเดือน ${dashData.month}` },
                    { key: 'total', label: 'ยอดขายสะสมทั้งหมด' },
                  ].map(({ key, label }) => {
                    const s = dashData.summary?.[key] || { count: 0, revenue: 0, cost: 0, profit: 0 };
                    const isProfit = s.profit >= 0;
                    return (
                      <div
                        key={key}
                        className="rounded-2xl border border-slate-800 bg-[#0e1526] p-4 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-400">{label}</span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold border ${
                              isProfit
                                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                                : 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                            }`}
                          >
                            {isProfit ? (
                              <TrendingUp className="h-3 w-3" />
                            ) : (
                              <TrendingDown className="h-3 w-3" />
                            )}
                            {isProfit ? 'กำไร' : 'ขาดทุน'}
                          </span>
                        </div>
                        <div className="font-display text-2xl font-extrabold text-white">
                          {s.count.toLocaleString('th-TH')}{' '}
                          <span className="text-sm font-bold text-slate-400">รายการ</span>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5 border-t border-slate-800 pt-2.5 text-[11px]">
                          <div>
                            <div className="text-slate-500">ยอดขาย</div>
                            <div className="font-bold text-cyan-300">
                              ฿{s.revenue.toLocaleString('th-TH')}
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-500">ต้นทุน</div>
                            <div className="font-bold text-slate-300">
                              ฿{s.cost.toLocaleString('th-TH')}
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-500">สุทธิ</div>
                            <div
                              className={`font-extrabold ${
                                isProfit ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {isProfit ? '+' : '-'}฿{Math.abs(s.profit).toLocaleString('th-TH')}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Breakdown by Section: TFT / Golden Spatula / Roblox */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {[
                    { key: 'tft', label: 'Teamfight Tactics (TFT)', accent: 'border-cyan-500/35' },
                    { key: 'golden_spatula', label: 'Golden Spatula', accent: 'border-amber-400/35' },
                    { key: 'roblox', label: 'Roblox (ไอดี / โรบัค / เกมพาส)', accent: 'border-emerald-500/35' },
                  ].map(({ key, label, accent }) => {
                    const sec = dashData.sections?.[key];
                    if (!sec) return null;
                    const monthProfit = sec.month.profit >= 0;
                    return (
                      <div
                        key={key}
                        className={`rounded-2xl border ${accent} bg-[#0e1526] p-4 space-y-3`}
                      >
                        <div className="font-display text-sm font-extrabold text-white">{label}</div>
                        <div className="space-y-2 text-xs">
                          <div className="flex items-center justify-between rounded-xl bg-[#080c14] px-3 py-2">
                            <span className="text-slate-400">วันที่ {dashData.today}</span>
                            <span className="font-bold text-white">
                              {sec.today.count.toLocaleString('th-TH')} ชิ้น • ฿
                              {sec.today.revenue.toLocaleString('th-TH')}
                            </span>
                          </div>
                          <div className="flex items-center justify-between rounded-xl bg-[#080c14] px-3 py-2">
                            <span className="text-slate-400">เดือน {dashData.month}</span>
                            <span className="font-bold text-cyan-300">
                              {sec.month.count.toLocaleString('th-TH')} ชิ้น • ฿
                              {sec.month.revenue.toLocaleString('th-TH')}
                            </span>
                          </div>
                          <div className="flex items-center justify-between rounded-xl bg-[#080c14] px-3 py-2">
                            <span className="text-slate-400">กำไรสุทธิเดือนนี้</span>
                            <span
                              className={`font-extrabold ${
                                monthProfit ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {monthProfit ? '+' : '-'}฿
                              {Math.abs(sec.month.profit).toLocaleString('th-TH')}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* TFT Default Unit Cost + Manual Sales Log */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <form
                    onSubmit={handleAddSaleRecord}
                    className="lg:col-span-7 rounded-2xl border border-slate-800 bg-[#0e1526] p-5 space-y-3.5"
                  >
                    <div>
                      <h3 className="font-display text-base font-bold text-white">
                        บันทึกยอดขาย / ต้นทุนเพิ่มเติม (เช่น เติมโรบัค, กดเกมพาส, ปรับต้นทุน)
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        ยอดซื้อ TFT อัตโนมัติ และไอดี GS/Roblox ที่เปลี่ยนสถานะเป็น &quot;ขายแล้ว&quot; จะถูกนับรวมให้อัตโนมัติอยู่แล้ว
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <select
                        value={saleForm.section}
                        onChange={(e) => setSaleForm({ ...saleForm, section: e.target.value })}
                        className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white"
                      >
                        <option value="roblox">Roblox (โรบัค/เกมพาส/ไอดี)</option>
                        <option value="golden_spatula">Golden Spatula</option>
                        <option value="tft">TFT</option>
                      </select>
                      <input
                        type="date"
                        value={saleForm.sold_at}
                        onChange={(e) => setSaleForm({ ...saleForm, sold_at: e.target.value })}
                        className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                      />
                      <input
                        value={saleForm.title}
                        onChange={(e) => setSaleForm({ ...saleForm, title: e.target.value })}
                        placeholder="ชื่อรายการ เช่น เติม R+ 500฿"
                        required
                        className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="number"
                        min="0"
                        value={saleForm.revenue}
                        onChange={(e) => setSaleForm({ ...saleForm, revenue: e.target.value })}
                        placeholder="ยอดขาย (บาท)"
                        className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                      />
                      <input
                        type="number"
                        min="0"
                        value={saleForm.cost}
                        onChange={(e) => setSaleForm({ ...saleForm, cost: e.target.value })}
                        placeholder="ต้นทุน (บาท)"
                        className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                      />
                      <button
                        type="submit"
                        disabled={savingSale}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
                      >
                        {savingSale ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                        บันทึกยอดขาย
                      </button>
                    </div>
                  </form>

                  <div className="lg:col-span-5 rounded-2xl border border-amber-400/30 bg-[#0e1526] p-5 space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display text-base font-bold text-white">
                          ต้นทุนเฉลี่ย TFT (ค่าเช่าเครื่อง DDC หลายเครื่อง + ค่าสมัครไอดี)
                        </h3>
                        <p className="text-[11px] text-slate-400">
                          เพิ่มเครื่องเช่าได้หลายรายการแม้มีวันหมดอายุซ้อนทับกัน แล้วระบบจะหารเฉลี่ยกับไอดี TFT ทั้งหมดให้อัตโนมัติ
                        </p>
                      </div>
                    </div>

                    {/* Add DDC Rental Row */}
                    <div className="rounded-xl border border-slate-800 bg-[#080c14] p-3 space-y-2">
                      <div className="text-[11px] font-bold text-amber-200">+ เพิ่มค่าเช่าเครื่องคอมพ์ (DDC)</div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={ddcForm.label}
                          onChange={(e) => setDdcForm({ ...ddcForm, label: e.target.value })}
                          placeholder="ชื่อเครื่อง เช่น DDC #1"
                          className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                        />
                        <input
                          type="number"
                          min="0"
                          value={ddcForm.cost}
                          onChange={(e) => setDdcForm({ ...ddcForm, cost: e.target.value })}
                          placeholder="ค่าเช่า (บาท) เช่น 2800"
                          className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                        />
                        <div>
                          <label className="mb-0.5 block text-[10px] text-slate-500">วันเริ่มเช่า (ไม่บังคับ)</label>
                          <input
                            type="date"
                            value={ddcForm.start_date}
                            onChange={(e) => setDdcForm({ ...ddcForm, start_date: e.target.value })}
                            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[10px] text-slate-500">วันหมดอายุ</label>
                          <input
                            type="date"
                            value={ddcForm.expires_at}
                            onChange={(e) => setDdcForm({ ...ddcForm, expires_at: e.target.value })}
                            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleAddDdcRental}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 py-1.5 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        เพิ่มรายการเครื่องเช่า
                      </button>
                    </div>

                    {/* List of DDC Rentals */}
                    {(tftCostCfg.rentals || []).length > 0 && (
                      <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                        {tftCostCfg.rentals.map((r, idx) => {
                          const dm = String(r.expires_at || '')
                            .trim()
                            .match(/^(\d{4})-(\d{2})-(\d{2})$/);
                          let daysLeft = null;
                          if (dm) {
                            const thNow = new Date(Date.now() + 7 * 3600 * 1000);
                            const todayUtc = Date.UTC(
                              thNow.getUTCFullYear(),
                              thNow.getUTCMonth(),
                              thNow.getUTCDate()
                            );
                            const expUtc = Date.UTC(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]));
                            daysLeft = Math.round((expUtc - todayUtc) / (24 * 60 * 60 * 1000));
                          }
                          return (
                            <div
                              key={r.id || idx}
                              className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-white truncate">
                                  {r.label} —{' '}
                                  <span className="text-amber-300">
                                    ฿{Number(r.cost || 0).toLocaleString('th-TH')}
                                  </span>
                                </div>
                                <div className="text-[10px] text-slate-400 flex flex-wrap items-center gap-1.5">
                                  <span>
                                    {r.start_date ? `${r.start_date} → ` : ''}
                                    {r.expires_at ? `หมด ${r.expires_at}` : 'ไม่ระบุวันหมด'}
                                  </span>
                                  {daysLeft !== null && (
                                    <span
                                      className={`rounded px-1.5 py-0.5 font-bold ${
                                        daysLeft <= 3
                                          ? 'bg-rose-500/20 text-rose-300'
                                          : 'bg-emerald-500/15 text-emerald-300'
                                      }`}
                                    >
                                      {daysLeft < 0
                                        ? 'หมดอายุแล้ว'
                                        : daysLeft === 0
                                          ? 'หมดวันนี้'
                                          : `เหลือ ${daysLeft} วัน`}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  const nextCfg = {
                                    ...tftCostCfg,
                                    rentals: (tftCostCfg.rentals || []).filter((_, i) => i !== idx),
                                  };
                                  setTftCostCfg(nextCfg);
                                  persistTftCostCfg(nextCfg, 'ลบรายการเครื่องเช่า DDC เรียบร้อย');
                                }}
                                className="rounded-lg p-1 text-rose-400 hover:bg-rose-500/15"
                                title="ลบรายการเครื่องเช่า"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Add Signup / Account Purchase Log Row (like DDC) */}
                    <div className="rounded-xl border border-slate-800 bg-[#080c14] p-3 space-y-2">
                      <div className="text-[11px] font-bold text-emerald-300">
                        + เพิ่มค่าสมัคร / ซื้อไอดีเปล่าเพิ่มเติม (เก็บประวัติ + จำนวนไอดีที่ได้)
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={signupForm.label}
                          onChange={(e) => setSignupForm({ ...signupForm, label: e.target.value })}
                          placeholder="รายการ เช่น ซื้อไอดีไก่ / ค่าเมล"
                          className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                        />
                        <input
                          type="number"
                          min="0"
                          value={signupForm.cost}
                          onChange={(e) => setSignupForm({ ...signupForm, cost: e.target.value })}
                          placeholder="จำนวนเงิน (บาท) เช่น 1050"
                          className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                        />
                        <input
                          type="number"
                          min="0"
                          value={signupForm.account_count}
                          onChange={(e) =>
                            setSignupForm({ ...signupForm, account_count: e.target.value })
                          }
                          placeholder="จำนวนไอดีที่ได้ (ไอดี) เช่น 200"
                          className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                        />
                        <input
                          type="date"
                          value={signupForm.date}
                          onChange={(e) => setSignupForm({ ...signupForm, date: e.target.value })}
                          className="w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleAddSignupLog}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        เพิ่มรายการค่าสมัคร / ซื้อไอดี
                      </button>
                    </div>

                    {/* List of Signup / Account Purchase Logs */}
                    {(tftCostCfg.signup_logs || []).length > 0 && (
                      <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                        {tftCostCfg.signup_logs.map((s, idx) => {
                          const accCnt = Number(s.account_count) || 0;
                          const unitP = accCnt > 0 ? (Number(s.cost) || 0) / accCnt : null;
                          return (
                            <div
                              key={s.id || idx}
                              className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-white truncate">
                                  {s.label} —{' '}
                                  <span className="text-emerald-300">
                                    ฿{Number(s.cost || 0).toLocaleString('th-TH')}
                                  </span>
                                </div>
                                <div className="text-[10px] text-slate-400 flex flex-wrap items-center gap-1.5">
                                  {accCnt > 0 && (
                                    <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-bold text-cyan-300">
                                      ได้ {accCnt.toLocaleString('th-TH')} ไอดี
                                      {unitP !== null ? ` (฿${unitP.toFixed(2)}/ไอดี)` : ''}
                                    </span>
                                  )}
                                  <span>{s.date || 'ไม่ระบุวันที่'}</span>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  const nextCfg = {
                                    ...tftCostCfg,
                                    signup_logs: (tftCostCfg.signup_logs || []).filter((_, i) => i !== idx),
                                  };
                                  setTftCostCfg(nextCfg);
                                  persistTftCostCfg(nextCfg, 'ลบรายการค่าสมัคร/ซื้อไอดีเรียบร้อย');
                                }}
                                className="rounded-lg p-1 text-rose-400 hover:bg-rose-500/15"
                                title="ลบรายการค่าสมัคร"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Per-ID Optional Cost */}
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                        หรือบวกค่าสมัครเพิ่มต่อ 1 ไอดี (บาท/ตัว • ไม่บังคับ)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={tftCostCfg.signup_cost_per_id}
                        onChange={(e) =>
                          setTftCostCfg({ ...tftCostCfg, signup_cost_per_id: e.target.value })
                        }
                        placeholder="เช่น 5"
                        className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={tftCostCfg.note}
                        onChange={(e) => setTftCostCfg({ ...tftCostCfg, note: e.target.value })}
                        placeholder="หมายเหตุเพิ่มเติม (ถ้ามี)"
                        className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                      />
                      <button
                        type="button"
                        disabled={savingTftCostCfg}
                        onClick={handleSaveTftUnitCost}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                      >
                        {savingTftCostCfg ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Save className="h-3.5 w-3.5" />
                        )}
                        บันทึกต้นทุน TFT
                      </button>
                    </div>

                    {/* OUTPUT SUMMARY BELOW */}
                    {(() => {
                      const totalAcc = Number(dashData.tft_cost_summary?.total_accounts || 0);
                      const availAcc = Number(dashData.tft_cost_summary?.available_accounts || 0);
                      const soldAcc = Number(dashData.tft_cost_summary?.sold_accounts || 0);
                      const rentalsTotal = (tftCostCfg.rentals || []).reduce(
                        (s, r) => s + (Number(r.cost) || 0),
                        0
                      );
                      const signupLogsTotal = (tftCostCfg.signup_logs || []).reduce(
                        (s, r) => s + (Number(r.cost) || 0),
                        0
                      );
                      const signupAccTotal = (tftCostCfg.signup_logs || []).reduce(
                        (s, r) => s + (Number(r.account_count) || 0),
                        0
                      );
                      const pool = rentalsTotal + signupLogsTotal;
                      const perIdExtra = Number(tftCostCfg.signup_cost_per_id) || 0;
                      const previewAvg =
                        pool > 0 || perIdExtra > 0
                          ? (totalAcc > 0 ? pool / totalAcc : 0) + perIdExtra
                          : Number(tftUnitCostInput) || 0;
                      return (
                        <div className="rounded-xl border border-amber-400/35 bg-amber-400/10 p-3.5 space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-300">
                              รวมค่าเช่าเครื่อง ({tftCostCfg.rentals?.length || 0} เครื่อง) + ค่าสมัคร ({tftCostCfg.signup_logs?.length || 0} รายการ):
                            </span>
                            <span className="font-bold text-cyan-300">
                              ฿{pool.toLocaleString('th-TH')}
                              {perIdExtra > 0 ? ` (+฿${perIdExtra}/ไอดี)` : ''}
                            </span>
                          </div>
                          {signupAccTotal > 0 && (
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-slate-300">จำนวนไอดีที่ซื้อ/สมัครรวม:</span>
                              <span className="font-bold text-emerald-300">
                                {signupAccTotal.toLocaleString('th-TH')} ไอดี (฿{signupLogsTotal.toLocaleString('th-TH')})
                              </span>
                            </div>
                          )}
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-300">หารจำนวนไอดี TFT ในเว็บทั้งหมด:</span>
                            <span className="font-bold text-white">
                              {totalAcc.toLocaleString('th-TH')} ไอดี{' '}
                              <span className="text-[10px] text-slate-400">
                                (พร้อมขาย {availAcc} • ขายแล้ว {soldAcc})
                              </span>
                            </span>
                          </div>
                          <div className="flex items-center justify-between border-t border-amber-400/25 pt-2 mt-1">
                            <span className="text-xs font-extrabold text-amber-200">
                              สรุปต้นทุนเฉลี่ยต่อไอดี TFT:
                            </span>
                            <span className="font-display text-xl font-black text-amber-300">
                              ฿{previewAvg.toLocaleString('th-TH', { maximumFractionDigits: 2 })} / ไอดี
                            </span>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {/* Overall Cash Flow (INCLUDING Unsold Inventory Cost + Expenses) */}
                {dashData.cashflow && (() => {
                  const cf = dashData.cashflow;
                  const isPos = cf.net_cashflow >= 0;
                  return (
                    <div
                      className={`rounded-2xl border p-5 space-y-4 ${
                        isPos
                          ? 'border-emerald-500/40 bg-emerald-500/10'
                          : 'border-rose-500/40 bg-rose-500/10'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="text-xs font-bold text-white">
                            กระแสเงินสดรวมทั้งหมด (รวมต้นทุนสต็อกที่ยังไม่ขาย + ค่าใช้จ่ายเว็บ)
                          </div>
                          <div className="text-[11px] text-slate-300 mt-0.5">
                            ดูชัดๆ ว่าตอนนี้เงินสดเข้ากระเป๋าจริงติดลบหรือบวกอยู่เท่าไหร่ (หักค่าไอดีที่ซื้อมาสต็อกไว้ทั้งหมดแล้ว)
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-[11px] text-slate-400">เงินสดสุทธิ (Net Cash Flow)</div>
                          <div
                            className={`font-display text-2xl sm:text-3xl font-extrabold ${
                              isPos ? 'text-emerald-300' : 'text-rose-300'
                            }`}
                          >
                            {isPos ? '+' : '-'}฿
                            {Math.abs(Number(cf.net_cashflow || 0)).toLocaleString('th-TH')}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                        <div className="rounded-xl bg-[#080c14]/80 border border-slate-800 p-3">
                          <div className="text-[11px] text-slate-400">รายรับจากที่ขายแล้ว</div>
                          <div className="mt-0.5 font-display text-sm font-extrabold text-cyan-300">
                            +฿{Number(cf.total_revenue || 0).toLocaleString('th-TH')}
                          </div>
                        </div>
                        <div className="rounded-xl bg-[#080c14]/80 border border-slate-800 p-3">
                          <div className="text-[11px] text-slate-400">ต้นทุนตัวที่ขายแล้ว</div>
                          <div className="mt-0.5 font-display text-sm font-extrabold text-slate-200">
                            -฿{Number(cf.sold_cost || 0).toLocaleString('th-TH')}
                          </div>
                        </div>
                        <div className="rounded-xl bg-[#080c14]/80 border border-amber-400/30 p-3">
                          <div className="text-[11px] text-amber-300">
                            ต้นทุนสต็อกยังไม่ขาย (GS {cf.unsold_gs_count} • TFT {cf.unsold_tft_count})
                          </div>
                          <div className="mt-0.5 font-display text-sm font-extrabold text-amber-300">
                            -฿{Number(cf.unsold_total_cost || 0).toLocaleString('th-TH')}
                          </div>
                        </div>
                        <div className="rounded-xl bg-[#080c14]/80 border border-slate-800 p-3">
                          <div className="text-[11px] text-slate-400">ค่าใช้จ่ายรายเดือนรวม</div>
                          <div className="mt-0.5 font-display text-sm font-extrabold text-rose-300">
                            -฿{Number(cf.expenses_total || 0).toLocaleString('th-TH')}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Net Profit After Monthly Expenses Banner */}
                {(() => {
                  const m = dashData.summary?.month || { profit: 0, expenses: 0, net_profit: 0 };
                  const netP = m.net_profit ?? m.profit;
                  const isPos = netP >= 0;
                  return (
                    <div
                      className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 sm:p-5 ${
                        isPos
                          ? 'border-emerald-500/40 bg-emerald-500/10'
                          : 'border-rose-500/40 bg-rose-500/10'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-bold text-slate-300">
                          กำไรสุทธิจริงเดือน {dashData.month} (หลังหักค่าใช้จ่ายรายเดือน เช่น ค่าโฮสต์/โดเมน/API)
                        </div>
                        <div className="mt-1 text-xs text-slate-400">
                          กำไรจากยอดขาย ฿{Number(m.profit || 0).toLocaleString('th-TH')} − ค่าใช้จ่ายรายเดือน ฿
                          {Number(m.expenses || 0).toLocaleString('th-TH')}
                        </div>
                      </div>
                      <div
                        className={`font-display text-2xl sm:text-3xl font-extrabold ${
                          isPos ? 'text-emerald-300' : 'text-rose-300'
                        }`}
                      >
                        {isPos ? '+' : '-'}฿{Math.abs(Number(netP || 0)).toLocaleString('th-TH')}
                      </div>
                    </div>
                  );
                })()}

                {/* Monthly Fixed Expenses Manager (Hosting / Domain / API / etc.) */}
                <div className="rounded-2xl border border-rose-500/25 bg-[#0e1526] p-5 space-y-4">
                  <div>
                    <h3 className="font-display text-base font-bold text-white">
                      ค่าใช้จ่ายรายเดือน (ค่าโฮสต์ Railway / โดเมน / API / อื่นๆ)
                    </h3>
                    <p className="text-xs text-slate-400">
                      เพิ่มรายจ่ายประจำเดือนหรือรายจ่ายเฉพาะเดือน เพื่อหักออกจากกำไรสุทธิอัตโนมัติ
                    </p>
                  </div>

                  <form
                    onSubmit={handleAddMonthlyExpense}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
                  >
                    <input
                      value={expenseForm.title}
                      onChange={(e) => setExpenseForm({ ...expenseForm, title: e.target.value })}
                      placeholder="เช่น ค่าโฮสต์ Railway, ค่า API เช็กสลิป"
                      required
                      className="sm:col-span-4 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="number"
                      min="1"
                      value={expenseForm.amount}
                      onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                      placeholder="จำนวนเงิน (บาท)"
                      required
                      className="sm:col-span-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                    />
                    <select
                      value={expenseForm.recurring ? 'recurring' : 'once'}
                      onChange={(e) =>
                        setExpenseForm({ ...expenseForm, recurring: e.target.value === 'recurring' })
                      }
                      className="sm:col-span-3 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"
                    >
                      <option value="recurring">จ่ายประจำทุกเดือน</option>
                      <option value="once">เฉพาะเดือน {dashMonth}</option>
                    </select>
                    <button
                      type="submit"
                      disabled={savingExpense}
                      className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-500 px-4 py-2 text-xs font-bold text-white hover:bg-rose-400 disabled:opacity-50"
                    >
                      {savingExpense ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Plus className="h-3.5 w-3.5" />
                      )}
                      เพิ่มค่าใช้จ่าย
                    </button>
                  </form>

                  {(dashData.monthly_expenses || []).length > 0 && (
                    <div className="space-y-2">
                      {dashData.monthly_expenses.map((ex) => (
                        <div
                          key={ex.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#080c14] px-3.5 py-2.5 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`rounded-md px-2 py-0.5 text-[10px] font-bold border ${
                                ex.month
                                  ? 'border-slate-700 bg-slate-800 text-slate-300'
                                  : 'border-amber-400/40 bg-amber-400/15 text-amber-300'
                              }`}
                            >
                              {ex.month ? `เดือน ${ex.month}` : 'ทุกเดือน'}
                            </span>
                            <span className="font-bold text-white truncate">{ex.title}</span>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="font-display font-extrabold text-rose-400">
                              -฿{Number(ex.amount || 0).toLocaleString('th-TH')}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDeleteMonthlyExpense(ex.id)}
                              className="rounded-lg p-1 text-rose-400 hover:bg-rose-500/15"
                              title="ลบค่าใช้จ่ายนี้"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Recent Manual Sales List */}
                {(dashData.manual_sales || []).length > 0 && (
                  <div className="rounded-2xl border border-slate-800 bg-[#0e1526] p-5 space-y-3">
                    <h3 className="font-display text-sm font-bold text-white">
                      รายการขายที่บันทึกเพิ่มเติมล่าสุด ({dashData.manual_sales.length})
                    </h3>
                    <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                      {dashData.manual_sales.map((s) => {
                        const prof = (Number(s.revenue) || 0) - (Number(s.cost) || 0);
                        return (
                          <div
                            key={s.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#080c14] px-3.5 py-2.5 text-xs"
                          >
                            <div>
                              <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-cyan-300 mr-2 uppercase">
                                {s.section}
                              </span>
                              <strong className="text-white">{s.title}</strong>
                              <span className="ml-2 text-[11px] text-slate-500">
                                {String(s.sold_at || '').slice(0, 10)}
                              </span>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="text-slate-300">
                                ขาย ฿{Number(s.revenue || 0).toLocaleString('th-TH')} / ทุน ฿
                                {Number(s.cost || 0).toLocaleString('th-TH')}
                              </span>
                              <span
                                className={`font-extrabold ${
                                  prof >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                }`}
                              >
                                {prof >= 0 ? '+' : '-'}฿{Math.abs(prof).toLocaleString('th-TH')}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleDeleteSaleRecord(s.id)}
                                className="rounded-lg p-1 text-rose-400 hover:bg-rose-500/15"
                                title="ลบรายการนี้"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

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

                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-500/45 bg-emerald-500/15 px-3.5 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25">
                  {syncingStatusJson ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4" />
                  )}
                  ซิงค์สถานะ (gs-status.json)
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={handleStatusJsonUpload}
                    className="hidden"
                  />
                </label>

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
                  : 'ยังไม่มีไอดี Golden Spatula — กดปุ่ม "เพิ่มไอดีใหม่" เพื่ออัปโหลดรูปและ detail.json ได้เลย'}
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
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="font-display text-lg font-bold text-white">
                  {form.id ? `แก้ไขไอดี ${form.code}` : 'เพิ่มไอดีเกมใหม่'}
                </h2>
                <select
                  value={form.game || 'golden_spatula'}
                  onChange={(e) => setForm({ ...form, game: e.target.value })}
                  className="rounded-xl border border-cyan-500/40 bg-slate-900 px-3 py-1.5 text-xs font-bold text-cyan-300 outline-none focus:border-cyan-400"
                >
                  <option value="golden_spatula">Golden Spatula</option>
                  <option value="roblox">Roblox (ไอดีเกมแมพต่างๆ)</option>
                </select>
              </div>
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
            {form.game === 'roblox' && (
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
                สำหรับไอดี <strong>Roblox</strong>: ใส่รหัส (เช่น RB0001), ราคาสด, ชื่อรายการ และระบุ <strong>ชื่อแมพ</strong> (เช่น Blox Fruits, Anime Vanguards) ในช่อง <strong>แรงค์ / แมพ</strong> ด้านล่างเพื่อให้ลูกค้ากรองเลือกแมพได้ครับ
              </div>
            )}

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

            {/* Step B: Import detail.json */}
            <div className="rounded-2xl border border-slate-800 bg-[#0e1526] p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-white">
                    2. นำเข้าไฟล์ detail.json (รองรับเลือกหลายรอบเพื่อ Merge อัตโนมัติ)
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
                  เลือก detail.json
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

        {/* ==================== TAB 3: TFT AUTO-STOCK, PRICE & GUIDE ==================== */}
        {tab === 'tft' && (() => {
          const q = tftSearch.trim().toLowerCase();
          const filteredTft = tftChibisAdmin.filter((c) => {
            if (tftStockFilter === 'in_stock' && !c.in_stock) return false;
            if (!q) return true;
            return c.name.toLowerCase().includes(q) || (c.note || '').toLowerCase().includes(q);
          });
          const guidePreviewEmbed = getYoutubeEmbedUrl(settings.tft_guide_youtube_url || '');

          return (
          <div className="space-y-5 max-w-5xl mx-auto">
            {/* Summary Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#0e1526] p-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="rounded-xl bg-cyan-500/15 px-3 py-1.5 text-xs font-bold text-cyan-300 border border-cyan-500/30">
                  จิบิทั้งหมด: {tftStats.total} ตัว
                </span>
                <span className="rounded-xl bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-300 border border-emerald-500/30">
                  มีของ: {tftStats.in_stock} ตัว ({tftStats.total_available_items || 0} ไอดีพร้อมส่ง)
                </span>
                <span className="rounded-xl bg-amber-400/15 px-3 py-1.5 text-xs font-bold text-amber-300 border border-amber-400/30">
                  ขายแล้ว: {tftStats.total_sold_items || 0} ไอดี
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={syncingRiot}
                  onClick={handleSyncRiot}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-bold text-cyan-300 hover:bg-cyan-500/25 disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingRiot ? 'animate-spin' : ''}`} />
                  ซิงค์รูปจาก Riot
                </button>
                <button
                  type="button"
                  disabled={clearingTftStock || (tftStats.total_available_items || 0) === 0}
                  onClick={() => handleClearTftStock()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-500/25 disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  ล้างสต็อก TFT ทั้งหมด
                </button>
              </div>
            </div>

            {/* 1. Auto-Stock JSON Importer */}
            <div className="rounded-2xl border border-cyan-500/30 bg-[#0e1526] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    1. เติมสต็อกอัตโนมัติ (วาง JSON — ส่งรหัส id:password:reward ทันทีเมื่อลูกค้าซื้อ)
                  </h2>
                  <p className="text-xs text-slate-400">
                    รองรับ JSON ที่มี <code className="text-cyan-300">line</code>, <code className="text-cyan-300">id</code>, <code className="text-cyan-300">password</code>, <code className="text-cyan-300">reward</code> จับคู่ชื่อ OCR อัตโนมัติและกันซ้ำให้อัตโนมัติ (ไม่เปิดเผยรหัสหน้าเว็บ ส่งให้ผู้ซื้อเท่านั้น)
                  </p>
                </div>
                <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-cyan-500/20 border border-cyan-500/40 px-3.5 py-2 text-xs font-bold text-cyan-300 hover:bg-cyan-500/30">
                  <FileJson className="h-4 w-4" />
                  เลือกไฟล์ .json
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={handleTftJsonFileUpload}
                    className="hidden"
                  />
                </label>
              </div>

              <textarea
                rows={6}
                value={tftJsonText}
                onChange={(e) => setTftJsonText(e.target.value)}
                placeholder={'วาง JSON Array ที่นี่ เช่น:\n[\n  {\n    "line": "rexizkaitfta0z69z:4Ym9QmYAezLy@r:Chibi Blood Moon Aatrox",\n    "id": "rexizkaitfta0z69z",\n    "password": "4Ym9QmYAezLy@r",\n    "reward": "Chibi Blood Moon Aatrox"\n  }\n]'}
                className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 font-mono text-xs text-cyan-100 placeholder-slate-500 outline-none focus:border-cyan-400"
              />

              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={tftJsonMode}
                  onChange={(e) => setTftJsonMode(e.target.value)}
                  className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"
                >
                  <option value="add">บวกเพิ่มเข้าสต็อกเดิม (กันซ้ำอัตโนมัติ)</option>
                  <option value="replace">ล้างสต็อกค้างเดิมแล้วแทนที่ด้วยไฟล์นี้</option>
                </select>

                <input
                  type="number"
                  min="100"
                  value={tftJsonDefaultPrice}
                  onChange={(e) => setTftJsonDefaultPrice(e.target.value)}
                  placeholder="ราคาเริ่มต้น (ขั้นต่ำ ฿100)"
                  className="w-52 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                />

                <button
                  type="button"
                  disabled={importingTftJson || !tftJsonText.trim()}
                  onClick={handleImportTftJson}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2 text-xs font-bold text-white shadow hover:brightness-110 disabled:opacity-50"
                >
                  {importingTftJson ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  นำเข้าสต็อกอัตโนมัติ
                </button>
              </div>

              {tftJsonReport && (
                <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3.5 text-xs space-y-2">
                  <div className="font-bold text-cyan-200">
                    เพิ่มเข้าสต็อกใหม่ {tftJsonReport.added_entries} ไอดี
                    {tftJsonReport.duplicate_skipped > 0
                      ? ` • ข้ามซ้ำ ${tftJsonReport.duplicate_skipped} ไอดี`
                      : ''}
                    {tftJsonReport.invalid_line_count > 0
                      ? ` • ไม่มี id/password ${tftJsonReport.invalid_line_count} รายการ`
                      : ''}{' '}
                    (รวมมีของ {tftJsonReport.unique_chibis_in_stock} ตัว)
                  </div>
                  <div className="space-y-1 text-slate-200">
                    {(tftJsonReport.matched_details || []).map((m, idx) => (
                      <div key={idx} className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-slate-400">{m.raw}</span>
                        <span className="text-cyan-400">→</span>
                        <strong className="text-emerald-300">{m.matched_name}</strong>
                        <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] text-amber-300">
                          ×{m.count} ({m.score}%)
                        </span>
                      </div>
                    ))}
                  </div>
                  {tftJsonReport.unmatched?.length > 0 && (
                    <div className="text-amber-300">
                      จับคู่ไม่ได้ ({tftJsonReport.unmatched.length}): {tftJsonReport.unmatched.join(', ')}
                      {tftJsonReport.unmatched_saved > 0
                        ? ` — ระบบบันทึกเก็บไว้ด้านล่างแล้ว (${tftJsonReport.unmatched_saved} ไอดี)`
                        : ''}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 1.5 Unmatched TFT Accounts Vault */}
            <div className={`rounded-2xl border p-5 space-y-3 ${tftUnmatched.length > 0 ? 'border-amber-500/40 bg-amber-950/15' : 'border-slate-800 bg-[#0e1526]'}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                    <AlertTriangle className={`h-4 w-4 ${tftUnmatched.length > 0 ? 'text-amber-400' : 'text-slate-500'}`} />
                    ไอดี TFT ที่จับคู่ชื่อไม่ได้ (เก็บไว้อัตโนมัติกันลืม)
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${tftUnmatched.length > 0 ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' : 'bg-slate-800 text-slate-400'}`}>
                      {tftUnmatched.length} ไอดี
                    </span>
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    ไอดีที่ชื่อ OCR เพี้ยนจนจับคู่ไม่ได้จะถูกเก็บไว้ที่นี่ถาวร สามารถเลือกจิบิที่ถูกต้องแล้วย้ายเข้าสต็อกได้ทันที หรือคัดลอกเก็บไว้เช็กภายหลัง
                  </p>
                </div>
                {tftUnmatched.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyAllUnmatched}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      คัดลอกทั้งหมด ({tftUnmatched.length})
                    </button>
                    <button
                      type="button"
                      disabled={clearingUnmatched}
                      onClick={handleClearUnmatched}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-500/25 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      ล้างทั้งหมด
                    </button>
                  </div>
                )}
              </div>

              {tftUnmatched.length === 0 ? (
                <div className="rounded-xl border border-slate-800/80 bg-slate-950/40 px-4 py-3 text-xs text-slate-500">
                  ไม่มีไอดีค้างจับคู่ในขณะนี้ — เมื่อมีการนำเข้า JSON แล้วชื่อเพี้ยนจับคู่ไม่ได้ ระบบจะเก็บไว้ให้ที่นี่อัตโนมัติ
                </div>
              ) : (
                <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                  {tftUnmatched.map((item) => {
                    const picked = unmatchedPickMap[item.id] || '';
                    const isBusy = assigningUnmatchedId === item.id;
                    return (
                      <div
                        key={item.id}
                        className="rounded-xl border border-amber-500/25 bg-slate-950/70 p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                              OCR: {item.raw_reward}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              {item.created_at ? new Date(item.created_at).toLocaleString('th-TH') : ''}
                            </span>
                          </div>
                          <div className="font-mono text-xs text-cyan-200 break-all">
                            {item.raw_id}:{item.raw_password}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <select
                            value={picked}
                            onChange={(e) =>
                              setUnmatchedPickMap((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            className="w-56 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-amber-400"
                          >
                            <option value="">-- เลือกจิบิที่ถูกต้อง --</option>
                            {[...tftChibisAdmin]
                              .sort((a, b) => a.name.localeCompare(b.name))
                              .map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                          </select>
                          <button
                            type="button"
                            disabled={!picked || isBusy}
                            onClick={() => handleAssignUnmatched(item)}
                            className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                          >
                            {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                            ย้ายเข้าสต็อก
                          </button>
                          <button
                            type="button"
                            title="คัดลอกบรรทัดนี้"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(item.raw_line || `${item.raw_id}:${item.raw_password}:${item.raw_reward}`);
                                showToast(`คัดลอก ${item.raw_id} แล้ว`);
                              } catch {
                                showToast('คัดลอกไม่สำเร็จ', 'error');
                              }
                            }}
                            className="rounded-xl border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:border-cyan-400 hover:text-cyan-300"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="ลบรายการนี้"
                            onClick={() => handleDeleteUnmatched(item.id)}
                            className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 2. Price & Stock Manager (Sorted by In-Stock First) */}
            <div className="rounded-2xl border border-slate-800 bg-[#0e1526] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center justify-between gap-3 w-full">
                  <div>
                    <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                      <DollarSign className="h-5 w-5 text-amber-300" />
                      2. จัดการราคาจิบิทั้งหมด (เรียงจากที่มีของก่อน)
                    </h2>
                    <p className="text-xs text-slate-400">
                      ตั้งราคาแยกแต่ละตัวแล้วกด &quot;บันทึกทั้งหมด&quot; ทีเดียว หรือตั้งราคาเท่ากันทั้งหมดได้ทันที (รายการที่ตั้งราคา + มีสต็อก จะเปิดปุ่ม &quot;ซื้อทันที&quot; หน้าร้านอัตโนมัติ)
                    </p>
                  </div>
                  {(() => {
                    const dirtyCount = tftChibisAdmin.filter((c) => {
                      const cur = c.price_cash ? String(c.price_cash) : '';
                      const nxt = tftPriceMap[c.id] === undefined || tftPriceMap[c.id] === null ? '' : String(tftPriceMap[c.id]).trim();
                      return cur !== nxt;
                    }).length;
                    return (
                      <button
                        type="button"
                        disabled={savingAllTftPrices}
                        onClick={handleSaveAllTftPrices}
                        className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold transition disabled:opacity-50 ${
                          dirtyCount > 0
                            ? 'bg-amber-400 text-slate-950 hover:bg-amber-300 shadow-lg shadow-amber-500/20'
                            : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
                        }`}
                      >
                        {savingAllTftPrices ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Save className="h-4 w-4" />
                        )}
                        {dirtyCount > 0 ? `บันทึกทั้งหมดที่แก้ไข (${dirtyCount})` : 'บันทึกทั้งหมด'}
                      </button>
                    );
                  })()}
                </div>
              </div>

              {/* Bulk Set Price + Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#080c14] p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min="100"
                    value={tftBulkPrice}
                    onChange={(e) => setTftBulkPrice(e.target.value)}
                    placeholder="ใส่ราคา (ขั้นต่ำ ฿100)"
                    className="w-44 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white outline-none focus:border-amber-400"
                  />
                  <button
                    type="button"
                    disabled={savingTftBulk || !tftBulkPrice}
                    onClick={() => handleBulkSetTftPrice('in_stock')}
                    className="rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    ตั้งราคาตัวที่มีของทั้งหมด
                  </button>
                  <button
                    type="button"
                    disabled={savingTftBulk || !tftBulkPrice}
                    onClick={() => handleBulkSetTftPrice('all')}
                    className="rounded-xl border border-amber-400/40 bg-amber-400/15 px-3.5 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-400/25 disabled:opacity-50"
                  >
                    ตั้งราคาทุกตัว ({tftChibisAdmin.length})
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={tftSearch}
                      onChange={(e) => setTftSearch(e.target.value)}
                      placeholder="ค้นหาชื่อจิบิ..."
                      className="w-44 rounded-xl border border-slate-700 bg-slate-900 py-1.5 pl-8 pr-3 text-xs text-white outline-none focus:border-cyan-400"
                    />
                  </div>
                  <select
                    value={tftStockFilter}
                    onChange={(e) => setTftStockFilter(e.target.value)}
                    className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200"
                  >
                    <option value="all">ทั้งหมด ({tftChibisAdmin.length})</option>
                    <option value="in_stock">เฉพาะที่มีของ ({tftStats.in_stock})</option>
                  </select>
                </div>
              </div>

              {/* Chibis Table/List */}
              <div className="max-h-[480px] overflow-y-auto space-y-2 pr-1">
                {filteredTft.map((c) => {
                  const hasStock = Boolean(c.in_stock) && Number(c.stock_count || 0) > 0;
                  return (
                    <div
                      key={c.id}
                      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl border p-2.5 transition ${
                        hasStock
                          ? 'border-emerald-500/35 bg-[#0a1322]'
                          : 'border-slate-800/80 bg-[#090d17] opacity-80'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={c.avatar_url}
                          alt={c.name}
                          loading="lazy"
                          className={`h-11 w-11 shrink-0 rounded-xl object-cover border border-slate-700 ${
                            !hasStock ? 'grayscale opacity-70' : ''
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="truncate font-display text-xs sm:text-sm font-bold text-white">
                            {c.name}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                            {hasStock ? (
                              <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300 border border-emerald-500/40">
                                มีของ {c.stock_count} ไอดี
                              </span>
                            ) : (
                              <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                                หมดสต็อก
                              </span>
                            )}
                            {c.sold_count > 0 && (
                              <span className="rounded-md bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                                ขายแล้ว {c.sold_count}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="relative">
                          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                            ฿
                          </span>
                          <input
                            type="number"
                            min="100"
                            value={tftPriceMap[c.id] ?? ''}
                            onChange={(e) =>
                              setTftPriceMap((p) => ({ ...p, [c.id]: e.target.value }))
                            }
                            placeholder="ขั้นต่ำ 100"
                            className={`w-28 rounded-xl border bg-slate-900 py-1.5 pl-6 pr-2 text-xs font-bold text-cyan-200 outline-none focus:border-cyan-400 ${
                              String(c.price_cash || '') !== String(tftPriceMap[c.id] ?? '').trim()
                                ? 'border-amber-400/80 ring-1 ring-amber-400/40'
                                : 'border-slate-700'
                            }`}
                          />
                        </div>
                        <button
                          type="button"
                          disabled={savingTftPriceId === c.id}
                          onClick={() => handleSaveSingleTftPrice(c.id)}
                          className="inline-flex items-center gap-1 rounded-xl bg-cyan-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
                        >
                          {savingTftPriceId === c.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Save className="h-3.5 w-3.5" />
                          )}
                          บันทึก
                        </button>
                        {(hasStock || c.sold_count > 0) && (
                          <button
                            type="button"
                            onClick={() => handleInspectChibiStock(c.id)}
                            title="ดูไอดีในสต็อกของตัวนี้"
                            className="inline-flex items-center gap-1 rounded-xl border border-indigo-400/40 bg-indigo-500/15 px-2.5 py-1.5 text-xs font-bold text-indigo-200 hover:bg-indigo-500/25"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            ดูไอดี
                          </button>
                        )}
                        {hasStock && (
                          <button
                            type="button"
                            disabled={exportingTftStock}
                            onClick={() =>
                              handleExportTftStock({
                                mode: 'download',
                                scope: 'chibi',
                                chibiId: c.id,
                                chibiName: c.name,
                              })
                            }
                            title="ดึงสต็อกเฉพาะตัวนี้เป็นไฟล์"
                            className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
                          >
                            <Download className="h-3.5 w-3.5" />
                            ดึงสต็อก
                          </button>
                        )}
                        {hasStock && (
                          <button
                            type="button"
                            onClick={() => handleClearTftStock(c.id, c.name)}
                            title="ล้างสต็อกตัวนี้"
                            className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                {filteredTft.length === 0 && (
                  <div className="py-10 text-center text-xs text-slate-500">
                    ไม่พบรายการจิบิที่ตรงกับเงื่อนไข
                  </div>
                )}
              </div>
            </div>

            {/* 2.5 TFT Stock Account Lookup */}
            <div
              id="tft-stock-lookup"
              className="rounded-2xl border border-indigo-500/30 bg-[#0e1526] p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                    <Search className="h-5 w-5 text-indigo-300" />
                    ตรวจสอบและค้นหาไอดีในสต็อก TFT (Stock Lookup)
                  </h2>
                  <p className="text-xs text-slate-400">
                    ค้นหาด้วยชื่อไอดี (ID), รหัสผ่าน, ชื่อจิบิ หรือชื่อลูกค้าที่ซื้อ เพื่อตรวจสอบสถานะหรือคัดลอก/ลบไอดีรายตัว (พร้อมขาย {tftStockCounts.available.toLocaleString('th-TH')} • ขายแล้ว {tftStockCounts.sold.toLocaleString('th-TH')})
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={tftExportFormat}
                    onChange={(e) => setTftExportFormat(e.target.value)}
                    title="รูปแบบไฟล์/ข้อความที่ดึงออก"
                    className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-amber-200"
                  >
                    <option value="line">รูปแบบ id:pass:reward</option>
                    <option value="userpass">รูปแบบ id:pass (เช็กไอดีง่าย)</option>
                    <option value="json">รูปแบบ JSON (นำเข้าเว็บใหม่ได้)</option>
                  </select>
                  <button
                    type="button"
                    disabled={exportingTftStock || tftStockCounts.available === 0}
                    onClick={() =>
                      handleExportTftStock({ mode: 'download', scope: 'all_available' })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                  >
                    <Download className="h-3.5 w-3.5" />
                    ดึงสต็อกพร้อมขายทั้งหมด ({tftStockCounts.available})
                  </button>
                  <button
                    type="button"
                    disabled={exportingTftStock || tftStockCounts.available === 0}
                    onClick={() => handleExportTftStock({ mode: 'copy', scope: 'all_available' })}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-40"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    คัดลอกทั้งหมด
                  </button>
                  <button
                    type="button"
                    onClick={() => loadTftStockLookup()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${tftStockLoading ? 'animate-spin' : ''}`} />
                    รีเฟรช
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-[#080c14] p-3">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={tftStockQuery}
                    onChange={(e) => setTftStockQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') loadTftStockLookup({ q: e.currentTarget.value });
                    }}
                    placeholder="พิมพ์ ID ไอดี / รหัสผ่าน / ชื่อจิบิ / ชื่อผู้ซื้อ แล้วกด Enter..."
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 py-1.5 pl-9 pr-3 text-xs text-white outline-none focus:border-indigo-400"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => loadTftStockLookup()}
                  className="rounded-xl bg-indigo-500 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-400"
                >
                  ค้นหา
                </button>
                <select
                  value={tftStockStatusFilter}
                  onChange={(e) => setTftStockStatusFilter(e.target.value)}
                  className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200"
                >
                  <option value="all">สถานะทั้งหมด</option>
                  <option value="available">พร้อมขาย ({tftStockCounts.available})</option>
                  <option value="sold">ขายแล้ว ({tftStockCounts.sold})</option>
                </select>
                <select
                  value={tftStockChibiFilter}
                  onChange={(e) => setTftStockChibiFilter(e.target.value)}
                  className="max-w-[220px] rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200"
                >
                  <option value="">ทุกจิบิ</option>
                  {tftChibisAdmin
                    .filter((c) => c.stock_count > 0 || c.sold_count > 0)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.stock_count} พร้อมขาย / {c.sold_count} ขายแล้ว)
                      </option>
                    ))}
                </select>
                {(tftStockQuery || tftStockChibiFilter || tftStockStatusFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setTftStockQuery('');
                      setTftStockChibiFilter('');
                      setTftStockStatusFilter('all');
                      loadTftStockLookup({ q: '', chibi_id: '', status: 'all' });
                    }}
                    className="rounded-xl border border-slate-700 px-2.5 py-1.5 text-xs text-slate-400 hover:text-white"
                  >
                    ล้างตัวกรอง
                  </button>
                )}
              </div>

              {/* Filtered / Selected Export Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-slate-950/60 px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const visibleIds = tftStockItems.map((it) => it.id);
                      const allSelected =
                        visibleIds.length > 0 &&
                        visibleIds.every((id) => selectedTftStockIds.includes(id));
                      if (allSelected) {
                        setSelectedTftStockIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
                      } else {
                        setSelectedTftStockIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
                      }
                    }}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:border-indigo-400/60"
                  >
                    เลือก/ยกเลิกทั้งหมดที่แสดง ({tftStockItems.length})
                  </button>
                  {selectedTftStockIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedTftStockIds([])}
                      className="text-[11px] text-rose-300 hover:underline"
                    >
                      ล้างที่เลือก ({selectedTftStockIds.length})
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {selectedTftStockIds.length > 0 ? (
                    <>
                      <button
                        type="button"
                        disabled={exportingTftStock}
                        onClick={() => handleExportTftStock({ mode: 'download', scope: 'selected' })}
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-500 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-indigo-400 disabled:opacity-50"
                      >
                        <Download className="h-3 w-3" />
                        ดึงเฉพาะที่เลือก ({selectedTftStockIds.length})
                      </button>
                      <button
                        type="button"
                        disabled={exportingTftStock}
                        onClick={() => handleExportTftStock({ mode: 'copy', scope: 'selected' })}
                        className="inline-flex items-center gap-1 rounded-lg border border-indigo-400/40 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-bold text-indigo-200 hover:bg-indigo-500/25 disabled:opacity-50"
                      >
                        <Copy className="h-3 w-3" />
                        คัดลอกที่เลือก
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={exportingTftStock || tftStockItems.length === 0}
                        onClick={() => handleExportTftStock({ mode: 'download', scope: 'filtered' })}
                        className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-bold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-40"
                      >
                        <Download className="h-3 w-3" />
                        ดึงตามตัวกรองนี้ ({tftStockItems.length})
                      </button>
                      <button
                        type="button"
                        disabled={exportingTftStock || tftStockItems.length === 0}
                        onClick={() => handleExportTftStock({ mode: 'copy', scope: 'filtered' })}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:text-white disabled:opacity-40"
                      >
                        <Copy className="h-3 w-3" />
                        คัดลอกตามตัวกรอง
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="max-h-[420px] overflow-y-auto space-y-2 pr-1">
                {tftStockLoading && tftStockItems.length === 0 ? (
                  <div className="flex justify-center py-8">
                    <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
                  </div>
                ) : tftStockItems.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500">
                    ไม่พบไอดีในสต็อกที่ตรงกับคำค้นหา
                  </div>
                ) : (
                  tftStockItems.map((item) => {
                    const isSold = item.status === 'sold';
                    const isChecked = selectedTftStockIds.includes(item.id);
                    return (
                      <div
                        key={item.id}
                        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border p-2.5 ${
                          isChecked
                            ? 'border-indigo-400/60 bg-indigo-500/10'
                            : isSold
                            ? 'border-slate-800 bg-[#090d17] opacity-80'
                            : 'border-emerald-500/25 bg-[#0a1322]'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleSelectTftStockId(item.id)}
                            className="mt-1 h-4 w-4 shrink-0 accent-indigo-500 cursor-pointer"
                            aria-label={`เลือกไอดี #${item.id}`}
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded-md px-2 py-0.5 text-[10px] font-bold border ${
                                isSold
                                  ? 'border-amber-400/40 bg-amber-400/15 text-amber-300'
                                  : 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                              }`}
                            >
                              {isSold ? 'ขายแล้ว' : 'พร้อมขาย'}
                            </span>
                            <span className="text-xs font-bold text-white truncate">
                              {item.chibi_name || 'ไม่ระบุจิบิ'}
                            </span>
                            {isSold && item.buyer_username && (
                              <span className="text-[11px] font-semibold text-cyan-300">
                                ผู้ซื้อ: @{item.buyer_username}
                              </span>
                            )}
                            <span className="text-[10px] text-slate-500">
                              #{item.id} • {isSold ? `ขายเมื่อ ${item.sold_at || '-'}` : `เพิ่มเมื่อ ${item.created_at || '-'}`}
                            </span>
                          </div>
                          <div className="font-mono text-xs text-cyan-200 break-all bg-slate-950/70 rounded-lg px-2.5 py-1.5 border border-slate-800/80">
                            {item.delivery_line}
                          </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(item.delivery_line);
                              showToast('คัดลอกข้อมูลไอดีแล้ว');
                            }}
                            title="คัดลอก id:password:reward"
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-cyan-400/60 hover:text-white"
                          >
                            <Copy className="h-3.5 w-3.5" />
                            คัดลอก
                          </button>
                          {!isSold && (
                            <button
                              type="button"
                              onClick={() => handleDeleteSingleTftStockItem(item)}
                              title="ลบไอดีนี้ออกจากสต็อก"
                              className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* 3. TFT Guide / Example Modal Editor */}
            <div className="rounded-2xl border border-amber-400/30 bg-[#0e1526] p-5 space-y-4">
              <div>
                <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                  <BookOpen className="h-5 w-5 text-amber-300" />
                  3. ตั้งค่าปุ่ม &quot;ตัวอย่าง / วิธีใช้งาน&quot; (ข้อความ + ลิงก์ YouTube)
                </h2>
                <p className="text-xs text-slate-400">
                  แสดงเมื่อลูกค้ากดปุ่ม &quot;ตัวอย่าง / วิธีใช้งาน&quot; ในหน้า TFT และหลังสั่งซื้อสำเร็จ
                </p>
              </div>

              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-300">
                  <Youtube className="h-4 w-4 text-rose-400" />
                  ลิงก์วิดีโอ YouTube (ถ้ามี — จะฝังคลิปให้ดูในหน้าต่างได้เลย)
                </label>
                <input
                  type="url"
                  value={settings.tft_guide_youtube_url || ''}
                  onChange={(e) =>
                    setSettings({ ...settings, tft_guide_youtube_url: e.target.value })
                  }
                  placeholder="https://www.youtube.com/watch?v=... หรือ https://youtu.be/..."
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
              </div>

              {guidePreviewEmbed && (
                <div className="max-w-md aspect-video overflow-hidden rounded-xl border border-slate-700 bg-black">
                  <iframe
                    src={guidePreviewEmbed}
                    title="YouTube preview"
                    className="h-full w-full"
                    allowFullScreen
                  />
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-medium text-cyan-300">
                  รายละเอียดไอดี TFT สำหรับลูกค้า (แสดงเหมือนกันทุกตัวเวลาลูกค้าคลิกดูรายละเอียดการ์ด)
                </label>
                <textarea
                  rows={4}
                  value={settings.tft_customer_info_text || ''}
                  onChange={(e) =>
                    setSettings({ ...settings, tft_customer_info_text: e.target.value })
                  }
                  placeholder="• ไอดีสะอาด ส่งข้อมูล id:password:reward อัตโนมัติทันที..."
                  className="w-full rounded-xl border border-cyan-500/40 bg-slate-900 px-3.5 py-2.5 text-xs text-slate-100 outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  ข้อความขั้นตอนวิธีใช้งาน (Step-by-step)
                </label>
                <textarea
                  rows={5}
                  value={settings.tft_guide_text || ''}
                  onChange={(e) => setSettings({ ...settings, tft_guide_text: e.target.value })}
                  placeholder="1. กดสั่งซื้อจิบิที่ต้องการ..."
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-xs text-slate-100 outline-none focus:border-amber-400"
                />
              </div>

              <button
                type="button"
                disabled={savingTftGuide}
                onClick={handleSaveTftGuide}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
              >
                {savingTftGuide ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                บันทึกข้อความตัวอย่าง &amp; ลิงก์ YouTube
              </button>
            </div>
          </div>
          );
        })()}

        {/* ==================== TAB: ROBLOX CONFIG ==================== */}
        {tab === 'roblox' && (
          <form onSubmit={handleSaveRobloxCfg} className="space-y-5 max-w-4xl mx-auto">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  ตั้งค่าเรท &amp; บริการ Roblox (เติมโรบัค / กดเกมพาส)
                </h2>
                <p className="text-xs text-slate-400">
                  สำหรับลงขายไอดี Roblox แมพต่างๆ ให้ไปที่แท็บ &quot;เพิ่มไอดี&quot; แล้วเลือกเกมเป็น Roblox ครับ
                </p>
              </div>
              <button
                type="submit"
                disabled={savingRobloxCfg}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow hover:brightness-110 disabled:opacity-50"
              >
                {savingRobloxCfg ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                บันทึกการตั้งค่า Roblox
              </button>
            </div>

            {/* 1. Multiple Group Method */}
            <div className="rounded-2xl border border-slate-800 bg-[#0e1526] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-amber-300">
                  1. เติมโรบัคแบบกลุ่ม (Group) — รองรับหลายกลุ่ม
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    setRobloxCfg((prev) => ({
                      ...prev,
                      groups: [
                        ...(prev.groups || []),
                        { name: `REXIZSHOP Group ${(prev.groups?.length || 0) + 1}`, url: '' },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 rounded-xl border border-amber-400/40 bg-amber-400/15 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-400/25"
                >
                  <Plus className="h-3.5 w-3.5" />
                  เพิ่มกลุ่ม Roblox
                </button>
              </div>

              <div className="space-y-2">
                {(robloxCfg.groups || []).map((grp, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <input
                      value={grp.name || ''}
                      onChange={(e) => {
                        const next = [...(robloxCfg.groups || [])];
                        next[idx] = { ...next[idx], name: e.target.value };
                        setRobloxCfg({ ...robloxCfg, groups: next });
                      }}
                      placeholder={`ชื่อกลุ่มที่ ${idx + 1}`}
                      className="sm:col-span-4 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                    />
                    <input
                      value={grp.url || ''}
                      onChange={(e) => {
                        const next = [...(robloxCfg.groups || [])];
                        next[idx] = { ...next[idx], url: e.target.value };
                        setRobloxCfg({ ...robloxCfg, groups: next });
                      }}
                      placeholder="https://www.roblox.com/groups/..."
                      className="sm:col-span-7 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const next = (robloxCfg.groups || []).filter((_, i) => i !== idx);
                        setRobloxCfg({ ...robloxCfg, groups: next });
                      }}
                      className="sm:col-span-1 flex items-center justify-center rounded-xl border border-rose-500/35 bg-rose-500/10 py-2 text-rose-300 hover:bg-rose-500/20"
                      title="ลบกลุ่มนี้"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div>
                  <label className="mb-1 block text-xs text-slate-400">เรทแบบกลุ่ม (R$ ต่อ 1 บาท)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={robloxCfg.group_rate ?? 5}
                    onChange={(e) => setRobloxCfg({ ...robloxCfg, group_rate: e.target.value })}
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs text-slate-400">หมายเหตุแบบกลุ่ม</label>
                  <input
                    value={robloxCfg.group_note || ''}
                    onChange={(e) => setRobloxCfg({ ...robloxCfg, group_note: e.target.value })}
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>
            </div>

            {/* 2. R+ Method */}
            <div className="rounded-2xl border border-slate-800 bg-[#0e1526] p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-cyan-300">
                2. เติมโรบัคแบบส่งพลัส (R+)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-400">เรท R+ (R$ ต่อ 1 บาท)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={robloxCfg.rplus_rate ?? 4.5}
                    onChange={(e) => setRobloxCfg({ ...robloxCfg, rplus_rate: e.target.value })}
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">
                    แพ็กเกจแนะนำ (คั่นด้วยลูกน้ำ เช่น 10, 20, 50, 100, 200)
                  </label>
                  <input
                    value={robloxPackagesText}
                    onChange={(e) => setRobloxPackagesText(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">หมายเหตุ R+ (16+ / Limit Receiver)</label>
                <input
                  value={robloxCfg.rplus_note || ''}
                  onChange={(e) => setRobloxCfg({ ...robloxCfg, rplus_note: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">ข้อความวิธีเช็กอายุ 16+ และ Limit Receiver</label>
                <textarea
                  rows={4}
                  value={robloxCfg.rplus_check_guide || ''}
                  onChange={(e) => setRobloxCfg({ ...robloxCfg, rplus_check_guide: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            {/* 3. Gift Gamepass */}
            <div className="rounded-2xl border border-slate-800 bg-[#0e1526] p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-white">
                3. กดเกมพาส (Gift Gamepass) — สูตร ราคา Robux ÷ เรท
              </h3>
              <div className="max-w-xs">
                <label className="mb-1 block text-xs text-slate-400">เรทกดเกมพาส (ตัวหาร เช่น 5)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={robloxCfg.gamepass_rate ?? 5}
                  onChange={(e) => setRobloxCfg({ ...robloxCfg, gamepass_rate: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">
                  รายการแมพ &amp; เกมพาส (JSON Array — ใส่ฟิลด์ &quot;image&quot; ให้ทั้งแมพและเกมพาสแต่ละชิ้นได้)
                </label>
                <textarea
                  rows={10}
                  value={robloxMapsJsonText}
                  onChange={(e) => setRobloxMapsJsonText(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-emerald-200"
                />
              </div>
            </div>
          </form>
        )}

        {/* ==================== TAB: POSTS (EVENTS & ARTICLES) ==================== */}
        {tab === 'posts' && (() => {
          const displayedPosts = postsList.filter(
            (p) => postFilter === 'all' || p.type === postFilter
          );
          return (
            <div className="space-y-6 max-w-5xl mx-auto">
              {/* AI JSON Article / Event Importer */}
              <div className="rounded-2xl border border-amber-400/35 bg-[#0e1526] p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-amber-300 flex items-center gap-2">
                      <FileJson className="h-4 w-4" />
                      นำเข้าบทความ / กิจกรรมจาก JSON (ให้ AI เขียนให้พร้อมรูปและวิดีโอ)
                    </h2>
                    <p className="text-xs text-slate-400">
                      กดคัดลอก Prompt + รูปแบบ JSON ไปส่งให้ ChatGPT / Claude / Gemini เขียนบทความ แล้วนำ JSON ที่ได้มาวางที่นี่ได้เลย
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyAiPostPrompt}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-400/15 px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-amber-400/25"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    คัดลอก Prompt + Format JSON ให้ AI
                  </button>
                </div>
                <textarea
                  rows={4}
                  value={aiPostJsonText}
                  onChange={(e) => setAiPostJsonText(e.target.value)}
                  placeholder='วาง JSON ที่ได้จาก AI ที่นี่ เช่น {"type":"article","title":"...","content":"## หัวข้อ\n**ตัวหนา** [yellow]สีเหลือง[/yellow]\n[img]https://...[/img]\n[video]https://youtube.com/...[/video]","images":[...]}'
                  className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 font-mono text-xs text-amber-100 placeholder-slate-500 outline-none focus:border-amber-400"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={!aiPostJsonText.trim()}
                    onClick={handleImportAiPostJson}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-300 disabled:opacity-40"
                  >
                    <Check className="h-3.5 w-3.5" />
                    นำเข้า JSON ลงฟอร์ม &amp; ดูตัวอย่าง
                  </button>
                </div>
              </div>

              {/* Create / Edit Post Form */}
              <form
                onSubmit={handleSavePost}
                className="rounded-2xl border border-cyan-500/30 bg-[#0e1526] p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      {postForm.id ? `แก้ไขโพสต์ #${postForm.id}` : 'เพิ่มกิจกรรม / บทความใหม่'}
                    </h2>
                    <p className="text-xs text-slate-400">
                      โพสต์ที่เปิดเผยแพร่จะแสดงทันทีที่หน้า /events (กิจกรรม) หรือ /articles (บทความ)
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowPostPreview((v) => !v)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                        showPostPreview
                          ? 'border-amber-400/60 bg-amber-400/15 text-amber-300'
                          : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
                      }`}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      {showPostPreview ? 'ซ่อนตัวอย่าง' : 'ดูตัวอย่างหน้าบทความ'}
                    </button>
                    {postForm.id && (
                      <button
                        type="button"
                        onClick={() => setPostForm(EMPTY_POST)}
                        className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white"
                      >
                        ยกเลิกการแก้ไข (สร้างใหม่)
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-300">
                      ประเภทโพสต์
                    </label>
                    <select
                      value={postForm.type}
                      onChange={(e) => setPostForm({ ...postForm, type: e.target.value })}
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                    >
                      <option value="event">กิจกรรม (Events)</option>
                      <option value="article">บทความ (Articles)</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-300">
                      หัวข้อ *
                    </label>
                    <input
                      type="text"
                      required
                      value={postForm.title}
                      onChange={(e) => setPostForm({ ...postForm, title: e.target.value })}
                      placeholder="เช่น กิจกรรมแจกบาทฟรี / วิธีเปลี่ยนรหัสผ่าน Riot อย่างปลอดภัย"
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-white outline-none focus:border-cyan-400"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    คำอธิบายสั้นๆ (แสดงบนการ์ดหน้าร้าน)
                  </label>
                  <input
                    type="text"
                    value={postForm.summary}
                    onChange={(e) => setPostForm({ ...postForm, summary: e.target.value })}
                    placeholder="สรุปสั้นๆ 1-2 บรรทัด..."
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-white outline-none focus:border-cyan-400"
                  />
                </div>

                {/* Optional Event Details Sidebar Fields */}
                {postForm.type === 'event' && (
                  <div className="rounded-xl border border-amber-400/30 bg-[#080c14] p-3.5 space-y-3">
                    <div className="text-xs font-bold text-amber-300">
                      รายละเอียดกิจกรรม (แสดงในกล่องด้านขวาของหน้ากิจกรรม)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        value={postForm.meta?.reward || ''}
                        onChange={(e) =>
                          setPostForm({
                            ...postForm,
                            meta: { ...(postForm.meta || {}), reward: e.target.value },
                          })
                        }
                        placeholder="รางวัล เช่น บาท 500 / ไอดีฟรี"
                        className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                      />
                      <input
                        value={postForm.meta?.duration || ''}
                        onChange={(e) =>
                          setPostForm({
                            ...postForm,
                            meta: { ...(postForm.meta || {}), duration: e.target.value },
                          })
                        }
                        placeholder="ระยะเวลากิจกรรม เช่น 15 - 30 ธ.ค."
                        className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                      />
                      <input
                        value={postForm.meta?.schedule || ''}
                        onChange={(e) =>
                          setPostForm({
                            ...postForm,
                            meta: { ...(postForm.meta || {}), schedule: e.target.value },
                          })
                        }
                        placeholder="ช่วงเวลา / หมายเหตุ"
                        className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        value={postForm.meta?.join_label || ''}
                        onChange={(e) =>
                          setPostForm({
                            ...postForm,
                            meta: { ...(postForm.meta || {}), join_label: e.target.value },
                          })
                        }
                        placeholder="ข้อความปุ่มเข้าร่วม เช่น ร่วมสนุกผ่าน Facebook Page"
                        className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                      />
                      <input
                        value={postForm.meta?.join_url || ''}
                        onChange={(e) =>
                          setPostForm({
                            ...postForm,
                            meta: { ...(postForm.meta || {}), join_url: e.target.value },
                          })
                        }
                        placeholder="ลิงก์ปุ่มเข้าร่วม (เว้นว่าง = เปิดหน้าต่างติดต่อร้าน)"
                        className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-300">
                    เนื้อหาเต็ม (รองรับตัวหนา, เปลี่ยนสี, แทรกรูป URL, ลิงก์, วิดีโอ YouTube/MP4)
                  </label>
                  {/* Rich Formatting Toolbar */}
                  <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800 bg-[#080c14] p-2">
                    <button
                      type="button"
                      onClick={() => insertPostMarkup('**', '**', 'ข้อความตัวหนา')}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-extrabold text-white hover:border-cyan-400"
                      title="ตัวหนา"
                    >
                      B ตัวหนา
                    </button>
                    <button
                      type="button"
                      onClick={() => insertPostMarkup('\n## ', '\n', 'หัวข้อย่อย')}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-bold text-slate-200 hover:border-cyan-400"
                      title="หัวข้อย่อย"
                    >
                      H หัวข้อ
                    </button>
                    <button
                      type="button"
                      onClick={() => insertPostMarkup('[yellow]', '[/yellow]', 'ข้อความสีเหลืองทอง')}
                      className="rounded-lg border border-amber-400/50 bg-amber-400/15 px-2.5 py-1 text-xs font-bold text-amber-300 hover:bg-amber-400/25"
                    >
                      สีเหลือง
                    </button>
                    <button
                      type="button"
                      onClick={() => insertPostMarkup('[cyan]', '[/cyan]', 'ข้อความสีฟ้า')}
                      className="rounded-lg border border-cyan-400/50 bg-cyan-500/15 px-2.5 py-1 text-xs font-bold text-cyan-300 hover:bg-cyan-500/25"
                    >
                      สีฟ้า
                    </button>
                    <button
                      type="button"
                      onClick={() => insertPostMarkup('[green]', '[/green]', 'ข้อความสีเขียว')}
                      className="rounded-lg border border-emerald-400/50 bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25"
                    >
                      สีเขียว
                    </button>
                    <button
                      type="button"
                      onClick={() => insertPostMarkup('[red]', '[/red]', 'ข้อความสีแดง')}
                      className="rounded-lg border border-rose-400/50 bg-rose-500/15 px-2.5 py-1 text-xs font-bold text-rose-300 hover:bg-rose-500/25"
                    >
                      สีแดง
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const url = window.prompt('วางลิงก์รูปภาพ (Image URL เช่น https://... หรือ /uploads/...)');
                        if (url && url.trim()) insertPostMarkup(`\n[img]${url.trim()}[/img]\n`, '', '');
                      }}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-cyan-300 hover:border-cyan-400"
                    >
                      + แทรกรูป URL
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const url = window.prompt('วางลิงก์ปลายทาง (URL เช่น https://...)');
                        if (!url || !url.trim()) return;
                        const label = window.prompt('ข้อความที่จะแสดงบนลิงก์', 'คลิกดูเพิ่มเติม') || url.trim();
                        insertPostMarkup(`[link=${url.trim()}]${label}[/link]`, '', '');
                      }}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-sky-300 hover:border-sky-400"
                    >
                      + แทรกลิงก์
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const url = window.prompt('วางลิงก์วิดีโอ (YouTube URL หรือ .mp4 URL)');
                        if (url && url.trim()) insertPostMarkup(`\n[video]${url.trim()}[/video]\n`, '', '');
                      }}
                      className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-xs font-semibold text-rose-300 hover:bg-rose-500/25"
                    >
                      + แทรกวิดีโอ
                    </button>
                  </div>
                  <textarea
                    ref={postContentRef}
                    rows={7}
                    value={postForm.content}
                    onChange={(e) => setPostForm({ ...postForm, content: e.target.value })}
                    placeholder="พิมพ์เนื้อหา หรือคลิกปุ่มเครื่องมือด้านบนเพื่อใส่ตัวหนา สีเหลือง แทรกรูป แทรกลิงก์ หรือฝังวิดีโอได้เลย..."
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white outline-none focus:border-cyan-400"
                  />
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-300">
                    รูปหน้าปก (อัปโหลดรูป หรือวางลิงก์รูปภาพ)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={postForm.cover_image}
                      onChange={(e) => setPostForm({ ...postForm, cover_image: e.target.value })}
                      placeholder="/uploads/... หรือ https://..."
                      className="flex-1 min-w-[200px] rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-400"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3.5 py-2 text-xs font-bold text-cyan-300 hover:bg-cyan-500/25">
                      {uploadingPostCover ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Upload className="h-4 w-4" />
                      )}
                      อัปโหลดรูปปก
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleUploadPostCover}
                        className="hidden"
                      />
                    </label>
                  </div>
                  {postForm.cover_image && (
                    <div className="relative inline-block">
                      <img
                        src={postForm.cover_image}
                        alt="Cover preview"
                        className="h-28 w-48 rounded-xl object-cover border border-slate-700"
                      />
                      <button
                        type="button"
                        onClick={() => setPostForm({ ...postForm, cover_image: '' })}
                        className="absolute right-1.5 top-1.5 rounded-full bg-black/80 p-1 text-rose-300 hover:bg-black"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Multi-image gallery upload */}
                <div className="space-y-2 rounded-xl border border-slate-800 bg-[#080c14] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-slate-200">
                        รูปภาพประกอบเพิ่มเติมในบทความ ({(postForm.images || []).length} รูป)
                      </div>
                      <div className="text-[11px] text-slate-400">
                        อัปโหลดได้หลายรูปพร้อมกัน จะแสดงเรียงสวยๆ ด้านล่างเนื้อหาเหมือนหน้าข่าวเกม
                      </div>
                    </div>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25">
                      {uploadingPostImages ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Upload className="h-4 w-4" />
                      )}
                      เพิ่มรูปประกอบ (เลือกได้หลายรูป)
                      <input
                        type="file"
                        multiple
                        accept="image/*"
                        onChange={handleUploadPostImages}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {(postForm.images || []).length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
                      {(postForm.images || []).map((imgUrl, idx) => (
                        <div
                          key={idx}
                          className="relative overflow-hidden rounded-xl border border-slate-700 bg-slate-950"
                        >
                          <img
                            src={imgUrl}
                            alt={`Gallery ${idx + 1}`}
                            className="aspect-video w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setPostForm((p) => ({
                                ...p,
                                images: (p.images || []).filter((_, i) => i !== idx),
                              }))
                            }
                            className="absolute right-1.5 top-1.5 rounded-full bg-black/80 p-1 text-rose-300 hover:bg-black"
                            title="ลบรูปนี้"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Live Article Preview (img4 style) */}
                {showPostPreview && (
                  <div className="rounded-2xl border border-amber-400/40 bg-[#070b13] p-5 space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                      <span className="text-xs font-bold text-amber-300">
                        ตัวอย่างการแสดงผลหน้าเว็บ (Live Preview)
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {postForm.type === 'event' ? '/events' : '/articles'}
                      </span>
                    </div>
                    <div className="mx-auto max-w-2xl space-y-4">
                      <div className="space-y-1.5">
                        <span
                          className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold border ${
                            postForm.type === 'event'
                              ? 'border-amber-400/40 bg-amber-400/15 text-amber-300'
                              : 'border-cyan-400/40 bg-cyan-400/15 text-cyan-300'
                          }`}
                        >
                          {postForm.type === 'event' ? 'กิจกรรม' : 'บทความ'}
                        </span>
                        <h3 className="font-display text-xl sm:text-2xl font-extrabold text-white">
                          {postForm.title || 'ยังไม่ได้ใส่หัวข้อ...'}
                        </h3>
                        {postForm.summary && (
                          <p className="text-xs sm:text-sm text-cyan-200/90">{postForm.summary}</p>
                        )}
                      </div>
                      {postForm.cover_image && (
                        <div className="overflow-hidden rounded-2xl border border-slate-800">
                          <img
                            src={postForm.cover_image}
                            alt="Cover"
                            className="w-full aspect-[16/9] object-cover"
                          />
                        </div>
                      )}
                      <div className="rounded-xl border border-slate-800 bg-[#0d1424] p-4">
                        <RichPostContent content={postForm.content} />
                      </div>
                      {(postForm.images || []).length > 0 && (
                        <div className="space-y-3">
                          {(postForm.images || []).map((imgUrl, idx) => (
                            <div
                              key={idx}
                              className="overflow-hidden rounded-xl border border-slate-800"
                            >
                              <img src={imgUrl} alt="" className="w-full h-auto object-contain" />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-200">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={postForm.published}
                        onChange={(e) => setPostForm({ ...postForm, published: e.target.checked })}
                        className="rounded border-slate-600 bg-slate-900 text-cyan-500"
                      />
                      <span>เผยแพร่หน้าร้าน</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={postForm.pinned}
                        onChange={(e) => setPostForm({ ...postForm, pinned: e.target.checked })}
                        className="rounded border-slate-600 bg-slate-900 text-amber-400"
                      />
                      <span>ปักหมุดไว้ด้านบนสุด</span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={savingPost}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow hover:brightness-110 disabled:opacity-50"
                  >
                    {savingPost ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    {postForm.id ? 'บันทึกการแก้ไข' : 'โพสต์เลย'}
                  </button>
                </div>
              </form>

              {/* Existing Posts List */}
              <div className="rounded-2xl border border-slate-800 bg-[#0e1526] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-white">
                    รายการโพสต์ทั้งหมด ({displayedPosts.length})
                  </h3>
                  <div className="flex items-center gap-1.5">
                    {[
                      { id: 'all', label: 'ทั้งหมด' },
                      { id: 'event', label: 'กิจกรรม' },
                      { id: 'article', label: 'บทความ' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setPostFilter(f.id)}
                        className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                          postFilter === f.id
                            ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                            : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-white'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {displayedPosts.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-500">
                    ยังไม่มีโพสต์ในหมวดนี้
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {displayedPosts.map((p) => (
                      <div
                        key={p.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#080c14] p-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {p.cover_image ? (
                            <img
                              src={p.cover_image}
                              alt=""
                              className="h-14 w-20 shrink-0 rounded-lg object-cover border border-slate-700"
                            />
                          ) : (
                            <div className="flex h-14 w-20 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-[10px] text-slate-500">
                              ไม่มีรูป
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded-md px-2 py-0.5 text-[10px] font-bold border ${
                                  p.type === 'event'
                                    ? 'border-amber-400/40 bg-amber-400/15 text-amber-300'
                                    : 'border-cyan-400/40 bg-cyan-400/15 text-cyan-300'
                                }`}
                              >
                                {p.type === 'event' ? 'กิจกรรม' : 'บทความ'}
                              </span>
                              {p.pinned && (
                                <span className="rounded-md bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                                  ปักหมุด
                                </span>
                              )}
                              {!p.published && (
                                <span className="rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400">
                                  ซ่อนอยู่
                                </span>
                              )}
                            </div>
                            <div className="mt-1 truncate font-display text-sm font-bold text-white">
                              {p.title}
                            </div>
                            <div className="truncate text-[11px] text-slate-400">
                              {p.summary || p.content?.slice(0, 80) || '—'} •{' '}
                              {new Date(p.created_at).toLocaleDateString('th-TH')}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setPostForm({
                                id: p.id,
                                type: p.type,
                                title: p.title,
                                summary: p.summary || '',
                                content: p.content || '',
                                cover_image: p.cover_image || '',
                                images: Array.isArray(p.images) ? p.images : [],
                                meta: {
                                  reward: p.meta?.reward || '',
                                  duration: p.meta?.duration || '',
                                  schedule: p.meta?.schedule || '',
                                  join_label: p.meta?.join_label || '',
                                  join_url: p.meta?.join_url || '',
                                },
                                published: Boolean(p.published),
                                pinned: Boolean(p.pinned),
                              });
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-slate-800"
                          >
                            <Pencil className="h-3.5 w-3.5" /> แก้ไข
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePost(p)}
                            className="inline-flex items-center gap-1 rounded-xl border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* ==================== TAB 4: USERS & POINTS ==================== */}
        {tab === 'users' && (() => {
          const uq = userSearch.trim().toLowerCase();
          const filteredUsers = usersList.filter(
            (u) =>
              !uq ||
              String(u.username || '').toLowerCase().includes(uq) ||
              String(u.email || '').toLowerCase().includes(uq)
          );
          return (
          <div className="space-y-4 max-w-5xl mx-auto">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  จัดการสมาชิก / Role Manager &amp; ประวัติ ({usersList.length} บัญชี)
                </h2>
                <p className="text-xs text-slate-400">
                  กำหนดสิทธิ์ Admin / Staff / User, ปรับบาท, แก้ชื่อผู้ใช้/รหัสผ่าน และเช็กประวัติการสั่งซื้อ &amp; เติมเงินของสมาชิกทุกคน
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="ค้นหาชื่อผู้ใช้ / อีเมล..."
                    className="w-48 rounded-xl border border-slate-700 bg-slate-900 py-1.5 pl-8 pr-3 text-xs text-white outline-none focus:border-cyan-400"
                  />
                </div>
                <button
                  type="button"
                  onClick={loadDashboardData}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:text-white"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> รีเฟรช
                </button>
              </div>
            </div>

            {filteredUsers.length === 0 ? (
              <div className="rounded-2xl border border-slate-800 bg-[#0d1424] py-14 text-center text-sm text-slate-400">
                {userSearch ? 'ไม่พบบัญชีสมาชิกที่ค้นหา' : 'ยังไม่มีสมาชิกสมัครใช้งาน'}
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredUsers.map((u) => (
                  <div
                    key={u.id}
                    className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-[#0e1526] p-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-sm font-bold text-white">
                            {u.username}
                          </span>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase border ${
                              u.role === 'admin'
                                ? 'border-amber-400/50 bg-amber-400/20 text-amber-300'
                                : u.role === 'staff'
                                  ? 'border-cyan-400/50 bg-cyan-400/20 text-cyan-300'
                                  : 'border-slate-700 bg-slate-800 text-slate-400'
                            }`}
                          >
                            {u.role || 'user'}
                          </span>
                          <span className="rounded-lg bg-amber-400/15 px-2.5 py-0.5 font-display text-xs font-bold text-amber-300 border border-amber-400/30">
                            {Number(u.points || 0).toLocaleString('th-TH')} บาท
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-400">
                          {u.email ? `${u.email} • ` : ''}
                          สมัครเมื่อ: {new Date(u.created_at).toLocaleString('th-TH')} • ซื้อ {u.order_count || 0} ครั้ง • เติมเงิน/ปรับยอด {u.tx_count || 0} ครั้ง
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openUserManager(u, 'orders')}
                          className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/20"
                        >
                          <ReceiptText className="h-3.5 w-3.5" />
                          ประวัติซื้อ ({u.order_count || 0})
                        </button>
                        <button
                          type="button"
                          onClick={() => openUserManager(u, 'topups')}
                          className="inline-flex items-center gap-1 rounded-xl border border-amber-400/35 bg-amber-400/10 px-2.5 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-400/20"
                        >
                          <Wallet className="h-3.5 w-3.5" />
                          ประวัติเติม ({u.tx_count || 0})
                        </button>
                        <button
                          type="button"
                          onClick={() => openUserManager(u, 'edit')}
                          className="inline-flex items-center gap-1 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1.5 text-xs font-bold text-cyan-300 hover:bg-cyan-500/25"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          แก้ชื่อ/รหัสผ่าน
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-3">
                      <select
                        value={u.role || 'user'}
                        disabled={String(u.username || '').toLowerCase() === 'rexiz'}
                        onChange={(e) => handleChangeRole(u.id, e.target.value)}
                        title="เปลี่ยนบทบาท (Role Manager)"
                        className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-200 disabled:opacity-50"
                      >
                        <option value="user">User (สมาชิก)</option>
                        <option value="staff">Staff (ทีมงาน)</option>
                        <option value="admin">Admin (ผู้ดูแล)</option>
                      </select>
                      <input
                        type="number"
                        value={pointsDeltaMap[u.id] || ''}
                        onChange={(e) =>
                          setPointsDeltaMap((p) => ({ ...p, [u.id]: e.target.value }))
                        }
                        placeholder="+100 หรือ -50"
                        className="w-28 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                      />
                      <input
                        type="text"
                        value={pointsNoteMap[u.id] || ''}
                        onChange={(e) =>
                          setPointsNoteMap((p) => ({ ...p, [u.id]: e.target.value }))
                        }
                        placeholder="หมายเหตุ (ถ้ามี)"
                        className="w-40 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                      />
                      <button
                        type="button"
                        disabled={adjustingUserId === u.id}
                        onClick={() => handleAdjustPoints(u.id)}
                        className="inline-flex items-center gap-1 rounded-xl bg-cyan-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
                      >
                        {adjustingUserId === u.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        ปรับบาท
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* User Manager Modal */}
            {selectedUserModal && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
                onClick={() => setSelectedUserModal(null)}
              >
                <div
                  className="w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden rounded-2xl border border-slate-700 bg-[#0d1321] shadow-2xl"
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Modal Header */}
                  <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-base font-bold text-white">
                          จัดการบัญชี: {selectedUserModal.user?.username}
                        </h3>
                        <span className="rounded-md bg-amber-400/15 px-2 py-0.5 text-xs font-bold text-amber-300 border border-amber-400/30">
                          {Number(selectedUserModal.user?.points || 0).toLocaleString('th-TH')} บาท
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        {selectedUserModal.user?.email || 'ยังไม่ได้ผูกอีเมล'} • Role: {selectedUserModal.user?.role || 'user'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedUserModal(null)}
                      className="rounded-full bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Modal Tabs */}
                  <div className="flex gap-1 border-b border-slate-800 bg-[#080c14] px-5 py-2.5">
                    {[
                      { id: 'edit', label: 'แก้ชื่อ / รหัสผ่าน', icon: KeyRound },
                      {
                        id: 'orders',
                        label: `ประวัติการสั่งซื้อ (${selectedUserModal.orders?.length || 0})`,
                        icon: ReceiptText,
                      },
                      {
                        id: 'topups',
                        label: `ประวัติการเติมเงิน (${selectedUserModal.transactions?.length || 0})`,
                        icon: Wallet,
                      },
                    ].map((t) => {
                      const Icon = t.icon;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setUserModalTab(t.id)}
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                            userModalTab === t.id
                              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                              : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          {t.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Modal Body */}
                  <div className="flex-1 overflow-y-auto p-5">
                    {loadingUserModal ? (
                      <div className="flex items-center justify-center py-12 text-slate-400">
                        <Loader2 className="h-6 w-6 animate-spin text-cyan-400" />
                      </div>
                    ) : userModalTab === 'edit' ? (
                      <form onSubmit={handleSaveUserEdit} className="space-y-4">
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-slate-300">
                            ชื่อผู้ใช้ (Username)
                          </label>
                          <input
                            type="text"
                            value={editUsername}
                            disabled={
                              String(selectedUserModal.user?.username || '').toLowerCase() === 'rexiz'
                            }
                            onChange={(e) => setEditUsername(e.target.value)}
                            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-white outline-none focus:border-cyan-400 disabled:opacity-50"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block text-xs font-semibold text-slate-300">
                            อีเมล (Email)
                          </label>
                          <input
                            type="email"
                            value={editEmail}
                            onChange={(e) => setEditEmail(e.target.value)}
                            placeholder="user@example.com"
                            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-white outline-none focus:border-cyan-400"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block text-xs font-semibold text-amber-300">
                            ตั้งรหัสผ่านใหม่ (เว้นว่างหากไม่ต้องการเปลี่ยน)
                          </label>
                          <input
                            type="text"
                            value={editNewPassword}
                            onChange={(e) => setEditNewPassword(e.target.value)}
                            placeholder="กรอกรหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร)..."
                            className="w-full rounded-xl border border-amber-500/40 bg-slate-900 px-3.5 py-2 text-sm text-white outline-none focus:border-amber-400"
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={savingUserEdit}
                          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow hover:brightness-110 disabled:opacity-50"
                        >
                          {savingUserEdit ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Save className="h-4 w-4" />
                          )}
                          บันทึกการเปลี่ยนแปลง
                        </button>
                      </form>
                    ) : userModalTab === 'orders' ? (
                      selectedUserModal.orders?.length === 0 ? (
                        <div className="py-10 text-center text-xs text-slate-400">
                          สมาชิกคนนี้ยังไม่มีประวัติการสั่งซื้อ
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {selectedUserModal.orders.map((ord) => (
                            <div
                              key={ord.id}
                              className="rounded-xl border border-slate-800 bg-[#080c14] p-3.5 space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-display text-xs sm:text-sm font-bold text-white">
                                  #{ord.id} {ord.item_code ? `[${ord.item_code}] ` : ''}
                                  {ord.item_title}
                                </span>
                                <div className="flex items-center gap-2 shrink-0">
                                  {ord.status === 'failed_refunded' ? (
                                    <span className="rounded-full border border-emerald-400/45 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                                      คืนเงินแล้ว
                                    </span>
                                  ) : ord.status === 'partial_refunded' ? (
                                    <span className="rounded-full border border-amber-400/45 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                                      คืนเงินบางส่วน
                                    </span>
                                  ) : null}
                                  <span className="font-display text-xs font-bold text-amber-300">
                                    -{Number(ord.price_points || 0).toLocaleString('th-TH')} บาท
                                  </span>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (!window.confirm(`ต้องการลบประวัติออเดอร์ #${ord.id} ออกจากระบบ (รวมถึงรายการสั่งซื้อล่าสุดหน้าเว็บ) ใช่หรือไม่?`)) return;
                                      try {
                                        await api.deleteAdminOrder(ord.id);
                                        setSelectedUserModal((prev) =>
                                          prev
                                            ? {
                                                ...prev,
                                                orders: (prev.orders || []).filter((x) => x.id !== ord.id),
                                              }
                                            : prev
                                        );
                                        showToast(`ลบออเดอร์ #${ord.id} เรียบร้อย`);
                                      } catch (err) {
                                        showToast(err.message || 'ลบออเดอร์ไม่สำเร็จ', 'error');
                                      }
                                    }}
                                    className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-1 text-rose-300 hover:bg-rose-500/25"
                                    title="ลบออเดอร์ทดสอบนี้ออกจากประวัติและหน้าเว็บ"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                              {ord.delivery_note && (
                                <div className="rounded-lg bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-cyan-200 border border-slate-800 break-all select-all">
                                  {ord.delivery_note}
                                </div>
                              )}
                              <div className="text-[11px] text-slate-500">
                                {new Date(ord.created_at).toLocaleString('th-TH')} • {ord.status}
                              </div>
                            </div>
                          ))}
                        </div>
                      )
                    ) : selectedUserModal.transactions?.length === 0 ? (
                      <div className="py-10 text-center text-xs text-slate-400">
                        สมาชิกคนนี้ยังไม่มีประวัติการเติมเงินหรือปรับบาท
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {selectedUserModal.transactions.map((tx) => (
                          <div
                            key={tx.id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#080c14] px-3.5 py-2.5"
                          >
                            <div>
                              <div className="text-xs font-bold text-white">
                                {tx.note || tx.method}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {new Date(tx.created_at).toLocaleString('th-TH')} • {tx.method}
                                {tx.trans_ref ? ` • Ref: ${tx.trans_ref}` : ''}
                              </div>
                            </div>
                            <span
                              className={`font-display text-sm font-extrabold ${
                                tx.points_delta >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {tx.points_delta >= 0 ? '+' : ''}
                              {Number(tx.points_delta || 0).toLocaleString('th-TH')} บาท
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
          );
        })()}

        {/* ==================== TAB 5: SHOP SETTINGS ==================== */}
        {tab === 'settings' && (
          <div className="space-y-6 max-w-3xl mx-auto">
            {/* Flash Sale Manager (Hero Right-of-Slider + Category Top-Left) */}
            <div className="rounded-2xl border border-amber-400/40 bg-[#0e1526] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                    <Zap className="h-5 w-5 text-amber-300" />
                    Flash Sale หน้าแรก ({flashSaleCfg.items?.length || 0} รายการ)
                  </h2>
                  <p className="text-xs text-slate-400">
                    แสดงข้างขวา Slider หน้าแรกพร้อม Countdown นับถอยหลัง • ดึงสินค้าจาก TFT / Golden Spatula / Roblox หรือสร้างกล่องสุ่ม TFT ดึงสต็อกจากจิบิที่เลือกได้
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-white">
                    <input
                      type="checkbox"
                      checked={Boolean(flashSaleCfg.enabled)}
                      onChange={(e) =>
                        setFlashSaleCfg((p) => ({ ...p, enabled: e.target.checked }))
                      }
                      className="accent-amber-400"
                    />
                    เปิดแสดง Flash Sale
                  </label>
                  <button
                    type="button"
                    disabled={savingFlashSale}
                    onClick={handleSaveFlashSale}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                  >
                    {savingFlashSale ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    บันทึก Flash Sale
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-400">
                    หัวข้อ Flash Sale
                  </label>
                  <input
                    type="text"
                    value={flashSaleCfg.title || ''}
                    onChange={(e) =>
                      setFlashSaleCfg((p) => ({ ...p, title: e.target.value }))
                    }
                    placeholder="FLASH SALE ดีลเดือดจำกัดเวลา"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-cyan-300">
                    รูปแบบเวลาลดราคา
                  </label>
                  <select
                    value={flashSaleCfg.schedule_mode || 'daily'}
                    onChange={(e) =>
                      setFlashSaleCfg((p) => ({ ...p, schedule_mode: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white"
                  >
                    <option value="daily">ลดทุกวันตามช่วงเวลา (เช่น 00:00)</option>
                    <option value="once">ระบุวันเวลาเฉพาะรอบ</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-rose-300">
                    จำกัดรวมทั้งร้าน/วัน (ใครทันคนแรกได้)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={flashSaleCfg.daily_total_limit ?? 1}
                    onChange={(e) =>
                      setFlashSaleCfg((p) => ({
                        ...p,
                        daily_total_limit: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full rounded-xl border border-rose-500/40 bg-slate-900 px-3 py-2 text-xs font-extrabold text-rose-200"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-amber-300">
                    จำกัดต่อคน/วัน (0 = ไม่จำกัด)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={flashSaleCfg.daily_limit_per_user ?? 1}
                    onChange={(e) =>
                      setFlashSaleCfg((p) => ({
                        ...p,
                        daily_limit_per_user: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-amber-200"
                  />
                </div>
              </div>

              {(flashSaleCfg.schedule_mode || 'daily') === 'daily' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-cyan-200">
                      เวลาเริ่มลดทุกวัน (เวลาไทย เช่น 00:00 = เที่ยงคืน)
                    </label>
                    <input
                      type="time"
                      value={flashSaleCfg.daily_start_time || '00:00'}
                      onChange={(e) =>
                        setFlashSaleCfg((p) => ({ ...p, daily_start_time: e.target.value }))
                      }
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-amber-200">
                      เวลาสิ้นสุดทุกวัน (เช่น 01:00 = ลด 1 ชั่วโมง)
                    </label>
                    <input
                      type="time"
                      value={flashSaleCfg.daily_end_time || '01:00'}
                      onChange={(e) =>
                        setFlashSaleCfg((p) => ({ ...p, daily_end_time: e.target.value }))
                      }
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-800 bg-slate-900/40 p-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-cyan-300">
                      วันเวลาเริ่มลดราคา
                    </label>
                    <input
                      type="datetime-local"
                      value={flashSaleCfg.starts_at ? String(flashSaleCfg.starts_at).slice(0, 16) : ''}
                      onChange={(e) =>
                        setFlashSaleCfg((p) => ({ ...p, starts_at: e.target.value }))
                      }
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-amber-300">
                      วันเวลาสิ้นสุด (ปล่อยว่าง = ไม่จำกัดเวลา)
                    </label>
                    <input
                      type="datetime-local"
                      value={flashSaleCfg.ends_at ? String(flashSaleCfg.ends_at).slice(0, 16) : ''}
                      onChange={(e) =>
                        setFlashSaleCfg((p) => ({ ...p, ends_at: e.target.value }))
                      }
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>
              )}

              {/* Add Item Row */}
              <div className="rounded-xl border border-slate-800 bg-[#080c14] p-3 space-y-2.5">
                <div className="text-xs font-bold text-amber-200">
                  + เพิ่มสินค้าเข้า Flash Sale (ดึงจาก TFT / Golden Spatula / Roblox หรือสร้างกล่องสุ่ม TFT)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <select
                    value={flashAddForm.game}
                    onChange={(e) =>
                      setFlashAddForm({
                        game: e.target.value,
                        ref_id: '',
                        sale_price: e.target.value === 'tft_random' ? '1' : '',
                        badge: e.target.value === 'tft_random' ? 'สุ่ม 100%' : '',
                        custom_title:
                          e.target.value === 'tft_random' ? 'ไก่Mythic แบบสุ่มได้ของ100%' : '',
                        custom_category:
                          e.target.value === 'tft_random' ? 'TFT Flash Sale' : 'ดีลพิเศษ',
                        orig_price: e.target.value === 'tft_random' ? '9999' : '',
                        custom_image:
                          e.target.value === 'tft_random' ? '/flash-mythic-random.webp' : '',
                      })
                    }
                    className="sm:col-span-3 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-bold text-white"
                  >
                    <option value="tft_random">TFT สุ่มสต็อก (ดึงจากจิบิอื่น)</option>
                    <option value="tft">TFT Chibi (รายตัว)</option>
                    <option value="golden_spatula">Golden Spatula</option>
                    <option value="roblox">Roblox</option>
                    <option value="custom">+ สินค้าใหม่ (Custom)</option>
                  </select>

                  {flashAddForm.game === 'custom' || flashAddForm.game === 'tft_random' ? (
                    <>
                      <input
                        type="text"
                        value={flashAddForm.custom_title}
                        onChange={(e) =>
                          setFlashAddForm((p) => ({ ...p, custom_title: e.target.value }))
                        }
                        placeholder="ชื่อสินค้า เช่น ไก่Mythic แบบสุ่มได้ของ100%"
                        className="sm:col-span-4 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white"
                      />
                      <input
                        type="number"
                        min="0"
                        value={flashAddForm.orig_price}
                        onChange={(e) =>
                          setFlashAddForm((p) => ({ ...p, orig_price: e.target.value }))
                        }
                        placeholder="ราคาปกติ (9999)"
                        className="sm:col-span-2 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white"
                      />
                    </>
                  ) : (() => {
                    const q = flashItemSearch.trim().toLowerCase();
                    const filteredOptions =
                      flashAddForm.game === 'golden_spatula'
                        ? listings
                            .filter((l) => l.game !== 'roblox' && l.status === 'available')
                            .filter(
                              (l) =>
                                !q ||
                                String(l.code || '').toLowerCase().includes(q) ||
                                String(l.title || '').toLowerCase().includes(q)
                            )
                            .sort((a, b) =>
                              String(a.code || '').localeCompare(String(b.code || ''), undefined, {
                                numeric: true,
                              })
                            )
                            .map((l) => ({
                              value: l.code,
                              label: `${l.code} — ${l.title} (฿${Number(l.price_cash || 0).toLocaleString('th-TH')})`,
                            }))
                        : flashAddForm.game === 'roblox'
                          ? listings
                              .filter((l) => l.game === 'roblox' && l.status === 'available')
                              .filter(
                                (l) =>
                                  !q ||
                                  String(l.code || '').toLowerCase().includes(q) ||
                                  String(l.title || '').toLowerCase().includes(q)
                              )
                              .sort((a, b) =>
                                String(a.code || '').localeCompare(String(b.code || ''), undefined, {
                                  numeric: true,
                                })
                              )
                              .map((l) => ({
                                value: l.code,
                                label: `${l.code} — ${l.title} (฿${Number(l.price_cash || 0).toLocaleString('th-TH')})`,
                              }))
                          : tftChibisAdmin
                              .filter((c) => c.in_stock)
                              .filter((c) => !q || String(c.name || '').toLowerCase().includes(q))
                              .map((c) => ({
                                value: c.id,
                                label: `${c.name} (${c.stock_count} ชิ้น • ฿${Number(c.price_cash || 0).toLocaleString('th-TH')})`,
                              }));
                    return (
                      <div className="sm:col-span-4 space-y-1.5">
                        <div className="relative">
                          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                          <input
                            type="text"
                            value={flashItemSearch}
                            onChange={(e) => {
                              const nextQ = e.target.value;
                              setFlashItemSearch(nextQ);
                              const low = nextQ.trim().toLowerCase();
                              if (low) {
                                const matchList =
                                  flashAddForm.game === 'tft'
                                    ? tftChibisAdmin.filter(
                                        (c) => c.in_stock && String(c.name || '').toLowerCase().includes(low)
                                      )
                                    : listings.filter(
                                        (l) =>
                                          (flashAddForm.game === 'roblox'
                                            ? l.game === 'roblox'
                                            : l.game !== 'roblox') &&
                                          l.status === 'available' &&
                                          (String(l.code || '').toLowerCase().includes(low) ||
                                            String(l.title || '').toLowerCase().includes(low))
                                      );
                                if (matchList.length === 1) {
                                  setFlashAddForm((p) => ({
                                    ...p,
                                    ref_id:
                                      flashAddForm.game === 'tft'
                                        ? matchList[0].id
                                        : matchList[0].code,
                                  }));
                                }
                              }
                            }}
                            placeholder="พิมพ์ค้นหารหัส/ชื่อ เช่น GS0077, Gwen..."
                            className="w-full rounded-xl border border-slate-700 bg-slate-900 py-1.5 pl-8 pr-7 text-xs text-white placeholder-slate-500 outline-none focus:border-amber-400"
                          />
                          {flashItemSearch && (
                            <button
                              type="button"
                              onClick={() => setFlashItemSearch('')}
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                        <select
                          value={flashAddForm.ref_id}
                          onChange={(e) => setFlashAddForm((p) => ({ ...p, ref_id: e.target.value }))}
                          className="w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white"
                        >
                          <option value="">
                            -- เลือกสินค้า ({filteredOptions.length} รายการ) --
                          </option>
                          {filteredOptions.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })()}

                  <input
                    type="number"
                    min="1"
                    value={flashAddForm.sale_price}
                    onChange={(e) => setFlashAddForm((p) => ({ ...p, sale_price: e.target.value }))}
                    placeholder="ราคาลด (บาท)"
                    className="sm:col-span-3 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={handleAddFlashSaleItem}
                    className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                    title="เพิ่มรายการ"
                  >
                    <Plus className="h-4 w-4" />
                    เพิ่ม
                  </button>
                </div>

                {(flashAddForm.game === 'custom' || flashAddForm.game === 'tft_random') && (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1">
                    <input
                      type="text"
                      value={flashAddForm.custom_image}
                      onChange={(e) =>
                        setFlashAddForm((p) => ({ ...p, custom_image: e.target.value }))
                      }
                      placeholder="URL รูปภาพ (หรือกดปุ่มอัปโหลด)"
                      className="sm:col-span-9 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                    />
                    <label className="sm:col-span-3 inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1.5 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25">
                      {uploadingFlashImg ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      อัปโหลดรูป
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleUploadFlashCustomImg}
                        className="hidden"
                      />
                    </label>
                  </div>
                )}
              </div>

              {/* Editable Current Flash Sale Items */}
              {(flashSaleCfg.items || []).length > 0 && (
                <div className="space-y-3">
                  {flashSaleCfg.items.map((it, idx) => {
                    const defaultLabel =
                      it.game === 'tft'
                        ? tftChibisAdmin.find((c) => String(c.id) === String(it.ref_id))?.name || it.ref_id
                        : it.ref_id || it.custom_title || 'สินค้า Flash Sale';
                    const selectedSources = Array.isArray(it.stock_source_chibi_ids)
                      ? it.stock_source_chibi_ids
                      : [];
                    return (
                      <div
                        key={it.id || idx}
                        className="rounded-xl border border-slate-800 bg-[#080c14] p-3.5 space-y-2.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {it.custom_image && (
                              <img
                                src={it.custom_image}
                                alt=""
                                className="h-10 w-10 rounded-lg object-cover border border-slate-700 shrink-0"
                              />
                            )}
                            <span className="rounded-md bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold text-amber-300 border border-amber-400/30 shrink-0">
                              {it.game === 'tft_random'
                                ? 'TFT สุ่มสต็อก'
                                : it.game === 'golden_spatula'
                                ? 'GS'
                                : it.game === 'tft'
                                ? 'TFT'
                                : it.game === 'custom'
                                ? 'CUSTOM'
                                : 'Roblox'}
                            </span>
                            <span className="font-bold text-white truncate">
                              {it.custom_title || defaultLabel}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-2 py-1 text-[11px] font-bold text-cyan-200">
                              <input
                                type="checkbox"
                                checked={
                                  typeof it.use_timer === 'boolean'
                                    ? it.use_timer
                                    : it.game === 'tft_random'
                                }
                                onChange={(e) =>
                                  handleUpdateFlashItem(idx, { use_timer: e.target.checked })
                                }
                                className="accent-cyan-400"
                              />
                              ใช้ Timer นับถอยหลัง
                            </label>
                            <select
                              value={it.status || 'available'}
                              onChange={(e) => handleUpdateFlashItem(idx, { status: e.target.value })}
                              className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-bold text-emerald-300"
                            >
                              <option value="available">พร้อมขาย</option>
                              <option value="sold_out">หมดชั่วคราว</option>
                              <option value="hidden">ซ่อนรายการ</option>
                            </select>
                            <button
                              type="button"
                              onClick={() =>
                                setFlashSaleCfg((p) => ({
                                  ...p,
                                  items: p.items.filter((_, i) => i !== idx),
                                }))
                              }
                              className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/15"
                              title="ลบรายการ"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Inline Editable Fields: Title, Orig Price, Sale Price, Image */}
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                          <input
                            type="text"
                            value={it.custom_title ?? ''}
                            onChange={(e) =>
                              handleUpdateFlashItem(idx, { custom_title: e.target.value })
                            }
                            placeholder={`ชื่อแสดงผล (ค่าเดิม: ${defaultLabel})`}
                            className="sm:col-span-5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                          />
                          {(it.game === 'tft_random' || it.game === 'custom') && (
                            <input
                              type="number"
                              min="0"
                              value={it.orig_price ?? ''}
                              onChange={(e) =>
                                handleUpdateFlashItem(idx, {
                                  orig_price: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              placeholder="ราคาปกติ (9999)"
                              className="sm:col-span-2 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
                            />
                          )}
                          <input
                            type="number"
                            min="1"
                            value={it.sale_price ?? ''}
                            onChange={(e) =>
                              handleUpdateFlashItem(idx, {
                                sale_price: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                            placeholder="ราคาลด (บาท)"
                            className="sm:col-span-2 rounded-lg border border-amber-400/50 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-amber-300"
                          />
                          <label className="sm:col-span-3 inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2 py-1.5 text-[11px] font-bold text-cyan-200 hover:bg-cyan-500/20">
                            <Upload className="h-3 w-3" />
                            เปลี่ยนรูป
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => handleUploadFlashExistingItemImg(idx, e)}
                              className="hidden"
                            />
                          </label>
                        </div>

                        {/* TFT Random Stock Pool Picker */}
                        {it.game === 'tft_random' && (
                          <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/5 p-2.5 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-indigo-200">
                                เลือกสต็อกจิบิที่จะดึงมาสุ่มให้ลูกค้า (
                                {selectedSources.length === 0
                                  ? 'ไม่ติ๊ก = ดึงสุ่มจากทุกตัวที่มีของ'
                                  : `เลือกไว้ ${selectedSources.length} ตัว`}
                                )
                              </span>
                              {selectedSources.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateFlashItem(idx, { stock_source_chibi_ids: [] })
                                  }
                                  className="text-[10px] text-rose-300 hover:underline"
                                >
                                  ล้างการเลือก (ใช้ทุกตัว)
                                </button>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto pr-1">
                              {tftChibisAdmin
                                .filter((c) => c.stock_count > 0 || selectedSources.includes(c.id))
                                .map((c) => {
                                  const checked = selectedSources.includes(c.id);
                                  return (
                                    <button
                                      key={c.id}
                                      type="button"
                                      onClick={() => handleToggleFlashItemSourceChibi(idx, c.id)}
                                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                                        checked
                                          ? 'border-indigo-400 bg-indigo-500/25 text-white'
                                          : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                                      }`}
                                    >
                                      <span>{c.name}</span>
                                      <span className="rounded bg-slate-950/70 px-1 text-[10px] text-emerald-300">
                                        {c.stock_count}
                                      </span>
                                    </button>
                                  );
                                })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Home Banner Slides Manager */}
            <div className="rounded-2xl border border-cyan-500/30 bg-[#0e1526] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    สไลด์แบนเนอร์หน้าแรก ({homeSlides.length} รูป)
                  </h2>
                  <p className="text-xs text-slate-400">
                    อัปโหลดภาพแบนเนอร์โปรโมชันและตั้งลิงก์ปลายทาง (เช่น /products?game=tft หรือ https://...) เมื่อคลิกจะพาไปหน้านั้นทันที
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3.5 py-2 text-xs font-bold text-cyan-300 hover:bg-cyan-500/25">
                    {uploadingSlide ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                    อัปโหลดรูปสไลด์
                    <input
                      type="file"
                      multiple
                      accept="image/*"
                      onChange={handleUploadHomeSlide}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={savingSlides}
                    onClick={handleSaveHomeSlides}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {savingSlides ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    บันทึกสไลด์
                  </button>
                </div>
              </div>

              {homeSlides.length === 0 ? (
                <div className="rounded-xl border border-slate-800 bg-[#080c14] py-8 text-center text-xs text-slate-500">
                  ยังไม่มีรูปสไลด์ (หน้าร้านจะแสดงแบนเนอร์ข้อความปกติจนกว่าจะอัปโหลดรูปสไลด์)
                </div>
              ) : (
                <div className="space-y-3">
                  {homeSlides.map((slide, idx) => (
                    <div
                      key={slide.id || idx}
                      className="flex flex-col sm:flex-row gap-3 rounded-xl border border-slate-800 bg-[#080c14] p-3"
                    >
                      <img
                        src={slide.image_url}
                        alt=""
                        className="h-24 sm:w-44 shrink-0 rounded-lg object-cover border border-slate-700"
                      />
                      <div className="flex-1 space-y-2">
                        <input
                          value={slide.link_url || ''}
                          onChange={(e) => {
                            const next = [...homeSlides];
                            next[idx] = { ...next[idx], link_url: e.target.value };
                            setHomeSlides(next);
                          }}
                          placeholder="ลิงก์เมื่อคลิก เช่น /products?game=roblox หรือ https://..."
                          className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
                        />
                        <input
                          value={slide.title || ''}
                          onChange={(e) => {
                            const next = [...homeSlides];
                            next[idx] = { ...next[idx], title: e.target.value };
                            setHomeSlides(next);
                          }}
                          placeholder="คำอธิบายสั้นๆ มุมล่าง (เว้นว่างได้)"
                          className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
                        />
                      </div>
                      <div className="flex sm:flex-col items-center justify-end gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setHomeSlides(homeSlides.filter((_, i) => i !== idx))}
                          className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-2 text-rose-300 hover:bg-rose-500/20"
                          title="ลบสไลด์นี้"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Recommended Items Manager */}
            <div className="rounded-2xl border border-amber-400/30 bg-[#0e1526] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    สินค้าแนะนำหน้าแรก (เว้นว่าง = ดึงใหม่ล่าสุด 4 รายการอัตโนมัติ)
                  </h2>
                  <p className="text-xs text-slate-400">
                    ใส่รหัสหรือชื่อคั่นด้วยเครื่องหมายจุลภาค (,) เพื่อเลือกแสดงเองสูงสุดหมวดละ 4 รายการ
                  </p>
                </div>
                <button
                  type="button"
                  disabled={savingRec}
                  onClick={handleSaveRecommended}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                >
                  {savingRec ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  บันทึกสินค้าแนะนำ
                </button>
              </div>

              <div className="space-y-4">
                {/* Visibility Toggles */}
                <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-800 bg-[#080c14] px-3.5 py-2.5 text-xs text-slate-200">
                  <span className="font-bold text-amber-300">เปิด/ปิดหมวดบนหน้าแรก:</span>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={recShowGs}
                      onChange={(e) => setRecShowGs(e.target.checked)}
                    />
                    <span>Golden Spatula</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={recShowTft}
                      onChange={(e) => setRecShowTft(e.target.checked)}
                    />
                    <span>TFT</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={recShowRoblox}
                      onChange={(e) => setRecShowRoblox(e.target.checked)}
                    />
                    <span>Roblox ไอดี</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={recShowRobux}
                      onChange={(e) => setRecShowRobux(e.target.checked)}
                    />
                    <span>เติมโรบัค</span>
                  </label>
                </div>

                {/* GS Picker */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-300">
                    ไอดีเกม Golden Spatula แนะนำ (เลือกสูงสุด 4 ตัว — กดเลือกจากปุ่มด้านล่างได้เลย)
                  </label>
                  <input
                    value={recGsText}
                    onChange={(e) => setRecGsText(e.target.value)}
                    placeholder="เว้นว่างเพื่อดึงไอดีใหม่ล่าสุด 4 ตัวอัตโนมัติ"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  />
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pt-1">
                    {listings
                      .filter((l) => l.game === 'golden_spatula' && l.status === 'available')
                      .slice(0, 24)
                      .map((l) => {
                        const selected = recGsText
                          .split(',')
                          .map((s) => s.trim().toUpperCase())
                          .includes(String(l.code || '').toUpperCase());
                        return (
                          <button
                            key={l.id}
                            type="button"
                            onClick={() => toggleCsvToken(recGsText, setRecGsText, l.code, 4)}
                            className={`rounded-lg px-2 py-1 text-[11px] font-bold border transition ${
                              selected
                                ? 'border-amber-400 bg-amber-400 text-slate-950'
                                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                            }`}
                          >
                            {l.code} (฿{Number(l.price_cash || 0).toLocaleString('th-TH')})
                          </button>
                        );
                      })}
                  </div>
                </div>

                {/* TFT Picker */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-300">
                    ไอดีเกม TFT แนะนำ (เลือกสูงสุด 4 ตัว — กดเลือกจากตัวที่มีของด้านล่างได้เลย)
                  </label>
                  <input
                    value={recTftText}
                    onChange={(e) => setRecTftText(e.target.value)}
                    placeholder="เว้นว่างเพื่อดึงจิบิที่มีของ 4 ตัวอัตโนมัติ"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  />
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pt-1">
                    {tftChibisAdmin
                      .filter((c) => c.in_stock)
                      .slice(0, 24)
                      .map((c) => {
                        const selected = recTftText
                          .split(',')
                          .map((s) => s.trim().toLowerCase())
                          .includes(String(c.name || '').toLowerCase());
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => toggleCsvToken(recTftText, setRecTftText, c.name, 4)}
                            className={`rounded-lg px-2 py-1 text-[11px] font-bold border transition ${
                              selected
                                ? 'border-cyan-400 bg-cyan-400 text-slate-950'
                                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                            }`}
                          >
                            {c.name} ({c.stock_count})
                          </button>
                        );
                      })}
                  </div>
                </div>

                {/* Roblox Picker */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-300">
                    ไอดีเกม Roblox แนะนำ (เลือกสูงสุด 4 ตัว)
                  </label>
                  <input
                    value={recRobloxText}
                    onChange={(e) => setRecRobloxText(e.target.value)}
                    placeholder="เว้นว่างเพื่อดึงไอดี Roblox ใหม่ล่าสุด 4 ตัวอัตโนมัติ"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  />
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pt-1">
                    {listings
                      .filter((l) => l.game === 'roblox' && l.status === 'available')
                      .slice(0, 20)
                      .map((l) => {
                        const selected = recRobloxText
                          .split(',')
                          .map((s) => s.trim().toUpperCase())
                          .includes(String(l.code || '').toUpperCase());
                        return (
                          <button
                            key={l.id}
                            type="button"
                            onClick={() => toggleCsvToken(recRobloxText, setRecRobloxText, l.code, 4)}
                            className={`rounded-lg px-2 py-1 text-[11px] font-bold border transition ${
                              selected
                                ? 'border-emerald-400 bg-emerald-400 text-slate-950'
                                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                            }`}
                          >
                            {l.code} {l.rank_label ? `(${l.rank_label})` : ''}
                          </button>
                        );
                      })}
                  </div>
                </div>
              </div>
            </div>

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

              <div>
                <label className="mb-1 block text-xs text-amber-300 font-semibold">
                  ข้อความ "วิธีสั่งซื้อ Golden Spatula" (แสดงในหน้า /how-to-buy)
                </label>
                <textarea
                  rows={4}
                  value={settings.how_to_buy_gs_text || ''}
                  onChange={(e) =>
                    setSettings({ ...settings, how_to_buy_gs_text: e.target.value })
                  }
                  placeholder="1. เลือกไอดีที่ต้องการ..."
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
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
                  <label className="mb-1 block text-xs text-slate-400">ชื่อปุ่ม Discord</label>
                  <input
                    value={settings.contact_discord_name || ''}
                    onChange={(e) =>
                      setSettings({ ...settings, contact_discord_name: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">ลิงก์ Discord (เว้นว่างถ้าไม่แสดง)</label>
                  <input
                    value={settings.contact_discord_url || ''}
                    onChange={(e) =>
                      setSettings({ ...settings, contact_discord_url: e.target.value })
                    }
                    placeholder="https://discord.gg/..."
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
          const rows = entry.rows || [];
          let anyMatched = false;
          for (const row of rows) {
            if (!row.code) continue;
            anyMatched = true;
            if (!grouped.has(row.code)) {
              grouped.set(row.code, {
                code: row.code,
                images: 0,
                infos: 0,
                hasPriceJson: false,
                price: null,
                isUpdate: existingCodeSet.has(row.code),
              });
            }
            const g = grouped.get(row.code);
            if (row.kind === 'image') {
              g.images++;
              if (row.price != null && g.price == null) g.price = row.price;
            } else if (row.kind === 'info') {
              g.infos++;
            } else if (row.kind === 'price') {
              g.hasPriceJson = true;
              if (row.price != null) g.price = row.price;
            }
          }
          if (!anyMatched) {
            unmatchedFiles.push(entry.displayName || entry.file.name);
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
                      เลือก รูปโปสเตอร์ + detail.json + JSON ราคา หลายไฟล์พร้อมกัน (หรือเลือกเฉพาะ detail.json / JSON ราคา โดยไม่ต้องอัปโหลดรูปก็ได้) จับคู่ตามรหัส GSXXXX อัตโนมัติ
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
                {/* 4 Quick Pickers */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-cyan-500/50 bg-cyan-500/10 p-3 text-center hover:bg-cyan-500/15 transition">
                    <Upload className="h-5 w-5 text-cyan-300" />
                    <span className="text-xs font-bold text-cyan-200">1. รูปโปสเตอร์</span>
                    <span className="text-[10px] text-slate-400">เลือกหลายใบได้</span>
                    <input
                      type="file"
                      multiple
                      accept="image/*"
                      onChange={(e) => handleBulkFilesSelected(e, 'image')}
                      className="hidden"
                    />
                  </label>

                  <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-amber-500/50 bg-amber-500/10 p-3 text-center hover:bg-amber-500/15 transition">
                    <FileJson className="h-5 w-5 text-amber-300" />
                    <span className="text-xs font-bold text-amber-200">2. detail.json</span>
                    <span className="text-[10px] text-slate-400">เลือกหลายไฟล์ / Array</span>
                    <input
                      type="file"
                      multiple
                      accept=".json,application/json"
                      onChange={(e) => handleBulkFilesSelected(e, 'info')}
                      className="hidden"
                    />
                  </label>

                  <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-emerald-500/50 bg-emerald-500/10 p-3 text-center hover:bg-emerald-500/15 transition">
                    <FileJson className="h-5 w-5 text-emerald-300" />
                    <span className="text-xs font-bold text-emerald-200">3. JSON ราคา</span>
                    <span className="text-[10px] text-slate-400">price_GSXXXX / รวมราคา</span>
                    <input
                      type="file"
                      multiple
                      accept=".json,application/json"
                      onChange={(e) => handleBulkFilesSelected(e, 'price')}
                      className="hidden"
                    />
                  </label>

                  <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-violet-500/50 bg-violet-500/10 p-3 text-center hover:bg-violet-500/15 transition">
                    <Layers className="h-5 w-5 text-violet-300" />
                    <span className="text-xs font-bold text-violet-200">4. เลือกทั้งโฟลเดอร์</span>
                    <span className="text-[10px] text-slate-400">ดึงไฟล์ทุกโฟลเดอร์ย่อย</span>
                    <input
                      type="file"
                      multiple
                      webkitdirectory=""
                      directory=""
                      onChange={(e) => handleBulkFilesSelected(e, 'folder')}
                      className="hidden"
                    />
                  </label>
                </div>

                {/* Paste JSON Box */}
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-200">
                      หรือวาง detail.json / JSON ราคา หลายไอดีโดยตรง (รองรับเดี่ยว, Array `[...]`, หรือ `{`{"GS0001": {...}}`}`)
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    value={bulkPasteJson}
                    onChange={(e) => setBulkPasteJson(e.target.value)}
                    placeholder='วาง JSON ที่นี่ เช่น [{"account":"GS0001","price_cash":1500}, {"account":"GS0002","price_cash":2200}] หรือ detail.json'
                    className="w-full rounded-lg border border-slate-700 bg-slate-900/90 px-3 py-2 font-mono text-[11px] text-slate-200 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={!bulkPasteJson.trim()}
                      onClick={handleBulkAddPastedJson}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 px-3 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-amber-500/30 disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      เพิ่มจาก JSON ที่วาง
                    </button>
                  </div>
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
                              detail.json: {r.infos ? `✅ (${r.infos})` : '—'}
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
