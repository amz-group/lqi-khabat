import type { LocalAttachmentDraft } from '../types/form';

// Maximum original image upload size allowed by policy (5100 KB)
export const MAX_IMAGE_FILE_SIZE_KB = 5100;
export const MAX_IMAGE_FILE_SIZE_BYTES = MAX_IMAGE_FILE_SIZE_KB * 1024;

// Safely below the 450,000-character Firestore & Cloud SQL ceiling while preserving crisp print clarity
const DEFAULT_MAX_DATA_URL_LENGTH = 320000;
const HARD_MAX_DATA_URL_LENGTH = 430000;

function extractAllowedMimeType(dataUrl: string): LocalAttachmentDraft['mimeType'] {
  const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,/i);
  if (match) {
    return match[1].toLowerCase() as LocalAttachmentDraft['mimeType'];
  }
  return 'image/jpeg';
}

function renderCompressedImage(
  img: HTMLImageElement,
  maxDimension: number,
  targetMaxLength: number
): { dataUrl: string; mimeType: LocalAttachmentDraft['mimeType'] } {
  const baseScale = Math.min(1, maxDimension / Math.max(img.width, img.height, 1));
  let currentWidth = Math.max(1, Math.round(img.width * baseScale));
  let currentHeight = Math.max(1, Math.round(img.height * baseScale));

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('کێشە لە ئامادەکردنی وێنە ڕوویدا');
  }

  const renderAt = (w: number, h: number, quality: number): string => {
    canvas.width = Math.max(1, w);
    canvas.height = Math.max(1, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
  };

  let quality = 0.84;
  let dataUrl = renderAt(currentWidth, currentHeight, quality);

  // Phase 1: Gently reduce JPEG quality while keeping full target resolution
  while (dataUrl.length > targetMaxLength && quality > 0.52) {
    quality = Math.max(0.5, Number((quality - 0.08).toFixed(2)));
    dataUrl = renderAt(currentWidth, currentHeight, quality);
  }

  // Phase 2: Monotonically scale down dimensions (never bouncing quality back up)
  for (let step = 0; step < 12 && dataUrl.length > targetMaxLength; step += 1) {
    currentWidth = Math.max(240, Math.round(currentWidth * 0.8));
    currentHeight = Math.max(240, Math.round(currentHeight * 0.8));
    if (quality > 0.42) {
      quality = Math.max(0.4, Number((quality - 0.04).toFixed(2)));
    }
    dataUrl = renderAt(currentWidth, currentHeight, quality);
  }

  // Phase 3: Final safety pass if an extremely noisy image still exceeds the hard storage ceiling
  while (dataUrl.length > HARD_MAX_DATA_URL_LENGTH && quality > 0.25) {
    quality = Math.max(0.22, Number((quality - 0.06).toFixed(2)));
    currentWidth = Math.max(200, Math.round(currentWidth * 0.82));
    currentHeight = Math.max(200, Math.round(currentHeight * 0.82));
    dataUrl = renderAt(currentWidth, currentHeight, quality);
  }

  if (dataUrl.length > HARD_MAX_DATA_URL_LENGTH) {
    throw new Error('قەبارەی وێنەکە زۆر گەورەیە؛ تکایە وێنەیەکی بچووکتر یان ڕوونتر هەڵبژێرە.');
  }

  return {
    dataUrl,
    mimeType: extractAllowedMimeType(dataUrl),
  };
}

export async function compressImageFile(
  file: File,
  kind: 'id_card' | 'personal_photo',
  maxDimension = 1100
): Promise<LocalAttachmentDraft> {
  if (file.size > MAX_IMAGE_FILE_SIZE_BYTES) {
    throw new Error('قەبارەی وێنەکە نابێت لە 5100 KB زیاتر بێت؛ تکایە وێنەیەکی بچووکتر هەڵبژێرە.');
  }
  const imageUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('نەتوانرا وێنەکە بخوێنرێتەوە'));
      el.src = imageUrl;
    });

    const targetLimit = kind === 'personal_photo' ? 240000 : DEFAULT_MAX_DATA_URL_LENGTH;
    const { dataUrl, mimeType } = renderCompressedImage(img, maxDimension, targetLimit);

    const rawName = (file.name || 'image.jpg').trim();
    const safeFileName = (rawName.length > 0 ? rawName : 'image.jpg').slice(0, 100);
    const id = `att_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    return {
      id,
      kind,
      fileName: safeFileName,
      mimeType,
      dataUrl,
    };
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

/**
 * Defensive pre-submit guard ensuring every attachment matches its data URL MIME header
 * and stays strictly within the Firestore/Cloud SQL size ceiling.
 */
export async function ensureAttachmentFitsLimit(
  att: LocalAttachmentDraft
): Promise<LocalAttachmentDraft> {
  const detectedMime = extractAllowedMimeType(att.dataUrl);
  const hasValidPrefix = att.dataUrl.startsWith(`data:${detectedMime};base64,`);
  const safeFileName = (att.fileName || 'image.jpg').trim().slice(0, 100) || 'image.jpg';

  if (hasValidPrefix && att.dataUrl.length >= 30 && att.dataUrl.length <= HARD_MAX_DATA_URL_LENGTH) {
    return {
      ...att,
      fileName: safeFileName,
      mimeType: detectedMime,
    };
  }

  if (typeof Image === 'undefined' || typeof document === 'undefined') {
    throw new Error('قەبارەی وێنەکە گونجاو نییە؛ تکایە وێنەکە دووبارە باربکە.');
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('نەتوانرا وێنەکە ئامادە بکرێت؛ تکایە دووبارە هەڵیبژێرە.'));
    el.src = att.dataUrl;
  });

  const targetLimit = att.kind === 'personal_photo' ? 240000 : DEFAULT_MAX_DATA_URL_LENGTH;
  const maxDim = att.kind === 'personal_photo' ? 760 : 1000;
  const { dataUrl, mimeType } = renderCompressedImage(img, maxDim, targetLimit);

  return {
    ...att,
    fileName: safeFileName,
    mimeType,
    dataUrl,
  };
}

/**
 * Ensures all <img> elements inside a container (or the whole document) are fully loaded
 * and decoded before invoking window.print() or PDF rasterization so uploaded photos
 * never appear blank or blurry.
 */
export async function waitForImagesReady(root: ParentNode = document): Promise<void> {
  if (document.fonts && document.fonts.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Ignore font readiness failures
    }
  }

  const imgs = Array.from(root.querySelectorAll('img'));
  await Promise.all(
    imgs.map(async (img) => {
      if (!img.complete) {
        await new Promise<void>((resolve) => {
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          setTimeout(done, 2500);
        });
      }
      if (typeof img.decode === 'function') {
        try {
          await img.decode();
        } catch {
          // Fallback if decode rejects for cached/data URL images
        }
      }
    })
  );
}
