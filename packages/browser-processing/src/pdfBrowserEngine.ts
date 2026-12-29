import JSZip from 'jszip';
import QRCode from 'qrcode';
import {
  PDFDocument,
  StandardFonts,
  degrees,
  rgb,
  type PDFFont,
  type PDFPage
} from 'pdf-lib';
import {
  buildOutputFilename,
  detectFileFormatFromBytes,
  parsePageExpression
} from '@crownprism/file-validation';
import type { ProcessingProgress } from '@crownprism/shared-types';

export type PaperSizeKey = 'original' | 'fit' | 'a4' | 'letter' | 'legal' | 'a3' | 'a5';

const PAPER_SIZES_PT: Record<Exclude<PaperSizeKey, 'original' | 'fit'>, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
  legal: [612, 1008],
  a3: [841.89, 1190.55],
  a5: [419.53, 595.28]
};

export interface BrowserPdfOutput {
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
  pageCount?: number;
  warnings: string[];
  metadata?: Record<string, string | number | boolean>;
}

export interface MergePageSpec {
  sourceIndex: number;
  pageIndex: number;
  rotation: number;
  isBlank?: boolean;
}

export interface PdfExistingTextSpan {
  id: string;
  pageIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  originalText: string;
  bold: boolean;
  italic: boolean;
  fontFamily: 'helvetica' | 'times' | 'courier';
  bgColor: string;
}

export interface PdfTextReplacementItem {
  id: string;
  pageIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  originalText: string;
  newText: string;
  fontSize: number;
  color: string;
  bgColor: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  fontFamily?: 'helvetica' | 'times' | 'courier';
}

export interface PdfEditorOverlayItem {
  id: string;
  pageIndex: number;
  type:
    | 'text'
    | 'image'
    | 'signature'
    | 'rect'
    | 'circle'
    | 'line'
    | 'arrow'
    | 'highlight'
    | 'freehand'
    | 'stamp'
    | 'note'
    | 'link'
    | 'qr';
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  opacity?: number;
  color?: string;
  fillColor?: string;
  strokeWidth?: number;
  text?: string;
  fontSize?: number;
  fontFamily?: 'helvetica' | 'times' | 'courier';
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  align?: 'left' | 'center' | 'right';
  imageDataUrl?: string;
  points?: Array<{ x: number; y: number }>;
  url?: string;
}

export interface PdfWatermarkConfig {
  text?: string;
  imageDataUrl?: string;
  opacity: number;
  rotation: number;
  fontSize: number;
  color: string;
}

export interface PdfHeaderFooterConfig {
  headerText?: string;
  footerText?: string;
  addPageNumbers: boolean;
  pageNumberPosition: 'bottom-center' | 'bottom-right' | 'top-right';
  fontSize: number;
}

export interface PdfFormFieldSpec {
  id?: string;
  pageIndex: number;
  type: 'text' | 'checkbox';
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  value?: string | boolean;
}

