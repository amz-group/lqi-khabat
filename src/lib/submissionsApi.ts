import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { ensureAttachmentFitsLimit } from './imageUtils';
import {
  hashMobileNumber,
  normalizeMobileNumber,
  sanitizeMobileInput,
  sanitizeNationalIdInput,
} from './phoneUtils';
import { validateAllowedAge } from './ageUtils';
import {
  sanitizeFormData,
  type LocalAttachmentDraft,
  type MembershipFormData,
  type SubmissionAttachment,
  type SubmissionRecord,
  type SubmissionStatus,
} from '../types/form';

const SUBMISSIONS_COLLECTION = 'submissions';
const PHONE_LOCKS_COLLECTION = 'phoneLocks';

// In-memory cache for fetched attachments to minimize Firestore reads
const attachmentsCache = new Map<string, SubmissionAttachment[]>();

export class DuplicateMobileError extends Error {
  constructor() {
    super('ئەم ژمارە مۆبایلە پێشتر تۆمار کراوە؛ ناکرێت هەمان ژمارە مۆبایل دووبارە بەکاربهێنرێتەوە.');
    this.name = 'DuplicateMobileError';
  }
}

export class SubmissionUserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SubmissionUserError';
  }
}

// Purge any legacy sessionStorage lock cache left over from older versions
const LEGACY_SESSION_LOCKS_KEY = 'ksy_session_phone_locks_v1';
try {
  if (typeof sessionStorage !== 'undefined') {
    sessionStorage.removeItem(LEGACY_SESSION_LOCKS_KEY);
  }
} catch {
  // Ignore storage access restrictions
}

function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10).padEnd(8, '0');
  return `${prefix}_${Date.now()}_${rand}`;
}

function getFirestoreErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String((error as { code?: string }).code || '').toLowerCase();
  }
  return '';
}

function isPermissionDeniedError(error: unknown): boolean {
  const code = getFirestoreErrorCode(error);
  if (code === 'permission-denied' || code.includes('permission-denied')) {
    return true;
  }
  if (error instanceof Error && /permission-denied|insufficient permissions/i.test(error.message)) {
    return true;
  }
  return false;
}

function isStorageFullError(error: unknown): boolean {
  const code = getFirestoreErrorCode(error);
  const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    code.includes('resource-exhausted') ||
    code.includes('quota-exceeded') ||
    /resource[-_ ]exhausted|quota|storage limit|limit exceeded/i.test(message)
  );
}

function isTransientNetworkError(error: unknown): boolean {
  const code = getFirestoreErrorCode(error);
  const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    code.includes('unavailable') ||
    code.includes('deadline-exceeded') ||
    code.includes('aborted') ||
    code.includes('internal') ||
    /network|offline|unavailable|deadline|timeout|failed to fetch/i.test(message)
  );
}

function parseTimestamp(value: unknown): Timestamp | null {
  if (!value) return null;
  if (value instanceof Timestamp) return value;
  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate?: unknown }).toDate === 'function'
  ) {
    return value as Timestamp;
  }
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return null;
  return Timestamp.fromDate(date);
}

async function checkMobileLockedInFirestore(
  mobileHash: string
): Promise<{ exists: boolean; submissionId?: string }> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const snap = await getDoc(doc(db, PHONE_LOCKS_COLLECTION, mobileHash));
      if (!snap.exists()) {
        return { exists: false };
      }
      const data = snap.data() as { submissionId?: unknown } | undefined;
      return {
        exists: true,
        submissionId: typeof data?.submissionId === 'string' ? data.submissionId : undefined,
      };
    } catch {
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }
  }
  return { exists: false };
}

export async function checkMobileAlreadyRegistered(rawMobile: string): Promise<boolean> {
  const digits = sanitizeMobileInput(rawMobile);
  if (digits.length < 10) return false;
  const mobileHash = await hashMobileNumber(digits);
  const lock = await checkMobileLockedInFirestore(mobileHash);
  return lock.exists;
}

async function commitAtomicSubmissionBatch(
  submissionId: string,
  mobileHash: string,
  submissionPayload: Record<string, unknown>,
  attachmentPayloads: Array<{ attId: string; payload: Record<string, unknown> }>
): Promise<void> {
  const phoneLockRef = doc(db, PHONE_LOCKS_COLLECTION, mobileHash);
  const submissionRef = doc(db, SUBMISSIONS_COLLECTION, submissionId);
  const batch = writeBatch(db);

  batch.set(phoneLockRef, {
    submissionId,
    createdAt: serverTimestamp(),
  });
  batch.set(submissionRef, submissionPayload);

  for (const item of attachmentPayloads) {
    const attRef = doc(db, SUBMISSIONS_COLLECTION, submissionId, 'attachments', item.attId);
    batch.set(attRef, item.payload);
  }

  await batch.commit();
}

