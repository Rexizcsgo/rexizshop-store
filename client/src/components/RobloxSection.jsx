import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Gamepad2,
  Coins,
  Gift,
  Users,
  Zap,
  AlertTriangle,
  ExternalLink,
  MessageCircle,
  Calculator,
  HelpCircle,
  ChevronDown,
  MapPin,
  Loader2,
  Clock,
  ArrowLeft,
} from 'lucide-react';
import { ROBLOX_ICON_URL, ROBUX_ICON_URL } from './Navbar.jsx';
import { formatBaht } from '../api.js';
import { getFlashSaleDisplayPrice } from './FlashSaleSection.jsx';

const DEFAULT_ROBLOX_CONFIG = {
  groups: [{ name: 'REXIZSHOP Group 1', url: 'https://www.roblox.com/groups/' }],
  group_rate: 5,
  group_note: 'ลูกค้าต้องเข้ากลุ่ม Roblox ครบ 14 วันก่อน จึงจะสามารถรับโรบัคแบบกลุ่มได้',
  rplus_rate: 4.5,
  rplus_packages: [10, 20, 50, 100, 200, 500, 1000],
  rplus_note: 'บัญชี Roblox ต้องมีอายุบัญชี 16+ ปีขึ้นไป และต้องไม่ติด Limit Receiver',
  rplus_check_guide:
    'วิธีเช็กอายุบัญชี 16+ และ Limit Receiver:\n1. เข้าแอปหรือเว็บ Roblox → ไปที่ Settings → Account Info\n2. ตรวจสอบวันเกิด (Birthday) ว่าอายุเกิน 16 ปีบริบูรณ์ขึ้นไปหรือไม่\n3. หากเพิ่งรับ Robux แบบ R+ จำนวนมากในเดือนเดียวกัน อาจติด Limit Receiver ให้ทักสอบถามแอดมินช่วยเช็กก่อนได้ครับ',
  gamepass_rate: 5,
  account_maps: [
    { map: 'Blox Fruits', image: '/map-bloxfruits.jpg' },
    { map: 'King Legacy', image: '/map-kinglegacy.jpg' },
  ],
  gamepass_maps: [],
};

export function parseRobloxConfig(rawJson) {
  try {
    const parsed = typeof rawJson === 'string' ? JSON.parse(rawJson || '{}') : rawJson || {};
    let groups = Array.isArray(parsed.groups) ? parsed.groups : [];
    if (groups.length === 0 && (parsed.group_name || parsed.group_url)) {
      groups = [{ name: parsed.group_name || 'REXIZSHOP Roblox Group', url: parsed.group_url || '' }];
    }
    if (groups.length === 0) groups = DEFAULT_ROBLOX_CONFIG.groups;

    return {
      ...DEFAULT_ROBLOX_CONFIG,
      ...parsed,
      groups,
      account_maps:
        Array.isArray(parsed.account_maps) && parsed.account_maps.length > 0
          ? parsed.account_maps
          : DEFAULT_ROBLOX_CONFIG.account_maps,
      rplus_packages:
        Array.isArray(parsed.rplus_packages) && parsed.rplus_packages.length > 0
          ? parsed.rplus_packages
          : DEFAULT_ROBLOX_CONFIG.rplus_packages,
      gamepass_maps: Array.isArray(parsed.gamepass_maps) ? parsed.gamepass_maps : [],
    };
  } catch {
    return DEFAULT_ROBLOX_CONFIG;
  }
}

