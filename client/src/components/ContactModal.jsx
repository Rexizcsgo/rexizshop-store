import { useEffect, useState } from 'react';
import { X, Copy, Check, MessageCircle, ExternalLink, FileText } from 'lucide-react';

function MessengerIcon({ className = 'h-6 w-6' }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 2C6.477 2 2 6.145 2 11.259c0 2.913 1.454 5.512 3.726 7.21V22l3.405-1.869c.909.252 1.872.388 2.869.388 5.523 0 10-4.145 10-9.26C22 6.145 17.523 2 12 2zm1.008 12.463-2.548-2.717-4.97 2.717 5.467-5.803 2.61 2.717 4.908-2.717-5.467 5.803z" />
    </svg>
  );
}

function DiscordIcon({ className = 'h-6 w-6' }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

export default function ContactModal({ open, onClose, summaryText, settings }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || !summaryText) return;
    setCopied(false);
    // Auto-copy ready-to-paste summary when modal opens
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(summaryText)
        .then(() => setCopied(true))
        .catch(() => {});
    }
  }, [open, summaryText]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // fallback
    }
  };

  const channels = [
    {
      type: 'facebook',
      label: settings?.contact_facebook_name || 'Facebook ส่วนตัว',
      url: settings?.contact_facebook_url,
      primary: true,
      sub: 'แนะนำ • ตอบไวที่สุด (แจ้งเตือนตลอด)',
    },
    {
      type: 'fanpage',
      label: settings?.contact_fanpage_name || 'Fanpage REXIZSHOP',
      url: settings?.contact_fanpage_url,
      primary: false,
      sub: 'ทักแชทเพจ REXIZSHOP',
    },
    {
      type: 'discord',
      label: settings?.contact_discord_name || 'Discord REXIZSHOP',
      url: settings?.contact_discord_url,
      primary: false,
      sub: 'ทักแชท / เปิดตั๋วผ่าน Discord',
    },
    {
      type: 'line',
      label: settings?.contact_line_name || 'LINE Official',
      url: settings?.contact_line_url,
      primary: false,
      sub: 'ติดต่อผ่าน LINE',
    },
  ].filter((c) => c.url && c.url.trim() && c.url.trim() !== 'https://m.me/');

  const hasValidFanpage =
    settings?.contact_fanpage_url && settings.contact_fanpage_url.trim().length > 8;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0d1321] shadow-2xl shadow-cyan-950/50"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <MessageCircle className="h-5 w-5 text-cyan-400" />
            <h3 className="font-display text-lg font-bold text-white">ติดต่อซื้อ / สอบถาม</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Auto-copied summary box */}
          <div className="rounded-xl border border-cyan-500/30 bg-slate-900/90 p-3.5">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-cyan-300">
                ข้อความสำหรับส่งให้ร้าน
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/15 px-2.5 py-1 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/25 transition"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="text-emerald-300">คัดลอกแล้ว!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>คัดลอก</span>
                  </>
                )}
              </button>
            </div>
            <p className="whitespace-pre-wrap break-words rounded-lg bg-[#080c14] p-2.5 text-xs leading-relaxed text-slate-200 border border-slate-800">
              {summaryText}
            </p>
            <p className="mt-2 text-[11px] text-slate-400">
              กดเลือกช่องทางด้านล่างแล้วกด <strong className="text-slate-200">วาง (Paste)</strong> ในแชทได้เลย
            </p>
          </div>

          {/* Contact buttons */}
          <div className="space-y-2.5">
            {channels.length > 0 ? (
              channels.map((ch, idx) => (
                <a
                  key={idx}
                  href={ch.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`flex w-full items-center justify-between rounded-xl px-4 py-3.5 font-semibold transition ${
                    ch.primary
                      ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-lg shadow-cyan-500/25 hover:brightness-110'
                      : 'border border-slate-700 bg-slate-800/80 text-slate-100 hover:border-cyan-500/50 hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {ch.type === 'facebook' && (
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white">
                        <MessengerIcon className="h-5 w-5" />
                      </div>
                    )}
                    {ch.type === 'fanpage' && (
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 border border-amber-400/30 p-1">
                        <img
                          src="/rexizshop-logo.png"
                          alt="REXIZSHOP"
                          className="h-full w-full object-contain"
                        />
                      </div>
                    )}
                    {ch.type === 'discord' && (
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/25 text-indigo-300 border border-indigo-400/35">
                        <DiscordIcon className="h-5 w-5" />
                      </div>
                    )}
                    {ch.type === 'line' && (
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
                        <MessageCircle className="h-5 w-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-sm truncate">{ch.label}</div>
                      <div className={`text-[11px] ${ch.primary ? 'text-cyan-100' : 'text-slate-400'}`}>
                        {ch.sub}
                      </div>
                    </div>
                  </div>
                  <ExternalLink className="h-4 w-4 shrink-0" />
                </a>
              ))
            ) : (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
                {hasValidFanpage
                  ? 'กรุณาตั้งค่าลิงก์เพจในหน้า Admin → ตั้งค่าร้าน'
                  : 'ยังไม่ได้ตั้งค่าลิงก์ช่องทางติดต่อในหน้า Admin → ตั้งค่าร้าน (สามารถคัดลอกข้อความด้านบนส่งให้เพจ REXIZSHOP ได้เลย)'}
              </div>
            )}

            {settings?.contract_site_url && (
              <a
                href={settings.contract_site_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/20 transition"
              >
                <FileText className="h-4 w-4" />
                <span>ตัวอย่าง สัญญาผ่อนชำระไอดีเกม Golden Spatula</span>
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
