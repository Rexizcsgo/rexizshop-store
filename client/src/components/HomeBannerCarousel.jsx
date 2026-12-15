import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Pause, Play, Sparkles, ArrowRight } from 'lucide-react';
import { GS_ICON_URL, TFT_ICON_URL, ROBLOX_ICON_URL } from './Navbar.jsx';

const DEFAULT_PROMO_SLIDES = [
  {
    id: 'default-gs',
    type: 'promo',
    badge: 'Golden Spatula • สด / ผ่อนชำระ',
    title: 'บริการขายไอดีเกม Golden Spatula',
    subtitle: 'คัดสรรทุกไอดี มีภาพสรุป ค้นหาชื่อจิบิ-สนามได้ ผ่อนดาวน์ขั้นต่ำ 30% ปลอดภัย 100%',
    cta: 'เลือกดูไอดี Golden Spatula',
    link_url: '/golden-spatula',
    icon: GS_ICON_URL,
    gradient: 'from-[#1a1409] via-[#131829] to-[#0b1020]',
    accent: 'text-amber-300 border-amber-400/35 bg-amber-400/15',
  },
  {
    id: 'default-tft',
    type: 'promo',
    badge: 'Teamfight Tactics • อัตโนมัติ 24 ชม.',
    title: 'บริการขายไอดีเกม TFT Mythic Chibi',
    subtitle: 'ซื้อด้วยพอยต์ รับรหัส id:password:reward ในประวัติการสั่งซื้อทันทีตลอด 24 ชั่วโมง',
    cta: 'เลือกซื้อจิบิ TFT',
    link_url: '/tft',
    icon: TFT_ICON_URL,
    gradient: 'from-[#091a24] via-[#0e1729] to-[#0b1020]',
    accent: 'text-cyan-300 border-cyan-400/35 bg-cyan-500/15',
  },
  {
    id: 'default-roblox',
    type: 'promo',
    badge: 'Roblox • 3 บริการครบวงจร',
    title: 'Roblox ไอดีแมพ, เติมโรบัค, กดเกมพาส',
    subtitle: 'เติมโรบัคแบบ Group & R+ เรทถูก พร้อมเครื่องคำนวณราคาเกมพาสและไอดีแมพดังครบ',
    cta: 'เข้าสู่บริการ Roblox',
    link_url: '/roblox',
    icon: ROBLOX_ICON_URL,
    gradient: 'from-[#091c18] via-[#0e1729] to-[#0b1020]',
    accent: 'text-emerald-300 border-emerald-400/35 bg-emerald-500/15',
  },
];

