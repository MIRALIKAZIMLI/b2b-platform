// Çevrimdışı kuyruğun cihaz deposu (F5.2b). `expo-file-system` ile uygulamanın belge klasörüne
// (sistem önbellek gibi silmez) kayıt başına bir JSON dosyası yazılır. SecureStore boyut sınırı
// nedeniyle kullanılmaz; AsyncStorage yasak (tech-stack). Çıkışta klasörün tamamı silinir.
// - Yazma bölünmez: `<id>.json.tmp` yazılır, sonra `move(..., { overwrite: true })` ile adı değişir.
//   Uygulama yazarken ölürse ya eski kayıt ya yeni kayıt kalır; artık `.tmp` açılışta toplanır.
// - Dosya adları yalnız rastgele kayıt kimliği (Mimar notu: adda kişisel veri yok).
// 🔒 Kayıtta konum ve not var: dosyalar uygulamaya özel klasörde, gönderimden sonra silinir.
import { Directory, File, Paths, UploadType } from 'expo-file-system';
import type { PutPhoto } from './api';
import type { QueueRecord, QueueStorage } from './offline-queue';

const DIR_NAME = 'delivery-queue';
const PHOTO_DIR = 'photos';
const RECORD_EXT = '.json';
const TMP_EXT = '.json.tmp';

function root(): Directory {
  const directory = new Directory(Paths.document, DIR_NAME);
  if (!directory.exists) directory.create({ intermediates: true, idempotent: true });
  return directory;
}

function photoDir(): Directory {
  const directory = new Directory(root(), PHOTO_DIR);
  if (!directory.exists) directory.create({ intermediates: true, idempotent: true });
  return directory;
}

function isRecord(value: unknown): value is QueueRecord {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Partial<QueueRecord>;
  return (
    record.v === 1 &&
    typeof record.id === 'string' &&
    (record.kind === 'delivered' || record.kind === 'failed') &&
    typeof record.deliveryId === 'string' &&
    typeof record.userId === 'string' &&
    typeof record.businessId === 'string' &&
    typeof record.idempotencyKey === 'string' &&
    typeof record.createdAt === 'string' &&
    typeof record.attempts === 'number' &&
    (record.state === 'pending' ||
      record.state === 'failed_permanent' ||
      record.state === 'expired')
  );
}

async function parse(file: File): Promise<QueueRecord | undefined> {
  try {
    const value: unknown = JSON.parse(await file.text());
    return isRecord(value) ? value : undefined;
  } catch {
    // Bozuk / yarım dosya: kayıt yok sayılır (ayrıntı loglanmaz; içinde konum olabilir).
    return undefined;
  }
}

/** `false`: silinemedi (bir sonraki açılışta / çıkışta yeniden denenir). */
function deleteQuietly(entry: File | Directory): boolean {
  try {
    if (entry.exists) entry.delete();
    return true;
  } catch {
    return false;
  }
}

export const fileQueueStorage: QueueStorage = {
  async list() {
    const records: QueueRecord[] = [];
    const finals = new Set<string>();
    const tmps: File[] = [];
    for (const entry of root().list()) {
      if (!(entry instanceof File)) continue;
      if (entry.name.endsWith(TMP_EXT)) tmps.push(entry);
      else if (entry.name.endsWith(RECORD_EXT)) finals.add(entry.name);
    }
    // Ad değiştirmeden önce ölünen yazma: son dosya yoksa geçerli `.tmp` kayda dönüşür.
    for (const tmp of tmps) {
      const finalName = tmp.name.slice(0, -'.tmp'.length);
      if (!finals.has(finalName) && (await parse(tmp)) !== undefined) {
        await tmp.move(new File(root(), finalName), { overwrite: true });
        finals.add(finalName);
      } else {
        deleteQuietly(tmp);
      }
    }
    for (const name of finals) {
      const file = new File(root(), name);
      const record = await parse(file);
      if (record === undefined) deleteQuietly(file);
      else records.push(record);
    }
    return records;
  },

  async put(record) {
    const tmp = new File(root(), `${record.id}${TMP_EXT}`);
    if (!tmp.exists) tmp.create();
    await tmp.write(JSON.stringify(record));
    await tmp.move(new File(root(), `${record.id}${RECORD_EXT}`), { overwrite: true });
  },

  async remove(record) {
    if (record.photoPath !== undefined) deleteQuietly(new File(record.photoPath));
    deleteQuietly(new File(root(), `${record.id}${RECORD_EXT}`));
    return Promise.resolve();
  },

  async removePhoto(path) {
    deleteQuietly(new File(path));
    return Promise.resolve();
  },

  async clear() {
    // Silinemezse çağıran bilir (çıkış yine yapılır, sonraki çıkışta yeniden denenir).
    if (!deleteQuietly(new Directory(Paths.document, DIR_NAME))) {
      throw new Error('DELIVERY_QUEUE_CLEAR_FAILED');
    }
    return Promise.resolve();
  },
};

/**
 * Kameranın önbellekteki fotoğrafını kuyruk klasörüne taşır (önbelleği sistem silebilir). Ad yalnız
 * rastgele kimlik. Dönen yol ve boyut kuyruk kaydına yazılır.
 */
export async function adoptPhoto(
  sourceUri: string,
  id: string,
): Promise<{ readonly path: string; readonly sizeBytes: number }> {
  const source = new File(sourceUri);
  const target = new File(photoDir(), `${id}.jpg`);
  await source.move(target, { overwrite: true });
  return { path: target.uri, sizeBytes: target.size };
}

/** Kuyruktaki fotoğraf dosyası hâlâ cihazda mı (silinmişse gönderim kalıcı hata). */
export function photoFileExists(path: string): boolean {
  return new File(path).exists;
}

/** Fotoğraf dosyasının boyutu (bayt); itiraz fotoğrafı yükleme isteği için (F5.3b). */
export function photoSize(path: string): number {
  return new File(path).size;
}

/** Kaydedilmeden vazgeçilen fotoğraf (ekrandan çıkış). */
export function discardPhoto(uri: string): void {
  deleteQuietly(new File(uri));
}

/** Nesne deposuna ikili PUT (`files/upload-url` başlıklarıyla). */
export const putPhotoFile: PutPhoto = async (url, headers, path) => {
  const result = await new File(path).upload(url, {
    httpMethod: 'PUT',
    uploadType: UploadType.BINARY_CONTENT,
    headers,
  });
  return { status: result.status };
};
