import type { FileFormat } from '@crownprism/shared-types';
import {
  detectFileFormatFromBytes,
  extractDeclaredExtension,
  getMimeTypeForFormat,
  inspectGifMetadata,
  inspectJpegDimensions,
  inspectPdfQuickMetadata,
  inspectPngMetadata
} from './signatures';

export interface XRayFlag {
  level: 'safe' | 'info' | 'warning';
  label: string;
  detail: string;
}

export interface BinaryXRayReport {
  filename: string;
  sizeBytes: number;
  declaredExtension: string;
  detectedFormat: FileFormat;
  mimeType: string;
  extensionMismatch: boolean;
  sha256: string;
  sha1: string;
  entropyBits: number;
  headerHex: string;
  headerAscii: string;
  pdfSpecVersion?: string;
  pageCount?: number;
  width?: number;
  height?: number;
  megapixels?: number;
  aspectRatio?: string;
  hasAlpha?: boolean;
  isAnimated?: boolean;
  flags: XRayFlag[];
  technicalProperties: Array<{ key: string; value: string }>;
}

function bytesToHex(buf: ArrayBuffer): string {
  const arr = new Uint8Array(buf);
  let out = '';
  for (let i = 0; i < arr.length; i++) {
    out += (arr[i] ?? 0).toString(16).padStart(2, '0');
  }
  return out;
}

function formatHexPreview(bytes: Uint8Array, limit = 32): { hex: string; ascii: string } {
  const count = Math.min(bytes.length, limit);
  const hexParts: string[] = [];
  let ascii = '';
  for (let i = 0; i < count; i++) {
    const b = bytes[i] ?? 0;
    hexParts.push(b.toString(16).padStart(2, '0').toUpperCase());
    ascii += b >= 32 && b <= 126 ? String.fromCharCode(b) : '.';
  }
  return { hex: hexParts.join(' '), ascii };
}

