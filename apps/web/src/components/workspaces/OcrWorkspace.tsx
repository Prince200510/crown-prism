'use client';

import React, { useEffect, useState } from 'react';
import { Download, FileSearch, Play } from 'lucide-react';
import {
  exportCrownDocToDocx,
  inspectPdfPagesInBrowser,
  renderPdfPagesBatch,
  runBrowserOcr
} from '@crownprism/browser-processing';
import type { ProcessingProgress, ToolDefinition } from '@crownprism/shared-types';
import { HonestProgressBar, ProcessingLocationBadge } from '@crownprism/ui';
import { UniversalDropzone } from '@/components/UniversalDropzone';
import { fetchServerJobBytes, postServerFormJob, postServerRawJson } from '@/lib/apiClient';
import { triggerBytesDownload } from '@/lib/download';
import { useCrownStore, type WorkspaceFileEntry } from '@/lib/store';

const OCR_LANGUAGES = [
  { code: 'eng', label: 'English' },
  { code: 'hin', label: 'Hindi (हिन्दी)' },
  { code: 'eng+hin', label: 'English + Hindi' },
  { code: 'mar', label: 'Marathi (मराठी)' },
  { code: 'guj', label: 'Gujarati (ગુજરાતી)' },
  { code: 'ben', label: 'Bengali (বাংলা)' },
  { code: 'tam', label: 'Tamil (தமிழ்)' },
  { code: 'tel', label: 'Telugu (తెలుగు)' },
  { code: 'kan', label: 'Kannada (ಕನ್ನಡ)' },
  { code: 'mal', label: 'Malayalam (മലയാളം)' },
  { code: 'pan', label: 'Punjabi (ਪੰਜਾਬੀ)' }
];

