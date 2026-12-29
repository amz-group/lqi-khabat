import type { Timestamp } from 'firebase/firestore';

export type GenderOption = '' | 'نێر' | 'مێ';
export type MaritalStatusOption = '' | 'سەڵت' | 'خێزاندار';
export type YesNoOption = '' | 'بەڵێ' | 'نەخێر';
export type EducationLevelOption =
  | ''
  | 'قوتابخانە'
  | 'دیپلۆم'
  | 'بەکالۆریۆس'
  | 'ماستەر'
  | 'دکتۆرا'
  | 'بێ بڕوانامە';
export const EDUCATION_LEVEL_OPTIONS: Exclude<EducationLevelOption, ''>[] = [
  'قوتابخانە',
  'دیپلۆم',
  'بەکالۆریۆس',
  'ماستەر',
  'دکتۆرا',
  'بێ بڕوانامە',
];

export type DiplomaDurationOption = '' | '٢' | '٥';
export const DIPLOMA_DURATION_OPTIONS: Exclude<DiplomaDurationOption, ''>[] = ['٢', '٥'];

export const REPRESENTATIVE_SCHOOL_OPTIONS: readonly string[] = [
  'قوتابخانەی دواناوەندی دوارۆژی تێکەلاو',
  'قوتابخانەی کۆرازی کوران',
  'قوتابخانەی ماردینی کوران',
  'قوتابخانەی تارای کچان',
  'قوتابخانەی ئاریای کچان',
  'قوتابخانەی ژیاوی کچان',
  'قوتابخانەی کوردیاری کچان',
  'قوتابخانەی چەمەدووبس',
  'قوتابخانەی ملاعمر',
  'قوتابخانەی خەباتی نوێ',
  'قوتابخانەی خەباتی نوێی ئێواران',
  'پەیمانگای خەباتی ناحکومی',
  'پەیمانگای تەکنیکی خەبات /بەیانیان',
  'پەیمانگای تەکنیکی خەبات /ئێواران',
];

export const ACTIVITY_GROUP_OPTIONS: readonly string[] = [
  'گروپی یاریگای سەرگرد',
  'گروپی یاریگای زراعە',
  'گروپی یاریگای ئاشتی',
  'گروپی یاریگای کانی مامسنج',
  'گروپی یاریگای باستام',
  'گروپی یاریگای چەمەدووبس',
  'گروپی یاریگای ملاعمر',
];

export type SubmissionStatus = 'new' | 'reviewed' | 'approved' | 'rejected';

export interface MembershipFormData {
  headerBranch: string;
  headerArea: string;
  headerCommittee: string;
  firstName: string;
  fatherName: string;
  grandfatherName: string;
  greatGrandfatherName: string;
  nationalIdNumber: string;
  birthDate: string;
  mobileNumber: string;
  gender: GenderOption;
  maritalStatus: MaritalStatusOption;
  familyMembersCount: string;
  educationLevel: EducationLevelOption;
  diplomaDuration: DiplomaDurationOption;
  universityInstitute: string;
  college: string;
  department: string;
  stage: string;
  school: string;
  city: string;
  district: string;
  subdistrict: string;
  neighborhoodVillage: string;
  secretariatOffice: string;
  branch: string;
  area: string;
  representativeCommittee: string;
  hasPartyBackground: YesNoOption;
  partyBackgroundDetails: string;
  hasVoterCard: YesNoOption;
  partyIdCode: string;
  notes: string;
}

export interface SubmissionAttachment {
  id?: string;
  submissionId: string;
  kind: 'id_card' | 'personal_photo';
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  dataUrl: string;
  createdAt?: Timestamp | Date | null;
}

export interface LocalAttachmentDraft {
  id: string;
  kind: 'id_card' | 'personal_photo';
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  dataUrl: string;
}

export type StorageBackend = 'firestore' | 'cloudsql';

