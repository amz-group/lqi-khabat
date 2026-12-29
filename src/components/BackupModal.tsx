import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileJson,
  FileSpreadsheet,
  FileText,
  Loader2,
  Lock,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { exportSubmissionsToExcelCsv } from '../lib/ksyTransfer';
import {
  estimateSubmissionsBytes,
  formatStorageMb,
  type DatabaseStorageStats,
} from '../lib/storageEstimator';
import {
  ACTIVITY_GROUP_OPTIONS,
  EDUCATION_LEVEL_OPTIONS,
  REPRESENTATIVE_SCHOOL_OPTIONS,
  STATUS_LABELS,
  type SubmissionAttachment,
  type SubmissionRecord,
} from '../types/form';

export interface ActiveDashboardFilters {
  searchQuery: string;
  committeeFilter: string;
  ageRangeFilter: string;
  ageMin: string;
  ageMax: string;
  genderFilter: string;
  statusFilter: string;
  partyFilter: string;
  voterFilter: string;
  dateFrom: string;
  dateTo: string;
}

interface BackupModalProps {
  submissions: SubmissionRecord[];
  selectedSubmissions: SubmissionRecord[];
  attachmentsBySubId: Record<string, SubmissionAttachment[]>;
  storageStats: DatabaseStorageStats;
  initialCleanupMode?: boolean;
  initialFilters: ActiveDashboardFilters;
  extraCommitteeOptions: string[];
  calculateAge: (birthDate: string) => number | null;
  toIsoDate: (ts: SubmissionRecord['createdAt']) => string;
  ensureAttachmentsLoaded: (
    list: SubmissionRecord[]
  ) => Promise<Record<string, SubmissionAttachment[]>>;
  onExportPdf: (list: SubmissionRecord[], filename: string) => Promise<void>;
  onBulkDeleteAfterBackup: (
    list: SubmissionRecord[],
    releasePhoneLocks: boolean,
    onProgress: (done: number, total: number) => void
  ) => Promise<number>;
  onClose: () => void;
}

