import type { FileFormat, InspectedFile } from '@crownprism/shared-types';
import { getRecommendedToolsForFormat } from './recommendations';
import { sanitizeFilename } from './sanitizer';

const FORMAT_MIME_MAP: Record<FileFormat, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ppt: 'application/vnd.ms-powerpoint',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation',
  txt: 'text/plain',
  rtf: 'application/rtf',
  csv: 'text/csv',
  json: 'application/json',
  html: 'text/html',
  md: 'text/markdown',
  epub: 'application/epub+zip',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
  bmp: 'image/bmp',
  tiff: 'image/tiff',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  jfif: 'image/jpeg',
  psd: 'image/vnd.adobe.photoshop',
  raw: 'application/octet-stream',
  zip: 'application/zip',
  unknown: 'application/octet-stream'
};

const EXTENSION_ALIAS_MAP: Record<string, FileFormat> = {
  pdf: 'pdf',
  docx: 'docx',
  doc: 'doc',
  xlsx: 'xlsx',
  xls: 'xls',
  pptx: 'pptx',
  ppt: 'ppt',
  odt: 'odt',
  ods: 'ods',
  odp: 'odp',
  txt: 'txt',
  rtf: 'rtf',
  csv: 'csv',
  json: 'json',
  html: 'html',
  htm: 'html',
  md: 'md',
  markdown: 'md',
  epub: 'epub',
  jpg: 'jpg',
  jpeg: 'jpg',
  jfif: 'jpg',
  png: 'png',
  webp: 'webp',
  avif: 'avif',
  heic: 'heic',
  heif: 'heif',
  bmp: 'bmp',
  tif: 'tiff',
  tiff: 'tiff',
  gif: 'gif',
  svg: 'svg',
  ico: 'ico',
  psd: 'psd',
  dng: 'raw',
  cr2: 'raw',
  nef: 'raw',
  arw: 'raw',
  zip: 'zip'
};

export function getMimeTypeForFormat(format: FileFormat): string {
  return FORMAT_MIME_MAP[format] ?? 'application/octet-stream';
}

export function extractDeclaredExtension(filename: string): string {
  const parts = filename.toLowerCase().split('.');
  if (parts.length < 2) return '';
  return parts[parts.length - 1] ?? '';
}

function bytesMatch(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  for (let i = 0; i < signature.length; i++) {
    if (bytes[offset + i] !== signature[i]) return false;
  }
  return true;
}

function readAscii(bytes: Uint8Array, start: number, length: number): string {
  const end = Math.min(bytes.length, start + length);
  let out = '';
  for (let i = start; i < end; i++) {
    out += String.fromCharCode(bytes[i] ?? 0);
  }
  return out;
}

function containsAscii(bytes: Uint8Array, needle: string, maxScan = 65536): boolean {
  const limit = Math.min(bytes.length, maxScan);
  const decoder = new TextDecoder('latin1');
  const slice = decoder.decode(bytes.subarray(0, limit));
  return slice.includes(needle);
}

function detectZipBasedFormat(bytes: Uint8Array): FileFormat {
  if (containsAscii(bytes, 'application/epub+zip', 256)) return 'epub';
  if (containsAscii(bytes, 'application/vnd.oasis.opendocument.text', 256)) return 'odt';
  if (containsAscii(bytes, 'application/vnd.oasis.opendocument.spreadsheet', 256)) return 'ods';
  if (containsAscii(bytes, 'application/vnd.oasis.opendocument.presentation', 256)) return 'odp';
  if (containsAscii(bytes, 'word/', 131072)) return 'docx';
  if (containsAscii(bytes, 'xl/', 131072)) return 'xlsx';
  if (containsAscii(bytes, 'ppt/', 131072)) return 'pptx';
  return 'zip';
}

function detectIsoBmffFormat(bytes: Uint8Array): FileFormat {
  if (bytes.length < 16) return 'unknown';
  const boxType = readAscii(bytes, 4, 4);
  if (boxType !== 'ftyp') return 'unknown';
  const majorBrand = readAscii(bytes, 8, 4).toLowerCase();
  const compatWindow = readAscii(bytes, 12, Math.min(48, bytes.length - 12)).toLowerCase();
  const allBrands = `${majorBrand} ${compatWindow}`;
  if (allBrands.includes('avif') || allBrands.includes('avis')) return 'avif';
  if (allBrands.includes('heic') || allBrands.includes('heix') || allBrands.includes('hevc')) return 'heic';
  if (allBrands.includes('mif1') || allBrands.includes('msf1') || allBrands.includes('heif')) return 'heif';
  return 'unknown';
}

function isLikelyText(bytes: Uint8Array): boolean {
  const sampleSize = Math.min(bytes.length, 4096);
  if (sampleSize === 0) return false;
  let controlCount = 0;
  for (let i = 0; i < sampleSize; i++) {
    const b = bytes[i] ?? 0;
    if (b === 0) return false;
    if (b < 7 || (b > 13 && b < 32 && b !== 27)) {
      controlCount++;
    }
  }
  return controlCount / sampleSize < 0.05;
}