export interface SubmissionRecord extends MembershipFormData {
  id: string;
  mobileHash?: string;
  storageBackend?: StorageBackend;
  idPhotoCount: number;
  hasPersonalPhoto: boolean;
  status: SubmissionStatus;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

// Verbatim synced with firebase-blueprint.json maxLength limits
export const FIELD_MAX_LENGTHS: Record<keyof MembershipFormData, number> = {
  headerBranch: 120,
  headerArea: 120,
  headerCommittee: 160,
  firstName: 80,
  fatherName: 80,
  grandfatherName: 80,
  greatGrandfatherName: 80,
  nationalIdNumber: 30,
  birthDate: 30,
  mobileNumber: 30,
  gender: 20,
  maritalStatus: 20,
  familyMembersCount: 20,
  educationLevel: 40,
  diplomaDuration: 10,
  universityInstitute: 140,
  college: 140,
  department: 140,
  stage: 60,
  school: 140,
  city: 100,
  district: 100,
  subdistrict: 100,
  neighborhoodVillage: 120,
  secretariatOffice: 140,
  branch: 120,
  area: 120,
  representativeCommittee: 160,
  hasPartyBackground: 20,
  partyBackgroundDetails: 160,
  hasVoterCard: 20,
  partyIdCode: 80,
  notes: 1000,
};

export const EMPTY_FORM_DATA: MembershipFormData = {
  headerBranch: 'دەوروبەری هەولێر',
  headerArea: 'خەبات',
  headerCommittee: '',
  firstName: '',
  fatherName: '',
  grandfatherName: '',
  greatGrandfatherName: '',
  nationalIdNumber: '',
  birthDate: '',
  mobileNumber: '',
  gender: '',
  maritalStatus: '',
  familyMembersCount: '',
  educationLevel: '',
  diplomaDuration: '',
  universityInstitute: '',
  college: '',
  department: '',
  stage: '',
  school: '',
  city: 'هەولێر',
  district: 'خەبات',
  subdistrict: '',
  neighborhoodVillage: '',
  secretariatOffice: '',
  branch: 'دەوروبەری هەولێر',
  area: 'خەبات',
  representativeCommittee: '',
  hasPartyBackground: '',
  partyBackgroundDetails: '',
  hasVoterCard: '',
  partyIdCode: '',
  notes: '',
};

export const STATUS_LABELS: Record<SubmissionStatus, string> = {
  new: 'نوێ',
  reviewed: 'پشکنراو',
  approved: 'پەسەندکراو',
  rejected: 'ڕەتکراوە',
};

function clip(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export function sanitizeFormData(raw: MembershipFormData): MembershipFormData {
  const safeRaw: Partial<MembershipFormData> =
    raw && typeof raw === 'object' ? raw : {};

  const gender: GenderOption =
    safeRaw.gender === 'نێر' || safeRaw.gender === 'مێ' ? safeRaw.gender : '';
  const maritalStatus: MaritalStatusOption =
    safeRaw.maritalStatus === 'سەڵت' || safeRaw.maritalStatus === 'خێزاندار'
      ? safeRaw.maritalStatus
      : '';
  const hasPartyBackground: YesNoOption =
    safeRaw.hasPartyBackground === 'بەڵێ' || safeRaw.hasPartyBackground === 'نەخێر'
      ? safeRaw.hasPartyBackground
      : '';
  const hasVoterCard: YesNoOption =
    safeRaw.hasVoterCard === 'بەڵێ' || safeRaw.hasVoterCard === 'نەخێر'
      ? safeRaw.hasVoterCard
      : '';
  const educationLevel: EducationLevelOption =
    typeof safeRaw.educationLevel === 'string' &&
    (EDUCATION_LEVEL_OPTIONS as readonly string[]).includes(safeRaw.educationLevel)
      ? (safeRaw.educationLevel as EducationLevelOption)
      : '';

  const branchVal = 'دەوروبەری هەولێر';
  const headerBranchVal = 'دەوروبەری هەولێر';
  const areaVal = 'خەبات';
  const headerAreaVal = 'خەبات';
  const rawRepCommittee = clip(safeRaw.representativeCommittee, FIELD_MAX_LENGTHS.representativeCommittee);
  const rawHeaderCommittee = clip(safeRaw.headerCommittee, FIELD_MAX_LENGTHS.headerCommittee);
  const committeeVal = rawRepCommittee || rawHeaderCommittee;
  const headerCommitteeVal = rawHeaderCommittee || rawRepCommittee;

  // Keep only the education sub-fields relevant to the chosen KSY education level
  const isNoDegree = educationLevel === 'بێ بڕوانامە';
  const isSchool = educationLevel === 'قوتابخانە';
  const isDiploma = educationLevel === 'دیپلۆم';
  const isHigherEd =
    educationLevel === 'بەکالۆریۆس' ||
    educationLevel === 'ماستەر' ||
    educationLevel === 'دکتۆرا';

  const diplomaDurationVal: DiplomaDurationOption =
    isDiploma && (safeRaw.diplomaDuration === '٢' || safeRaw.diplomaDuration === '٥')
      ? safeRaw.diplomaDuration
      : '';
  const universityInstituteVal =
    isNoDegree || isSchool ? '' : clip(safeRaw.universityInstitute, FIELD_MAX_LENGTHS.universityInstitute);
  const collegeVal =
    isNoDegree || isSchool || isDiploma ? '' : clip(safeRaw.college, FIELD_MAX_LENGTHS.college);
  const departmentVal =
    isNoDegree || isSchool ? '' : clip(safeRaw.department, FIELD_MAX_LENGTHS.department);
  const stageVal = isNoDegree || isSchool ? '' : clip(safeRaw.stage, FIELD_MAX_LENGTHS.stage);
  const schoolVal =
    isNoDegree || isDiploma || isHigherEd ? '' : clip(safeRaw.school, FIELD_MAX_LENGTHS.school);

  return {
    headerBranch: headerBranchVal,
    headerArea: headerAreaVal,
    headerCommittee: headerCommitteeVal,
    firstName: clip(safeRaw.firstName, FIELD_MAX_LENGTHS.firstName),
    fatherName: clip(safeRaw.fatherName, FIELD_MAX_LENGTHS.fatherName),
    grandfatherName: clip(safeRaw.grandfatherName, FIELD_MAX_LENGTHS.grandfatherName),
    greatGrandfatherName: clip(safeRaw.greatGrandfatherName, FIELD_MAX_LENGTHS.greatGrandfatherName),
    nationalIdNumber: clip(safeRaw.nationalIdNumber, FIELD_MAX_LENGTHS.nationalIdNumber),
    birthDate: clip(safeRaw.birthDate, FIELD_MAX_LENGTHS.birthDate),
    mobileNumber: clip(safeRaw.mobileNumber, FIELD_MAX_LENGTHS.mobileNumber),
    gender,
    maritalStatus,
    familyMembersCount: clip(safeRaw.familyMembersCount, FIELD_MAX_LENGTHS.familyMembersCount),
    educationLevel,
    diplomaDuration: diplomaDurationVal,
    universityInstitute: universityInstituteVal,
    college: collegeVal,
    department: departmentVal,
    stage: stageVal,
    school: schoolVal,
    city: 'هەولێر',
    district: 'خەبات',
    subdistrict: clip(safeRaw.subdistrict, FIELD_MAX_LENGTHS.subdistrict),
    neighborhoodVillage: clip(safeRaw.neighborhoodVillage, FIELD_MAX_LENGTHS.neighborhoodVillage),
    secretariatOffice: clip(safeRaw.secretariatOffice, FIELD_MAX_LENGTHS.secretariatOffice),
    branch: branchVal,
    area: areaVal,
    representativeCommittee: committeeVal,
    hasPartyBackground,
    partyBackgroundDetails: clip(
      safeRaw.partyBackgroundDetails,
      FIELD_MAX_LENGTHS.partyBackgroundDetails
    ),
    hasVoterCard,
    partyIdCode: clip(safeRaw.partyIdCode, FIELD_MAX_LENGTHS.partyIdCode),
    notes: clip(safeRaw.notes, FIELD_MAX_LENGTHS.notes),
  };
}

export function getFullName(data: Pick<MembershipFormData, 'firstName' | 'fatherName' | 'grandfatherName' | 'greatGrandfatherName'>): string {
  return [data.firstName, data.fatherName, data.grandfatherName, data.greatGrandfatherName]
    .filter((p) => p && p.trim().length > 0)
    .join(' ');
}