function normalizeDigits(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function parsePositiveInt(raw: string): number | null {
  const clean = normalizeDigits(raw.trim()).replace(/\D+/g, '');
  if (!clean) return null;
  const n = Number.parseInt(clean, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export const BackupModal: React.FC<BackupModalProps> = ({
  submissions,
  selectedSubmissions,
  attachmentsBySubId,
  storageStats,
  initialCleanupMode = false,
  initialFilters,
  extraCommitteeOptions,
  calculateAge,
  toIsoDate,
  ensureAttachmentsLoaded,
  onExportPdf,
  onBulkDeleteAfterBackup,
  onClose,
}) => {
  const [sourceMode, setSourceMode] = useState<'filters' | 'selected'>(
    !initialCleanupMode && selectedSubmissions.length > 0 ? 'selected' : 'filters'
  );

  // Number / range slicing
  const [countMode, setCountMode] = useState<'all' | 'latest' | 'range'>('all');
  const [latestCount, setLatestCount] = useState('50');
  const [rangeFrom, setRangeFrom] = useState('1');
  const [rangeTo, setRangeTo] = useState('50');

  // Filter criteria (initialized from current dashboard filters unless opened in full cleanup mode)
  const [searchQuery, setSearchQuery] = useState(
    initialCleanupMode ? '' : initialFilters.searchQuery
  );
  const [committeeFilter, setCommitteeFilter] = useState(
    initialCleanupMode ? '' : initialFilters.committeeFilter
  );
  const [ageRangeFilter, setAgeRangeFilter] = useState(
    initialCleanupMode ? '' : initialFilters.ageRangeFilter
  );
  const [ageMin, setAgeMin] = useState(initialCleanupMode ? '' : initialFilters.ageMin);
  const [ageMax, setAgeMax] = useState(initialCleanupMode ? '' : initialFilters.ageMax);
  const [dateFrom, setDateFrom] = useState(initialCleanupMode ? '' : initialFilters.dateFrom);
  const [dateTo, setDateTo] = useState(initialCleanupMode ? '' : initialFilters.dateTo);
  const [statusFilter, setStatusFilter] = useState(
    initialCleanupMode ? '' : initialFilters.statusFilter
  );
  const [genderFilter, setGenderFilter] = useState(
    initialCleanupMode ? '' : initialFilters.genderFilter
  );
  const [educationFilter, setEducationFilter] = useState('');
  const [partyFilter, setPartyFilter] = useState(
    initialCleanupMode ? '' : initialFilters.partyFilter
  );
  const [voterFilter, setVoterFilter] = useState(
    initialCleanupMode ? '' : initialFilters.voterFilter
  );

  const [includePhotosInJson, setIncludePhotosInJson] = useState(true);
  const [runningBackup, setRunningBackup] = useState<'' | 'json' | 'csv' | 'pdf'>('');
  const [backupNotice, setBackupNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Step 2: Safe delete-after-backup state (locked until exact current target list is backed up)
  const [backedUpFingerprint, setBackedUpFingerprint] = useState<string>('');
  const [backedUpFormatLabel, setBackedUpFormatLabel] = useState<string>('');
  const [keepPhoneLocks, setKeepPhoneLocks] = useState<boolean>(true);
  const [confirmingDelete, setConfirmingDelete] = useState<boolean>(false);
  const [deletingAfterBackup, setDeletingAfterBackup] = useState<boolean>(false);
  const [deleteProgress, setDeleteProgress] = useState<{ done: number; total: number } | null>(
    null
  );

  const resetBackupFilters = () => {
    setSourceMode('filters');
    setCountMode('all');
    setLatestCount('50');
    setRangeFrom('1');
    setRangeTo('50');
    setSearchQuery('');
    setCommitteeFilter('');
    setAgeRangeFilter('');
    setAgeMin('');
    setAgeMax('');
    setDateFrom('');
    setDateTo('');
    setStatusFilter('');
    setGenderFilter('');
    setEducationFilter('');
    setPartyFilter('');
    setVoterFilter('');
    setBackupNotice(null);
    setConfirmingDelete(false);
  };

  const matchedBeforeSlice = useMemo(() => {
    if (sourceMode === 'selected') {
      return selectedSubmissions;
    }

    const q = searchQuery.trim().toLowerCase();
    const minAgeNum = ageMin.trim() ? Number.parseInt(normalizeDigits(ageMin.trim()), 10) : null;
    const maxAgeNum = ageMax.trim() ? Number.parseInt(normalizeDigits(ageMax.trim()), 10) : null;

    return submissions.filter((sub) => {
      if (q) {
        const haystack = [
          sub.firstName,
          sub.fatherName,
          sub.grandfatherName,
          sub.greatGrandfatherName,
          sub.mobileNumber,
          sub.nationalIdNumber,
          sub.representativeCommittee,
          sub.headerCommittee,
          sub.educationLevel,
          sub.universityInstitute,
          sub.school,
          sub.partyIdCode,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      if (committeeFilter) {
        const commVal = (sub.representativeCommittee || sub.headerCommittee).trim();
        if (committeeFilter === '__ALL_SCHOOLS__') {
          if (!REPRESENTATIVE_SCHOOL_OPTIONS.includes(commVal)) return false;
        } else if (committeeFilter === '__ALL_ACTIVITY_GROUPS__') {
          if (!ACTIVITY_GROUP_OPTIONS.includes(commVal)) return false;
        } else if (commVal !== committeeFilter) {
          return false;
        }
      }

      if (
        ageRangeFilter ||
        (minAgeNum !== null && !Number.isNaN(minAgeNum)) ||
        (maxAgeNum !== null && !Number.isNaN(maxAgeNum))
      ) {
        const age = calculateAge(sub.birthDate);
        if (age === null) return false;
        if (ageRangeFilter === 'under18' && !(age < 18)) return false;
        if (ageRangeFilter === '18-25' && !(age >= 18 && age <= 25)) return false;
        if (ageRangeFilter === '26-35' && !(age >= 26 && age <= 35)) return false;
        if (ageRangeFilter === '36-45' && !(age >= 36 && age <= 45)) return false;
        if (ageRangeFilter === 'over45' && !(age > 45)) return false;
        if (minAgeNum !== null && !Number.isNaN(minAgeNum) && age < minAgeNum) return false;
        if (maxAgeNum !== null && !Number.isNaN(maxAgeNum) && age > maxAgeNum) return false;
      }

      if (dateFrom || dateTo) {
        const iso = toIsoDate(sub.createdAt);
        if (!iso) return false;
        if (dateFrom && iso < dateFrom) return false;
        if (dateTo && iso > dateTo) return false;
      }

      if (statusFilter && sub.status !== statusFilter) return false;
      if (genderFilter && sub.gender !== genderFilter) return false;
      if (educationFilter && sub.educationLevel !== educationFilter) return false;
      if (partyFilter && sub.hasPartyBackground !== partyFilter) return false;
      if (voterFilter && sub.hasVoterCard !== voterFilter) return false;

      return true;
    });
  }, [
    sourceMode,
    selectedSubmissions,
    submissions,
    searchQuery,
    committeeFilter,
    ageRangeFilter,
    ageMin,
    ageMax,
    dateFrom,
    dateTo,
    statusFilter,
    genderFilter,
    educationFilter,
    partyFilter,
    voterFilter,
    calculateAge,
    toIsoDate,
  ]);

  const finalBackupList = useMemo(() => {
    if (countMode === 'all') return matchedBeforeSlice;
    if (countMode === 'latest') {
      const n = parsePositiveInt(latestCount);
      return n ? matchedBeforeSlice.slice(0, n) : matchedBeforeSlice;
    }
    const startNum = parsePositiveInt(rangeFrom) ?? 1;
    const endNum = parsePositiveInt(rangeTo) ?? matchedBeforeSlice.length;
    const fromIdx = Math.max(0, Math.min(startNum, endNum) - 1);
    const toIdx = Math.max(fromIdx + 1, Math.max(startNum, endNum));
    return matchedBeforeSlice.slice(fromIdx, toIdx);
  }, [matchedBeforeSlice, countMode, latestCount, rangeFrom, rangeTo]);

  const currentFingerprint = useMemo(
    () => finalBackupList.map((s) => s.id).join(','),
    [finalBackupList]
  );

  const isCurrentSelectionBackedUp =
    finalBackupList.length > 0 &&
    backedUpFingerprint !== '' &&
    backedUpFingerprint === currentFingerprint;

  const estimatedFreedBytes = useMemo(
    () => estimateSubmissionsBytes(finalBackupList, attachmentsBySubId),
    [finalBackupList, attachmentsBySubId]
  );

  const buildBackupFilename = (ext: 'json' | 'csv' | 'pdf') => {
    const today = new Date().toISOString().slice(0, 10);
    const rangeTag =
      countMode === 'range'
        ? `-num-${parsePositiveInt(rangeFrom) ?? 1}-to-${parsePositiveInt(rangeTo) ?? finalBackupList.length}`
        : countMode === 'latest'
          ? `-latest-${finalBackupList.length}`
          : `-total-${finalBackupList.length}`;
    return `backup-forms${rangeTag}-${today}.${ext}`;
  };

  const handleDownloadJsonBackup = async () => {
    if (finalBackupList.length === 0 || deletingAfterBackup) return;
    setRunningBackup('json');
    setBackupNotice(null);
    setConfirmingDelete(false);
    try {
      const attachmentsMap = includePhotosInJson
        ? await ensureAttachmentsLoaded(finalBackupList)
        : {};

      const payload = {
        app: 'فۆرمی ئەندامگیری - یەکێتی قوتابیان و لاوانی دیموکراتی کوردستان - ناوچە: خەبات',
        backupVersion: 1,
        exportedAt: new Date().toISOString(),
        totalCount: finalBackupList.length,
        includesPhotos: includePhotosInJson,
        filtersApplied: {
          sourceMode,
          countMode,
          searchQuery: searchQuery.trim() || null,
          latestCount: countMode === 'latest' ? latestCount : undefined,
          rangeFrom: countMode === 'range' ? rangeFrom : undefined,
          rangeTo: countMode === 'range' ? rangeTo : undefined,
          committeeFilter: committeeFilter || null,
          ageRangeFilter: ageRangeFilter || null,
          ageMin: ageMin || null,
          ageMax: ageMax || null,
          dateFrom: dateFrom || null,
          dateTo: dateTo || null,
          statusFilter: statusFilter || null,
          genderFilter: genderFilter || null,
          educationFilter: educationFilter || null,
          partyFilter: partyFilter || null,
          voterFilter: voterFilter || null,
        },
        submissions: finalBackupList.map((sub, idx) => ({
          orderNumber: idx + 1,
          id: sub.id,
          status: sub.status,
          statusLabel: STATUS_LABELS[sub.status],
          createdAt: sub.createdAt ? sub.createdAt.toDate().toISOString() : null,
          age: calculateAge(sub.birthDate),
          headerBranch: sub.headerBranch,
          headerArea: sub.headerArea,
          headerCommittee: sub.headerCommittee,
          firstName: sub.firstName,
          fatherName: sub.fatherName,
          grandfatherName: sub.grandfatherName,
          greatGrandfatherName: sub.greatGrandfatherName,
          nationalIdNumber: sub.nationalIdNumber,
          birthDate: sub.birthDate,
          mobileNumber: sub.mobileNumber,
          gender: sub.gender,
          maritalStatus: sub.maritalStatus,
          familyMembersCount: sub.familyMembersCount,
          educationLevel: sub.educationLevel,
          diplomaDuration: sub.diplomaDuration,
          universityInstitute: sub.universityInstitute,
          college: sub.college,
          department: sub.department,
          stage: sub.stage,
          school: sub.school,
          city: sub.city,
          district: sub.district,
          subdistrict: sub.subdistrict,
          neighborhoodVillage: sub.neighborhoodVillage,
          secretariatOffice: sub.secretariatOffice,
          branch: sub.branch,
          area: sub.area,
          representativeCommittee: sub.representativeCommittee,
          hasPartyBackground: sub.hasPartyBackground,
          partyBackgroundDetails: sub.partyBackgroundDetails,
          hasVoterCard: sub.hasVoterCard,
          partyIdCode: sub.partyIdCode,
          notes: sub.notes,
          attachments: includePhotosInJson
            ? (attachmentsMap[sub.id] || []).map((a) => ({
                kind: a.kind,
                fileName: a.fileName,
                mimeType: a.mimeType,
                dataUrl: a.dataUrl,
              }))
            : [],
        })),
      };

      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = buildBackupFilename('json');
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);

      setBackedUpFingerprint(currentFingerprint);
      setBackedUpFormatLabel(includePhotosInJson ? 'JSON (لەگەڵ وێنەکان)' : 'JSON');
      setBackupNotice({
        type: 'ok',
        text: `باکئاپی تەواوی ${finalBackupList.length} فۆرم بە سەرکەوتوویی داگیرا. ئێستا دەتوانیت لە خوارەوە ئەم فۆرمانە لە داتابەیس بسڕیتەوە.`,
      });
    } catch (err) {
      console.error('JSON backup failed:', err);
      setBackupNotice({ type: 'err', text: 'کێشەیەک لە دروستکردنی باکئاپدا ڕوویدا.' });
    } finally {
      setRunningBackup('');
    }
  };

  const handleDownloadCsvBackup = () => {
    if (finalBackupList.length === 0 || deletingAfterBackup) return;
    setRunningBackup('csv');
    setConfirmingDelete(false);
    try {
      exportSubmissionsToExcelCsv(finalBackupList, buildBackupFilename('csv'));
      setBackedUpFingerprint(currentFingerprint);
      setBackedUpFormatLabel('Excel (CSV)');
      setBackupNotice({
        type: 'ok',
        text: `باکئاپی Excel بۆ ${finalBackupList.length} فۆرم بە سەرکەوتوویی داگیرا. ئێستا دوگمەی سڕینەوەی داتا لە خوارەوە کرایەوە.`,
      });
    } finally {
      setRunningBackup('');
    }
  };

  const handleDownloadPdfBackup = async () => {
    if (finalBackupList.length === 0 || deletingAfterBackup) return;
    setRunningBackup('pdf');
    setBackupNotice(null);
    setConfirmingDelete(false);
    try {
      await onExportPdf(finalBackupList, buildBackupFilename('pdf'));
      setBackedUpFingerprint(currentFingerprint);
      setBackedUpFormatLabel('PDF');
      setBackupNotice({
        type: 'ok',
        text: `باکئاپی PDF بۆ ${finalBackupList.length} فۆرم بە سەرکەوتوویی داگیرا. ئێستا دەتوانیت لە خوارەوە ئەم فۆرمانە لە داتابەیس بسڕیتەوە.`,
      });
    } catch (err) {
      console.error('PDF backup failed:', err);
      setBackupNotice({ type: 'err', text: 'کێشەیەک لە دروستکردنی فایلی PDFدا ڕوویدا.' });
    } finally {
      setRunningBackup('');
    }
  };

  const handleConfirmDeleteAfterBackup = async () => {
    if (!isCurrentSelectionBackedUp || deletingAfterBackup || Boolean(runningBackup)) return;
    setDeletingAfterBackup(true);
    setDeleteProgress({ done: 0, total: finalBackupList.length });
    setBackupNotice(null);
    try {
      const deletedCount = await onBulkDeleteAfterBackup(
        finalBackupList,
        !keepPhoneLocks,
        (done, total) => {
          setDeleteProgress({ done, total });
        }
      );
      setConfirmingDelete(false);
      setBackedUpFingerprint('');
      setBackedUpFormatLabel('');
      setDeleteProgress(null);
      setBackupNotice({
        type: 'ok',
        text: `${deletedCount} فۆرم لە داتابەیس سڕانەوە و قەبارەی داتابەیس بەتاڵ کرایەوە.`,
      });
      if (deletedCount >= submissions.length) {
        onClose();
      }
    } catch (err) {
      console.error('Bulk delete after backup failed:', err);
      setBackupNotice({
        type: 'err',
        text: 'کێشەیەک لە سڕینەوەی هەندێک فۆرم ڕوویدا؛ تکایە نوێکردنەوە بکە و دووبارە هەوڵ بدەوە.',
      });
    } finally {
      setDeletingAfterBackup(false);
      setDeleteProgress(null);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white border border-neutral-200 rounded-lg w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden text-right">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between gap-3 bg-neutral-50">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-[#A97250]" />
            <div>
              <h2 className="text-sm sm:text-base font-bold text-neutral-900">
                باکئاپ و بەتاڵکردنەوەی داتابەیس
              </h2>
              <p className="text-[11.5px] text-neutral-500">
                سەرەتا باکئاپی داتاکان هەڵبگرە، پاشان بە دڵنیاییەوە لە داتابەیس بیسڕەوە
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={deletingAfterBackup}
            aria-label="داخستن"
            className="p-1.5 text-neutral-500 hover:text-neutral-900 hover:bg-neutral-200/70 disabled:opacity-40 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {/* Storage Status Strip inside Modal */}
          <div
            className={`rounded-lg border px-4 py-3 space-y-2 ${
              storageStats.level === 'critical'
                ? 'bg-red-50 border-red-200'
                : storageStats.level === 'warning'
                  ? 'bg-amber-50 border-amber-200'
                  : 'bg-neutral-50 border-neutral-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-neutral-900">
                {storageStats.level !== 'normal' && (
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 ${
                      storageStats.level === 'critical' ? 'text-red-600' : 'text-amber-600'
                    }`}
                  />
                )}
                <span>قەبارەی بەکارهاتووی داتابەیس:</span>
              </div>
              <span className="font-bold tabular-nums text-neutral-800">
                {storageStats.usedMb} MB لە {storageStats.limitMb} MB ({storageStats.percent}%)
              </span>
            </div>
            <div className="w-full h-2 bg-white border border-neutral-200 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all ${
                  storageStats.level === 'critical'
                    ? 'bg-red-600'
                    : storageStats.level === 'warning'
                      ? 'bg-amber-500'
                      : 'bg-emerald-600'
                }`}
                style={{ width: `${Math.min(100, Math.max(storageStats.usedBytes > 0 ? 2 : 0, storageStats.percent))}%` }}
              />
            </div>
            <p className="text-[11px] text-neutral-600 leading-relaxed">
              {storageStats.level === 'critical'
                ? 'داتابەیس زۆر نزیکە لە پڕبوونەوە! تکایە دەستبەجێ باکئاپی تەواو (JSON) دابگرە و فۆرمە کۆنەکان بسڕەوە بۆ ئەوەی فۆرمی نوێ بێ کێشە وەربگیرێت.'
                : storageStats.level === 'warning'
                  ? 'قەبارەی داتابەیس گەیشتووەتە ئاستی ئاگادارکردنەوە؛ پێش پڕبوونەوە باکئاپ هەڵبگرە و داتای کۆن بسڕەوە.'
                  : `شوێنی ماوە بۆ نزیکەی ${storageStats.estimatedRemainingForms} فۆرمی تر. هەر کاتێک ویستت دەتوانیت باکئاپ بگریت و داتابەیس پاک بکەیتەوە.`}
            </p>
          </div>

          {/* Source Selector (if rows were checked) */}
          {selectedSubmissions.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 p-2.5 bg-neutral-50 border border-neutral-200 rounded-md">
              <button
                type="button"
                onClick={() => {
                  setSourceMode('selected');
                  setConfirmingDelete(false);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                  sourceMode === 'selected'
                    ? 'bg-[#A97250] text-white border-[#A97250]'
                    : 'bg-white text-neutral-700 border-neutral-300 hover:bg-neutral-100'
                }`}
              >
                فۆرمە دیاریکراوەکان ({selectedSubmissions.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setSourceMode('filters');
                  setConfirmingDelete(false);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                  sourceMode === 'filters'
                    ? 'bg-[#A97250] text-white border-[#A97250]'
                    : 'bg-white text-neutral-700 border-neutral-300 hover:bg-neutral-100'
                }`}
              >
                بەپێی فلتەرەکان (لە کۆی {submissions.length})
              </button>
            </div>
          )}

          {/* Section 1: By Number / Count / Range */}
          <div className="space-y-2.5 border border-neutral-200 rounded-lg p-3.5 bg-neutral-50/60">
            <div className="text-xs font-bold text-neutral-800">
              ١. هەڵبژاردنی فۆرمەکان بە ژمارە (بڕ یان ڕەنجی ژمارەیی)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setCountMode('all');
                  setConfirmingDelete(false);
                }}
                className={`px-3 py-2 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                  countMode === 'all'
                    ? 'bg-neutral-900 text-white border-neutral-900'
                    : 'bg-white text-neutral-700 border-neutral-300 hover:bg-neutral-100'
                }`}
              >
                هەموو ئەنجامەکان ({matchedBeforeSlice.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setCountMode('latest');
                  setConfirmingDelete(false);
                }}
                className={`px-3 py-2 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                  countMode === 'latest'
                    ? 'bg-neutral-900 text-white border-neutral-900'
                    : 'bg-white text-neutral-700 border-neutral-300 hover:bg-neutral-100'
                }`}
              >
                دوایین ژمارەی دیاریکراو
              </button>
              <button
                type="button"
                onClick={() => {
                  setCountMode('range');
                  setConfirmingDelete(false);
                }}
                className={`px-3 py-2 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                  countMode === 'range'
                    ? 'bg-neutral-900 text-white border-neutral-900'
                    : 'bg-white text-neutral-700 border-neutral-300 hover:bg-neutral-100'
                }`}
              >
                لە ژمارە (X) تا ژمارە (Y)
              </button>
            </div>

            {countMode === 'latest' && (
              <div className="flex items-center gap-2 pt-1">
                <label className="text-xs font-semibold text-neutral-700 whitespace-nowrap">
                  ژمارەی فۆرمەکان:
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  value={latestCount}
                  onChange={(e) => {
                    setLatestCount(e.target.value.replace(/[^\d٠-٩۰-۹]/g, '').slice(0, 5));
                    setConfirmingDelete(false);
                  }}
                  placeholder="50"
                  className="w-28 px-2.5 py-1.5 text-xs text-center bg-white border border-neutral-300 rounded-md focus:outline-none focus:border-[#A97250] tabular-nums"
                />
                <span className="text-[11px] text-neutral-500">دوایین فۆرمە تۆمارکراوەکان</span>
              </div>
            )}

            {countMode === 'range' && (
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <div className="flex items-center gap-1.5">
                  <label className="text-xs font-semibold text-neutral-700">لە ژمارە:</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    value={rangeFrom}
                    onChange={(e) => {
                      setRangeFrom(e.target.value.replace(/[^\d٠-٩۰-۹]/g, '').slice(0, 5));
                      setConfirmingDelete(false);
                    }}
                    placeholder="1"
                    className="w-24 px-2.5 py-1.5 text-xs text-center bg-white border border-neutral-300 rounded-md focus:outline-none focus:border-[#A97250] tabular-nums"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <label className="text-xs font-semibold text-neutral-700">تا ژمارە:</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    value={rangeTo}
                    onChange={(e) => {
                      setRangeTo(e.target.value.replace(/[^\d٠-٩۰-۹]/g, '').slice(0, 5));
                      setConfirmingDelete(false);
                    }}
                    placeholder="50"
                    className="w-24 px-2.5 py-1.5 text-xs text-center bg-white border border-neutral-300 rounded-md focus:outline-none focus:border-[#A97250] tabular-nums"
                  />
                </div>
                <span className="text-[11px] text-neutral-500">
                  (بەپێی ڕیزبەندی فۆرمەکان لە ١ تا {matchedBeforeSlice.length})
                </span>
              </div>
            )}
          </div>

          {/* Section 2: All Filter Criteria */}
          {sourceMode === 'filters' && (
            <div className="space-y-3 border border-neutral-200 rounded-lg p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-neutral-800">
                  ٢. فلتەرکردنی باکئاپ (بەروار، تەمەن، لێژنە و هەموو فلتەرەکان)
                </div>
                <button
                  type="button"
                  onClick={resetBackupFilters}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-neutral-600 hover:text-[#A97250] cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  پاککردنەوەی فلتەرەکان
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {/* Search Query */}
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                    گەڕان (ناو، ژ.مۆبایل، کارتی نیشتمانی، قوتابخانە...)
                  </label>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-neutral-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setConfirmingDelete(false);
                      }}
                      placeholder="ئارەزوومەندانە: وشەیەک بۆ فلتەرکردن بنووسە..."
                      className="w-full pr-8 pl-2.5 py-1.5 text-xs bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250]"
                    />
                  </div>
                </div>

                {/* Committee / Activity Group */}
                <div className="sm:col-span-2 lg:col-span-2">
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                    لێژنەی نوێنەرایەتی / گرووپە چالاکەکان
                  </label>
                  <select
                    value={committeeFilter}
                    onChange={(e) => {
                      setCommitteeFilter(e.target.value);
                      setConfirmingDelete(false);
                    }}
                    className="w-full px-2.5 py-1.5 text-xs bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250]"
                  >
                    <option value="">هەموو لێژنە و گرووپە چالاکەکان</option>
                    <option value="__ALL_SCHOOLS__">هەموو قوتابخانە و پەیمانگاکان</option>
                    <option value="__ALL_ACTIVITY_GROUPS__">هەموو گرووپە چالاکەکان (یاریگاکان)</option>
                    <optgroup label="لێژنەی نوێنەرایەتی (قوتابخانە و پەیمانگاکان)">
                      {REPRESENTATIVE_SCHOOL_OPTIONS.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="گرووپە چالاکەکان (یاریگاکان)">
                      {ACTIVITY_GROUP_OPTIONS.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </optgroup>
                    {extraCommitteeOptions.length > 0 && (
                      <optgroup label="بژاردەکانی تر">
                        {extraCommitteeOptions.map((item) => (
                          <option key={item} value={item}>
                            {item}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>

                {/* Status */}
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                    دۆخ
                  </label>
                  <select
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value);
                      setConfirmingDelete(false);
                    }}
                    className="w-full px-2.5 py-1.5 text-xs bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250]"
                  >
                    <option value="">هەموو دۆخەکان</option>
                    <option value="new">نوێ</option>
                    <option value="reviewed">پشکنراو</option>
                    <option value="approved">پەسەندکراو</option>
                    <option value="rejected">ڕەتکراوە</option>
                  </select>
                </div>

                {/* Date From */}
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                    لە بەرواری
                  </label>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => {
                      setDateFrom(e.target.value);
                      setConfirmingDelete(false);
                    }}
                    className="w-full px-2.5 py-1.5 text-xs bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250] tabular-nums"
                  />
                </div>

                {/* Date To */}
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                    تا بەرواری
                  </label>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => {
                      setDateTo(e.target.value);
                      setConfirmingDelete(false);
                    }}
                    className="w-full px-2.5 py-1.5 text-xs bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250] tabular-nums"
                  />
                </div>

                {/* Age Preset */}
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                    گرووپی تەمەن
                  </label>
                  <select
                    value={ageRangeFilter}
                    onChange={(e) => {
                      setAgeRangeFilter(e.target.value);
                      setConfirmingDelete(false);
                    }}
                    className="w-full px-2.5 py-1.5 text-xs bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250]"
                  >
                    <option value="">هەموو تەمەنەکان</option>
                    <option value="under18">لە خوار ١٨ ساڵ</option>
                    <option value="18-25">١٨ - ٢٥ ساڵ</option>
                    <option value="26-35">٢٦ - ٣٥ ساڵ</option>
                    <option value="36-45">٣٦ - ٤٥ ساڵ</option>
                    <option value="over45">سەرووی ٤٥ ساڵ</option>
                  </select>
                </div>

                {/* Custom Age Min-Max */}
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                    تەمەنی دیاریکراو (لە - تا)
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      inputMode="numeric"
                      dir="ltr"
                      maxLength={3}
                      value={ageMin}
                      onChange={(e) => {
                        setAgeMin(e.target.value.replace(/[^\d٠-٩۰-۹]/g, '').slice(0, 3));
                        setConfirmingDelete(false);
                      }}
                      placeholder="لە"
                      className="w-full px-2 py-1.5 text-xs text-center bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250] tabular-nums"
                    />
                    <input
                      type="text"
                      inputMode="numeric"
                      dir="ltr"
                      maxLength={3}
                      value={ageMax}
                      onChange={(e) => {
                        setAgeMax(e.target.value.replace(/[^\d٠-٩۰-۹]/g, '').slice(0, 3));
                        setConfirmingDelete(false);
                      }}
                      placeholder="تا"
                      className="w-full px-2 py-1.5 text-xs text-center bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250] tabular-nums"
                    />
                  </div>
                </div>

                {/* Education Level */}
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                    ئاستی خوێندن
                  </label>
                  <select
                    value={educationFilter}
                    onChange={(e) => {
                      setEducationFilter(e.target.value);
                      setConfirmingDelete(false);
                    }}
                    className="w-full px-2.5 py-1.5 text-xs bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250]"
                  >
                    <option value="">هەموو ئاستەکان</option>
                    {EDUCATION_LEVEL_OPTIONS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Gender */}
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                    ڕەگەز
                  </label>
                  <select
                    value={genderFilter}
                    onChange={(e) => {
                      setGenderFilter(e.target.value);
                      setConfirmingDelete(false);
                    }}
                    className="w-full px-2.5 py-1.5 text-xs bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250]"
                  >
                    <option value="">هەمووی</option>
                    <option value="نێر">نێر</option>
                    <option value="مێ">مێ</option>
                  </select>
                </div>

                {/* Party Background */}
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                    پاشخانەی حیزبی
                  </label>
                  <select
                    value={partyFilter}
                    onChange={(e) => {
                      setPartyFilter(e.target.value);
                      setConfirmingDelete(false);
                    }}
                    className="w-full px-2.5 py-1.5 text-xs bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250]"
                  >
                    <option value="">هەمووی</option>
                    <option value="بەڵێ">بەڵێ</option>
                    <option value="نەخێر">نەخێر</option>
                  </select>
                </div>

                {/* Voter Card */}
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                    کارتی دەنگدان
                  </label>
                  <select
                    value={voterFilter}
                    onChange={(e) => {
                      setVoterFilter(e.target.value);
                      setConfirmingDelete(false);
                    }}
                    className="w-full px-2.5 py-1.5 text-xs bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250]"
                  >
                    <option value="">هەمووی</option>
                    <option value="بەڵێ">بەڵێ</option>
                    <option value="نەخێر">نەخێر</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* Step 1: Download Backup */}
          <div className="space-y-3 border border-[#E5D3C5] bg-[#FAF5F1] rounded-lg p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs sm:text-sm font-bold text-[#7d5034] tabular-nums">
                  هەنگاوی ١: هەڵگرتنی باکئاپ ({finalBackupList.length} فۆرم · نزیکەی{' '}
                  {formatStorageMb(estimatedFreedBytes)} MB)
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-neutral-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includePhotosInJson}
                  onChange={(e) => setIncludePhotosInJson(e.target.checked)}
                  className="accent-[#A97250] w-3.5 h-3.5 cursor-pointer"
                />
                <span>وێنەکانیش (ناسنامە و کەسی) لە JSONدا هەڵبگیرێت</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => void handleDownloadJsonBackup()}
                disabled={
                  finalBackupList.length === 0 || Boolean(runningBackup) || deletingAfterBackup
                }
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-neutral-900 hover:bg-neutral-800 disabled:opacity-50 rounded-md transition-colors cursor-pointer"
              >
                {runningBackup === 'json' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileJson className="w-4 h-4" />
                )}
                باکئاپی تەواو (JSON)
              </button>

              <button
                type="button"
                onClick={handleDownloadCsvBackup}
                disabled={
                  finalBackupList.length === 0 || Boolean(runningBackup) || deletingAfterBackup
                }
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-emerald-900 bg-white border border-emerald-300 hover:bg-emerald-50 disabled:opacity-50 rounded-md transition-colors cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                باکئاپی Excel (CSV)
              </button>

              <button
                type="button"
                onClick={() => void handleDownloadPdfBackup()}
                disabled={
                  finalBackupList.length === 0 || Boolean(runningBackup) || deletingAfterBackup
                }
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-[#A97250] hover:bg-[#915E3F] disabled:opacity-50 rounded-md transition-colors cursor-pointer"
              >
                {runningBackup === 'pdf' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileText className="w-4 h-4" />
                )}
                باکئاپی فۆرمەکان (PDF)
              </button>
            </div>
          </div>

          {backupNotice && (
            <div
              className={`text-xs font-semibold rounded-md px-3.5 py-2.5 border ${
                backupNotice.type === 'err'
                  ? 'text-red-700 bg-red-50 border-red-200'
                  : 'text-emerald-800 bg-emerald-50 border-emerald-200'
              }`}
            >
              {backupNotice.text}
            </div>
          )}

          {/* Step 2: Safe Delete Data from Database (strictly unlocked ONLY after Step 1 backup) */}
          <div
            className={`space-y-3 rounded-lg border p-4 transition-colors ${
              isCurrentSelectionBackedUp
                ? 'bg-red-50/60 border-red-200'
                : 'bg-neutral-50 border-neutral-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-neutral-900">
                {isCurrentSelectionBackedUp ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                ) : (
                  <Lock className="w-4 h-4 text-neutral-500 shrink-0" />
                )}
                <span>هەنگاوی ٢: سڕینەوەی داتاکان لە داتابەیس (دوای هەڵگرتنی باکئاپ)</span>
              </div>
              {isCurrentSelectionBackedUp && (
                <span className="text-[11px] font-bold text-emerald-800">
                  باکئاپ هەڵگیرا ({backedUpFormatLabel})
                </span>
              )}
            </div>

            {!isCurrentSelectionBackedUp ? (
              <p className="text-xs text-neutral-600 leading-relaxed">
                بۆ پاراستنی داتاکانت لە لەناوچوون، سەرەتا لە هەنگاوی ١ باکئاپی ئەم فۆرمانە دابگرە (باشترین جۆر: باکئاپی تەواوی JSON لەگەڵ وێنەکان). هەر کە باکئاپت داگرت، دوگمەی سڕینەوەی داتابەیس ڕاستەوخۆ لێرەدا دەکرێتەوە.
              </p>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-neutral-700 leading-relaxed">
                  باکئاپی <strong className="tabular-nums">{finalBackupList.length}</strong> فۆرم هەڵگیرا. بە سڕینەوەی ئەم فۆرمانە لە داتابەیس، نزیکەی{' '}
                  <strong className="tabular-nums">
                    {formatStorageMb(estimatedFreedBytes)} MB
                  </strong>{' '}
                  شوێن لە داتابەیس بەتاڵ دەبێتەوە.
                </p>

                <label className="flex items-start gap-2 text-xs text-neutral-800 bg-white border border-neutral-200 rounded-md p-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={keepPhoneLocks}
                    onChange={(e) => setKeepPhoneLocks(e.target.checked)}
                    disabled={deletingAfterBackup}
                    className="accent-[#A97250] w-3.5 h-3.5 mt-0.5 cursor-pointer shrink-0"
                  />
                  <span className="leading-relaxed">
                    <strong className="block text-neutral-900">
                      ژمارە مۆبایلەکان بە قوفڵکراوی بمێننەوە (پێشنیارکراو)
                    </strong>
                    <span className="text-[11px] text-neutral-500">
                      ڕێگری لە دووبارە ناردنەوەی هەمان ژمارە مۆبایل دەکات و نزیکەی هیچ قەبارەیەک لە داتابەیس ناگرێت. ئەگەر لایببەیت، ئەو ژمارانە دەتوانن دووبارە فۆرم پڕ بکەنەوە.
                    </span>
                  </span>
                </label>

                {deletingAfterBackup && deleteProgress ? (
                  <div className="bg-white border border-red-200 rounded-md p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-red-800">
                      <span className="inline-flex items-center gap-1.5">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        سڕینەوەی فۆرمەکان لە داتابەیس...
                      </span>
                      <span className="tabular-nums">
                        {deleteProgress.done} لە {deleteProgress.total}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-red-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-red-600 transition-all"
                        style={{
                          width: `${Math.round((deleteProgress.done / Math.max(1, deleteProgress.total)) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                ) : confirmingDelete ? (
                  <div className="bg-white border border-red-300 rounded-md p-3 flex flex-wrap items-center justify-between gap-2.5">
                    <span className="text-xs font-bold text-red-800">
                      دڵنیایت لە سڕینەوەی یەکجارەکی {finalBackupList.length} فۆرم لە داتابەیس؟
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmingDelete(false)}
                        className="px-3 py-1.5 text-xs font-semibold text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-md cursor-pointer"
                      >
                        پاشگەزبوونەوە
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleConfirmDeleteAfterBackup()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        بەڵێ، بیانسڕەوە
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(true)}
                    disabled={Boolean(runningBackup) || finalBackupList.length === 0}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-md transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    سڕینەوەی {finalBackupList.length} فۆرم لە داتابەیس (بەتاڵکردنەوەی ~
                    {formatStorageMb(estimatedFreedBytes)} MB)
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
