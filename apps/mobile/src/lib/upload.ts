import { MAX_IMAGE_BYTES, MAX_UPLOAD_BYTES } from '@wirky/shared';
import * as FileSystem from 'expo-file-system/legacy';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
// pdf-lib (~0.5 MB) is loaded only when photos are merged into a PDF.
import { Platform } from 'react-native';
import { api, unwrap } from './api';

export interface Page {
  uri: string;
  width?: number;
  height?: number;
}

export interface Prepared {
  /** web: Blob; native: a local file URI */
  body: Blob | string;
  size: number;
  mimeType: 'image/jpeg' | 'application/pdf';
  fileName: string;
}

const isWeb = Platform.OS === 'web';

async function sizeOf(uri: string): Promise<{ size: number; blob?: Blob }> {
  if (isWeb) {
    const blob = await (await fetch(uri)).blob();
    return { size: blob.size, blob };
  }
  const info = await FileSystem.getInfoAsync(uri);
  return { size: info.exists ? (info.size ?? 0) : 0 };
}

/** DO-03: images are compressed on the device to at most 2 MB (resize to ≤ 2000 px, then lower quality). */
export async function compressImage(
  page: Page,
): Promise<{ uri: string; base64?: string; size: number; blob?: Blob }> {
  const longest = Math.max(page.width ?? 0, page.height ?? 0);
  const resize =
    longest > 2000
      ? [{ resize: (page.width ?? 0) >= (page.height ?? 0) ? { width: 2000 } : { height: 2000 } }]
      : [];
  for (const quality of [0.8, 0.65, 0.5, 0.35]) {
    const out = await manipulateAsync(page.uri, resize, {
      compress: quality,
      format: SaveFormat.JPEG,
      base64: true,
    });
    const { size, blob } = await sizeOf(out.uri);
    if (size <= MAX_IMAGE_BYTES || quality === 0.35)
      return { uri: out.uri, base64: out.base64, size, blob };
  }
  throw new Error('unreachable');
}

/** Several photos of one document are merged into a single PDF (DO-03). */
export async function photosToPdf(pages: Page[]): Promise<Prepared> {
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  for (const p of pages) {
    const img = await compressImage(p);
    const jpg = await pdf.embedJpg(img.base64 ?? (await (img.blob as Blob).arrayBuffer()));
    const scale = Math.min(1, 595 / jpg.width, 842 / jpg.height);
    const page = pdf.addPage([595, 842]);
    const w = jpg.width * scale;
    const h = jpg.height * scale;
    page.drawImage(jpg, { x: (595 - w) / 2, y: (842 - h) / 2, width: w, height: h });
  }
  const fileName = `document-${Date.now()}.pdf`;
  if (isWeb) {
    const bytes = await pdf.save();
    const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
    return { body: blob, size: blob.size, mimeType: 'application/pdf', fileName };
  }
  const uri = `${FileSystem.cacheDirectory}${fileName}`;
  await FileSystem.writeAsStringAsync(uri, await pdf.saveAsBase64(), {
    encoding: FileSystem.EncodingType.Base64,
  });
  const { size } = await sizeOf(uri);
  return { body: uri, size, mimeType: 'application/pdf', fileName };
}

export async function prepareSinglePhoto(page: Page): Promise<Prepared> {
  const img = await compressImage(page);
  return {
    body: isWeb ? img.blob! : img.uri,
    size: img.size,
    mimeType: 'image/jpeg',
    fileName: `photo-${Date.now()}.jpg`,
  };
}

export async function preparePdf(uri: string, name: string): Promise<Prepared> {
  const { size, blob } = await sizeOf(uri);
  return { body: isWeb ? blob! : uri, size, mimeType: 'application/pdf', fileName: name };
}

export class UploadTooLarge extends Error {}

/** Presigned upload (SE-04): ask the API for a URL, PUT the bytes straight to storage, return the file id. */
export async function uploadPrepared(file: Prepared): Promise<string> {
  if (file.size > MAX_UPLOAD_BYTES) throw new UploadTooLarge();
  const target = await unwrap(
    api.POST('/api/v1/files/upload-url', {
      body: { fileName: file.fileName, mimeType: file.mimeType, sizeBytes: file.size },
      headers: { 'Idempotency-Key': `${file.fileName}-${file.size}` },
    }),
  );
  if (typeof file.body === 'string') {
    const res = await FileSystem.uploadAsync(target.uploadUrl, file.body, {
      httpMethod: 'PUT',
      headers: target.headers,
      uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    });
    if (res.status >= 300) throw new Error(`Upload failed (${res.status})`);
  } else {
    const res = await fetch(target.uploadUrl, {
      method: 'PUT',
      headers: target.headers,
      body: file.body,
    });
    if (!res.ok) throw new Error(`Upload failed (${res.status})`);
  }
  return target.fileId;
}