function parseHexToRgb(hex: string) {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return rgb(0.09, 0.08, 0.15);
  return rgb(((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255);
}

async function dataUrlOrBytesToPngBytes(input: Uint8Array | string): Promise<{ bytes: Uint8Array; isJpg: boolean }> {
  if (typeof input === 'string') {
    const parts = input.split(',');
    const header = parts[0] ?? '';
    const base64 = parts[1] ?? '';
    const raw = atob(base64);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return { bytes, isJpg: header.includes('image/jpeg') || header.includes('image/jpg') };
  }
  const format = detectFileFormatFromBytes(input);
  if (format === 'jpg' || format === 'jpeg') {
    return { bytes: input, isJpg: true };
  }
  if (format === 'png') {
    return { bytes: input, isJpg: false };
  }
  if (typeof document === 'undefined') {
    throw new Error('Image transcoding requires browser canvas support.');
  }
  const blob = new Blob([input.slice().buffer]);
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Unable to decode image in browser.'));
      el.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.drawImage(img, 0, 0);
    const outBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed.'))), 'image/png');
    });
    return { bytes: new Uint8Array(await outBlob.arrayBuffer()), isJpg: false };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function embedImageIntoDoc(doc: PDFDocument, input: Uint8Array | string) {
  const prepared = await dataUrlOrBytesToPngBytes(input);
  return prepared.isJpg ? doc.embedJpg(prepared.bytes) : doc.embedPng(prepared.bytes);
}

function addScaledPageFromSource(
  targetDoc: PDFDocument,
  embeddedPageWidth: number,
  embeddedPageHeight: number,
  paperSize: PaperSizeKey
): { page: PDFPage; scale: number; offsetX: number; offsetY: number } {
  if (paperSize === 'original' || paperSize === 'fit') {
    const page = targetDoc.addPage([embeddedPageWidth, embeddedPageHeight]);
    return { page, scale: 1, offsetX: 0, offsetY: 0 };
  }
  const [pw, ph] = PAPER_SIZES_PT[paperSize];
  const landscape = embeddedPageWidth > embeddedPageHeight;
  const targetW = landscape ? ph : pw;
  const targetH = landscape ? pw : ph;
  const page = targetDoc.addPage([targetW, targetH]);
  const scale = Math.min(targetW / embeddedPageWidth, targetH / embeddedPageHeight);
  const offsetX = (targetW - embeddedPageWidth * scale) / 2;
  const offsetY = (targetH - embeddedPageHeight * scale) / 2;
  return { page, scale, offsetX, offsetY };
}

export async function inspectPdfPagesInBrowser(
  pdfBytes: Uint8Array
): Promise<{ pageCount: number; pages: Array<{ width: number; height: number }> }> {
  const doc = await PDFDocument.load(pdfBytes);
  return {
    pageCount: doc.getPageCount(),
    pages: doc.getPages().map((page) => page.getSize())
  };
}

export async function mergePdfsInBrowser(
  files: Array<{ name: string; bytes: Uint8Array }>,
  options: {
    paperSize?: PaperSizeKey;
    pageSpecs?: MergePageSpec[];
    onProgress?: (p: ProcessingProgress) => void;
  } = {}
): Promise<BrowserPdfOutput> {
  if (files.length === 0) {
    throw new Error('At least one PDF or image file is required to merge.');
  }
  const paperSize = options.paperSize ?? 'original';
  const outputDoc = await PDFDocument.create();
  const warnings: string[] = [];

  const loadedDocs: Array<{ type: 'pdf'; doc: PDFDocument } | { type: 'image'; bytes: Uint8Array }> = [];
  for (let i = 0; i < files.length; i++) {
    const item = files[i];
    if (!item) continue;
    options.onProgress?.({
      stage: 'Loading source files',
      determinate: true,
      current: i + 1,
      total: files.length,
      detail: item.name
    });
    const format = detectFileFormatFromBytes(item.bytes, item.name);
    if (format === 'pdf') {
      const srcDoc = await PDFDocument.load(item.bytes, { ignoreEncryption: false });
      loadedDocs.push({ type: 'pdf', doc: srcDoc });
    } else if (['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif', 'svg'].includes(format)) {
      loadedDocs.push({ type: 'image', bytes: item.bytes });
    } else {
      warnings.push(`Skipped unsupported file "${item.name}" (${format}).`);
    }
  }

  const specs: MergePageSpec[] = options.pageSpecs ?? [];
  if (specs.length === 0) {
    loadedDocs.forEach((src, srcIdx) => {
      if (src.type === 'pdf') {
        const count = src.doc.getPageCount();
        for (let p = 0; p < count; p++) {
          specs.push({ sourceIndex: srcIdx, pageIndex: p, rotation: 0 });
        }
      } else {
        specs.push({ sourceIndex: srcIdx, pageIndex: 0, rotation: 0 });
      }
    });
  }

  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    if (!spec) continue;
    options.onProgress?.({
      stage: 'Assembling merged pages',
      determinate: true,
      current: i + 1,
      total: specs.length
    });
    if (spec.isBlank) {
      const [bw, bh] = paperSize === 'original' || paperSize === 'fit' ? PAPER_SIZES_PT.a4 : PAPER_SIZES_PT[paperSize];
      outputDoc.addPage([bw, bh]);
      continue;
    }
    const source = loadedDocs[spec.sourceIndex];
    if (!source) continue;

    if (source.type === 'pdf') {
      if (paperSize === 'original' || paperSize === 'fit') {
        const [copied] = await outputDoc.copyPages(source.doc, [spec.pageIndex]);
        if (copied) {
          if (spec.rotation !== 0) {
            copied.setRotation(degrees((copied.getRotation().angle + spec.rotation) % 360));
          }
          outputDoc.addPage(copied);
        }
      } else {
        const srcPage = source.doc.getPage(spec.pageIndex);
        const embedded = await outputDoc.embedPage(srcPage);
        const { page, scale, offsetX, offsetY } = addScaledPageFromSource(
          outputDoc,
          embedded.width,
          embedded.height,
          paperSize
        );
        page.drawPage(embedded, {
          x: offsetX,
          y: offsetY,
          xScale: scale,
          yScale: scale
        });
        if (spec.rotation !== 0) {
          page.setRotation(degrees(spec.rotation % 360));
        }
      }
    } else {
      const embeddedImg = await embedImageIntoDoc(outputDoc, source.bytes);
      const { page, scale, offsetX, offsetY } = addScaledPageFromSource(
        outputDoc,
        embeddedImg.width,
        embeddedImg.height,
        paperSize === 'original' ? 'a4' : paperSize
      );
      page.drawImage(embeddedImg, {
        x: offsetX,
        y: offsetY,
        width: embeddedImg.width * scale,
        height: embeddedImg.height * scale
      });
      if (spec.rotation !== 0) {
        page.setRotation(degrees(spec.rotation % 360));
      }
    }
  }

  const outBytes = await outputDoc.save();
  return {
    bytes: outBytes,
    filename: 'crownprism-merged.pdf',
    mimeType: 'application/pdf',
    pageCount: outputDoc.getPageCount(),
    warnings
  };
}

