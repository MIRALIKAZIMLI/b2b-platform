// F4.7 (kart K2 = A): PDF metin çıkarımı yalnız testlerde (`pdfjs-dist`, geliştirme bağımlılığı).
// Sayfaların metni sırayla, öğeler boşlukla birleştirilir; satır sonu öğe sınırıdır.
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

export interface PdfText {
  readonly pages: number;
  readonly text: string;
  readonly title: string | undefined;
}

export async function extractPdfText(body: Buffer): Promise<PdfText> {
  const task = getDocument({
    data: new Uint8Array(body),
    useSystemFonts: false,
    disableFontFace: true,
  });
  const pdf = await task.promise;
  try {
    const parts: string[] = [];
    for (let index = 1; index <= pdf.numPages; index += 1) {
      const page = await pdf.getPage(index);
      const content = await page.getTextContent();
      for (const item of content.items) {
        if ('str' in item) parts.push(item.str);
      }
    }
    const meta = await pdf.getMetadata();
    const info = meta.info as { Title?: string } | undefined;
    return { pages: pdf.numPages, text: parts.join(' '), title: info?.Title };
  } finally {
    await task.destroy();
  }
}
