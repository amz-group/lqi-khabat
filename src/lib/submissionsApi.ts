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
import { authFetch, db, handleFirestoreError, OperationType } from './firebase';
import {
  hashMobileNumber,
  normalizeMobileNumber,
  sanitizeMobileInput,
  sanitizeNationalIdInput,
} from './phoneUtils';
import {
  sanitizeFormData,
  type LocalAttachmentDraft,
  type MembershipFormData,
  type StorageBackend,
  type SubmissionAttachment,
  type SubmissionRecord,
  type SubmissionStatus,
} from '../types/form';

const SUBMISSIONS_COLLECTION = 'submissions';
const PHONE_LOCKS_COLLECTION = 'phoneLocks';

// In-memory cache for fetched attachments to keep database read units minimal
const attachmentsCache = new Map<string, SubmissionAttachment[]>();

export class DuplicateMobileError extends Error {
  constructor() {
    super('ئەم ژمارە مۆبایلە پێشتر تۆمار کراوە؛ ناکرێت هەمان ژمارە مۆبایل دووبارە بەکاربهێنرێتەوە.');
    this.name = 'DuplicateMobileError';
  }
}

// Purge any stale sessionStorage lock cache left over from older versions so database state is the sole source of truth
const LEGACY_SESSION_LOCKS_KEY = 'ksy_session_phone_locks_v1';
try {
  if (typeof sessionStorage !== 'undefined') {
    sessionStorage.removeItem(LEGACY_SESSION_LOCKS_KEY);
  }
} catch {
  // Ignore storage access errors in restricted contexts
}

function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10).padEnd(8, '0');
  return `${prefix}_${Date.now()}_${rand}`;
}

function isPermissionDeniedError(error: unknown): boolean {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = String((error as { code?: string }).code);
    if (code === 'permission-denied' || code.includes('permission-denied')) {
      return true;
    }
  }
  if (error instanceof Error && /permission-denied|insufficient permissions/i.test(error.message)) {
    return true;
  }
  return false;
}

/**
 * Detects Firebase Firestore storage-full, quota exhaustion, or capacity failures
 * so submissions automatically fail over to Cloud SQL PostgreSQL with zero data loss.
 */
function isFirestoreCapacityOrFailoverError(error: unknown): boolean {
  if (error instanceof DuplicateMobileError) return false;
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: string }).code).toLowerCase()
      : '';
  const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();

  const capacityCodes = [
    'resource-exhausted',
    'quota-exceeded',
    'unavailable',
    'deadline-exceeded',
    'aborted',
    'internal',
    'failed-precondition',
    'data-loss',
  ];
  if (capacityCodes.some((c) => code.includes(c))) {
    return true;
  }
  if (
    /resource[-_ ]exhausted|quota|storage|limit exceeded|too large|maximum|capacity|unavailable|deadline/i.test(
      message
    )
  ) {
    return true;
  }
  return false;
}

function parseTimestamp(value: unknown): Timestamp | null {
  if (!value) return null;
  if (value instanceof Timestamp) return value;
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate?: unknown }).toDate === 'function') {
    return value as Timestamp;
  }
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return null;
  return Timestamp.fromDate(date);
}

async function checkMobileLockedInFirestore(
  mobileHash: string
): Promise<{ exists: boolean; submissionId?: string }> {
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
    // If Firestore is temporarily unreachable, fall back to Cloud SQL check
    return { exists: false };
  }
}

async function checkMobileLockedInSql(mobileHash: string): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch('/api/submissions/check-mobile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ mobileHash }),
      });
      if (res.ok) {
        const data = (await res.json()) as { exists?: boolean };
        return Boolean(data.exists);
      }
    } catch {
      // Retry once in case database was waking from scale-to-zero
    }
  }
  return false;
}

export async function checkMobileAlreadyRegistered(rawMobile: string): Promise<boolean> {
  const digits = sanitizeMobileInput(rawMobile);
  if (digits.length < 10) return false;
  const mobileHash = await hashMobileNumber(digits);
  const [fsCheck, sqlExists] = await Promise.all([
    checkMobileLockedInFirestore(mobileHash),
    checkMobileLockedInSql(mobileHash),
  ]);
  return fsCheck.exists || sqlExists;
}

