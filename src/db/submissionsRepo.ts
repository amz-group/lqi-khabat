import { desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  adminUsers,
  phoneLocks,
  submissionAttachments,
  submissions,
} from './schema.ts';
import {
  FIELD_MAX_LENGTHS,
  sanitizeFormData,
  type LocalAttachmentDraft,
  type MembershipFormData,
  type SubmissionStatus,
} from '../types/form.ts';

const SHA256_HEX_REGEX = /^[a-f0-9]{64}$/;
const SAFE_ID_REGEX = /^[A-Za-z0-9_-]{6,80}$/;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_STATUSES = new Set<SubmissionStatus>(['new', 'reviewed', 'approved', 'rejected']);
const MAX_DATA_URL_LENGTH = 450000;

export class DuplicateMobileSqlError extends Error {
  constructor() {
    super('duplicate_mobile');
    this.name = 'DuplicateMobileSqlError';
  }
}

export class ValidationSqlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationSqlError';
  }
}

function isUniqueViolationError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const errObj = error as { code?: string; cause?: { code?: string } };
  return errObj.code === '23505' || errObj.cause?.code === '23505';
}

export async function upsertAdminUser(uid: string, email: string): Promise<void> {
  try {
    await db
      .insert(adminUsers)
      .values({
        uid,
        email,
        role: 'admin',
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: adminUsers.uid,
        set: {
          email,
          updatedAt: new Date(),
        },
      });
  } catch (error) {
    console.error('Database admin user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function isStoredAdminUid(uid: string): Promise<boolean> {
  try {
    const rows = await db
      .select({ role: adminUsers.role })
      .from(adminUsers)
      .where(eq(adminUsers.uid, uid))
      .limit(1);
    return rows.length > 0 && rows[0].role === 'admin';
  } catch (error) {
    console.error('Database admin lookup failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function isMobileHashLockedInSql(mobileHash: string): Promise<boolean> {
  const cleanHash = mobileHash.trim().toLowerCase();
  if (!SHA256_HEX_REGEX.test(cleanHash)) {
    throw new ValidationSqlError('Invalid mobile hash format');
  }

  try {
    const lockRows = await db
      .select({ mobileHash: phoneLocks.mobileHash })
      .from(phoneLocks)
      .where(eq(phoneLocks.mobileHash, cleanHash))
      .limit(1);
    if (lockRows.length > 0) return true;

    const subRows = await db
      .select({ id: submissions.id })
      .from(submissions)
      .where(eq(submissions.mobileHash, cleanHash))
      .limit(1);
    return subRows.length > 0;
  } catch (error) {
    console.error('Database phone lock check failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export interface CreateFallbackSubmissionInput {
  id: string;
  mobileHash: string;
  formData: MembershipFormData;
  attachments: LocalAttachmentDraft[];
}

function validateFallbackSubmissionInput(input: CreateFallbackSubmissionInput): {
  id: string;
  mobileHash: string;
  sanitized: MembershipFormData;
  attachments: Array<{
    id: string;
    kind: 'id_card' | 'personal_photo';
    fileName: string;
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
    dataUrl: string;
  }>;
  idPhotoCount: number;
  hasPersonalPhoto: boolean;
} {
  const id = (input.id ?? '').trim();
  if (!SAFE_ID_REGEX.test(id)) {
    throw new ValidationSqlError('Invalid submission ID');
  }

  const mobileHash = (input.mobileHash ?? '').trim().toLowerCase();
  if (!SHA256_HEX_REGEX.test(mobileHash)) {
    throw new ValidationSqlError('Invalid mobile hash');
  }

  const sanitized = sanitizeFormData(input.formData);
  // Normalize mobile number (10-11 digits) and National ID (exact 12 digits)
  sanitized.mobileNumber = sanitized.mobileNumber.replace(/\D+/g, '').slice(0, 11);
  sanitized.nationalIdNumber = sanitized.nationalIdNumber.replace(/\D+/g, '').slice(0, 12);
  // Public submissions must always leave secretariatOffice empty
  sanitized.secretariatOffice = '';

  if (sanitized.mobileNumber.length < 10 || sanitized.mobileNumber.length > 11) {
    throw new ValidationSqlError('Mobile number must be 10 to 11 digits');
  }
  if (sanitized.nationalIdNumber.length !== 12) {
    throw new ValidationSqlError('National ID number must be exactly 12 digits');
  }

  const mandatoryStrings: Array<[keyof MembershipFormData, string]> = [
    ['firstName', sanitized.firstName],
    ['fatherName', sanitized.fatherName],
    ['grandfatherName', sanitized.grandfatherName],
    ['greatGrandfatherName', sanitized.greatGrandfatherName],
    ['nationalIdNumber', sanitized.nationalIdNumber],
    ['birthDate', sanitized.birthDate],
    ['mobileNumber', sanitized.mobileNumber],
    ['educationLevel', sanitized.educationLevel],
    ['city', sanitized.city],
    ['district', sanitized.district],
    ['branch', sanitized.branch],
    ['area', sanitized.area],
  ];

  if (sanitized.educationLevel === 'قوتابخانە') {
    mandatoryStrings.push(['school', sanitized.school]);
  } else if (sanitized.educationLevel === 'دیپلۆم') {
    mandatoryStrings.push(
      ['universityInstitute', sanitized.universityInstitute],
      ['department', sanitized.department],
      ['diplomaDuration', sanitized.diplomaDuration],
      ['stage', sanitized.stage]
    );
  } else if (
    sanitized.educationLevel === 'بەکالۆریۆس' ||
    sanitized.educationLevel === 'ماستەر' ||
    sanitized.educationLevel === 'دکتۆرا'
  ) {
    mandatoryStrings.push(
      ['universityInstitute', sanitized.universityInstitute],
      ['college', sanitized.college],
      ['department', sanitized.department],
      ['stage', sanitized.stage]
    );
  }

  for (const [field, value] of mandatoryStrings) {
    if (!value || value.length === 0 || value.length > FIELD_MAX_LENGTHS[field]) {
      throw new ValidationSqlError(`Missing or invalid required field: ${field}`);
    }
  }

  if (sanitized.gender !== 'نێر' && sanitized.gender !== 'مێ') {
    throw new ValidationSqlError('Missing or invalid gender');
  }
  if (sanitized.maritalStatus !== 'سەڵت' && sanitized.maritalStatus !== 'خێزاندار') {
    throw new ValidationSqlError('Missing or invalid maritalStatus');
  }
  if (sanitized.hasVoterCard !== 'بەڵێ' && sanitized.hasVoterCard !== 'نەخێر') {
    throw new ValidationSqlError('Missing or invalid hasVoterCard');
  }
  if (sanitized.hasPartyBackground !== 'بەڵێ' && sanitized.hasPartyBackground !== 'نەخێر') {
    throw new ValidationSqlError('Missing or invalid hasPartyBackground');
  }

  const rawAttachments = Array.isArray(input.attachments) ? input.attachments : [];
  if (rawAttachments.length > 2) {
    throw new ValidationSqlError('Only 1 ID photo and 1 personal photo are allowed');
  }

  const normalizedAttachments: Array<{
    id: string;
    kind: 'id_card' | 'personal_photo';
    fileName: string;
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
    dataUrl: string;
  }> = [];

  let idPhotoCount = 0;
  let personalPhotoCount = 0;
  let hasPersonalPhoto = false;

  for (let idx = 0; idx < rawAttachments.length; idx += 1) {
    const att = rawAttachments[idx];
    const kind = att.kind === 'personal_photo' ? 'personal_photo' : 'id_card';
    const mimeType = String(att.mimeType ?? '');
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      throw new ValidationSqlError('Unsupported attachment mimeType');
    }

    const dataUrl = String(att.dataUrl ?? '');
    if (
      !dataUrl.startsWith(`data:${mimeType};base64,`) ||
      dataUrl.length < 30 ||
      dataUrl.length > MAX_DATA_URL_LENGTH
    ) {
      throw new ValidationSqlError('Invalid attachment image payload');
    }

    if (kind === 'id_card') {
      idPhotoCount += 1;
    } else {
      personalPhotoCount += 1;
      hasPersonalPhoto = true;
    }

    const rawAttId = `${id}_att${idx}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

    normalizedAttachments.push({
      id: rawAttId,
      kind,
      fileName: (String(att.fileName ?? 'image.jpg').trim().slice(0, 150) || 'image.jpg'),
      mimeType: mimeType as 'image/jpeg' | 'image/png' | 'image/webp',
      dataUrl,
    });
  }

  if (idPhotoCount !== 1) {
    throw new ValidationSqlError('Exactly 1 ID photo is required');
  }
  if (personalPhotoCount > 1) {
    throw new ValidationSqlError('At most 1 personal photo is allowed');
  }
  if (sanitized.gender !== 'مێ' && !hasPersonalPhoto) {
    throw new ValidationSqlError('Personal photo is required unless gender is female');
  }

  return {
    id,
    mobileHash,
    sanitized,
    attachments: normalizedAttachments,
    idPhotoCount,
    hasPersonalPhoto,
  };
}

export async function createFallbackSubmission(
  input: CreateFallbackSubmissionInput
): Promise<string> {
  const validated = validateFallbackSubmissionInput(input);
  const now = new Date();

  try {
    await db.transaction(async (tx) => {
      // Atomic write-once phone lock claim inside PostgreSQL transaction
      const existingLock = await tx
        .select({ submissionId: phoneLocks.submissionId })
        .from(phoneLocks)
        .where(eq(phoneLocks.mobileHash, validated.mobileHash))
        .limit(1);

      if (existingLock.length > 0 && existingLock[0].submissionId !== validated.id) {
        throw new DuplicateMobileSqlError();
      }

      if (existingLock.length === 0) {
        await tx.insert(phoneLocks).values({
          mobileHash: validated.mobileHash,
          submissionId: validated.id,
          source: 'cloudsql',
          createdAt: now,
        });
      }

      await tx.insert(submissions).values({
        id: validated.id,
        headerBranch: validated.sanitized.headerBranch,
        headerArea: validated.sanitized.headerArea,
        headerCommittee: validated.sanitized.headerCommittee,
        firstName: validated.sanitized.firstName,
        fatherName: validated.sanitized.fatherName,
        grandfatherName: validated.sanitized.grandfatherName,
        greatGrandfatherName: validated.sanitized.greatGrandfatherName,
        nationalIdNumber: validated.sanitized.nationalIdNumber,
        birthDate: validated.sanitized.birthDate,
        mobileNumber: validated.sanitized.mobileNumber,
        mobileHash: validated.mobileHash,
        gender: validated.sanitized.gender,
        maritalStatus: validated.sanitized.maritalStatus,
        familyMembersCount: validated.sanitized.familyMembersCount,
        educationLevel: validated.sanitized.educationLevel,
        diplomaDuration: validated.sanitized.diplomaDuration,
        universityInstitute: validated.sanitized.universityInstitute,
        college: validated.sanitized.college,
        department: validated.sanitized.department,
        stage: validated.sanitized.stage,
        school: validated.sanitized.school,
        city: validated.sanitized.city,
        district: validated.sanitized.district,
        subdistrict: validated.sanitized.subdistrict,
        neighborhoodVillage: validated.sanitized.neighborhoodVillage,
        secretariatOffice: '',
        branch: validated.sanitized.branch,
        area: validated.sanitized.area,
        representativeCommittee: validated.sanitized.representativeCommittee,
        hasPartyBackground: validated.sanitized.hasPartyBackground,
        partyBackgroundDetails: validated.sanitized.partyBackgroundDetails,
        hasVoterCard: validated.sanitized.hasVoterCard,
        partyIdCode: validated.sanitized.partyIdCode,
        notes: validated.sanitized.notes,
        idPhotoCount: validated.idPhotoCount,
        hasPersonalPhoto: validated.hasPersonalPhoto,
        status: 'new',
        createdAt: now,
        updatedAt: now,
      });

      if (validated.attachments.length > 0) {
        await tx.insert(submissionAttachments).values(
          validated.attachments.map((att) => ({
            id: att.id,
            submissionId: validated.id,
            kind: att.kind,
            fileName: att.fileName,
            mimeType: att.mimeType,
            dataUrl: att.dataUrl,
            createdAt: now,
          }))
        );
      }
    });

    return validated.id;
  } catch (error) {
    if (isUniqueViolationError(error)) {
      throw new DuplicateMobileSqlError();
    }
    console.error('Fallback submission transaction failed:', error);
    throw new Error('Database write failed. Please try again later.', { cause: error });
  }
}

export async function listSqlSubmissions(maxRows = 2000) {
  const safeLimit = Math.min(Math.max(1, Math.trunc(maxRows)), 3000);
  try {
    return await db
      .select()
      .from(submissions)
      .orderBy(desc(submissions.createdAt))
      .limit(safeLimit);
  } catch (error) {
    console.error('Database list submissions failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function listSqlSubmissionAttachments(submissionId: string) {
  const cleanId = submissionId.trim();
  if (!SAFE_ID_REGEX.test(cleanId)) {
    throw new ValidationSqlError('Invalid submission ID');
  }
  try {
    return await db
      .select()
      .from(submissionAttachments)
      .where(eq(submissionAttachments.submissionId, cleanId))
      .limit(10);
  } catch (error) {
    console.error('Database list attachments failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function updateSqlSubmissionAdminFields(
  submissionId: string,
  updates: {
    status?: SubmissionStatus;
    secretariatOffice?: string;
    notes?: string;
  }
): Promise<boolean> {
  const cleanId = submissionId.trim();
  if (!SAFE_ID_REGEX.test(cleanId)) {
    throw new ValidationSqlError('Invalid submission ID');
  }

  const patch: Partial<typeof submissions.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (updates.status !== undefined) {
    if (!ALLOWED_STATUSES.has(updates.status)) {
      throw new ValidationSqlError('Invalid status value');
    }
    patch.status = updates.status;
  }
  if (updates.secretariatOffice !== undefined) {
    patch.secretariatOffice = String(updates.secretariatOffice).trim().slice(0, 140);
  }
  if (updates.notes !== undefined) {
    patch.notes = String(updates.notes).trim().slice(0, 1000);
  }

  try {
    const updated = await db
      .update(submissions)
      .set(patch)
      .where(eq(submissions.id, cleanId))
      .returning({ id: submissions.id });
    return updated.length > 0;
  } catch (error) {
    console.error('Database update submission failed:', error);
    throw new Error('Database update failed. Please try again later.', { cause: error });
  }
}

export async function deleteSqlSubmissionWithAttachments(submissionId: string): Promise<boolean> {
  const cleanId = submissionId.trim();
  if (!SAFE_ID_REGEX.test(cleanId)) {
    throw new ValidationSqlError('Invalid submission ID');
  }

  try {
    return await db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: submissions.id, mobileHash: submissions.mobileHash })
        .from(submissions)
        .where(eq(submissions.id, cleanId))
        .limit(1);

      if (existing.length === 0) {
        return false;
      }

      const mobileHash = existing[0].mobileHash;
      await tx.delete(submissions).where(eq(submissions.id, cleanId));
      if (mobileHash) {
        await tx.delete(phoneLocks).where(eq(phoneLocks.mobileHash, mobileHash));
      }
      return true;
    });
  } catch (error) {
    console.error('Database delete submission failed:', error);
    throw new Error('Database delete failed. Please try again later.', { cause: error });
  }
}

export async function syncFirestorePhoneLocksToSql(
  entries: Array<{ mobileHash: string; submissionId: string }>
): Promise<number> {
  const validRows = entries
    .map((e) => ({
      mobileHash: String(e.mobileHash ?? '').trim().toLowerCase(),
      submissionId: String(e.submissionId ?? '').trim(),
      source: 'firestore',
    }))
    .filter((e) => SHA256_HEX_REGEX.test(e.mobileHash) && SAFE_ID_REGEX.test(e.submissionId))
    .slice(0, 3000);

  if (validRows.length === 0) return 0;

  try {
    const chunkSize = 500;
    for (let i = 0; i < validRows.length; i += chunkSize) {
      const chunk = validRows.slice(i, i + chunkSize);
      await db
        .insert(phoneLocks)
        .values(chunk)
        .onConflictDoNothing({ target: phoneLocks.mobileHash });
    }
    return validRows.length;
  } catch (error) {
    console.error('Database phone lock sync failed:', error);
    throw new Error('Database sync failed. Please try again later.', { cause: error });
  }
}

export async function registerFirestorePhoneLockInSql(
  mobileHash: string,
  submissionId: string
): Promise<void> {
  const cleanHash = mobileHash.trim().toLowerCase();
  const cleanId = submissionId.trim();
  if (!SHA256_HEX_REGEX.test(cleanHash)) {
    throw new ValidationSqlError('Invalid mobile hash');
  }
  if (!SAFE_ID_REGEX.test(cleanId)) {
    throw new ValidationSqlError('Invalid submission ID');
  }
  try {
    await db
      .insert(phoneLocks)
      .values({
        mobileHash: cleanHash,
        submissionId: cleanId,
        source: 'firestore',
      })
      .onConflictDoNothing({ target: phoneLocks.mobileHash });
  } catch (error) {
    console.error('Database phone lock mirror failed:', error);
    throw new Error('Database write failed. Please try again later.', { cause: error });
  }
}

export async function releaseSqlPhoneLock(mobileHash: string): Promise<void> {
  const cleanHash = mobileHash.trim().toLowerCase();
  if (!SHA256_HEX_REGEX.test(cleanHash)) {
    throw new ValidationSqlError('Invalid mobile hash');
  }
  try {
    await db.delete(phoneLocks).where(eq(phoneLocks.mobileHash, cleanHash));
  } catch (error) {
    console.error('Database phone lock release failed:', error);
    throw new Error('Database delete failed. Please try again later.', { cause: error });
  }
}
