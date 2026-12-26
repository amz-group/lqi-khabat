import { toJpeg } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { waitForImagesReady } from './imageUtils';

export async function exportSheetElementsToPdf(
  elements: HTMLElement[],
  filename: string,
  onProgress?: (current: number, total: number) => void
): Promise<void> {
  if (elements.length === 0) return;

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = 210;
  const pageHeight = 297;

  for (let i = 0; i < elements.length; i += 1) {
    const el = elements[i];
    onProgress?.(i + 1, elements.length);

    // Ensure web fonts and all uploaded images inside this sheet are decoded before rasterizing
    await waitForImagesReady(el);

    const dataUrl = await toJpeg(el, {
      quality: 0.95,
      pixelRatio: 2.2,
      backgroundColor: '#ffffff',
      cacheBust: true,
    });

    if (i > 0) {
      pdf.addPage('a4', 'portrait');
    }

    const imgProps = pdf.getImageProperties(dataUrl);
    const ratio = imgProps.width / imgProps.height;
    let renderWidth = pageWidth;
    let renderHeight = pageWidth / ratio;

    if (renderHeight > pageHeight) {
      renderHeight = pageHeight;
      renderWidth = pageHeight * ratio;
    }

    const offsetX = (pageWidth - renderWidth) / 2;
    const offsetY = 0;
    pdf.addImage(dataUrl, 'JPEG', offsetX, offsetY, renderWidth, renderHeight, undefined, 'FAST');
  }

  pdf.save(filename);
}