export async function splitPdfInBrowser(
  pdfBytes: Uint8Array,
  filename: string,
  options: {
    mode: 'ranges' | 'every_n' | 'each_page' | 'odd' | 'even' | 'max_size';
    expression?: string;
    everyN?: number;
    maxSizeKb?: number;
    onProgress?: (p: ProcessingProgress) => void;
  }
): Promise<BrowserPdfOutput> {
  const srcDoc = await PDFDocument.load(pdfBytes);
  const totalPages = srcDoc.getPageCount();
  const chunks: Array<{ label: string; pages: number[] }> = [];

  if (options.mode === 'ranges') {
    const rawGroups = (options.expression ?? '1').split(';').map((s) => s.trim()).filter(Boolean);
    if (rawGroups.length === 1) {
      const pages = parsePageExpression(rawGroups[0] ?? '1', totalPages);
      chunks.push({ label: 'extract', pages });
    } else {
      rawGroups.forEach((group, idx) => {
        chunks.push({ label: `part_${idx + 1}`, pages: parsePageExpression(group, totalPages) });
      });
    }
  } else if (options.mode === 'every_n') {
    const step = Math.max(1, Math.floor(options.everyN ?? 1));
    for (let start = 1; start <= totalPages; start += step) {
      const end = Math.min(totalPages, start + step - 1);
      const group: number[] = [];
      for (let p = start; p <= end; p++) group.push(p);
      chunks.push({ label: `pages_${start}-${end}`, pages: group });
    }
  } else if (options.mode === 'each_page') {
    for (let p = 1; p <= totalPages; p++) {
      chunks.push({ label: `page_${p}`, pages: [p] });
    }
  } else if (options.mode === 'odd') {
    const pages: number[] = [];
    for (let p = 1; p <= totalPages; p += 2) pages.push(p);
    chunks.push({ label: 'odd_pages', pages });
  } else if (options.mode === 'even') {
    const pages: number[] = [];
    for (let p = 2; p <= totalPages; p += 2) pages.push(p);
    if (pages.length === 0) throw new Error('This document has no even-numbered pages.');
    chunks.push({ label: 'even_pages', pages });
  } else if (options.mode === 'max_size') {
    const maxBytes = Math.max(50, options.maxSizeKb ?? 500) * 1024;
    let currentPages: number[] = [];
    let partIndex = 1;
    for (let p = 1; p <= totalPages; p++) {
      const candidate = [...currentPages, p];
      const probe = await PDFDocument.create();
      const copied = await probe.copyPages(srcDoc, candidate.map((n) => n - 1));
      copied.forEach((pg) => probe.addPage(pg));
      const size = (await probe.save()).length;
      if (size > maxBytes && currentPages.length > 0) {
        chunks.push({ label: `part_${partIndex++}`, pages: currentPages });
        currentPages = [p];
      } else {
        currentPages = candidate;
      }
    }
    if (currentPages.length > 0) {
      chunks.push({ label: `part_${partIndex}`, pages: currentPages });
    }
  }

  if (chunks.length === 1 && chunks[0]) {
    const single = await PDFDocument.create();
    const copied = await single.copyPages(srcDoc, chunks[0].pages.map((n) => n - 1));
    copied.forEach((pg) => single.addPage(pg));
    const outBytes = await single.save();
    return {
      bytes: outBytes,
      filename: buildOutputFilename(filename, 'pdf', `{name}_${chunks[0].label}`),
      mimeType: 'application/pdf',
      pageCount: single.getPageCount(),
      warnings: []
    };
  }

  const zip = new JSZip();
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    if (!chunk) continue;
    options.onProgress?.({
      stage: 'Generating split PDF parts',
      determinate: true,
      current: i + 1,
      total: chunks.length,
      detail: chunk.label
    });
    const partDoc = await PDFDocument.create();
    const copied = await partDoc.copyPages(srcDoc, chunk.pages.map((n) => n - 1));
    copied.forEach((pg) => partDoc.addPage(pg));
    const partBytes = await partDoc.save();
    zip.file(buildOutputFilename(filename, 'pdf', `{name}_${chunk.label}`), partBytes);
  }

  const zipBytes = await zip.generateAsync({ type: 'uint8array' });
  return {
    bytes: zipBytes,
    filename: buildOutputFilename(filename, 'zip', '{name}_split'),
    mimeType: 'application/zip',
    pageCount: totalPages,
    warnings: [],
    metadata: { partCount: chunks.length }
  };
}

