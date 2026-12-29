import { PDFDocument } from 'pdf-lib';
import {
  detectFileFormatFromBytes,
  formatBytes,
  inspectJpegDimensions,
  inspectPngMetadata
} from '@crownprism/file-validation';
import type {
  ApplicationKitDocumentRule,
  ApplicationKitImageRule,
  ApplicationKitPreset,
  ComplianceCheckItem,
  ComplianceReport
} from '@crownprism/shared-types';

export const APPLICATION_KIT_PRESETS: ApplicationKitPreset[] = [
  {
    id: 'ssc-template',
    name: { en: 'SSC / Central Exam (Editable Template)', hi: 'SSC / केंद्रीय परीक्षा (संपादन योग्य टेम्पलेट)' },
    category: 'Competitive Exam',
    isUserTemplate: true,
    photo: {
      widthPx: 350,
      heightPx: 450,
      minBytes: 20 * 1024,
      maxBytes: 50 * 1024,
      format: 'jpg',
      background: 'white',
      lockAspectRatio: true
    },
    signature: {
      widthPx: 400,
      heightPx: 200,
      minBytes: 10 * 1024,
      maxBytes: 20 * 1024,
      format: 'jpg',
      background: 'white',
      lockAspectRatio: false
    },
    document: {
      maxBytes: 300 * 1024,
      format: 'pdf',
      maxPages: 10
    }
  },
  {
    id: 'upsc-template',
    name: { en: 'UPSC Civil Services (Editable Template)', hi: 'UPSC सिविल सेवा (संपादन योग्य टेम्पलेट)' },
    category: 'Competitive Exam',
    isUserTemplate: true,
    photo: {
      widthPx: 550,
      heightPx: 550,
      minBytes: 20 * 1024,
      maxBytes: 300 * 1024,
      format: 'jpg',
      background: 'white',
      lockAspectRatio: true
    },
    signature: {
      widthPx: 550,
      heightPx: 550,
      minBytes: 20 * 1024,
      maxBytes: 300 * 1024,
      format: 'jpg',
      background: 'white',
      lockAspectRatio: false
    },
    document: {
      maxBytes: 300 * 1024,
      format: 'pdf',
      maxPages: 5
    }
  },
  {
    id: 'banking-ibps-template',
    name: { en: 'Banking / IBPS / Railways (Editable Template)', hi: 'बैंकिंग / IBPS / रेलवे (संपादन योग्य टेम्पलेट)' },
    category: 'Banking & Railways',
    isUserTemplate: true,
    photo: {
      widthPx: 200,
      heightPx: 230,
      minBytes: 20 * 1024,
      maxBytes: 50 * 1024,
      format: 'jpg',
      background: 'white',
      lockAspectRatio: true
    },
    signature: {
      widthPx: 140,
      heightPx: 60,
      minBytes: 10 * 1024,
      maxBytes: 20 * 1024,
      format: 'jpg',
      background: 'white',
      lockAspectRatio: false
    },
    document: {
      maxBytes: 500 * 1024,
      format: 'pdf',
      maxPages: 10
    }
  },
  {
    id: 'university-admission',
    name: { en: 'University Admission & Scholarship', hi: 'विश्वविद्यालय प्रवेश और छात्रवृत्ति' },
    category: 'Academic',
    isUserTemplate: true,
    photo: {
      widthPx: 413,
      heightPx: 531,
      minBytes: 15 * 1024,
      maxBytes: 100 * 1024,
      format: 'jpg',
      background: 'white',
      lockAspectRatio: true
    },
    signature: {
      widthPx: 300,
      heightPx: 120,
      minBytes: 5 * 1024,
      maxBytes: 50 * 1024,
      format: 'png',
      background: 'transparent',
      lockAspectRatio: false
    },
    document: {
      maxBytes: 1024 * 1024,
      format: 'pdf',
      maxPages: 25
    }
  }
];

