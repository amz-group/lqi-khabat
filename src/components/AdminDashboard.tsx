import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCheck,
  CheckSquare,
  Database,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Filter,
  HardDrive,
  ImageDown,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Pencil,
  Printer,
  RefreshCw,
  Search,
  Send,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  sendAdminEmailVerification,
  sendAdminPasswordReset,
  setOrUpdateAdminPassword,
  signInAdminWithEmailPassword,
  signInAdminWithGoogle,
  signOutAdmin,
} from '../lib/firebase';
import {
  backfillLegacyPhoneLocks,
  bulkApproveSubmissions,
  bulkDeleteSubmissionsWithAttachments,
  deleteSubmissionWithAttachments,
  DuplicateMobileError,
  fetchSubmissionAttachments,
  fetchSubmissions,
  updateSubmissionAdminFields,
  updateSubmissionFullForm,
} from '../lib/submissionsApi';
import { exportSheetElementsToPdf } from '../lib/pdfExport';
import { waitForImagesReady } from '../lib/imageUtils';
import { exportSubmissionsToExcelCsv } from '../lib/ksyTransfer';
import { sanitizeMobileInput, sanitizeNationalIdInput } from '../lib/phoneUtils';
import { computeDatabaseStorageStats, formatStorageMb } from '../lib/storageEstimator';
import {
  ACTIVITY_GROUP_OPTIONS,
  getFullName,
  REPRESENTATIVE_SCHOOL_OPTIONS,
  STATUS_LABELS,
  type MembershipFormData,
  type SubmissionAttachment,
  type SubmissionRecord,
  type SubmissionStatus,
} from '../types/form';
import { PaperFormSheet } from './PaperFormSheet';
import { KsyTransferModal } from './KsyTransferModal';
import { BackupModal } from './BackupModal';

interface AdminDashboardProps {
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  adminCheckLoading: boolean;
}