export async function organizePdfInBrowser(
  files: Array<{ name: string; bytes: Uint8Array }>,
  options: {
    pageOrder?: Array<{ pageIndex: number; rotation: number }>;
    layoutMode: 'standard' | 'reverse' | 'nup_2' | 'nup_4' | 'booklet' | 'interleave';
    marginPt?: number;
    cropInsetPt?: number;
    onProgress?: (p: ProcessingProgress) => void;
  }
): Promise<BrowserPdfOutput> {
  const firstFile = files[0];
  if (!firstFile) throw new Error('A PDF file is required.');
  const srcDoc = await PDFDocument.load(firstFile.bytes);
  const total = srcDoc.getPageCount();
  const warnings: string[] = [];

  if (options.layoutMode === 'interleave') {
    const secondFile = files[1];
    if (!secondFile) throw new Error('Interleave mode requires two PDF files (front scan and back scan).');
    const backDoc = await PDFDocument.load(secondFile.bytes);
    const outDoc = await PDFDocument.create();
    const maxLen = Math.max(srcDoc.getPageCount(), backDoc.getPageCount());
    for (let i = 0; i < maxLen; i++) {
      if (i < srcDoc.getPageCount()) {
        const [f] = await outDoc.copyPages(srcDoc, [i]);
        if (f) outDoc.addPage(f);
      }
      if (i < backDoc.getPageCount()) {
        const backIdx = backDoc.getPageCount() - 1 - i;
        const [b] = await outDoc.copyPages(backDoc, [backIdx]);
        if (b) outDoc.addPage(b);
      }
    }
    return {
      bytes: await outDoc.save(),
      filename: buildOutputFilename(firstFile.name, 'pdf', '{name}_interleaved'),
      mimeType: 'application/pdf',
      pageCount: outDoc.getPageCount(),
      warnings
    };
  }

  let sequence = options.pageOrder ?? Array.from({ length: total }, (_, idx) => ({ pageIndex: idx, rotation: 0 }));
  if (options.layoutMode === 'reverse') {
    sequence = [...sequence].reverse();
  }

  const workingDoc = await PDFDocument.create();
  for (const entry of sequence) {
    const [copied] = await workingDoc.copyPages(srcDoc, [entry.pageIndex]);
    if (!copied) continue;
    if (entry.rotation !== 0) {
      copied.setRotation(degrees((copied.getRotation().angle + entry.rotation) % 360));
    }
    const crop = options.cropInsetPt ?? 0;
    if (crop > 0) {
      const { width, height } = copied.getSize();
      if (width > crop * 2 + 20 && height > crop * 2 + 20) {
        copied.setCropBox(crop, crop, width - crop * 2, height - crop * 2);
      }
    }
    const margin = options.marginPt ?? 0;
    if (margin > 0) {
      const { width, height } = copied.getSize();
      copied.setMediaBox(-margin, -margin, width + margin * 2, height + margin * 2);
    }
    workingDoc.addPage(copied);
  }

  if (options.layoutMode === 'nup_2' || options.layoutMode === 'nup_4') {
    const perSheet = options.layoutMode === 'nup_2' ? 2 : 4;
    const cols = 2;
    const rows = perSheet === 2 ? 1 : 2;
    const sheetW = perSheet === 2 ? 841.89 : 595.28;
    const sheetH = perSheet === 2 ? 595.28 : 841.89;
    const nupDoc = await PDFDocument.create();
    const count = workingDoc.getPageCount();
    const embedded = await nupDoc.embedPages(workingDoc.getPages());
    for (let i = 0; i < count; i += perSheet) {
      const sheet = nupDoc.addPage([sheetW, sheetH]);
      const cellW = sheetW / cols;
      const cellH = sheetH / rows;
      for (let slot = 0; slot < perSheet; slot++) {
        const ep = embedded[i + slot];
        if (!ep) continue;
        const col = slot % cols;
        const row = Math.floor(slot / cols);
        const pad = 12;
        const scale = Math.min((cellW - pad * 2) / ep.width, (cellH - pad * 2) / ep.height);
        const x = col * cellW + (cellW - ep.width * scale) / 2;
        const y = sheetH - (row + 1) * cellH + (cellH - ep.height * scale) / 2;
        sheet.drawPage(ep, { x, y, xScale: scale, yScale: scale });
      }
    }
    return {
      bytes: await nupDoc.save(),
      filename: buildOutputFilename(firstFile.name, 'pdf', `{name}_${options.layoutMode}`),
      mimeType: 'application/pdf',
      pageCount: nupDoc.getPageCount(),
      warnings
    };
  }

  if (options.layoutMode === 'booklet') {
    while (workingDoc.getPageCount() % 4 !== 0) {
      workingDoc.addPage(PAPER_SIZES_PT.a4);
      warnings.push('Added blank padding page for booklet signature alignment.');
    }
    const n = workingDoc.getPageCount();
    const bookletDoc = await PDFDocument.create();
    const embedded = await bookletDoc.embedPages(workingDoc.getPages());
    const sheetW = 841.89;
    const sheetH = 595.28;
    const halfW = sheetW / 2;
    for (let s = 0; s < n / 2; s++) {
      const sheet = bookletDoc.addPage([sheetW, sheetH]);
      const leftIdx = s % 2 === 0 ? n - 1 - s : s;
      const rightIdx = s % 2 === 0 ? s : n - 1 - s;
      const leftPage = embedded[leftIdx];
      const rightPage = embedded[rightIdx];
      if (leftPage) {
        const scale = Math.min((halfW - 16) / leftPage.width, (sheetH - 16) / leftPage.height);
        sheet.drawPage(leftPage, {
          x: (halfW - leftPage.width * scale) / 2,
          y: (sheetH - leftPage.height * scale) / 2,
          xScale: scale,
          yScale: scale
        });
      }
      if (rightPage) {
        const scale = Math.min((halfW - 16) / rightPage.width, (sheetH - 16) / rightPage.height);
        sheet.drawPage(rightPage, {
          x: halfW + (halfW - rightPage.width * scale) / 2,
          y: (sheetH - rightPage.height * scale) / 2,
          xScale: scale,
          yScale: scale
        });
      }
    }
    return {
      bytes: await bookletDoc.save(),
      filename: buildOutputFilename(firstFile.name, 'pdf', '{name}_booklet'),
      mimeType: 'application/pdf',
      pageCount: bookletDoc.getPageCount(),
      warnings
    };
  }

  return {
    bytes: await workingDoc.save(),
    filename: buildOutputFilename(firstFile.name, 'pdf', '{name}_organized'),
    mimeType: 'application/pdf',
    pageCount: workingDoc.getPageCount(),
    warnings
  };
}

export async function imagesToPdfInBrowser(
  images: Array<{ name: string; bytes: Uint8Array }>,
  options: {
    paperSize?: PaperSizeKey;
    orientation?: 'auto' | 'portrait' | 'landscape';
    marginPt?: number;
    onProgress?: (p: ProcessingProgress) => void;
  } = {}
): Promise<BrowserPdfOutput> {
  if (images.length === 0) throw new Error('Select at least one image.');
  const doc = await PDFDocument.create();
  const paper = options.paperSize ?? 'a4';
  const orientation = options.orientation ?? 'auto';
  const margin = options.marginPt ?? 24;

  for (let i = 0; i < images.length; i++) {
    const imgFile = images[i];
    if (!imgFile) continue;
    options.onProgress?.({
      stage: 'Embedding images into PDF',
      determinate: true,
      current: i + 1,
      total: images.length,
      detail: imgFile.name
    });
    const embedded = await embedImageIntoDoc(doc, imgFile.bytes);
    if (paper === 'fit' || paper === 'original') {
      const page = doc.addPage([embedded.width + margin * 2, embedded.height + margin * 2]);
      page.drawImage(embedded, { x: margin, y: margin, width: embedded.width, height: embedded.height });
    } else {
      const [baseW, baseH] = PAPER_SIZES_PT[paper];
      const useLandscape =
        orientation === 'landscape' ||
        (orientation === 'auto' && embedded.width > embedded.height);
      const pw = useLandscape ? baseH : baseW;
      const ph = useLandscape ? baseW : baseH;
      const page = doc.addPage([pw, ph]);
      const availW = Math.max(20, pw - margin * 2);
      const availH = Math.max(20, ph - margin * 2);
      const scale = Math.min(availW / embedded.width, availH / embedded.height);
      const drawW = embedded.width * scale;
      const drawH = embedded.height * scale;
      page.drawImage(embedded, {
        x: (pw - drawW) / 2,
        y: (ph - drawH) / 2,
        width: drawW,
        height: drawH
      });
    }
  }

  return {
    bytes: await doc.save(),
    filename: 'crownprism-images.pdf',
    mimeType: 'application/pdf',
    pageCount: doc.getPageCount(),
    warnings: []
  };
}

