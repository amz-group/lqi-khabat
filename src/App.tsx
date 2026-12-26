import React, { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { CheckCircle2, Download, Loader2, LogOut, Printer, RotateCcw, Send } from 'lucide-react';
import { auth, checkIsAdminUser, signOutAdmin } from './lib/firebase';
import { submitMembershipForm } from './lib/submissionsApi';
import { exportSheetElementsToPdf } from './lib/pdfExport';
import {
  EMPTY_FORM_DATA,
  type LocalAttachmentDraft,
  type MembershipFormData,
} from './types/form';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PaperFormSheet, type PhotoValidationErrors } from './components/PaperFormSheet';
import { AdminDashboard } from './components/AdminDashboard';

type ActiveTab = 'form' | 'admin';

function AppContent() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('form');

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
  const [submittedRecord, setSubmittedRecord] = useState<{
    id: string;
    data: MembershipFormData;
    idPhotos: LocalAttachmentDraft[];
    personalPhoto: LocalAttachmentDraft | null;
  } | null>(null);
  const [exportingCopy, setExportingCopy] = useState(false);

  const submittedPdfRef = useRef<HTMLDivElement>(null);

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
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (field === 'gender' && value === 'مێ' && photoErrors.personalPhoto) {
      setPhotoErrors((prev) => ({ ...prev, personalPhoto: undefined }));
    }
  };

  const handleResetForm = () => {
    setFormData({ ...EMPTY_FORM_DATA });
    setIdPhotos([]);
    setPersonalPhoto(null);
    setFieldErrors({});
    setPhotoErrors({});
    setSubmitError('');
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
      { key: 'universityInstitute', label: 'زانکۆ/پەیمانگە' },
      { key: 'college', label: 'کۆلێژ' },
      { key: 'department', label: 'بەش' },
      { key: 'stage', label: 'قۆناغ' },
      { key: 'school', label: 'قوتابخانە' },
      { key: 'city', label: 'شار' },
      { key: 'district', label: 'قەزا' },
      { key: 'branch', label: 'لق' },
      { key: 'area', label: 'ناوچە' },
      { key: 'hasPartyBackground', label: 'پاشخانەی حیزبی' },
      { key: 'hasVoterCard', label: 'کارتی دەنگدان' },
    ];

    const errors: Partial<Record<keyof MembershipFormData, string>> = {};
    const missingLabels: string[] = [];

    for (const item of requiredChecks) {
      if (!formData[item.key].trim()) {
        errors[item.key] = `تکایە ${item.label} پڕ بکەوە`;
        missingLabels.push(item.label);
      }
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
      console.error('Form submit error:', err);
      setSubmitError('ناردنی فۆرمەکە سەرکەوتوو نەبوو. تکایە هێڵی ئینتەرنێت بپشکنە و دووبارە هەوڵ بدەوە.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadOwnCopyPdf = async () => {
    if (!submittedRecord || !submittedPdfRef.current) return;
    setExportingCopy(true);
    try {
      await exportSheetElementsToPdf(
        [submittedPdfRef.current],
        `formi-andamgiri-${submittedRecord.data.firstName || 'copy'}.pdf`
      );
    } catch (err) {
      console.error(err);
    } finally {
      setExportingCopy(false);
    }
  };

  return (
    <div dir="rtl" className="min-h-screen flex flex-col bg-[#F3F4F6]">
      {/* Clean 3-Zone Top Bar (hidden when printing) */}
      <header className="no-print sticky top-0 z-30 bg-white border-b border-neutral-200">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('form')}
            className="text-base font-bold tracking-tight text-neutral-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            فۆرمی ئەندامگیری
          </button>

          {/* Zone 2: Concise Single-Line Navigation Links */}
          <nav className="flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('form')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                activeTab === 'form'
                  ? 'text-[#A97250] border-[#A97250] font-bold'
                  : 'text-neutral-600 border-transparent hover:text-neutral-900'
              }`}
            >
              پڕکردنەوەی فۆرم
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('admin')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                activeTab === 'admin'
                  ? 'text-[#A97250] border-[#A97250] font-bold'
                  : 'text-neutral-600 border-transparent hover:text-neutral-900'
              }`}
            >
              داشبۆردی ئەدمین
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            {activeTab === 'admin' && user ? (
              <button
                type="button"
                onClick={() => void signOutAdmin()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                چوونەدەرەوە
              </button>
            ) : (
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#A97250] hover:bg-[#915E3F] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                پرینتکردن
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {activeTab === 'form' ? (
          <div className="py-6 sm:py-8 px-3 sm:px-6">
            {submittedRecord ? (
              <div className="max-w-[820px] mx-auto space-y-6">
                {/* Confirmation Card (hidden on print) */}
                <div className="no-print bg-white border border-neutral-200 rounded-lg p-6 sm:p-7 text-right space-y-4">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <h1 className="text-lg font-bold text-neutral-900">
                        فۆرمەکەت بە سەرکەوتوویی نێردرا
                      </h1>
                      <p className="text-sm text-neutral-600 leading-relaxed">
                        سوپاس بۆ پڕکردنەوەی فۆرمی ئەندامگیری. زانیارییەکانت گەیشتە بەشی ڕێکخستن و مەکتەبی سکرتاریەت.
                      </p>
                      <div className="text-xs text-neutral-500 pt-1 tabular-nums">
                        کۆدی فۆرم: <span dir="ltr" className="font-semibold text-neutral-800">{submittedRecord.id}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setSubmittedRecord(null)}
                      className="px-4 py-2 text-xs font-semibold text-white bg-[#A97250] hover:bg-[#915E3F] rounded-md transition-colors cursor-pointer"
                    >
                      پڕکردنەوەی فۆرمێکی نوێ
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-800 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-md transition-colors cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      پرینتکردنی کۆپی فۆرمەکەت
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDownloadOwnCopyPdf()}
                      disabled={exportingCopy}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-800 bg-white border border-neutral-300 hover:bg-neutral-50 disabled:opacity-50 rounded-md transition-colors cursor-pointer"
                    >
                      {exportingCopy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      داگرتنی کۆپی بە PDF
                    </button>
                  </div>
                </div>

                {/* Submitted Exact Paper Sheet Preview (also prints cleanly!) */}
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
              <form onSubmit={handleSubmit} noValidate className="max-w-[820px] mx-auto space-y-5">
                {/* The 1-to-1 Exact Paper Membership Form */}
                <PaperFormSheet
                  data={formData}
                  mode="edit"
                  onChange={handleFieldChange}
                  idPhotos={idPhotos}
                  personalPhoto={personalPhoto}
                  onAddIdPhotos={(newPhotos) => {
                    setIdPhotos((prev) => [...prev, ...newPhotos].slice(0, 4));
                    if (newPhotos.length > 0) {
                      setPhotoErrors((prev) => ({ ...prev, idPhotos: undefined }));
                    }
                  }}
                  onRemoveIdPhoto={(idx) =>
                    setIdPhotos((prev) => prev.filter((_, i) => i !== idx))
                  }
                  onSetPersonalPhoto={(photo) => {
                    setPersonalPhoto(photo);
                    if (photo) {
                      setPhotoErrors((prev) => ({ ...prev, personalPhoto: undefined }));
                    }
                  }}
                  errors={fieldErrors}
                  photoErrors={photoErrors}
                />

                {/* Validation & Submit Controls Bar (hidden when printing) */}
                <div className="no-print bg-white border border-neutral-200 rounded-lg px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="text-right">
                    {submitError ? (
                      <p className="text-xs font-semibold text-red-700">{submitError}</p>
                    ) : (
                      <p className="text-xs text-neutral-600">
                        تکایە دڵنیابە لە ڕاستی زانیارییەکانت پێش ناردنی فۆرمەکە.
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleResetForm}
                      disabled={submitting}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-neutral-700 bg-neutral-100 hover:bg-neutral-200 disabled:opacity-50 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      پاککردنەوە
                    </button>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center gap-2 px-6 py-2 text-sm font-bold text-white bg-[#A97250] hover:bg-[#915E3F] disabled:opacity-60 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {submitting ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                      {submitting ? 'فۆرم دەنێردرێت...' : 'ناردنی فۆرم'}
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
