import type { SubmissionAttachment, SubmissionRecord } from '../types/form';

// Firebase Firestore free-tier storage limit (1 GiB = 1024 MB)
export const FIRESTORE_STORAGE_LIMIT_MB = 1024;
export const FIRESTORE_STORAGE_LIMIT_BYTES = FIRESTORE_STORAGE_LIMIT_MB * 1024 * 1024;

// Alert thresholds so the admin is warned well before the database fills up
export const STORAGE_WARNING_PERCENT = 70;
export const STORAGE_CRITICAL_PERCENT = 85;

// Realistic per-record byte averages (including Firestore document & index overhead)
const BASE_SUBMISSION_BYTES = 6 * 1024; // ~6 KB for submission document + indexes + phone lock
const AVG_ID_PHOTO_BYTES = 230 * 1024; // ~230 KB compressed JPEG data URL
const AVG_PERSONAL_PHOTO_BYTES = 155 * 1024; // ~155 KB compressed JPEG data URL
const AVG_COMPLETE_FORM_BYTES =
  BASE_SUBMISSION_BYTES + AVG_ID_PHOTO_BYTES + AVG_PERSONAL_PHOTO_BYTES;

export type StorageHealthLevel = 'normal' | 'warning' | 'critical';

export interface DatabaseStorageStats {
  totalForms: number;
  usedBytes: number;
  usedMb: number;
  limitMb: number;
  remainingMb: number;
  percent: number;
  estimatedRemainingForms: number;
  level: StorageHealthLevel;
}

export function estimateSubmissionsBytes(
  submissions: SubmissionRecord[],
  attachmentsBySubId: Record<string, SubmissionAttachment[]> = {}
): number {
  let totalBytes = 0;
  for (const sub of submissions) {
    totalBytes += BASE_SUBMISSION_BYTES;
    const loadedAtts = attachmentsBySubId[sub.id];
    if (loadedAtts && loadedAtts.length > 0) {
      for (const att of loadedAtts) {
        totalBytes += (att.dataUrl?.length || 0) + 1024;
      }
    } else {
      const idCount = Math.max(0, Number(sub.idPhotoCount || 0));
      totalBytes += idCount * AVG_ID_PHOTO_BYTES;
      if (sub.hasPersonalPhoto) {
        totalBytes += AVG_PERSONAL_PHOTO_BYTES;
      }
    }
  }
  return totalBytes;
}

export function formatStorageMb(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb < 0.1 && bytes > 0) return '< 0.1';
  return mb.toFixed(1);
}

export function computeDatabaseStorageStats(
  submissions: SubmissionRecord[],
  attachmentsBySubId: Record<string, SubmissionAttachment[]> = {}
): DatabaseStorageStats {
  const usedBytes = estimateSubmissionsBytes(submissions, attachmentsBySubId);
  const usedMb = Number((usedBytes / (1024 * 1024)).toFixed(1));
  const remainingBytes = Math.max(0, FIRESTORE_STORAGE_LIMIT_BYTES - usedBytes);
  const remainingMb = Number((remainingBytes / (1024 * 1024)).toFixed(1));
  const rawPercent = (usedBytes / FIRESTORE_STORAGE_LIMIT_BYTES) * 100;
  const percent = Number(Math.min(100, rawPercent).toFixed(1));

  // Estimate remaining capacity using observed average per form when available
  const avgPerForm =
    submissions.length >= 5
      ? Math.max(BASE_SUBMISSION_BYTES, usedBytes / submissions.length)
      : AVG_COMPLETE_FORM_BYTES;
  const estimatedRemainingForms = Math.max(0, Math.floor(remainingBytes / avgPerForm));

  let level: StorageHealthLevel = 'normal';
  if (percent >= STORAGE_CRITICAL_PERCENT) {
    level = 'critical';
  } else if (percent >= STORAGE_WARNING_PERCENT) {
    level = 'warning';
  }

  return {
    totalForms: submissions.length,
    usedBytes,
    usedMb,
    limitMb: FIRESTORE_STORAGE_LIMIT_MB,
    remainingMb,
    percent,
    estimatedRemainingForms,
    level,
  };
}