function selectStandardFont(
  fonts: Record<string, PDFFont>,
  family: 'helvetica' | 'times' | 'courier' = 'helvetica',
  bold = false,
  italic = false
): PDFFont {
  const key = `${family}_${bold ? 'b' : 'n'}_${italic ? 'i' : 'n'}`;
  return fonts[key] ?? fonts.helvetica_n_n!;
}

export async function applyPdfEditsInBrowser(
  pdfBytes: Uint8Array,
  filename: string,
  options: {
    overlays: PdfEditorOverlayItem[];
    textReplacements?: PdfTextReplacementItem[];
    watermark?: PdfWatermarkConfig;
    headerFooter?: PdfHeaderFooterConfig;
    formFields?: PdfFormFieldSpec[];
    flattenForms?: boolean;
  }
): Promise<BrowserPdfOutput> {
  const doc = await PDFDocument.load(pdfBytes);
  const fonts: Record<string, PDFFont> = {
    helvetica_n_n: await doc.embedFont(StandardFonts.Helvetica),
    helvetica_b_n: await doc.embedFont(StandardFonts.HelveticaBold),
    helvetica_n_i: await doc.embedFont(StandardFonts.HelveticaOblique),
    helvetica_b_i: await doc.embedFont(StandardFonts.HelveticaBoldOblique),
    times_n_n: await doc.embedFont(StandardFonts.TimesRoman),
    times_b_n: await doc.embedFont(StandardFonts.TimesRomanBold),
    times_n_i: await doc.embedFont(StandardFonts.TimesRomanItalic),
    times_b_i: await doc.embedFont(StandardFonts.TimesRomanBoldItalic),
    courier_n_n: await doc.embedFont(StandardFonts.Courier),
    courier_b_n: await doc.embedFont(StandardFonts.CourierBold),
    courier_n_i: await doc.embedFont(StandardFonts.CourierOblique),
    courier_b_i: await doc.embedFont(StandardFonts.CourierBoldOblique)
  };
  const pages = doc.getPages();

  for (const rep of options.textReplacements ?? []) {
    const page = pages[rep.pageIndex];
    if (!page) continue;
    const { height: pageHeight } = page.getSize();
    const pad = 2;
    const maskY = pageHeight - (rep.y + rep.height) - pad;
    page.drawRectangle({
      x: Math.max(0, rep.x - pad),
      y: Math.max(0, maskY),
      width: rep.width + pad * 2,
      height: rep.height + pad * 2,
      color: parseHexToRgb(rep.bgColor || '#FFFFFF')
    });
    if (rep.newText.length > 0) {
      const font = selectStandardFont(fonts, rep.fontFamily, Boolean(rep.bold), Boolean(rep.italic));
      const fontSize = Math.max(6, rep.fontSize);
      const baselineY = pageHeight - rep.y - fontSize * 0.88;
      const color = parseHexToRgb(rep.color || '#171526');
      page.drawText(rep.newText, {
        x: rep.x,
        y: baselineY,
        size: fontSize,
        font,
        color
      });
      if (rep.underline) {
        const textWidth = font.widthOfTextAtSize(rep.newText, fontSize);
        page.drawLine({
          start: { x: rep.x, y: baselineY - 2 },
          end: { x: rep.x + textWidth, y: baselineY - 2 },
          thickness: 1,
          color
        });
      }
    }
  }

  for (const item of options.overlays) {
    const page = pages[item.pageIndex];
    if (!page) continue;
    const { height: pageHeight } = page.getSize();
    const pdfY = pageHeight - item.y - item.height;
    const strokeColor = parseHexToRgb(item.color ?? '#171526');
    const fill = item.fillColor ? parseHexToRgb(item.fillColor) : undefined;
    const opacity = item.opacity ?? 1;

    if (item.type === 'text' || item.type === 'stamp' || item.type === 'note' || item.type === 'link') {
      const font = selectStandardFont(fonts, item.fontFamily, Boolean(item.bold), Boolean(item.italic));
      const fontSize = item.fontSize ?? 14;
      if (item.type === 'stamp') {
        page.drawRectangle({
          x: item.x,
          y: pdfY,
          width: item.width,
          height: item.height,
          borderColor: strokeColor,
          borderWidth: 2,
          opacity
        });
      }
      if (item.type === 'note') {
        page.drawRectangle({
          x: item.x,
          y: pdfY,
          width: item.width,
          height: item.height,
          color: rgb(1, 0.96, 0.72),
          borderColor: rgb(0.95, 0.62, 0.04),
          borderWidth: 1,
          opacity: 0.92
        });
      }
      const lines = (item.text ?? '').split('\n');
      const lineGap = fontSize * 1.25;
      lines.forEach((line, lineIdx) => {
        const textW = font.widthOfTextAtSize(line, fontSize);
        let drawX = item.x + (item.type === 'stamp' || item.type === 'note' ? 8 : 0);
        if (item.align === 'center') drawX = item.x + Math.max(0, (item.width - textW) / 2);
        else if (item.align === 'right') drawX = item.x + Math.max(0, item.width - textW);
        const drawY = pageHeight - item.y - fontSize - lineIdx * lineGap;
        page.drawText(line, {
          x: drawX,
          y: drawY,
          size: fontSize,
          font,
          color: strokeColor,
          opacity,
          rotate: item.rotation ? degrees(item.rotation) : undefined
        });
        if (item.underline && line.length > 0) {
          page.drawLine({
            start: { x: drawX, y: drawY - 2 },
            end: { x: drawX + textW, y: drawY - 2 },
            thickness: 1,
            color: strokeColor,
            opacity
          });
        }
      });
    } else if (item.type === 'rect') {
      page.drawRectangle({
        x: item.x,
        y: pdfY,
        width: item.width,
        height: item.height,
        borderColor: strokeColor,
        borderWidth: item.strokeWidth ?? 2,
        color: fill,
        opacity
      });
    } else if (item.type === 'highlight') {
      page.drawRectangle({
        x: item.x,
        y: pdfY,
        width: item.width,
        height: item.height,
        color: parseHexToRgb(item.color ?? '#FDE047'),
        opacity: item.opacity ?? 0.35
      });
    } else if (item.type === 'circle') {
      page.drawEllipse({
        x: item.x + item.width / 2,
        y: pdfY + item.height / 2,
        xScale: item.width / 2,
        yScale: item.height / 2,
        borderColor: strokeColor,
        borderWidth: item.strokeWidth ?? 2,
        color: fill,
        opacity
      });
    } else if (item.type === 'line' || item.type === 'arrow') {
      const startX = item.x;
      const startY = pageHeight - item.y;
      const endX = item.x + item.width;
      const endY = pageHeight - (item.y + item.height);
      const thick = item.strokeWidth ?? 2;
      page.drawLine({
        start: { x: startX, y: startY },
        end: { x: endX, y: endY },
        thickness: thick,
        color: strokeColor,
        opacity
      });
      if (item.type === 'arrow') {
        const angle = Math.atan2(endY - startY, endX - startX);
        const headLen = 10;
        page.drawLine({
          start: { x: endX, y: endY },
          end: {
            x: endX - headLen * Math.cos(angle - Math.PI / 6),
            y: endY - headLen * Math.sin(angle - Math.PI / 6)
          },
          thickness: thick,
          color: strokeColor,
          opacity
        });
        page.drawLine({
          start: { x: endX, y: endY },
          end: {
            x: endX - headLen * Math.cos(angle + Math.PI / 6),
            y: endY - headLen * Math.sin(angle + Math.PI / 6)
          },
          thickness: thick,
          color: strokeColor,
          opacity
        });
      }
    } else if (item.type === 'freehand' && item.points && item.points.length > 1) {
      for (let i = 1; i < item.points.length; i++) {
        const p0 = item.points[i - 1];
        const p1 = item.points[i];
        if (!p0 || !p1) continue;
        page.drawLine({
          start: { x: p0.x, y: pageHeight - p0.y },
          end: { x: p1.x, y: pageHeight - p1.y },
          thickness: item.strokeWidth ?? 2,
          color: strokeColor,
          opacity
        });
      }
    } else if ((item.type === 'image' || item.type === 'signature') && item.imageDataUrl) {
      const embedded = await embedImageIntoDoc(doc, item.imageDataUrl);
      page.drawImage(embedded, {
        x: item.x,
        y: pdfY,
        width: item.width,
        height: item.height,
        opacity,
        rotate: item.rotation ? degrees(item.rotation) : undefined
      });
    } else if (item.type === 'qr' && item.text) {
      const qrDataUrl = await QRCode.toDataURL(item.text, { margin: 1, width: 256 });
      const embedded = await embedImageIntoDoc(doc, qrDataUrl);
      page.drawImage(embedded, {
        x: item.x,
        y: pdfY,
        width: item.width,
        height: item.height,
        opacity
      });
    }
  }

  if (options.watermark && (options.watermark.text || options.watermark.imageDataUrl)) {
    const wm = options.watermark;
    const wmImg = wm.imageDataUrl ? await embedImageIntoDoc(doc, wm.imageDataUrl) : null;
    for (const page of pages) {
      const { width, height } = page.getSize();
      if (wmImg) {
        const w = Math.min(width * 0.45, wmImg.width);
        const h = (w / wmImg.width) * wmImg.height;
        page.drawImage(wmImg, {
          x: (width - w) / 2,
          y: (height - h) / 2,
          width: w,
          height: h,
          opacity: wm.opacity,
          rotate: degrees(wm.rotation)
        });
      } else if (wm.text) {
        page.drawText(wm.text, {
          x: width * 0.2,
          y: height * 0.45,
          size: wm.fontSize,
          font: fonts.helvetica_b_n,
          color: parseHexToRgb(wm.color),
          opacity: wm.opacity,
          rotate: degrees(wm.rotation)
        });
      }
    }
  }

  if (options.headerFooter) {
    const hf = options.headerFooter;
    pages.forEach((page, idx) => {
      const { width, height } = page.getSize();
      if (hf.headerText) {
        page.drawText(hf.headerText, {
          x: 36,
          y: height - 28,
          size: hf.fontSize,
          font: fonts.helvetica_n_n,
          color: rgb(0.35, 0.35, 0.45)
        });
      }
      if (hf.footerText) {
        page.drawText(hf.footerText, {
          x: 36,
          y: 18,
          size: hf.fontSize,
          font: fonts.helvetica_n_n,
          color: rgb(0.35, 0.35, 0.45)
        });
      }
      if (hf.addPageNumbers) {
        const label = `${idx + 1} / ${pages.length}`;
        const x =
          hf.pageNumberPosition === 'bottom-center'
            ? width / 2 - 14
            : width - 72;
        const y = hf.pageNumberPosition === 'top-right' ? height - 28 : 18;
        page.drawText(label, {
          x,
          y,
          size: hf.fontSize,
          font: fonts.helvetica_n_n,
          color: rgb(0.35, 0.35, 0.45)
        });
      }
    });
  }

  if (options.formFields && options.formFields.length > 0) {
    const form = doc.getForm();
    for (const field of options.formFields) {
      const page = pages[field.pageIndex];
      if (!page) continue;
      const { height: pageHeight } = page.getSize();
      const y = pageHeight - field.y - field.height;
      if (field.type === 'text') {
        const tf = form.createTextField(field.name);
        if (typeof field.value === 'string' && field.value) tf.setText(field.value);
        tf.addToPage(page, { x: field.x, y, width: field.width, height: field.height });
      } else {
        const cb = form.createCheckBox(field.name);
        if (field.value === true) cb.check();
        cb.addToPage(page, { x: field.x, y, width: field.width, height: field.height });
      }
    }
    if (options.flattenForms) {
      form.flatten();
    }
  } else if (options.flattenForms) {
    try {
      doc.getForm().flatten();
    } catch {
      void 0;
    }
  }

  return {
    bytes: await doc.save(),
    filename: buildOutputFilename(filename, 'pdf', '{name}_edited'),
    mimeType: 'application/pdf',
    pageCount: doc.getPageCount(),
    warnings: []
  };
}

