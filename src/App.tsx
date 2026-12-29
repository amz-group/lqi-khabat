import React, { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  LogOut,
  Printer,
  RotateCcw,
  Send,
} from 'lucide-react';
import { auth, checkIsAdminUser, signOutAdmin } from './lib/firebase';
import {
  checkMobileAlreadyRegistered,
  DuplicateMobileError,
  submitMembershipForm,
  SubmissionUserError,
} from './lib/submissionsApi';
import { exportSheetElementsToPdf } from './lib/pdfExport';
import { waitForImagesReady } from './lib/imageUtils';
import { sanitizeMobileInput, sanitizeNationalIdInput } from './lib/phoneUtils';
import {
  EMPTY_FORM_DATA,
  type LocalAttachmentDraft,
  type MembershipFormData,
} from './types/form';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PaperFormSheet, type PhotoValidationErrors } from './components/PaperFormSheet';
import { AdminDashboard } from './components/AdminDashboard';
import { CreatorFooter } from './components/CreatorFooter';
import { OfflineIndicator } from './components/OfflineIndicator';

function checkIsAdminRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const pathname = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  const hash = window.location.hash.replace(/\/+$/, '').toLowerCase();
  return (
    pathname === '/admin' ||
    pathname.endsWith('/admin') ||
    hash === '#/admin' ||
    hash === '#admin'
  );
}

