import {
  AlignmentType,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType
} from 'docx';
import ExcelJS from 'exceljs';
import mammoth from 'mammoth';
import PptxGenJS from 'pptxgenjs';

export interface CrownDocExportInput {
  title: string;
  html: string;
  pageSize: 'a4' | 'a3' | 'a5' | 'letter' | 'legal';
  orientation: 'portrait' | 'landscape';
  marginMm: number;
  headerText?: string;
  footerText?: string;
}

export interface SheetCell {
  raw: string;
  bold?: boolean;
  italic?: boolean;
  align?: 'left' | 'center' | 'right';
  bgColor?: string;
  textColor?: string;
}

export interface CrownSheetData {
  name: string;
  rows: SheetCell[][];
}

export interface CrownSlideItem {
  id: string;
  type: 'text' | 'rect' | 'circle' | 'image';
  x: number;
  y: number;
  w: number;
  h: number;
  text?: string;
  fontSize?: number;
  color?: string;
  fillColor?: string;
  bold?: boolean;
  imageDataUrl?: string;
}

export interface CrownSlidePage {
  id: string;
  title: string;
  background: string;
  items: CrownSlideItem[];
}

function parseSimpleHtmlBlocks(html: string): Array<{ tag: string; text: string; rows?: string[][] }> {
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const blocks: Array<{ tag: string; text: string; rows?: string[][] }> = [];
    for (const child of Array.from(doc.body.children)) {
      const tag = child.tagName.toLowerCase();
      if (tag === 'table') {
        const rows: string[][] = [];
        for (const tr of Array.from(child.querySelectorAll('tr'))) {
          rows.push(Array.from(tr.querySelectorAll('th,td')).map((cell) => cell.textContent?.trim() ?? ''));
        }
        blocks.push({ tag: 'table', text: '', rows });
      } else if (tag === 'ul' || tag === 'ol') {
        for (const li of Array.from(child.querySelectorAll('li'))) {
          blocks.push({ tag: tag === 'ol' ? 'oli' : 'uli', text: li.textContent?.trim() ?? '' });
        }
      } else {
        blocks.push({ tag, text: child.textContent?.trim() ?? '' });
      }
    }
    return blocks.length > 0 ? blocks : [{ tag: 'p', text: doc.body.textContent?.trim() ?? '' }];
  }
  const plain = html.replace(/<[^>]+>/g, '\n').split('\n').map((s) => s.trim()).filter(Boolean);
  return plain.map((text) => ({ tag: 'p', text }));
}

export async function exportCrownDocToDocx(input: CrownDocExportInput): Promise<Uint8Array> {
  const blocks = parseSimpleHtmlBlocks(input.html);
  const children: Array<Paragraph | Table> = [];

  for (const block of blocks) {
    if (block.tag === 'table' && block.rows && block.rows.length > 0) {
      const table = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: block.rows.map(
          (row) =>
            new TableRow({
              children: row.map(
                (cellText) =>
                  new TableCell({
                    children: [new Paragraph({ children: [new TextRun(cellText)] })]
                  })
              )
            })
        )
      });
      children.push(table);
    } else if (block.tag === 'h1') {
      children.push(new Paragraph({ text: block.text, heading: HeadingLevel.HEADING_1 }));
    } else if (block.tag === 'h2') {
      children.push(new Paragraph({ text: block.text, heading: HeadingLevel.HEADING_2 }));
    } else if (block.tag === 'h3') {
      children.push(new Paragraph({ text: block.text, heading: HeadingLevel.HEADING_3 }));
    } else if (block.tag === 'uli') {
      children.push(new Paragraph({ text: block.text, bullet: { level: 0 } }));
    } else if (block.tag === 'oli') {
      children.push(new Paragraph({ text: `• ${block.text}` }));
    } else if (block.text.length > 0) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.LEFT,
          children: [new TextRun({ text: block.text, size: 22 })]
        })
      );
    }
  }

  const mmToTwip = (mm: number) => Math.round((mm / 25.4) * 1440);
  const sizeMm: Record<CrownDocExportInput['pageSize'], [number, number]> = {
    a4: [210, 297],
    a3: [297, 420],
    a5: [148, 210],
    letter: [215.9, 279.4],
    legal: [215.9, 355.6]
  };
  const [wMm, hMm] = sizeMm[input.pageSize];
  const widthTwip = mmToTwip(input.orientation === 'landscape' ? hMm : wMm);
  const heightTwip = mmToTwip(input.orientation === 'landscape' ? wMm : hMm);
  const marginTwip = mmToTwip(input.marginMm);

  const doc = new Document({
    title: input.title,
    sections: [
      {
        properties: {
          page: {
            size: { width: widthTwip, height: heightTwip },
            margin: { top: marginTwip, bottom: marginTwip, left: marginTwip, right: marginTwip }
          }
        },
        children
      }
    ]
  });

  const blob = await Packer.toBlob(doc);
  return new Uint8Array(await blob.arrayBuffer());
}

