import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  ExternalLink,
  ImageDown,
  Loader2,
  Send,
  X,
} from 'lucide-react';
import {
  buildKsyBookmarkletCode,
  buildKsyPayload,
  getQuickCopyFields,
  KSY_APPLICATION_URL,
} from '../lib/ksyTransfer';
import { getFullName, type SubmissionAttachment, type SubmissionRecord } from '../types/form';

interface KsyTransferModalProps {
  submission: SubmissionRecord | null;
  attachments: SubmissionAttachment[];
  loadingAttachments: boolean;
  onClose: () => void;
  onDownloadImages: (sub: SubmissionRecord) => void;
}

export const KsyTransferModal: React.FC<KsyTransferModalProps> = ({
  submission,
  attachments,
  loadingAttachments,
  onClose,
  onDownloadImages,
}) => {
  const bookmarkLinkRef = useRef<HTMLAnchorElement>(null);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied_full' | 'copied_text' | 'error'>(
    'idle'
  );
  const [copiedBookmarklet, setCopiedBookmarklet] = useState(false);
  const [copiedFieldKey, setCopiedFieldKey] = useState<string | null>(null);
  const [showManualFields, setShowManualFields] = useState(false);

  const bookmarkletCode = useMemo(() => buildKsyBookmarkletCode(), []);

  // Safely attach javascript: URL via DOM ref to avoid React 19 javascript: href warnings
  useEffect(() => {
    if (bookmarkLinkRef.current && submission) {
      bookmarkLinkRef.current.setAttribute('href', bookmarkletCode);
    }
  }, [bookmarkletCode, submission]);

  const copyTransferPayload = async (sub: SubmissionRecord, atts: SubmissionAttachment[]) => {
    const fullPayload = JSON.stringify(buildKsyPayload(sub, atts, true));
    try {
      await navigator.clipboard.writeText(fullPayload);
      setCopyStatus('copied_full');
      return;
    } catch {
      // Fallback: try copying text fields only if browser clipboard rejects large image data
      try {
        const textOnlyPayload = JSON.stringify(buildKsyPayload(sub, [], false));
        await navigator.clipboard.writeText(textOnlyPayload);
        setCopyStatus('copied_text');
        return;
      } catch {
        setCopyStatus('error');
      }
    }
  };

  // Automatically copy complete payload as soon as submission & its attachments are ready
  useEffect(() => {
    if (!submission || loadingAttachments) return;
    setCopyStatus('idle');
    void copyTransferPayload(submission, attachments);
  }, [submission, attachments, loadingAttachments]);

  if (!submission) return null;

  const quickFields = getQuickCopyFields(submission);
  const photoCount = attachments.length;

  const handleCopyBookmarkletCode = async () => {
    try {
      await navigator.clipboard.writeText(bookmarkletCode);
      setCopiedBookmarklet(true);
      setTimeout(() => setCopiedBookmarklet(false), 3000);
    } catch {
      setCopiedBookmarklet(false);
    }
  };

  const handleCopySingleField = async (key: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedFieldKey(key);
      setTimeout(() => setCopiedFieldKey(null), 1800);
    } catch {
      setCopiedFieldKey(null);
    }
  };

  return (
    <div
      dir="rtl"
      className="no-print fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
    >
      <div className="bg-white border border-neutral-200 rounded-t-xl sm:rounded-lg w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-neutral-900 flex items-center gap-2">
              <Send className="w-4 h-4 text-[#A97250] shrink-0" />
              گواستنەوەی فۆرم بۆ ksy.krd/application
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5 truncate">
              {getFullName(submission) || submission.id}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="داخستن"
            className="p-1.5 text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto text-right">
          {/* Status of automatic copy */}
          {loadingAttachments ? (
            <div className="bg-neutral-50 border border-neutral-200 rounded-md px-4 py-3 flex items-center gap-2.5 text-xs font-medium text-neutral-700">
              <Loader2 className="w-4 h-4 animate-spin text-[#A97250]" />
              ئامادەکردنی زانیاری و وێنەکانی فۆرمەکە...
            </div>
          ) : copyStatus === 'copied_full' ? (
            <div className="bg-emerald-50 border border-emerald-200 rounded-md px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900">
                <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  هەموو زانیارییەکان ({quickFields.length} خانە
                  {photoCount > 0 ? ` + ${photoCount} وێنە` : ''}) کۆپیکران و ئامادەن بۆ گواستنەوە!
                </span>
              </div>
              <button
                type="button"
                onClick={() => void copyTransferPayload(submission, attachments)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-white border border-emerald-300 hover:bg-emerald-100 rounded cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                دووبارە کۆپیکردن
              </button>
            </div>
          ) : copyStatus === 'copied_text' ? (
            <div className="bg-amber-50 border border-amber-200 rounded-md px-4 py-3 text-xs font-medium text-amber-900 space-y-2">
              <div>
                هەموو زانیارییە نووسراوەکان کۆپیکران. وێنەکان لە ڕێگەی دوگمەی خوارەوە دابەزێنە و
                هەڵیانبژێرە.
              </div>
              {photoCount > 0 && (
                <button
                  type="button"
                  onClick={() => onDownloadImages(submission)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded cursor-pointer"
                >
                  <ImageDown className="w-3.5 h-3.5" />
                  داگرتنی وێنەکانی ئەم فۆرمە ({photoCount})
                </button>
              )}
            </div>
          ) : (
            <div className="bg-neutral-50 border border-neutral-200 rounded-md px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-neutral-700">
                کلیک لە دوگمەی کۆپیکردن بکە بۆ ئامادەکردنی زانیارییەکان:
              </span>
              <button
                type="button"
                onClick={() => void copyTransferPayload(submission, attachments)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#A97250] hover:bg-[#915E3F] rounded-md cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                کۆپیکردنی فۆرم بۆ ksy.krd
              </button>
            </div>
          )}

          {/* Step 1: One-time Bookmarklet setup */}
          <div className="border border-neutral-200 rounded-lg p-4 space-y-3 bg-neutral-50/70">
            <div className="text-xs font-bold text-neutral-900">
              هەنگاوی ١ (تەنها یەک جار بۆ هەمیشە لە کۆمپیوتەر): دانانی دوگمەی پڕکردنەوەی خۆکار
            </div>
            <p className="text-xs text-neutral-600 leading-relaxed">
              ئەم دوگمە قاوەییەی خوارەوە ڕابکێشە سەر شریتی <strong className="text-neutral-800">Bookmarks</strong> لە سەرەوەی وێبگەڕەکەت (بۆ دەرخستنی شریتی Bookmarks لە کڕۆم: <span dir="ltr" className="font-mono font-semibold">Ctrl+Shift+B</span>):
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
              <a
                ref={bookmarkLinkRef}
                onClick={(e) => e.preventDefault()}
                draggable
                title="ئەمە ڕابکێشە سەر شریتی Bookmarks ی وێبگەڕەکەت"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#A97250] hover:bg-[#915E3F] rounded-md cursor-grab active:cursor-grabbing select-none"
              >
                <Bookmark className="w-3.5 h-3.5" />
                پڕکردنەوەی ksy.krd
              </a>
              <button
                type="button"
                onClick={() => void handleCopyBookmarkletCode()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-neutral-700 bg-white border border-neutral-300 hover:bg-neutral-100 rounded-md cursor-pointer"
              >
                {copiedBookmarklet ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                    کۆدی Bookmark کۆپیکرا
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    کۆپیکردنی کۆدی Bookmark
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Step 2: Open ksy.krd/application and click bookmark */}
          <div className="border border-neutral-200 rounded-lg p-4 space-y-3 bg-white">
            <div className="text-xs font-bold text-neutral-900">
              هەنگاوی ٢ (بۆ هەر فۆرمێک): کردنەوەی پەڕەی ksy.krd و پڕکردنەوە بە یەک کلیک
            </div>
            <p className="text-xs text-neutral-600 leading-relaxed">
              پەڕەی <span dir="ltr" className="font-semibold text-neutral-800">ksy.krd/application</span> بکەوە؛ دوای کرانەوەی فۆرمەکە، کلیک لە بووکمارکی <strong className="text-neutral-900">«پڕکردنەوەی ksy.krd»</strong> بکە تا هەموو خانەکان و وێنەکان خۆکارانە پڕ ببنەوە.
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href={KSY_APPLICATION_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-neutral-900 hover:bg-neutral-800 rounded-md transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                کردنەوەی پەڕەی ksy.krd/application
              </a>
              {photoCount > 0 && (
                <button
                  type="button"
                  onClick={() => onDownloadImages(submission)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-md cursor-pointer"
                >
                  <ImageDown className="w-3.5 h-3.5" />
                  داگرتنی وێنەکان ({photoCount})
                </button>
              )}
            </div>
          </div>

          {/* Optional Quick Manual Field Copy Drawer (great for mobile phones) */}
          <div className="border border-neutral-200 rounded-lg overflow-hidden">
            <button
              type="button"
              onClick={() => setShowManualFields((v) => !v)}
              className="w-full px-4 py-3 bg-neutral-50 hover:bg-neutral-100 flex items-center justify-between text-xs font-bold text-neutral-800 cursor-pointer"
            >
              <span>کۆپیکردنی خێرای خانەکان بە جیا (گونجاو بۆ مۆبایل)</span>
              <span className="text-[#A97250]">{showManualFields ? 'شاردنەوە' : 'پیشاندان'}</span>
            </button>

            {showManualFields && (
              <div className="divide-y divide-neutral-100 max-h-60 overflow-y-auto">
                {quickFields.map((item) => (
                  <div
                    key={item.label}
                    className="px-4 py-2 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="text-neutral-500 font-medium">{item.label}: </span>
                      <span className="font-semibold text-neutral-900 break-words">
                        {item.value}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopySingleField(item.label, item.value)}
                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded cursor-pointer"
                    >
                      {copiedFieldKey === item.label ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-700" />
                          کۆپیکرا
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          کۆپی
                        </>
                      )}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-neutral-200 bg-neutral-50 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-neutral-700 bg-white border border-neutral-300 hover:bg-neutral-100 rounded-md cursor-pointer"
          >
            داخستن
          </button>
        </div>
      </div>
    </div>
  );
};
