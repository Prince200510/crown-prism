import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  evaluateSheetCell,
  exportCrownDocToDocx,
  exportSheetsToXlsx,
  exportSlidesToPptx,
  importDocxInBrowser,
  importXlsxInBrowser,
  inspectPdfPagesInBrowser,
  mergePdfsInBrowser,
  organizePdfInBrowser,
  splitPdfInBrowser,
  verifyApplicationPdfOutput
} from '@crownprism/browser-processing';
import {
  detectFileFormatFromBytes,
  inspectBytes,
  parsePageExpression,
  runBinaryXRay,
  sanitizeSvgContent
} from '@crownprism/file-validation';
import {
  TOOL_REGISTRY,
  getAllToolSlugs,
  searchTools
} from '@crownprism/tool-registry';
import {
  WORKFLOW_TEMPLATES,
  exportWorkflowJson,
  importWorkflowJson,
  runWorkflowInBrowser,
  validateWorkflowChain
} from '@crownprism/workflow-engine';

const FIXTURES_DIR = path.resolve(process.cwd(), 'tests/fixtures/data');

function readFixture(name: string): Uint8Array {
  return new Uint8Array(fs.readFileSync(path.join(FIXTURES_DIR, name)));
}

describe('File validation & binary signature inspection', () => {
  it('detects spoofed extension and flags mismatch', () => {
    const spoofBytes = readFixture('fake_pdf_actually_png.pdf');
    const report = inspectBytes(spoofBytes, 'fake_pdf_actually_png.pdf', 'id-1');
    expect(report.detectedFormat).toBe('png');
    expect(report.extensionMismatch).toBe(true);
    expect(report.warnings.length).toBeGreaterThan(0);
  });

  it('rejects empty files and parses custom page expressions', () => {
    const emptyReport = inspectBytes(new Uint8Array([]), 'empty.pdf', 'id-2');
    expect(emptyReport.isEmpty).toBe(true);
    expect(parsePageExpression('1-3,5,7-8', 10)).toEqual([1, 2, 3, 5, 7, 8]);
    expect(() => parsePageExpression('1-15', 10)).toThrow();
  });

  it('strips malicious script tags and handlers from SVG', () => {
    const dirty = '<svg onload="alert(1)"><script>evil()</script><rect width="10" height="10"/></svg>';
    const clean = sanitizeSvgContent(dirty);
    expect(clean.toLowerCase()).not.toContain('<script');
    expect(clean.toLowerCase()).not.toContain('onload');
  });

  it('runs local Binary X-Ray with SHA-256, magic hex header, entropy, and spoof warnings', async () => {
    const pdfBytes = readFixture('doc_a.pdf');
    const pdfXray = await runBinaryXRay(pdfBytes, 'doc_a.pdf');
    expect(pdfXray.detectedFormat).toBe('pdf');
    expect(pdfXray.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(pdfXray.sha1).toMatch(/^[0-9a-f]{40}$/);
    expect(pdfXray.headerHex.startsWith('25 50 44 46')).toBe(true);
    expect(pdfXray.entropyBits).toBeGreaterThan(0);
    expect(pdfXray.extensionMismatch).toBe(false);

    const spoofBytes = readFixture('fake_pdf_actually_png.pdf');
    const spoofXray = await runBinaryXRay(spoofBytes, 'fake_pdf_actually_png.pdf');
    expect(spoofXray.detectedFormat).toBe('png');
    expect(spoofXray.extensionMismatch).toBe(true);
    expect(spoofXray.flags.some((f) => f.level === 'warning' && f.label === 'Extension Mismatch')).toBe(true);
  });
});

describe('Tool registry integrity', () => {
  it('contains all required SEO slugs and unique IDs', () => {
    const slugs = getAllToolSlugs();
    expect(new Set(slugs).size).toBe(slugs.length);
    const required = [
      'merge-pdf',
      'split-pdf',
      'compress-pdf',
      'pdf-to-word',
      'word-to-pdf',
      'pdf-to-jpg',
      'jpg-to-pdf',
      'edit-pdf',
      'unlock-pdf',
      'protect-pdf',
      'resize-image',
      'compress-image',
      'png-to-jpg',
      'jpg-to-png',
      'webp-to-jpg',
      'remove-background',
      'create-document',
      'edit-document',
      'ocr',
      'application-kit',
      'workflows'
    ];
    for (const slug of required) {
      expect(slugs).toContain(slug);
    }
    expect(searchTools('मर्ज', 'hi').some((t) => t.id === 'merge-pdf')).toBe(true);
    expect(TOOL_REGISTRY.length).toBeGreaterThanOrEqual(30);
  });
});

describe('Browser processing engines (PDF, Office, Kit, Workflow)', () => {
  it('merges 3 PDFs and splits custom ranges locally', async () => {
    const p1 = readFixture('doc_a.pdf');
    const p2 = readFixture('doc_b.pdf');
    const p3 = readFixture('doc_c.pdf');

    const merged = await mergePdfsInBrowser([
      { name: 'doc_a.pdf', bytes: p1 },
      { name: 'doc_b.pdf', bytes: p2 },
      { name: 'doc_c.pdf', bytes: p3 }
    ]);
    expect(detectFileFormatFromBytes(merged.bytes)).toBe('pdf');
    expect(merged.pageCount).toBe(3);

    const split = await splitPdfInBrowser(readFixture('multi_5page.pdf'), 'multi_5page.pdf', {
      mode: 'ranges',
      expression: '1-2,4-5'
    });
    expect(split.pageCount).toBe(4);
    const splitInfo = await inspectPdfPagesInBrowser(split.bytes);
    expect(splitInfo.pageCount).toBe(4);

    const booklet = await organizePdfInBrowser([{ name: 'multi_5page.pdf', bytes: split.bytes }], {
      layoutMode: 'booklet'
    });
    expect(booklet.pageCount).toBe(2);

    const verifyKit = await verifyApplicationPdfOutput(merged.bytes, 'bundle.pdf', {
      format: 'pdf',
      maxBytes: 500 * 1024,
      maxPages: 10
    });
    expect(verifyKit.allPassed).toBe(true);
  });

  it('evaluates formulas and round-trips Crown Sheets XLSX and Crown Slides PPTX', async () => {
    const rows = [
      [{ raw: 'A' }, { raw: '10' }],
      [{ raw: 'B' }, { raw: '20' }],
      [{ raw: 'Total' }, { raw: '=SUM(B1:B2)' }]
    ];
    expect(evaluateSheetCell(rows, '=SUM(B1:B2)')).toBe('30');
    expect(evaluateSheetCell(rows, '=AVERAGE(B1:B2)')).toBe('15');

    const xlsxBytes = await exportSheetsToXlsx([{ name: 'Data', rows }]);
    expect(detectFileFormatFromBytes(xlsxBytes, 'data.xlsx')).toBe('xlsx');
    const reimported = await importXlsxInBrowser(xlsxBytes);
    expect(reimported[0]?.name).toBe('Data');

    const pptxBytes = await exportSlidesToPptx([
      {
        id: 's1',
        title: 'Intro',
        background: '#FFFFFF',
        items: [{ id: 't1', type: 'text', x: 10, y: 10, w: 70, h: 20, text: 'Hello Crown Slides' }]
      }
    ]);
    expect(detectFileFormatFromBytes(pptxBytes, 'deck.pptx')).toBe('pptx');
  });

  it('exports valid DOCX from Crown Docs HTML and reopens it', async () => {
    const docxBytes = await exportCrownDocToDocx({
      title: 'Unit Test Doc',
      html: '<h1>Crown Docs Heading</h1><p>Real generated paragraph.</p>',
      pageSize: 'a4',
      orientation: 'portrait',
      marginMm: 20
    });
    expect(detectFileFormatFromBytes(docxBytes, 'unit.docx')).toBe('docx');
    const reimported = await importDocxInBrowser(docxBytes);
    expect(reimported.html).toContain('Crown Docs Heading');
  });

  it('validates workflows, strips credentials on JSON export, and runs a multi-step PDF chain', async () => {
    const wf = WORKFLOW_TEMPLATES.find((w) => w.id === 'pdf-bundle-split')!;
    expect(validateWorkflowChain(wf, true).valid).toBe(true);

    const wfWithSecret = {
      ...wf,
      steps: wf.steps.map((s) => ({ ...s, config: { ...s.config, userPassword: 'must-not-serialize' } }))
    };
    const jsonText = exportWorkflowJson(wfWithSecret);
    expect(jsonText).not.toContain('must-not-serialize');
    const reimported = importWorkflowJson(jsonText);
    expect(reimported.steps.length).toBe(wf.steps.length);

    const a = readFixture('doc_a.pdf');
    const b = readFixture('doc_b.pdf');
    const c = readFixture('doc_c.pdf');
    const results = await runWorkflowInBrowser(
      wf,
      [
        { name: 'doc_a.pdf', bytes: a, format: 'pdf' },
        { name: 'doc_b.pdf', bytes: b, format: 'pdf' },
        { name: 'doc_c.pdf', bytes: c, format: 'pdf' }
      ],
      { localOnlyMode: true }
    );
    expect(results.every((r) => r.status === 'completed')).toBe(true);
    const finalPdf = results[results.length - 1]?.outputs[0];
    expect(finalPdf).toBeDefined();
    const reopened = await inspectPdfPagesInBrowser(finalPdf!.bytes);
    expect(reopened.pageCount).toBe(2);
  });
});