export async function importDocxInBrowser(bytes: Uint8Array): Promise<{ html: string; warnings: string[] }> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const input =
    typeof window === 'undefined' && typeof Buffer !== 'undefined'
      ? ({ buffer: Buffer.from(copy) } as unknown as { arrayBuffer: ArrayBuffer })
      : { arrayBuffer: copy.buffer };
  const result = await mammoth.convertToHtml(input);
  return {
    html: result.value,
    warnings: result.messages.map((m) => m.message)
  };
}

export function htmlToMarkdown(html: string): string {
  const blocks = parseSimpleHtmlBlocks(html);
  const lines: string[] = [];
  for (const b of blocks) {
    if (b.tag === 'h1') lines.push(`# ${b.text}`);
    else if (b.tag === 'h2') lines.push(`## ${b.text}`);
    else if (b.tag === 'h3') lines.push(`### ${b.text}`);
    else if (b.tag === 'uli') lines.push(`- ${b.text}`);
    else if (b.tag === 'oli') lines.push(`1. ${b.text}`);
    else if (b.tag === 'table' && b.rows && b.rows.length > 0) {
      const header = b.rows[0] ?? [];
      lines.push(`| ${header.join(' | ')} |`);
      lines.push(`| ${header.map(() => '---').join(' | ')} |`);
      for (const row of b.rows.slice(1)) {
        lines.push(`| ${row.join(' | ')} |`);
      }
    } else if (b.text) {
      lines.push(b.text);
    }
  }
  return lines.join('\n\n');
}

export function htmlToRtf(html: string): string {
  const blocks = parseSimpleHtmlBlocks(html);
  const escapeRtf = (s: string) =>
    s.replaceAll('\\', '\\\\').replaceAll('{', '\\{').replaceAll('}', '\\}');
  const body = blocks
    .map((b) => {
      if (b.tag === 'h1') return `{\\b\\fs36 ${escapeRtf(b.text)}\\par}`;
      if (b.tag === 'h2') return `{\\b\\fs28 ${escapeRtf(b.text)}\\par}`;
      return `{${escapeRtf(b.text)}\\par}`;
    })
    .join('\n');
  return `{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Arial;}}\\fs22\n${body}\n}`;
}

function colLettersToIndex(letters: string): number {
  let idx = 0;
  for (const ch of letters.toUpperCase()) {
    idx = idx * 26 + (ch.charCodeAt(0) - 64);
  }
  return idx - 1;
}