export default function HomeBannerCarousel({ slides = [] }) {
  const navigate = useNavigate();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const customSlides = Array.isArray(slides)
    ? slides.filter((s) => s && typeof s.image_url === 'string' && s.image_url.trim())
    : [];
  const activeSlides = customSlides.length > 0 ? customSlides : DEFAULT_PROMO_SLIDES;

  useEffect(() => {
    if (index >= activeSlides.length) setIndex(0);
  }, [activeSlides.length, index]);

  useEffect(() => {
    if (paused || activeSlides.length <= 1) return;
    const t = setInterval(() => {
      setIndex((i) => (i + 1) % activeSlides.length);
    }, 5000);
    return () => clearInterval(t);
  }, [paused, activeSlides.length]);

  const current = activeSlides[index] || activeSlides[0];
  const prevSlide = activeSlides[(index - 1 + activeSlides.length) % activeSlides.length];
  const nextSlide = activeSlides[(index + 1) % activeSlides.length];

  const handleSlideClick = (slide) => {
    const url = String(slide?.link_url || '').trim();
    if (!url) return;
    if (/^https?:\/\//i.test(url)) {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      navigate(url.startsWith('/') ? url : `/${url}`);
    }
  };

  const renderSlideCard = (slide, isMain = false) => {
    if (slide.image_url) {
      return (
        <>
          <img
            src={slide.image_url}
            alt={slide.title || 'REXIZSHOP Banner'}
            className={`h-full w-full object-cover ${
              isMain ? 'transition-transform duration-500 group-hover:scale-[1.02]' : ''
            }`}
          />
          {isMain && slide.title && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent px-4 py-3">
              <div className="font-display text-xs sm:text-sm font-bold text-white drop-shadow">
                {slide.title}
              </div>
            </div>
          )}
        </>
      );
    }

    return (
      <div
        className={`relative flex h-full w-full items-center justify-between gap-4 bg-gradient-to-br ${slide.gradient} px-6 sm:px-10 py-6`}
      >
        <div className="space-y-2.5 max-w-xl text-left">
          <div
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold ${slide.accent}`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {slide.badge}
          </div>
          <h2 className="font-display text-xl sm:text-3xl font-extrabold text-white leading-tight">
            {slide.title}
          </h2>
          {isMain && (
            <>
              <p className="text-xs sm:text-sm text-slate-300 line-clamp-2">{slide.subtitle}</p>
              <div className="pt-1">
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2 font-display text-xs font-bold text-white shadow-lg shadow-cyan-500/20">
                  {slide.cta}
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
            </>
          )}
        </div>
        <img
          src={slide.icon}
          alt={slide.title}
          className="hidden sm:block h-24 w-24 md:h-32 md:w-32 shrink-0 rounded-3xl object-cover border border-white/15 shadow-2xl"
        />
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {/* Main Carousel Stage (with subtle side previews on desktop) */}
      <div className="relative flex items-center justify-center gap-3 overflow-hidden">
        {activeSlides.length > 1 && (
          <button
            type="button"
            onClick={() => setIndex((i) => (i - 1 + activeSlides.length) % activeSlides.length)}
            className="hidden lg:block w-[16%] shrink-0 aspect-[16/7] overflow-hidden rounded-2xl border border-slate-800/80 opacity-40 hover:opacity-65 transition"
            aria-label="สไลด์ก่อนหน้า"
          >
            {renderSlideCard(prevSlide, false)}
          </button>
        )}

        <div
          onClick={() => handleSlideClick(current)}
          className={`relative w-full lg:w-[66%] aspect-[16/8] sm:aspect-[21/9] overflow-hidden rounded-2xl sm:rounded-3xl border border-slate-700/80 bg-[#0b1120] shadow-2xl ${
            current.link_url ? 'cursor-pointer group' : ''
          }`}
        >
          {renderSlideCard(current, true)}
        </div>

        {activeSlides.length > 1 && (
          <button
            type="button"
            onClick={() => setIndex((i) => (i + 1) % activeSlides.length)}
            className="hidden lg:block w-[16%] shrink-0 aspect-[16/7] overflow-hidden rounded-2xl border border-slate-800/80 opacity-40 hover:opacity-65 transition"
            aria-label="สไลด์ถัดไป"
          >
            {renderSlideCard(nextSlide, false)}
          </button>
        )}
      </div>

      {/* Controls Bar: <  dots  >  [pause] */}
      {activeSlides.length > 1 && (
        <div className="flex items-center justify-center gap-3 text-slate-400">
          <button
            type="button"
            onClick={() => setIndex((i) => (i - 1 + activeSlides.length) % activeSlides.length)}
            className="rounded-lg p-1 hover:bg-slate-800 hover:text-white transition"
            aria-label="ก่อนหน้า"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-1.5">
            {activeSlides.map((s, idx) => (
              <button
                key={s.id || idx}
                type="button"
                onClick={() => setIndex(idx)}
                className={`h-1.5 rounded-full transition-all ${
                  idx === index ? 'w-6 bg-white' : 'w-1.5 bg-slate-600 hover:bg-slate-400'
                }`}
                aria-label={`สไลด์ที่ ${idx + 1}`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => setIndex((i) => (i + 1) % activeSlides.length)}
            className="rounded-lg p-1 hover:bg-slate-800 hover:text-white transition"
            aria-label="ถัดไป"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="rounded-lg p-1 hover:bg-slate-800 hover:text-white transition"
            aria-label={paused ? 'เล่นสไลด์อัตโนมัติ' : 'หยุดสไลด์ชั่วคราว'}
          >
            {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          </button>
        </div>
      )}
    </div>
  );
}

