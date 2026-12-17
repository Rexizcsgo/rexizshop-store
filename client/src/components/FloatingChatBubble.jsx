import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { MessageCircle, X, ExternalLink, Headphones } from 'lucide-react';
import { api } from '../api.js';

function MessengerIcon({ className = 'h-5 w-5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 2C6.36 2 2 6.13 2 11.7c0 2.91 1.19 5.44 3.14 7.17.16.14.26.35.27.57l.05 1.78c.02.57.61.94 1.13.71l1.98-.87c.17-.08.36-.1.55-.06.91.25 1.87.38 2.88.38 5.64 0 10-4.13 10-9.7C22 6.13 17.64 2 12 2zm5.98 7.53-2.94 4.66a1.5 1.5 0 0 1-2.17.4l-2.34-1.75a.6.6 0 0 0-.72 0l-3.16 2.4c-.42.32-.97-.18-.69-.63l2.94-4.66a1.5 1.5 0 0 1 2.17-.4l2.34 1.75a.6.6 0 0 0 .72 0l3.16-2.4c.42-.32.97.18.69.63z" />
    </svg>
  );
}

function DiscordIcon({ className = 'h-5 w-5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

export default function FloatingChatBubble() {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState(null);

  useEffect(() => {
    if (pathname.startsWith('/admin')) return;
    let mounted = true;
    api
      .getPublicSettings()
      .then((res) => {
        if (mounted) setSettings(res || {});
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [pathname]);

  // Hide on admin panel so it never covers save/action buttons
  if (pathname.startsWith('/admin')) return null;

  const fbUrl = settings?.contact_facebook_url || '';
  const fbName = settings?.contact_facebook_name || 'Facebook ส่วนตัว (ตอบไวสุด)';
  const fanpageUrl = settings?.contact_fanpage_url || '';
  const fanpageName = settings?.contact_fanpage_name || 'Fanpage REXIZSHOP';
  const discordUrl = settings?.contact_discord_url || '';
  const discordName = settings?.contact_discord_name || 'Discord ร้าน';

  const channels = [
    fbUrl && {
      key: 'fb',
      label: fbName,
      sub: 'ตอบไวที่สุด • สอบถาม / ซื้อไอดี / ผ่อนชำระ',
      href: fbUrl,
      iconEl: (
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#00B2FF] to-[#006AFF] text-white shadow-md">
          <MessengerIcon className="h-5 w-5" />
        </div>
      ),
      badge: 'แนะนำ',
    },
    fanpageUrl && {
      key: 'fanpage',
      label: fanpageName,
      sub: 'ทักแชทเพจทางการของร้าน',
      href: fanpageUrl,
      iconEl: (
        <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-amber-400/40 bg-slate-950 shadow-md">
          <img
            src="/rexizshop-logo.png"
            alt="Fanpage REXIZSHOP"
            className="h-full w-full object-cover"
          />
        </div>
      ),
    },
    discordUrl && {
      key: 'discord',
      label: discordName,
      sub: 'เข้าร่วมเซิร์ฟเวอร์ Discord ร้าน',
      href: discordUrl,
      iconEl: (
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#5865F2] text-white shadow-md">
          <DiscordIcon className="h-5 w-5" />
        </div>
      ),
    },
  ].filter(Boolean);

  if (channels.length === 0) return null;

  return (
    <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-3">
      {open && (
        <div className="w-72 sm:w-80 overflow-hidden rounded-2xl border border-cyan-500/35 bg-[#0c1322]/95 shadow-2xl shadow-black/70 backdrop-blur-xl">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-gradient-to-r from-cyan-500/15 via-blue-500/10 to-transparent px-4 py-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-500/20 text-cyan-300 border border-cyan-400/30">
                <Headphones className="h-4 w-4" />
              </div>
              <div>
                <div className="font-display text-sm font-extrabold text-white">
                  ติดต่อแอดมิน REXIZSHOP
                </div>
                <div className="text-[11px] text-emerald-300 flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  สอบถามได้ตลอดเวลา
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              aria-label="ปิดหน้าต่างติดต่อ"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="p-3 space-y-2">
            {channels.map((ch) => (
              <a
                key={ch.key}
                href={ch.href}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-center justify-between gap-2.5 rounded-xl border border-slate-800 bg-slate-900/80 p-2.5 transition hover:border-cyan-400/50 hover:bg-slate-800/90"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {ch.iconEl}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-display text-xs font-bold text-white group-hover:text-cyan-200">
                        {ch.label}
                      </span>
                      {ch.badge && (
                        <span className="shrink-0 rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-300 border border-emerald-400/30">
                          {ch.badge}
                        </span>
                      )}
                    </div>
                    <div className="truncate text-[10px] text-slate-400">{ch.sub}</div>
                  </div>
                </div>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-500 group-hover:text-cyan-300" />
              </a>
            ))}
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="ติดต่อแอดมิน"
        className="group relative flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-cyan-400 via-blue-500 to-indigo-600 text-white shadow-xl shadow-cyan-500/30 ring-2 ring-cyan-300/40 transition hover:scale-105 active:scale-95"
      >
        {!open && (
          <span className="absolute -top-0.5 -right-0.5 flex h-3.5 w-3.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-3.5 w-3.5 rounded-full bg-emerald-400 ring-2 ring-[#070a11]" />
          </span>
        )}
        {open ? (
          <X className="h-6 w-6" />
        ) : (
          <MessageCircle className="h-6 w-6" />
        )}
      </button>
    </div>
  );
}
