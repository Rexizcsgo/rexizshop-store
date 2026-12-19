import { X, BookOpen, ExternalLink, Youtube } from 'lucide-react';
import { getYoutubeEmbedUrl } from '../api.js';

export default function TftGuideModal({ open, onClose, guideText = '', youtubeUrl = '' }) {
  if (!open) return null;

  const embedUrl = getYoutubeEmbedUrl(youtubeUrl);
  const cleanUrl = String(youtubeUrl || '').trim();
  const cleanText = String(guideText || '').trim();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-700/80 bg-[#0d1321] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-800 bg-[#0d1321]/95 px-5 py-4 backdrop-blur">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400/15 border border-amber-400/35 text-amber-300">
              <BookOpen className="h-4.5 w-4.5" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-white">
                ตัวอย่าง &amp; วิธีใช้งานไอดี TFT
              </h3>
              <p className="text-[11px] text-slate-400">
                ขั้นตอนหลังสั่งซื้อและรับรหัส (ID:Pass:chibi)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-slate-800/80 p-2 text-slate-300 hover:bg-slate-700 hover:text-white"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {embedUrl && (
            <div className="space-y-2">
              <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-slate-800 bg-black">
                <iframe
                  src={embedUrl}
                  title="ตัวอย่างวิธีใช้งานไอดี TFT"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="h-full w-full"
                />
              </div>
              <div className="flex justify-end">
                <a
                  href={cleanUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-400 hover:text-rose-300"
                >
                  <Youtube className="h-4 w-4" />
                  เปิดดูบน YouTube
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          )}

          {!embedUrl && cleanUrl && /^https?:\/\//i.test(cleanUrl) && (
            <a
              href={cleanUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs font-bold text-rose-300 hover:bg-rose-500/20"
            >
              <span className="inline-flex items-center gap-2">
                <Youtube className="h-4 w-4" />
                ดูวิดีโอตัวอย่าง / คู่มือการใช้งาน
              </span>
              <ExternalLink className="h-4 w-4" />
            </a>
          )}

          {cleanText ? (
            <div className="rounded-xl border border-slate-800 bg-[#090e1a] p-4 text-xs sm:text-sm leading-relaxed text-slate-200 space-y-2">
              {cleanText.split('\n').map((line, idx) => {
                const warnRegex = /(อย่าลืมอัดวิด[ีิ]โอก่อนสั่งซื้อ\*?)/g;
                const parts = line.split(warnRegex);
                return (
                  <div key={idx} className="whitespace-pre-wrap">
                    {parts.map((part, pi) =>
                      warnRegex.test(part) ? (
                        <span key={pi} className="font-extrabold text-rose-400">
                          {part}
                        </span>
                      ) : (
                        <span key={pi}>{part}</span>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            !cleanUrl && (
              <div className="rounded-xl border border-slate-800 bg-[#090e1a] p-6 text-center text-xs text-slate-400">
                ยังไม่ได้ตั้งค่าข้อความตัวอย่าง/วิธีใช้งาน (แอดมินสามารถตั้งค่าได้ที่หน้า /admin → TFT)
              </div>
            )
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl bg-slate-800 py-2.5 text-xs font-bold text-slate-200 hover:bg-slate-700"
          >
            ปิดหน้าต่าง
          </button>
        </div>
      </div>
    </div>
  );
}
