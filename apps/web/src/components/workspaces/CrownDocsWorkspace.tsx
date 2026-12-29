'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Download,
  FileUp,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Printer,
  Redo2,
  Search,
  Subscript as SubIcon,
  Superscript as SupIcon,
  Table as TableIcon,
  Underline as UnderlineIcon,
  Undo2
} from 'lucide-react';
import Color from '@tiptap/extension-color';
import FontFamily from '@tiptap/extension-font-family';
import Highlight from '@tiptap/extension-highlight';
import ImageExt from '@tiptap/extension-image';
import LinkExt from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import Table from '@tiptap/extension-table';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TableRow from '@tiptap/extension-table-row';
import TextAlign from '@tiptap/extension-text-align';
import TextStyle from '@tiptap/extension-text-style';
import Underline from '@tiptap/extension-underline';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {
  exportCrownDocToDocx,
  htmlToMarkdown,
  htmlToRtf,
  importDocxInBrowser
} from '@crownprism/browser-processing';
import type { ToolDefinition } from '@crownprism/shared-types';
import { ProcessingLocationBadge } from '@crownprism/ui';
import { fetchServerJobBytes, postServerJsonJob } from '@/lib/apiClient';
import { triggerBytesDownload } from '@/lib/download';
import { useCrownStore } from '@/lib/store';

const DOC_TEMPLATES: Record<string, { label: string; title: string; html: string }> = {
  blank: {
    label: 'Blank Document',
    title: 'Untitled Document',
    html: '<h1>Untitled Document</h1><p>Start typing here or import an existing DOCX, Markdown, or HTML file.</p>'
  },
  resume: {
    label: 'Professional Resume',
    title: 'Resume',
    html: '<h1>Aarav Sharma</h1><p>Senior Full-Stack Engineer · Bengaluru, India · aarav.example@domain.com</p><h2>Summary</h2><p>Systems-focused engineer building reliable web applications and high-throughput document pipelines.</p><h2>Experience</h2><h3>Lead Software Engineer — Horizon Systems (2022–Present)</h3><ul><li>Architected privacy-first client processing reducing transfer bandwidth by 68%.</li><li>Led TypeScript strict migration across 14 packages.</li></ul><h2>Education</h2><p>B.Tech in Computer Science &amp; Engineering</p>'
  },
  letter: {
    label: 'Formal Letter',
    title: 'Formal Letter',
    html: '<p>Date: December 28, 2026</p><p>To,<br>The Admissions Office</p><h2>Subject: Application Request</h2><p>Dear Sir or Madam,</p><p>I am writing to submit the requested supporting documents for your review. Please let me know if any additional verification is required.</p><p>Sincerely,<br><strong>Applicant Name</strong></p>'
  },
  report: {
    label: 'Executive Report',
    title: 'Quarterly Report',
    html: '<h1>Quarterly Operations Report</h1><h2>1. Executive Overview</h2><p>This report summarizes key performance metrics, delivery milestones, and upcoming engineering priorities.</p><table><tbody><tr><th>Metric</th><th>Q3</th><th>Q4</th></tr><tr><td>Processing Latency (p95)</td><td>410 ms</td><td>265 ms</td></tr><tr><td>Validation Accuracy</td><td>99.4%</td><td>99.9%</td></tr></tbody></table><h2>2. Next Quarter Priorities</h2><ol><li>Expand offline browser engines.</li><li>Complete accessibility audit.</li></ol>'
  },
  invoice: {
    label: 'Invoice',
    title: 'Invoice-2026-001',
    html: '<h1>INVOICE #2026-001</h1><p><strong>Issued By:</strong> Crown Studio Consulting<br><strong>Bill To:</strong> Client Organization</p><table><tbody><tr><th>Description</th><th>Qty</th><th>Rate</th><th>Amount</th></tr><tr><td>Architecture &amp; Implementation</td><td>40 hrs</td><td>$100</td><td>$4,000</td></tr><tr><td>Security Verification</td><td>10 hrs</td><td>$120</td><td>$1,200</td></tr><tr><td><strong>Total Due</strong></td><td></td><td></td><td><strong>$5,200</strong></td></tr></tbody></table>'
  },
  academic: {
    label: 'Academic Paper',
    title: 'Research Paper',
    html: '<h1>Privacy-Preserving Document Processing in WebAssembly</h1><p><em>Department of Computer Science</em></p><h2>Abstract</h2><p>We evaluate client-side execution strategies for PDF manipulation and image compression compared to ephemeral worker isolation.</p><h2>1. Introduction</h2><p>Modern browser runtimes enable complex binary processing with zero network transfer.</p>'
  },
  application: {
    label: 'Application Form',
    title: 'Application Form',
    html: '<h1>General Application Form</h1><table><tbody><tr><th>Full Name</th><td></td></tr><tr><th>Date of Birth</th><td></td></tr><tr><th>Address</th><td></td></tr><tr><th>Qualification</th><td></td></tr></tbody></table><p><strong>Declaration:</strong> I hereby declare that the information provided above is accurate to the best of my knowledge.</p>'
  }
};

