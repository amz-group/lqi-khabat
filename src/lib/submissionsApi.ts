import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  sanitizeFormData,
  type LocalAttachmentDraft,
  type MembershipFormData,
  type SubmissionAttachment,
  type SubmissionRecord,
  type SubmissionStatus,
} from '../types/form';

const SUBMISSIONS_COLLECTION = 'submissions';

// In-memory cache for fetched attachments to keep Firestore read units minimal
const attachmentsCache = new Map<string, SubmissionAttachment[]>();

function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

export async function submitMembershipForm(
  rawData: MembershipFormData,
  idPhotos: LocalAttachmentDraft[],
  personalPhoto: LocalAttachmentDraft | null
): Promise<string> {
  const sanitized = sanitizeFormData(rawData);
  // Public submissions must leave secretariatOffice empty per paper instructions & security rules
  sanitized.secretariatOffice = '';

  const boundedIdPhotos = idPhotos.slice(0, 4);
  const submissionId = generateSafeId('sub');
  const submissionPath = `${SUBMISSIONS_COLLECTION}/${submissionId}`;

  const submissionRef = doc(db, SUBMISSIONS_COLLECTION, submissionId);
  try {
    await setDoc(submissionRef, {
      ...sanitized,
      idPhotoCount: boundedIdPhotos.length,
      hasPersonalPhoto: Boolean(personalPhoto),
      status: 'new' as SubmissionStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, submissionPath);
  }

  const allAttachments: LocalAttachmentDraft[] = [
    ...boundedIdPhotos,
    ...(personalPhoto ? [personalPhoto] : []),
  ];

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
      handleFirestoreError(error, OperationType.CREATE, attPath);
    }
  }

  return submissionId;
}

export async function fetchSubmissions(maxRows = 300): Promise<SubmissionRecord[]> {
  try {
    const q = query(
      collection(db, SUBMISSIONS_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(maxRows)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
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
        gender: (data.gender ?? '') as SubmissionRecord['gender'],
        maritalStatus: (data.maritalStatus ?? '') as SubmissionRecord['maritalStatus'],
        familyMembersCount: String(data.familyMembersCount ?? ''),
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
        createdAt: data.createdAt ?? null,
        updatedAt: data.updatedAt ?? null,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, SUBMISSIONS_COLLECTION);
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

export async function deleteSubmissionWithAttachments(submissionId: string): Promise<void> {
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

  const subPath = `${SUBMISSIONS_COLLECTION}/${submissionId}`;
  try {
    await deleteDoc(doc(db, SUBMISSIONS_COLLECTION, submissionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, subPath);
  }
}
