import type { LocalAttachmentDraft } from '../types/form';

const MAX_DATA_URL_LENGTH = 220000; // safely below 450000 Firestore rule ceiling

export async function compressImageFile(
  file: File,
  kind: 'id_card' | 'personal_photo',
  maxDimension = 760
): Promise<LocalAttachmentDraft> {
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
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', quality);
    };

    let quality = 0.78;
    let dataUrl = renderAt(currentWidth, currentHeight, quality);

    // Iteratively reduce quality and dimensions until strictly under MAX_DATA_URL_LENGTH
    for (let attempt = 0; attempt < 8 && dataUrl.length > MAX_DATA_URL_LENGTH; attempt += 1) {
      if (quality > 0.35) {
        quality = Math.max(0.3, quality - 0.14);
      } else {
        currentWidth = Math.max(200, Math.round(currentWidth * 0.72));
        currentHeight = Math.max(200, Math.round(currentHeight * 0.72));
        quality = 0.55;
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