const QUICK_SYMBOLS = ['©', '®', '™', '₹', '€', '£', '§', '±', '×', '÷', '≤', '≥', '≠', '≈', '∑', '√', 'π', '∞', '→', '•'];

export function CrownDocsWorkspace({ tool }: { tool: ToolDefinition }) {
  const locale = useCrownStore((s) => s.locale);
  const localOnlyMode = useCrownStore((s) => s.localOnlyMode);
  const stagedFiles = useCrownStore((s) => s.stagedFiles);
  const recordRecentTool = useCrownStore((s) => s.recordRecentTool);

  const [docTitle, setDocTitle] = useState('Untitled Document');
  const [pageSize, setPageSize] = useState<'a4' | 'a3' | 'a5' | 'letter' | 'legal'>('a4');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [marginMm, setMarginMm] = useState(20);
  const [paginated, setPaginated] = useState(true);
  const [headerText, setHeaderText] = useState('');
  const [footerText, setFooterText] = useState('');
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [showFind, setShowFind] = useState(false);
  const [originalImport, setOriginalImport] = useState<{ name: string; bytes: Uint8Array; mime: string } | null>(null);
  const [importWarnings, setImportWarnings] = useState<string[]>([]);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit,
      Underline,
      TextStyle,
      Color,
      FontFamily,
      Highlight.configure({ multicolor: true }),
      Subscript,
      Superscript,
      LinkExt.configure({ openOnClick: false }),
      ImageExt,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      Placeholder.configure({ placeholder: 'Begin writing your document…' })
    ],
    content: DOC_TEMPLATES.blank!.html
  });

  useEffect(() => {
    recordRecentTool(tool.id);
  }, [tool.id, recordRecentTool]);

  const handleImportFile = async (file: File) => {
    if (!editor) return;
    setImportWarnings([]);
    setExportError(null);
    const bytes = new Uint8Array(await file.arrayBuffer());
    setOriginalImport({ name: file.name, bytes, mime: file.type || 'application/octet-stream' });
    setDocTitle(file.name.replace(/\.[^.]+$/, ''));

    const lower = file.name.toLowerCase();
    try {
      if (lower.endsWith('.docx')) {
        const res = await importDocxInBrowser(bytes);
        editor.commands.setContent(res.html || '<p></p>');
        if (res.warnings.length > 0) {
          setImportWarnings(res.warnings);
        }
      } else {
        const txt = new TextDecoder('utf-8').decode(bytes);
        if (lower.endsWith('.html') || lower.endsWith('.htm')) {
          editor.commands.setContent(txt);
        } else {
          const paras = txt
            .split(/\r?\n\r?\n/)
            .map((p) => `<p>${p.replaceAll('<', '&lt;').replaceAll('\n', '<br>')}</p>`)
            .join('');
          editor.commands.setContent(paras || '<p></p>');
        }
      }
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Unable to parse imported document.');
    }
  };

  useEffect(() => {
    const candidate = stagedFiles.find((f) => ['docx', 'html', 'md', 'txt', 'rtf'].includes(f.inspected.detectedFormat));
    if (candidate && editor && !originalImport) {
      void handleImportFile(candidate.file);
    }
  }, [stagedFiles, editor, originalImport]);

  const plainText = editor?.getText() ?? '';
  const wordCount = plainText.trim() ? plainText.trim().split(/\s+/).length : 0;
  const charCount = plainText.length;

  const handleFindReplace = () => {
    if (!editor || !findText) return;
    const html = editor.getHTML();
    editor.commands.setContent(html.split(findText).join(replaceText));
  };

  const handleExport = async (format: 'docx' | 'pdf' | 'odt' | 'html' | 'md' | 'txt' | 'rtf') => {
    if (!editor) return;
    setExportError(null);
    setExportStatus(`Exporting ${format.toUpperCase()}…`);
    const html = editor.getHTML();
    const safeTitle = docTitle.trim() || 'crownprism-document';

    try {
      if (format === 'docx') {
        const bytes = await exportCrownDocToDocx({
          title: safeTitle,
          html,
          pageSize,
          orientation,
          marginMm,
          headerText,
          footerText
        });
        triggerBytesDownload(
          bytes,
          `${safeTitle}.docx`,
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        );
      } else if (format === 'html') {
        const fullHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${safeTitle}</title><style>body{font-family:Inter,system-ui,sans-serif;max-width:820px;margin:40px auto;line-height:1.6;color:#171526}table{border-collapse:collapse;width:100%}th,td{border:1px solid #cbd5e1;padding:6px 10px}</style></head><body>${html}</body></html>`;
        triggerBytesDownload(new TextEncoder().encode(fullHtml), `${safeTitle}.html`, 'text/html');
      } else if (format === 'md') {
        const md = htmlToMarkdown(html);
        triggerBytesDownload(new TextEncoder().encode(md), `${safeTitle}.md`, 'text/markdown');
      } else if (format === 'txt') {
        triggerBytesDownload(new TextEncoder().encode(editor.getText()), `${safeTitle}.txt`, 'text/plain');
      } else if (format === 'rtf') {
        const rtf = htmlToRtf(html);
        triggerBytesDownload(new TextEncoder().encode(rtf), `${safeTitle}.rtf`, 'application/rtf');
      } else if (format === 'pdf' || format === 'odt') {
        if (localOnlyMode) {
          if (format === 'pdf') {
            window.print();
            setExportStatus('Opened browser print-to-PDF (Local-Only Mode).');
            return;
          }
          throw new Error('ODT server export is blocked in Local-Only Mode.');
        }
        const endpoint = format === 'pdf' ? '/api/v1/convert/html-to-pdf' : '/api/v1/convert/html-to-odt';
        const job = await postServerJsonJob(endpoint, {
          title: safeTitle,
          html,
          paper_size: pageSize
        });
        const bytes = await fetchServerJobBytes(job.download_url, job.job_token);
        triggerBytesDownload(bytes, job.filename, job.mime_type);
      }
      setExportStatus(`Exported ${safeTitle}.${format}`);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Export failed.');
      setExportStatus(null);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-4 px-4 py-5 lg:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cf-border)] pb-4">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={docTitle}
            onChange={(e) => setDocTitle(e.target.value)}
            aria-label="Document title"
            className="cf-input px-3 py-1.5 text-base font-bold"
          />
          <select
            defaultValue="blank"
            aria-label="Document template"
            onChange={(e) => {
              const tpl = DOC_TEMPLATES[e.target.value];
              if (tpl && editor) {
                setDocTitle(tpl.title);
                editor.commands.setContent(tpl.html);
              }
            }}
            className="cf-input px-2.5 py-1.5 text-xs"
          >
            {Object.entries(DOC_TEMPLATES).map(([key, tpl]) => (
              <option key={key} value={key}>
                Template: {tpl.label}
              </option>
            ))}
          </select>
          <ProcessingLocationBadge location="browser" locale={locale} compact />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".docx,.html,.htm,.md,.txt,.rtf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImportFile(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="cf-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
          >
            <FileUp className="h-3.5 w-3.5" /> Import DOCX/Text
          </button>
          {originalImport ? (
            <button
              type="button"
              onClick={() => triggerBytesDownload(originalImport.bytes, originalImport.name, originalImport.mime)}
              className="cf-btn-secondary px-2.5 py-1.5 text-xs"
            >
              Keep Original
            </button>
          ) : null}
          <button type="button" onClick={() => handleExport('docx')} className="cf-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-xs">
            <Download className="h-3.5 w-3.5" /> DOCX
          </button>
          <button type="button" onClick={() => handleExport('pdf')} className="cf-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-xs">
            <Download className="h-3.5 w-3.5" /> PDF
          </button>
          {(['odt', 'html', 'md', 'txt', 'rtf'] as const).map((ext) => (
            <button
              key={ext}
              type="button"
              onClick={() => handleExport(ext)}
              className="cf-btn-secondary px-2.5 py-1.5 font-mono text-[11px] uppercase"
            >
              {ext}
            </button>
          ))}
          <button type="button" onClick={() => window.print()} aria-label="Print preview" className="cf-btn-secondary p-1.5">
            <Printer className="h-4 w-4" />
          </button>
        </div>
      </div>

      {importWarnings.length > 0 ? (
        <div className="rounded-[12px] border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-3 text-xs text-[#B45309] dark:text-[#FCD34D]">
          Import notes (original file remains downloadable above): {importWarnings.slice(0, 3).join(' · ')}
        </div>
      ) : null}
      {exportError ? <p className="rounded-[12px] bg-[#EF4444]/10 p-2.5 text-xs text-[#EF4444]">{exportError}</p> : null}
      {exportStatus ? <p className="text-xs text-[#10B981]">{exportStatus}</p> : null}

      <div className="cf-surface flex flex-wrap items-center gap-1 rounded-[14px] p-2">
        <button type="button" onClick={() => editor?.chain().focus().undo().run()} aria-label="Undo" className="rounded-lg p-1.5 hover:bg-[var(--cf-subtle)]">
          <Undo2 className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => editor?.chain().focus().redo().run()} aria-label="Redo" className="rounded-lg p-1.5 hover:bg-[var(--cf-subtle)]">
          <Redo2 className="h-4 w-4" />
        </button>

        <select
          aria-label="Font family"
          onChange={(e) => editor?.chain().focus().setFontFamily(e.target.value).run()}
          className="cf-input mx-1 px-2 py-1 text-xs"
        >
          <option value="Inter, sans-serif">Inter</option>
          <option value="Georgia, serif">Georgia Serif</option>
          <option value="Times New Roman, serif">Times New Roman</option>
          <option value="JetBrains Mono, monospace">JetBrains Mono</option>
        </select>

        <button type="button" onClick={() => editor?.chain().focus().toggleBold().run()} aria-label="Bold" className={`rounded-lg p-1.5 ${editor?.isActive('bold') ? 'bg-[#7C3AED]/15 text-[#7C3AED]' : 'hover:bg-[var(--cf-subtle)]'}`}>
          <Bold className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => editor?.chain().focus().toggleItalic().run()} aria-label="Italic" className={`rounded-lg p-1.5 ${editor?.isActive('italic') ? 'bg-[#7C3AED]/15 text-[#7C3AED]' : 'hover:bg-[var(--cf-subtle)]'}`}>
          <Italic className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => editor?.chain().focus().toggleUnderline().run()} aria-label="Underline" className={`rounded-lg p-1.5 ${editor?.isActive('underline') ? 'bg-[#7C3AED]/15 text-[#7C3AED]' : 'hover:bg-[var(--cf-subtle)]'}`}>
          <UnderlineIcon className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => editor?.chain().focus().toggleHighlight().run()} aria-label="Highlight" className="rounded-lg p-1.5 hover:bg-[var(--cf-subtle)]">
          <Highlighter className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => editor?.chain().focus().toggleSubscript().run()} aria-label="Subscript" className="rounded-lg p-1.5 hover:bg-[var(--cf-subtle)]">
          <SubIcon className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => editor?.chain().focus().toggleSuperscript().run()} aria-label="Superscript" className="rounded-lg p-1.5 hover:bg-[var(--cf-subtle)]">
          <SupIcon className="h-4 w-4" />
        </button>

        <button type="button" onClick={() => editor?.chain().focus().toggleHeading({ level: 1 }).run()} aria-label="Heading 1" className="rounded-lg p-1.5 hover:bg-[var(--cf-subtle)]">
          <Heading1 className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()} aria-label="Heading 2" className="rounded-lg p-1.5 hover:bg-[var(--cf-subtle)]">
          <Heading2 className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()} aria-label="Heading 3" className="rounded-lg p-1.5 hover:bg-[var(--cf-subtle)]">
          <Heading3 className="h-4 w-4" />
        </button>

        <button type="button" onClick={() => editor?.chain().focus().setTextAlign('left').run()} aria-label="Align left" className="rounded-lg p-1.5 hover:bg-[var(--cf-subtle)]">
          <AlignLeft className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => editor?.chain().focus().setTextAlign('center').run()} aria-label="Align center" className="rounded-lg p-1.5 hover:bg-[var(--cf-subtle)]">
          <AlignCenter className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => editor?.chain().focus().setTextAlign('right').run()} aria-label="Align right" className="rounded-lg p-1.5 hover:bg-[var(--cf-subtle)]">
          <AlignRight className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => editor?.chain().focus().setTextAlign('justify').run()} aria-label="Align justify" className="rounded-lg p-1.5 hover:bg-[var(--cf-subtle)]">
          <AlignJustify className="h-4 w-4" />
        </button>

        <button type="button" onClick={() => editor?.chain().focus().toggleBulletList().run()} aria-label="Bullet list" className="rounded-lg p-1.5 hover:bg-[var(--cf-subtle)]">
          <List className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => editor?.chain().focus().toggleOrderedList().run()} aria-label="Numbered list" className="rounded-lg p-1.5 hover:bg-[var(--cf-subtle)]">
          <ListOrdered className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
          aria-label="Insert table"
          className="rounded-lg p-1.5 hover:bg-[var(--cf-subtle)]"
        >
          <TableIcon className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => editor?.chain().focus().mergeCells().run()}
          className="rounded-lg px-2 py-1 text-[11px] hover:bg-[var(--cf-subtle)]"
        >
          Merge Cells
        </button>
        <button
          type="button"
          onClick={() => {
            const url = window.prompt('Enter hyperlink URL (https://...)');
            if (url) editor?.chain().focus().setLink({ href: url }).run();
          }}
          aria-label="Insert link"
          className="rounded-lg p-1.5 hover:bg-[var(--cf-subtle)]"
        >
          <Link2 className="h-4 w-4" />
        </button>
        <input
          ref={imgInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f || !editor) return;
            const reader = new FileReader();
            reader.onload = () => {
              if (typeof reader.result === 'string') {
                editor.chain().focus().setImage({ src: reader.result }).run();
              }
            };
            reader.readAsDataURL(f);
            e.target.value = '';
          }}
        />
        <button type="button" onClick={() => imgInputRef.current?.click()} aria-label="Insert image" className="rounded-lg p-1.5 hover:bg-[var(--cf-subtle)]">
          <ImagePlus className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => setShowFind(!showFind)} aria-label="Find and replace" className="rounded-lg p-1.5 hover:bg-[var(--cf-subtle)]">
          <Search className="h-4 w-4" />
        </button>
      </div>

      {showFind ? (
        <div className="cf-surface flex flex-wrap items-center gap-2 rounded-[12px] p-2.5 text-xs">
          <input value={findText} onChange={(e) => setFindText(e.target.value)} placeholder="Find text…" className="cf-input px-2.5 py-1" />
          <input value={replaceText} onChange={(e) => setReplaceText(e.target.value)} placeholder="Replace with…" className="cf-input px-2.5 py-1" />
          <button type="button" onClick={handleFindReplace} className="cf-btn-primary px-3 py-1 text-xs">
            Replace All
          </button>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-9">
          <div className="flex justify-center rounded-[16px] border border-[var(--cf-border)] bg-[var(--cf-subtle)] p-4 sm:p-8">
            <div
              className={`w-full bg-white text-[#171526] shadow-md transition-all ${
                paginated ? (orientation === 'landscape' ? 'max-w-[980px] min-h-[680px]' : 'max-w-[794px] min-h-[960px]') : 'max-w-full min-h-[620px]'
              }`}
              style={{ padding: `${marginMm * 2}px` }}
            >
              {headerText ? (
                <div className="mb-4 border-b border-slate-200 pb-2 text-xs text-slate-500">{headerText}</div>
              ) : null}
              <EditorContent
                editor={editor}
                className="prose prose-sm max-w-none focus:outline-none [&_.ProseMirror]:min-h-[560px] [&_.ProseMirror]:outline-none [&_.ProseMirror_h1]:text-2xl [&_.ProseMirror_h1]:font-bold [&_.ProseMirror_h1]:mb-3 [&_.ProseMirror_h2]:text-lg [&_.ProseMirror_h2]:font-semibold [&_.ProseMirror_h2]:mt-4 [&_.ProseMirror_h2]:mb-2 [&_.ProseMirror_table]:w-full [&_.ProseMirror_table]:border-collapse [&_.ProseMirror_td]:border [&_.ProseMirror_td]:border-slate-300 [&_.ProseMirror_td]:p-2 [&_.ProseMirror_th]:border [&_.ProseMirror_th]:border-slate-300 [&_.ProseMirror_th]:bg-slate-100 [&_.ProseMirror_th]:p-2 [&_.ProseMirror_ul]:list-disc [&_.ProseMirror_ul]:pl-6 [&_.ProseMirror_ol]:list-decimal [&_.ProseMirror_ol]:pl-6"
              />
              {footerText ? (
                <div className="mt-8 border-t border-slate-200 pt-2 text-xs text-slate-500">{footerText}</div>
              ) : null}
            </div>
          </div>
        </div>

        <div className="space-y-4 lg:col-span-3">
          <div className="cf-surface rounded-[14px] p-4 space-y-3 text-xs">
            <h2 className="font-semibold">Page Setup</h2>
            <label className="block space-y-1">
              <span>Paper Size</span>
              <select value={pageSize} onChange={(e) => setPageSize(e.target.value as typeof pageSize)} className="cf-input w-full px-2.5 py-1.5">
                <option value="a4">A4 (210 × 297 mm)</option>
                <option value="letter">US Letter</option>
                <option value="legal">Legal</option>
                <option value="a3">A3</option>
                <option value="a5">A5</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span>Orientation</span>
              <select value={orientation} onChange={(e) => setOrientation(e.target.value as typeof orientation)} className="cf-input w-full px-2.5 py-1.5">
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span>Margins ({marginMm} mm)</span>
              <input type="range" min={8} max={45} value={marginMm} onChange={(e) => setMarginMm(Number(e.target.value))} className="w-full accent-[#7C3AED]" />
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={paginated} onChange={(e) => setPaginated(e.target.checked)} className="accent-[#7C3AED]" />
              Paginated Page View
            </label>
            <label className="block space-y-1">
              <span>Header</span>
              <input value={headerText} onChange={(e) => setHeaderText(e.target.value)} className="cf-input w-full px-2.5 py-1.5" placeholder="Optional document header" />
            </label>
            <label className="block space-y-1">
              <span>Footer</span>
              <input value={footerText} onChange={(e) => setFooterText(e.target.value)} className="cf-input w-full px-2.5 py-1.5" placeholder="Optional footer / page note" />
            </label>
          </div>

          <div className="cf-surface rounded-[14px] p-4 space-y-2.5 text-xs">
            <h2 className="font-semibold">Symbols & Math</h2>
            <div className="grid grid-cols-5 gap-1">
              {QUICK_SYMBOLS.map((sym) => (
                <button
                  key={sym}
                  type="button"
                  onClick={() => editor?.chain().focus().insertContent(sym).run()}
                  className="rounded border border-[var(--cf-border)] py-1 font-mono hover:border-[#7C3AED]"
                >
                  {sym}
                </button>
              ))}
            </div>
          </div>

          <div className="cf-surface rounded-[14px] p-4 space-y-1 text-xs font-mono cf-tabular">
            <div>Words: <strong>{wordCount}</strong></div>
            <div>Characters: <strong>{charCount}</strong></div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default CrownDocsWorkspace;