let pdfjsReady = false;

async function getPdfJs() {
  const pdfjs = await import('pdfjs-dist');
  if (!pdfjsReady && typeof window !== 'undefined') {
    pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
    pdfjsReady = true;
  }
  return pdfjs;
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
}

function sampleEdgeBgColor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
): string {
  try {
    const sx = Math.max(0, Math.min(ctx.canvas.width - 1, Math.round(x)));
    const sy = Math.max(0, Math.min(ctx.canvas.height - 1, Math.round(y)));
    const ex = Math.max(0, Math.min(ctx.canvas.width - 1, Math.round(x + w)));
    const ey = Math.max(0, Math.min(ctx.canvas.height - 1, Math.round(y + h)));
    const pts = [
      [Math.max(0, sx - 2), Math.max(0, sy - 2)],
      [Math.min(ctx.canvas.width - 1, ex + 2), Math.max(0, sy - 2)],
      [Math.max(0, sx - 2), Math.min(ctx.canvas.height - 1, ey + 2)],
      [Math.min(ctx.canvas.width - 1, ex + 2), Math.min(ctx.canvas.height - 1, ey + 2)]
    ];
    let r = 0;
    let g = 0;
    let b = 0;
    for (const [px, py] of pts) {
      const pixel = ctx.getImageData(px ?? 0, py ?? 0, 1, 1).data;
      r += pixel[0] ?? 255;
      g += pixel[1] ?? 255;
      b += pixel[2] ?? 255;
    }
    return rgbToHex(r / pts.length, g / pts.length, b / pts.length);
  } catch {
    return '#FFFFFF';
  }
}