export async function submitMembershipForm(
  rawData: MembershipFormData,
  idPhotos: LocalAttachmentDraft[],
  personalPhoto: LocalAttachmentDraft | null
): Promise<string> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new SubmissionUserError(
      'ئامێرەکەت پەیوەندی بە ئینتەرنێتەوە نییە. تکایە هێڵی ئینتەرنێت بپشکنە و دووبارە هەوڵ بدەوە.'
    );
  }

  const sanitized = sanitizeFormData(rawData);
  sanitized.mobileNumber = sanitizeMobileInput(sanitized.mobileNumber);
  sanitized.nationalIdNumber = sanitizeNationalIdInput(sanitized.nationalIdNumber);
  // Public submissions must leave secretariatOffice empty per paper form & Firestore rules
  sanitized.secretariatOffice = '';

  const ageCheck = validateAllowedAge(sanitized.birthDate);
  if (!ageCheck.valid) {
    throw new SubmissionUserError(
      ageCheck.error || 'تەمەنی ڕێگەپێدراو بۆ پڕکردنەوەی فۆرم لە ١٣ بۆ ٣٥ ساڵە.'
    );
  }

  if (!sanitized.representativeCommittee.trim()) {
    throw new SubmissionUserError('تکایە لیژنەی نوێنەرایەتی(گروپی چالاکی) هەڵبژێرە.');
  }

  const boundedIdPhotos = idPhotos.slice(0, 1);
  const rawAttachments: LocalAttachmentDraft[] = [
    ...boundedIdPhotos,
    ...(personalPhoto ? [personalPhoto] : []),
  ];

  // Guarantee every attachment fits Firestore limits and has a matching data URL MIME header
  let allAttachments: LocalAttachmentDraft[];
  try {
    allAttachments = await Promise.all(rawAttachments.map((att) => ensureAttachmentFitsLimit(att)));
  } catch (err) {
    const msg =
      err instanceof Error && err.message
        ? err.message
        : 'کێشەیەک لە ئامادەکردنی وێنەکاندا ڕوویدا؛ تکایە وێنەکان دووبارە هەڵبژێرە.';
    throw new SubmissionUserError(msg);
  }

  const submissionId = generateSafeId('sub');
  const mobileHash = await hashMobileNumber(sanitized.mobileNumber);

  // Authoritative Firestore duplicate-mobile guard
  const existingLock = await checkMobileLockedInFirestore(mobileHash);
  if (existingLock.exists) {
    throw new DuplicateMobileError();
  }

  const submissionPayload: Record<string, unknown> = {
    ...sanitized,
    mobileHash,
    idPhotoCount: boundedIdPhotos.length,
    hasPersonalPhoto: Boolean(personalPhoto),
    status: 'new' as SubmissionStatus,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const attachmentPayloads = allAttachments.map((att, idx) => {
    const attId = generateSafeId(`att${idx}`);
    const safeFileName = (att.fileName || 'image.jpg').trim().slice(0, 100) || 'image.jpg';
    return {
      attId,
      payload: {
        submissionId,
        kind: att.kind,
        fileName: safeFileName,
        mimeType: att.mimeType,
        dataUrl: att.dataUrl,
        createdAt: serverTimestamp(),
      } as Record<string, unknown>,
    };
  });

  // Single atomic Firestore batch with automatic retry on transient network hiccups
  const retryDelaysMs = [0, 900, 1800];
  let lastError: unknown = null;

  for (let attempt = 0; attempt < retryDelaysMs.length; attempt += 1) {
    if (retryDelaysMs[attempt] > 0) {
      await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt]));
    }

    try {
      await commitAtomicSubmissionBatch(
        submissionId,
        mobileHash,
        submissionPayload,
        attachmentPayloads
      );
      return submissionId;
    } catch (error) {
      lastError = error;

      if (isPermissionDeniedError(error)) {
        // Verify whether the mobile lock was claimed concurrently before assuming duplicate
        const verifiedLock = await checkMobileLockedInFirestore(mobileHash);
        if (verifiedLock.exists) {
          throw new DuplicateMobileError();
        }
        console.error('Firestore submission validation/rule rejection:', error);
        throw new SubmissionUserError(
          'زانیارییەکانی فۆرمەکە پەسەند نەکران؛ تکایە دڵنیابە هەموو خانە ئیجبارییەکان و وێنەکان بە دروستی پڕکراونەتەوە و دووبارە هەوڵ بدەوە.'
        );
      }

      if (isStorageFullError(error)) {
        console.error('Firestore capacity/quota reached:', error);
        throw new SubmissionUserError(
          'قەبارەی داتابەیس پڕ بووەتەوە؛ تکایە بەڕێوەبەر ئاگادار بکەرەوە بۆ هەڵگرتنی باکئاپ و پاککردنەوەی داتابەیس.'
        );
      }

      if (isTransientNetworkError(error) && attempt < retryDelaysMs.length - 1) {
        continue;
      }

      break;
    }
  }

  console.error('Firestore submission failed:', lastError);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new SubmissionUserError(
      'ئامێرەکەت پەیوەندی بە ئینتەرنێتەوە نییە. تکایە هێڵی ئینتەرنێت بپشکنە و دووبارە هەوڵ بدەوە.'
    );
  }
  throw new SubmissionUserError(
    'نەتوانرا فۆرمەکە لە داتابەیس تۆمار بکرێت؛ تکایە هێڵی ئینتەرنێت بپشکنە و چەند چرکەیەک دواتر هەوڵ بدەوە.'
  );
}