function detectTextFormat(bytes: Uint8Array, declaredExt: string): FileFormat {
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, 8192)).trimStart();
  const lower = text.toLowerCase();
  if (lower.startsWith('{\\rtf')) return 'rtf';
  if (lower.includes('<svg') && (lower.startsWith('<svg') || lower.startsWith('<?xml') || lower.includes('xmlns="http://www.w3.org/2000/svg"'))) {
    return 'svg';
  }
  if (lower.startsWith('<!doctype html') || lower.startsWith('<html') || (lower.includes('<body') && lower.includes('</html>'))) {
    return 'html';
  }
  if ((text.startsWith('{') || text.startsWith('[')) && declaredExt === 'json') {
    try {
      JSON.parse(new TextDecoder('utf-8').decode(bytes));
      return 'json';
    } catch {
      return 'txt';
    }
  }
  if (declaredExt === 'csv') return 'csv';
  if (declaredExt === 'md' || declaredExt === 'markdown') return 'md';
  if (declaredExt === 'html' || declaredExt === 'htm') return 'html';
  if (declaredExt === 'svg' && lower.includes('<svg')) return 'svg';
  if (text.startsWith('{') || text.startsWith('[')) {
    try {
      JSON.parse(new TextDecoder('utf-8').decode(bytes));
      return 'json';
    } catch {
      return 'txt';
    }
  }
  return 'txt';
}

export function detectFileFormatFromBytes(bytes: Uint8Array, filename = ''): FileFormat {
  if (bytes.length === 0) return 'unknown';

  const declaredExt = extractDeclaredExtension(filename);

  const pdfHeaderSearch = readAscii(bytes, 0, Math.min(1024, bytes.length));
  if (pdfHeaderSearch.includes('%PDF-')) return 'pdf';

  if (bytesMatch(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (bytesMatch(bytes, [0xff, 0xd8, 0xff])) return 'jpg';
  if (bytesMatch(bytes, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) || bytesMatch(bytes, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61])) return 'gif';
  if (bytesMatch(bytes, [0x52, 0x49, 0x46, 0x46]) && readAscii(bytes, 8, 4) === 'WEBP') return 'webp';
  if (bytesMatch(bytes, [0x42, 0x4d])) return 'bmp';
  if (bytesMatch(bytes, [0x49, 0x49, 0x2a, 0x00]) || bytesMatch(bytes, [0x4d, 0x4d, 0x00, 0x2a])) return 'tiff';
  if (bytesMatch(bytes, [0x00, 0x00, 0x01, 0x00])) return 'ico';
  if (bytesMatch(bytes, [0x38, 0x42, 0x50, 0x53])) return 'psd';

  const isoFormat = detectIsoBmffFormat(bytes);
  if (isoFormat !== 'unknown') return isoFormat;

  if (bytesMatch(bytes, [0x50, 0x4b, 0x03, 0x04]) || bytesMatch(bytes, [0x50, 0x4b, 0x05, 0x06])) {
    return detectZipBasedFormat(bytes);
  }

  if (bytesMatch(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    if (declaredExt === 'xls') return 'xls';
    if (declaredExt === 'ppt') return 'ppt';
    return 'doc';
  }

  if (isLikelyText(bytes)) {
    return detectTextFormat(bytes, declaredExt);
  }

  return 'unknown';
}

export function inspectPngMetadata(bytes: Uint8Array): { width: number; height: number; hasTransparency: boolean } | null {
  if (bytes.length < 26 || !bytesMatch(bytes, [0x89, 0x50, 0x4e, 0x47])) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  const colorType = bytes[25] ?? 2;
  let hasTransparency = colorType === 4 || colorType === 6;
  if (!hasTransparency && containsAscii(bytes, 'tRNS', Math.min(bytes.length, 4096))) {
    hasTransparency = true;
  }
  return { width, height, hasTransparency };
}

export function inspectGifMetadata(bytes: Uint8Array): { width: number; height: number; isAnimated: boolean } | null {
  if (bytes.length < 14) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint16(6, true);
  const height = view.getUint16(8, true);
  let frameCount = 0;
  for (let i = 10; i < bytes.length - 2; i++) {
    if (bytes[i] === 0x21 && bytes[i + 1] === 0xf9) {
      frameCount++;
      if (frameCount > 1) break;
    }
  }
  return { width, height, isAnimated: frameCount > 1 };
}

export function inspectJpegDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 8 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset++;
      continue;
    }
    const marker = bytes[offset + 1] ?? 0;
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      offset += 2;
      continue;
    }
    const length = ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0);
    if (length < 2) break;
    if (
      marker === 0xc0 ||
      marker === 0xc1 ||
      marker === 0xc2 ||
      marker === 0xc3 ||
      marker === 0xc5 ||
      marker === 0xc6 ||
      marker === 0xc7 ||
      marker === 0xc9 ||
      marker === 0xca ||
      marker === 0xcb
    ) {
      if (offset + 9 <= bytes.length) {
        const height = ((bytes[offset + 5] ?? 0) << 8) | (bytes[offset + 6] ?? 0);
        const width = ((bytes[offset + 7] ?? 0) << 8) | (bytes[offset + 8] ?? 0);
        return { width, height };
      }
      break;
    }
    offset += 2 + length;
  }
  return null;
}