export interface RenderedPageSnapshot {
  pageNumber: number;
  dataUrl: string;
  width: number;
  height: number;
  isBlank: boolean;
  pixelHash: string;
  textSpans?: PdfExistingTextSpan[];
}

export async function renderPdfPagesBatch(
  pdfBytes: Uint8Array,
  pageNumbers: number[],
  scale = 0.45,
  format: 'image/jpeg' | 'image/png' | 'image/webp' = 'image/jpeg',
  quality = 0.85,
  extractTextSpans = false
): Promise<RenderedPageSnapshot[]> {
  const pdfjs = await getPdfJs();
  const loadingTask = pdfjs.getDocument({ data: pdfBytes.slice() });
  const pdf = await loadingTask.promise;
  const results: RenderedPageSnapshot[] = [];

  try {
    for (const pageNum of pageNumbers) {
      if (pageNum < 1 || pageNum > pdf.numPages) continue;
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Canvas 2D context unavailable.');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;

      const sample = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let nonWhite = 0;
      let hashAcc = 0;
      const stride = Math.max(4, Math.floor(sample.length / 4000) * 4);
      for (let i = 0; i < sample.length; i += stride) {
        const r = sample[i] ?? 255;
        const g = sample[i + 1] ?? 255;
        const b = sample[i + 2] ?? 255;
        if (r < 245 || g < 245 || b < 245) nonWhite++;
        hashAcc = ((hashAcc << 5) - hashAcc + ((r >> 4) ^ (g >> 4) ^ (b >> 4))) | 0;
      }

      let textSpans: PdfExistingTextSpan[] | undefined;
      if (extractTextSpans) {
        const baseViewport = page.getViewport({ scale: 1 });
        const content = await page.getTextContent();
        const rawItems: Array<{
          str: string;
          x: number;
          y: number;
          w: number;
          h: number;
          fontSize: number;
          fontName: string;
        }> = [];
        for (const item of content.items) {
          if (!('str' in item) || !item.str.trim()) continue;
          const tx = pdfjs.Util.transform(baseViewport.transform, item.transform);
          const fontSize = Math.max(6, Math.hypot(tx[2] ?? 0, tx[3] ?? 12));
          const x = tx[4] ?? 0;
          const baselineY = tx[5] ?? 0;
          const h = Math.max(fontSize * 1.12, item.height || fontSize);
          const y = Math.max(0, baselineY - fontSize * 0.92);
          const w = Math.max(fontSize * 0.5, item.width || item.str.length * fontSize * 0.55);
          rawItems.push({
            str: item.str,
            x,
            y,
            w,
            h,
            fontSize,
            fontName: item.fontName || ''
          });
        }

        rawItems.sort((a, b) => (Math.abs(a.y - b.y) > 4 ? a.y - b.y : a.x - b.x));
        const merged: PdfExistingTextSpan[] = [];
        for (const cur of rawItems) {
          const prev = merged[merged.length - 1];
          const sameLine =
            prev &&
            Math.abs(prev.y - cur.y) <= Math.max(4, cur.fontSize * 0.45) &&
            Math.abs(prev.fontSize - cur.fontSize) <= 2.5 &&
            cur.x - (prev.x + prev.width) <= cur.fontSize * 1.4 &&
            cur.x >= prev.x - 4;
          if (sameLine && prev) {
            const gap = cur.x - (prev.x + prev.width);
            const spacer = gap > cur.fontSize * 0.18 && !prev.originalText.endsWith(' ') && !cur.str.startsWith(' ') ? ' ' : '';
            prev.originalText += spacer + cur.str;
            prev.width = Math.max(prev.width, cur.x + cur.w - prev.x);
            prev.height = Math.max(prev.height, cur.h);
          } else {
            const lowerFont = cur.fontName.toLowerCase();
            const bgColor = sampleEdgeBgColor(
              ctx,
              cur.x * scale,
              cur.y * scale,
              cur.w * scale,
              cur.h * scale
            );
            merged.push({
              id: `span-${pageNum - 1}-${merged.length}`,
              pageIndex: pageNum - 1,
              x: Number(cur.x.toFixed(1)),
              y: Number(cur.y.toFixed(1)),
              width: Number(cur.w.toFixed(1)),
              height: Number(cur.h.toFixed(1)),
              fontSize: Number(cur.fontSize.toFixed(1)),
              originalText: cur.str,
              bold: lowerFont.includes('bold') || lowerFont.includes('black'),
              italic: lowerFont.includes('italic') || lowerFont.includes('oblique'),
              fontFamily: lowerFont.includes('courier') || lowerFont.includes('mono')
                ? 'courier'
                : lowerFont.includes('times') || lowerFont.includes('serif')
                  ? 'times'
                  : 'helvetica',
              bgColor
            });
          }
        }
        textSpans = merged;
      }

      results.push({
        pageNumber: pageNum,
        dataUrl: canvas.toDataURL(format, quality),
        width: canvas.width,
        height: canvas.height,
        isBlank: nonWhite < 4,
        pixelHash: String(hashAcc),
        textSpans
      });
    }
  } finally {
    await pdf.destroy();
  }

  return results;
}

