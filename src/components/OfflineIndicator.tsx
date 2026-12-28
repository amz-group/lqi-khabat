import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      dir="rtl"
      role="status"
      className="no-print fixed left-3 right-3 sm:left-auto sm:right-4 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-50 flex items-center justify-center sm:justify-start gap-2 rounded-xl bg-amber-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-lg border border-amber-400/40"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>دۆخی بێ ئینتەرنێت — بۆ ناردنی فۆرمەکە پێویستت بە هێڵی ئینتەرنێتە.</span>
    </div>
  );
};
