import React from 'react';
import { ArrowUpLeft, Code2, Globe } from 'lucide-react';

const WHATSAPP_NUMBER_DISPLAY = '07515329774';
const WHATSAPP_URL = 'https://wa.me/9647515329774';
const WEBSITE_DISPLAY = 'shekhbzeny.xyz';
const WEBSITE_URL = 'https://shekhbzeny.xyz';

const WhatsAppIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    className={className}
  >
    <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.49 0 .14 5.35.14 11.92c0 2.1.55 4.15 1.59 5.96L0 24l6.3-1.65a11.9 11.9 0 0 0 5.75 1.47h.01c6.57 0 11.92-5.35 11.92-11.92 0-3.18-1.24-6.18-3.46-8.42Zm-8.46 18.33h-.01a9.89 9.89 0 0 1-5.04-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.46 4.44-9.9 9.91-9.9 2.65 0 5.13 1.03 7 2.9a9.84 9.84 0 0 1 2.9 7c0 5.46-4.45 9.9-9.91 9.9Zm5.43-7.41c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.08-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.21 3.08.15.2 2.1 3.21 5.08 4.5.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35Z" />
  </svg>
);

export const CreatorFooter: React.FC = () => {
  return (
    <footer className="no-print px-3 sm:px-6 pt-4 pb-8">
      <div className="max-w-[820px] mx-auto">
        <div className="creator-led-shell">
          {/* Synchronized Soft Backlit Blue LED Outer Halo */}
          <div aria-hidden="true" className="creator-led-halo">
            <div className="creator-led-beam" />
          </div>

          {/* Razor-Sharp Moving Blue LED Perimeter Frame */}
          <div className="creator-led-frame rounded-2xl p-[2px]">
            <div aria-hidden="true" className="creator-led-beam" />

            {/* Luxury Deep-Sapphire Obsidian Card */}
            <div className="relative z-10 overflow-hidden rounded-[14px] bg-gradient-to-l from-[#040c1b] via-[#081733] to-[#030916] px-4 py-4 sm:px-6 sm:py-5 text-white ring-1 ring-inset ring-blue-400/20">
              {/* Ultra-fine micro-dot luxury texture */}
              <div
                aria-hidden="true"
                className="creator-card-mesh pointer-events-none absolute inset-0 opacity-75"
              />

              {/* Subtle top specular reflection hairline */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-sky-300/50 to-transparent"
              />

              {/* Soft drifting sapphire ambient depth orbs */}
              <div
                aria-hidden="true"
                className="creator-aura-orb pointer-events-none absolute -top-16 -right-12 h-44 w-44 rounded-full bg-blue-600/30 blur-3xl"
              />
              <div
                aria-hidden="true"
                className="creator-aura-orb pointer-events-none absolute -bottom-16 left-8 h-40 w-40 rounded-full bg-sky-500/20 blur-3xl"
              />

              <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                {/* Creator Identity Crest */}
                <div className="flex items-center gap-3.5 sm:gap-4">
                  <div className="creator-emblem-float relative flex h-13 w-13 shrink-0 items-center justify-center">
                    <span
                      aria-hidden="true"
                      className="creator-ring-spin absolute inset-0 rounded-full border border-dashed border-sky-400/65"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute inset-1 rounded-full bg-blue-500/20 blur-sm"
                    />
                    <div className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 via-blue-600 to-indigo-900 text-white shadow-[0_0_20px_rgba(59,130,246,0.6)] ring-1 ring-white/25">
                      <Code2 className="h-5 w-5" />
                    </div>
                  </div>

                  <div className="text-right min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="h-[2px] w-4 rounded-full bg-gradient-to-l from-sky-400 to-blue-600/20"
                      />
                      <p className="text-[11px] sm:text-xs font-medium text-blue-200/85">
                        ئەم وێبسایتە دروستکراوە لەلایەن
                      </p>
                    </div>
                    <div
                      dir="ltr"
                      className="creator-name-shimmer text-base sm:text-[19px] font-extrabold tracking-tight leading-snug inline-block"
                    >
                      Mohammed Barzan Ali
                    </div>
                  </div>
                </div>

                {/* Hairline divider + Precision Glass Action Links */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:flex items-center gap-2.5 md:pr-5 md:border-r md:border-blue-400/20 shrink-0">
                  <a
                    href={WEBSITE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="creator-btn-shine group relative overflow-hidden inline-flex items-center justify-between sm:justify-center gap-2.5 rounded-xl border border-blue-400/35 bg-white/[0.06] hover:bg-blue-600/25 backdrop-blur-md px-3.5 py-2.5 text-xs sm:text-[13px] font-bold text-blue-50 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] transition-all duration-300 hover:-translate-y-0.5 hover:border-sky-300/75 hover:shadow-[0_6px_20px_-6px_rgba(59,130,246,0.6)]"
                  >
                    <span className="flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-500/20 border border-blue-400/35 text-sky-300 transition-transform duration-300 group-hover:scale-105">
                        <Globe className="h-3.5 w-3.5 transition-transform duration-300 group-hover:rotate-12" />
                      </span>
                      <span dir="ltr" className="tracking-wide">
                        {WEBSITE_DISPLAY}
                      </span>
                    </span>
                    <ArrowUpLeft className="h-3.5 w-3.5 text-sky-300/90 transition-transform duration-300 group-hover:-translate-x-0.5 group-hover:-translate-y-0.5" />
                  </a>

                  <a
                    href={WHATSAPP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="creator-btn-shine group relative overflow-hidden inline-flex items-center justify-between sm:justify-center gap-2.5 rounded-xl border border-emerald-400/35 bg-white/[0.06] hover:bg-emerald-600/25 backdrop-blur-md px-3.5 py-2.5 text-xs sm:text-[13px] font-bold text-emerald-50 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] transition-all duration-300 hover:-translate-y-0.5 hover:border-emerald-300/75 hover:shadow-[0_6px_20px_-6px_rgba(16,185,129,0.55)]"
                  >
                    <span className="flex items-center gap-2">
                      <span className="relative flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 transition-transform duration-300 group-hover:scale-105">
                        <WhatsAppIcon className="h-3.5 w-3.5" />
                        <span className="absolute -top-0.5 -right-0.5 flex h-2 w-2">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                        </span>
                      </span>
                      <span dir="ltr" className="tabular-nums tracking-wide">
                        {WHATSAPP_NUMBER_DISPLAY}
                      </span>
                    </span>
                    <ArrowUpLeft className="h-3.5 w-3.5 text-emerald-300/90 transition-transform duration-300 group-hover:-translate-x-0.5 group-hover:-translate-y-0.5" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
};
