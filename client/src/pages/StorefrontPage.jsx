import { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Sparkles,
  Megaphone,
  SlidersHorizontal,
  ArrowUpDown,
  RotateCcw,
  Eye,
  EyeOff,
  MessageCircle,
  Loader2,
  ShieldCheck,
  Gamepad2,
  Search,
  X,
  HelpCircle,
  ChevronDown,
  FileText,
  BookOpen,
} from 'lucide-react';
import { api, getUserToken, setUserToken, formatBaht } from '../api.js';
import Navbar, {
  GS_ICON_URL,
  TFT_ICON_URL,
  ROBLOX_ICON_URL,
  ROBUX_ICON_URL,
} from '../components/Navbar.jsx';
import GsListingCard from '../components/GsListingCard.jsx';
import GsDetailModal from '../components/GsDetailModal.jsx';
import TftChibiCard from '../components/TftChibiCard.jsx';
import TftDetailModal from '../components/TftDetailModal.jsx';
import TftGuideModal from '../components/TftGuideModal.jsx';
import RobloxSection, { parseRobloxConfig } from '../components/RobloxSection.jsx';
import HomeBannerCarousel from '../components/HomeBannerCarousel.jsx';
import FlashSaleSection, {
  isItemInFlashSale,
  parseFlashSaleConfig,
  getFlashSalePhase,
  getFlashSaleDisplayPrice,
  getFlashSaleEntryPrice,
  buildTftRandomVirtualItems,
} from '../components/FlashSaleSection.jsx';
import RecentSalesSection from '../components/RecentSalesSection.jsx';
import ContactModal from '../components/ContactModal.jsx';
import AuthModal from '../components/AuthModal.jsx';
import WalletModal from '../components/WalletModal.jsx';