async function decodeActualImageDimensions(bytes: Uint8Array, format: string): Promise<{ width: number; height: number } | null> {
  if (format === 'png') {
    const m = inspectPngMetadata(bytes);
    if (m) return { width: m.width, height: m.height };
  }
  if (format === 'jpg' || format === 'jpeg') {
    const m = inspectJpegDimensions(bytes);
    if (m) return m;
  }
  if (typeof window !== 'undefined' && typeof createImageBitmap === 'function') {
    const bmp = await createImageBitmap(new Blob([bytes.slice().buffer]));
    const dims = { width: bmp.width, height: bmp.height };
    bmp.close();
    return dims;
  }
  return null;
}

export async function verifyApplicationImageOutput(
  bytes: Uint8Array,
  filename: string,
  itemType: 'photo' | 'signature',
  rule: ApplicationKitImageRule
): Promise<ComplianceReport> {
  const actualFormat = detectFileFormatFromBytes(bytes, filename);
  const dims = await decodeActualImageDimensions(bytes, actualFormat);
  const checks: ComplianceCheckItem[] = [];

  checks.push({
    id: 'format',
    label: 'Actual Binary Format',
    expected: rule.format.toUpperCase(),
    actual: actualFormat.toUpperCase(),
    passed: actualFormat === rule.format
  });

  checks.push({
    id: 'width',
    label: 'Pixel Width',
    expected: `${rule.widthPx} px`,
    actual: dims ? `${dims.width} px` : 'Unreadable',
    passed: dims !== null && dims.width === rule.widthPx
  });

  checks.push({
    id: 'height',
    label: 'Pixel Height',
    expected: `${rule.heightPx} px`,
    actual: dims ? `${dims.height} px` : 'Unreadable',
    passed: dims !== null && dims.height === rule.heightPx
  });

  const expectedRatio = rule.widthPx / rule.heightPx;
  const actualRatio = dims ? dims.width / dims.height : 0;
  checks.push({
    id: 'aspect',
    label: 'Aspect Ratio',
    expected: expectedRatio.toFixed(2),
    actual: dims ? actualRatio.toFixed(2) : 'N/A',
    passed: dims !== null && Math.abs(actualRatio - expectedRatio) < 0.03
  });

  checks.push({
    id: 'size',
    label: 'Exact File Size Range',
    expected: `${formatBytes(rule.minBytes)} – ${formatBytes(rule.maxBytes)}`,
    actual: formatBytes(bytes.length),
    passed: bytes.length >= rule.minBytes && bytes.length <= rule.maxBytes
  });

  return {
    itemType,
    filename,
    allPassed: checks.every((c) => c.passed),
    checks
  };
}

export async function verifyApplicationPdfOutput(
  bytes: Uint8Array,
  filename: string,
  rule: ApplicationKitDocumentRule
): Promise<ComplianceReport> {
  const actualFormat = detectFileFormatFromBytes(bytes, filename);
  let pageCount = 0;
  let readable = false;
  try {
    const doc = await PDFDocument.load(bytes);
    pageCount = doc.getPageCount();
    readable = pageCount > 0;
  } catch {
    readable = false;
  }

  const checks: ComplianceCheckItem[] = [
    {
      id: 'format',
      label: 'Actual Binary Format',
      expected: 'PDF',
      actual: actualFormat.toUpperCase(),
      passed: actualFormat === 'pdf' && readable
    },
    {
      id: 'size',
      label: 'Maximum File Size',
      expected: `<= ${formatBytes(rule.maxBytes)}`,
      actual: formatBytes(bytes.length),
      passed: bytes.length > 0 && bytes.length <= rule.maxBytes
    },
    {
      id: 'pages',
      label: 'Page Count',
      expected: rule.maxPages ? `1 – ${rule.maxPages} pages` : '>= 1 page',
      actual: `${pageCount} pages`,
      passed: pageCount >= 1 && (!rule.maxPages || pageCount <= rule.maxPages)
    }
  ];

  return {
    itemType: 'document',
    filename,
    allPassed: checks.every((c) => c.passed),
    checks
  };
}
