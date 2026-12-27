// Belge PDF'lerinin ortak parçaları (F4.7 sipariş belgesi, F5.8 ekstre): yazı tipi klasörü ve
// kalıcı yerleşim hatası (yeniden denenmez, `RENDER_FAILED`).
import { join } from 'node:path';

/** apps/api/assets/fonts (src/modules/documents ve dist/modules/documents için aynı göreli yol). */
export const DOCUMENT_FONT_DIR = join(__dirname, '..', '..', '..', 'assets', 'fonts');

export class DocumentRenderError extends Error {
  override readonly name = 'DocumentRenderError';
}