export function evaluateSheetCell(rows: SheetCell[][], raw: string, depth = 0): string {
  if (!raw.startsWith('=') || depth > 8) return raw;
  const expr = raw.slice(1).trim();

  const resolveRef = (ref: string): number => {
    const match = /^([A-Z]+)(\d+)$/i.exec(ref.trim());
    if (!match) return 0;
    const col = colLettersToIndex(match[1] ?? 'A');
    const row = Number(match[2]) - 1;
    const cell = rows[row]?.[col];
    if (!cell) return 0;
    const val = evaluateSheetCell(rows, cell.raw, depth + 1);
    const num = Number(val);
    return Number.isFinite(num) ? num : 0;
  };

  const expandRange = (rangeStr: string): number[] => {
    const [startRef, endRef] = rangeStr.split(':');
    if (!startRef || !endRef) return [resolveRef(rangeStr)];
    const m1 = /^([A-Z]+)(\d+)$/i.exec(startRef.trim());
    const m2 = /^([A-Z]+)(\d+)$/i.exec(endRef.trim());
    if (!m1 || !m2) return [];
    const c1 = colLettersToIndex(m1[1] ?? 'A');
    const r1 = Number(m1[2]) - 1;
    const c2 = colLettersToIndex(m2[1] ?? 'A');
    const r2 = Number(m2[2]) - 1;
    const nums: number[] = [];
    for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) {
      for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) {
        const cell = rows[r]?.[c];
        if (!cell) continue;
        const val = evaluateSheetCell(rows, cell.raw, depth + 1);
        const n = Number(val);
        if (val.trim() !== '' && Number.isFinite(n)) nums.push(n);
      }
    }
    return nums;
  };

  const fnMatch = /^(SUM|AVERAGE|AVG|MIN|MAX|COUNT)\(([^)]+)\)$/i.exec(expr);
  if (fnMatch) {
    const fn = (fnMatch[1] ?? '').toUpperCase();
    const args = (fnMatch[2] ?? '').split(',').flatMap((part) => expandRange(part.trim()));
    if (args.length === 0) return '0';
    if (fn === 'SUM') return String(Number(args.reduce((a, b) => a + b, 0).toFixed(6)));
    if (fn === 'AVERAGE' || fn === 'AVG') return String(Number((args.reduce((a, b) => a + b, 0) / args.length).toFixed(6)));
    if (fn === 'MIN') return String(Math.min(...args));
    if (fn === 'MAX') return String(Math.max(...args));
    if (fn === 'COUNT') return String(args.length);
  }

  const substituted = expr.replace(/\b([A-Z]+)(\d+)\b/gi, (match) => String(resolveRef(match)));
  if (/^[0-9+\-*/().\s]+$/.test(substituted)) {
    try {
      const result = Function(`"use strict"; return (${substituted});`)() as unknown;
      if (typeof result === 'number' && Number.isFinite(result)) {
        return String(Number(result.toFixed(6)));
      }
    } catch {
      return '#ERR';
    }
  }
  return '#FORMULA';
}

export async function exportSheetsToXlsx(sheets: CrownSheetData[]): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  for (const sheet of sheets) {
    const ws = wb.addWorksheet(sheet.name.slice(0, 31) || 'Sheet1');
    sheet.rows.forEach((row) => {
      const values = row.map((cell) => {
        if (cell.raw.startsWith('=')) {
          const evaluated = evaluateSheetCell(sheet.rows, cell.raw);
          const num = Number(evaluated);
          return { formula: cell.raw.slice(1), result: Number.isFinite(num) ? num : evaluated };
        }
        const num = Number(cell.raw);
        return cell.raw.trim() !== '' && Number.isFinite(num) ? num : cell.raw;
      });
      const addedRow = ws.addRow(values);
      row.forEach((cell, idx) => {
        if (cell.bold || cell.italic) {
          addedRow.getCell(idx + 1).font = { bold: Boolean(cell.bold), italic: Boolean(cell.italic) };
        }
      });
    });
  }
  const buffer = await wb.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

export async function importXlsxInBrowser(bytes: Uint8Array): Promise<CrownSheetData[]> {
  const wb = new ExcelJS.Workbook();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  await wb.xlsx.load(copy.buffer);
  const sheets: CrownSheetData[] = [];
  wb.eachSheet((ws) => {
    const rows: SheetCell[][] = [];
    const maxCols = Math.max(8, ws.columnCount);
    const maxRows = Math.max(15, ws.rowCount);
    for (let r = 1; r <= maxRows; r++) {
      const rowCells: SheetCell[] = [];
      const xlRow = ws.getRow(r);
      for (let c = 1; c <= maxCols; c++) {
        const val = xlRow.getCell(c).value;
        let raw = '';
        if (val !== null && val !== undefined) {
          if (typeof val === 'object' && 'formula' in val && val.formula) {
            raw = `=${val.formula}`;
          } else if (typeof val === 'object' && 'text' in val && typeof val.text === 'string') {
            raw = val.text;
          } else {
            raw = String(val);
          }
        }
        rowCells.push({ raw });
      }
      rows.push(rowCells);
    }
    sheets.push({ name: ws.name, rows });
  });
  return sheets;
}