function formatDateKurdish(ts: SubmissionRecord['createdAt']): string {
  if (!ts) return '—';
  const date = typeof ts.toDate === 'function' ? ts.toDate() : new Date();
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}/${m}/${d}`;
}

function toIsoDate(ts: SubmissionRecord['createdAt']): string {
  if (!ts || typeof ts.toDate !== 'function') return '';
  const date = ts.toDate();
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeDigits(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function calculateAgeFromBirthDate(birthDate: string): number | null {
  if (!birthDate) return null;
  const normalized = normalizeDigits(birthDate.trim());
  if (!normalized) return null;

  const today = new Date();
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth() + 1;
  const currentDay = today.getDate();

  let year = 0;
  let month = 1;
  let day = 1;
  let hasMonthDay = false;

  const parts = normalized.split(/[/\-.\s]+/).filter(Boolean);
  if (parts.length >= 3) {
    const p0 = Number.parseInt(parts[0], 10);
    const p1 = Number.parseInt(parts[1], 10);
    const p2 = Number.parseInt(parts[2], 10);
    if (parts[0].length === 4 && !Number.isNaN(p0)) {
      year = p0;
      month = p1;
      day = p2;
      hasMonthDay = true;
    } else if (parts[2].length === 4 && !Number.isNaN(p2)) {
      day = p0;
      month = p1;
      year = p2;
      hasMonthDay = true;
    }
  } else {
    const yearMatch = normalized.match(/\b(19\d{2}|20\d{2})\b/);
    if (yearMatch) {
      year = Number.parseInt(yearMatch[1], 10);
    }
  }

  if (!year || year < 1920 || year > currentYear) return null;

  let age = currentYear - year;
  if (hasMonthDay && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
    if (currentMonth < month || (currentMonth === month && currentDay < day)) {
      age -= 1;
    }
  }

  return age >= 0 && age <= 120 ? age : null;
}

const STATUS_TEXT_COLORS: Record<SubmissionStatus, string> = {
  new: 'text-[#A97250]',
  reviewed: 'text-slate-700',
  approved: 'text-emerald-700',
  rejected: 'text-red-700',
};

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  user,
  authReady,
  isAdmin,
  adminCheckLoading,
}) => {
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [authError, setAuthError] = useState('');
  const [authInfoMessage, setAuthInfoMessage] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [sendingVerify, setSendingVerify] = useState(false);

  // Change / Set Password modal inside dashboard
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [passwordModalMsg, setPasswordModalMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [committeeFilter, setCommitteeFilter] = useState('');
  const [ageRangeFilter, setAgeRangeFilter] = useState('');
  const [ageMin, setAgeMin] = useState('');
  const [ageMax, setAgeMax] = useState('');
  const [genderFilter, setGenderFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [partyFilter, setPartyFilter] = useState('');
  const [voterFilter, setVoterFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  // Selection
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Attachments map keyed by submissionId
  const [attachmentsBySubId, setAttachmentsBySubId] = useState<
    Record<string, SubmissionAttachment[]>
  >({});

  // Modal state
  const [activeSubmission, setActiveSubmission] = useState<SubmissionRecord | null>(null);
  const [modalLoadingAttachments, setModalLoadingAttachments] = useState(false);
  const [isEditingForm, setIsEditingForm] = useState(false);
  const [editFormDraft, setEditFormDraft] = useState<MembershipFormData | null>(null);
  const [editStatus, setEditStatus] = useState<SubmissionStatus>('new');
  const [editSecretariat, setEditSecretariat] = useState('');
  const [savingAdminEdit, setSavingAdminEdit] = useState(false);
  const [saveNotice, setSaveNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [transferSubmission, setTransferSubmission] = useState<SubmissionRecord | null>(null);
  const [transferLoadingAttachments, setTransferLoadingAttachments] = useState(false);
  const [showBackupModal, setShowBackupModal] = useState(false);
  const [backupCleanupMode, setBackupCleanupMode] = useState(false);
  const [approvingAll, setApprovingAll] = useState(false);
  const [actionToast, setActionToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Print & PDF batch staging state
  const [batchRenderList, setBatchRenderList] = useState<SubmissionRecord[]>([]);
  const [busyAction, setBusyAction] = useState<string>('');
  const [pdfProgress, setPdfProgress] = useState<{ current: number; total: number } | null>(null);
  const pdfStageRef = useRef<HTMLDivElement>(null);
  const printContainerRef = useRef<HTMLDivElement>(null);

  const loadData = useCallback(async () => {
    if (!authReady || !user || !isAdmin) return;
    setLoading(true);
    setLoadError('');
    try {
      const rows = await fetchSubmissions(2000);
      setSubmissions(rows);
      void backfillLegacyPhoneLocks(rows);
    } catch (err) {
      console.error(err);
      setLoadError('نەتوانرا فۆرمەکان لە بنکەدراوە بهێنرێنەوە. تکایە دووبارە هەوڵ بدەوە.');
    } finally {
      setLoading(false);
    }
  }, [authReady, user, isAdmin]);

  useEffect(() => {
    if (authReady && user && isAdmin) {
      void loadData();
    }
  }, [authReady, user, isAdmin, loadData]);

  // Any extra legacy committee values from older submissions not in the official grouped lists
  const extraCommitteeOptions = useMemo(() => {
    const known = new Set<string>([
      ...REPRESENTATIVE_SCHOOL_OPTIONS,
      ...ACTIVITY_GROUP_OPTIONS,
    ]);
    const extra = new Set<string>();
    submissions.forEach((s) => {
      const val = (s.representativeCommittee || s.headerCommittee).trim();
      if (val && !known.has(val)) extra.add(val);
    });
    return Array.from(extra).sort((a, b) => a.localeCompare(b, 'ku'));
  }, [submissions]);

  // Filtered submissions
  const filteredSubmissions = useMemo(() => {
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

      if (ageRangeFilter || (minAgeNum !== null && !Number.isNaN(minAgeNum)) || (maxAgeNum !== null && !Number.isNaN(maxAgeNum))) {
        const age = calculateAgeFromBirthDate(sub.birthDate);
        if (age === null) return false;

        if (ageRangeFilter === 'under18' && !(age < 18)) return false;
        if (ageRangeFilter === '18-25' && !(age >= 18 && age <= 25)) return false;
        if (ageRangeFilter === '26-35' && !(age >= 26 && age <= 35)) return false;
        if (ageRangeFilter === '36-45' && !(age >= 36 && age <= 45)) return false;
        if (ageRangeFilter === 'over45' && !(age > 45)) return false;

        if (minAgeNum !== null && !Number.isNaN(minAgeNum) && age < minAgeNum) return false;
        if (maxAgeNum !== null && !Number.isNaN(maxAgeNum) && age > maxAgeNum) return false;
      }

      if (genderFilter && sub.gender !== genderFilter) return false;
      if (statusFilter && sub.status !== statusFilter) return false;
      if (partyFilter && sub.hasPartyBackground !== partyFilter) return false;
      if (voterFilter && sub.hasVoterCard !== voterFilter) return false;

      if (dateFrom || dateTo) {
        const iso = toIsoDate(sub.createdAt);
        if (!iso) return false;
        if (dateFrom && iso < dateFrom) return false;
        if (dateTo && iso > dateTo) return false;
      }

      return true;
    });
  }, [
    submissions,
    searchQuery,
    committeeFilter,
    ageRangeFilter,
    ageMin,
    ageMax,
    genderFilter,
    statusFilter,
    partyFilter,
    voterFilter,
    dateFrom,
    dateTo,
  ]);

  const hasActiveFilters = Boolean(
    searchQuery ||
      committeeFilter ||
      ageRangeFilter ||
      ageMin ||
      ageMax ||
      genderFilter ||
      statusFilter ||
      partyFilter ||
      voterFilter ||
      dateFrom ||
      dateTo
  );

  const clearFilters = () => {
    setSearchQuery('');
    setCommitteeFilter('');
    setAgeRangeFilter('');
    setAgeMin('');
    setAgeMax('');
    setGenderFilter('');
    setStatusFilter('');
    setPartyFilter('');
    setVoterFilter('');
    setDateFrom('');
    setDateTo('');
  };

  // KPI metrics
  const kpiCounts = useMemo(() => {
    let newCount = 0;
    let approvedCount = 0;
    submissions.forEach((s) => {
      if (s.status === 'new') newCount += 1;
      if (s.status === 'approved') approvedCount += 1;
    });
    return {
      total: submissions.length,
      filtered: filteredSubmissions.length,
      newCount,
      approvedCount,
    };
  }, [submissions, filteredSubmissions.length]);

  const storageStats = useMemo(
    () => computeDatabaseStorageStats(submissions, attachmentsBySubId),
    [submissions, attachmentsBySubId]
  );

  const targetBatchList = useMemo(() => {
    if (selectedIds.size > 0) {
      return filteredSubmissions.filter((s) => selectedIds.has(s.id));
    }
    return filteredSubmissions;
  }, [filteredSubmissions, selectedIds]);

  const unapprovedTargetList = useMemo(
    () => targetBatchList.filter((s) => s.status !== 'approved'),
    [targetBatchList]
  );

  const selectedSubmissionsList = useMemo(
    () => submissions.filter((s) => selectedIds.has(s.id)),
    [submissions, selectedIds]
  );

  const allFilteredSelected =
    filteredSubmissions.length > 0 &&
    filteredSubmissions.every((s) => selectedIds.has(s.id));

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredSubmissions.map((s) => s.id)));
    }
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const ensureAttachmentsLoaded = async (list: SubmissionRecord[]) => {
    const updatedMap: Record<string, SubmissionAttachment[]> = { ...attachmentsBySubId };
    for (const item of list) {
      if (
        (item.idPhotoCount > 0 || item.hasPersonalPhoto) &&
        !updatedMap[item.id]
      ) {
        try {
          const atts = await fetchSubmissionAttachments(item.id);
          updatedMap[item.id] = atts;
        } catch (err) {
          console.error('Attachment load error for', item.id, err);
          updatedMap[item.id] = [];
        }
      }
    }
    setAttachmentsBySubId(updatedMap);
    return updatedMap;
  };

  const buildFormDraftFromRecord = (sub: SubmissionRecord): MembershipFormData => ({
    headerBranch: sub.headerBranch,
    headerArea: sub.headerArea,
    headerCommittee: sub.headerCommittee || sub.representativeCommittee,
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
    city: sub.city || 'هەولێر',
    district: sub.district || 'خەبات',
    subdistrict: sub.subdistrict,
    neighborhoodVillage: sub.neighborhoodVillage,
    secretariatOffice: sub.secretariatOffice,
    branch: sub.branch || 'دەوروبەری هەولێر',
    area: sub.area || 'خەبات',
    representativeCommittee: sub.representativeCommittee || sub.headerCommittee,
    hasPartyBackground: sub.hasPartyBackground,
    partyBackgroundDetails: sub.partyBackgroundDetails,
    hasVoterCard: sub.hasVoterCard,
    partyIdCode: sub.partyIdCode,
    notes: sub.notes,
  });

  const openPreviewModal = async (sub: SubmissionRecord, startInEditMode = false) => {
    setActiveSubmission(sub);
    setEditFormDraft(buildFormDraftFromRecord(sub));
    setIsEditingForm(startInEditMode);
    setEditStatus(sub.status);
    setEditSecretariat(sub.secretariatOffice);
    setSaveNotice(null);
    if ((sub.idPhotoCount > 0 || sub.hasPersonalPhoto) && !attachmentsBySubId[sub.id]) {
      setModalLoadingAttachments(true);
      try {
        const atts = await fetchSubmissionAttachments(sub.id);
        setAttachmentsBySubId((prev) => ({ ...prev, [sub.id]: atts }));
      } catch (err) {
        console.error(err);
      } finally {
        setModalLoadingAttachments(false);
      }
    }
  };

  const handleEditFormField = <K extends keyof MembershipFormData>(
    field: K,
    value: MembershipFormData[K]
  ) => {
    setEditFormDraft((prev) => {
      if (!prev) return prev;
      if (field === 'educationLevel') {
        const lvl = value as MembershipFormData['educationLevel'];
        return {
          ...prev,
          educationLevel: lvl,
          diplomaDuration: lvl !== 'دیپلۆم' ? '' : prev.diplomaDuration,
          universityInstitute:
            lvl === 'قوتابخانە' || lvl === 'بێ بڕوانامە' ? '' : prev.universityInstitute,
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
  };

  const openKsyTransferModal = async (sub: SubmissionRecord) => {
    setTransferSubmission(sub);
    if ((sub.idPhotoCount > 0 || sub.hasPersonalPhoto) && !attachmentsBySubId[sub.id]) {
      setTransferLoadingAttachments(true);
      try {
        const atts = await fetchSubmissionAttachments(sub.id);
        setAttachmentsBySubId((prev) => ({ ...prev, [sub.id]: atts }));
      } catch (err) {
        console.error(err);
      } finally {
        setTransferLoadingAttachments(false);
      }
    }
  };

  const handleSaveAdminEdits = async () => {
    if (!activeSubmission) return;
    setSavingAdminEdit(true);
    setSaveNotice(null);

    try {
      if (isEditingForm && editFormDraft) {
        const mergedDraft: MembershipFormData = {
          ...editFormDraft,
          secretariatOffice: editSecretariat,
        };

        const cleanMobile = sanitizeMobileInput(mergedDraft.mobileNumber);
        const cleanNationalId = sanitizeNationalIdInput(mergedDraft.nationalIdNumber);

        if (!mergedDraft.firstName.trim() || !mergedDraft.fatherName.trim()) {
          setSaveNotice({ type: 'err', text: 'ناوی خۆت و ناوی باوک پێویستن.' });
          return;
        }
        if (cleanMobile.length < 10 || cleanMobile.length > 11) {
          setSaveNotice({
            type: 'err',
            text: 'ژمارەی مۆبایل دەبێت ١٠ یان ١١ ژمارە بێت.',
          });
          return;
        }
        if (mergedDraft.nationalIdNumber.trim() && cleanNationalId.length !== 12) {
          setSaveNotice({
            type: 'err',
            text: 'ژمارەی کارتی نیشتمانی دەبێت بە تەواوی ١٢ ژمارە بێت.',
          });
          return;
        }

        const { sanitized, mobileHash } = await updateSubmissionFullForm(
          activeSubmission.id,
          mergedDraft,
          editStatus,
          activeSubmission.mobileNumber,
          activeSubmission.mobileHash
        );

        const updatedRecord: SubmissionRecord = {
          ...activeSubmission,
          ...sanitized,
          mobileHash,
          status: editStatus,
        };

        setSubmissions((prev) =>
          prev.map((s) => (s.id === activeSubmission.id ? updatedRecord : s))
        );
        setActiveSubmission(updatedRecord);
        setEditFormDraft(buildFormDraftFromRecord(updatedRecord));
        setEditSecretariat(updatedRecord.secretariatOffice);
        setIsEditingForm(false);
        setSaveNotice({ type: 'ok', text: 'هەموو گۆڕانکارییەکانی فۆرمەکە پاشەکەوت کران.' });
        return;
      }

      await updateSubmissionAdminFields(activeSubmission.id, {
        status: editStatus,
        secretariatOffice: editSecretariat,
      });
      setSubmissions((prev) =>
        prev.map((s) =>
          s.id === activeSubmission.id
            ? { ...s, status: editStatus, secretariatOffice: editSecretariat.trim() }
            : s
        )
      );
      setActiveSubmission((prev) =>
        prev
          ? { ...prev, status: editStatus, secretariatOffice: editSecretariat.trim() }
          : null
      );
      setSaveNotice({ type: 'ok', text: 'گۆڕانکارییەکان پاشەکەوت کران.' });
    } catch (err) {
      console.error(err);
      if (err instanceof DuplicateMobileError) {
        setSaveNotice({ type: 'err', text: err.message });
      } else {
        setSaveNotice({ type: 'err', text: 'کێشەیەک لە پاشەکەوتکردندا ڕوویدا.' });
      }
    } finally {
      setSavingAdminEdit(false);
    }
  };

  const handleBulkApproveAll = async () => {
    if (unapprovedTargetList.length === 0 || approvingAll || Boolean(busyAction)) return;
    setApprovingAll(true);
    setActionToast(null);
    setBusyAction(`پەسەندکردنی ${unapprovedTargetList.length} فۆرم...`);
    try {
      const targetIds = new Set(unapprovedTargetList.map((s) => s.id));
      const approvedCount = await bulkApproveSubmissions(unapprovedTargetList, (done, total) => {
        setBusyAction(`پەسەندکردنی فۆرمەکان (${done} لە ${total})...`);
      });

      setSubmissions((prev) =>
        prev.map((s) => (targetIds.has(s.id) ? { ...s, status: 'approved' } : s))
      );
      if (activeSubmission && targetIds.has(activeSubmission.id)) {
        setActiveSubmission((prev) => (prev ? { ...prev, status: 'approved' } : null));
        setEditStatus('approved');
      }
      setActionToast({
        type: 'ok',
        text: `${approvedCount} فۆرم بە سەرکەوتوویی کران بە پەسەندکراو.`,
      });
    } catch (err) {
      console.error('Bulk approve error:', err);
      setActionToast({
        type: 'err',
        text: 'کێشەیەک لە پەسەندکردنی فۆرمەکاندا ڕوویدا؛ تکایە دووبارە هەوڵ بدەوە.',
      });
    } finally {
      setApprovingAll(false);
      setBusyAction('');
    }
  };

  const handleDeleteSubmission = async (id: string) => {
    setDeletingId(id);
    const target = submissions.find((s) => s.id === id);
    try {
      await deleteSubmissionWithAttachments(
        id,
        target?.mobileNumber,
        target?.mobileHash,
        true
      );
      setSubmissions((prev) => prev.filter((s) => s.id !== id));
      setAttachmentsBySubId((prev) => {
        if (!(id in prev)) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      if (activeSubmission?.id === id) {
        setActiveSubmission(null);
        setIsEditingForm(false);
        setEditFormDraft(null);
      }
      setConfirmDeleteId(null);
    } catch (err) {
      console.error(err);
    } finally {
      setDeletingId(null);
    }
  };

  const handleBulkDeleteAfterBackup = async (
    items: SubmissionRecord[],
    releasePhoneLocks: boolean,
    onProgress: (done: number, total: number) => void
  ): Promise<number> => {
    const deletedCount = await bulkDeleteSubmissionsWithAttachments(
      items,
      { releasePhoneLocks },
      onProgress
    );
    const deletedIds = new Set(items.map((s) => s.id));
    setSubmissions((prev) => prev.filter((s) => !deletedIds.has(s.id)));
    setAttachmentsBySubId((prev) => {
      const next = { ...prev };
      deletedIds.forEach((id) => {
        delete next[id];
      });
      return next;
    });
    setSelectedIds((prev) => {
      const next = new Set(prev);
      deletedIds.forEach((id) => next.delete(id));
      return next;
    });
    if (activeSubmission && deletedIds.has(activeSubmission.id)) {
      setActiveSubmission(null);
      setIsEditingForm(false);
      setEditFormDraft(null);
    }
    setActionToast({
      type: 'ok',
      text: `${deletedCount} فۆرم دوای هەڵگرتنی باکئاپ بە سەرکەوتوویی لە داتابەیس سڕانەوە.`,
    });
    return deletedCount;
  };

  const handlePrintForms = async (items: SubmissionRecord[]) => {
    if (items.length === 0) return;
    setBusyAction('ئامادەکردنی فۆرمەکان بۆ پرینتکردن...');
    try {
      await ensureAttachmentsLoaded(items);
      setBatchRenderList(items);
      // Wait for React commit and decode every uploaded photo inside the print sheets
      await new Promise((resolve) => setTimeout(resolve, 180));
      await waitForImagesReady(printContainerRef.current ?? document);
      setBusyAction('');
      window.print();
    } catch (err) {
      console.error(err);
      setBusyAction('');
    }
  };

  const triggerImageFileDownload = (dataUrl: string, filename: string) => {
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const buildAttachmentDownloadName = (
    sub: SubmissionRecord,
    att: SubmissionAttachment,
    idIndex: number
  ): string => {
    const baseName = (getFullName(sub) || sub.firstName || sub.id)
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '')
      .replace(/\s+/g, '_');
    const ext =
      att.mimeType === 'image/png'
        ? 'png'
        : att.mimeType === 'image/webp'
        ? 'webp'
        : 'jpg';
    const label =
      att.kind === 'personal_photo' ? 'wenay-kasi' : `wenay-nasnama-${idIndex}`;
    return `${baseName}-${label}.${ext}`;
  };

  const handleDownloadSingleAttachment = (
    sub: SubmissionRecord,
    att: SubmissionAttachment,
    idIndex: number
  ) => {
    const filename = buildAttachmentDownloadName(sub, att, idIndex);
    triggerImageFileDownload(att.dataUrl, filename);
  };

  const handleDownloadSubmissionImages = async (sub: SubmissionRecord) => {
    setBusyAction('ئامادەکردنی وێنەکان بۆ داگرتن...');
    try {
      const map = await ensureAttachmentsLoaded([sub]);
      const atts = map[sub.id] || [];
      if (atts.length === 0) return;

      let idIdx = 0;
      for (let i = 0; i < atts.length; i += 1) {
        const att = atts[i];
        if (att.kind === 'id_card') idIdx += 1;
        const filename = buildAttachmentDownloadName(sub, att, idIdx);
        triggerImageFileDownload(att.dataUrl, filename);
        if (i < atts.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 220));
        }
      }
    } catch (err) {
      console.error('Image download error:', err);
    } finally {
      setBusyAction('');
    }
  };

  const handleExportPdf = async (items: SubmissionRecord[], customFilename?: string) => {
    if (items.length === 0) return;
    setBusyAction('ئامادەکردنی فایلەکانی PDF...');
    setPdfProgress({ current: 0, total: items.length });
    try {
      await ensureAttachmentsLoaded(items);
      setBatchRenderList(items);

      // Give React and images time to mount inside the off-screen A4 staging container
      await new Promise((resolve) => setTimeout(resolve, 400));

      const stage = pdfStageRef.current;
      if (!stage) return;
      const sheetNodes = Array.from(
        stage.querySelectorAll<HTMLElement>('[data-pdf-sheet="true"]')
      );
      if (sheetNodes.length === 0) return;

      const today = new Date().toISOString().slice(0, 10);
      const filename =
        customFilename || `formi-andamgiri-${items.length}-forms-${today}.pdf`;

      await exportSheetElementsToPdf(sheetNodes, filename, (current, total) => {
        setPdfProgress({ current, total });
      });
    } catch (err) {
      console.error('PDF export error:', err);
    } finally {
      setBusyAction('');
      setPdfProgress(null);
    }
  };

  const handleEmailPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthInfoMessage('');

    if (!emailInput.trim() || !passwordInput) {
      setAuthError('تکایە ئیمەیڵ و وشەی نهێنی (پاسۆرد) بنووسە.');
      return;
    }

    setSigningIn(true);
    try {
      await signInAdminWithEmailPassword(emailInput, passwordInput);
      setPasswordInput('');
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: string }).code)
          : '';
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setAuthError(
          'ئیمەیڵ یان وشەی نهێنی هەڵەیە. ئەگەر هێشتا پاسۆردت بۆ ئەم ئیمەیڵە دانەناوە یان لەبیرت چووەتەوە، کلیک لە «دانان یان گۆڕینی پاسۆرد» بکە یان بە گووگڵ بچۆ ژوورەوە و پاسۆردی نوێ دابنێ.'
        );
      } else if (code === 'auth/invalid-email') {
        setAuthError('شێوازی ئیمەیڵەکە دروست نییە.');
      } else if (code === 'auth/operation-not-allowed') {
        setAuthError(
          'چوونەژوورەوە بە ئیمەیڵ و پاسۆرد لە Firebase Console چالاک نەکراوە. تکایە لە بەشی Authentication -> Sign-in method چالاکی بکە.'
        );
      } else if (code === 'auth/too-many-requests') {
        setAuthError('هەوڵی زۆر دراوە، تکایە چەند خولەکێک چاوەڕوانبە و دووبارە هەوڵ بدەوە.');
      } else {
        setAuthError('چوونەژوورەوە سەرکەوتوو نەبوو. تکایە دووبارە هەوڵ بدەوە.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleGoogleFallbackSignIn = async () => {
    setAuthError('');
    setAuthInfoMessage('');
    setSigningIn(true);
    try {
      await signInAdminWithGoogle();
    } catch {
      setAuthError('چوونەژوورەوە بە هەژماری گووگڵ سەرکەوتوو نەبوو.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleUpdatePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordModalMsg(null);
    if (newPasswordInput.length < 6) {
      setPasswordModalMsg({
        type: 'err',
        text: 'وشەی نهێنی نوێ دەبێت لانیکەم ٦ پیت یان ژمارە بێت.',
      });
      return;
    }
    if (newPasswordInput !== confirmPasswordInput) {
      setPasswordModalMsg({
        type: 'err',
        text: 'وشەی نهێنی و دووبارەکردنەوەکەی یەک ناگرنەوە.',
      });
      return;
    }
    setUpdatingPassword(true);
    try {
      await setOrUpdateAdminPassword(newPasswordInput);
      setNewPasswordInput('');
      setConfirmPasswordInput('');
      setPasswordModalMsg({
        type: 'ok',
        text: 'وشەی نهێنی بە سەرکەوتوویی دانرا/گۆڕدرا. لەمەودوا دەتوانیت بە ئیمەیڵ و ئەم پاسۆردە بچیتە ژوورەوە.',
      });
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: string }).code)
          : '';
      if (code === 'auth/requires-recent-login') {
        setPasswordModalMsg({
          type: 'err',
          text: 'بۆ گۆڕینی پاسۆرد تکایە سەرەتا بچۆ دەرەوە و دووبارە بچۆ ژوورەوە، یان لە شاشەی چوونەژوورەوە «گۆڕینی پاسۆرد» بەکاربهێنە.',
        });
      } else {
        setPasswordModalMsg({
          type: 'err',
          text: 'نەتوانرا پاسۆردەکە بگۆڕدرێت. تکایە دووبارە هەوڵ بدەوە.',
        });
      }
    } finally {
      setUpdatingPassword(false);
    }
  };

  const handlePasswordReset = async () => {
    setAuthError('');
    setAuthInfoMessage('');
    if (!emailInput.trim()) {
      setAuthError('سەرەتا ئیمەیڵی ئەدمین لە خانەی سەرەوە بنووسە بۆ ناردنی بەستەری دانان/گۆڕینی پاسۆرد.');
      return;
    }
    setSendingReset(true);
    try {
      await sendAdminPasswordReset(emailInput);
      setAuthInfoMessage('بەستەری دانان/گۆڕینی وشەی نهێنی نێردرا بۆ ئیمەیڵەکەت (سندوقی Inbox و Spam بپشکنە).');
    } catch {
      setAuthError('نەتوانرا بەستەری گۆڕینی وشەی نهێنی بنێردرێت. دڵنیابە لە ڕاستی ئیمەیڵەکە.');
    } finally {
      setSendingReset(false);
    }
  };

  const handleResendVerification = async () => {
    setSendingVerify(true);
    setAuthInfoMessage('');
    try {
      await sendAdminEmailVerification();
      setAuthInfoMessage('بەستەری پشتڕاستکردنەوەی ئیمەیڵ نێردرا. دوای کلیککردن لەسەری پەڕەکە نوێ بکەوە.');
    } catch {
      setAuthInfoMessage('نەتوانرا ئیمەیڵ بنێردرێت، تکایە دواتر هەوڵ بدەوە.');
    } finally {
      setSendingVerify(false);
    }
  };

  // Auth loading state
  if (!authReady || adminCheckLoading) {
    return (
      <div className="max-w-3xl mx-auto py-20 px-4 text-center">
        <Loader2 className="w-7 h-7 animate-spin text-[#A97250] mx-auto mb-3" />
        <p className="text-sm text-neutral-600">پشکنینی دەسەڵاتی ئەدمین...</p>
      </div>
    );
  }

  // Not signed in -> Admin Email & Password Sign-in Screen
  if (!user) {
    return (
      <div className="max-w-md mx-auto py-14 px-4">
        <form
          onSubmit={handleEmailPasswordSubmit}
          noValidate
          className="bg-white border border-neutral-200 rounded-lg p-7 text-right space-y-5"
        >
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-neutral-900">چوونەژوورەوەی ئەدمین</h1>
            <p className="text-sm text-neutral-600 leading-relaxed">
              بۆ بینینی فۆرمە نێردراوەکان، فلتەرکردن، پرینتکردن و داگرتنی فایلەکانی PDF بە ئیمەیڵ و وشەی نهێنی ئەدمین بچۆ ژوورەوە.
            </p>
          </div>

          <div className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                ئیمەیڵ
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-neutral-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  dir="ltr"
                  autoComplete="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="muhammadbarzan889@gmail.com"
                  className="w-full pr-9 pl-3 py-3 sm:py-2.5 text-[15px] sm:text-sm text-left bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250]"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                وشەی نهێنی (پاسۆرد)
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-neutral-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="current-password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pr-9 pl-10 py-3 sm:py-2.5 text-[15px] sm:text-sm text-left bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250]"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'شاردنەوەی پاسۆرد' : 'پیشاندانی پاسۆرد'}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1.5 text-neutral-500 hover:text-neutral-800 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          {authError && (
            <div className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2.5 leading-relaxed">
              {authError}
            </div>
          )}

          {authInfoMessage && (
            <div className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2.5 leading-relaxed">
              {authInfoMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={signingIn}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 sm:py-2.5 text-sm font-semibold text-white bg-[#A97250] hover:bg-[#915E3F] disabled:opacity-60 rounded-md transition-colors cursor-pointer"
          >
            {signingIn ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <LogIn className="w-4 h-4" />
            )}
            چوونەژوورەوە
          </button>

          <div className="flex flex-col items-center gap-2.5 pt-2 border-t border-neutral-200">
            <button
              type="button"
              onClick={() => void handlePasswordReset()}
              disabled={sendingReset}
              className="text-xs font-medium text-neutral-600 hover:text-[#A97250] transition-colors cursor-pointer py-1"
            >
              {sendingReset ? 'دەنێردرێت...' : 'وشەی نهێنیت لەبیرچووە؟ دانان یان گۆڕینی پاسۆرد'}
            </button>
            <button
              type="button"
              onClick={() => void handleGoogleFallbackSignIn()}
              disabled={signingIn}
              className="w-full py-2.5 sm:py-2 text-xs font-semibold text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-md transition-colors cursor-pointer"
            >
              چوونەژوورەوەی خێرا بە گووگڵ (بۆ دانانی پاسۆردی نوێ)
            </button>
          </div>
        </form>
      </div>
    );
  }

  // Signed in but email not verified yet
  if (!user.emailVerified) {
    return (
      <div className="max-w-md mx-auto py-16 px-4">
        <div className="bg-white border border-neutral-200 rounded-lg p-7 text-right space-y-4">
          <h1 className="text-lg font-bold text-neutral-900">پشتڕاستکردنەوەی ئیمەیڵ پێویستە</h1>
          <p className="text-sm text-neutral-600 leading-relaxed">
            ئیمەیڵەکەت (<span className="font-semibold text-neutral-900" dir="ltr">{user.email}</span>) هێشتا پشتڕاست نەکراوەتەوە. بۆ کردنەوەی داشبۆردی ئەدمین بە شێوەی سەلامەت، تکایە سەرەتا ئیمەیڵەکەت پشتڕاست بکەوە.
          </p>
          {authInfoMessage && (
            <div className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">
              {authInfoMessage}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleResendVerification()}
              disabled={sendingVerify}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#A97250] hover:bg-[#915E3F] disabled:opacity-50 rounded-md cursor-pointer"
            >
              {sendingVerify ? 'دەنێردرێت...' : 'ناردنی بەستەری پشتڕاستکردنەوە'}
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-3.5 py-2 text-xs font-semibold text-neutral-800 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-md cursor-pointer"
            >
              پشکنینەوە
            </button>
            <button
              type="button"
              onClick={() => void signOutAdmin()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-md cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              چوونەدەرەوە
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Signed in but not admin
  if (!isAdmin) {
    return (
      <div className="max-w-md mx-auto py-16 px-4">
        <div className="bg-white border border-neutral-200 rounded-lg p-7 text-right space-y-4">
          <h1 className="text-lg font-bold text-neutral-900">دەسەڵاتی ئەدمینت نییە</h1>
          <p className="text-sm text-neutral-600 leading-relaxed">
            ئەم هەژمارە (<span className="font-semibold text-neutral-900" dir="ltr">{user.email}</span>) مۆڵەتی چوونەناو داشبۆردی ئەدمینی نییە. تکایە بە هەژماری ئەدمین (<span className="font-medium" dir="ltr">{BOOTSTRAPPED_ADMIN_EMAIL}</span>) بچۆ ژوورەوە.
          </p>
          <button
            type="button"
            onClick={() => void signOutAdmin()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-neutral-800 bg-neutral-100 hover:bg-neutral-200 rounded-md transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            چوونەدەرەوە و گۆڕینی هەژمار
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="no-print max-w-[1360px] mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* Top Admin Title & Primary Batch Actions */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-neutral-900">
              داشبۆردی بەڕێوەبردنی فۆرمەکانی ئەندامگیری
            </h1>
            <div className="mt-1 flex items-center gap-2 text-xs text-neutral-500">
              <span>بەڕێوەبەر:</span>
              <span dir="ltr" className="font-medium text-neutral-700">
                {user.email}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {kpiCounts.filtered} لە کۆی {kpiCounts.total} فۆرم
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setPasswordModalMsg(null);
                setNewPasswordInput('');
                setConfirmPasswordInput('');
                setShowPasswordModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-700 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <KeyRound className="w-3.5 h-3.5" />
              گۆڕینی پاسۆرد
            </button>

            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading || Boolean(busyAction)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-700 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              نوێکردنەوە
            </button>

            <button
              type="button"
              onClick={() => void handleBulkApproveAll()}
              disabled={unapprovedTargetList.length === 0 || approvingAll || Boolean(busyAction)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {approvingAll ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCheck className="w-3.5 h-3.5" />
              )}
              {selectedIds.size > 0
                ? `پەسەندکردنی دیاریکراوەکان (${unapprovedTargetList.length})`
                : `پەسەندکراو بۆ هەمووی (${unapprovedTargetList.length})`}
            </button>

            <button
              type="button"
              onClick={() => {
                setBackupCleanupMode(false);
                setShowBackupModal(true);
              }}
              disabled={submissions.length === 0 || Boolean(busyAction)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-neutral-900 hover:bg-neutral-800 disabled:opacity-50 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Database className="w-3.5 h-3.5" />
              باکئاپ و پاککردنەوە
            </button>

            <button
              type="button"
              onClick={() => {
                const today = new Date().toISOString().slice(0, 10);
                exportSubmissionsToExcelCsv(
                  targetBatchList,
                  `formi-andamgiri-${targetBatchList.length}-${today}.csv`
                );
              }}
              disabled={targetBatchList.length === 0 || Boolean(busyAction)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 disabled:opacity-50 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              داگرتنی Excel ({targetBatchList.length})
            </button>

            <button
              type="button"
              onClick={() => void handlePrintForms(targetBatchList)}
              disabled={targetBatchList.length === 0 || Boolean(busyAction)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-900 bg-white border border-neutral-300 hover:bg-neutral-50 disabled:opacity-50 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              {selectedIds.size > 0
                ? `پرینتکردنی دیاریکراوەکان (${targetBatchList.length})`
                : `پرینتکردنی هەمووی (${targetBatchList.length})`}
            </button>

            <button
              type="button"
              onClick={() => void handleExportPdf(targetBatchList)}
              disabled={targetBatchList.length === 0 || Boolean(busyAction)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#A97250] hover:bg-[#915E3F] disabled:opacity-50 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {busyAction ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              {selectedIds.size > 0
                ? `داگرتنی دیاریکراوەکان بە PDF (${targetBatchList.length})`
                : `هەموو فۆرمەکان بکە PDF (${targetBatchList.length})`}
            </button>
          </div>
        </div>

        {/* Action Toast Banner */}
        {actionToast && (
          <div
            className={`rounded-md px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-semibold border ${
              actionToast.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            <span>{actionToast.text}</span>
            <button
              type="button"
              onClick={() => setActionToast(null)}
              aria-label="داخستن"
              className="p-0.5 hover:opacity-70 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Active Export / Print Progress Banner */}
        {busyAction && (
          <div className="bg-white border border-neutral-300 rounded-md px-4 py-3 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 text-sm font-medium text-neutral-800">
              <Loader2 className="w-4 h-4 animate-spin text-[#A97250]" />
              <span>{busyAction}</span>
            </div>
            {pdfProgress && pdfProgress.total > 0 && (
              <span className="text-xs font-semibold text-neutral-600 tabular-nums">
                فۆرمی {pdfProgress.current} لە {pdfProgress.total}
              </span>
            )}
          </div>
        )}

        {/* Pre-Full Database Storage Warning Alert (shows automatically at >= 70% capacity) */}
        {storageStats.level !== 'normal' && (
          <div
            className={`rounded-lg border px-4 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
              storageStats.level === 'critical'
                ? 'bg-red-50 border-red-300 text-red-950'
                : 'bg-amber-50 border-amber-300 text-amber-950'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  storageStats.level === 'critical' ? 'text-red-600' : 'text-amber-600'
                }`}
              />
              <div className="space-y-0.5">
                <div className="text-sm font-bold">
                  {storageStats.level === 'critical'
                    ? `ئاگاداری بەپەلە: داتابەیس خەریکە پڕ دەبێت (${storageStats.percent}% بەکارهاتووە)`
                    : `ئاگاداری پێش پڕبوونەوەی داتابەیس (${storageStats.percent}% بەکارهاتووە)`}
                </div>
                <p className="text-xs leading-relaxed opacity-90">
                  نزیکەی {storageStats.usedMb} MB لە کۆی {storageStats.limitMb} MB بەکارهاتووە (شوێن ماوە بۆ نزیکەی{' '}
                  {storageStats.estimatedRemainingForms} فۆرمی تر). تکایە پێش پڕبوونەوەی تەواو، سەرەتا باکئاپی داتاکان هەڵبگرە و پاشان فۆرمە کۆنەکان لە داتابەیس بسڕەوە.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setBackupCleanupMode(true);
                setShowBackupModal(true);
              }}
              className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-white rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                storageStats.level === 'critical'
                  ? 'bg-red-600 hover:bg-red-700'
                  : 'bg-amber-700 hover:bg-amber-800'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              هەڵگرتنی باکئاپ و سڕینەوەی داتا
            </button>
          </div>
        )}

        {/* 4-Column Flat KPI Strip (Single elevation, hairline divided) */}
        <div className="bg-white border border-neutral-200 rounded-lg grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-neutral-200">
          <div className="p-4 sm:p-5">
            <div className="text-xs font-medium text-neutral-500">کۆی فۆرمە پڕکراوەکان</div>
            <div className="mt-1.5 text-2xl font-bold text-neutral-900 tabular-nums">
              {kpiCounts.total}
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="text-xs font-medium text-neutral-500">ئەنجامی فلتەرکردن</div>
            <div className="mt-1.5 text-2xl font-bold text-[#A97250] tabular-nums">
              {kpiCounts.filtered}
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="text-xs font-medium text-neutral-500">فۆرمی نوێ</div>
            <div className="mt-1.5 text-2xl font-bold text-neutral-900 tabular-nums">
              {kpiCounts.newCount}
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="text-xs font-medium text-neutral-500">پەسەندکراو</div>
            <div className="mt-1.5 text-2xl font-bold text-emerald-700 tabular-nums">
              {kpiCounts.approvedCount}
            </div>
          </div>
        </div>

        {/* Compact Database Storage Gauge & Safe Cleanup Entry */}
        <div className="bg-white border border-neutral-200 rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="inline-flex items-center gap-1.5 font-bold text-neutral-800">
                <HardDrive className="w-3.5 h-3.5 text-[#A97250]" />
                <span>قەبارەی داتابەیس</span>
              </div>
              <div className="text-neutral-600 tabular-nums">
                <span className="font-bold text-neutral-900">
                  {formatStorageMb(storageStats.usedBytes)} MB
                </span>{' '}
                لە {storageStats.limitMb} MB ({storageStats.percent}%) · شوێن ماوە بۆ نزیکەی{' '}
                <span className="font-semibold text-neutral-800">
                  {storageStats.estimatedRemainingForms}
                </span>{' '}
                فۆرمی تر
              </div>
            </div>
            <div className="w-full h-2 bg-neutral-100 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all ${
                  storageStats.level === 'critical'
                    ? 'bg-red-600'
                    : storageStats.level === 'warning'
                      ? 'bg-amber-500'
                      : 'bg-emerald-600'
                }`}
                style={{
                  width: `${Math.min(
                    100,
                    Math.max(storageStats.usedBytes > 0 ? 1.5 : 0, storageStats.percent)
                  )}%`,
                }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setBackupCleanupMode(true);
              setShowBackupModal(true);
            }}
            disabled={submissions.length === 0 || Boolean(busyAction)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-800 bg-neutral-50 border border-neutral-300 hover:bg-neutral-100 disabled:opacity-50 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Database className="w-3.5 h-3.5 text-[#A97250]" />
            باکئاپ و بەتاڵکردنەوەی داتابەیس
          </button>
        </div>

        {/* Filter Bar */}
        <div className="bg-white border border-neutral-200 rounded-lg p-4 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            {/* Search Input */}
            <div className="md:col-span-3 relative">
              <Search className="w-4 h-4 text-neutral-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="گەڕان بە ناو، مۆبایل، کارتی نیشتمانی..."
                className="w-full pr-9 pl-3 py-2 text-sm bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250]"
              />
            </div>

            {/* Representative Committee & Activity Groups Filter */}
            <div className="md:col-span-3">
              <select
                value={committeeFilter}
                onChange={(e) => setCommitteeFilter(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250]"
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

            {/* Age Bracket Filter */}
            <div className="md:col-span-2">
              <select
                value={ageRangeFilter}
                onChange={(e) => setAgeRangeFilter(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250]"
              >
                <option value="">هەموو تەمەنەکان</option>
                <option value="under18">لە خوار ١٨ ساڵ</option>
                <option value="18-25">١٨ - ٢٥ ساڵ</option>
                <option value="26-35">٢٦ - ٣٥ ساڵ</option>
                <option value="36-45">٣٦ - ٤٥ ساڵ</option>
                <option value="over45">سەرووی ٤٥ ساڵ</option>
              </select>
            </div>

            {/* Status Filter */}
            <div className="md:col-span-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250]"
              >
                <option value="">هەموو دۆخەکان</option>
                <option value="new">نوێ</option>
                <option value="reviewed">پشکنراو</option>
                <option value="approved">پەسەندکراو</option>
                <option value="rejected">ڕەتکراوە</option>
              </select>
            </div>

            {/* Toggle More Filters / Clear */}
            <div className="md:col-span-2 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAdvancedFilters((v) => !v)}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold border rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  showAdvancedFilters
                    ? 'bg-neutral-900 text-white border-neutral-900'
                    : 'bg-white text-neutral-700 border-neutral-300 hover:bg-neutral-50'
                }`}
              >
                <Filter className="w-3.5 h-3.5" />
                فلتەری زیاتر
              </button>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  title="پاککردنەوەی فلتەرەکان"
                  className="px-2.5 py-2 text-xs font-semibold text-red-700 bg-white border border-neutral-300 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {showAdvancedFilters && (
            <div className="pt-3 border-t border-neutral-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-neutral-500 mb-1">
                  تەمەن (لە - تا)
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    maxLength={3}
                    value={ageMin}
                    onChange={(e) => setAgeMin(e.target.value.replace(/[^\d٠-٩۰-۹]/g, '').slice(0, 3))}
                    placeholder="لە"
                    className="w-full px-2 py-1.5 text-xs text-center bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250] tabular-nums"
                  />
                  <input
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    maxLength={3}
                    value={ageMax}
                    onChange={(e) => setAgeMax(e.target.value.replace(/[^\d٠-٩۰-۹]/g, '').slice(0, 3))}
                    placeholder="تا"
                    className="w-full px-2 py-1.5 text-xs text-center bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250] tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-neutral-500 mb-1">
                  ڕەگەز
                </label>
                <select
                  value={genderFilter}
                  onChange={(e) => setGenderFilter(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250]"
                >
                  <option value="">هەمووی</option>
                  <option value="نێر">نێر</option>
                  <option value="مێ">مێ</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-neutral-500 mb-1">
                  پاشخانەی حیزبی
                </label>
                <select
                  value={partyFilter}
                  onChange={(e) => setPartyFilter(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250]"
                >
                  <option value="">هەمووی</option>
                  <option value="بەڵێ">بەڵێ</option>
                  <option value="نەخێر">نەخێر</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-neutral-500 mb-1">
                  کارتی دەنگدان
                </label>
                <select
                  value={voterFilter}
                  onChange={(e) => setVoterFilter(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250]"
                >
                  <option value="">هەمووی</option>
                  <option value="بەڵێ">بەڵێ</option>
                  <option value="نەخێر">نەخێر</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-neutral-500 mb-1">
                  لە بەرواری
                </label>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250] tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-neutral-500 mb-1">
                  تا بەرواری
                </label>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250] tabular-nums"
                />
              </div>
            </div>
          )}
        </div>

        {/* Data Table */}
        <div className="bg-white border border-neutral-200 rounded-lg overflow-hidden">
          {loadError ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm font-medium text-red-700">{loadError}</p>
              <button
                type="button"
                onClick={() => void loadData()}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#A97250] hover:bg-[#915E3F] rounded-md cursor-pointer"
              >
                هەوڵدانەوە
              </button>
            </div>
          ) : loading ? (
            <div className="divide-y divide-neutral-100">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="h-[46px] px-4 flex items-center gap-4 animate-pulse">
                  <div className="w-4 h-4 bg-neutral-200 rounded" />
                  <div className="w-40 h-3.5 bg-neutral-200 rounded" />
                  <div className="w-28 h-3.5 bg-neutral-100 rounded" />
                  <div className="w-28 h-3.5 bg-neutral-100 rounded" />
                  <div className="flex-1" />
                  <div className="w-20 h-3.5 bg-neutral-200 rounded" />
                </div>
              ))}
            </div>
          ) : filteredSubmissions.length === 0 ? (
            <div className="p-14 text-center space-y-2.5">
              <FileText className="w-8 h-8 text-neutral-300 mx-auto" />
              <div className="text-sm font-semibold text-neutral-800">
                {submissions.length === 0
                  ? 'هێشتا هیچ فۆرمێک پڕ نەکراوەتەوە'
                  : 'هیچ فۆرمێک لەگەڵ ئەم فلتەرانە نەگونجا'}
              </div>
              <p className="text-xs text-neutral-500">
                {submissions.length === 0
                  ? 'هەر کاتێک هاووڵاتییەک فۆرمی ئەندامگیری بنێرێت، لێرەدا دەردەکەوێت.'
                  : 'فلتەرەکان بگۆڕە یان پاکیان بکەوە بۆ بینینی هەموو فۆرمەکان.'}
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="mt-2 px-3.5 py-1.5 text-xs font-semibold text-[#A97250] border border-[#A97250] rounded-md hover:bg-[#A97250]/5 cursor-pointer"
                >
                  لابردنی هەموو فلتەرەکان
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Mobile Touch-Friendly Card List */}
              <div className="md:hidden divide-y divide-neutral-200">
                <div className="px-3.5 py-2.5 bg-neutral-50 flex items-center justify-between text-xs text-neutral-600">
                  <button
                    type="button"
                    onClick={toggleSelectAll}
                    className="inline-flex items-center gap-2 font-semibold text-neutral-700 cursor-pointer py-1"
                  >
                    {allFilteredSelected ? (
                      <CheckSquare className="w-4 h-4 text-[#A97250]" />
                    ) : (
                      <Square className="w-4 h-4" />
                    )}
                    دیاریکردنی هەمووی ({filteredSubmissions.length})
                  </button>
                  {selectedIds.size > 0 && (
                    <span className="font-semibold text-[#A97250] tabular-nums">
                      {selectedIds.size} دیاریکراوە
                    </span>
                  )}
                </div>

                {filteredSubmissions.map((sub, index) => {
                  const isChecked = selectedIds.has(sub.id);
                  const committeeText = (sub.representativeCommittee || sub.headerCommittee).trim();
                  const ageNum = calculateAgeFromBirthDate(sub.birthDate);
                  return (
                    <div
                      key={`m-${sub.id}`}
                      className={`p-3.5 space-y-2.5 ${isChecked ? 'bg-[#A97250]/[0.05]' : ''}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => toggleSelectRow(sub.id)}
                            aria-label="دیاریکردنی فۆرم"
                            className="mt-0.5 text-neutral-500 hover:text-neutral-900 cursor-pointer"
                          >
                            {isChecked ? (
                              <CheckSquare className="w-5 h-5 text-[#A97250]" />
                            ) : (
                              <Square className="w-5 h-5" />
                            )}
                          </button>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-neutral-900 truncate">
                              {index + 1}. {getFullName(sub) || '—'}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-neutral-600">
                              <span dir="ltr" className="tabular-nums font-medium">
                                {sub.mobileNumber || '—'}
                              </span>
                              <span>·</span>
                              <span className="tabular-nums">
                                {ageNum !== null ? `${ageNum} ساڵ` : '—'}
                              </span>
                              <span>·</span>
                              <span className="tabular-nums">{formatDateKurdish(sub.createdAt)}</span>
                            </div>
                            {committeeText && (
                              <div className="mt-0.5 text-xs text-neutral-500 truncate">
                                {committeeText}
                              </div>
                            )}
                          </div>
                        </div>

                        <span
                          className={`text-xs font-bold shrink-0 ${STATUS_TEXT_COLORS[sub.status]}`}
                        >
                          {STATUS_LABELS[sub.status]}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => void openPreviewModal(sub, false)}
                          className="flex-1 min-w-[72px] inline-flex items-center justify-center gap-1 py-2 text-xs font-semibold text-neutral-800 bg-neutral-100 hover:bg-neutral-200 rounded-md cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          بینین
                        </button>
                        <button
                          type="button"
                          onClick={() => void openPreviewModal(sub, true)}
                          className="flex-1 min-w-[78px] inline-flex items-center justify-center gap-1 py-2 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-md cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          دەستکاری
                        </button>
                        {(sub.idPhotoCount > 0 || sub.hasPersonalPhoto) && (
                          <button
                            type="button"
                            onClick={() => void handleDownloadSubmissionImages(sub)}
                            disabled={Boolean(busyAction)}
                            className="flex-1 min-w-[78px] inline-flex items-center justify-center gap-1 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-md cursor-pointer"
                          >
                            <ImageDown className="w-3.5 h-3.5" />
                            وێنەکان
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void openKsyTransferModal(sub)}
                          disabled={Boolean(busyAction)}
                          className="flex-1 min-w-[90px] inline-flex items-center justify-center gap-1 py-2 text-xs font-semibold text-white bg-neutral-900 hover:bg-neutral-800 rounded-md cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          ksy.krd
                        </button>
                        <button
                          type="button"
                          onClick={() => void handlePrintForms([sub])}
                          disabled={Boolean(busyAction)}
                          className="flex-1 min-w-[72px] inline-flex items-center justify-center gap-1 py-2 text-xs font-semibold text-neutral-800 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-md cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          پرینت
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleExportPdf(
                              [sub],
                              `form-${(sub.firstName || sub.id).replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '-')}.pdf`
                            )
                          }
                          disabled={Boolean(busyAction)}
                          className="flex-1 min-w-[66px] inline-flex items-center justify-center gap-1 py-2 text-xs font-semibold text-white bg-[#A97250] hover:bg-[#915E3F] rounded-md cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          PDF
                        </button>
                        {confirmDeleteId === sub.id ? (
                          <button
                            type="button"
                            onClick={() => void handleDeleteSubmission(sub.id)}
                            disabled={deletingId === sub.id}
                            className="flex-1 min-w-[72px] inline-flex items-center justify-center py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md cursor-pointer"
                          >
                            {deletingId === sub.id ? '...' : 'دڵنیام'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(sub.id)}
                            className="flex-1 min-w-[72px] inline-flex items-center justify-center gap-1 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-md cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            سڕینەوە
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Data Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-right border-collapse">
                  <thead>
                    <tr className="bg-neutral-50 border-b border-neutral-200 text-[11.5px] font-semibold text-neutral-600">
                      <th className="py-3 px-3 w-10 text-center">
                        <button
                          type="button"
                          onClick={toggleSelectAll}
                          aria-label="دیاریکردنی هەمووی"
                          className="text-neutral-600 hover:text-neutral-900 cursor-pointer align-middle"
                        >
                          {allFilteredSelected ? (
                            <CheckSquare className="w-4 h-4 text-[#A97250]" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>
                      </th>
                      <th className="py-3 px-2 w-10 text-center">#</th>
                      <th className="py-3 px-3">ناوی چواری</th>
                      <th className="py-3 px-3">ژ.مۆبایل</th>
                      <th className="py-3 px-3">لێژنە / گرووپ</th>
                      <th className="py-3 px-3">تەمەن</th>
                      <th className="py-3 px-3">ڕەگەز</th>
                      <th className="py-3 px-3">بەروار</th>
                      <th className="py-3 px-3">دۆخ</th>
                      <th className="py-3 px-3 text-left">کردارەکان</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 text-[13px]">
                    {filteredSubmissions.map((sub, index) => {
                      const isChecked = selectedIds.has(sub.id);
                      const committeeText = (sub.representativeCommittee || sub.headerCommittee).trim();
                      const ageNum = calculateAgeFromBirthDate(sub.birthDate);
                      return (
                        <tr
                          key={sub.id}
                          className={`transition-colors hover:bg-neutral-50 ${
                            isChecked ? 'bg-[#A97250]/[0.05]' : ''
                          }`}
                        >
                          <td className="py-2.5 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => toggleSelectRow(sub.id)}
                              aria-label="دیاریکردنی فۆرم"
                              className="text-neutral-500 hover:text-neutral-900 cursor-pointer align-middle"
                            >
                              {isChecked ? (
                                <CheckSquare className="w-4 h-4 text-[#A97250]" />
                              ) : (
                                <Square className="w-4 h-4" />
                              )}
                            </button>
                          </td>
                          <td className="py-2.5 px-2 text-center text-xs text-neutral-500 tabular-nums">
                            {index + 1}
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-neutral-900 whitespace-nowrap">
                            {getFullName(sub) || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-neutral-700 tabular-nums whitespace-nowrap" dir="ltr">
                            {sub.mobileNumber || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-neutral-700 max-w-[220px] truncate" title={committeeText || undefined}>
                            {committeeText || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-neutral-700 tabular-nums whitespace-nowrap">
                            {ageNum !== null ? `${ageNum} ساڵ` : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-neutral-700 whitespace-nowrap">
                            {sub.gender || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-xs text-neutral-600 tabular-nums whitespace-nowrap">
                            {formatDateKurdish(sub.createdAt)}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`text-xs font-semibold ${STATUS_TEXT_COLORS[sub.status]}`}
                            >
                              {STATUS_LABELS[sub.status]}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-left whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void openPreviewModal(sub, false)}
                                title="بینینی فۆرم"
                                className="p-1.5 text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100 rounded transition-colors cursor-pointer"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void openPreviewModal(sub, true)}
                                title="دەستکاریکردنی فۆرم"
                                className="p-1.5 text-amber-700 hover:text-amber-900 hover:bg-amber-50 rounded transition-colors cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              {(sub.idPhotoCount > 0 || sub.hasPersonalPhoto) && (
                                <button
                                  type="button"
                                  onClick={() => void handleDownloadSubmissionImages(sub)}
                                  disabled={Boolean(busyAction)}
                                  title="داگرتنی وێنە بارکراوەکان"
                                  className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded transition-colors cursor-pointer"
                                >
                                  <ImageDown className="w-4 h-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void openKsyTransferModal(sub)}
                                disabled={Boolean(busyAction)}
                                title="گواستنەوە بۆ ksy.krd/application"
                                className="p-1.5 text-neutral-900 hover:bg-neutral-100 rounded transition-colors cursor-pointer"
                              >
                                <Send className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handlePrintForms([sub])}
                                disabled={Boolean(busyAction)}
                                title="پرینتکردنی فۆرم"
                                className="p-1.5 text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100 rounded transition-colors cursor-pointer"
                              >
                                <Printer className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleExportPdf(
                                    [sub],
                                    `form-${(sub.firstName || sub.id).replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '-')}.pdf`
                                  )
                                }
                                disabled={Boolean(busyAction)}
                                title="داگرتنی PDF"
                                className="p-1.5 text-[#A97250] hover:bg-[#A97250]/10 rounded transition-colors cursor-pointer"
                              >
                                <Download className="w-4 h-4" />
                              </button>
                              {confirmDeleteId === sub.id ? (
                                <div className="inline-flex items-center gap-1 mr-1">
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteSubmission(sub.id)}
                                    disabled={deletingId === sub.id}
                                    className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
                                  >
                                    {deletingId === sub.id ? '...' : 'دڵنیام'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2 py-1 text-[11px] font-medium text-neutral-600 hover:text-neutral-900 cursor-pointer"
                                  >
                                    لابردن
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(sub.id)}
                                  title="سڕینەوە"
                                  className="p-1.5 text-neutral-500 hover:text-red-700 hover:bg-red-50 rounded transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Form Detail & Exact Paper Preview Modal */}
      {activeSubmission && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div className="bg-[#F4F5F7] border border-neutral-300 rounded-lg w-full max-w-[920px] max-h-[94vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="bg-white border-b border-neutral-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-neutral-900">
                  {getFullName(activeSubmission)}
                </h2>
                <div className="text-xs text-neutral-500 flex items-center gap-2 mt-0.5">
                  <span className="tabular-nums">
                    بەرواری ناردن: {formatDateKurdish(activeSubmission.createdAt)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>دۆخ: {STATUS_LABELS[activeSubmission.status]}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (isEditingForm) {
                      setEditFormDraft(buildFormDraftFromRecord(activeSubmission));
                      setEditSecretariat(activeSubmission.secretariatOffice);
                      setEditStatus(activeSubmission.status);
                      setIsEditingForm(false);
                      setSaveNotice(null);
                    } else {
                      setEditFormDraft(buildFormDraftFromRecord(activeSubmission));
                      setIsEditingForm(true);
                      setSaveNotice(null);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap border transition-colors ${
                    isEditingForm
                      ? 'text-neutral-800 bg-neutral-100 border-neutral-300 hover:bg-neutral-200'
                      : 'text-amber-900 bg-amber-50 border-amber-300 hover:bg-amber-100'
                  }`}
                >
                  <Pencil className="w-3.5 h-3.5" />
                  {isEditingForm ? 'هەڵوەشاندنەوەی دەستکاری' : 'دەستکاریکردنی فۆرم'}
                </button>
                <button
                  type="button"
                  onClick={() => void openKsyTransferModal(activeSubmission)}
                  disabled={Boolean(busyAction)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-neutral-900 hover:bg-neutral-800 rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  گواستنەوە بۆ ksy.krd
                </button>
                <button
                  type="button"
                  onClick={() => void handlePrintForms([activeSubmission])}
                  disabled={Boolean(busyAction)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-neutral-800 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  پرینتکردن
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleExportPdf(
                      [activeSubmission],
                      `form-${(activeSubmission.firstName || activeSubmission.id).replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '-')}.pdf`
                    )
                  }
                  disabled={Boolean(busyAction)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#A97250] hover:bg-[#915E3F] rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  داگرتنی PDF
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSubmission(null);
                    setIsEditingForm(false);
                    setEditFormDraft(null);
                  }}
                  aria-label="داخستن"
                  className="p-1.5 text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 rounded-md cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Admin Controls Strip inside Modal */}
            <div className="bg-white border-b border-neutral-200 px-5 py-3 flex flex-wrap items-end gap-3">
              <div className="min-w-[150px]">
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                  دۆخی پێداچوونەوە
                </label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as SubmissionStatus)}
                  className="w-full px-2.5 py-1.5 text-xs bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:border-[#A97250]"
                >
                  <option value="new">نوێ</option>
                  <option value="reviewed">پشکنراو</option>
                  <option value="approved">پەسەندکراو</option>
                  <option value="rejected">ڕەتکراوە</option>
                </select>
              </div>

              <div className="flex-1 min-w-[200px]">
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                  تێبینی مەکتەبی سکرتاریەت (تایبەت بە ئەدمین)
                </label>
                <input
                  type="text"
                  value={editSecretariat}
                  maxLength={140}
                  onChange={(e) => setEditSecretariat(e.target.value)}
                  placeholder="پڕکردنەوەی خانەی مەکتەبی سکرتاریەت..."
                  className="w-full px-2.5 py-1.5 text-xs bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250]"
                />
              </div>

              <button
                type="button"
                onClick={() => void handleSaveAdminEdits()}
                disabled={savingAdminEdit}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-neutral-900 hover:bg-neutral-800 disabled:opacity-50 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                {savingAdminEdit
                  ? 'پاشەکەوت دەکرێت...'
                  : isEditingForm
                    ? 'پاشەکەوتکردنی گۆڕانکارییەکانی فۆرم'
                    : 'پاشەکەوتکردن'}
              </button>

              {saveNotice && (
                <span
                  className={`text-xs font-semibold ${
                    saveNotice.type === 'err' ? 'text-red-700' : 'text-emerald-700'
                  }`}
                >
                  {saveNotice.text}
                </span>
              )}
            </div>

            {isEditingForm && (
              <div className="bg-amber-50 border-b border-amber-200 px-5 py-2 text-xs font-semibold text-amber-900 flex items-center justify-between gap-2">
                <span>
                  دۆخی دەستکاریکردنی فۆرم چالاکە — دەتوانیت هەر خانەیەکی فۆرمەکە بگۆڕیت و دوگمەی «پاشەکەوتکردنی گۆڕانکارییەکانی فۆرم» دابگریت.
                </span>
              </div>
            )}

            {/* Scrollable Exact Paper Sheet Preview + Uploaded Images Download Strip */}
            <div className="overflow-y-auto p-4 sm:p-6 space-y-4">
              {modalLoadingAttachments && (
                <div className="text-center text-xs text-neutral-500 flex items-center justify-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  بارکردنی وێنە هاوپێچکراوەکان...
                </div>
              )}

              {!modalLoadingAttachments &&
                (attachmentsBySubId[activeSubmission.id] || []).length > 0 && (() => {
                  const allAtts = attachmentsBySubId[activeSubmission.id] || [];
                  let idCounter = 0;
                  return (
                    <div className="bg-white border border-neutral-200 rounded-lg p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-bold text-neutral-900">
                          <ImageDown className="w-4 h-4 text-[#A97250]" />
                          <span>وێنە بارکراوەکانی ئەم فۆرمە ({allAtts.length})</span>
                        </div>
                        {allAtts.length > 1 && (
                          <button
                            type="button"
                            onClick={() => void handleDownloadSubmissionImages(activeSubmission)}
                            disabled={Boolean(busyAction)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <ImageDown className="w-3.5 h-3.5" />
                            داگرتنی هەموو وێنەکان
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {allAtts.map((att, idx) => {
                          if (att.kind === 'id_card') idCounter += 1;
                          const currentIdIndex = idCounter;
                          const label =
                            att.kind === 'personal_photo'
                              ? 'وێنەی کەسی'
                              : `وێنەی ناسنامە ${currentIdIndex}`;
                          return (
                            <div
                              key={att.id ?? `${att.fileName}-${idx}`}
                              className="border border-neutral-200 rounded-md p-2 bg-neutral-50 flex flex-col gap-2"
                            >
                              <div className="bg-white border border-neutral-200 rounded overflow-hidden h-24 flex items-center justify-center p-1">
                                <img
                                  src={att.dataUrl}
                                  alt={label}
                                  referrerPolicy="no-referrer"
                                  className="max-h-full max-w-full object-contain"
                                />
                              </div>
                              <div className="text-[11px] font-semibold text-neutral-700 text-center truncate">
                                {label}
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  handleDownloadSingleAttachment(
                                    activeSubmission,
                                    att,
                                    currentIdIndex
                                  )
                                }
                                className="w-full inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold text-neutral-900 bg-white border border-neutral-300 hover:bg-neutral-100 rounded transition-colors cursor-pointer"
                              >
                                <Download className="w-3 h-3" />
                                داگرتن
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

              <PaperFormSheet
                data={
                  isEditingForm && editFormDraft
                    ? { ...editFormDraft, secretariatOffice: editSecretariat }
                    : { ...activeSubmission, secretariatOffice: editSecretariat }
                }
                mode={isEditingForm ? 'edit' : 'view'}
                onChange={isEditingForm ? handleEditFormField : undefined}
                idPhotos={(attachmentsBySubId[activeSubmission.id] || []).filter(
                  (a) => a.kind === 'id_card'
                )}
                personalPhoto={
                  (attachmentsBySubId[activeSubmission.id] || []).find(
                    (a) => a.kind === 'personal_photo'
                  ) || null
                }
              />
            </div>
          </div>
        </div>
      )}

      {/* Set / Change Admin Password Modal */}
      {showPasswordModal && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-neutral-200 rounded-lg w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#A97250]" />
                <h2 className="text-sm font-bold text-neutral-900">
                  دانان یان گۆڕینی وشەی نهێنی ئەدمین
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowPasswordModal(false)}
                aria-label="داخستن"
                className="p-1 text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUpdatePasswordSubmit} className="p-5 space-y-4 text-right">
              <p className="text-xs text-neutral-600 leading-relaxed">
                وشەی نهێنی نوێ بۆ هەژماری (<span dir="ltr" className="font-semibold text-neutral-800">{user.email}</span>) دابنێ، تا لەمەودوا ڕاستەوخۆ بە ئیمەیڵ و پاسۆرد بچیتە ژوورەوە.
              </p>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    وشەی نهێنی نوێ
                  </label>
                  <input
                    type="password"
                    dir="ltr"
                    autoComplete="new-password"
                    value={newPasswordInput}
                    onChange={(e) => setNewPasswordInput(e.target.value)}
                    placeholder="لانیکەم ٦ پیت یان ژمارە"
                    className="w-full px-3 py-2 text-sm text-left bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250]"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    دووبارەکردنەوەی وشەی نهێنی نوێ
                  </label>
                  <input
                    type="password"
                    dir="ltr"
                    autoComplete="new-password"
                    value={confirmPasswordInput}
                    onChange={(e) => setConfirmPasswordInput(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2 text-sm text-left bg-neutral-50 border border-neutral-300 rounded-md focus:outline-none focus:bg-white focus:border-[#A97250]"
                    required
                  />
                </div>
              </div>

              {passwordModalMsg && (
                <div
                  className={`text-xs font-medium rounded-md px-3 py-2.5 leading-relaxed border ${
                    passwordModalMsg.type === 'ok'
                      ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                      : 'text-red-700 bg-red-50 border-red-200'
                  }`}
                >
                  {passwordModalMsg.text}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowPasswordModal(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-md cursor-pointer"
                >
                  داخستن
                </button>
                <button
                  type="submit"
                  disabled={updatingPassword}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#A97250] hover:bg-[#915E3F] disabled:opacity-60 rounded-md cursor-pointer"
                >
                  {updatingPassword && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  پاشەکەوتکردنی پاسۆرد
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* One-Click Auto-Fill Transfer Modal to ksy.krd/application */}
      <KsyTransferModal
        submission={transferSubmission}
        attachments={
          transferSubmission ? attachmentsBySubId[transferSubmission.id] || [] : []
        }
        loadingAttachments={transferLoadingAttachments}
        onClose={() => setTransferSubmission(null)}
        onDownloadImages={(sub) => void handleDownloadSubmissionImages(sub)}
      />

      {/* Flexible Backup & Safe Post-Backup Delete Modal */}
      {showBackupModal && (
        <BackupModal
          submissions={submissions}
          selectedSubmissions={selectedSubmissionsList}
          attachmentsBySubId={attachmentsBySubId}
          storageStats={storageStats}
          initialCleanupMode={backupCleanupMode}
          initialFilters={{
            searchQuery,
            committeeFilter,
            ageRangeFilter,
            ageMin,
            ageMax,
            genderFilter,
            statusFilter,
            partyFilter,
            voterFilter,
            dateFrom,
            dateTo,
          }}
          extraCommitteeOptions={extraCommitteeOptions}
          calculateAge={calculateAgeFromBirthDate}
          toIsoDate={toIsoDate}
          ensureAttachmentsLoaded={ensureAttachmentsLoaded}
          onExportPdf={handleExportPdf}
          onBulkDeleteAfterBackup={handleBulkDeleteAfterBackup}
          onClose={() => setShowBackupModal(false)}
        />
      )}

      {/* Off-screen exact A4 staging container for multi-page PDF generation */}
      <div
        aria-hidden="true"
        className="no-print fixed left-[-99999px] top-0 pointer-events-none"
      >
        <div ref={pdfStageRef}>
          {batchRenderList.map((sub) => {
            const atts = attachmentsBySubId[sub.id] || [];
            return (
              <div key={`pdf-${sub.id}`} data-pdf-sheet="true" className="bg-white">
                <PaperFormSheet
                  data={sub}
                  mode="view"
                  forcePaperLayout
                  idPhotos={atts.filter((a) => a.kind === 'id_card')}
                  personalPhoto={atts.find((a) => a.kind === 'personal_photo') || null}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Dedicated Print-Only Container: prints every selected/filtered form on its own crisp A4 sheet */}
      <div ref={printContainerRef} className="hidden print-only-container">
        {batchRenderList.map((sub) => {
          const atts = attachmentsBySubId[sub.id] || [];
          return (
            <PaperFormSheet
              key={`print-${sub.id}`}
              data={sub}
              mode="view"
              forcePaperLayout
              idPhotos={atts.filter((a) => a.kind === 'id_card')}
              personalPhoto={atts.find((a) => a.kind === 'personal_photo') || null}
            />
          );
        })}
      </div>
    </>
  );
};
