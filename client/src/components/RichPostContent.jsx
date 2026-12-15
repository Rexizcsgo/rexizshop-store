import { getYoutubeEmbedUrl } from '../api.js';

const COLOR_MAP = {
  yellow: 'text-amber-300 font-semibold',
  gold: 'text-amber-300 font-semibold',
  cyan: 'text-cyan-300 font-semibold',
  blue: 'text-sky-300 font-semibold',
  green: 'text-emerald-300 font-semibold',
  red: 'text-rose-400 font-semibold',
};

function isSafeUrl(url = '') {
  const s = String(url || '').trim();
  return /^https?:\/\//i.test(s) || s.startsWith('/');
}

/**
 * Parses inline tokens:
 * - **bold**
 * - [yellow]...[/yellow], [cyan]...[/cyan], [green]...[/green], [red]...[/red]
 * - [link=URL]label[/link]
 */
function renderInline(text, keyPrefix = 'in') {
  const tokenRegex =
    /(\*\*[^*]+\*\*|\[(yellow|gold|cyan|blue|green|red)\][\s\S]*?\[\/\2\]|\[link=([^\]]+)\]([\s\S]*?)\[\/link\])/gi;

  const parts = [];
  let lastIndex = 0;
  let match;
  let idx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    const full = match[0];
    if (full.startsWith('**') && full.endsWith('**')) {
      parts.push(
        <strong key={`${keyPrefix}-b-${idx++}`} className="font-extrabold text-white">
          {renderInline(full.slice(2, -2), `${keyPrefix}-bi-${idx}`)}
        </strong>
      );
    } else if (match[2]) {
      const colorName = match[2].toLowerCase();
      const inner = full.slice(colorName.length + 2, -(colorName.length + 3));
      parts.push(
        <span key={`${keyPrefix}-c-${idx++}`} className={COLOR_MAP[colorName] || 'text-amber-300'}>
          {renderInline(inner, `${keyPrefix}-ci-${idx}`)}
        </span>
      );
    } else if (match[3] !== undefined) {
      const href = match[3].trim();
      const label = (match[4] || href).trim();
      if (isSafeUrl(href)) {
        parts.push(
          <a
            key={`${keyPrefix}-l-${idx++}`}
            href={href}
            target={href.startsWith('/') ? undefined : '_blank'}
            rel={href.startsWith('/') ? undefined : 'noopener noreferrer'}
            className="font-semibold text-cyan-300 underline decoration-cyan-500/50 underline-offset-2 hover:text-cyan-200"
          >
            {label}
          </a>
        );
      } else {
        parts.push(label);
      }
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

/**
 * XSS-safe rich content renderer for Events & Articles.
 * Supports:
 * - ## Heading
 * - **bold**
 * - [yellow]...[/yellow], [cyan]...[/cyan], [green]...[/green], [red]...[/red]
 * - [img]URL[/img]
 * - [video]YouTube_URL_or_MP4_URL[/video]
 * - [link=URL]text[/link]
 */
export default function RichPostContent({ content = '' }) {
  const raw = String(content || '');
  if (!raw.trim()) {
    return <p className="text-slate-400">ไม่มีรายละเอียดเพิ่มเติม</p>;
  }

  // Split by block media tags [img]...[/img] and [video]...[/video]
  const blockRegex = /(\[img\][^\[]+\[\/img\]|\[video\][^\[]+\[\/video\])/gi;
  const segments = raw.split(blockRegex);

  return (
    <div className="space-y-3 text-xs sm:text-sm leading-relaxed text-slate-200">
      {segments.map((seg, sIdx) => {
        if (!seg) return null;

        const imgMatch = seg.match(/^\[img\]([\s\S]+)\[\/img\]$/i);
        if (imgMatch) {
          const url = imgMatch[1].trim();
          if (!isSafeUrl(url)) return null;
          return (
            <div
              key={`img-${sIdx}`}
              className="overflow-hidden rounded-xl border border-slate-800 bg-[#070b13]"
            >
              <img
                src={url}
                alt="ภาพประกอบบทความ"
                loading="lazy"
                className="w-full h-auto object-contain"
              />
            </div>
          );
        }

        const vidMatch = seg.match(/^\[video\]([\s\S]+)\[\/video\]$/i);
        if (vidMatch) {
          const url = vidMatch[1].trim();
          if (!isSafeUrl(url)) return null;
          const ytEmbed = getYoutubeEmbedUrl(url);
          if (ytEmbed) {
            return (
              <div
                key={`yt-${sIdx}`}
                className="relative aspect-video w-full overflow-hidden rounded-xl border border-slate-800 bg-black"
              >
                <iframe
                  src={ytEmbed}
                  title="วิดีโอประกอบบทความ"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="h-full w-full"
                />
              </div>
            );
          }
          return (
            <div
              key={`vid-${sIdx}`}
              className="overflow-hidden rounded-xl border border-slate-800 bg-black"
            >
              <video src={url} controls className="w-full max-h-[420px]" />
            </div>
          );
        }

        // Plain / inline-formatted text lines
        const lines = seg.split('\n');
        return (
          <div key={`txt-${sIdx}`} className="space-y-1.5">
            {lines.map((line, lIdx) => {
              const trimmed = line.trim();
              if (!trimmed) return <div key={`sp-${lIdx}`} className="h-1.5" />;
              if (trimmed.startsWith('## ')) {
                return (
                  <h3
                    key={`h-${lIdx}`}
                    className="pt-2 font-display text-base sm:text-lg font-extrabold text-amber-300"
                  >
                    {renderInline(trimmed.slice(3), `h-${sIdx}-${lIdx}`)}
                  </h3>
                );
              }
              return (
                <p key={`p-${lIdx}`} className="whitespace-pre-wrap break-words">
                  {renderInline(line, `p-${sIdx}-${lIdx}`)}
                </p>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
