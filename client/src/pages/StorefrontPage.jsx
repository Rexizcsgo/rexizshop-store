import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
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
} from 'lucide-react';
import { api } from '../api.js';
import Navbar, { GS_ICON_URL, TFT_ICON_URL, ROBLOX_ICON_URL } from '../components/Navbar.jsx';
import GsListingCard from '../components/GsListingCard.jsx';
import GsDetailModal from '../components/GsDetailModal.jsx';
import TftChibiCard from '../components/TftChibiCard.jsx';
import TftDetailModal from '../components/TftDetailModal.jsx';
import ContactModal from '../components/ContactModal.jsx';

export default function StorefrontPage() {
  const [settings, setSettings] = useState(null);
  const [activeTab, setActiveTab] = useState('all'); // all | golden_spatula | tft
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
  const [showFilters, setShowFilters] = useState(false);

  // TFT state
  const [tftChibis, setTftChibis] = useState([]);
  const [tftStats, setTftStats] = useState({ total: 0, in_stock: 0 });
  const [tftShowAll, setTftShowAll] = useState(false);
  const [tftLoading, setTftLoading] = useState(true);

  // Modals & FAQ
  const [selectedGs, setSelectedGs] = useState(null);
  const [selectedTft, setSelectedTft] = useState(null);
  const [contactText, setContactText] = useState('');
  const [contactOpen, setContactOpen] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState(0);

  useEffect(() => {
    api.getPublicSettings().then(setSettings).catch(() => {});
  }, []);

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

  useEffect(() => {
    const t = setTimeout(() => {
      fetchGs();
      fetchTft();
    }, 180);
    return () => clearTimeout(t);
  }, [fetchGs, fetchTft]);

  const openContact = (text) => {
    setSelectedGs(null);
    setSelectedTft(null);
    setContactText(text);
    setContactOpen(true);
  };

  const toggleRarity = (setter, value) => {
    setter((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));
  };

  const resetGsFilters = () => {
    setGsStatus('');
    setGsInstallmentOnly(false);
    setGsChibiRarities([]);
    setGsArenaRarities([]);
    setGsMinMythic('');
    setGsMaxPrice('');
  };

  const hasActiveGsFilters =
    Boolean(gsStatus) ||
    gsInstallmentOnly ||
    gsChibiRarities.length > 0 ||
    gsArenaRarities.length > 0 ||
    Boolean(gsMinMythic) ||
    Boolean(gsMaxPrice);

  const gsAvailableCount = gsListings.filter((l) => l.status === 'available').length;

  // Apply multi-select rarity filters + client-side sort mirror
  const filteredAndSortedGs = gsListings
    .filter((item) => {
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
        gsCount={gsAvailableCount}
        tftInStockCount={tftStats.in_stock}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-3 sm:px-6 py-5 space-y-8">
        {/* Announcement Strip */}
        {settings?.announcement && (
          <div className="flex items-center gap-2.5 rounded-xl border border-cyan-500/25 bg-cyan-500/10 px-4 py-2.5 text-xs sm:text-sm text-cyan-100">
            <Megaphone className="h-4 w-4 shrink-0 text-cyan-400" />
            <span>{settings.announcement}</span>
          </div>
        )}

        {/* Hero + Game Category Cards (on "All" tab when not searching) */}
        {activeTab === 'all' && !searchQuery && (
          <section className="space-y-4">
            <div className="relative overflow-hidden rounded-3xl border border-slate-800 bg-gradient-to-br from-[#0f172a] via-[#0c1428] to-[#111827] p-6 sm:p-8 shadow-xl">
              <div className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-cyan-500/15 blur-3xl" />
              <div className="pointer-events-none absolute -bottom-16 left-1/3 h-48 w-48 rounded-full bg-amber-500/10 blur-3xl" />

              <div className="relative flex flex-col md:flex-row md:items-center md:justify-between gap-6">
                <div className="space-y-2 max-w-2xl">
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-xs font-bold text-amber-300">
                    <Sparkles className="h-3.5 w-3.5" />
                    ติดต่อซื้อตรงกับร้าน
                  </div>
                  <h1 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
                    {settings?.shop_name || 'REXIZSHOP'}
                  </h1>
                  <p className="text-sm sm:text-base text-slate-300">
                    {settings?.shop_tagline ||
                      'จำหน่ายสินค้าไอดีเกม/เกมพาส/เติมโรบัค เกมต่างๆแมพต่างๆ ราคาถูก ปลอดภัย 100%'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => openContact('สวัสดีครับ สอบถามรายละเอียดไอดีจากหน้าเว็บ REXIZSHOP ครับ')}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 to-blue-600 px-6 py-3.5 font-display text-sm font-bold text-white shadow-lg shadow-cyan-500/25 hover:brightness-110 transition"
                >
                  <MessageCircle className="h-5 w-5" />
                  ทักแชทสอบถาม
                </button>
              </div>
            </div>

            {/* 3 Game Category Cards (Golden Spatula active; TFT & Roblox showcase/coming soon) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <button
                type="button"
                onClick={() => setActiveTab('golden_spatula')}
                className="group relative overflow-hidden rounded-2xl border border-amber-500/30 bg-[#0e1526] p-4 sm:p-5 text-left transition hover:border-amber-400/70 hover:bg-[#111a30]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={GS_ICON_URL}
                      alt="Golden Spatula"
                      className="h-12 w-12 shrink-0 rounded-2xl object-cover border border-amber-400/40 shadow-md"
                    />
                    <div className="min-w-0">
                      <div className="font-display text-base font-bold text-white group-hover:text-amber-300 transition truncate">
                        Golden Spatula
                      </div>
                      <div className="text-[11px] text-slate-400 line-clamp-1">
                        ไอดีพร้อมภาพสรุป • ค้นหาชื่อจิบิได้
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-xl bg-amber-400/15 px-2.5 py-1 font-display text-xs font-bold text-amber-300 border border-amber-400/30">
                    เหลือ {gsAvailableCount} ไอดี
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('tft')}
                className="group relative overflow-hidden rounded-2xl border border-cyan-500/30 bg-[#0e1526] p-4 sm:p-5 text-left transition hover:border-cyan-400/70 hover:bg-[#111a30]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={TFT_ICON_URL}
                      alt="Teamfight Tactics"
                      className="h-12 w-12 shrink-0 rounded-2xl object-cover border border-cyan-400/40 bg-white shadow-md"
                    />
                    <div className="min-w-0">
                      <div className="font-display text-base font-bold text-white group-hover:text-cyan-300 transition truncate">
                        Teamfight Tactics
                      </div>
                      <div className="text-[11px] text-slate-400 line-clamp-1">
                        เช็กสต็อกจิบิ Mythic อัปเดตตรงจากชีต
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-xl bg-cyan-500/15 px-2.5 py-1 font-display text-xs font-bold text-cyan-300 border border-cyan-500/30">
                    {tftStats.in_stock} มีของ
                  </span>
                </div>
              </button>

              <div
                aria-disabled="true"
                className="relative overflow-hidden rounded-2xl border border-slate-800/80 bg-[#0b111e]/80 p-4 sm:p-5 text-left opacity-65 cursor-not-allowed select-none"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={ROBLOX_ICON_URL}
                      alt="Roblox"
                      className="h-12 w-12 shrink-0 rounded-2xl object-cover border border-slate-700"
                    />
                    <div className="min-w-0">
                      <div className="font-display text-base font-bold text-slate-300 truncate">
                        Roblox
                      </div>
                      <div className="text-[11px] text-slate-500 line-clamp-1">
                        ไอดี / ไอเทม / เติมเกม
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-xl bg-slate-800 px-2.5 py-1 font-display text-[11px] font-semibold text-slate-400 border border-slate-700">
                    เร็วๆ นี้
                  </span>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* ================= GOLDEN SPATULA SECTION ================= */}
        {(activeTab === 'all' || activeTab === 'golden_spatula') && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <img
                  src={GS_ICON_URL}
                  alt="Golden Spatula"
                  className="h-6 w-6 rounded-lg object-cover border border-amber-400/40"
                />
                <h2 className="font-display text-xl font-bold text-white">
                  Golden Spatula Accounts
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
                {filteredAndSortedGs.map((item) => (
                  <GsListingCard
                    key={item.id}
                    listing={item}
                    minInstallmentPrice={minInstallmentPrice}
                    onSelect={setSelectedGs}
                  />
                ))}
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
              <div className="flex items-center gap-2.5">
                <Sparkles className="h-5 w-5 text-cyan-400" />
                <h2 className="font-display text-xl font-bold text-white">
                  Teamfight Tactics (TFT)
                </h2>
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-bold text-emerald-300 border border-emerald-500/30">
                  มีของ {tftStats.in_stock} / {tftStats.total} ตัว
                </span>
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
                {tftChibis.map((chibi) => (
                  <TftChibiCard key={chibi.id} chibi={chibi} onSelect={setSelectedTft} />
                ))}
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
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => openContact('สวัสดีครับ ต้องการติดต่อสอบถามร้าน REXIZSHOP ครับ')}
              className="text-cyan-400 hover:underline"
            >
              ติดต่อร้านค้า
            </button>
            <Link to="/admin" className="inline-flex items-center gap-1 hover:text-slate-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Admin
            </Link>
          </div>
        </div>
      </footer>

      {/* Modals */}
      <GsDetailModal
        listing={selectedGs}
        minInstallmentPrice={minInstallmentPrice}
        onClose={() => setSelectedGs(null)}
        onContact={openContact}
      />
      <TftDetailModal
        chibi={selectedTft}
        onClose={() => setSelectedTft(null)}
        onContact={openContact}
      />
      <ContactModal
        open={contactOpen}
        onClose={() => setContactOpen(false)}
        summaryText={contactText}
        settings={settings}
      />
    </div>
  );
}