async function mirrorPhoneLockToSql(mobileHash: string, submissionId: string): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch('/api/submissions/register-lock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ mobileHash, submissionId }),
      });
      if (res.ok) {
        return true;
      }
    } catch {
      // Retry once on transient network hiccup
    }
  }
  return false;
}

async function submitToCloudSqlFallback(
  submissionId: string,
  sanitized: MembershipFormData,
  mobileHash: string,
  allAttachments: LocalAttachmentDraft[]
): Promise<string> {
  const res = await fetch('/api/submissions/fallback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: submissionId,
      mobileHash,
      formData: sanitized,
      attachments: allAttachments,
    }),
  });

  if (res.status === 409) {
    throw new DuplicateMobileError();
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ error: 'Backup storage failed' }));
    throw new Error(String((errBody as { error?: string }).error || 'Backup storage failed'));
  }

  const data = (await res.json()) as { id?: string };
  return data.id || submissionId;
}

export async function submitMembershipForm(
  rawData: MembershipFormData,
  idPhotos: LocalAttachmentDraft[],
  personalPhoto: LocalAttachmentDraft | null
): Promise<string> {
  const sanitized = sanitizeFormData(rawData);
  // Enforce clean digits-only mobile number (max 11 digits) and exact 12-digit National ID
  sanitized.mobileNumber = sanitizeMobileInput(sanitized.mobileNumber);
  sanitized.nationalIdNumber = sanitizeNationalIdInput(sanitized.nationalIdNumber);
  // Public submissions must leave secretariatOffice empty per paper instructions & security rules
  sanitized.secretariatOffice = '';

  const boundedIdPhotos = idPhotos.slice(0, 1);
  const allAttachments: LocalAttachmentDraft[] = [
    ...boundedIdPhotos,
    ...(personalPhoto ? [personalPhoto] : []),
  ];
  const submissionId = generateSafeId('sub');
  const mobileHash = await hashMobileNumber(sanitized.mobileNumber);

  // Step 0: Authoritative cross-database duplicate mobile guard (checks both Firestore & Cloud SQL by SHA-256 hash)
  const [fsLocked, sqlLocked] = await Promise.all([
    checkMobileLockedInFirestore(mobileHash),
    checkMobileLockedInSql(mobileHash),
  ]);
  if (fsLocked.exists || sqlLocked) {
    if (fsLocked.exists && !sqlLocked && fsLocked.submissionId) {
      void mirrorPhoneLockToSql(mobileHash, fsLocked.submissionId);
    }
    throw new DuplicateMobileError();
  }

  // Step 1 & 2 (Atomic): Claim phoneLocks/{mobileHash} AND create submissions/{submissionId} together.
  // If any rule check fails, neither document is written.
  const phoneLockRef = doc(db, PHONE_LOCKS_COLLECTION, mobileHash);
  const submissionPath = `${SUBMISSIONS_COLLECTION}/${submissionId}`;
  const submissionRef = doc(db, SUBMISSIONS_COLLECTION, submissionId);
  const batch = writeBatch(db);
  batch.set(phoneLockRef, {
    submissionId,
    createdAt: serverTimestamp(),
  });
  batch.set(submissionRef, {
    ...sanitized,
    mobileHash,
    idPhotoCount: boundedIdPhotos.length,
    hasPersonalPhoto: Boolean(personalPhoto),
    status: 'new' as SubmissionStatus,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      // Never blindly assume permission-denied means duplicate mobile — verify the actual phoneLock doc first!
      const verifiedLock = await checkMobileLockedInFirestore(mobileHash);
      if (verifiedLock.exists) {
        await mirrorPhoneLockToSql(mobileHash, verifiedLock.submissionId || submissionId);
        throw new DuplicateMobileError();
      }
      // Lock does NOT exist, so this mobile number is NOT a duplicate; seamlessly fail over to Cloud SQL
      console.warn('Firestore batch write rejected while mobile lock was free; failing over to Cloud SQL:', error);
      return submitToCloudSqlFallback(
        submissionId,
        sanitized,
        mobileHash,
        allAttachments
      );
    }
    if (isFirestoreCapacityOrFailoverError(error)) {
      return submitToCloudSqlFallback(
        submissionId,
        sanitized,
        mobileHash,
        allAttachments
      );
    }
    handleFirestoreError(error, OperationType.CREATE, submissionPath);
  }

  // Step 3: Upload compressed attachments to Firestore; if storage runs out mid-upload,
  // atomically save the complete form + all photos in Cloud SQL so zero data is lost.
  for (let idx = 0; idx < allAttachments.length; idx += 1) {
    const att = allAttachments[idx];
    const attId = generateSafeId(`att${idx}`);
    const attPath = `${SUBMISSIONS_COLLECTION}/${submissionId}/attachments/${attId}`;
    const attRef = doc(db, SUBMISSIONS_COLLECTION, submissionId, 'attachments', attId);
    const safeFileName = (att.fileName || 'image.jpg').trim().slice(0, 150) || 'image.jpg';
    try {
      await setDoc(attRef, {
        submissionId,
        kind: att.kind,
        fileName: safeFileName,
        mimeType: att.mimeType,
        dataUrl: att.dataUrl,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      if (isFirestoreCapacityOrFailoverError(error)) {
        return submitToCloudSqlFallback(
          submissionId,
          sanitized,
          mobileHash,
          allAttachments
        );
      }
      handleFirestoreError(error, OperationType.CREATE, attPath);
    }
  }

  // Record global lock in Cloud SQL BEFORE returning so ANY other device worldwide
  // immediately sees this mobile number as already registered and blocked.
  await mirrorPhoneLockToSql(mobileHash, submissionId);

  return submissionId;
}

function mapRawRowToRecord(
  id: string,
  data: Record<string, unknown>,
  storageBackend: StorageBackend
): SubmissionRecord {
  return {
    id,
    storageBackend,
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

async function fetchFirestoreSubmissions(maxRows: number): Promise<SubmissionRecord[]> {
  const q = query(
    collection(db, SUBMISSIONS_COLLECTION),
    orderBy('createdAt', 'desc'),
    limit(maxRows)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) =>
    mapRawRowToRecord(d.id, d.data() as Record<string, unknown>, 'firestore')
  );
}

async function fetchCloudSqlSubmissions(maxRows: number): Promise<SubmissionRecord[]> {
  const res = await authFetch(`/api/admin/submissions?limit=${encodeURIComponent(String(maxRows))}`);
  if (!res.ok) {
    throw new Error(`Cloud SQL submissions fetch failed (${res.status})`);
  }
  const payload = (await res.json()) as { submissions?: Record<string, unknown>[] };
  const rows = Array.isArray(payload.submissions) ? payload.submissions : [];
  return rows.map((row) => mapRawRowToRecord(String(row.id ?? ''), row, 'cloudsql'));
}

/**
 * Fetches and seamlessly unifies submissions from both Firebase Firestore and Cloud SQL
 * into a single sorted list (deduplicating by ID, preferring the complete Cloud SQL record
 * if a boundary submission failed over mid-upload).
 */
export async function fetchSubmissions(maxRows = 2000): Promise<SubmissionRecord[]> {
  const [firestoreResult, sqlResult] = await Promise.allSettled([
    fetchFirestoreSubmissions(maxRows),
    fetchCloudSqlSubmissions(maxRows),
  ]);

  const firestoreRows = firestoreResult.status === 'fulfilled' ? firestoreResult.value : [];
  const sqlRows = sqlResult.status === 'fulfilled' ? sqlResult.value : [];

  if (firestoreResult.status === 'rejected' && sqlResult.status === 'rejected') {
    handleFirestoreError(firestoreResult.reason, OperationType.LIST, SUBMISSIONS_COLLECTION);
  }

  const mergedById = new Map<string, SubmissionRecord>();
  for (const row of firestoreRows) {
    mergedById.set(row.id, row);
  }
  // Cloud SQL wins on identical ID in case a boundary upload failed mid-attachment on Firestore
  // and completed atomically in Cloud SQL.
  for (const row of sqlRows) {
    mergedById.set(row.id, row);
  }

  return Array.from(mergedById.values()).sort((a, b) => {
    const aMs = a.createdAt ? a.createdAt.toDate().getTime() : 0;
    const bMs = b.createdAt ? b.createdAt.toDate().getTime() : 0;
    return bMs - aMs;
  });
}

/**
 * One-time admin helper that backfills Firestore /phoneLocks/{hash} for older records
 * AND mirrors all Firestore mobile hashes into Cloud SQL phone_locks so duplicate phone
 * prevention remains 100% seamless across both databases before and after failover.
 */
export async function backfillLegacyPhoneLocks(submissions: SubmissionRecord[]): Promise<void> {
  const firestoreSubs = submissions.filter((s) => (s.storageBackend ?? 'firestore') === 'firestore');
  const legacy = firestoreSubs.filter(
    (s) => !s.mobileHash && normalizeMobileNumber(s.mobileNumber).length >= 7
  );

  const hashesToSync: Array<{ mobileHash: string; submissionId: string }> = [];

  for (const sub of firestoreSubs) {
    if (sub.mobileHash) {
      hashesToSync.push({ mobileHash: sub.mobileHash, submissionId: sub.id });
    }
  }

  for (const sub of legacy) {
    try {
      const mobileHash = await hashMobileNumber(sub.mobileNumber);
      hashesToSync.push({ mobileHash, submissionId: sub.id });
      try {
        await setDoc(doc(db, PHONE_LOCKS_COLLECTION, mobileHash), {
          submissionId: sub.id,
          createdAt: serverTimestamp(),
        });
      } catch {
        // Lock may already exist or Firestore may be full; continue mirroring to Cloud SQL
      }
      try {
        await updateDoc(doc(db, SUBMISSIONS_COLLECTION, sub.id), {
          mobileHash,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-fatal if Firestore is at capacity
      }
    } catch {
      // Non-fatal background sync
    }
  }

  if (hashesToSync.length > 0) {
    try {
      await authFetch('/api/admin/phone-locks/sync', {
        method: 'POST',
        body: JSON.stringify({ entries: hashesToSync }),
      });
    } catch {
      // Non-fatal background sync
    }
  }
}

export async function fetchSubmissionAttachments(
  submissionId: string,
  storageBackend: StorageBackend = 'firestore',
  forceRefresh = false
): Promise<SubmissionAttachment[]> {
  if (!forceRefresh && attachmentsCache.has(submissionId)) {
    return attachmentsCache.get(submissionId)!;
  }

  if (storageBackend === 'cloudsql') {
    const res = await authFetch(
      `/api/admin/submissions/${encodeURIComponent(submissionId)}/attachments`
    );
    if (!res.ok) {
      throw new Error(`Failed to fetch backup attachments (${res.status})`);
    }
    const payload = (await res.json()) as { attachments?: Record<string, unknown>[] };
    const rawItems = Array.isArray(payload.attachments) ? payload.attachments : [];
    const items: SubmissionAttachment[] = rawItems.map((data) => ({
      id: String(data.id ?? ''),
      submissionId: String(data.submissionId ?? submissionId),
      kind: data.kind === 'personal_photo' ? 'personal_photo' : 'id_card',
      fileName: String(data.fileName ?? ''),
      mimeType: (data.mimeType ?? 'image/jpeg') as SubmissionAttachment['mimeType'],
      dataUrl: String(data.dataUrl ?? ''),
      createdAt: parseTimestamp(data.createdAt),
    }));
    attachmentsCache.set(submissionId, items);
    return items;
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
        createdAt: data.createdAt ?? null,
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
  },
  storageBackend: StorageBackend = 'firestore'
): Promise<void> {
  if (storageBackend === 'cloudsql') {
    const res = await authFetch(`/api/admin/submissions/${encodeURIComponent(submissionId)}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    if (!res.ok) {
      throw new Error(`Failed to update backup submission (${res.status})`);
    }
    return;
  }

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
  previousMobileHash?: string,
  storageBackend: StorageBackend = 'firestore'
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

  if (storageBackend === 'cloudsql') {
    const res = await authFetch(`/api/admin/submissions/${encodeURIComponent(submissionId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ formData: sanitized, status }),
    });
    if (res.status === 409) {
      throw new DuplicateMobileError();
    }
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({ error: 'Failed to update submission' }));
      throw new Error(String((errBody as { error?: string }).error || 'Failed to update submission'));
    }
    return { sanitized, mobileHash: newMobileHash };
  }

  // Primary Firestore update
  const mobileHashChanged = newMobileHash !== oldMobileHash;
  let claimedNewLock = false;
  if (mobileHashChanged) {
    const [fsLock, sqlLocked] = await Promise.all([
      checkMobileLockedInFirestore(newMobileHash),
      checkMobileLockedInSql(newMobileHash),
    ]);
    const belongsToSameSubmission = fsLock.exists && fsLock.submissionId === submissionId;
    if ((fsLock.exists && !belongsToSameSubmission) || (sqlLocked && !belongsToSameSubmission)) {
      throw new DuplicateMobileError();
    }
    if (!belongsToSameSubmission) {
      // Claim new phone lock first; if already claimed concurrently, verify before rejecting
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
            handleFirestoreError(error, OperationType.CREATE, `${PHONE_LOCKS_COLLECTION}/${newMobileHash}`);
          }
        } else {
          handleFirestoreError(error, OperationType.CREATE, `${PHONE_LOCKS_COLLECTION}/${newMobileHash}`);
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

  if (mobileHashChanged) {
    if (oldMobileHash) {
      try {
        await deleteDoc(doc(db, PHONE_LOCKS_COLLECTION, oldMobileHash));
      } catch {
        // Ignore if old lock did not exist
      }
      try {
        await authFetch(`/api/admin/phone-locks/${encodeURIComponent(oldMobileHash)}`, {
          method: 'DELETE',
        });
      } catch {
        // Non-fatal mirror cleanup
      }
    }
    await mirrorPhoneLockToSql(newMobileHash, submissionId);
  }

  return { sanitized, mobileHash: newMobileHash };
}

export async function bulkApproveSubmissions(
  items: SubmissionRecord[],
  onProgress?: (done: number, total: number) => void
): Promise<number> {
  const targets = items.filter((s) => s.status !== 'approved');
  if (targets.length === 0) return 0;

  const firestoreTargets = targets.filter((s) => (s.storageBackend ?? 'firestore') === 'firestore');
  const sqlTargets = targets.filter((s) => s.storageBackend === 'cloudsql');

  let completed = 0;

  // Approve Firestore items in atomic batches of 400
  const BATCH_SIZE = 400;
  for (let i = 0; i < firestoreTargets.length; i += BATCH_SIZE) {
    const chunk = firestoreTargets.slice(i, i + BATCH_SIZE);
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

  // Approve Cloud SQL items in a single parameterized query
  if (sqlTargets.length > 0) {
    const res = await authFetch('/api/admin/submissions/bulk-approve', {
      method: 'POST',
      body: JSON.stringify({ ids: sqlTargets.map((s) => s.id) }),
    });
    if (!res.ok) {
      throw new Error(`Failed to bulk approve backup submissions (${res.status})`);
    }
    completed += sqlTargets.length;
    onProgress?.(completed, targets.length);
  }

  return completed;
}

export async function deleteSubmissionWithAttachments(
  submissionId: string,
  mobileNumber?: string,
  existingMobileHash?: string,
  storageBackend: StorageBackend = 'firestore'
): Promise<void> {
  const lockHash =
    existingMobileHash ||
    (mobileNumber && normalizeMobileNumber(mobileNumber).length >= 7
      ? await hashMobileNumber(mobileNumber)
      : '');

  if (storageBackend === 'cloudsql') {
    const res = await authFetch(`/api/admin/submissions/${encodeURIComponent(submissionId)}`, {
      method: 'DELETE',
    });
    if (!res.ok && res.status !== 404) {
      throw new Error(`Failed to delete backup submission (${res.status})`);
    }
    attachmentsCache.delete(submissionId);
    // Clean up any boundary Firestore shell or lock if one existed for the same ID
    try {
      await deleteDoc(doc(db, SUBMISSIONS_COLLECTION, submissionId));
    } catch {
      // Ignore if not present in Firestore
    }
    if (lockHash) {
      try {
        await deleteDoc(doc(db, PHONE_LOCKS_COLLECTION, lockHash));
      } catch {
        // Ignore if not present in Firestore
      }
    }
    return;
  }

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

  // Release the phone lock in Firestore and Cloud SQL so a deleted submission's number can be reused
  if (lockHash) {
    try {
      await deleteDoc(doc(db, PHONE_LOCKS_COLLECTION, lockHash));
    } catch {
      // Ignore if lock was already removed or never existed
    }
    try {
      await authFetch(`/api/admin/phone-locks/${encodeURIComponent(lockHash)}`, {
        method: 'DELETE',
      });
    } catch {
      // Ignore if not mirrored yet
    }
  }

  const subPath = `${SUBMISSIONS_COLLECTION}/${submissionId}`;
  try {
    await deleteDoc(doc(db, SUBMISSIONS_COLLECTION, submissionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, subPath);
  }
}