function mapRawRowToRecord(id: string, data: Record<string, unknown>): SubmissionRecord {
  return {
    id,
    headerBranch: String(data.headerBranch ?? ''),
    headerArea: String(data.headerArea ?? ''),
    headerCommittee: String(data.headerCommittee ?? ''),
    firstName: String(data.firstName ?? ''),
    fatherName: String(data.fatherName ?? ''),
    grandfatherName: String(data.grandfatherName ?? ''),
    greatGrandfatherName: String(data.greatGrandfatherName ?? ''),
    nationalIdNumber: String(data.nationalIdNumber ?? ''),
    birthDate: String(data.birthDate ?? ''),
    mobileNumber: String(data.mobileNumber ?? ''),
    mobileHash: typeof data.mobileHash === 'string' ? data.mobileHash : undefined,
    gender: (data.gender ?? '') as SubmissionRecord['gender'],
    maritalStatus: (data.maritalStatus ?? '') as SubmissionRecord['maritalStatus'],
    familyMembersCount: String(data.familyMembersCount ?? ''),
    educationLevel: (data.educationLevel ?? '') as SubmissionRecord['educationLevel'],
    diplomaDuration: (data.diplomaDuration ?? '') as SubmissionRecord['diplomaDuration'],
    universityInstitute: String(data.universityInstitute ?? ''),
    college: String(data.college ?? ''),
    department: String(data.department ?? ''),
    stage: String(data.stage ?? ''),
    school: String(data.school ?? ''),
    city: String(data.city ?? ''),
    district: String(data.district ?? ''),
    subdistrict: String(data.subdistrict ?? ''),
    neighborhoodVillage: String(data.neighborhoodVillage ?? ''),
    secretariatOffice: String(data.secretariatOffice ?? ''),
    branch: String(data.branch ?? ''),
    area: String(data.area ?? ''),
    representativeCommittee: String(data.representativeCommittee ?? ''),
    hasPartyBackground: (data.hasPartyBackground ?? '') as SubmissionRecord['hasPartyBackground'],
    partyBackgroundDetails: String(data.partyBackgroundDetails ?? ''),
    hasVoterCard: (data.hasVoterCard ?? '') as SubmissionRecord['hasVoterCard'],
    partyIdCode: String(data.partyIdCode ?? ''),
    notes: String(data.notes ?? ''),
    idPhotoCount: Number(data.idPhotoCount ?? 0),
    hasPersonalPhoto: Boolean(data.hasPersonalPhoto),
    status: (data.status ?? 'new') as SubmissionStatus,
    createdAt: parseTimestamp(data.createdAt),
    updatedAt: parseTimestamp(data.updatedAt),
  };
}