export default function RobloxSection({
  settings,
  initialService = 'accounts',
  robloxListings = [],
  loadingListings = false,
  onSelectListing,
  onContact,
}) {
  const navigate = useNavigate();
  const cfg = useMemo(
    () => parseRobloxConfig(settings?.roblox_config_json),
    [settings?.roblox_config_json]
  );

  const [service, setService] = useState(initialService || 'accounts'); // accounts | robux | gamepass
  const [selectedMap, setSelectedMap] = useState(null); // null = visual map icon grid, 'all' or mapName = listings view

  useEffect(() => {
    if (initialService) setService(initialService);
  }, [initialService]);

  const handleSwitchService = (nextService) => {
    setService(nextService);
    const routeMap = {
      accounts: '/roblox/accounts',
      robux: '/roblox/topup',
      gamepass: '/roblox/gamepass',
    };
    if (routeMap[nextService]) {
      navigate(routeMap[nextService], { replace: true });
    }
  };

  // Service 2: Robux topup state (Group & R+ only)
  const [robuxMethod, setRobuxMethod] = useState('group'); // group | rplus
  const [groupBudget, setGroupBudget] = useState('100');
  const [rplusBudget, setRplusBudget] = useState('100');
  const [showRplusGuide, setShowRplusGuide] = useState(false);

  // Service 3: Gamepass state (null = map selector grid, number = map index, 'other' = self calculator)
  const [selectedGpMap, setSelectedGpMap] = useState(null);
  const [gpCustomRobux, setGpCustomRobux] = useState('450');
  const [gpCustomName, setGpCustomName] = useState('');

  // Account maps list (combines configured account_maps with any extra maps in listings)
  const accountMapCards = useMemo(() => {
    const mapByKey = new Map();
    for (const m of cfg.account_maps || []) {
      if (!m?.map) continue;
      mapByKey.set(m.map.toLowerCase(), { map: m.map, image: m.image || '', count: 0 });
    }
    for (const item of robloxListings) {
      const m = String(item.rank_label || '').trim();
      if (!m) continue;
      const key = m.toLowerCase();
      if (!mapByKey.has(key)) {
        mapByKey.set(key, { map: m, image: '', count: 0 });
      }
      if (item.status === 'available') {
        mapByKey.get(key).count += 1;
      }
    }
    return [...mapByKey.values()];
  }, [cfg.account_maps, robloxListings]);

  const filteredAccounts = useMemo(() => {
    if (!selectedMap || selectedMap === 'all') return robloxListings;
    return robloxListings.filter(
      (it) => String(it.rank_label || '').trim().toLowerCase() === selectedMap.toLowerCase()
    );
  }, [robloxListings, selectedMap]);

  const groupRate = Number(cfg.group_rate) || 5;
  const rplusRate = Number(cfg.rplus_rate) || 4.5;
  const gamepassRate = Number(cfg.gamepass_rate) || 5;

  const calcGroupRobux = Math.floor((Number(groupBudget) || 0) * groupRate);
  const calcRplusRobux = Math.floor((Number(rplusBudget) || 0) * rplusRate);
  const calcGpPrice =
    gamepassRate > 0 ? Math.ceil((Number(gpCustomRobux) || 0) / gamepassRate) : 0;

  const activeGpMapObj =
    typeof selectedGpMap === 'number' ? cfg.gamepass_maps[selectedGpMap] || null : null;

  return (
    <section className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <img
            src={ROBLOX_ICON_URL}
            alt="Roblox"
            className="h-7 w-7 rounded-lg object-cover border border-slate-700"
          />
          <h2 className="font-display text-xl font-bold text-white">Roblox Services</h2>
          <span className="rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-xs font-bold text-cyan-300 border border-cyan-500/30">
            3 บริการครบวงจร
          </span>
        </div>
      </div>

      {/* 3 Service Selector Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          {
            id: 'accounts',
            title: 'ไอดีแมพต่างๆ',
            desc: 'เลือกแมพที่ต้องการซื้อพร้อมไอคอนแมพ',
            imgIcon: '/idgame-icon.png',
            iconBg: 'bg-white p-1.5',
          },
          {
            id: 'robux',
            title: 'เติมโรบัค (ไม่อัตโนมัติ)',
            desc: 'ลิงค์และเรทเติมโรกลุ่ม • เรทเติมโรพลัส (R+)',
            imgIcon: ROBUX_ICON_URL,
            iconBg: '',
          },
          {
            id: 'gamepass',
            title: 'กดเกมพาส (Gift Gamepass)',
            desc: `เรทหาร ${gamepassRate} • เลือกแมพหรือคำนวณเองได้`,
            imgIcon: '/gift-icon.png',
            iconBg: '',
          },
        ].map((item) => {
          const active = service === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSwitchService(item.id)}
              className={`flex items-center gap-3.5 rounded-2xl border p-4 text-left transition ${
                active
                  ? 'border-cyan-400 bg-gradient-to-br from-cyan-500/20 to-blue-600/15 shadow-lg shadow-cyan-500/15'
                  : 'border-slate-800 bg-[#0e1526] hover:border-slate-700 hover:bg-[#111a30]'
              }`}
            >
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border overflow-hidden ${
                  item.iconBg
                    ? `${item.iconBg} border-slate-300/30`
                    : active
                      ? 'border-cyan-400/50 bg-cyan-500/20'
                      : 'border-slate-700 bg-slate-900'
                }`}
              >
                <img src={item.imgIcon} alt="" className="h-8 w-8 object-contain" />
              </div>
              <div className="min-w-0">
                <div className="font-display text-sm font-bold text-white truncate">
                  {item.title}
                </div>
                <div className="text-[11px] text-slate-400 line-clamp-1 mt-0.5">{item.desc}</div>
              </div>
            </button>
          );
        })}
      </div>

      {/* ================= SERVICE 1: ROBLOX ACCOUNTS BY MAP (VISUAL MAP CARDS) ================= */}
      {service === 'accounts' && (
        <div className="space-y-4">
          {selectedMap === null ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-display text-base font-bold text-white">
                  <MapPin className="h-5 w-5 text-amber-300" />
                  เลือกแมพที่ต้องการดูไอดี Roblox
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedMap('all')}
                  className="rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-bold text-cyan-300 hover:bg-cyan-500/25"
                >
                  ดูไอดีทั้งหมด ({robloxListings.length})
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
                {accountMapCards.map((m) => (
                  <div
                    key={m.map}
                    aria-disabled="true"
                    className="flex flex-col items-center text-center gap-2.5 rounded-2xl border border-slate-800/80 bg-[#0b111e]/80 p-3 opacity-65 cursor-not-allowed select-none"
                  >
                    <div className="relative aspect-square w-full overflow-hidden rounded-2xl border border-slate-800 bg-[#070b13]">
                      {m.image ? (
                        <img
                          src={m.image}
                          alt={m.map}
                          className="h-full w-full object-cover grayscale-[40%]"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <Gamepad2 className="h-10 w-10 text-slate-600" />
                        </div>
                      )}
                      <span className="absolute bottom-2 right-2 rounded-full bg-slate-900/90 px-2.5 py-0.5 text-[10px] font-bold text-slate-300 border border-slate-700">
                        ยังไม่เปิดรับออเดอร์
                      </span>
                    </div>
                    <div>
                      <div className="font-display text-sm font-extrabold text-slate-300">
                        {m.map}
                      </div>
                      <div className="text-[11px] text-slate-500">เร็วๆ นี้</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-[#0e1526] p-3.5">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSelectedMap(null)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-300 hover:text-white"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    กลับไปเลือกแมพ
                  </button>
                  <span className="font-display text-sm font-bold text-white">
                    {selectedMap === 'all' ? 'ไอดี Roblox ทั้งหมด' : `แมพ: ${selectedMap}`}
                  </span>
                </div>
                <span className="text-xs text-slate-400">{filteredAccounts.length} รายการ</span>
              </div>

          {loadingListings ? (
            <div className="flex items-center justify-center py-14 text-slate-400">
              <Loader2 className="h-6 w-6 animate-spin text-cyan-400" />
            </div>
          ) : filteredAccounts.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
              {filteredAccounts.map((item) => {
                const isSold = item.status === 'sold';
                const isReserved = item.status === 'reserved';
                const cover = item.images?.[0] || '';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectListing?.(item)}
                    className={`group flex flex-col overflow-hidden rounded-2xl border text-left transition hover:-translate-y-1 ${
                      isSold || isReserved
                        ? 'border-slate-800 bg-[#0b101b] opacity-75 grayscale hover:grayscale-0 hover:opacity-100'
                        : 'border-slate-800 bg-[#0e1526] hover:border-cyan-400/70 hover:shadow-xl hover:shadow-cyan-500/10'
                    }`}
                  >
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#070b13]">
                      {cover ? (
                        <img
                          src={cover}
                          alt={item.title}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-600">
                          <Gamepad2 className="h-10 w-10" />
                        </div>
                      )}
                      <div className="absolute left-2 top-2 rounded-lg bg-black/80 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300 border border-amber-400/30">
                        {item.code}
                      </div>
                      <div className="absolute right-2 top-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold shadow ${
                            isSold
                              ? 'bg-rose-500 text-white'
                              : isReserved
                                ? 'bg-amber-400 text-slate-950'
                                : 'bg-emerald-500 text-slate-950'
                          }`}
                        >
                          {isSold ? 'ขายแล้ว' : isReserved ? 'กำลังผ่อน' : 'พร้อมขาย'}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-1 flex-col justify-between gap-2 p-3">
                      <div>
                        {item.rank_label && (
                          <span className="inline-block rounded-md bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold text-cyan-300 border border-cyan-500/30 mb-1">
                            แมพ: {item.rank_label}
                          </span>
                        )}
                        <div className="line-clamp-2 font-display text-xs sm:text-sm font-bold text-white group-hover:text-cyan-300">
                          {item.title}
                        </div>
                      </div>

                      <div className="flex items-center justify-between border-t border-slate-800/80 pt-2">
                        {(() => {
                          const fsPrice = getFlashSaleDisplayPrice(
                            settings?.flash_sale_json,
                            'roblox',
                            item.code
                          );
                          const hasDiscount =
                            item.status !== 'sold' &&
                            fsPrice &&
                            fsPrice < Number(item.price_cash || 0);
                          const pct = hasDiscount
                            ? Math.min(
                                99,
                                Math.max(
                                  1,
                                  Math.round(
                                    ((Number(item.price_cash) - Number(fsPrice)) /
                                      Number(item.price_cash)) *
                                      100
                                  )
                                )
                              )
                            : 0;
                          return hasDiscount ? (
                            <div className="space-y-0.5">
                              <span className="inline-block rounded-full bg-gradient-to-r from-rose-500 to-amber-500 px-1.5 py-0.5 text-[9px] font-black text-white">
                                สินค้ากำลังลด {pct}%
                              </span>
                              <div className="flex items-baseline gap-1.5">
                                <span className="text-[11px] text-slate-500 line-through">
                                  {formatBaht(item.price_cash)}
                                </span>
                                <span className="font-display text-base font-extrabold text-amber-300">
                                  {formatBaht(fsPrice)}
                                </span>
                              </div>
                            </div>
                          ) : (
                            <span className="font-display text-base font-extrabold text-white">
                              {formatBaht(item.price_cash)}
                            </span>
                          );
                        })()}
                        <span className="text-[11px] font-semibold text-cyan-400">
                          ดูรายละเอียด →
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-800 bg-[#0d1424] py-14 px-4 text-center space-y-3">
              <Gamepad2 className="mx-auto h-10 w-10 text-slate-600" />
              <div className="font-display text-sm font-bold text-slate-200">
                ยังไม่มีไอดี Roblox ในแมพนี้ขณะนี้
              </div>
              <p className="text-xs text-slate-400">
                สามารถทักแชทสอบถามแอดมินเพื่อหาไอดีแมพที่ต้องการได้เลยครับ
              </p>
              <button
                type="button"
                onClick={() =>
                  onContact(
                    `สวัสดีครับ สอบถามไอดี Roblox${selectedMap !== 'all' ? ` แมพ ${selectedMap}` : ''} จากหน้าเว็บ REXIZSHOP ครับ`
                  )
                }
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow hover:brightness-110"
              >
                <MessageCircle className="h-4 w-4" />
                ทักแชทสอบถาม (Facebook / Fanpage / Discord)
              </button>
            </div>
          )}
            </div>
          )}
        </div>
      )}

      {/* ================= SERVICE 2: TOPUP ROBUX (GROUP & R+ ONLY, MANUAL NOTICE) ================= */}
      {service === 'robux' && (
        <div className="space-y-4">
          {/* Manual Top-up Notice Banner */}
          <div className="flex items-center gap-2.5 rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-4 py-3 text-xs text-cyan-100">
            <img src={ROBUX_ICON_URL} alt="Robux" className="h-5 w-5 shrink-0 object-contain" />
            <span>
              <strong className="text-cyan-300">แจ้งเพื่อทราบ:</strong> ระบบเติมโรบัคยังเป็นแบบ{' '}
              <strong className="text-amber-300">ไม่อัตโนมัติ (แอดมินทำรายการให้)</strong>{' '}
              กรุณาคำนวณยอดแล้วกดปุ่มทักแชทเพื่อส่งออเดอร์ให้แอดมินได้เลยครับ
            </span>
          </div>

          {/* 2 Sub-Method Tabs (ลิงค์และเรทเติมโรกลุ่ม & เรทเติมโรพลัส) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {[
              {
                id: 'group',
                label: 'ลิงค์และเรทเติมโรกลุ่ม',
                sub: `เรท ${groupRate} R$/บาท • เข้ากลุ่มครบ 14 วัน`,
              },
              {
                id: 'rplus',
                label: 'เรทเติมโรพลัส',
                sub: `เรท ${rplusRate} R$/บาท • 16+ ไม่ติด Limit`,
              },
            ].map((m) => {
              const active = robuxMethod === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setRobuxMethod(m.id)}
                  className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition ${
                    active
                      ? 'border-emerald-400/70 bg-emerald-500/15 text-white'
                      : 'border-slate-800 bg-[#0d1424] text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <img
                    src={ROBUX_ICON_URL}
                    alt="Robux"
                    className="h-8 w-8 shrink-0 object-contain"
                  />
                  <div className="min-w-0">
                    <div className="font-display text-xs sm:text-sm font-bold truncate">
                      {m.label}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">{m.sub}</div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Method 2.1: Multiple Roblox Groups */}
          {robuxMethod === 'group' && (
            <div className="rounded-2xl border border-slate-800 bg-[#0e1526] p-5 space-y-5">
              <div className="flex items-center gap-3">
                <img src={ROBUX_ICON_URL} alt="Robux" className="h-9 w-9 shrink-0 object-contain" />
                <div>
                  <h3 className="font-display text-lg font-bold text-white">
                    ลิงค์และเรทเติมโรกลุ่ม (Roblox Group)
                  </h3>
                  <p className="text-xs text-slate-400">
                    เรทปัจจุบัน:{' '}
                    <strong className="text-cyan-300">1 บาท = {groupRate} Robux</strong> •
                    กรุณากดเข้ากลุ่มด้านล่างให้ครบ 14 วัน
                  </p>
                </div>
              </div>

              {/* Warning Note: 14 days */}
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
                <div>
                  <strong className="text-amber-300">หมายเหตุสำคัญ:</strong>{' '}
                  {cfg.group_note || 'ลูกค้าต้องเข้ากลุ่มครบ 14 วัน จึงจะสามารถรับโรบัคแบบกลุ่มได้'}
                </div>
              </div>

              {/* Multiple Groups List */}
              {cfg.groups.length > 0 && (
                <div className="space-y-2.5">
                  <div className="text-xs font-bold text-slate-300">
                    รายชื่อกลุ่ม Roblox ของทางร้าน ({cfg.groups.length} กลุ่ม) — กดเข้ากลุ่มไว้ล่วงหน้าได้เลย
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {cfg.groups.map((grp, idx) => (
                      <a
                        key={idx}
                        href={grp.url || '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-[#080c14] px-3.5 py-3 text-xs font-bold text-white hover:border-amber-400 hover:bg-amber-400/10 transition"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-400/15 text-amber-300">
                            <Users className="h-4 w-4" />
                          </span>
                          <span className="truncate">{grp.name || `Roblox Group #${idx + 1}`}</span>
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-extrabold text-slate-950">
                          เข้ากลุ่ม
                          <ExternalLink className="h-3 w-3" />
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Calculator */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-xl border border-slate-800 bg-[#080c14] p-4">
                <div className="space-y-2.5">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
                    <Calculator className="h-4 w-4 text-cyan-400" />
                    กรอกงบประมาณที่ต้องการเติม (บาท)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={groupBudget}
                    onChange={(e) => setGroupBudget(e.target.value)}
                    placeholder="เช่น 100"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm font-bold text-white outline-none focus:border-cyan-400"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {[50, 100, 200, 300, 500, 1000].map((b) => (
                      <button
                        key={b}
                        type="button"
                        onClick={() => setGroupBudget(String(b))}
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold border transition ${
                          Number(groupBudget) === b
                            ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300'
                            : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white'
                        }`}
                      >
                        {b.toLocaleString('th-TH')}฿
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-4 text-center">
                  <div className="mx-auto mb-1.5 inline-flex items-center rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                    เรทปัจจุบัน: {groupRate} R$/บาท
                  </div>
                  <div className="text-xs text-cyan-200">จำนวน Robux ที่จะได้รับ</div>
                  <div className="mt-1 font-display text-3xl font-extrabold text-white">
                    {calcGroupRobux.toLocaleString('th-TH')}{' '}
                    <span className="text-base text-cyan-300">R$</span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    ({Number(groupBudget || 0).toLocaleString('th-TH')} บาท × เรท {groupRate})
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  onContact(
                    `สนใจเติม Robux แบบกลุ่ม (Group — ไม่อัตโนมัติ)\nงบประมาณ: ${Number(groupBudget || 0).toLocaleString('th-TH')} บาท (เรท ${groupRate})\nได้รับ: ${calcGroupRobux.toLocaleString('th-TH')} R$\n(เข้ากลุ่มครบ 14 วันแล้ว)`
                  )
                }
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 py-3.5 font-display text-sm font-bold text-white shadow-lg shadow-cyan-500/25 hover:brightness-110 transition"
              >
                <MessageCircle className="h-5 w-5" />
                สั่งซื้อ / ทักแชท (Facebook • Fanpage • Discord)
              </button>
            </div>
          )}

          {/* Method 2.2: R+ */}
          {robuxMethod === 'rplus' && (
            <div className="rounded-2xl border border-slate-800 bg-[#0e1526] p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img src={ROBUX_ICON_URL} alt="Robux" className="h-9 w-9 shrink-0 object-contain" />
                  <div>
                    <h3 className="font-display text-lg font-bold text-white">
                      เรทเติมโรพลัส (R+)
                    </h3>
                    <p className="text-xs text-slate-400">
                      เรทปัจจุบัน:{' '}
                      <strong className="text-cyan-300">1 บาท = {rplusRate} Robux</strong>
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
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${showRplusGuide ? 'rotate-180' : ''}`}
                  />
                </button>
              </div>

              <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                <div>
                  <strong className="text-rose-300">หมายเหตุ (เงื่อนไขการเติมแบบ R+):</strong>{' '}
                  {cfg.rplus_note}
                </div>
              </div>

              {showRplusGuide && (
                <div className="rounded-xl border border-amber-400/35 bg-[#080c14] p-4 text-xs sm:text-sm leading-relaxed text-slate-200 whitespace-pre-wrap">
                  {cfg.rplus_check_guide}
                </div>
              )}

              {/* Recommended Packages */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-300">
                  แพ็กเกจแนะนำ (กดเลือกเพื่อคำนวณทันที)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
                  {cfg.rplus_packages.map((pkg) => {
                    const rb = Math.floor(Number(pkg) * rplusRate);
                    const active = Number(rplusBudget) === Number(pkg);
                    return (
                      <button
                        key={pkg}
                        type="button"
                        onClick={() => setRplusBudget(String(pkg))}
                        className={`rounded-xl border p-2.5 text-center transition ${
                          active
                            ? 'border-cyan-400 bg-cyan-500/20 shadow-sm shadow-cyan-500/20'
                            : 'border-slate-800 bg-[#080c14] hover:border-slate-700'
                        }`}
                      >
                        <div className="font-display text-sm font-extrabold text-white">
                          {Number(pkg).toLocaleString('th-TH')}฿
                        </div>
                        <div className="mt-0.5 text-[11px] font-bold text-cyan-300">
                          {rb.toLocaleString('th-TH')} R$
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Custom Calculator */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-xl border border-slate-800 bg-[#080c14] p-4">
                <div className="space-y-2">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
                    <Calculator className="h-4 w-4 text-cyan-400" />
                    หรือระบุงบประมาณเอง (บาท)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={rplusBudget}
                    onChange={(e) => setRplusBudget(e.target.value)}
                    placeholder="เช่น 150"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm font-bold text-white outline-none focus:border-cyan-400"
                  />
                </div>
                <div className="flex flex-col justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-4 text-center">
                  <div className="mx-auto mb-1.5 inline-flex items-center rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                    เรทปัจจุบัน: {rplusRate} R$/บาท
                  </div>
                  <div className="text-xs text-cyan-200">จำนวน Robux ที่จะได้รับ (R+)</div>
                  <div className="mt-1 font-display text-3xl font-extrabold text-white">
                    {calcRplusRobux.toLocaleString('th-TH')}{' '}
                    <span className="text-base text-cyan-300">R$</span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    ({Number(rplusBudget || 0).toLocaleString('th-TH')} บาท × เรท {rplusRate})
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  onContact(
                    `สนใจเติม Robux แบบส่งพลัส (R+ — ไม่อัตโนมัติ)\nงบประมาณ: ${Number(rplusBudget || 0).toLocaleString('th-TH')} บาท (เรท ${rplusRate})\nได้รับ: ${calcRplusRobux.toLocaleString('th-TH')} R$\n(บัญชีอายุ 16+ และไม่ติด Limit Receiver)`
                  )
                }
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 py-3.5 font-display text-sm font-bold text-white shadow-lg shadow-cyan-500/25 hover:brightness-110 transition"
              >
                <MessageCircle className="h-5 w-5" />
                สั่งซื้อ / ทักแชท (Facebook • Fanpage • Discord)
              </button>
            </div>
          )}
        </div>
      )}

      {/* ================= SERVICE 3: GIFT GAMEPASS (IMG3 MAP CARDS + IMAGES + OTHER MAP) ================= */}
      {service === 'gamepass' && (
        <div className="space-y-4">
          {/* Manual Notice */}
          <div className="flex items-center gap-2.5 rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-4 py-3 text-xs text-cyan-100">
            <Clock className="h-4 w-4 shrink-0 text-cyan-400" />
            <span>
              <strong className="text-cyan-300">บริการกดเกมพาส (ไม่อัตโนมัติ):</strong> เรทปัจจุบัน{' '}
              <strong className="text-emerald-300">เรท {gamepassRate}</strong> (ราคา Robux ÷{' '}
              {gamepassRate} = ราคาบาท) เลือกแมพด้านล่างหรือกด &quot;แมพอื่นๆ&quot; เพื่อคำนวณราคาเองได้เลยครับ
            </span>
          </div>

          {selectedGpMap === null ? (
            /* Step 1: Map Cards Grid (img3 style) */
            <div className="space-y-3">
              <div className="flex items-center gap-2 font-display text-base font-bold text-white">
                <Gift className="h-5 w-5 text-amber-300" />
                เลือกแมพที่ต้องการกดเกมพาส (Gift Gamepass)
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Other Map + Self Calculator Card — TOP-LEFT */}
                <button
                  type="button"
                  onClick={() => setSelectedGpMap('other')}
                  className="group flex items-center gap-4 rounded-2xl border border-cyan-500/40 bg-gradient-to-br from-[#0e172a] to-[#0b1322] p-4 text-left transition hover:border-cyan-400 hover:shadow-lg hover:shadow-cyan-500/15"
                >
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-cyan-500/35 bg-cyan-500/15 text-cyan-300">
                    <Calculator className="h-7 w-7" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-display text-base font-extrabold text-white group-hover:text-cyan-300 transition">
                      แมพอื่นๆ • คำนวณราคาเอง / ทักแชทแอดมิน
                    </div>
                    <div className="mt-0.5 text-xs text-slate-400">
                      ใส่ราคา Robux ของเกมพาสเพื่อคำนวณราคา (÷ เรท {gamepassRate}) และส่งให้แอดมิน
                    </div>
                  </div>
                </button>

                {cfg.gamepass_maps.map((m, idx) => (
                  <div
                    key={idx}
                    aria-disabled="true"
                    className="flex items-center gap-4 rounded-2xl border border-slate-800/80 bg-[#0b111e]/80 p-4 text-left opacity-65 cursor-not-allowed select-none"
                  >
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-800 bg-[#070b13]">
                      {m.image ? (
                        <img
                          src={m.image}
                          alt={m.map}
                          className="h-full w-full object-cover grayscale-[40%]"
                        />
                      ) : (
                        <Gamepad2 className="h-7 w-7 text-slate-600" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-display text-base font-extrabold text-slate-300 truncate">
                        {m.map}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        ยังไม่เปิดรับออเดอร์
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : selectedGpMap === 'other' ? (
            /* Step 2A: Other Map Self Calculator */
            <div className="rounded-2xl border border-slate-800 bg-[#0e1526] p-5 space-y-5">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedGpMap(null)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-300 hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  กลับไปเลือกแมพ
                </button>
                <span className="text-xs font-bold text-emerald-300">เรทกดเกมพาส: ÷ {gamepassRate}</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-xl border border-slate-800 bg-[#080c14] p-4">
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-300">
                      <Calculator className="h-4 w-4 text-emerald-400" />
                      ราคาเกมพาสในเกม (Robux)
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={gpCustomRobux}
                      onChange={(e) => setGpCustomRobux(e.target.value)}
                      placeholder="เช่น 450"
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm font-bold text-white outline-none focus:border-emerald-400"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-400">
                      ชื่อแมพ / ชื่อเกมพาส (ไม่บังคับ)
                    </label>
                    <input
                      type="text"
                      value={gpCustomName}
                      onChange={(e) => setGpCustomName(e.target.value)}
                      placeholder="เช่น Fisch - 2x XP"
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs text-white outline-none focus:border-emerald-400"
                    />
                  </div>
                </div>

                <div className="flex flex-col justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-center">
                  <div className="mx-auto mb-1.5 inline-flex items-center rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                    เรทปัจจุบัน: เรท {gamepassRate}
                  </div>
                  <div className="text-xs text-emerald-200">ราคาที่ต้องชำระโดยประมาณ</div>
                  <div className="mt-1 font-display text-3xl font-extrabold text-white">
                    {formatBaht(calcGpPrice)}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    ({Number(gpCustomRobux || 0).toLocaleString('th-TH')} R$ ÷ เรท {gamepassRate})
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  onContact(
                    `สนใจกดเกมพาส Roblox (ไม่อัตโนมัติ)${gpCustomName ? `\nรายการ: ${gpCustomName}` : ''}\nราคาเกมพาส: ${Number(gpCustomRobux || 0).toLocaleString('th-TH')} R$ (เรท ${gamepassRate})\nยอดชำระ: ${formatBaht(calcGpPrice)}`
                  )
                }
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 py-3.5 font-display text-sm font-extrabold text-slate-950 shadow-lg shadow-emerald-500/20 hover:brightness-110 transition"
              >
                <MessageCircle className="h-5 w-5" />
                สั่งกดเกมพาส / ทักแชท (Facebook • Fanpage • Discord)
              </button>
            </div>
          ) : (
            /* Step 2B: Selected Map Gamepasses with Images */
            <div className="rounded-2xl border border-slate-800 bg-[#0e1526] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedGpMap(null)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-300 hover:text-white"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    เลือกแมพอื่น
                  </button>
                  <h3 className="font-display text-base sm:text-lg font-extrabold text-white">
                    {activeGpMapObj?.map}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedGpMap('other')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-bold text-cyan-300 hover:bg-cyan-500/25"
                >
                  <Calculator className="h-3.5 w-3.5" />
                  คำนวณราคาเอง
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {(activeGpMapObj?.items || []).map((gp, i) => {
                  const bahtPrice =
                    gamepassRate > 0 ? Math.ceil(Number(gp.robux || 0) / gamepassRate) : 0;
                  return (
                    <div
                      key={i}
                      className="flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-[#080c14] transition hover:border-emerald-400/60"
                    >
                      <div className="relative aspect-square w-full overflow-hidden bg-[#060911]">
                        {gp.image ? (
                          <img
                            src={gp.image}
                            alt={gp.name}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-900 to-[#0a1426]">
                            <Gift className="h-10 w-10 text-emerald-400/45" />
                          </div>
                        )}
                        <span className="absolute right-2 top-2 rounded-lg bg-black/80 px-2 py-0.5 text-[10px] font-bold text-amber-300 border border-amber-400/30">
                          {Number(gp.robux || 0).toLocaleString('th-TH')} R$
                        </span>
                      </div>

                      <div className="flex flex-1 flex-col justify-between gap-2.5 p-3">
                        <div className="font-display text-xs sm:text-sm font-bold text-white line-clamp-2">
                          {gp.name}
                        </div>
                        <div className="space-y-2">
                          <div className="font-display text-base font-extrabold text-emerald-300">
                            {formatBaht(bahtPrice)}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onContact(
                                `สนใจกดเกมพาส Roblox (ไม่อัตโนมัติ)\nแมพ: ${activeGpMapObj?.map}\nเกมพาส: ${gp.name}\nราคาในเกม: ${Number(gp.robux || 0).toLocaleString('th-TH')} R$ (เรท ${gamepassRate})\nยอดชำระ: ${formatBaht(bahtPrice)}`
                              )
                            }
                            className="flex w-full items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 py-2 text-xs font-extrabold text-slate-950 hover:brightness-110 transition"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            สั่งซื้อเกมพาสนี้
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