function computeShannonEntropy(bytes: Uint8Array): number {
  const sampleLen = Math.min(bytes.length, 262_144);
  if (sampleLen === 0) return 0;
  const counts = new Uint32Array(256);
  for (let i = 0; i < sampleLen; i++) {
    counts[bytes[i] ?? 0] = (counts[bytes[i] ?? 0] ?? 0) + 1;
  }
  let entropy = 0;
  for (let i = 0; i < 256; i++) {
    const c = counts[i] ?? 0;
    if (c === 0) continue;
    const p = c / sampleLen;
    entropy -= p * Math.log2(p);
  }
  return Number(entropy.toFixed(3));
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function scanTextSlice(bytes: Uint8Array, maxLen = 524_288): string {
  const decoder = new TextDecoder('latin1');
  if (bytes.length <= maxLen) {
    return decoder.decode(bytes);
  }
  const head = decoder.decode(bytes.subarray(0, maxLen / 2));
  const tail = decoder.decode(bytes.subarray(bytes.length - maxLen / 2));
  return head + '\n' + tail;
}

export async function runBinaryXRay(bytes: Uint8Array, filename: string): Promise<BinaryXRayReport> {
  const declaredExtension = extractDeclaredExtension(filename);
  const detectedFormat = detectFileFormatFromBytes(bytes, filename);
  const mimeType = getMimeTypeForFormat(detectedFormat);
  const normalizedDeclared = declaredExtension === 'jpeg' || declaredExtension === 'jfif' ? 'jpg' : declaredExtension;
  const normalizedDetected = detectedFormat === 'jpeg' || detectedFormat === 'jfif' ? 'jpg' : detectedFormat;
  const extensionMismatch =
    Boolean(declaredExtension) &&
    detectedFormat !== 'unknown' &&
    normalizedDeclared !== normalizedDetected;

  const rawBuf = bytes.slice().buffer;
  const [sha256Buf, sha1Buf] = await Promise.all([
    globalThis.crypto.subtle.digest('SHA-256', rawBuf),
    globalThis.crypto.subtle.digest('SHA-1', rawBuf)
  ]);

  const sha256 = bytesToHex(sha256Buf);
  const sha1 = bytesToHex(sha1Buf);
  const entropyBits = computeShannonEntropy(bytes);
  const { hex: headerHex, ascii: headerAscii } = formatHexPreview(bytes, 32);

  const flags: XRayFlag[] = [];
  const technicalProperties: Array<{ key: string; value: string }> = [
    { key: 'True Signature', value: `${detectedFormat.toUpperCase()} (${mimeType})` },
    { key: 'Shannon Entropy', value: `${entropyBits.toFixed(3)} / 8.000 bits/byte` }
  ];

  if (extensionMismatch) {
    flags.push({
      level: 'warning',
      label: 'Extension Mismatch',
      detail: `Declared .${declaredExtension} but magic header matches ${detectedFormat.toUpperCase()}.`
    });
  } else {
    flags.push({
      level: 'safe',
      label: 'Verified Signature',
      detail: `File binary header matches ${detectedFormat.toUpperCase()} specification.`
    });
  }

  let pdfSpecVersion: string | undefined;
  let pageCount: number | undefined;
  let width: number | undefined;
  let height: number | undefined;
  let megapixels: number | undefined;
  let aspectRatio: string | undefined;
  let hasAlpha: boolean | undefined;
  let isAnimated: boolean | undefined;

  const sampleText = scanTextSlice(bytes);

  if (detectedFormat === 'pdf') {
    const versionMatch = /%PDF-(\d\.\d)/.exec(sampleText.slice(0, 64));
    pdfSpecVersion = versionMatch ? versionMatch[1] : undefined;
    const pdfMeta = inspectPdfQuickMetadata(bytes);
    pageCount = pdfMeta.estimatedPages;

    if (pdfSpecVersion) {
      technicalProperties.push({ key: 'PDF Spec Version', value: `PDF ${pdfSpecVersion}` });
    }
    if (typeof pageCount === 'number') {
      technicalProperties.push({ key: 'Estimated Pages', value: String(pageCount) });
    }
    if (pdfMeta.isEncryptedPdf) {
      flags.push({
        level: 'warning',
        label: 'Encrypted PDF',
        detail: '/Encrypt dictionary detected — credentials required before editing.'
      });
    }
    if (/\/JavaScript\b|\/JS\b/.test(sampleText)) {
      flags.push({
        level: 'warning',
        label: 'Embedded PDF Script',
        detail: 'Document references /JavaScript actions; inspect carefully.'
      });
    }
    if (/\/AcroForm\b/.test(sampleText)) {
      flags.push({
        level: 'info',
        label: 'Interactive Form Fields',
        detail: 'Contains AcroForm definitions that can be filled or flattened.'
      });
    }
    if (/\/ByteRange\b|\/Sig\b/.test(sampleText)) {
      flags.push({
        level: 'info',
        label: 'Digital Signature Marker',
        detail: 'Modifying this PDF will invalidate existing cryptographic signatures.'
      });
    }
    if (/\/EmbeddedFiles\b/.test(sampleText)) {
      flags.push({
        level: 'info',
        label: 'Embedded Attachments',
        detail: 'PDF carries embedded file streams inspectable via Extract Assets.'
      });
    }
  } else if (detectedFormat === 'png') {
    const pngMeta = inspectPngMetadata(bytes);
    if (pngMeta) {
      width = pngMeta.width;
      height = pngMeta.height;
      hasAlpha = pngMeta.hasTransparency;
    }
  } else if (detectedFormat === 'jpg' || detectedFormat === 'jpeg' || detectedFormat === 'jfif') {
    const jpgMeta = inspectJpegDimensions(bytes);
    if (jpgMeta) {
      width = jpgMeta.width;
      height = jpgMeta.height;
    }
    hasAlpha = false;
  } else if (detectedFormat === 'gif') {
    const gifMeta = inspectGifMetadata(bytes);
    if (gifMeta) {
      width = gifMeta.width;
      height = gifMeta.height;
      isAnimated = gifMeta.isAnimated;
    }
  }

  if (width && height) {
    megapixels = Number(((width * height) / 1_000_000).toFixed(2));
    const d = gcd(width, height);
    aspectRatio = `${Math.round(width / d)}:${Math.round(height / d)}`;
    technicalProperties.push({ key: 'Dimensions', value: `${width} × ${height} px (${megapixels} MP)` });
    technicalProperties.push({ key: 'Aspect Ratio', value: aspectRatio });
    if (typeof hasAlpha === 'boolean') {
      technicalProperties.push({ key: 'Alpha Channel', value: hasAlpha ? 'Present (Transparency)' : 'Opaque' });
    }
    if (isAnimated) {
      flags.push({
        level: 'info',
        label: 'Animated Image',
        detail: 'Contains multiple animation frames.'
      });
    }
  }

  if (['jpg', 'jpeg', 'png', 'webp', 'tiff', 'heic', 'heif'].includes(detectedFormat)) {
    const hasExif = sampleText.includes('Exif\0\0');
    const hasXmp = sampleText.includes('http://ns.adobe.com/xap');
    const hasIcc = sampleText.includes('ICC_PROFILE');
    if (hasExif || hasXmp) {
      flags.push({
        level: 'warning',
        label: 'Hidden Metadata Markers',
        detail: `${[hasExif ? 'EXIF' : null, hasXmp ? 'XMP' : null].filter(Boolean).join(' + ')} metadata present — strip via Metadata Cleaner before public sharing.`
      });
    } else {
      flags.push({
        level: 'safe',
        label: 'No EXIF / XMP Header Found',
        detail: 'No common camera EXIF or Adobe XMP metadata blocks detected in file header.'
      });
    }
    if (hasIcc) {
      technicalProperties.push({ key: 'Color Profile', value: 'Embedded ICC Profile' });
    }
  }

  if (['docx', 'xlsx', 'pptx', 'zip'].includes(detectedFormat)) {
    if (sampleText.includes('vbaProject.bin')) {
      flags.push({
        level: 'warning',
        label: 'Macro Payload Marker',
        detail: 'Archive references vbaProject.bin; CrownPrism never executes macros.'
      });
    } else {
      flags.push({
        level: 'safe',
        label: 'Macro-Free Archive',
        detail: 'No VBA macro stream marker detected in scanned headers.'
      });
    }
  }

  return {
    filename,
    sizeBytes: bytes.length,
    declaredExtension,
    detectedFormat,
    mimeType,
    extensionMismatch,
    sha256,
    sha1,
    entropyBits,
    headerHex,
    headerAscii,
    pdfSpecVersion,
    pageCount,
    width,
    height,
    megapixels,
    aspectRatio,
    hasAlpha,
    isAnimated,
    flags,
    technicalProperties
  };
}