export async function fetchSubmissions(maxRows = 2500): Promise<SubmissionRecord[]> {
  try {
    const q = query(
      collection(db, SUBMISSIONS_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(maxRows)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapRawRowToRecord(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, SUBMISSIONS_COLLECTION);
  }
}

/**
 * One-time admin helper that backfills Firestore /phoneLocks/{hash} for older records
 * created before mobileHash locking was introduced.
 */
export async function backfillLegacyPhoneLocks(submissions: SubmissionRecord[]): Promise<void> {
  const legacy = submissions.filter(
    (s) => !s.mobileHash && normalizeMobileNumber(s.mobileNumber).length >= 7
  );

  for (const sub of legacy) {
    try {
      const mobileHash = await hashMobileNumber(sub.mobileNumber);
      try {
        await setDoc(doc(db, PHONE_LOCKS_COLLECTION, mobileHash), {
          submissionId: sub.id,
          createdAt: serverTimestamp(),
        });
      } catch {
        // Lock may already exist
      }
      try {
        await updateDoc(doc(db, SUBMISSIONS_COLLECTION, sub.id), {
          mobileHash,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-fatal background backfill
      }
    } catch {
      // Non-fatal background backfill
    }
  }
}

export async function fetchSubmissionAttachments(
  submissionId: string,
  forceRefresh = false
): Promise<SubmissionAttachment[]> {
  if (!forceRefresh && attachmentsCache.has(submissionId)) {
    return attachmentsCache.get(submissionId)!;
  }

  const path = `${SUBMISSIONS_COLLECTION}/${submissionId}/attachments`;
  try {
    const q = query(collection(db, SUBMISSIONS_COLLECTION, submissionId, 'attachments'), limit(10));
    const snap = await getDocs(q);
    const items: SubmissionAttachment[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        submissionId: String(data.submissionId ?? submissionId),
        kind: data.kind === 'personal_photo' ? 'personal_photo' : 'id_card',
        fileName: String(data.fileName ?? ''),
        mimeType: (data.mimeType ?? 'image/jpeg') as SubmissionAttachment['mimeType'],
        dataUrl: String(data.dataUrl ?? ''),
        createdAt: parseTimestamp(data.createdAt),
      };
    });
    attachmentsCache.set(submissionId, items);
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateSubmissionAdminFields(
  submissionId: string,
  updates: {
    status?: SubmissionStatus;
    secretariatOffice?: string;
    notes?: string;
  }
): Promise<void> {
  const path = `${SUBMISSIONS_COLLECTION}/${submissionId}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.status !== undefined) {
      payload.status = updates.status;
    }
    if (updates.secretariatOffice !== undefined) {
      payload.secretariatOffice = updates.secretariatOffice.trim().slice(0, 140);
    }
    if (updates.notes !== undefined) {
      payload.notes = updates.notes.trim().slice(0, 1000);
    }
    await updateDoc(doc(db, SUBMISSIONS_COLLECTION, submissionId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateSubmissionFullForm(
  submissionId: string,
  rawData: MembershipFormData,
  status: SubmissionStatus,
  previousMobileNumber?: string,
  previousMobileHash?: string
): Promise<{ sanitized: MembershipFormData; mobileHash: string }> {
  const sanitized = sanitizeFormData(rawData);
  sanitized.mobileNumber = sanitizeMobileInput(sanitized.mobileNumber);
  sanitized.nationalIdNumber = sanitizeNationalIdInput(sanitized.nationalIdNumber);

  const newMobileHash = await hashMobileNumber(sanitized.mobileNumber);
  const oldMobileHash =
    previousMobileHash ||
    (previousMobileNumber && normalizeMobileNumber(previousMobileNumber).length >= 7
      ? await hashMobileNumber(previousMobileNumber)
      : '');

  const mobileHashChanged = newMobileHash !== oldMobileHash;
  let claimedNewLock = false;

  if (mobileHashChanged) {
    const fsLock = await checkMobileLockedInFirestore(newMobileHash);
    const belongsToSameSubmission = fsLock.exists && fsLock.submissionId === submissionId;
    if (fsLock.exists && !belongsToSameSubmission) {
      throw new DuplicateMobileError();
    }
    if (!belongsToSameSubmission) {
      try {
        await setDoc(doc(db, PHONE_LOCKS_COLLECTION, newMobileHash), {
          submissionId,
          createdAt: serverTimestamp(),
        });
        claimedNewLock = true;
      } catch (error) {
        if (isPermissionDeniedError(error)) {
          const checkAgain = await checkMobileLockedInFirestore(newMobileHash);
          if (checkAgain.exists && checkAgain.submissionId !== submissionId) {
            throw new DuplicateMobileError();
          }
          if (!checkAgain.exists) {
            handleFirestoreError(
              error,
              OperationType.CREATE,
              `${PHONE_LOCKS_COLLECTION}/${newMobileHash}`
            );
          }
        } else {
          handleFirestoreError(
            error,
            OperationType.CREATE,
            `${PHONE_LOCKS_COLLECTION}/${newMobileHash}`
          );
        }
      }
    }
  }

  const path = `${SUBMISSIONS_COLLECTION}/${submissionId}`;
  try {
    await updateDoc(doc(db, SUBMISSIONS_COLLECTION, submissionId), {
      ...sanitized,
      mobileHash: newMobileHash,
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (claimedNewLock) {
      try {
        await deleteDoc(doc(db, PHONE_LOCKS_COLLECTION, newMobileHash));
      } catch {
        // Ignore rollback failure
      }
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  if (mobileHashChanged && oldMobileHash) {
    try {
      await deleteDoc(doc(db, PHONE_LOCKS_COLLECTION, oldMobileHash));
    } catch {
      // Ignore if old lock did not exist
    }
  }

  return { sanitized, mobileHash: newMobileHash };
}

export async function bulkApproveSubmissions(
  items: SubmissionRecord[],
  onProgress?: (done: number, total: number) => void
): Promise<number> {
  const targets = items.filter((s) => s.status !== 'approved');
  if (targets.length === 0) return 0;

  let completed = 0;
  const BATCH_SIZE = 400;

  for (let i = 0; i < targets.length; i += BATCH_SIZE) {
    const chunk = targets.slice(i, i + BATCH_SIZE);
    const batch = writeBatch(db);
    for (const sub of chunk) {
      batch.update(doc(db, SUBMISSIONS_COLLECTION, sub.id), {
        status: 'approved' as SubmissionStatus,
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
      completed += chunk.length;
      onProgress?.(completed, targets.length);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, SUBMISSIONS_COLLECTION);
    }
  }

  return completed;
}

export async function deleteSubmissionWithAttachments(
  submissionId: string,
  mobileNumber?: string,
  existingMobileHash?: string,
  releasePhoneLock = true
): Promise<void> {
  const lockHash = releasePhoneLock
    ? existingMobileHash ||
      (mobileNumber && normalizeMobileNumber(mobileNumber).length >= 7
        ? await hashMobileNumber(mobileNumber)
        : '')
    : '';

  const attPath = `${SUBMISSIONS_COLLECTION}/${submissionId}/attachments`;
  try {
    const attSnap = await getDocs(
      query(collection(db, SUBMISSIONS_COLLECTION, submissionId, 'attachments'), limit(10))
    );
    for (const attDoc of attSnap.docs) {
      await deleteDoc(doc(db, SUBMISSIONS_COLLECTION, submissionId, 'attachments', attDoc.id));
    }
    attachmentsCache.delete(submissionId);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, attPath);
  }

  if (lockHash) {
    try {
      await deleteDoc(doc(db, PHONE_LOCKS_COLLECTION, lockHash));
    } catch {
      // Ignore if lock was already removed or never existed
    }
  }

  const subPath = `${SUBMISSIONS_COLLECTION}/${submissionId}`;
  try {
    await deleteDoc(doc(db, SUBMISSIONS_COLLECTION, submissionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, subPath);
  }
}

/**
 * Deletes a batch of backed-up submissions and their photo attachments from Firestore
 * to free database storage space, with an option to preserve phoneLocks so previously
 * registered mobile numbers stay blocked from re-submitting.
 */
export async function bulkDeleteSubmissionsWithAttachments(
  items: SubmissionRecord[],
  options: { releasePhoneLocks: boolean },
  onProgress?: (done: number, total: number) => void
): Promise<number> {
  if (items.length === 0) return 0;

  let deletedCount = 0;
  const CONCURRENCY = 4;

  for (let i = 0; i < items.length; i += CONCURRENCY) {
    const chunk = items.slice(i, i + CONCURRENCY);
    await Promise.all(
      chunk.map(async (sub) => {
        await deleteSubmissionWithAttachments(
          sub.id,
          sub.mobileNumber,
          sub.mobileHash,
          options.releasePhoneLocks
        );
        deletedCount += 1;
        onProgress?.(deletedCount, items.length);
      })
    );
  }

  return deletedCount;
}