export async function renderPdfPageToDataUrl(
  pdfBytes: Uint8Array,
  pageNumber: number,
  scale = 1.0,
  format: 'image/jpeg' | 'image/png' | 'image/webp' = 'image/jpeg',
  quality = 0.88,
  extractTextSpans = false
): Promise<RenderedPageSnapshot> {
  const list = await renderPdfPagesBatch(pdfBytes, [pageNumber], scale, format, quality, extractTextSpans);
  const first = list[0];
  if (!first) {
    throw new Error(`Unable to render page ${pageNumber}.`);
  }
  return first;
}

export async function pdfToImagesInBrowser(
  pdfBytes: Uint8Array,
  filename: string,
  options: {
    format: 'jpg' | 'png' | 'webp';
    dpi: number;
    pagesExpression?: string;
    quality: number;
    onProgress?: (p: ProcessingProgress) => void;
  }
): Promise<BrowserPdfOutput> {
  const pdfjs = await getPdfJs();
  const pdf = await pdfjs.getDocument({ data: pdfBytes.slice() }).promise;
  const totalPages = pdf.numPages;
  const selectedPages =
    options.pagesExpression && options.pagesExpression.trim().length > 0
      ? parsePageExpression(options.pagesExpression, totalPages)
      : Array.from({ length: totalPages }, (_, i) => i + 1);

  const mime =
    options.format === 'png'
      ? 'image/png'
      : options.format === 'webp'
        ? 'image/webp'
        : 'image/jpeg';
  const scale = options.dpi / 72;

  try {
    const rendered: Array<{ name: string; bytes: Uint8Array }> = [];
    for (let i = 0; i < selectedPages.length; i++) {
      const pageNum = selectedPages[i] ?? 1;
      options.onProgress?.({
        stage: 'Rendering PDF pages',
        determinate: true,
        current: i + 1,
        total: selectedPages.length,
        detail: `Page ${pageNum} of ${totalPages}`
      });
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable.');
      if (mime === 'image/jpeg') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      await page.render({ canvasContext: ctx, viewport }).promise;
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Image export failed.'))),
          mime,
          options.quality / 100
        );
      });
      rendered.push({
        name: buildOutputFilename(filename, options.format, `{name}_page_${String(pageNum).padStart(3, '0')}`),
        bytes: new Uint8Array(await blob.arrayBuffer())
      });
    }

    if (rendered.length === 1 && rendered[0]) {
      return {
        bytes: rendered[0].bytes,
        filename: rendered[0].name,
        mimeType: mime,
        pageCount: 1,
        warnings: []
      };
    }

    const zip = new JSZip();
    for (const item of rendered) {
      zip.file(item.name, item.bytes);
    }
    return {
      bytes: await zip.generateAsync({ type: 'uint8array' }),
      filename: buildOutputFilename(filename, 'zip', `{name}_${options.format}_pages`),
      mimeType: 'application/zip',
      pageCount: rendered.length,
      warnings: []
    };
  } finally {
    await pdf.destroy();
  }
}

export async function extractPdfTextInBrowser(
  pdfBytes: Uint8Array,
  filename: string,
  format: 'txt' | 'md' | 'html'
): Promise<BrowserPdfOutput> {
  const pdfjs = await getPdfJs();
  const pdf = await pdfjs.getDocument({ data: pdfBytes.slice() }).promise;
  try {
    const pagesText: string[] = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      const text = content.items
        .map((it) => ('str' in it ? it.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      pagesText.push(text);
    }

    let output = '';
    if (format === 'txt') {
      output = pagesText.map((t, i) => `--- Page ${i + 1} ---\n${t}`).join('\n\n');
    } else if (format === 'md') {
      output = pagesText.map((t, i) => `## Page ${i + 1}\n\n${t}`).join('\n\n');
    } else {
      const escapeHtml = (s: string) =>
        s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
      const sections = pagesText
        .map((t, i) => `<section><h2>Page ${i + 1}</h2><p>${escapeHtml(t)}</p></section>`)
        .join('\n');
      output = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(filename)}</title></head><body>${sections}</body></html>`;
    }

    const bytes = new TextEncoder().encode(output);
    const mimeMap = { txt: 'text/plain', md: 'text/markdown', html: 'text/html' };
    return {
      bytes,
      filename: buildOutputFilename(filename, format),
      mimeType: mimeMap[format],
      pageCount: pdf.numPages,
      warnings: pagesText.every((t) => t.length === 0)
        ? ['No selectable text found. This appears to be a scanned PDF — use Crown OCR.']
        : []
    };
  } finally {
    await pdf.destroy();
  }
}
