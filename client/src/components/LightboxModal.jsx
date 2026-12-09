import { useEffect, useState } from 'react';
import { X, ZoomIn, ZoomOut, ChevronLeft, ChevronRight } from 'lucide-react';

export default function LightboxModal({ images = [], startIndex = 0, onClose }) {
  const [index, setIndex] = useState(startIndex);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    setIndex(startIndex);
    setZoomed(false);
  }, [startIndex]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && images.length > 1) {
        setIndex((i) => (i + 1) % images.length);
        setZoomed(false);
      }
      if (e.key === 'ArrowLeft' && images.length > 1) {
        setIndex((i) => (i - 1 + images.length) % images.length);
        setZoomed(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [images.length, onClose]);

  if (!images.length) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex flex-col bg-black/95 backdrop-blur-md"
      onClick={onClose}
    >
      {/* Top toolbar */}
      <div
        className="flex items-center justify-between px-4 py-3 text-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="text-xs font-medium text-slate-400">
          รูปที่ {index + 1} / {images.length} • กดที่ภาพเพื่อซูมเข้า/ออก
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setZoomed((z) => !z)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold hover:bg-slate-800"
          >
            {zoomed ? <ZoomOut className="h-4 w-4" /> : <ZoomIn className="h-4 w-4" />}
            {zoomed ? 'ย่อภาพ' : 'ซูมดูรายละเอียด'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-800 p-2 text-slate-300 hover:bg-slate-700 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Image viewport */}
      <div
        className={`relative flex-1 overflow-auto flex ${
          zoomed ? 'items-start justify-start p-4' : 'items-center justify-center p-2 sm:p-6'
        }`}
      >
        {images.length > 1 && !zoomed && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIndex((i) => (i - 1 + images.length) % images.length);
              }}
              className="fixed left-3 top-1/2 z-10 -translate-y-1/2 rounded-full bg-slate-900/80 p-2.5 text-white border border-slate-700 hover:bg-slate-800"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIndex((i) => (i + 1) % images.length);
              }}
              className="fixed right-3 top-1/2 z-10 -translate-y-1/2 rounded-full bg-slate-900/80 p-2.5 text-white border border-slate-700 hover:bg-slate-800"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          </>
        )}

        <img
          src={images[index]}
          alt={`Preview ${index + 1}`}
          onClick={(e) => {
            e.stopPropagation();
            setZoomed((z) => !z);
          }}
          className={
            zoomed
              ? 'max-w-none w-[1400px] h-auto cursor-zoom-out rounded-lg shadow-2xl mx-auto'
              : 'max-h-[85vh] max-w-full object-contain cursor-zoom-in rounded-lg shadow-2xl'
          }
        />
      </div>
    </div>
  );
}
