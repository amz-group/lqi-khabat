import type { Timestamp } from 'firebase/firestore';

export type GenderOption = '' | 'نێر' | 'مێ';
export type MaritalStatusOption = '' | 'سەڵت' | 'خێزاندار';
export type YesNoOption = '' | 'بەڵێ' | 'نەخێر';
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
  universityInstitute: '',
  college: '',
  department: '',
  stage: '',
  school: '',
  city: '',
  district: '',
  subdistrict: '',
  neighborhoodVillage: '',
  secretariatOffice: '',
  branch: '',
  area: '',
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

function clip(value: string, max: number): string {
  return (value ?? '').trim().slice(0, max);
}

export function sanitizeFormData(raw: MembershipFormData): MembershipFormData {
  const gender: GenderOption = raw.gender === 'نێر' || raw.gender === 'مێ' ? raw.gender : '';
  const maritalStatus: MaritalStatusOption =
    raw.maritalStatus === 'سەڵت' || raw.maritalStatus === 'خێزاندار' ? raw.maritalStatus : '';
  const hasPartyBackground: YesNoOption =
    raw.hasPartyBackground === 'بەڵێ' || raw.hasPartyBackground === 'نەخێر'
      ? raw.hasPartyBackground
      : '';
  const hasVoterCard: YesNoOption =
    raw.hasVoterCard === 'بەڵێ' || raw.hasVoterCard === 'نەخێر' ? raw.hasVoterCard : '';

  const branchVal = clip(raw.branch, FIELD_MAX_LENGTHS.branch);
  const headerBranchVal = 'دەوروبەری هەولێر';
  const areaVal = clip(raw.area, FIELD_MAX_LENGTHS.area);
  const headerAreaVal = 'خەبات';
  const committeeVal = clip(
    raw.representativeCommittee || raw.headerCommittee,
    FIELD_MAX_LENGTHS.representativeCommittee
  );
  const headerCommitteeVal = clip(
    raw.headerCommittee || raw.representativeCommittee,
    FIELD_MAX_LENGTHS.headerCommittee
  );

  return {
    headerBranch: headerBranchVal,
    headerArea: headerAreaVal,
    headerCommittee: headerCommitteeVal,
    firstName: clip(raw.firstName, FIELD_MAX_LENGTHS.firstName),
    fatherName: clip(raw.fatherName, FIELD_MAX_LENGTHS.fatherName),
    grandfatherName: clip(raw.grandfatherName, FIELD_MAX_LENGTHS.grandfatherName),
    greatGrandfatherName: clip(raw.greatGrandfatherName, FIELD_MAX_LENGTHS.greatGrandfatherName),
    nationalIdNumber: clip(raw.nationalIdNumber, FIELD_MAX_LENGTHS.nationalIdNumber),
    birthDate: clip(raw.birthDate, FIELD_MAX_LENGTHS.birthDate),
    mobileNumber: clip(raw.mobileNumber, FIELD_MAX_LENGTHS.mobileNumber),
    gender,
    maritalStatus,
    familyMembersCount: clip(raw.familyMembersCount, FIELD_MAX_LENGTHS.familyMembersCount),
    universityInstitute: clip(raw.universityInstitute, FIELD_MAX_LENGTHS.universityInstitute),
    college: clip(raw.college, FIELD_MAX_LENGTHS.college),
    department: clip(raw.department, FIELD_MAX_LENGTHS.department),
    stage: clip(raw.stage, FIELD_MAX_LENGTHS.stage),
    school: clip(raw.school, FIELD_MAX_LENGTHS.school),
    city: clip(raw.city, FIELD_MAX_LENGTHS.city),
    district: clip(raw.district, FIELD_MAX_LENGTHS.district),
    subdistrict: clip(raw.subdistrict, FIELD_MAX_LENGTHS.subdistrict),
    neighborhoodVillage: clip(raw.neighborhoodVillage, FIELD_MAX_LENGTHS.neighborhoodVillage),
    secretariatOffice: clip(raw.secretariatOffice, FIELD_MAX_LENGTHS.secretariatOffice),
    branch: branchVal,
    area: areaVal,
    representativeCommittee: committeeVal,
    hasPartyBackground,
    partyBackgroundDetails: clip(
      raw.partyBackgroundDetails,
      FIELD_MAX_LENGTHS.partyBackgroundDetails
    ),
    hasVoterCard,
    partyIdCode: clip(raw.partyIdCode, FIELD_MAX_LENGTHS.partyIdCode),
    notes: clip(raw.notes, FIELD_MAX_LENGTHS.notes),
  };
}

export function getFullName(data: Pick<MembershipFormData, 'firstName' | 'fatherName' | 'grandfatherName' | 'greatGrandfatherName'>): string {
  return [data.firstName, data.fatherName, data.grandfatherName, data.greatGrandfatherName]
    .filter((p) => p && p.trim().length > 0)
    .join(' ');
}