export function inspectPdfQuickMetadata(bytes: Uint8Array): { isEncryptedPdf: boolean; estimatedPages?: number } {
  const sampleStart = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 65536)));
  const tailStart = Math.max(0, bytes.length - 65536);
  const sampleEnd = new TextDecoder('latin1').decode(bytes.subarray(tailStart));
  const combined = `${sampleStart}\n${sampleEnd}`;
  const isEncryptedPdf = /\/Encrypt\b/.test(combined);
  const pageMatches = combined.match(/\/Type\s*\/Page\b(?!s)/g);
  const countMatches = [...combined.matchAll(/\/Count\s+(\d+)/g)].map((m) => Number(m[1]));
  const maxCount = countMatches.length > 0 ? Math.max(...countMatches) : undefined;
  const estimatedPages = maxCount && maxCount > 0 ? maxCount : pageMatches?.length;
  return { isEncryptedPdf, estimatedPages };
}

export function inspectBytes(
  bytes: Uint8Array,
  filename: string,
  id: string
): InspectedFile {
  const sanitizedName = sanitizeFilename(filename);
  const declaredExtension = extractDeclaredExtension(filename);
  const isEmpty = bytes.length === 0;
  const detectedFormat = detectFileFormatFromBytes(bytes, filename);
  const expectedFormatFromExt = EXTENSION_ALIAS_MAP[declaredExtension];
  const normalizedDetected = detectedFormat === 'jpeg' || detectedFormat === 'jfif' ? 'jpg' : detectedFormat;
  const extensionMismatch =
    !isEmpty &&
    declaredExtension.length > 0 &&
    expectedFormatFromExt !== undefined &&
    detectedFormat !== 'unknown' &&
    expectedFormatFromExt !== normalizedDetected;

  const warnings: string[] = [];
  if (isEmpty) {
    warnings.push('File is empty (0 bytes) and cannot be processed.');
  }
  if (extensionMismatch) {
    warnings.push(
      `File extension ".${declaredExtension}" does not match its actual binary signature (${detectedFormat.toUpperCase()}).`
    );
  }
  if (!isEmpty && detectedFormat === 'unknown') {
    warnings.push('Unrecognized or unsupported binary file signature.');
  }

  let width: number | undefined;
  let height: number | undefined;
  let hasTransparency: boolean | undefined;
  let isAnimated: boolean | undefined;
  let isEncryptedPdf: boolean | undefined;
  let pageCount: number | undefined;

  if (detectedFormat === 'png') {
    const meta = inspectPngMetadata(bytes);
    if (meta) {
      width = meta.width;
      height = meta.height;
      hasTransparency = meta.hasTransparency;
    }
  } else if (detectedFormat === 'gif') {
    const meta = inspectGifMetadata(bytes);
    if (meta) {
      width = meta.width;
      height = meta.height;
      isAnimated = meta.isAnimated;
      hasTransparency = true;
    }
  } else if (detectedFormat === 'jpg') {
    const meta = inspectJpegDimensions(bytes);
    if (meta) {
      width = meta.width;
      height = meta.height;
    }
    hasTransparency = false;
  } else if (detectedFormat === 'pdf') {
    const pdfMeta = inspectPdfQuickMetadata(bytes);
    isEncryptedPdf = pdfMeta.isEncryptedPdf;
    pageCount = pdfMeta.estimatedPages;
    if (isEncryptedPdf) {
      warnings.push('PDF is password-protected. Use Unlock PDF with the authorized password.');
    }
  }

  return {
    id,
    name: filename,
    sanitizedName,
    size: bytes.length,
    detectedFormat,
    declaredExtension,
    extensionMismatch,
    mimeType: getMimeTypeForFormat(detectedFormat),
    isEmpty,
    isEncryptedPdf,
    pageCount,
    width,
    height,
    hasTransparency,
    isAnimated,
    warnings,
    recommendedToolIds: getRecommendedToolsForFormat(detectedFormat, Boolean(isEncryptedPdf))
  };
}

export async function inspectBrowserFile(file: File, id?: string): Promise<InspectedFile> {
  const maxHead = Math.min(file.size, 262144);
  const headBuffer = await file.slice(0, maxHead).arrayBuffer();
  let combinedBytes: Uint8Array;
  if (file.size > maxHead) {
    const tailSize = Math.min(65536, file.size - maxHead);
    const tailBuffer = await file.slice(file.size - tailSize, file.size).arrayBuffer();
    combinedBytes = new Uint8Array(headBuffer.byteLength + tailBuffer.byteLength);
    combinedBytes.set(new Uint8Array(headBuffer), 0);
    combinedBytes.set(new Uint8Array(tailBuffer), headBuffer.byteLength);
  } else {
    combinedBytes = new Uint8Array(headBuffer);
  }

  const result = inspectBytes(combinedBytes, file.name, id ?? crypto.randomUUID());
  result.size = file.size;
  return result;
}