function AppContent() {
  const [isAdminPage, setIsAdminPage] = useState<boolean>(() => checkIsAdminRoute());

  // Auth state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminCheckLoading, setAdminCheckLoading] = useState(false);

  // Public form state
  const [formData, setFormData] = useState<MembershipFormData>({ ...EMPTY_FORM_DATA });
  const [idPhotos, setIdPhotos] = useState<LocalAttachmentDraft[]>([]);
  const [personalPhoto, setPersonalPhoto] = useState<LocalAttachmentDraft | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof MembershipFormData, string>>>(
    {}
  );
  const [photoErrors, setPhotoErrors] = useState<PhotoValidationErrors>({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [mobileStatus, setMobileStatus] = useState<'idle' | 'checking' | 'available' | 'duplicate'>('idle');
  const duplicateMobileDetected = mobileStatus === 'duplicate';
  const [submittedRecord, setSubmittedRecord] = useState<{
    id: string;
    data: MembershipFormData;
    idPhotos: LocalAttachmentDraft[];
    personalPhoto: LocalAttachmentDraft | null;
  } | null>(null);
  const [exportingCopy, setExportingCopy] = useState(false);

  const submittedPdfRef = useRef<HTMLDivElement>(null);

  // Sync standalone /admin route on browser navigation
  useEffect(() => {
    const syncRoute = () => setIsAdminPage(checkIsAdminRoute());
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  const navigateToPublicForm = () => {
    window.history.pushState({}, '', '/');
    setIsAdminPage(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (currentUser) {
        setAdminCheckLoading(true);
        const ok = await checkIsAdminUser(currentUser);
        setIsAdmin(ok);
        setAdminCheckLoading(false);
      } else {
        setIsAdmin(false);
        setAdminCheckLoading(false);
      }
    });
    return unsubscribe;
  }, []);

  const handleFieldChange = <K extends keyof MembershipFormData>(
    field: K,
    value: MembershipFormData[K]
  ) => {
    setFormData((prev) => {
      if (field === 'educationLevel') {
        const lvl = value as MembershipFormData['educationLevel'];
        return {
          ...prev,
          educationLevel: lvl,
          diplomaDuration: lvl !== 'دیپلۆم' ? '' : prev.diplomaDuration,
          universityInstitute: lvl === 'قوتابخانە' || lvl === 'بێ بڕوانامە' ? '' : prev.universityInstitute,
          college:
            lvl === 'قوتابخانە' || lvl === 'دیپلۆم' || lvl === 'بێ بڕوانامە' ? '' : prev.college,
          department: lvl === 'قوتابخانە' || lvl === 'بێ بڕوانامە' ? '' : prev.department,
          stage: lvl === 'بێ بڕوانامە' || lvl === 'قوتابخانە' ? '' : prev.stage,
          school: lvl !== 'قوتابخانە' ? '' : prev.school,
        };
      }
      if (field === 'representativeCommittee' || field === 'headerCommittee') {
        const synced = value as string;
        return {
          ...prev,
          representativeCommittee: synced,
          headerCommittee: synced,
        };
      }
      return { ...prev, [field]: value };
    });
    if (field === 'educationLevel') {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next.educationLevel;
        delete next.diplomaDuration;
        delete next.universityInstitute;
        delete next.college;
        delete next.department;
        delete next.stage;
        delete next.school;
        return next;
      });
    } else if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (submitError) {
      setSubmitError('');
    }
    if (field === 'gender' && value === 'مێ' && photoErrors.personalPhoto) {
      setPhotoErrors((prev) => ({ ...prev, personalPhoto: undefined }));
    }
  };

  // Live duplicate mobile check once the user completes a full mobile number (11 digits, or 10 digits starting with 7)
  useEffect(() => {
    const cleanDigits = sanitizeMobileInput(formData.mobileNumber);
    const isCompleteMobile =
      cleanDigits.length === 11 || (cleanDigits.length === 10 && cleanDigits.startsWith('7'));
    if (!isCompleteMobile) {
      setMobileStatus('idle');
      return;
    }

    let cancelled = false;
    setMobileStatus('checking');
    const timer = window.setTimeout(async () => {
      try {
        const exists = await checkMobileAlreadyRegistered(cleanDigits);
        if (cancelled) return;
        if (exists) {
          setMobileStatus('duplicate');
          setFieldErrors((prev) => ({
            ...prev,
            mobileNumber:
              'ئەم ژمارە مۆبایلە پێشتر فۆرمی پێ پڕکراوەتەوە؛ ناکرێت هەمان ژمارە مۆبایل دووبارە بەکاربهێنرێتەوە.',
          }));
        } else {
          setMobileStatus('available');
          setFieldErrors((prev) => {
            if (!prev.mobileNumber) return prev;
            const next = { ...prev };
            delete next.mobileNumber;
            return next;
          });
        }
      } catch {
        if (!cancelled) {
          setMobileStatus('idle');
        }
      }
    }, 150);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [formData.mobileNumber]);

  const handleResetForm = () => {
    setFormData({ ...EMPTY_FORM_DATA });
    setIdPhotos([]);
    setPersonalPhoto(null);
    setFieldErrors({});
    setPhotoErrors({});
    setSubmitError('');
    setMobileStatus('idle');
  };

  const handleSafePrint = async () => {
    await waitForImagesReady(document);
    window.print();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');

    const requiredChecks: Array<{ key: keyof MembershipFormData; label: string }> = [
      { key: 'firstName', label: 'ناوی خۆت' },
      { key: 'fatherName', label: 'ناوی باوک' },
      { key: 'grandfatherName', label: 'ناوی باپیر' },
      { key: 'greatGrandfatherName', label: 'ناوی باوکی باپیر' },
      { key: 'nationalIdNumber', label: 'ژمارەی کارتی نیشتمانی' },
      { key: 'birthDate', label: 'ڕێکەوتی لەدایکبوون' },
      { key: 'mobileNumber', label: 'ژ.مۆبایل' },
      { key: 'gender', label: 'ڕەگەز' },
      { key: 'maritalStatus', label: 'دۆخی هاوسەرگیری' },
      { key: 'educationLevel', label: 'ئاستی خوێندن' },
      { key: 'city', label: 'شار' },
      { key: 'district', label: 'قەزا' },
      { key: 'branch', label: 'لق' },
      { key: 'area', label: 'ناوچە' },
      { key: 'hasPartyBackground', label: 'پاشخانەی حیزبی' },
      { key: 'hasVoterCard', label: 'کارتی دەنگدان' },
    ];

    if (formData.educationLevel === 'قوتابخانە') {
      requiredChecks.push({ key: 'school', label: 'ناوی قوتابخانە' });
    } else if (formData.educationLevel === 'دیپلۆم') {
      requiredChecks.push(
        { key: 'universityInstitute', label: 'پەیمانگە / زانکۆ' },
        { key: 'department', label: 'بەش' },
        { key: 'diplomaDuration', label: 'ماوەی بەرنامە (ساڵ)' },
        { key: 'stage', label: 'قۆناغ' }
      );
    } else if (
      formData.educationLevel === 'بەکالۆریۆس' ||
      formData.educationLevel === 'ماستەر' ||
      formData.educationLevel === 'دکتۆرا'
    ) {
      requiredChecks.push(
        { key: 'universityInstitute', label: 'زانکۆ/پەیمانگە' },
        { key: 'college', label: 'کۆلێژ' },
        { key: 'department', label: 'بەش' },
        { key: 'stage', label: 'قۆناغ' }
      );
    }

    const errors: Partial<Record<keyof MembershipFormData, string>> = {};
    const missingLabels: string[] = [];

    for (const item of requiredChecks) {
      if (!formData[item.key].trim()) {
        errors[item.key] = `تکایە ${item.label} پڕ بکەوە`;
        missingLabels.push(item.label);
      }
    }

    const cleanNationalId = sanitizeNationalIdInput(formData.nationalIdNumber);
    if (formData.nationalIdNumber.trim() && cleanNationalId.length !== 12) {
      errors.nationalIdNumber =
        'ژمارەی کارتی نیشتمانی دەبێت بە تەواوی ١٢ ژمارە بێت (نە کەمتر و نە زیاتر).';
      missingLabels.push('ژمارەی کارتی نیشتمانی (دەبێت ١٢ ژمارە بێت)');
    }

    const cleanMobile = sanitizeMobileInput(formData.mobileNumber);
    if (formData.mobileNumber.trim() && (cleanMobile.length < 10 || cleanMobile.length > 11)) {
      errors.mobileNumber = 'ژمارەی مۆبایل دەبێت ١٠ یان ١١ ژمارە بێت و لە ١١ ژمارە زیاتر نەبێت.';
      missingLabels.push('ژ.مۆبایل (دروست نییە)');
    } else if (duplicateMobileDetected) {
      errors.mobileNumber =
        'ئەم ژمارە مۆبایلە پێشتر تۆمار کراوە؛ ناکرێت هەمان ژمارە مۆبایل دووبارە بەکاربهێنرێتەوە.';
      missingLabels.push('ژ.مۆبایل (دووبارەیە)');
    }

    const nextPhotoErrors: PhotoValidationErrors = {};
    if (idPhotos.length === 0) {
      nextPhotoErrors.idPhotos = 'بارکردن یان گرتنی وێنەی ناسنامە ئیجبارییە.';
      missingLabels.push('وێنەی ناسنامە');
    }
    if (formData.gender !== 'مێ' && !personalPhoto) {
      nextPhotoErrors.personalPhoto =
        'بارکردن یان گرتنی وێنەی کەسی ئیجبارییە (تەنها بۆ ڕەگەزی مێ ئارەزوومەندانەیە).';
      missingLabels.push('وێنەی کەسی');
    }

    if (missingLabels.length > 0) {
      setFieldErrors(errors);
      setPhotoErrors(nextPhotoErrors);
      setSubmitError(`تکایە هەموو خانە ئیجبارییەکان پڕ بکەوە (${missingLabels.join('، ')}).`);
      setTimeout(() => {
        const firstErrEl = document.querySelector('.ring-red-600');
        firstErrEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
      return;
    }

    setFieldErrors({});
    setPhotoErrors({});

    setSubmitting(true);
    try {
      // Fresh authoritative duplicate check right before submission (prevents fast-submit race)
      const alreadyUsed = await checkMobileAlreadyRegistered(cleanMobile);
      if (alreadyUsed) {
        throw new DuplicateMobileError();
      }
      const submissionId = await submitMembershipForm(formData, idPhotos, personalPhoto);
      setSubmittedRecord({
        id: submissionId,
        data: { ...formData },
        idPhotos: [...idPhotos],
        personalPhoto,
      });
      handleResetForm();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      if (err instanceof DuplicateMobileError) {
        setMobileStatus('duplicate');
        setFieldErrors({ mobileNumber: err.message });
        setSubmitError(err.message);
        setTimeout(() => {
          const firstErrEl = document.querySelector('.ring-red-600');
          firstErrEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 60);
      } else if (err instanceof SubmissionUserError) {
        console.error('Form submit user error:', err.message);
        setSubmitError(err.message);
      } else {
        console.error('Form submit error:', err);
        const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
        setSubmitError(
          isOffline
            ? 'ئامێرەکەت پەیوەندی بە ئینتەرنێتەوە نییە. تکایە هێڵی ئینتەرنێت بپشکنە و دووبارە هەوڵ بدەوە.'
            : 'ناردنی فۆرمەکە سەرکەوتوو نەبوو. تکایە چەند چرکەیەک چاوەڕوانبە و دووبارە هەوڵ بدەوە.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadOwnCopyPdf = async () => {
    if (!submittedRecord || !submittedPdfRef.current) return;
    setExportingCopy(true);
    try {
      const safeFirst = (submittedRecord.data.firstName || 'copy')
        .replace(/[\\/:*?"<>|]+/g, '')
        .replace(/\s+/g, '-');
      await exportSheetElementsToPdf(
        [submittedPdfRef.current],
        `formi-andamgiri-${safeFirst || 'copy'}.pdf`
      );
    } catch (err) {
      console.error(err);
    } finally {
      setExportingCopy(false);
    }
  };

  return (
    <div dir="rtl" className="print-reset-wrapper pwa-safe-bottom min-h-[100dvh] flex flex-col bg-[#F3F4F6]">
      {/* Clean Top Bar (hidden when printing). Admin link is strictly standalone at /admin */}
      <header className="no-print pwa-safe-top sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-neutral-200">
        <div className="max-w-[1360px] mx-auto px-3 sm:px-6 min-h-14 py-2 flex items-center justify-between gap-2">
          {isAdminPage ? (
            <>
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src="/pwa-192x192.png"
                  alt=""
                  className="w-7 h-7 rounded-md border border-neutral-200 object-contain bg-white p-0.5 shrink-0"
                />
                <div className="text-sm sm:text-base font-bold tracking-tight text-neutral-900 whitespace-nowrap truncate">
                  داشبۆردی ئەدمین
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  type="button"
                  onClick={navigateToPublicForm}
                  aria-label="فۆرمی گشتی"
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 sm:py-1.5 text-xs font-semibold text-neutral-700 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">فۆرمی گشتی</span>
                </button>
                {user && (
                  <button
                    type="button"
                    onClick={() => void signOutAdmin()}
                    aria-label="چوونەدەرەوە"
                    className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 sm:py-1.5 text-xs font-semibold text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">چوونەدەرەوە</span>
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src="/pwa-192x192.png"
                  alt=""
                  className="w-7 h-7 rounded-md border border-neutral-200 object-contain bg-white p-0.5 shrink-0"
                />
                <div className="text-xs sm:text-sm md:text-base font-bold tracking-tight text-neutral-900 leading-snug">
                  فۆرمی ئەندامگیری - یەکێتی قوتابیان و لاوانی دیموکراتی کوردستان - ناوچە: خەبات
                </div>
              </div>
            </>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="print-reset-wrapper flex-1">
        {!isAdminPage ? (
          <div className="print-reset-wrapper py-3 sm:py-8 px-2.5 sm:px-6 pb-6">
            {submittedRecord ? (
              <div className="print-reset-wrapper max-w-[820px] mx-auto space-y-5">
                {/* Confirmation Card (hidden on print) */}
                <div className="no-print bg-white border border-neutral-200 rounded-lg p-5 sm:p-7 text-right space-y-4">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <h1 className="text-base sm:text-lg font-bold text-neutral-900">
                        فۆرمەکەت بە سەرکەوتوویی نێردرا
                      </h1>
                      <p className="text-sm text-neutral-600 leading-relaxed">
                        سوپاس بۆ پڕکردنەوەی فۆرمی ئەندامگیری. زانیارییەکانت گەیشتە بەشی ڕێکخستن و مەکتەبی سکرتاریەت.
                      </p>
                      <div className="text-xs text-neutral-500 pt-1 tabular-nums">
                        کۆدی فۆرم:{' '}
                        <span dir="ltr" className="font-semibold text-neutral-800">
                          {submittedRecord.id}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setSubmittedRecord(null)}
                      className="w-full sm:w-auto px-4 py-3 sm:py-2 text-sm sm:text-xs font-semibold text-white bg-[#A97250] hover:bg-[#915E3F] rounded-md transition-colors cursor-pointer"
                    >
                      پڕکردنەوەی فۆرمێکی نوێ
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSafePrint()}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-3 sm:py-2 text-sm sm:text-xs font-semibold text-neutral-800 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-md transition-colors cursor-pointer"
                    >
                      <Printer className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      پرینتکردنی کۆپی فۆرمەکەت
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDownloadOwnCopyPdf()}
                      disabled={exportingCopy}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-3 sm:py-2 text-sm sm:text-xs font-semibold text-neutral-800 bg-white border border-neutral-300 hover:bg-neutral-50 disabled:opacity-50 rounded-md transition-colors cursor-pointer"
                    >
                      {exportingCopy ? (
                        <Loader2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      )}
                      داگرتنی کۆپی بە PDF
                    </button>
                  </div>
                </div>

                {/* Submitted Exact Paper Sheet Preview (prints on 1 exact A4 page!) */}
                <PaperFormSheet
                  data={submittedRecord.data}
                  mode="view"
                  idPhotos={submittedRecord.idPhotos}
                  personalPhoto={submittedRecord.personalPhoto}
                />

                {/* Off-screen exact A4 copy for PDF download */}
                <div
                  aria-hidden="true"
                  className="no-print fixed left-[-99999px] top-0 pointer-events-none"
                >
                  <PaperFormSheet
                    sheetRef={submittedPdfRef}
                    data={submittedRecord.data}
                    mode="view"
                    forcePaperLayout
                    idPhotos={submittedRecord.idPhotos}
                    personalPhoto={submittedRecord.personalPhoto}
                  />
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleSubmit}
                noValidate
                className="print-reset-wrapper max-w-[820px] mx-auto space-y-4 sm:space-y-5"
              >
                {/* The 1-to-1 Exact Paper Membership Form */}
                <PaperFormSheet
                  data={formData}
                  mode="edit"
                  onChange={handleFieldChange}
                  idPhotos={idPhotos}
                  personalPhoto={personalPhoto}
                  onAddIdPhotos={(newPhotos) => {
                    setIdPhotos((prev) => [...prev, ...newPhotos].slice(0, 1));
                    setSubmitError('');
                    if (newPhotos.length > 0) {
                      setPhotoErrors((prev) => ({ ...prev, idPhotos: undefined }));
                    }
                  }}
                  onRemoveIdPhoto={(idx) => {
                    setIdPhotos((prev) => prev.filter((_, i) => i !== idx));
                    setSubmitError('');
                  }}
                  onSetPersonalPhoto={(photo) => {
                    setPersonalPhoto(photo);
                    setSubmitError('');
                    if (photo) {
                      setPhotoErrors((prev) => ({ ...prev, personalPhoto: undefined }));
                    }
                  }}
                  errors={fieldErrors}
                  photoErrors={photoErrors}
                  mobileStatus={mobileStatus}
                />

                {/* Validation & Submit Controls Bar (mobile-optimized touch buttons, hidden on print) */}
                <div className="no-print bg-white border border-neutral-200 rounded-lg p-4 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3.5">
                  <div className="text-right">
                    {duplicateMobileDetected ? (
                      <p className="text-xs sm:text-xs font-bold text-red-700 leading-relaxed">
                        ئەم ژمارە مۆبایلە پێشتر فۆرمی پێ پڕکراوەتەوە؛ تکایە ژمارە مۆبایلێکی تر بنووسە.
                      </p>
                    ) : submitError ? (
                      <p className="text-xs sm:text-xs font-semibold text-red-700 leading-relaxed">
                        {submitError}
                      </p>
                    ) : (
                      <p className="text-xs text-neutral-600">
                        تکایە دڵنیابە لە ڕاستی زانیارییەکانت پێش ناردنی فۆرمەکە.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleResetForm}
                      disabled={submitting}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-3 sm:py-2 text-sm sm:text-xs font-semibold text-neutral-700 bg-neutral-100 hover:bg-neutral-200 disabled:opacity-50 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      پاککردنەوە
                    </button>

                    <button
                      type="submit"
                      disabled={submitting || duplicateMobileDetected || mobileStatus === 'checking'}
                      className="inline-flex items-center justify-center gap-2 px-6 py-3.5 sm:py-2.5 text-base sm:text-sm font-bold text-white bg-[#A97250] hover:bg-[#915E3F] disabled:opacity-50 disabled:cursor-not-allowed rounded-md transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {submitting || mobileStatus === 'checking' ? (
                        <Loader2 className="w-5 h-5 sm:w-4 sm:h-4 animate-spin" />
                      ) : (
                        <Send className="w-5 h-5 sm:w-4 sm:h-4" />
                      )}
                      {submitting
                        ? 'فۆرم دەنێردرێت...'
                        : duplicateMobileDetected
                          ? 'ژمارە مۆبایل دووبارەیە'
                          : mobileStatus === 'checking'
                            ? 'پشکنینی ژمارە...'
                            : 'ناردنی فۆرم'}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        ) : (
          <AdminDashboard
            user={user}
            authReady={authReady}
            isAdmin={isAdmin}
            adminCheckLoading={adminCheckLoading}
          />
        )}
      </main>

      {/* Animated Creator Credit Footer (hidden on print so A4 paper stays 1-to-1) */}
      <CreatorFooter />

      {/* Offline Status Toast (hidden on print) */}
      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
