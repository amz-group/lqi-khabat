import type { LocalAttachmentDraft } from '../types/form';

// Maximum original image upload size allowed by policy (5100 KB)
export const MAX_IMAGE_FILE_SIZE_KB = 5100;
export const MAX_IMAGE_FILE_SIZE_BYTES = MAX_IMAGE_FILE_SIZE_KB * 1024;

// Safely below the 450,000-character Firestore rule ceiling while preserving crisp print clarity
const MAX_DATA_URL_LENGTH = 360000;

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

    const baseScale = Math.min(1, maxDimension / Math.max(img.width, img.height));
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

    let quality = 0.86;
    let dataUrl = renderAt(currentWidth, currentHeight, quality);

    // Smoothly step down quality/resolution only if needed to stay under MAX_DATA_URL_LENGTH
    for (let attempt = 0; attempt < 10 && dataUrl.length > MAX_DATA_URL_LENGTH; attempt += 1) {
      if (quality > 0.5) {
        quality = Math.max(0.45, quality - 0.08);
      } else {
        currentWidth = Math.max(360, Math.round(currentWidth * 0.82));
        currentHeight = Math.max(360, Math.round(currentHeight * 0.82));
        quality = 0.72;
      }
      dataUrl = renderAt(currentWidth, currentHeight, quality);
    }

    const rawName = (file.name || 'image.jpg').trim();
    const safeFileName = (rawName.length > 0 ? rawName : 'image.jpg').slice(0, 120);
    const id = `att_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    return {
      id,
      kind,
      fileName: safeFileName,
      mimeType: 'image/jpeg',
      dataUrl,
    };
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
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
