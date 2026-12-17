import { useEffect, useRef, useState } from 'react';
import {
  Layers,
  ShieldCheck,
  LogIn,
  Wallet,
  LogOut,
  ChevronDown,
  Clock,
  ShoppingBag,
  PlusCircle,
  Menu,
  X,
} from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

export const GS_ICON_URL = '/gs-icon.png';
export const TFT_ICON_URL = '/tft-icon.jpg';
export const ROBLOX_ICON_URL = '/roblox-icon.png';
export const ROBUX_ICON_URL = '/robux-icon.png';

export default function Navbar({
  shopName = 'REXIZSHOP',
  activeTab,
  onTabChange,
  showGameTabs = false,
  gsCount = 0,
  tftInStockCount = 0,
  user = null,
  onOpenAuth,
  onLogoutUser,
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [productsMenuOpen, setProductsMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileProductsOpen, setMobileProductsOpen] = useState(true);
  const menuRef = useRef(null);
  const productsRef = useRef(null);

  useEffect(() => {
    const onDocClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
      if (productsRef.current && !productsRef.current.contains(e.target)) {
        setProductsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    setMobileNavOpen(false);
    setProductsMenuOpen(false);
  }, [location.pathname, location.search]);

  const tabs = [
    { id: 'all', label: 'ทั้งหมด', icon: Layers, disabled: false },
    {
      id: 'golden_spatula',
      label: 'Golden Spatula',
      imgIcon: GS_ICON_URL,
      badge: gsCount,
      disabled: false,
    },
    {
      id: 'tft',
      label: 'Teamfight Tactics',
      imgIcon: TFT_ICON_URL,
      badge: tftInStockCount,
      disabled: false,
    },
    {
      id: 'roblox',
      label: 'Roblox',
      imgIcon: ROBLOX_ICON_URL,
      disabled: false,
    },
  ];

  const navLinks = [
    { id: 'home', label: 'หน้าแรก', to: '/' },
    { id: 'products', label: 'สินค้าทั้งหมด', to: '/products', hasDropdown: true },
    { id: 'events', label: 'กิจกรรม', to: '/events' },
    { id: 'articles', label: 'บทความ', to: '/articles' },
    { id: 'how-to-buy', label: 'วิธีการสั่งซื้อ', to: '/how-to-buy' },
  ];

  const isNavActive = (item) => {
    if (item.to === '/') return location.pathname === '/';
    if (item.id === 'products') {
      return [
        '/products',
        '/golden-spatula',
        '/gs',
        '/tft',
        '/roblox',
        '/topup',
        '/rb-topup',
        '/rb-gamepass',
        '/rb-accounts',
      ].some((p) => location.pathname === p || location.pathname.startsWith(`${p}/`));
    }
    return location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
  };

  const GAME_ROUTE_MAP = {
    all: '/products',
    golden_spatula: '/golden-spatula',
    tft: '/tft',
    roblox: '/roblox',
  };

  const handleSelectGame = (gameId) => {
    setProductsMenuOpen(false);
    setMobileNavOpen(false);
    const targetPath = GAME_ROUTE_MAP[gameId] || '/products';
    onTabChange?.(gameId);
    navigate(targetPath);
  };

  const isAdminUser = user?.role === 'admin';

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#080c14]/95 backdrop-blur-xl">
      <div className="mx-auto max-w-7xl px-3 sm:px-6">
        {/* Top Row: Brand + 5 Main Nav Links + User Controls */}
        <div className="flex items-center justify-between gap-3 py-3">
          <div className="flex items-center gap-6 min-w-0">
            <Link
              to="/"
              onClick={() => onTabChange?.('all')}
              className="flex shrink-0 items-center gap-2.5 text-left group"
            >
              <img
                src="/rexizshop-logo.png"
                alt={shopName}
                className="h-9 w-9 sm:h-10 sm:w-10 object-contain drop-shadow-[0_0_10px_rgba(245,158,11,0.35)] transition-transform duration-200 group-hover:scale-105"
              />
              <span className="font-display text-base sm:text-lg font-extrabold tracking-wide text-white group-hover:text-amber-300 transition-colors">
                {shopName}
              </span>
            </Link>

            {/* Desktop Main Navigation Links */}
            <nav className="hidden md:flex items-center gap-1 lg:gap-2">
              {navLinks.map((item) => {
                const active = isNavActive(item);
                if (item.hasDropdown) {
                  return (
                    <div
                      key={item.id}
                      ref={productsRef}
                      className="relative"
                      onMouseEnter={() => setProductsMenuOpen(true)}
                      onMouseLeave={() => setProductsMenuOpen(false)}
                    >
                      <Link
                        to={item.to}
                        onClick={() => onTabChange?.('all')}
                        className={`relative inline-flex items-center gap-1 px-3 py-2 font-display text-sm font-bold transition-colors ${
                          active ? 'text-white' : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        <span>{item.label}</span>
                        <ChevronDown
                          className={`h-3.5 w-3.5 transition-transform ${
                            productsMenuOpen ? 'rotate-180 text-cyan-400' : 'text-slate-400'
                          }`}
                        />
                        {active && (
                          <span className="absolute inset-x-2 -bottom-0.5 h-0.5 rounded-full bg-gradient-to-r from-cyan-400 to-amber-300" />
                        )}
                      </Link>

                      {productsMenuOpen && (
                        <div className="absolute left-0 top-full pt-1.5 w-60 z-50">
                          <div className="overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0d1424] p-1.5 shadow-2xl shadow-black/70 space-y-0.5">
                            {tabs.map((tab) => {
                              const Icon = tab.icon;
                              return (
                                <button
                                  key={tab.id}
                                  type="button"
                                  disabled={tab.disabled}
                                  onClick={() => !tab.disabled && handleSelectGame(tab.id)}
                                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                                    tab.disabled
                                      ? 'cursor-not-allowed text-slate-500 opacity-65'
                                      : 'text-slate-200 hover:bg-slate-800/80 hover:text-cyan-300'
                                  }`}
                                >
                                  <span className="flex items-center gap-2.5">
                                    {tab.imgIcon ? (
                                      <img
                                        src={tab.imgIcon}
                                        alt=""
                                        className="h-5 w-5 rounded-md object-cover"
                                      />
                                    ) : (
                                      Icon && <Icon className="h-4 w-4 text-cyan-400" />
                                    )}
                                    <span>{tab.label}</span>
                                  </span>
                                  {typeof tab.badge === 'number' && tab.badge > 0 && (
                                    <span className="rounded-full bg-cyan-500/20 px-2 py-0.5 text-[10px] font-bold text-cyan-300">
                                      {tab.badge}
                                    </span>
                                  )}
                                  {tab.soon && (
                                    <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-400">
                                      เร็วๆ นี้
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                }

                return (
                  <Link
                    key={item.id}
                    to={item.to}
                    onClick={() => item.to === '/' && onTabChange?.('all')}
                    className={`relative px-3 py-2 font-display text-sm font-bold transition-colors ${
                      active ? 'text-white' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {item.label}
                    {active && (
                      <span className="absolute inset-x-2 -bottom-0.5 h-0.5 rounded-full bg-gradient-to-r from-cyan-400 to-amber-300" />
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Right Controls: Auth/User + Mobile Menu Button */}
          <div className="flex items-center gap-2" ref={menuRef}>
            {user ? (
              <div className="flex items-center gap-1.5 sm:gap-2">
                {/* Clean Wallet Balance Chip -> click to top-up */}
                <Link
                  to="/account/topup"
                  title="เติมพอยต์เข้ากระเป๋า"
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-700/90 bg-slate-900/95 pl-2.5 pr-2 py-1.5 text-xs font-bold text-white transition hover:border-cyan-400/70 hover:bg-slate-800"
                >
                  <Wallet className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                  <span className="font-display tracking-tight text-slate-100">
                    {Number(user.points || 0).toLocaleString('th-TH')}
                    <span className="ml-1 text-[10px] font-semibold text-cyan-300">พอยต์</span>
                  </span>
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-cyan-500/20 text-cyan-300">
                    <PlusCircle className="h-3.5 w-3.5" />
                  </span>
                </Link>

                {/* Clean User Avatar Profile Pill */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setMenuOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-700/90 bg-slate-900/95 pl-1.5 pr-2.5 py-1 text-xs font-bold text-white transition hover:border-slate-500 hover:bg-slate-800"
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-cyan-500 to-blue-600 font-display text-[11px] font-extrabold text-white uppercase shadow-sm">
                      {String(user.username || 'U').charAt(0)}
                    </span>
                    <span className="hidden sm:inline max-w-[110px] truncate text-slate-100">
                      {user.username}
                    </span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                        menuOpen ? 'rotate-180 text-cyan-400' : ''
                      }`}
                    />
                  </button>

                  {menuOpen && (
                    <div className="absolute right-0 mt-2 w-60 overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0d1424] shadow-2xl shadow-black/70 z-50">
                      <div className="border-b border-slate-800 px-4 py-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-display text-sm font-bold text-white">
                            {user.username}
                          </span>
                          {isAdminUser && (
                            <span className="rounded-md bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 border border-amber-400/40">
                              ADMIN
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-xs font-semibold text-cyan-300">
                          ยอดคงเหลือ {Number(user.points || 0).toLocaleString('th-TH')} พอยต์
                        </div>
                      </div>

                      <div className="p-1.5 space-y-0.5">
                        <Link
                          to="/account/topup"
                          onClick={() => setMenuOpen(false)}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/15 transition"
                        >
                          <PlusCircle className="h-4 w-4" />
                          เติมพอยต์ (สลิปธนาคาร 0%)
                        </Link>

                        <Link
                          to="/account/topup-history"
                          onClick={() => setMenuOpen(false)}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800/80 transition"
                        >
                          <Clock className="h-4 w-4 text-slate-400" />
                          ประวัติการเติมเงิน
                        </Link>

                        <Link
                          to="/account/history"
                          onClick={() => setMenuOpen(false)}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800/80 transition"
                        >
                          <ShoppingBag className="h-4 w-4 text-slate-400" />
                          ประวัติการสั่งซื้อ
                        </Link>

                        <Link
                          to="/account/settings"
                          onClick={() => setMenuOpen(false)}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800/80 transition"
                        >
                          <Wallet className="h-4 w-4 text-slate-400" />
                          ภาพรวม &amp; ตั้งค่าบัญชี
                        </Link>

                        {isAdminUser && (
                          <Link
                            to="/admin"
                            onClick={() => setMenuOpen(false)}
                            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-bold text-amber-300 hover:bg-amber-500/15 transition"
                          >
                            <ShieldCheck className="h-4 w-4" />
                            ระบบหลังบ้าน (Admin Panel)
                          </Link>
                        )}

                        <div className="my-1 border-t border-slate-800" />

                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            onLogoutUser?.();
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-medium text-rose-400 hover:bg-rose-500/15 transition"
                        >
                          <LogOut className="h-4 w-4" />
                          ออกจากระบบ
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuth?.('login')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-3.5 py-2 font-display text-xs font-bold text-white shadow shadow-cyan-500/20 transition hover:brightness-110"
              >
                <LogIn className="h-3.5 w-3.5" />
                เข้าสู่ระบบ
              </button>
            )}

            {/* Mobile Hamburger Button */}
            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              className="inline-flex md:hidden items-center justify-center rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-200 hover:border-slate-700 hover:text-white"
              aria-label="เปิดเมนู"
            >
              {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileNavOpen && (
          <div className="md:hidden border-t border-slate-800/80 py-3 space-y-1 max-h-[80vh] overflow-y-auto">
            {navLinks.map((item) => {
              const active = isNavActive(item);
              if (item.hasDropdown) {
                return (
                  <div key={item.id} className="space-y-1">
                    <button
                      type="button"
                      onClick={() => setMobileProductsOpen((v) => !v)}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 font-display text-sm font-bold transition ${
                        active
                          ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/40'
                          : 'text-slate-200 hover:bg-slate-800/70 hover:text-white'
                      }`}
                    >
                      <span>{item.label}</span>
                      <ChevronDown
                        className={`h-4 w-4 transition-transform ${
                          mobileProductsOpen ? 'rotate-180 text-cyan-400' : 'text-slate-400'
                        }`}
                      />
                    </button>
                    {mobileProductsOpen && (
                      <div className="ml-3 pl-3 border-l border-slate-800 space-y-1 py-1">
                        {tabs.map((tab) => {
                          const Icon = tab.icon;
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              disabled={tab.disabled}
                              onClick={() => {
                                if (!tab.disabled) {
                                  handleSelectGame(tab.id);
                                  setMobileNavOpen(false);
                                }
                              }}
                              className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800/80 hover:text-cyan-300"
                            >
                              <span className="flex items-center gap-2.5">
                                {tab.imgIcon ? (
                                  <img
                                    src={tab.imgIcon}
                                    alt=""
                                    className="h-5 w-5 rounded-md object-cover"
                                  />
                                ) : (
                                  Icon && <Icon className="h-4 w-4 text-cyan-400" />
                                )}
                                <span>{tab.label}</span>
                              </span>
                              {typeof tab.badge === 'number' && tab.badge > 0 && (
                                <span className="rounded-full bg-cyan-500/20 px-2 py-0.5 text-[10px] font-bold text-cyan-300">
                                  {tab.badge}
                                </span>
                              )}
                            </button>
                          );
                        })}
                        <div className="grid grid-cols-2 gap-1.5 pt-1 pl-2">
                          <Link
                            to="/roblox/topup"
                            onClick={() => setMobileNavOpen(false)}
                            className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300 hover:border-emerald-500/40"
                          >
                            <img src={ROBUX_ICON_URL} alt="" className="h-4 w-4 rounded object-cover" />
                            เติมโรบัค
                          </Link>
                          <Link
                            to="/roblox/gamepass"
                            onClick={() => setMobileNavOpen(false)}
                            className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1.5 text-[11px] font-semibold text-amber-300 hover:border-amber-500/40"
                          >
                            <img src="/gift-icon.png" alt="" className="h-4 w-4 rounded object-cover" />
                            กดเกมพาส
                          </Link>
                        </div>
                      </div>
                    )}
                  </div>
                );
              }
              return (
                <Link
                  key={item.id}
                  to={item.to}
                  onClick={() => {
                    if (item.to === '/' || item.to === '/products') onTabChange?.('all');
                    setMobileNavOpen(false);
                  }}
                  className={`block rounded-xl px-3.5 py-2.5 font-display text-sm font-bold transition ${
                    active
                      ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/40'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <div className="pt-2 mt-2 border-t border-slate-800/80 flex flex-wrap gap-2 px-2 text-[11px] text-slate-400">
              <Link to="/tos" onClick={() => setMobileNavOpen(false)} className="hover:text-cyan-300">
                ข้อกำหนด (ToS)
              </Link>
              <span>•</span>
              <Link to="/privacy" onClick={() => setMobileNavOpen(false)} className="hover:text-cyan-300">
                นโยบายความเป็นส่วนตัว
              </Link>
              <span>•</span>
              <Link to="/refund" onClick={() => setMobileNavOpen(false)} className="hover:text-cyan-300">
                นโยบายคืนเงิน
              </Link>
            </div>
          </div>
        )}

      </div>
    </header>
  );
}
