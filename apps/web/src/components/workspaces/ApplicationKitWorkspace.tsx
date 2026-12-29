'use client';

import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileCheck2,
  Info,
  Package,
  Play,
  XCircle
} from 'lucide-react';
import JSZip from 'jszip';
import {
  APPLICATION_KIT_PRESETS,
  compressImageToTargetInBrowser,
  mergePdfsInBrowser,
  removeBackgroundLocalInBrowser,
  resizeImageInBrowser,
  verifyApplicationImageOutput,
  verifyApplicationPdfOutput
} from '@crownprism/browser-processing';
import { formatBytes } from '@crownprism/file-validation';
import type {
  ApplicationKitPreset,
  ComplianceReport,
  ToolDefinition
} from '@crownprism/shared-types';
import { ProcessingLocationBadge } from '@crownprism/ui';
import { fetchServerJobBytes, postServerFormJob } from '@/lib/apiClient';
import { bytesToFile, createManagedBlobUrl, triggerBytesDownload } from '@/lib/download';
import { useCrownStore } from '@/lib/store';

interface VerifiedKitArtifact {
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
  previewUrl?: string;
  report: ComplianceReport;
}

export function ApplicationKitWorkspace({ tool }: { tool: ToolDefinition }) {
  const locale = useCrownStore((s) => s.locale);
  const localOnlyMode = useCrownStore((s) => s.localOnlyMode);
  const recordRecentTool = useCrownStore((s) => s.recordRecentTool);

  const [preset, setPreset] = useState<ApplicationKitPreset>(() => structuredClone(APPLICATION_KIT_PRESETS[0]!));
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [sigFile, setSigFile] = useState<File | null>(null);
  const [docFiles, setDocFiles] = useState<File[]>([]);

  const [photoResult, setPhotoResult] = useState<VerifiedKitArtifact | null>(null);
  const [sigResult, setSigResult] = useState<VerifiedKitArtifact | null>(null);
  const [docResult, setDocResult] = useState<VerifiedKitArtifact | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    recordRecentTool(tool.id);
  }, [tool.id, recordRecentTool]);

  const processPhoto = async () => {
    if (!photoFile) return;
    setBusy('photo');
    setError(null);
    try {
      let working: Uint8Array = new Uint8Array(await photoFile.arrayBuffer());
      const bgHex =
        preset.photo.background === 'white'
          ? '#FFFFFF'
          : preset.photo.background === 'light-blue'
            ? '#E0F2FE'
            : undefined;
      if (preset.photo.background !== 'original' && bgHex) {
        const cleaned = await removeBackgroundLocalInBrowser(working, photoFile.name, {
          mode: 'backdrop',
          replacementBg: bgHex
        });
        working = cleaned.bytes;
      }
      const resized = await resizeImageInBrowser(working, photoFile.name, {
        width: preset.photo.widthPx,
        height: preset.photo.heightPx,
        fit: 'cover',
        outputFormat: preset.photo.format,
        backgroundColor: bgHex ?? '#FFFFFF'
      });
      const compressed = await compressImageToTargetInBrowser(resized.bytes, 'photograph.' + preset.photo.format, {
        targetMaxBytes: preset.photo.maxBytes,
        targetMinBytes: preset.photo.minBytes,
        format: preset.photo.format,
        allowResize: false,
        backgroundColor: bgHex ?? '#FFFFFF'
      });
      const filename = `photograph.${preset.photo.format}`;
      const report = await verifyApplicationImageOutput(compressed.bytes, filename, 'photo', preset.photo);
      setPhotoResult({
        bytes: compressed.bytes,
        filename,
        mimeType: compressed.mimeType,
        previewUrl: createManagedBlobUrl(compressed.bytes, compressed.mimeType),
        report
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Photograph preparation failed.');
    } finally {
      setBusy(null);
    }
  };

  const processSignature = async () => {
    if (!sigFile) return;
    setBusy('signature');
    setError(null);
    try {
      const raw = new Uint8Array(await sigFile.arrayBuffer());
      const bg = preset.signature.background === 'transparent' ? 'transparent' : '#FFFFFF';
      const cleaned = await removeBackgroundLocalInBrowser(raw, sigFile.name, {
        mode: 'signature',
        replacementBg: bg
      });
      const resized = await resizeImageInBrowser(cleaned.bytes, sigFile.name, {
        width: preset.signature.widthPx,
        height: preset.signature.heightPx,
        fit: 'pad',
        transparentPadding: bg === 'transparent',
        backgroundColor: '#FFFFFF',
        outputFormat: preset.signature.format
      });
      const compressed = await compressImageToTargetInBrowser(resized.bytes, 'signature.' + preset.signature.format, {
        targetMaxBytes: preset.signature.maxBytes,
        targetMinBytes: preset.signature.minBytes,
        format: preset.signature.format,
        allowResize: false,
        backgroundColor: '#FFFFFF'
      });
      const filename = `signature.${preset.signature.format}`;
      const report = await verifyApplicationImageOutput(compressed.bytes, filename, 'signature', preset.signature);
      setSigResult({
        bytes: compressed.bytes,
        filename,
        mimeType: compressed.mimeType,
        previewUrl: createManagedBlobUrl(compressed.bytes, compressed.mimeType),
        report
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Signature preparation failed.');
    } finally {
      setBusy(null);
    }
  };

  const processDocuments = async () => {
    if (docFiles.length === 0) return;
    setBusy('document');
    setError(null);
    try {
      const loaded = await Promise.all(
        docFiles.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }))
      );
      const merged = await mergePdfsInBrowser(loaded, { paperSize: 'a4' });
      let finalPdf = merged.bytes;
      if (finalPdf.length > preset.document.maxBytes && !localOnlyMode) {
        const fd = new FormData();
        fd.append('file', bytesToFile(finalPdf, 'certificates.pdf', 'application/pdf'));
        fd.append('preset', 'custom');
        fd.append('target_size_kb', String(Math.floor(preset.document.maxBytes / 1024)));
        const job = await postServerFormJob('/api/v1/pdf/compress', fd);
        finalPdf = await fetchServerJobBytes(job.download_url, job.job_token);
      }
      const filename = 'documents_bundle.pdf';
      const report = await verifyApplicationPdfOutput(finalPdf, filename, preset.document);
      setDocResult({
        bytes: finalPdf,
        filename,
        mimeType: 'application/pdf',
        report
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document bundle preparation failed.');
    } finally {
      setBusy(null);
    }
  };

  const handleExportVerifiedZip = async () => {
    const zip = new JSZip();
    const manifest: ComplianceReport[] = [];
    if (photoResult) {
      zip.file(photoResult.filename, photoResult.bytes);
      manifest.push(photoResult.report);
    }
    if (sigResult) {
      zip.file(sigResult.filename, sigResult.bytes);
      manifest.push(sigResult.report);
    }
    if (docResult) {
      zip.file(docResult.filename, docResult.bytes);
      manifest.push(docResult.report);
    }
    zip.file('compliance-verification-report.json', JSON.stringify(manifest, null, 2));
    const zipBytes = await zip.generateAsync({ type: 'uint8array' });
    triggerBytesDownload(zipBytes, `crownprism-application-kit-${preset.id}.zip`, 'application/zip');
  };

  const renderChecklist = (report: ComplianceReport) => (
    <div className="space-y-1.5 rounded-[12px] border border-[var(--cf-border)] bg-[var(--cf-bg)] p-3 text-xs">
      <div className="flex items-center justify-between font-semibold">
        <span>Independent Binary Verification</span>
        <span className={report.allPassed ? 'text-[#10B981]' : 'text-[#F59E0B]'}>
          {report.allPassed ? 'ALL CHECKS PASSED' : 'ACTION NEEDED'}
        </span>
      </div>
      {report.checks.map((c) => (
        <div key={c.id} className="flex items-center justify-between gap-2 text-[11px]">
          <span className="flex items-center gap-1.5">
            {c.passed ? <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981]" /> : <XCircle className="h-3.5 w-3.5 text-[#EF4444]" />}
            {c.label}
          </span>
          <span className="font-mono cf-tabular text-[var(--cf-text-secondary)]">
            {c.actual} <span className="text-[var(--cf-text-muted)]">(req {c.expected})</span>
          </span>
        </div>
      ))}
    </div>
  );

  return (
    <div className="mx-auto max-w-[1400px] space-y-6 px-4 py-6 lg:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cf-border)] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <FileCheck2 className="h-6 w-6 text-[#0D9488]" />
            <h1 className="text-2xl font-bold tracking-tight">{tool.title[locale]}</h1>
          </div>
          <p className="mt-1 text-sm text-[var(--cf-text-secondary)]">{tool.description[locale]}</p>
        </div>
        <div className="flex items-center gap-2">
          <ProcessingLocationBadge location="browser" locale={locale} compact />
          {(photoResult || sigResult || docResult) ? (
            <button type="button" onClick={handleExportVerifiedZip} className="cf-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs">
              <Package className="h-4 w-4" /> Export Verified Kit ZIP
            </button>
          ) : null}
        </div>
      </div>

      <div className="cf-surface flex flex-wrap items-center justify-between gap-3 rounded-[14px] p-4 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">Editable Form Template:</span>
          {APPLICATION_KIT_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPreset(structuredClone(p))}
              className={`rounded-[10px] px-3 py-1.5 font-medium ${
                preset.id === p.id ? 'bg-[#7C3AED] text-white' : 'cf-btn-secondary'
              }`}
            >
              {p.name[locale]}
            </button>
          ))}
        </div>
        <p className="flex items-center gap-1.5 text-[11px] text-[var(--cf-text-secondary)]">
          <Info className="h-3.5 w-3.5 text-[#3B82F6]" />
          Editable user-configurable template — enter the exact dimensions specified in your official notification.
        </p>
      </div>

      {error ? <p className="rounded-[12px] bg-[#EF4444]/10 p-3 text-xs text-[#EF4444]">{error}</p> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="cf-surface rounded-[16px] p-5 space-y-4 text-xs">
          <h2 className="text-sm font-bold">1. Applicant Photograph</h2>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1"><span>Width (px)</span><input type="number" value={preset.photo.widthPx} onChange={(e) => setPreset({ ...preset, photo: { ...preset.photo, widthPx: Number(e.target.value) } })} className="cf-input w-full px-2 py-1.5 font-mono" /></label>
            <label className="space-y-1"><span>Height (px)</span><input type="number" value={preset.photo.heightPx} onChange={(e) => setPreset({ ...preset, photo: { ...preset.photo, heightPx: Number(e.target.value) } })} className="cf-input w-full px-2 py-1.5 font-mono" /></label>
            <label className="space-y-1"><span>Min KB</span><input type="number" value={Math.round(preset.photo.minBytes / 1024)} onChange={(e) => setPreset({ ...preset, photo: { ...preset.photo, minBytes: Number(e.target.value) * 1024 } })} className="cf-input w-full px-2 py-1.5 font-mono" /></label>
            <label className="space-y-1"><span>Max KB</span><input type="number" value={Math.round(preset.photo.maxBytes / 1024)} onChange={(e) => setPreset({ ...preset, photo: { ...preset.photo, maxBytes: Number(e.target.value) * 1024 } })} className="cf-input w-full px-2 py-1.5 font-mono" /></label>
            <label className="space-y-1">
              <span>Format</span>
              <select value={preset.photo.format} onChange={(e) => setPreset({ ...preset, photo: { ...preset.photo, format: e.target.value as 'jpg' | 'png' | 'webp' } })} className="cf-input w-full px-2 py-1.5">
                <option value="jpg">JPG</option>
                <option value="png">PNG</option>
              </select>
            </label>
            <label className="space-y-1">
              <span>Background</span>
              <select value={preset.photo.background} onChange={(e) => setPreset({ ...preset, photo: { ...preset.photo, background: e.target.value as 'white' | 'original' | 'light-blue' } })} className="cf-input w-full px-2 py-1.5">
                <option value="original">Keep Original</option>
                <option value="white">Pure White</option>
                <option value="light-blue">Light Blue</option>
              </select>
            </label>
          </div>
          <input type="file" accept="image/*" onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)} className="w-full" />
          <button type="button" disabled={!photoFile || busy === 'photo'} onClick={processPhoto} className="cf-btn-primary inline-flex w-full items-center justify-center gap-1.5 py-2">
            <Play className="h-3.5 w-3.5" /> {busy === 'photo' ? 'Preparing & Verifying…' : 'Prepare Photograph'}
          </button>
          {photoResult ? (
            <div className="space-y-2.5">
              {photoResult.previewUrl ? <img src={photoResult.previewUrl} alt="Verified photo" className="mx-auto max-h-40 rounded border border-[var(--cf-border)] object-contain" /> : null}
              {renderChecklist(photoResult.report)}
              <button type="button" onClick={() => triggerBytesDownload(photoResult.bytes, photoResult.filename, photoResult.mimeType)} className="cf-btn-secondary inline-flex w-full items-center justify-center gap-1 py-1.5">
                <Download className="h-3.5 w-3.5" /> Download {photoResult.filename} ({formatBytes(photoResult.bytes.length)})
              </button>
            </div>
          ) : null}
        </div>

        <div className="cf-surface rounded-[16px] p-5 space-y-4 text-xs">
          <h2 className="text-sm font-bold">2. Applicant Signature</h2>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1"><span>Width (px)</span><input type="number" value={preset.signature.widthPx} onChange={(e) => setPreset({ ...preset, signature: { ...preset.signature, widthPx: Number(e.target.value) } })} className="cf-input w-full px-2 py-1.5 font-mono" /></label>
            <label className="space-y-1"><span>Height (px)</span><input type="number" value={preset.signature.heightPx} onChange={(e) => setPreset({ ...preset, signature: { ...preset.signature, heightPx: Number(e.target.value) } })} className="cf-input w-full px-2 py-1.5 font-mono" /></label>
            <label className="space-y-1"><span>Min KB</span><input type="number" value={Math.round(preset.signature.minBytes / 1024)} onChange={(e) => setPreset({ ...preset, signature: { ...preset.signature, minBytes: Number(e.target.value) * 1024 } })} className="cf-input w-full px-2 py-1.5 font-mono" /></label>
            <label className="space-y-1"><span>Max KB</span><input type="number" value={Math.round(preset.signature.maxBytes / 1024)} onChange={(e) => setPreset({ ...preset, signature: { ...preset.signature, maxBytes: Number(e.target.value) * 1024 } })} className="cf-input w-full px-2 py-1.5 font-mono" /></label>
            <label className="space-y-1">
              <span>Format</span>
              <select value={preset.signature.format} onChange={(e) => setPreset({ ...preset, signature: { ...preset.signature, format: e.target.value as 'jpg' | 'png' } })} className="cf-input w-full px-2 py-1.5">
                <option value="jpg">JPG</option>
                <option value="png">PNG</option>
              </select>
            </label>
            <label className="space-y-1">
              <span>Background</span>
              <select value={preset.signature.background} onChange={(e) => setPreset({ ...preset, signature: { ...preset.signature, background: e.target.value as 'white' | 'transparent' } })} className="cf-input w-full px-2 py-1.5">
                <option value="white">Clean White Paper</option>
                <option value="transparent">Transparent PNG</option>
              </select>
            </label>
          </div>
          <input type="file" accept="image/*" onChange={(e) => setSigFile(e.target.files?.[0] ?? null)} className="w-full" />
          <button type="button" disabled={!sigFile || busy === 'signature'} onClick={processSignature} className="cf-btn-primary inline-flex w-full items-center justify-center gap-1.5 py-2">
            <Play className="h-3.5 w-3.5" /> {busy === 'signature' ? 'Cleaning & Verifying…' : 'Prepare Signature'}
          </button>
          {sigResult ? (
            <div className="space-y-2.5">
              {sigResult.previewUrl ? <img src={sigResult.previewUrl} alt="Verified signature" className="mx-auto max-h-28 rounded border border-[var(--cf-border)] bg-white object-contain" /> : null}
              {renderChecklist(sigResult.report)}
              <button type="button" onClick={() => triggerBytesDownload(sigResult.bytes, sigResult.filename, sigResult.mimeType)} className="cf-btn-secondary inline-flex w-full items-center justify-center gap-1 py-1.5">
                <Download className="h-3.5 w-3.5" /> Download {sigResult.filename} ({formatBytes(sigResult.bytes.length)})
              </button>
            </div>
          ) : null}
        </div>

        <div className="cf-surface rounded-[16px] p-5 space-y-4 text-xs">
          <h2 className="text-sm font-bold">3. Certificates &amp; Documents PDF</h2>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1"><span>Max PDF Size (KB)</span><input type="number" value={Math.round(preset.document.maxBytes / 1024)} onChange={(e) => setPreset({ ...preset, document: { ...preset.document, maxBytes: Number(e.target.value) * 1024 } })} className="cf-input w-full px-2 py-1.5 font-mono" /></label>
            <label className="space-y-1"><span>Max Pages</span><input type="number" value={preset.document.maxPages ?? 10} onChange={(e) => setPreset({ ...preset, document: { ...preset.document, maxPages: Number(e.target.value) } })} className="cf-input w-full px-2 py-1.5 font-mono" /></label>
          </div>
          <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={(e) => setDocFiles(Array.from(e.target.files ?? []))} className="w-full" />
          {docFiles.length > 0 ? <p className="font-mono text-[11px]">{docFiles.length} certificate file(s) queued for merge.</p> : null}
          <button type="button" disabled={docFiles.length === 0 || busy === 'document'} onClick={processDocuments} className="cf-btn-primary inline-flex w-full items-center justify-center gap-1.5 py-2">
            <Play className="h-3.5 w-3.5" /> {busy === 'document' ? 'Merging & Verifying…' : 'Build Verified PDF Bundle'}
          </button>
          {docResult ? (
            <div className="space-y-2.5">
              {renderChecklist(docResult.report)}
              <button type="button" onClick={() => triggerBytesDownload(docResult.bytes, docResult.filename, docResult.mimeType)} className="cf-btn-secondary inline-flex w-full items-center justify-center gap-1 py-1.5">
                <Download className="h-3.5 w-3.5" /> Download {docResult.filename} ({formatBytes(docResult.bytes.length)})
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default ApplicationKitWorkspace;
