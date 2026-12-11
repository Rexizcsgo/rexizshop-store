import { Layers, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';

export const GS_ICON_URL =
  'https://img.utdstc.com/icon/b12/c2b/b12c2b393a2a4d3c3d6b4bf0601a427ab0f92a4fe870ce6d95ebb0b0dcde97de:600';
export const TFT_ICON_URL = '/tft-icon.jpg';
export const ROBLOX_ICON_URL =
  'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRJsZG7_I9GzDFZoVFIe8GCUG46ETtPMeW4NjL_bBXAxrBJgzJkUs7knuk&s=10';

export default function Navbar({
  shopName = 'REXIZSHOP',
  activeTab,
  onTabChange,
  gsCount = 0,
  tftInStockCount = 0,
}) {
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
      soon: true,
      disabled: true,
    },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#080c14]/90 backdrop-blur-xl">
      <div className="mx-auto max-w-7xl px-3 sm:px-6">
        {/* Top Row: Brand (Logo + Name only) + Admin */}
        <div className="flex items-center justify-between gap-3 py-3">
          <button
            type="button"
            onClick={() => onTabChange('all')}
            className="flex shrink-0 items-center gap-2.5 text-left group"
          >
            <img
              src="/rexizshop-logo.png"
              alt={shopName}
              className="h-10 w-10 object-contain drop-shadow-[0_0_10px_rgba(245,158,11,0.35)] transition-transform duration-200 group-hover:scale-105"
            />
            <span className="font-display text-lg font-extrabold tracking-wide text-white group-hover:text-amber-300 transition-colors">
              {shopName}
            </span>
          </button>

          <Link
            to="/admin"
            title="ระบบหลังบ้านแอดมิน"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs font-medium text-slate-400 transition hover:border-slate-700 hover:text-slate-200"
          >
            <ShieldCheck className="h-4 w-4 text-cyan-400" />
            Admin
          </Link>
        </div>

        {/* Game Tabs Row */}
        <nav className="flex items-center gap-1.5 overflow-x-auto pb-2.5 no-scrollbar">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = !tab.disabled && activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                disabled={tab.disabled}
                onClick={() => !tab.disabled && onTabChange(tab.id)}
                className={`flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold transition-all ${
                  tab.disabled
                    ? 'cursor-not-allowed border border-slate-800/70 bg-slate-900/40 text-slate-500 opacity-70'
                    : active
                      ? 'bg-gradient-to-r from-cyan-500/20 to-blue-500/20 text-cyan-300 border border-cyan-500/50 shadow-sm shadow-cyan-500/10'
                      : 'border border-transparent text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
                }`}
              >
                {tab.imgIcon ? (
                  <img
                    src={tab.imgIcon}
                    alt=""
                    className="h-4 w-4 rounded object-cover"
                  />
                ) : (
                  Icon && (
                    <Icon
                      className={`h-4 w-4 ${
                        tab.disabled
                          ? 'text-slate-600'
                          : active
                            ? 'text-cyan-400'
                            : 'text-slate-500'
                      }`}
                    />
                  )
                )}
                <span>{tab.label}</span>
                {typeof tab.badge === 'number' && tab.badge > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active
                        ? 'bg-cyan-500/30 text-cyan-200'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
                {tab.soon && (
                  <span className="rounded-full bg-slate-800/90 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400">
                    เร็วๆ นี้
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
