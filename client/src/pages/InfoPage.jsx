import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Gift,
  BookOpen,
  FileText,
  Sparkles,
  Wallet,
  MessageCircle,
  ExternalLink,
  Youtube,
  ArrowRight,
  ArrowLeft,
  Clock,
  Pin,
  Loader2,
  Calendar,
  ChevronRight,
} from 'lucide-react';
import { api, getUserToken, setUserToken, getYoutubeEmbedUrl } from '../api.js';
import Navbar, { GS_ICON_URL, TFT_ICON_URL } from '../components/Navbar.jsx';
import AuthModal from '../components/AuthModal.jsx';
import ContactModal from '../components/ContactModal.jsx';
import RichPostContent from '../components/RichPostContent.jsx';

export default function InfoPage({ section = 'how_to_buy' }) {
  const [settings, setSettings] = useState(null);
  const [user, setUser] = useState(null);
  const [posts, setPosts] = useState([]);
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [selectedPost, setSelectedPost] = useState(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);

  const loadUser = useCallback(async () => {
    if (!getUserToken()) {
      setUser(null);
      return;
    }
    try {
      const data = await api.userMe();
      setUser(data.user || null);
    } catch {
      setUserToken('');
      setUser(null);
    }
  }, []);

  useEffect(() => {
    api.getPublicSettings().then(setSettings).catch(() => {});
    loadUser();
  }, [loadUser]);

  useEffect(() => {
    if (section !== 'events' && section !== 'articles') return;
    const type = section === 'events' ? 'event' : 'article';
    setLoadingPosts(true);
    setSelectedPost(null);
    api
      .getPosts(type)
      .then((res) => setPosts(res.posts || []))
      .catch(() => setPosts([]))
      .finally(() => setLoadingPosts(false));
  }, [section]);

  const handleLogout = () => {
    setUserToken('');
    setUser(null);
  };

  const youtubeUrl = String(settings?.tft_guide_youtube_url || '').trim();
  const embedUrl = getYoutubeEmbedUrl(youtubeUrl);
  const isEventSection = section === 'events';
  const isPostSection = section === 'events' || section === 'articles';
  const otherPosts = selectedPost ? posts.filter((p) => p.id !== selectedPost.id).slice(0, 3) : [];

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar
        shopName={settings?.shop_name || 'REXIZSHOP'}
        user={user}
        onOpenAuth={() => setAuthModalOpen(true)}
        onLogoutUser={handleLogout}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-3 sm:px-6 py-6 sm:py-9">
        {/* ================= FULL-PAGE POST / EVENT DETAIL VIEW ================= */}
        {isPostSection && selectedPost && (
          <div className="space-y-6">
            {/* Breadcrumb bar */}
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-800/80 pb-3 text-xs text-slate-400">
              <button
                type="button"
                onClick={() => {
                  setSelectedPost(null);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-1 font-bold text-slate-200 hover:border-cyan-500/50 hover:text-cyan-300 transition"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                ย้อนกลับ
              </button>
              <Link to="/" className="hover:text-white">
                หน้าแรก
              </Link>
              <ChevronRight className="h-3.5 w-3.5 text-slate-600" />
              <button
                type="button"
                onClick={() => setSelectedPost(null)}
                className="hover:text-white"
              >
                {isEventSection ? 'กิจกรรม' : 'บทความ'}
              </button>
              <ChevronRight className="h-3.5 w-3.5 text-slate-600" />
              <span className="truncate max-w-[220px] sm:max-w-md font-semibold text-amber-300">
                {selectedPost.title}
              </span>
            </div>

            {selectedPost.type === 'event' ? (
              /* ---- 2-Column Event Detail Layout (matching reference screenshot) ---- */
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-8 space-y-5">
                  {selectedPost.cover_image && (
                    <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#070b13] shadow-2xl">
                      <img
                        src={selectedPost.cover_image}
                        alt={selectedPost.title}
                        className="w-full aspect-[16/9] object-cover"
                      />
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                      <Sparkles className="h-3.5 w-3.5" />
                      EVENT
                    </div>
                    <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                      {selectedPost.title}
                    </h1>
                    {selectedPost.summary && (
                      <p className="text-sm text-cyan-200/90 leading-relaxed">
                        {selectedPost.summary}
                      </p>
                    )}
                  </div>

                  <div className="rounded-2xl border border-slate-800 bg-[#0d1424] p-5">
                    <RichPostContent content={selectedPost.content} />
                  </div>

                  {/* Join CTA button */}
                  <div className="space-y-2.5">
                    <div className="font-display text-sm font-bold text-white">วิธีเข้าร่วม</div>
                    {selectedPost.meta?.join_url ? (
                      <a
                        href={selectedPost.meta.join_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex w-full items-center justify-between rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-3.5 font-display text-sm font-bold text-white shadow-lg shadow-cyan-500/20 hover:brightness-110 transition"
                      >
                        <span className="inline-flex items-center gap-2">
                          <ExternalLink className="h-4 w-4" />
                          {selectedPost.meta.join_label || 'ร่วมสนุกผ่านช่องทางของทางร้าน'}
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setContactOpen(true)}
                        className="flex w-full items-center justify-between rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-3.5 font-display text-sm font-bold text-white shadow-lg shadow-cyan-500/20 hover:brightness-110 transition"
                      >
                        <span className="inline-flex items-center gap-2">
                          <MessageCircle className="h-4 w-4" />
                          {selectedPost.meta?.join_label || 'ร่วมสนุก / สอบถามผ่านช่องทางร้าน REXIZSHOP'}
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  {/* Additional uploaded gallery images */}
                  {Array.isArray(selectedPost.images) && selectedPost.images.length > 0 && (
                    <div className="space-y-3 pt-1">
                      {selectedPost.images.map((imgUrl, idx) => (
                        <div
                          key={idx}
                          className="overflow-hidden rounded-2xl border border-slate-800 bg-[#070b13]"
                        >
                          <img
                            src={imgUrl}
                            alt={`${selectedPost.title} #${idx + 1}`}
                            loading="lazy"
                            className="w-full h-auto object-contain"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Right Sidebar: รายละเอียดกิจกรรม */}
                <aside className="lg:col-span-4 rounded-2xl border border-slate-800 bg-[#0e1526] p-5 space-y-4 lg:sticky lg:top-24">
                  <h2 className="font-display text-base font-extrabold text-white border-b border-slate-800 pb-3">
                    รายละเอียดกิจกรรม
                  </h2>
                  <div className="space-y-3.5 text-xs">
                    <div className="border-b border-slate-800/80 pb-3">
                      <div className="text-slate-400">รางวัล</div>
                      <div className="mt-1 font-display text-sm font-bold text-amber-300">
                        {selectedPost.meta?.reward || 'ดูรายละเอียดในเนื้อหากิจกรรม'}
                      </div>
                    </div>
                    <div className="border-b border-slate-800/80 pb-3">
                      <div className="text-slate-400">ระยะเวลากิจกรรม</div>
                      <div className="mt-1 font-semibold text-white">
                        {selectedPost.meta?.duration || 'ตามประกาศของทางร้าน'}
                      </div>
                    </div>
                    <div className="border-b border-slate-800/80 pb-3">
                      <div className="text-slate-400">ช่วงเวลา / หมายเหตุ</div>
                      <div className="mt-1 font-semibold text-slate-200">
                        {selectedPost.meta?.schedule ||
                          new Date(selectedPost.created_at).toLocaleDateString('th-TH', {
                            day: 'numeric',
                            month: 'long',
                            year: 'numeric',
                          })}
                      </div>
                    </div>
                  </div>
                </aside>
              </div>
            ) : (
              /* ---- Centered Article Reader Layout ---- */
              <article className="mx-auto max-w-3xl space-y-5">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="rounded-md border border-cyan-400/40 bg-cyan-400/15 px-2 py-0.5 font-bold text-cyan-300">
                      บทความ
                    </span>
                    <span className="text-slate-500">
                      {new Date(selectedPost.created_at).toLocaleDateString('th-TH', {
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                      })}
                    </span>
                  </div>
                  <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                    {selectedPost.title}
                  </h1>
                  {selectedPost.summary && (
                    <p className="text-sm text-cyan-200/90 leading-relaxed">
                      {selectedPost.summary}
                    </p>
                  )}
                </div>

                {selectedPost.cover_image && (
                  <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#070b13]">
                    <img
                      src={selectedPost.cover_image}
                      alt={selectedPost.title}
                      className="w-full aspect-[16/9] object-cover"
                    />
                  </div>
                )}

                <div className="rounded-2xl border border-slate-800 bg-[#0d1424] p-5 sm:p-6">
                  <RichPostContent content={selectedPost.content} />
                </div>

                {Array.isArray(selectedPost.images) && selectedPost.images.length > 0 && (
                  <div className="space-y-3">
                    {selectedPost.images.map((imgUrl, idx) => (
                      <div
                        key={idx}
                        className="overflow-hidden rounded-2xl border border-slate-800 bg-[#070b13]"
                      >
                        <img
                          src={imgUrl}
                          alt={`${selectedPost.title} #${idx + 1}`}
                          loading="lazy"
                          className="w-full h-auto object-contain"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </article>
            )}

            {/* Related / Other Events or Articles */}
            {otherPosts.length > 0 && (
              <div className="border-t border-slate-800/80 pt-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-bold text-white">
                    {isEventSection ? 'กิจกรรมที่น่าสนใจ' : 'บทความอื่นๆ ที่น่าสนใจ'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setSelectedPost(null)}
                    className="text-xs font-bold text-cyan-400 hover:text-cyan-300"
                  >
                    ดูทั้งหมด →
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {otherPosts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setSelectedPost(p);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="group flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-[#0e1526] text-left hover:border-cyan-500/60 transition"
                    >
                      <div className="aspect-[16/9] w-full overflow-hidden bg-[#070b13]">
                        {p.cover_image ? (
                          <img
                            src={p.cover_image}
                            alt={p.title}
                            className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-slate-600">
                            {isEventSection ? <Gift className="h-8 w-8" /> : <BookOpen className="h-8 w-8" />}
                          </div>
                        )}
                      </div>
                      <div className="p-3.5">
                        <div className="line-clamp-2 font-display text-sm font-bold text-white group-hover:text-cyan-300">
                          {p.title}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= EVENTS & ARTICLES LIST VIEW ================= */}
        {isPostSection && !selectedPost && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="space-y-1.5">
                <div
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${
                    isEventSection
                      ? 'border-amber-400/35 bg-amber-400/10 text-amber-300'
                      : 'border-cyan-500/35 bg-cyan-500/10 text-cyan-300'
                  }`}
                >
                  {isEventSection ? (
                    <Gift className="h-3.5 w-3.5" />
                  ) : (
                    <BookOpen className="h-3.5 w-3.5" />
                  )}
                  {isEventSection ? 'Events & Promotions' : 'Articles & Guides'}
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                  {isEventSection ? 'กิจกรรม & โปรโมชันพิเศษ' : 'บทความ & คู่มือเกม'}
                </h1>
              </div>
            </div>

            {loadingPosts ? (
              <div className="flex items-center justify-center py-20 text-slate-400">
                <Loader2 className="h-7 w-7 animate-spin text-cyan-400" />
              </div>
            ) : posts.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {posts.map((post) => (
                  <button
                    key={post.id}
                    type="button"
                    onClick={() => {
                      setSelectedPost(post);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="group flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-[#0e1526] text-left transition hover:-translate-y-1 hover:border-cyan-500/60 hover:shadow-xl hover:shadow-cyan-500/10"
                  >
                    <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#070b13]">
                      {post.cover_image ? (
                        <img
                          src={post.cover_image}
                          alt={post.title}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-900 to-[#0a1224] text-slate-600">
                          {isEventSection ? (
                            <Gift className="h-10 w-10 text-amber-400/40" />
                          ) : (
                            <BookOpen className="h-10 w-10 text-cyan-400/40" />
                          )}
                        </div>
                      )}
                      {post.pinned && (
                        <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-extrabold text-slate-950 shadow">
                          <Pin className="h-3 w-3" />
                          ปักหมุด
                        </span>
                      )}
                    </div>

                    <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                      <div className="space-y-1.5">
                        <h2 className="line-clamp-2 font-display text-base font-bold text-white group-hover:text-cyan-300 transition-colors">
                          {post.title}
                        </h2>
                        <p className="line-clamp-3 text-xs text-slate-400 leading-relaxed">
                          {post.summary || post.content}
                        </p>
                      </div>

                      <div className="flex items-center justify-between border-t border-slate-800/80 pt-2.5 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5" />
                          {new Date(post.created_at).toLocaleDateString('th-TH', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </span>
                        <span className="font-semibold text-cyan-400 group-hover:underline">
                          อ่านเพิ่มเติม →
                        </span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="rounded-3xl border border-slate-800 bg-gradient-to-br from-[#0f172a] via-[#0c1428] to-[#0b101d] p-8 sm:p-14 text-center space-y-5 shadow-xl">
                <div
                  className={`mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border shadow-lg ${
                    isEventSection
                      ? 'border-amber-400/35 bg-amber-400/15 text-amber-300 shadow-amber-500/10'
                      : 'border-cyan-400/35 bg-cyan-400/15 text-cyan-300 shadow-cyan-500/10'
                  }`}
                >
                  {isEventSection ? (
                    <Gift className="h-8 w-8" />
                  ) : (
                    <BookOpen className="h-8 w-8" />
                  )}
                </div>
                <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-800/70 px-3 py-1 text-xs font-bold text-slate-300">
                  <Clock className="h-3.5 w-3.5 text-cyan-400" />
                  ยังไม่มีโพสต์ในขณะนี้
                </div>
                <p className="mx-auto max-w-lg text-sm text-slate-400 leading-relaxed">
                  {isEventSection
                    ? 'ทางร้านกำลังเตรียมกิจกรรมแจกของรางวัล ส่วนลดไอดี และโปรโมชันพิเศษสำหรับสมาชิก REXIZSHOP เร็วๆ นี้ครับ'
                    : 'เร็วๆ นี้พบกับบทความแนะนำการเลือกซื้อไอดี วิธีป้องกันความปลอดภัยของบัญชี และข่าวอัปเดตเกม Golden Spatula / TFT ครับ'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <Link
                    to="/products"
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-3 font-display text-xs sm:text-sm font-bold text-white shadow-lg shadow-cyan-500/20 hover:brightness-110 transition"
                  >
                    ดูสินค้าทั้งหมด
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => setContactOpen(true)}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-5 py-3 font-display text-xs sm:text-sm font-bold text-slate-200 hover:bg-slate-800 transition"
                  >
                    <MessageCircle className="h-4 w-4 text-cyan-400" />
                    ทักแชทสอบถาม
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= HOW TO BUY ================= */}
        {section === 'how_to_buy' && (
          <div className="space-y-6">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/35 bg-cyan-500/10 px-3 py-1 text-xs font-bold text-cyan-300">
                <Sparkles className="h-3.5 w-3.5" />
                คู่มือการใช้งาน REXIZSHOP
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                วิธีการสั่งซื้อ &amp; ใช้งานระบบ
              </h1>
              <p className="text-xs sm:text-sm text-slate-400">
                รวมขั้นตอนการสั่งซื้อไอดี Golden Spatula (ซื้อสด / ผ่อนชำระ) และการเติมพอยต์ซื้อไอดี Teamfight Tactics (TFT) อัตโนมัติ
              </p>
            </div>

            {/* Section 1: Golden Spatula */}
            <section className="rounded-2xl border border-amber-500/30 bg-[#0e1526] p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img
                    src={GS_ICON_URL}
                    alt="Golden Spatula"
                    className="h-10 w-10 rounded-xl object-cover border border-amber-400/40"
                  />
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      1. วิธีสั่งซื้อไอดี Golden Spatula (ซื้อสด / ผ่อนชำระ)
                    </h2>
                    <p className="text-xs text-slate-400">
                      เลือกไอดีที่ถูกใจ คัดลอกรหัสอัตโนมัติ และทักแชทตรงกับทางร้าน
                    </p>
                  </div>
                </div>
                {settings?.contract_site_url && (
                  <a
                    href={settings.contract_site_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-400/15 px-3.5 py-2 font-display text-xs font-bold text-amber-300 hover:bg-amber-400/25 transition"
                  >
                    <FileText className="h-4 w-4" />
                    ตัวอย่างสัญญาผ่อน
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#080c14] p-4 text-xs sm:text-sm leading-relaxed text-slate-200 whitespace-pre-wrap">
                {settings?.how_to_buy_gs_text ||
                  '1. เลือกไอดี Golden Spatula ที่ต้องการ\n2. กดปุ่ม "ติดต่อซื้อ / สอบถามไอดีนี้" ระบบจะคัดลอกรหัสไอดีให้อัตโนมัติ\n3. ทักแชท Facebook ส่วนตัวหรือ Fanpage REXIZSHOP เพื่อยืนยันการซื้อหรือสอบถามเงื่อนไขผ่อน'}
              </div>

              <div className="flex flex-wrap gap-2.5">
                <Link
                  to="/golden-spatula"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 font-display text-xs font-extrabold text-slate-950 hover:bg-amber-300 transition"
                >
                  ดูไอดี Golden Spatula ทั้งหมด
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <button
                  type="button"
                  onClick={() => setContactOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800 transition"
                >
                  <MessageCircle className="h-3.5 w-3.5 text-cyan-400" />
                  ทักแชทสอบถามแอดมิน
                </button>
              </div>
            </section>

            {/* Section 2: TFT Auto-Buy */}
            <section className="rounded-2xl border border-cyan-500/30 bg-[#0e1526] p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img
                    src={TFT_ICON_URL}
                    alt="Teamfight Tactics"
                    className="h-10 w-10 rounded-xl object-cover border border-cyan-400/40 bg-white"
                  />
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      2. วิธีเติมพอยต์ &amp; ซื้อไอดี Teamfight Tactics (TFT) อัตโนมัติ
                    </h2>
                    <p className="text-xs text-slate-400">
                      กดซื้อด้วยพอยต์และรับรหัส id:password:reward ในหน้าประวัติการสั่งซื้อทันที 24 ชม.
                    </p>
                  </div>
                </div>
                <Link
                  to="/account/topup"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/45 bg-cyan-500/15 px-3.5 py-2 font-display text-xs font-bold text-cyan-300 hover:bg-cyan-500/25 transition"
                >
                  <Wallet className="h-4 w-4" />
                  เติมพอยต์เข้ากระเป๋า
                </Link>
              </div>

              {embedUrl && (
                <div className="space-y-2">
                  <div className="relative aspect-video w-full max-w-2xl overflow-hidden rounded-xl border border-slate-800 bg-black">
                    <iframe
                      src={embedUrl}
                      title="วิดีโอตัวอย่างวิธีใช้งานไอดี TFT"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      className="h-full w-full"
                    />
                  </div>
                  <a
                    href={youtubeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-400 hover:text-rose-300"
                  >
                    <Youtube className="h-4 w-4" />
                    เปิดดูบน YouTube
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              )}

              <div className="rounded-xl border border-slate-800 bg-[#080c14] p-4 text-xs sm:text-sm leading-relaxed text-slate-200 whitespace-pre-wrap">
                {settings?.tft_guide_text ||
                  '1. สมัครสมาชิก / เข้าสู่ระบบ แล้วเติมพอยต์ที่หน้า "เติมเงินเข้ากระเป๋า"\n2. เลือกจิบิ TFT ที่มีของและกด "ซื้อทันที"\n3. รับข้อมูล id:password:reward ได้ทันทีในหน้า "ประวัติการสั่งซื้อ"'}
              </div>

              <div className="flex flex-wrap gap-2.5">
                <Link
                  to="/tft"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2 font-display text-xs font-extrabold text-white hover:brightness-110 transition"
                >
                  ไปหน้าสินค้า TFT
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link
                  to="/account/history"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800 transition"
                >
                  ดูประวัติการสั่งซื้อ
                </Link>
              </div>
            </section>
          </div>
        )}
      </main>

      <AuthModal
        open={authModalOpen}
        turnstileSiteKey={settings?.turnstile_site_key || ''}
        onClose={() => setAuthModalOpen(false)}
        onAuthed={(u) => {
          setUser(u);
          loadUser();
        }}
      />
      <ContactModal
        open={contactOpen}
        onClose={() => setContactOpen(false)}
        summaryText="สวัสดีครับ ต้องการสอบถามข้อมูลกับร้าน REXIZSHOP ครับ"
        settings={settings}
      />
    </div>
  );
}