export function sheetToCsv(sheet: CrownSheetData): string {
  const escapeCsv = (val: string) => {
    if (val.includes(',') || val.includes('"') || val.includes('\n')) {
      return `"${val.replaceAll('"', '""')}"`;
    }
    return val;
  };
  return sheet.rows
    .map((row) => row.map((cell) => escapeCsv(evaluateSheetCell(sheet.rows, cell.raw))).join(','))
    .join('\n');
}

export function csvToSheet(csvText: string, name = 'Imported'): CrownSheetData {
  const lines = csvText.replace(/\r\n/g, '\n').split('\n').filter((l) => l.length > 0);
  const rows: SheetCell[][] = lines.map((line) => {
    const cells: SheetCell[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push({ raw: current });
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push({ raw: current });
    return cells;
  });
  return { name, rows };
}

export function sheetToJson(sheet: CrownSheetData): string {
  const headerRow = sheet.rows[0] ?? [];
  const headers = headerRow.map((c, i) => (c.raw.trim() || `column_${i + 1}`));
  const records = sheet.rows
    .slice(1)
    .filter((r) => r.some((c) => c.raw.trim() !== ''))
    .map((row) => {
      const obj: Record<string, string> = {};
      headers.forEach((h, i) => {
        obj[h] = evaluateSheetCell(sheet.rows, row[i]?.raw ?? '');
      });
      return obj;
    });
  return JSON.stringify(records, null, 2);
}

export function jsonToSheet(jsonText: string, name = 'JSON Data'): CrownSheetData {
  const parsed = JSON.parse(jsonText) as unknown;
  const arr = Array.isArray(parsed) ? parsed : [parsed];
  const keys = Array.from(
    new Set(arr.flatMap((item) => (item && typeof item === 'object' ? Object.keys(item as Record<string, unknown>) : ['value'])))
  );
  const rows: SheetCell[][] = [
    keys.map((k) => ({ raw: k, bold: true })),
    ...arr.map((item) =>
      keys.map((k) => {
        if (item && typeof item === 'object') {
          const val = (item as Record<string, unknown>)[k];
          return { raw: val === undefined || val === null ? '' : String(val) };
        }
        return { raw: String(item ?? '') };
      })
    )
  ];
  return { name, rows };
}

export async function exportSlidesToPptx(
  slides: CrownSlidePage[],
  aspect: '16:9' | '4:3' = '16:9'
): Promise<Uint8Array> {
  const pptx = new PptxGenJS();
  pptx.layout = aspect === '16:9' ? 'LAYOUT_16x9' : 'LAYOUT_4x3';
  const slideW = aspect === '16:9' ? 10 : 10;
  const slideH = aspect === '16:9' ? 5.625 : 7.5;

  for (const page of slides) {
    const slide = pptx.addSlide();
    slide.background = { color: page.background.replace('#', '') };
    for (const item of page.items) {
      const x = (item.x / 100) * slideW;
      const y = (item.y / 100) * slideH;
      const w = (item.w / 100) * slideW;
      const h = (item.h / 100) * slideH;
      if (item.type === 'text') {
        slide.addText(item.text ?? '', {
          x,
          y,
          w,
          h,
          fontSize: item.fontSize ?? 20,
          bold: Boolean(item.bold),
          color: (item.color ?? '#171526').replace('#', '')
        });
      } else if (item.type === 'rect') {
        slide.addShape(pptx.ShapeType.rect, {
          x,
          y,
          w,
          h,
          fill: { color: (item.fillColor ?? '#7C3AED').replace('#', '') }
        });
      } else if (item.type === 'circle') {
        slide.addShape(pptx.ShapeType.ellipse, {
          x,
          y,
          w,
          h,
          fill: { color: (item.fillColor ?? '#A78BFA').replace('#', '') }
        });
      } else if (item.type === 'image' && item.imageDataUrl) {
        slide.addImage({ data: item.imageDataUrl, x, y, w, h });
      }
    }
  }

  const out = (await pptx.write({ outputType: 'uint8array' })) as Uint8Array;
  return out;
}
