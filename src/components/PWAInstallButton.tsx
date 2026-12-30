import React, { useState } from 'react';
import { Download, MoreVertical, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'banner';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [dismissedBanner, setDismissedBanner] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleActionClick = () => {
    if (isInstallable) {
      void install();
    } else {
      setShowGuideModal(true);
    }
  };

  const guideModal = showGuideModal ? (
    <div
      className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-4"
      onClick={() => setShowGuideModal(false)}
    >
      <div
        dir="rtl"
        className="w-full max-w-sm rounded-2xl bg-white p-5 sm:p-6 shadow-2xl border border-neutral-200 space-y-4 max-h-[90dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img
              src="/pwa-192x192.png"
              alt="ئەپی ئەدمین"
              className="w-11 h-11 rounded-xl border border-neutral-200 object-contain bg-white p-1 shrink-0"
            />
            <div>
              <h3 className="text-sm sm:text-base font-bold text-neutral-900">
                {isIOS ? 'دابەزاندنی ئەپی ئەدمین لەسەر ئایفۆن' : 'دابەزاندنی ئەپی ئەدمین'}
              </h3>
              <p className="text-xs text-neutral-500">
                تەنها داشبۆردی ئەدمین وەک ئەپ دادەبەزێت
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowGuideModal(false)}
            className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100 cursor-pointer"
            aria-label="داخستن"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isIOS ? (
          <ol className="space-y-3 text-xs sm:text-sm text-neutral-700 leading-relaxed">
            <li className="flex items-start gap-2.5 bg-neutral-50 rounded-xl p-3 border border-neutral-200/80">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#A97250] text-white text-xs font-bold">
                ١
              </span>
              <div className="flex-1">
                لەناو براوزەری <strong>Safari</strong> دڵنیابە لەوەی لە پەڕەی <strong>ئەدمین</strong> دایت و کلیک لە دوگمەی{' '}
                <span className="inline-flex items-center gap-1 font-bold text-neutral-900">
                  <Share className="w-3.5 h-3.5 text-[#A97250]" />
                  Share
                </span>{' '}
                بکە.
              </div>
            </li>
            <li className="flex items-start gap-2.5 bg-neutral-50 rounded-xl p-3 border border-neutral-200/80">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#A97250] text-white text-xs font-bold">
                ٢
              </span>
              <div className="flex-1">
                بڕۆ خوارەوە و{' '}
                <span className="inline-flex items-center gap-1 font-bold text-neutral-900">
                  <PlusSquare className="w-3.5 h-3.5 text-[#A97250]" />
                  Add to Home Screen
                </span>{' '}
                هەڵبژێرە، پاشان کلیک لە <strong>Add</strong> بکە.
              </div>
            </li>
          </ol>
        ) : (
          <ol className="space-y-3 text-xs sm:text-sm text-neutral-700 leading-relaxed">
            <li className="flex items-start gap-2.5 bg-neutral-50 rounded-xl p-3 border border-neutral-200/80">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#A97250] text-white text-xs font-bold">
                ١
              </span>
              <div className="flex-1">
                لەناو براوزەری <strong>Chrome</strong> یان <strong>Edge</strong> ئەم پەڕەیەی ئەدمین بکەرەوە و کلیک لە لیستی{' '}
                <span className="inline-flex items-center gap-0.5 font-bold text-neutral-900">
                  <MoreVertical className="w-3.5 h-3.5 text-[#A97250]" />
                  Menu
                </span>{' '}
                (یان نیشانەی دابەزاندن لە تەنیشت لینکەکە) بکە.
              </div>
            </li>
            <li className="flex items-start gap-2.5 bg-neutral-50 rounded-xl p-3 border border-neutral-200/80">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#A97250] text-white text-xs font-bold">
                ٢
              </span>
              <div className="flex-1">
                بژاردەی <strong>Install app</strong> یان <strong>Add to Home screen</strong> هەڵبژێرە. دواتر هەرکاتێک ئەپەکە بکەیتەوە ڕاستەوخۆ داشبۆردی ئەدمین دەکرێتەوە.
              </div>
            </li>
          </ol>
        )}

        <button
          type="button"
          onClick={() => setShowGuideModal(false)}
          className="w-full py-3 rounded-xl bg-[#A97250] hover:bg-[#915E3F] text-white text-sm font-bold transition-colors cursor-pointer"
        >
          تێگەیشتم
        </button>
      </div>
    </div>
  ) : null;

  if (variant === 'banner') {
    if (dismissedBanner) return guideModal;
    return (
      <>
        <div className="no-print sm:hidden max-w-[1360px] mx-auto bg-white border border-[#A97250]/35 rounded-xl px-3.5 py-2.5 shadow-xs flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/pwa-192x192.png"
              alt="ئەپی داشبۆردی ئەدمین"
              className="w-9 h-9 rounded-lg border border-neutral-200 bg-white p-0.5 object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="text-xs font-bold text-neutral-900 truncate">
                ئەپی داشبۆردی ئەدمین
              </div>
              <div className="text-[11px] text-neutral-500 truncate">
                دابەزێنە سەر مۆبایل بۆ کردنەوەی خێرای ئەدمین
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleActionClick}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-[#A97250] hover:bg-[#915E3F] text-white text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              دابەزاندن
            </button>
            <button
              type="button"
              onClick={() => setDismissedBanner(true)}
              className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-600 hover:bg-neutral-100 cursor-pointer"
              aria-label="داخستن"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        {guideModal}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={handleActionClick}
        aria-label="دابەزاندنی ئەپی ئەدمین"
        className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 sm:py-1.5 text-xs font-semibold text-[#8C5A3B] bg-[#A97250]/10 hover:bg-[#A97250]/20 border border-[#A97250]/35 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Smartphone className="w-3.5 h-3.5" />
        <span>دابەزاندنی ئەپ</span>
      </button>
      {guideModal}
    </>
  );
};