export function OcrWorkspace({ tool }: { tool: ToolDefinition }) {
  const locale = useCrownStore((s) => s.locale);
  const localOnlyMode = useCrownStore((s) => s.localOnlyMode);
  const stagedFiles = useCrownStore((s) => s.stagedFiles);
  const recordRecentTool = useCrownStore((s) => s.recordRecentTool);

  const [entry, setEntry] = useState<WorkspaceFileEntry | null>(() =>
    stagedFiles.find((f) => tool.inputFormats.includes(f.inspected.detectedFormat)) ?? null
  );
  const [language, setLanguage] = useState('eng');
  const [engineMode, setEngineMode] = useState<'browser' | 'server'>('browser');
  const [recognizedText, setRecognizedText] = useState('');
  const [confidence, setConfidence] = useState<number | null>(null);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<ProcessingProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    recordRecentTool(tool.id);
  }, [tool.id, recordRecentTool]);

  const effectiveEngine = localOnlyMode ? 'browser' : engineMode;

  const handleRunOcr = async () => {
    if (!entry) return;
    setProcessing(true);
    setError(null);
    setRecognizedText('');
    setConfidence(null);

    try {
      if (effectiveEngine === 'browser') {
        const raw = new Uint8Array(await entry.file.arrayBuffer());
        if (entry.inspected.detectedFormat === 'pdf') {
          const info = await inspectPdfPagesInBrowser(raw);
          const count = Math.min(info.pageCount, 20);
          setProgress({ stage: `Rendering ${count} PDF page(s) for local OCR`, determinate: false });
          const renderedPages = await renderPdfPagesBatch(
            raw,
            Array.from({ length: count }, (_, i) => i + 1),
            1.8,
            'image/png',
            0.9
          );
          const texts: string[] = [];
          const confs: number[] = [];
          for (let i = 0; i < renderedPages.length; i++) {
            const snap = renderedPages[i];
            if (!snap) continue;
            setProgress({
              stage: `Recognizing page ${i + 1} of ${renderedPages.length}`,
              determinate: true,
              current: i + 1,
              total: renderedPages.length
            });
            const pageRes = await runBrowserOcr(snap.dataUrl, language);
            texts.push(`--- Page ${i + 1} ---\n${pageRes.text}`);
            confs.push(pageRes.confidence);
          }
          setRecognizedText(texts.join('\n\n'));
          setConfidence(confs.length > 0 ? Math.round(confs.reduce((a, b) => a + b, 0) / confs.length) : 0);
        } else {
          const res = await runBrowserOcr(raw, language, (p) => setProgress(p));
          setRecognizedText(res.text);
          setConfidence(res.confidence);
        }
      } else {
        setProgress({ stage: 'Running server OCR recognition', determinate: false });
        const fd = new FormData();
        fd.append('file', entry.file);
        fd.append('language', language);
        const res = await postServerRawJson<{ text: string; average_confidence: number }>('/api/v1/ocr/extract', fd);
        setRecognizedText(res.text);
        setConfidence(res.average_confidence);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OCR failed.');
    } finally {
      setProcessing(false);
      setProgress(null);
    }
  };

  const handleExportTxt = () => {
    triggerBytesDownload(new TextEncoder().encode(recognizedText), 'crownprism-ocr.txt', 'text/plain');
  };

  const handleExportDocx = async () => {
    const html = recognizedText
      .split(/\n+/)
      .map((line) => `<p>${line.replaceAll('<', '&lt;')}</p>`)
      .join('');
    const bytes = await exportCrownDocToDocx({
      title: 'OCR Extracted Document',
      html,
      pageSize: 'a4',
      orientation: 'portrait',
      marginMm: 20
    });
    triggerBytesDownload(
      bytes,
      'crownprism-ocr.docx',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
  };

  const handleExportSearchablePdf = async () => {
    if (!entry) return;
    if (localOnlyMode) {
      setError('Searchable PDF layer synthesis runs on the server worker. Disable Local-Only Mode to generate Searchable PDF.');
      return;
    }
    setProcessing(true);
    setProgress({ stage: 'Building Searchable PDF with invisible text layer', determinate: false });
    try {
      const fd = new FormData();
      fd.append('file', entry.file);
      fd.append('language', language);
      const job = await postServerFormJob('/api/v1/ocr/searchable-pdf', fd);
      const bytes = await fetchServerJobBytes(job.download_url, job.job_token);
      triggerBytesDownload(bytes, job.filename, job.mime_type);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Searchable PDF export failed.');
    } finally {
      setProcessing(false);
      setProgress(null);
    }
  };

  return (
    <div className="mx-auto max-w-[1320px] space-y-6 px-4 py-6 lg:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cf-border)] pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{tool.title[locale]}</h1>
          <p className="mt-1 text-sm text-[var(--cf-text-secondary)]">{tool.description[locale]}</p>
        </div>
        <ProcessingLocationBadge location={effectiveEngine} locale={locale} />
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <UniversalDropzone
            locale={locale}
            accept=".pdf,.jpg,.jpeg,.png,.webp,.bmp,.tiff"
            multiple={false}
            compact={Boolean(entry)}
            onFilesInspected={(entries) => setEntry(entries[0] ?? null)}
          />

          <div className="cf-surface rounded-[16px] p-5 space-y-3 text-xs">
            <label className="block space-y-1">
              <span className="font-medium">Document Language</span>
              <select value={language} onChange={(e) => setLanguage(e.target.value)} className="cf-input w-full px-3 py-2">
                {OCR_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>{l.label}</option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="font-medium">OCR Engine</span>
              <select value={effectiveEngine} disabled={localOnlyMode} onChange={(e) => setEngineMode(e.target.value as 'browser' | 'server')} className="cf-input w-full px-3 py-2">
                <option value="browser">Browser WASM (Tesseract.js — 10 Indian languages + English)</option>
                <option value="server">Server Worker (RapidOCR / Tesseract — Multi-page PDF & Searchable PDF)</option>
              </select>
            </label>

            <button
              type="button"
              disabled={!entry || processing}
              onClick={handleRunOcr}
              className="cf-btn-primary inline-flex w-full items-center justify-center gap-2 py-2.5 text-sm"
            >
              <Play className="h-4 w-4" /> Run OCR Recognition
            </button>

            <button
              type="button"
              disabled={!entry || processing || localOnlyMode}
              onClick={handleExportSearchablePdf}
              className="cf-btn-secondary inline-flex w-full items-center justify-center gap-2 py-2 text-xs"
            >
              <FileSearch className="h-4 w-4" /> Generate Searchable PDF
            </button>
          </div>

          {processing && progress ? <HonestProgressBar progress={progress} /> : null}
          {error ? <p className="rounded-[12px] bg-[#EF4444]/10 p-3 text-xs text-[#EF4444]">{error}</p> : null}
        </div>

        <div className="cf-surface rounded-[16px] p-5 space-y-3 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold">Recognized Text (Editable Review)</h2>
              {confidence !== null ? (
                <span className="rounded-full bg-[#10B981]/12 px-2.5 py-0.5 font-mono text-xs text-[#059669] dark:text-[#34D399] cf-tabular">
                  Confidence: {confidence}%
                </span>
              ) : null}
            </div>
            <div className="flex gap-2">
              <button type="button" disabled={!recognizedText} onClick={handleExportTxt} className="cf-btn-secondary inline-flex items-center gap-1 px-3 py-1.5 text-xs">
                <Download className="h-3.5 w-3.5" /> TXT
              </button>
              <button type="button" disabled={!recognizedText} onClick={handleExportDocx} className="cf-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-xs">
                <Download className="h-3.5 w-3.5" /> DOCX
              </button>
            </div>
          </div>
          <textarea
            rows={18}
            value={recognizedText}
            onChange={(e) => setRecognizedText(e.target.value)}
            placeholder="Recognized text appears here for manual verification and correction before exporting…"
            className="cf-input w-full p-3 font-mono text-xs leading-relaxed"
          />
        </div>
      </div>
    </div>
  );
}

export default OcrWorkspace;