const slugifySeo = (text = '') =>
  String(text || '')
    .toLowerCase()
    .replace(/['’/]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export default function StorefrontPage({
  pageMode = 'home',
  initialTab = null,
  initialRobloxService = 'accounts',
}) {
  const navigate = useNavigate();
  const routeParams = useParams();
  const [searchParams] = useSearchParams();
  const [settings, setSettings] = useState(null);
  const initialGame = initialTab || searchParams.get('game');
  const [activeTab, setActiveTab] = useState(
    initialGame === 'golden_spatula' || initialGame === 'tft' || initialGame === 'roblox'
      ? initialGame
      : 'all'
  ); // all | golden_spatula | tft | roblox

  useEffect(() => {
    const g = initialTab || searchParams.get('game');
    if (g === 'golden_spatula' || g === 'tft' || g === 'roblox') {
      setActiveTab(g);
    } else if (!g) {
      setActiveTab('all');
    }
  }, [initialTab, searchParams, pageMode]);

  useEffect(() => {
    const shop = settings?.shop_name || 'REXIZSHOP';
    if (activeTab === 'golden_spatula') {
      document.title = `บริการขายไอดีเกม Golden Spatula | ${shop}`;
    } else if (activeTab === 'tft') {
      document.title = `บริการขายไอดีเกม TFT Mythic Chibi | ${shop}`;
    } else if (activeTab === 'roblox') {
      if (initialRobloxService === 'robux') {
        document.title = `เติมโรบัค Roblox (Group / R+) | ${shop}`;
      } else if (initialRobloxService === 'gamepass') {
        document.title = `กดเกมพาส Roblox (Gift Gamepass) | ${shop}`;
      } else {
        document.title = `Roblox ไอดีแมพ, เติมโรบัค, กดเกมพาส | ${shop}`;
      }
    } else if (pageMode === 'products') {
      document.title = `สินค้าทั้งหมด | ${shop}`;
    } else {
      document.title = `${shop} — ขายไอดี Golden Spatula, TFT, Roblox`;
    }
  }, [activeTab, initialRobloxService, pageMode, settings?.shop_name]);
  const [searchQuery, setSearchQuery] = useState('');

  // Golden Spatula state
  const [gsListings, setGsListings] = useState([]);
  const [minInstallmentPrice, setMinInstallmentPrice] = useState(3000);
  const [gsLoading, setGsLoading] = useState(true);
  const [gsStatus, setGsStatus] = useState('');
  const [gsInstallmentOnly, setGsInstallmentOnly] = useState(false);
  const [gsChibiRarities, setGsChibiRarities] = useState([]);
  const [gsArenaRarities, setGsArenaRarities] = useState([]);
  const [gsMinMythic, setGsMinMythic] = useState('');
  const [gsMaxPrice, setGsMaxPrice] = useState('');
  const [gsSort, setGsSort] = useState('newest');
  const [gsSearchTier, setGsSearchTier] = useState(''); // '' | 'Exalted' | 'Prestige' | 'Mythic' | 'Heroic' | 'Legendary' (only active when searching)
  const [showFilters, setShowFilters] = useState(false);

  // TFT state
  const [tftChibis, setTftChibis] = useState([]);
  const [tftStats, setTftStats] = useState({ total: 0, in_stock: 0 });
  const [tftShowAll, setTftShowAll] = useState(false);
  const [tftSort, setTftSort] = useState('default'); // default | price_asc | price_desc | stock_desc | stock_asc
  const [tftLoading, setTftLoading] = useState(true);

  // Roblox listings state
  const [robloxListings, setRobloxListings] = useState([]);
  const [robloxLoading, setRobloxLoading] = useState(false);

  // Customer Auth & Wallet
  const [user, setUser] = useState(null);
  const [userTransactions, setUserTransactions] = useState([]);
  const [userOrders, setUserOrders] = useState([]);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState('login');
  const [walletOpen, setWalletOpen] = useState(false);
  const [walletTab, setWalletTab] = useState('topup');

  // Modals & FAQ
  const [selectedGs, setSelectedGs] = useState(null);
  const [selectedTft, setSelectedTft] = useState(null);
  const [tftGuideOpen, setTftGuideOpen] = useState(false);
  const [contactText, setContactText] = useState('');
  const [contactOpen, setContactOpen] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState(0);

  // Sync SEO item sub-routes (/tft/:slug, /golden-spatula/:code, /gs/:code, /roblox/item/:code)
  useEffect(() => {
    const slug = (routeParams.slug || '').toLowerCase();
    if (!slug || activeTab !== 'tft') return;
    const virtuals = buildTftRandomVirtualItems(
      settings?.flash_sale_json,
      tftChibis,
      Number(settings?.flash_sale_used_today || 0)
    );
    const found =
      virtuals.find((c) => slugifySeo(c.name) === slug) ||
      tftChibis.find((c) => slugifySeo(c.name) === slug);
    if (found) {
      setSelectedTft(found);
      document.title = `${found.name} — ไอดี TFT Mythic Chibi | ${settings?.shop_name || 'REXIZSHOP'}`;
    } else if (!tftLoading && !tftShowAll) {
      setTftShowAll(true);
    }
  }, [routeParams.slug, activeTab, tftChibis, tftLoading, tftShowAll, settings?.shop_name, settings?.flash_sale_json, settings?.flash_sale_used_today]);

  useEffect(() => {
    const code = (routeParams.code || '').toUpperCase();
    if (!code) return;
    if (activeTab === 'golden_spatula') {
      const found = gsListings.find((l) => String(l.code || '').toUpperCase() === code);
      if (found) {
        setSelectedGs(found);
        document.title = `${found.code} ${found.title} — Golden Spatula | ${settings?.shop_name || 'REXIZSHOP'}`;
      }
    } else if (activeTab === 'roblox') {
      const found = robloxListings.find((l) => String(l.code || '').toUpperCase() === code);
      if (found) {
        setSelectedGs(found);
        document.title = `${found.code} ${found.title} — Roblox | ${settings?.shop_name || 'REXIZSHOP'}`;
      }
    }
  }, [routeParams.code, activeTab, gsListings, robloxListings, settings?.shop_name]);

  const handleOpenGsDetail = (listing) => {
    setSelectedGs(listing);
    if (listing?.code && pageMode === 'products') {
      const target =
        listing.game === 'roblox'
          ? `/roblox/item/${String(listing.code).toLowerCase()}`
          : `/golden-spatula/${String(listing.code).toLowerCase()}`;
      navigate(target);
    }
  };

  const handleOpenTftDetail = (chibi) => {
    setSelectedTft(chibi);
    if (chibi?.name && pageMode === 'products' && activeTab === 'tft') {
      navigate(`/tft/${slugifySeo(chibi.name)}`);
    }
  };

  const loadUserSession = useCallback(async () => {
    if (!getUserToken()) {
      setUser(null);
      setUserTransactions([]);
      setUserOrders([]);
      return;
    }
    try {
      const data = await api.userMe();
      setUser(data.user || null);
      setUserTransactions(data.transactions || []);
      setUserOrders(data.orders || []);
    } catch {
      setUserToken('');
      setUser(null);
      setUserTransactions([]);
      setUserOrders([]);
    }
  }, []);

  useEffect(() => {
    api.getPublicSettings().then(setSettings).catch(() => {});
    loadUserSession();
  }, [loadUserSession]);

  const fetchGs = useCallback(async () => {
    setGsLoading(true);
    try {
      const data = await api.getListings({
        game: 'golden_spatula',
        q: searchQuery,
        status: gsStatus,
        installment_only: gsInstallmentOnly ? '1' : '',
        min_mythic: gsMinMythic,
        max_price: gsMaxPrice,
        sort: gsSort,
      });
      setGsListings(data.listings || []);
      if (typeof data.installment_min_price === 'number') {
        setMinInstallmentPrice(data.installment_min_price);
      }
    } catch {
      setGsListings([]);
    } finally {
      setGsLoading(false);
    }
  }, [searchQuery, gsStatus, gsInstallmentOnly, gsMinMythic, gsMaxPrice, gsSort]);

  const fetchTft = useCallback(async () => {
    setTftLoading(true);
    try {
      const data = await api.getTftChibis({
        show_all: tftShowAll,
        q: searchQuery,
      });
      setTftChibis(data.chibis || []);
      setTftStats(data.stats || { total: 0, in_stock: 0 });
    } catch {
      setTftChibis([]);
    } finally {
      setTftLoading(false);
    }
  }, [tftShowAll, searchQuery]);

  const fetchRoblox = useCallback(async () => {
    setRobloxLoading(true);
    try {
      const data = await api.getListings({ game: 'roblox' });
      setRobloxListings(data.listings || []);
    } catch {
      setRobloxListings([]);
    } finally {
      setRobloxLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      fetchGs();
      fetchTft();
      fetchRoblox();
    }, 180);
    return () => clearTimeout(t);
  }, [fetchGs, fetchTft, fetchRoblox]);

  const openContact = (text) => {
    setSelectedGs(null);
    setSelectedTft(null);
    setContactText(text);
    setContactOpen(true);
  };

  const toggleRarity = (setter, value) => {
    setter((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));
  };

  // Reset GS search-only tier filter automatically whenever search query is cleared
  useEffect(() => {
    if (!searchQuery.trim() && gsSearchTier) {
      setGsSearchTier('');
    }
  }, [searchQuery, gsSearchTier]);

  const resetGsFilters = () => {
    setGsStatus('');
    setGsInstallmentOnly(false);
    setGsChibiRarities([]);
    setGsArenaRarities([]);
    setGsMinMythic('');
    setGsMaxPrice('');
    setGsSearchTier('');
  };

  const hasActiveGsFilters =
    Boolean(gsStatus) ||
    gsInstallmentOnly ||
    gsChibiRarities.length > 0 ||
    gsArenaRarities.length > 0 ||
    Boolean(gsMinMythic) ||
    Boolean(gsMaxPrice);

  const gsAvailableCount = gsListings.filter((l) => l.status === 'available').length;

  // Helpers for GS search-only tier filtering (e.g. searching "gwen" + selecting "Mythic")
  const getOwnedItemTier = (it) => {
    const g = String(it?.group || it?.tier || '').toLowerCase();
    const t = String(it?.tier || '').toLowerCase();
    if (g === 'exalted' || t === 'exalted') return 'Exalted';
    if (g === 'prestige' || t === 'prestige') return 'Prestige';
    if (g === 'mythic' || t === 'mythic') return 'Mythic';
    if (g === 'heroic' || t === 'heroic') return 'Heroic';
    if (g === 'legendary' || t === 'legendary') return 'Legendary';
    return 'Other';
  };

  const matchOwnedItemQuery = (itemName, query) => {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return false;
    const rawName = String(itemName || '').toLowerCase();
    const compactName = rawName.replace(/[^a-z0-9ก-๙]/g, '');
    const tokens = q.split(/\s+/).filter(Boolean);
    return tokens.every((tok) => {
      const compactTok = tok.replace(/[^a-z0-9ก-๙]/g, '');
      return rawName.includes(tok) || (compactTok && compactName.includes(compactTok));
    });
  };

  const listingHasSearchedItemInTier = (listing, query, tier) => {
    const owned = Array.isArray(listing?.owned_items) ? listing.owned_items : [];
    return owned.some((it) => getOwnedItemTier(it) === tier && matchOwnedItemQuery(it?.name, query));
  };

  // Base GS list after standard rarity filters (before search-only tier filter)
  const baseFilteredGs = gsListings.filter((item) => {
    if (gsChibiRarities.length > 0) {
      const c = item.counts?.characters || {};
      for (const r of gsChibiRarities) {
        if (r === 'Prestige' && (c.Prestige || 0) + (c.Exalted || 0) <= 0) return false;
        if (r === 'Mythic' && (c.Mythic || 0) <= 0) return false;
        if (r === 'Heroic' && (c.Heroic || 0) <= 0) return false;
        if (r === 'Legendary' && (c.Legendary || 0) <= 0) return false;
      }
    }
    if (gsArenaRarities.length > 0) {
      const a = item.counts?.arena || {};
      for (const r of gsArenaRarities) {
        if (r === 'Mythic' && (a.Mythic || 0) <= 0) return false;
        if (r === 'Heroic' && (a.Heroic || 0) <= 0) return false;
        if (r === 'Legendary' && (a.Legendary || 0) <= 0) return false;
      }
    }
    return true;
  });

  // Live counts per tier for the currently typed GS search keyword
  const trimmedGsQuery = searchQuery.trim();
  const gsSearchTierCounts = trimmedGsQuery
    ? ['Exalted', 'Prestige', 'Mythic', 'Heroic', 'Legendary'].reduce((acc, tier) => {
        acc[tier] = baseFilteredGs.filter((item) =>
          listingHasSearchedItemInTier(item, trimmedGsQuery, tier)
        ).length;
        return acc;
      }, {})
    : {};

  // Apply search-only tier filter + client-side sort mirror
  const filteredAndSortedGs = baseFilteredGs
    .filter((item) => {
      if (trimmedGsQuery && gsSearchTier) {
        return listingHasSearchedItemInTier(item, trimmedGsQuery, gsSearchTier);
      }
      return true;
    })
    .sort((a, b) => {
      const statusRank = { available: 0, reserved: 1, sold: 2 };
      const sa = statusRank[a.status] ?? 2;
      const sb = statusRank[b.status] ?? 2;
      if (sa !== sb) return sa - sb;

      const pa = Number(a.price_cash) || 0;
      const pb = Number(b.price_cash) || 0;
      if (gsSort === 'price_asc' && pa !== pb) return pa - pb;
      if (gsSort === 'price_desc' && pa !== pb) return pb - pa;
      if (gsSort === 'diamonds_desc') {
        const da = typeof a.counts?.diamonds === 'number' ? a.counts.diamonds : -1;
        const dbVal = typeof b.counts?.diamonds === 'number' ? b.counts.diamonds : -1;
        if (da !== dbVal) return dbVal - da;
      }

      const numA = parseInt(String(a.code || '').match(/(\d+)/)?.[1] || '0', 10);
      const numB = parseInt(String(b.code || '').match(/(\d+)/)?.[1] || '0', 10);
      if (numA !== numB) return numB - numA;
      return Number(b.id) - Number(a.id);
    });

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar
        shopName={settings?.shop_name || 'REXIZSHOP'}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        showGameTabs={true}
        gsCount={gsAvailableCount}
        tftInStockCount={tftStats.in_stock}
        user={user}
        onOpenAuth={(mode = 'login') => {
          setAuthModalMode(mode);
          setAuthModalOpen(true);
        }}
        onOpenWallet={(initial = 'topup') => {
          setWalletTab(initial);
          loadUserSession();
          setWalletOpen(true);
        }}
        onLogoutUser={() => {
          setUserToken('');
          setUser(null);
          setUserTransactions([]);
          setUserOrders([]);
        }}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-3 sm:px-6 py-5 space-y-8">
        {/* Announcement Strip */}
        {settings?.announcement && (
          <div className="flex items-center gap-2.5 rounded-xl border border-cyan-500/25 bg-cyan-500/10 px-4 py-2.5 text-xs sm:text-sm text-cyan-100">
            <Megaphone className="h-4 w-4 shrink-0 text-cyan-400" />
            <span>{settings.announcement}</span>
          </div>
        )}

        {/* Hero / Banner Slides + Square App-Icon Game Cards (on Home page "All" tab when not searching) */}
        {pageMode === 'home' && activeTab === 'all' && !searchQuery && (() => {
          let homeSlides = [];
          try {
            homeSlides = JSON.parse(settings?.home_slides_json || '[]');
            if (!Array.isArray(homeSlides)) homeSlides = [];
          } catch {
            homeSlides = [];
          }

          const fsCfg = parseFlashSaleConfig(settings?.flash_sale_json);
          const fsPhase = getFlashSalePhase(fsCfg).phase;
          const hasActiveFlashBox =
            fsCfg.enabled &&
            fsPhase !== 'expired' &&
            fsPhase !== 'off' &&
            (fsCfg.items || []).some((it) => it && it.status !== 'hidden');

          return (
          <section className="space-y-6">
            {hasActiveFlashBox ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                <div className="lg:col-span-8">
                  <HomeBannerCarousel slides={homeSlides} />
                </div>
                <div className="lg:col-span-4">
                  <FlashSaleSection
                    compact
                    configRaw={settings?.flash_sale_json}
                    flashUsedToday={Number(settings?.flash_sale_used_today || 0)}
                    gsListings={gsListings}
                    robloxListings={robloxListings}
                    tftChibis={tftChibis}
                    onSelectGs={(item) => setSelectedGs(item)}
                    onSelectRoblox={(item) => setSelectedGs(item)}
                    onSelectTft={(chibi) => setSelectedTft(chibi)}
                    onContactCustom={openContact}
                  />
                </div>
              </div>
            ) : (
              <HomeBannerCarousel slides={homeSlides} />
            )}

            {/* Square App-Icon Game Service Cards (img2 style) */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base sm:text-lg font-bold text-white">
                  บริการทั้งหมดของร้าน
                </h2>
                <button
                  type="button"
                  onClick={() => openContact('สวัสดีครับ สอบถามรายละเอียดสินค้าจากหน้าเว็บ REXIZSHOP ครับ')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-bold text-cyan-300 hover:bg-cyan-500/20 transition"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  ทักแชทสอบถาม
                </button>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-5">
                {[
                  {
                    id: 'golden_spatula',
                    to: '/golden-spatula',
                    icon: GS_ICON_URL,
                    name: 'บริการขายไอดีเกม Golden Spatula',
                  },
                  {
                    id: 'tft',
                    to: '/tft',
                    icon: TFT_ICON_URL,
                    name: 'บริการขายไอดีเกม TFT',
                  },
                  {
                    id: 'roblox',
                    to: '/roblox',
                    icon: ROBLOX_ICON_URL,
                    name: 'Roblox บริการขายไอดี,เติมโรบัค,กดเกมพาส',
                    badge: '3 บริการ',
                  },
                ].map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => navigate(g.to)}
                    className="group flex flex-col items-center text-center gap-2.5 rounded-2xl p-2 sm:p-3 transition hover:bg-slate-900/70"
                  >
                    <div className="relative aspect-square w-full max-w-[168px] overflow-hidden rounded-[22px] sm:rounded-[26px] border border-slate-700/80 bg-[#0b1120] shadow-lg transition-all duration-200 group-hover:-translate-y-1 group-hover:border-cyan-400/70 group-hover:shadow-cyan-500/20">
                      <img
                        src={g.icon}
                        alt={g.name}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      {g.badge && (
                        <span className="absolute bottom-2 right-2 rounded-full bg-emerald-400 px-2 py-0.5 text-[10px] font-extrabold text-slate-950 shadow">
                          {g.badge}
                        </span>
                      )}
                    </div>
                    <span className="font-display text-xs sm:text-sm font-bold leading-snug text-slate-100 group-hover:text-cyan-300 transition-colors line-clamp-2 max-w-[180px]">
                      {g.name}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* ================= RECOMMENDED ITEMS (4 SECTIONS ON HOME) ================= */}
            {(() => {
              let rec = {
                show_gs: true,
                show_tft: true,
                show_roblox: true,
                show_robux: true,
                gs_codes: [],
                tft_ids: [],
                roblox_codes: [],
              };
              try {
                const parsed = JSON.parse(settings?.recommended_items_json || '{}');
                rec = {
                  show_gs: parsed.show_gs !== false,
                  show_tft: parsed.show_tft !== false,
                  show_roblox: parsed.show_roblox !== false,
                  show_robux: parsed.show_robux !== false,
                  gs_codes: Array.isArray(parsed.gs_codes) ? parsed.gs_codes : [],
                  tft_ids: Array.isArray(parsed.tft_ids) ? parsed.tft_ids : [],
                  roblox_codes: Array.isArray(parsed.roblox_codes) ? parsed.roblox_codes : [],
                };
              } catch {
                // ignore
              }
              const rCfg = parseRobloxConfig(settings?.roblox_config_json);
              const groupRate = Number(rCfg.group_rate) || 5;
              const rplusRate = Number(rCfg.rplus_rate) || 4.5;

              const pickGs = () => {
                const avail = gsListings.filter((l) => l.status === 'available');
                if (rec.gs_codes.length > 0) {
                  const want = new Set(rec.gs_codes.map((c) => String(c).toUpperCase().trim()));
                  const matched = gsListings.filter((l) => want.has(String(l.code || '').toUpperCase()));
                  if (matched.length > 0) return matched.slice(0, 4);
                }
                return (avail.length > 0 ? avail : gsListings).slice(0, 4);
              };

              const pickTft = () => {
                const inStock = tftChibis.filter((c) => c.in_stock && Number(c.stock_count || 0) > 0);
                const pool = inStock.length > 0 ? inStock : tftChibis;
                const byPriceDesc = (a, b) => Number(b.price_cash || 0) - Number(a.price_cash || 0);

                // Keep selected recommended TFT items that are STILL in stock
                const picked = [];
                const pickedIds = new Set();
                if (rec.tft_ids.length > 0) {
                  const want = new Set(rec.tft_ids.map((v) => String(v).toLowerCase().trim()));
                  for (const c of pool) {
                    if (
                      want.has(String(c.id).toLowerCase()) ||
                      want.has(String(c.name).toLowerCase())
                    ) {
                      picked.push(c);
                      pickedIds.add(c.id);
                    }
                  }
                }

                // If fewer than 4 (e.g. old picked item sold out), fill from remaining in-stock items (highest price first, random within same price tier)
                if (picked.length < 4) {
                  const remaining = pool.filter((c) => !pickedIds.has(c.id));
                  // Deterministic daily-shuffled tie-breaker so items don't jump on every keystroke, while rotating when stock changes
                  const daySeed = Math.floor(Date.now() / (1000 * 60 * 10));
                  const hashScore = (str) => {
                    let h = daySeed;
                    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
                    return h;
                  };
                  remaining.sort((a, b) => {
                    const diff = Number(b.price_cash || 0) - Number(a.price_cash || 0);
                    if (diff !== 0) return diff;
                    return hashScore(String(a.id)) - hashScore(String(b.id));
                  });
                  for (const c of remaining) {
                    if (picked.length >= 4) break;
                    picked.push(c);
                  }
                }

                // Always display the most expensive TFT item first
                return picked.slice(0, 4).sort(byPriceDesc);
              };

              const pickRoblox = () => {
                const avail = robloxListings.filter((l) => l.status === 'available');
                if (rec.roblox_codes.length > 0) {
                  const want = new Set(rec.roblox_codes.map((c) => String(c).toUpperCase().trim()));
                  const matched = robloxListings.filter((l) => want.has(String(l.code || '').toUpperCase()));
                  if (matched.length > 0) return matched.slice(0, 4);
                }
                return (avail.length > 0 ? avail : robloxListings).slice(0, 4);
              };

              const recGs = pickGs();
              const recTft = pickTft();
              const recRoblox = pickRoblox();
              const robuxCards = [
                {
                  title: 'ลิงค์และเรทเติมโรกลุ่ม (Group)',
                  sub: `เรท 1 บาท = ${groupRate} R$ • เข้ากลุ่มครบ 14 วัน`,
                  badge: 'แบบกลุ่ม',
                  to: '/roblox/topup',
                },
                {
                  title: 'เรทเติมโรพลัส (R+)',
                  sub: `เรท 1 บาท = ${rplusRate} R$`,
                  badge: 'ส่งพลัส R+',
                  to: '/roblox/topup',
                },
                {
                  title: `กดเกมพาส Roblox`,
                  sub: `เรทหาร ${Number(rCfg.gamepass_rate) || 5} • เลือกแมพหรือคำนวณเองได้`,
                  badge: 'Gift Gamepass',
                  to: '/roblox/gamepass',
                },
                {
                  title: 'ดูเพิ่มเติม →',
                  sub: 'ดูเรทเติมโรบัค คำนวณราคา และบริการ Roblox ทั้งหมด',
                  badge: 'See More',
                  to: '/roblox/topup',
                  isSeeMore: true,
                },
              ];

              return (
                <div className="space-y-8 pt-2">
                  {/* 1. Recommended Golden Spatula */}
                  {rec.show_gs && recGs.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <img src={GS_ICON_URL} alt="" className="h-6 w-6 rounded-lg object-cover" />
                          <h3 className="font-display text-base sm:text-lg font-bold text-white">
                            สินค้าแนะนำ — ไอดีเกม Golden Spatula
                          </h3>
                        </div>
                        <Link
                          to="/golden-spatula"
                          className="text-xs font-bold text-cyan-400 hover:text-cyan-300"
                        >
                          ดูทั้งหมด →
                        </Link>
                      </div>
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
                        {recGs.map((listing) => (
                          <GsListingCard
                            key={listing.id}
                            listing={listing}
                            minInstallmentPrice={minInstallmentPrice}
                            onSelect={setSelectedGs}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 2. Recommended TFT */}
                  {rec.show_tft && recTft.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <img src={TFT_ICON_URL} alt="" className="h-6 w-6 rounded-lg object-cover" />
                          <h3 className="font-display text-base sm:text-lg font-bold text-white">
                            สินค้าแนะนำ — ไอดีเกม TFT
                          </h3>
                        </div>
                        <Link
                          to="/tft"
                          className="text-xs font-bold text-cyan-400 hover:text-cyan-300"
                        >
                          ดูทั้งหมด →
                        </Link>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
                        {recTft.map((chibi) => (
                          <TftChibiCard key={chibi.id} chibi={chibi} onSelect={setSelectedTft} />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 3. Recommended Roblox Accounts */}
                  {rec.show_roblox && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <img src={ROBLOX_ICON_URL} alt="" className="h-6 w-6 rounded-lg object-cover" />
                        <h3 className="font-display text-base sm:text-lg font-bold text-white">
                          สินค้าแนะนำ — ไอดีเกม Roblox แมพต่างๆ
                        </h3>
                      </div>
                      <Link
                        to="/roblox/accounts"
                        className="text-xs font-bold text-cyan-400 hover:text-cyan-300"
                      >
                        ดูทั้งหมด →
                      </Link>
                    </div>
                    {recRoblox.length > 0 ? (
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
                        {recRoblox.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setSelectedGs(item)}
                            className="group flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-[#0e1526] text-left transition hover:-translate-y-1 hover:border-cyan-400/70"
                          >
                            <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#070b13]">
                              {item.images?.[0] ? (
                                <img
                                  src={item.images[0]}
                                  alt={item.title}
                                  className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-slate-600">
                                  <Gamepad2 className="h-8 w-8" />
                                </div>
                              )}
                              <span className="absolute left-2 top-2 rounded-md bg-black/80 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                                {item.code}
                              </span>
                            </div>
                            <div className="p-3 space-y-1">
                              {item.rank_label && (
                                <span className="inline-block rounded bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-bold text-cyan-300">
                                  {item.rank_label}
                                </span>
                              )}
                              <div className="line-clamp-1 font-display text-xs sm:text-sm font-bold text-white">
                                {item.title}
                              </div>
                              <div className="font-display text-sm font-extrabold text-emerald-300">
                                {formatBaht(item.price_cash)}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <Link
                        to="/roblox/accounts"
                        className="flex items-center justify-between rounded-2xl border border-slate-800 bg-[#0e1526] px-5 py-4 hover:border-cyan-500/50 transition"
                      >
                        <div className="flex items-center gap-3">
                          <img src="/map-bloxfruits.jpg" alt="" className="h-10 w-10 rounded-xl object-cover" />
                          <img src="/map-kinglegacy.jpg" alt="" className="h-10 w-10 rounded-xl object-cover" />
                          <div>
                            <div className="font-display text-sm font-bold text-white">
                              เลือกดูไอดีเกม Roblox ตามแมพ (Blox Fruits, King Legacy ฯลฯ)
                            </div>
                            <div className="text-xs text-slate-400">
                              คลิกเพื่อเลือกแมพหรือสอบถามแอดมินได้เลยครับ
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-bold text-cyan-400 shrink-0">เข้าดู →</span>
                      </Link>
                    )}
                  </div>
                  )}

                  {/* 4. Recommended Robux Topup */}
                  {rec.show_robux && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <img src={ROBUX_ICON_URL} alt="" className="h-6 w-6 rounded-full object-contain" />
                        <h3 className="font-display text-base sm:text-lg font-bold text-white">
                          สินค้าแนะนำ — เติมโรบัค &amp; กดเกมพาส (ไม่อัตโนมัติ)
                        </h3>
                      </div>
                      <Link
                        to="/roblox/topup"
                        className="text-xs font-bold text-cyan-400 hover:text-cyan-300"
                      >
                        ดูทั้งหมด →
                      </Link>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      {robuxCards.map((rc, idx) => (
                        <Link
                          key={idx}
                          to={rc.to}
                          className="group flex flex-col justify-between gap-3 rounded-2xl border border-slate-800 bg-[#0e1526] p-4 transition hover:-translate-y-1 hover:border-emerald-400/60"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <img
                              src={ROBUX_ICON_URL}
                              alt="Robux"
                              className="h-10 w-10 object-contain"
                            />
                            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300 border border-emerald-500/30">
                              {rc.badge}
                            </span>
                          </div>
                          <div>
                            <div className="font-display text-sm font-bold text-white group-hover:text-emerald-300 transition">
                              {rc.title}
                            </div>
                            <div className="mt-0.5 text-xs text-slate-400">{rc.sub}</div>
                          </div>
                        </Link>
                      ))}
                    </div>
                  </div>
                  )}
                </div>
              );
            })()}

            {/* ================= RECENT SALES ON HOME ================= */}
            <RecentSalesSection />
          </section>
          );
        })()}

        {/* ================= GOLDEN SPATULA SECTION (ONLY ON /products OR /golden-spatula) ================= */}
        {((pageMode === 'products' && activeTab === 'all') || activeTab === 'golden_spatula') && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <img
                  src={GS_ICON_URL}
                  alt="Golden Spatula"
                  className="h-6 w-6 rounded-lg object-cover border border-amber-400/40"
                />
                <h2 className="font-display text-xl font-bold text-white">
                  ไอดีเกม Golden Spatula
                </h2>
                <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs font-semibold text-slate-300">
                  {filteredAndSortedGs.length} รายการ
                </span>
                {settings?.contract_site_url && (
                  <a
                    href={settings.contract_site_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-400/15 px-3 py-1.5 font-display text-xs font-bold text-amber-300 transition hover:bg-amber-400/25 hover:border-amber-300"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    ตัวอย่างสัญญาผ่อน
                  </a>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
                {/* Search Bar placed directly in sort/filter toolbar */}
                <div className="relative flex-1 min-w-[200px] sm:w-64 md:w-72">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ค้นหารหัส (GS0065), จิบิ (Gwen), สนาม..."
                    className="w-full rounded-xl border border-slate-800 bg-slate-900 py-2 pl-8 pr-8 text-xs text-slate-100 placeholder-slate-500 outline-none transition hover:border-slate-700 focus:border-cyan-500"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                      aria-label="ล้างคำค้นหา"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="relative inline-flex items-center">
                  <ArrowUpDown className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-cyan-400" />
                  <select
                    value={gsSort}
                    onChange={(e) => setGsSort(e.target.value)}
                    aria-label="เรียงลำดับ"
                    className="rounded-xl border border-slate-800 bg-slate-900 py-2 pl-8 pr-3 text-xs font-semibold text-slate-200 outline-none transition hover:border-slate-700 focus:border-cyan-500"
                  >
                    <option value="newest">มาใหม่ล่าสุด (ID ใหม่ → เก่า)</option>
                    <option value="price_asc">ราคา: ต่ำ → สูง</option>
                    <option value="price_desc">ราคา: สูง → ต่ำ</option>
                    <option value="diamonds_desc">หินกาชา: มาก → น้อย</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => setShowFilters((s) => !s)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    showFilters || hasActiveGsFilters
                      ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-300'
                      : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  ตัวกรอง
                  {hasActiveGsFilters && (
                    <span className="h-2 w-2 rounded-full bg-cyan-400" />
                  )}
                </button>
                {hasActiveGsFilters && (
                  <button
                    type="button"
                    onClick={resetGsFilters}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900 px-2.5 py-2 text-xs text-slate-400 hover:text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    ล้าง
                  </button>
                )}
              </div>
            </div>

            {/* Search-only Tier Filter Strip (appears ONLY when searching to prevent confusion) */}
            {trimmedGsQuery && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-cyan-500/30 bg-cyan-500/5 px-3.5 py-2.5">
                <span className="text-[11px] font-semibold text-cyan-200">
                  กรองระดับของ &ldquo;{trimmedGsQuery}&rdquo; (เฉพาะผลการค้นหานี้):
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setGsSearchTier('')}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                      gsSearchTier === ''
                        ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                        : 'border-slate-700 bg-slate-900/90 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    ทุกระดับ ({baseFilteredGs.length})
                  </button>
                  {[
                    { val: 'Exalted', active: 'border-rose-400 bg-rose-500/20 text-rose-200' },
                    { val: 'Prestige', active: 'border-amber-400 bg-amber-500/20 text-amber-200' },
                    { val: 'Mythic', active: 'border-purple-400 bg-purple-500/20 text-purple-200' },
                    { val: 'Heroic', active: 'border-blue-400 bg-blue-500/20 text-blue-200' },
                    { val: 'Legendary', active: 'border-red-400 bg-red-500/20 text-red-200' },
                  ].map((opt) => {
                    const count = gsSearchTierCounts[opt.val] || 0;
                    const active = gsSearchTier === opt.val;
                    return (
                      <button
                        key={opt.val}
                        type="button"
                        onClick={() => setGsSearchTier(active ? '' : opt.val)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                          active
                            ? opt.active
                            : count > 0
                              ? 'border-slate-700 bg-slate-900/90 text-slate-300 hover:border-slate-500 hover:text-white'
                              : 'border-slate-800/80 bg-slate-950/60 text-slate-500 hover:text-slate-300'
                        }`}
                      >
                        <span>{opt.val}</span>
                        <span className="opacity-75">({count})</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Filter Drawer */}
            {showFilters && (
              <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#0d1424] p-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-400">
                      สถานะ
                    </label>
                    <select
                      value={gsStatus}
                      onChange={(e) => setGsStatus(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 outline-none focus:border-cyan-500"
                    >
                      <option value="">ทั้งหมด</option>
                      <option value="available">🟢 ว่าง</option>
                      <option value="reserved">🟡 กำลังผ่อน</option>
                      <option value="sold">🔴 ขายแล้ว</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-400">
                      งบสูงสุด (บาท)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={gsMaxPrice}
                      onChange={(e) => setGsMaxPrice(e.target.value)}
                      placeholder="เช่น 5000"
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 outline-none focus:border-cyan-500"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-400">
                      Mythic ขั้นต่ำ
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={gsMinMythic}
                      onChange={(e) => setGsMinMythic(e.target.value)}
                      placeholder="เช่น 5"
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 outline-none focus:border-cyan-500"
                    />
                  </div>

                  <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2 text-xs font-medium text-slate-200 self-end h-[34px]">
                    <input
                      type="checkbox"
                      checked={gsInstallmentOnly}
                      onChange={(e) => setGsInstallmentOnly(e.target.checked)}
                      className="accent-cyan-400"
                    />
                    ผ่อนได้เท่านั้น
                  </label>
                </div>

                {/* Multi-select Rarity Toggle Pills (click to select / click again to remove) */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 border-t border-slate-800/80 pt-3">
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-slate-400">
                      ระดับจิบิ (เลือกได้หลายระดับ • กดซ้ำเพื่อเอาออก)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { val: 'Prestige', label: 'มี Prestige', active: 'border-amber-400 bg-amber-500/20 text-amber-200' },
                        { val: 'Mythic', label: 'มี Mythic', active: 'border-purple-400 bg-purple-500/20 text-purple-200' },
                        { val: 'Heroic', label: 'มี Heroic', active: 'border-blue-400 bg-blue-500/20 text-blue-200' },
                        { val: 'Legendary', label: 'มี Legendary', active: 'border-red-400 bg-red-500/20 text-red-200' },
                      ].map((opt) => {
                        const on = gsChibiRarities.includes(opt.val);
                        return (
                          <button
                            key={opt.val}
                            type="button"
                            onClick={() => toggleRarity(setGsChibiRarities, opt.val)}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                              on
                                ? opt.active
                                : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {opt.label}
                            {on && <X className="h-3 w-3" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-slate-400">
                      ระดับสนาม (เลือกได้หลายระดับ • กดซ้ำเพื่อเอาออก)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { val: 'Mythic', label: 'มีสนาม Mythic', active: 'border-purple-400 bg-purple-500/20 text-purple-200' },
                        { val: 'Heroic', label: 'มีสนาม Heroic', active: 'border-blue-400 bg-blue-500/20 text-blue-200' },
                        { val: 'Legendary', label: 'มีสนาม Legendary', active: 'border-red-400 bg-red-500/20 text-red-200' },
                      ].map((opt) => {
                        const on = gsArenaRarities.includes(opt.val);
                        return (
                          <button
                            key={opt.val}
                            type="button"
                            onClick={() => toggleRarity(setGsArenaRarities, opt.val)}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                              on
                                ? opt.active
                                : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {opt.label}
                            {on && <X className="h-3 w-3" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {gsLoading ? (
              <div className="flex items-center justify-center py-16 text-slate-400">
                <Loader2 className="h-6 w-6 animate-spin text-cyan-400" />
              </div>
            ) : filteredAndSortedGs.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
                {[...filteredAndSortedGs]
                  .sort((a, b) => {
                    const af =
                      a.status === 'available' &&
                      isItemInFlashSale(settings?.flash_sale_json, 'golden_spatula', a.code)
                        ? 1
                        : 0;
                    const bf =
                      b.status === 'available' &&
                      isItemInFlashSale(settings?.flash_sale_json, 'golden_spatula', b.code)
                        ? 1
                        : 0;
                    return bf - af;
                  })
                  .map((item) => {
                    const isFs =
                      item.status === 'available' &&
                      isItemInFlashSale(settings?.flash_sale_json, 'golden_spatula', item.code);
                    const gsFlashPrice =
                      item.status === 'sold'
                        ? getFlashSaleEntryPrice(
                            settings?.flash_sale_json,
                            'golden_spatula',
                            item.code
                          )
                        : getFlashSaleDisplayPrice(
                            settings?.flash_sale_json,
                            'golden_spatula',
                            item.code
                          );
                    return (
                      <div key={item.id} className="relative h-full">
                        {isFs && (
                          <span className="pointer-events-none absolute -top-2 left-2 z-20 inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-rose-500 to-amber-500 px-2.5 py-0.5 text-[10px] font-black text-white shadow-lg shadow-rose-500/30">
                            ⚡ FLASH SALE
                          </span>
                        )}
                        <GsListingCard
                          listing={item}
                          minInstallmentPrice={minInstallmentPrice}
                          flashSalePrice={gsFlashPrice}
                          onSelect={handleOpenGsDetail}
                        />
                      </div>
                    );
                  })}
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-800/80 bg-[#0d1424]/70 py-14 text-center text-sm text-slate-400">
                {searchQuery || hasActiveGsFilters
                  ? 'ไม่พบไอดี Golden Spatula ที่ตรงกับเงื่อนไขการค้นหา'
                  : 'ยังไม่มีรายการไอดี Golden Spatula ในระบบ (แอดมินสามารถเพิ่มได้ที่หน้า /admin)'}
              </div>
            )}
          </section>
        )}

        {/* ================= TFT MYTHIC CHIBI SECTION ================= */}
        {activeTab === 'tft' && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <Sparkles className="h-5 w-5 text-cyan-400" />
                <h2 className="font-display text-xl font-bold text-white">
                  ไอดีเกม TFT (Teamfight Tactics)
                </h2>
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-bold text-emerald-300 border border-emerald-500/30">
                  มีของ {tftStats.in_stock} / {tftStats.total} ตัว
                </span>
                <button
                  type="button"
                  onClick={() => setTftGuideOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-400/15 px-3 py-1.5 font-display text-xs font-bold text-amber-300 transition hover:bg-amber-400/25 hover:border-amber-300"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  ตัวอย่าง / วิธีใช้งาน
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <div className="relative flex-1 min-w-[180px] sm:w-56">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ค้นหาชื่อจิบิ (Jinx, Lux, Yasuo)..."
                    className="w-full rounded-xl border border-slate-800 bg-slate-900 py-2 pl-8 pr-8 text-xs text-slate-100 placeholder-slate-500 outline-none transition hover:border-slate-700 focus:border-cyan-500"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                      aria-label="ล้างคำค้นหา"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="relative inline-flex items-center">
                  <ArrowUpDown className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-cyan-400" />
                  <select
                    value={tftSort}
                    onChange={(e) => setTftSort(e.target.value)}
                    aria-label="เรียงลำดับ TFT"
                    className="rounded-xl border border-slate-800 bg-slate-900 py-2 pl-8 pr-3 text-xs font-semibold text-slate-200 outline-none transition hover:border-slate-700 focus:border-cyan-500"
                  >
                    <option value="default">เรียง: แนะนำ (มีของก่อน)</option>
                    <option value="price_asc">ราคา: ถูก → แพง</option>
                    <option value="price_desc">ราคา: แพง → ถูก</option>
                    <option value="stock_desc">สต็อก: มาก → น้อย</option>
                    <option value="stock_asc">สต็อก: น้อย → มาก</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => setTftShowAll((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                    tftShowAll
                      ? 'border-amber-400/50 bg-amber-400/15 text-amber-300'
                      : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  {tftShowAll ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" />
                      แสดงเฉพาะที่มีของ
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" />
                      ดูทั้งหมด ({tftStats.total})
                    </>
                  )}
                </button>
              </div>
            </div>

            {tftLoading ? (
              <div className="flex items-center justify-center py-14 text-slate-400">
                <Loader2 className="h-6 w-6 animate-spin text-cyan-400" />
              </div>
            ) : tftChibis.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
                {buildTftRandomVirtualItems(
                  settings?.flash_sale_json,
                  tftChibis,
                  Number(settings?.flash_sale_used_today || 0)
                ).map((vChibi) => (
                  <div key={vChibi.id} className="relative h-full">
                    <span className="pointer-events-none absolute -top-2 left-2 z-20 inline-flex items-center gap-0.5 rounded-full bg-gradient-to-r from-rose-500 to-amber-500 px-2 py-0.5 text-[9px] font-black text-white shadow-lg shadow-rose-500/30">
                      ⚡ FLASH SALE
                    </span>
                    <TftChibiCard
                      chibi={vChibi}
                      flashSaleConfigRaw={settings?.flash_sale_json}
                      onSelect={handleOpenTftDetail}
                    />
                  </div>
                ))}
                {[...tftChibis]
                  .sort((a, b) => {
                    const af = isItemInFlashSale(settings?.flash_sale_json, 'tft', a.id) ? 1 : 0;
                    const bf = isItemInFlashSale(settings?.flash_sale_json, 'tft', b.id) ? 1 : 0;
                    if (af !== bf) return bf - af;

                    const stockA = Number(a.stock_count) || 0;
                    const stockB = Number(b.stock_count) || 0;
                    const inA = stockA > 0 ? 1 : 0;
                    const inB = stockB > 0 ? 1 : 0;
                    if (inA !== inB) return inB - inA;

                    const effPriceA =
                      getFlashSaleDisplayPrice(settings?.flash_sale_json, 'tft', a.id) ??
                      (Number(a.price_cash) || 0);
                    const effPriceB =
                      getFlashSaleDisplayPrice(settings?.flash_sale_json, 'tft', b.id) ??
                      (Number(b.price_cash) || 0);

                    if (tftSort === 'price_asc' && effPriceA !== effPriceB) return effPriceA - effPriceB;
                    if (tftSort === 'price_desc' && effPriceA !== effPriceB) return effPriceB - effPriceA;
                    if (tftSort === 'stock_desc' && stockA !== stockB) return stockB - stockA;
                    if (tftSort === 'stock_asc' && stockA !== stockB) return stockA - stockB;

                    if (stockA !== stockB) return stockB - stockA;
                    return String(a.name || '').localeCompare(String(b.name || ''));
                  })
                  .map((chibi) => {
                    const isFs = isItemInFlashSale(settings?.flash_sale_json, 'tft', chibi.id);
                    return (
                      <div key={chibi.id} className="relative h-full">
                        {isFs && (
                          <span className="pointer-events-none absolute -top-2 left-2 z-20 inline-flex items-center gap-0.5 rounded-full bg-gradient-to-r from-rose-500 to-amber-500 px-2 py-0.5 text-[9px] font-black text-white shadow-lg shadow-rose-500/30">
                            ⚡ FLASH SALE
                          </span>
                        )}
                        <TftChibiCard
                          chibi={chibi}
                          flashSalePrice={getFlashSaleDisplayPrice(
                            settings?.flash_sale_json,
                            'tft',
                            chibi.id
                          )}
                          onSelect={handleOpenTftDetail}
                        />
                      </div>
                    );
                  })}
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-800/80 bg-[#0d1424]/70 py-12 text-center space-y-2">
                <p className="text-sm text-slate-400">
                  {tftStats.total === 0
                    ? 'ยังไม่ได้ซิงค์รายการ Mythic Chibi จาก Riot (กดซิงค์ในหน้า /admin → TFT Sync)'
                    : searchQuery
                      ? 'ไม่พบ Mythic Chibi ที่ค้นหา'
                      : 'ยังไม่มี Mythic Chibi ที่มีของในสต็อกขณะนี้'}
                </p>
                {tftStats.total > 0 && !tftShowAll && !searchQuery && (
                  <button
                    type="button"
                    onClick={() => setTftShowAll(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-4 py-2 text-xs font-semibold text-cyan-300 hover:bg-slate-700"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    กดดูรายชื่อ Mythic Chibi ทั้งหมด ({tftStats.total} ตัว)
                  </button>
                )}
              </div>
            )}
          </section>
        )}
        {/* ================= ROBLOX SECTION ================= */}
        {activeTab === 'roblox' && (
          <RobloxSection
            settings={settings}
            initialService={initialRobloxService}
            robloxListings={[...robloxListings].sort((a, b) => {
              const af = isItemInFlashSale(settings?.flash_sale_json, 'roblox', a.code) ? 1 : 0;
              const bf = isItemInFlashSale(settings?.flash_sale_json, 'roblox', b.code) ? 1 : 0;
              return bf - af;
            })}
            loadingListings={robloxLoading}
            onSelectListing={handleOpenGsDetail}
            onContact={openContact}
            user={user}
            onOpenAuth={(mode = 'login') => {
              setAuthModalMode(mode);
              setAuthModalOpen(true);
            }}
            onOpenWallet={() => {
              setWalletTab('topup');
              setWalletOpen(true);
            }}
            onRefreshUser={loadUserSession}
          />
        )}

        {/* ================= FAQ SECTION ================= */}
        {(() => {
          let faqs = [];
          try {
            faqs = JSON.parse(settings?.faq_items_json || '[]');
          } catch {
            faqs = [];
          }
          if (!Array.isArray(faqs) || faqs.length === 0) return null;
          return (
            <section className="pt-4 space-y-4">
              <div className="flex items-center gap-2.5">
                <HelpCircle className="h-5 w-5 text-cyan-400" />
                <h2 className="font-display text-xl font-bold text-white">
                  คำถามที่พบบ่อย (FAQ)
                </h2>
              </div>

              <div className="space-y-2.5">
                {faqs.map((item, idx) => {
                  const isOpen = openFaqIdx === idx;
                  return (
                    <div
                      key={idx}
                      className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0e1526] transition hover:border-slate-700"
                    >
                      <button
                        type="button"
                        onClick={() => setOpenFaqIdx(isOpen ? -1 : idx)}
                        className="flex w-full items-center justify-between gap-3 px-4 sm:px-5 py-4 text-left"
                      >
                        <span className="font-display text-sm sm:text-base font-bold text-white">
                          {item.q}
                        </span>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-cyan-400 transition-transform duration-200 ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      {isOpen && (
                        <div className="border-t border-slate-800/80 bg-[#0a101d] px-4 sm:px-5 py-3.5 text-xs sm:text-sm leading-relaxed text-slate-300 whitespace-pre-wrap">
                          {item.a}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })()}
      </main>

      {/* Footer */}
      <footer className="mt-12 border-t border-slate-800/80 bg-[#060911] py-6">
        <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-3 px-4 sm:px-6 text-xs text-slate-500">
          <div>
            © {new Date().getFullYear()} {settings?.shop_name || 'REXIZSHOP'} — All Rights Reserved.
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            <Link to="/tos" className="text-slate-400 hover:text-cyan-300 transition">
              ข้อกำหนดการใช้บริการ (ToS)
            </Link>
            <Link to="/privacy" className="text-slate-400 hover:text-cyan-300 transition">
              นโยบายความเป็นส่วนตัว (PDPA)
            </Link>
            <Link to="/refund" className="text-slate-400 hover:text-cyan-300 transition">
              นโยบายคืนเงิน
            </Link>
            <button
              type="button"
              onClick={() => openContact('สวัสดีครับ ต้องการติดต่อสอบถามร้าน REXIZSHOP ครับ')}
              className="text-cyan-400 hover:underline"
            >
              ติดต่อร้านค้า
            </button>
            {user?.role === 'admin' && (
              <Link to="/admin" className="inline-flex items-center gap-1 text-amber-300 hover:underline">
                <ShieldCheck className="h-3.5 w-3.5" />
                Admin
              </Link>
            )}
          </div>
        </div>
      </footer>

      {/* Modals */}
      <GsDetailModal
        listing={selectedGs}
        minInstallmentPrice={minInstallmentPrice}
        flashSaleConfigRaw={settings?.flash_sale_json || ''}
        onClose={() => {
          setSelectedGs(null);
          if (routeParams.code) {
            navigate(activeTab === 'roblox' ? '/roblox/accounts' : '/golden-spatula', { replace: true });
          }
        }}
        onContact={openContact}
      />
      <TftDetailModal
        chibi={selectedTft}
        user={user}
        customerInfoText={settings?.tft_customer_info_text || ''}
        flashSaleConfigRaw={settings?.flash_sale_json || ''}
        onClose={() => {
          setSelectedTft(null);
          if (routeParams.slug) {
            navigate('/tft', { replace: true });
          }
        }}
        onContact={openContact}
        onRequireAuth={() => {
          setSelectedTft(null);
          setAuthModalMode('login');
          setAuthModalOpen(true);
        }}
        onOpenGuide={() => setTftGuideOpen(true)}
        onPurchased={(res) => {
          if (typeof res?.remaining_points === 'number') {
            setUser((prev) => (prev ? { ...prev, points: res.remaining_points } : prev));
          }
          loadUserSession();
          fetchTft();
        }}
      />
      <TftGuideModal
        open={tftGuideOpen}
        onClose={() => setTftGuideOpen(false)}
        guideText={settings?.tft_guide_text || ''}
        youtubeUrl={settings?.tft_guide_youtube_url || ''}
      />
      <ContactModal
        open={contactOpen}
        onClose={() => setContactOpen(false)}
        summaryText={contactText}
        settings={settings}
      />
      <AuthModal
        open={authModalOpen}
        initialMode={authModalMode}
        turnstileSiteKey={settings?.turnstile_site_key || ''}
        onClose={() => setAuthModalOpen(false)}
        onAuthed={(u) => {
          setUser(u);
          loadUserSession();
        }}
      />
      <WalletModal
        open={walletOpen}
        initialTab={walletTab}
        onClose={() => setWalletOpen(false)}
        user={user}
        transactions={userTransactions}
        orders={userOrders}
      />
    </div>
  );
}
