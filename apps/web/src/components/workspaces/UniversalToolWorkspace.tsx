'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  Play,
  RotateCcw,
  ShieldAlert,
  Trash2,
  XCircle
} from 'lucide-react';
import JSZip from 'jszip';
import {
  convertImageInBrowser,
  extractPdfTextInBrowser,
  imagesToPdfInBrowser,
  pdfToImagesInBrowser,
  removeBackgroundLocalInBrowser
} from '@crownprism/browser-processing';
import { getDictionary } from '@crownprism/design-system';
import { formatBytes, inspectBrowserFile } from '@crownprism/file-validation';
import type { ProcessingProgress, ToolDefinition } from '@crownprism/shared-types';
import { getRelatedTools } from '@crownprism/tool-registry';
import {
  ComparisonSlider,
  FileTypeIcon,
  HonestProgressBar,
  ProcessingLocationBadge
} from '@crownprism/ui';
import { FileXRayPanel } from '@/components/FileXRayPanel';
import { UniversalDropzone } from '@/components/UniversalDropzone';
import {
  deleteServerJob,
  fetchServerJobBytes,
  postServerFormJob,
  postServerRawJson
} from '@/lib/apiClient';
import { bytesToFile, createManagedBlobUrl, triggerBytesDownload } from '@/lib/download';
import { useCrownStore, type WorkspaceFileEntry } from '@/lib/store';

interface ResultState {
  bytes?: Uint8Array;
  filename: string;
  mimeType: string;
  size: number;
  originalSize?: number;
  savedPercent?: number;
  width?: number;
  height?: number;
  pageCount?: number;
  warnings: string[];
  constraintMessage?: string;
  jobId?: string;
  jobToken?: string;
  expiresAt?: string;
  previewUrl?: string;
  textPreview?: string;
  compareReport?: {
    pages_original: number;
    pages_revised: number;
    total_changed_pages: number;
    pages: Array<{
      page: number;
      text_changed: boolean;
      visual_diff_percent: number;
      diff_lines: string[];
      diff_preview_data_url: string;
    }>;
  };
  inspectReport?: Record<string, unknown>;
}

export function UniversalToolWorkspace({ tool }: { tool: ToolDefinition }) {
  const router = useRouter();
  const locale = useCrownStore((s) => s.locale);
  const localOnlyMode = useCrownStore((s) => s.localOnlyMode);
  const stagedFiles = useCrownStore((s) => s.stagedFiles);
  const setStagedFiles = useCrownStore((s) => s.setStagedFiles);
  const recordRecentTool = useCrownStore((s) => s.recordRecentTool);
  const savedSettings = useCrownStore((s) => s.toolSettingsCache[tool.id]);
  const saveToolSettings = useCrownStore((s) => s.saveToolSettings);
  const serverCapabilities = useCrownStore((s) => s.serverCapabilities);

  const dict = getDictionary(locale);

  const [files, setFiles] = useState<WorkspaceFileEntry[]>(() =>
    stagedFiles.filter((f) => tool.inputFormats.includes(f.inspected.detectedFormat))
  );

  const defaultConfig = useMemo(() => {
    const base: Record<string, string | number | boolean> = {};
    for (const field of tool.configFields) {
      base[field.key] = savedSettings?.[field.key] ?? field.defaultValue;
    }
    return base;
  }, [tool.configFields, savedSettings]);

  const [config, setConfig] = useState<Record<string, string | number | boolean>>(defaultConfig);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<ProcessingProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ResultState | null>(null);
  const [beforePreviewUrl, setBeforePreviewUrl] = useState<string | null>(null);
  const [deletedTemp, setDeletedTemp] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    recordRecentTool(tool.id);
  }, [tool.id, recordRecentTool]);

  useEffect(() => {
    if (files[0] && files[0].inspected.mimeType.startsWith('image/')) {
      const url = URL.createObjectURL(files[0].file);
      setBeforePreviewUrl(url);
      return () => URL.revokeObjectURL(url);
    }
    setBeforePreviewUrl(null);
    return undefined;
  }, [files]);

  useEffect(() => {
    return () => {
      if (result?.previewUrl) URL.revokeObjectURL(result.previewUrl);
    };
  }, [result?.previewUrl]);

  const willUseServer = useMemo(() => {
    if (!tool.browserCapable) return true;
    if (tool.id === 'convert-image') {
      const target = String(config.targetFormat ?? 'jpg');
      if (['tiff', 'gif', 'avif', 'heic'].includes(target)) return true;
      if (files.some((f) => ['tiff', 'heic', 'heif', 'psd', 'avif'].includes(f.inspected.detectedFormat))) {
        return true;
      }
      return false;
    }
    if (tool.id === 'pdf-to-jpg' && String(config.format ?? 'jpg') === 'tiff') return true;
    if (tool.id === 'jpg-to-pdf' && files.some((f) => ['tiff', 'heic', 'heif', 'avif'].includes(f.inspected.detectedFormat))) {
      return true;
    }
    if (tool.id === 'remove-background') {
      return !localOnlyMode && String(config.mode ?? 'auto_subject') === 'auto_subject';
    }
    if (tool.id === 'pdf-metadata') {
      return !localOnlyMode && files.some((f) => f.inspected.detectedFormat === 'pdf');
    }
    return false;
  }, [tool.browserCapable, tool.id, config, files, localOnlyMode]);

  const blockedByLocalOnly = localOnlyMode && willUseServer;

  const updateField = (key: string, value: string | number | boolean) => {
    const next = { ...config, [key]: value };
    setConfig(next);
    saveToolSettings(tool.id, next);
  };

  const resetSettings = () => {
    const fresh: Record<string, string | number | boolean> = {};
    for (const f of tool.configFields) fresh[f.key] = f.defaultValue;
    setConfig(fresh);
  };

  const cancelOperation = () => {
    abortRef.current?.abort();
    setProcessing(false);
    setProgress(null);
  };

  const handleRun = async () => {
    if (files.length === 0) {
      setError(dict.noFilesSelected);
      return;
    }
    if (blockedByLocalOnly) {
      setError(dict.localOnlyBlockedMsg);
      return;
    }
    setError(null);
    setResult(null);
    setDeletedTemp(false);
    setProcessing(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      if (!willUseServer) {
        if (tool.id === 'png-to-jpg' || tool.id === 'jpg-to-png' || tool.id === 'webp-to-jpg' || tool.id === 'convert-image') {
          const targetFormat =
            tool.id === 'png-to-jpg' || tool.id === 'webp-to-jpg'
              ? 'jpg'
              : tool.id === 'jpg-to-png'
                ? 'png'
                : (String(config.targetFormat ?? 'jpg') as 'jpg' | 'png' | 'webp' | 'bmp' | 'ico');

          if (files.length === 1 && files[0]) {
            setProgress({ stage: `Converting to ${targetFormat.toUpperCase()}`, determinate: false });
            const raw = new Uint8Array(await files[0].file.arrayBuffer());
            const out = await convertImageInBrowser(raw, files[0].file.name, {
              targetFormat,
              quality: Number(config.quality ?? 90),
              backgroundColor: String(config.backgroundColor ?? '#FFFFFF'),
              namePattern: String(config.namePattern ?? '{name}')
            });
            setResult({
              bytes: out.bytes,
              filename: out.filename,
              mimeType: out.mimeType,
              size: out.bytes.length,
              originalSize: out.originalSize,
              width: out.width,
              height: out.height,
              warnings: out.warnings,
              previewUrl: createManagedBlobUrl(out.bytes, out.mimeType)
            });
          } else {
            const zip = new JSZip();
            let origTotal = 0;
            const warnings = new Set<string>();
            for (let i = 0; i < files.length; i++) {
              if (controller.signal.aborted) throw new Error('Operation cancelled.');
              const entry = files[i];
              if (!entry) continue;
              setProgress({
                stage: `Batch converting to ${targetFormat.toUpperCase()}`,
                determinate: true,
                current: i + 1,
                total: files.length,
                detail: entry.file.name
              });
              const raw = new Uint8Array(await entry.file.arrayBuffer());
              origTotal += raw.length;
              const out = await convertImageInBrowser(raw, entry.file.name, {
                targetFormat,
                quality: Number(config.quality ?? 90),
                backgroundColor: String(config.backgroundColor ?? '#FFFFFF'),
                namePattern: String(config.namePattern ?? '{name}'),
                index: i + 1
              });
              zip.file(out.filename, out.bytes);
              out.warnings.forEach((w) => warnings.add(w));
            }
            const zipBytes = await zip.generateAsync({ type: 'uint8array' });
            setResult({
              bytes: zipBytes,
              filename: `crownprism_batch_${targetFormat}.zip`,
              mimeType: 'application/zip',
              size: zipBytes.length,
              originalSize: origTotal,
              warnings: [...warnings]
            });
          }
          return;
        }

        if (tool.id === 'jpg-to-pdf') {
          const loaded = await Promise.all(
            files.map(async (f) => ({ name: f.file.name, bytes: new Uint8Array(await f.file.arrayBuffer()) }))
          );
          const out = await imagesToPdfInBrowser(loaded, {
            paperSize: (String(config.paperSize ?? 'a4') as 'fit' | 'a4' | 'letter' | 'legal'),
            orientation: (String(config.orientation ?? 'auto') as 'auto' | 'portrait' | 'landscape'),
            marginPt: Number(config.marginPt ?? 24),
            onProgress: (p) => setProgress(p)
          });
          setResult({
            bytes: out.bytes,
            filename: out.filename,
            mimeType: out.mimeType,
            size: out.bytes.length,
            originalSize: loaded.reduce((s, x) => s + x.bytes.length, 0),
            pageCount: out.pageCount,
            warnings: out.warnings
          });
          return;
        }

        if (tool.id === 'pdf-to-jpg' && files[0]) {
          const raw = new Uint8Array(await files[0].file.arrayBuffer());
          const out = await pdfToImagesInBrowser(raw, files[0].file.name, {
            format: (String(config.format ?? 'jpg') as 'jpg' | 'png' | 'webp'),
            dpi: Number(config.dpi ?? 150),
            quality: Number(config.quality ?? 88),
            pagesExpression: String(config.pages ?? ''),
            onProgress: (p) => setProgress(p)
          });
          setResult({
            bytes: out.bytes,
            filename: out.filename,
            mimeType: out.mimeType,
            size: out.bytes.length,
            originalSize: raw.length,
            pageCount: out.pageCount,
            warnings: out.warnings,
            previewUrl: out.mimeType.startsWith('image/') ? createManagedBlobUrl(out.bytes, out.mimeType) : undefined
          });
          return;
        }

        if (tool.id === 'pdf-to-text' && files[0]) {
          setProgress({ stage: 'Extracting selectable text', determinate: false });
          const raw = new Uint8Array(await files[0].file.arrayBuffer());
          const out = await extractPdfTextInBrowser(
            raw,
            files[0].file.name,
            (String(config.format ?? 'txt') as 'txt' | 'md' | 'html')
          );
          setResult({
            bytes: out.bytes,
            filename: out.filename,
            mimeType: out.mimeType,
            size: out.bytes.length,
            originalSize: raw.length,
            pageCount: out.pageCount,
            warnings: out.warnings,
            textPreview: new TextDecoder('utf-8').decode(out.bytes).slice(0, 8000)
          });
          return;
        }

        if (tool.id === 'remove-background' && files[0]) {
          setProgress({ stage: 'Removing background locally', determinate: false });
          const raw = new Uint8Array(await files[0].file.arrayBuffer());
          const replacement =
            String(config.replacementBg ?? 'transparent') === 'custom'
              ? String(config.customColor ?? '#FFFFFF')
              : String(config.replacementBg ?? 'transparent');
          const out = await removeBackgroundLocalInBrowser(raw, files[0].file.name, {
            mode: String(config.mode ?? 'signature') === 'signature' ? 'signature' : 'backdrop',
            replacementBg: replacement
          });
          setResult({
            bytes: out.bytes,
            filename: out.filename,
            mimeType: out.mimeType,
            size: out.bytes.length,
            originalSize: raw.length,
            width: out.width,
            height: out.height,
            warnings: out.warnings,
            previewUrl: createManagedBlobUrl(out.bytes, out.mimeType)
          });
          return;
        }

        if (tool.id === 'pdf-metadata' && files[0]) {
          setProgress({ stage: 'Re-encoding image without EXIF metadata locally', determinate: false });
          const raw = new Uint8Array(await files[0].file.arrayBuffer());
          const fmt = files[0].inspected.detectedFormat === 'png' ? 'png' : 'jpg';
          const out = await convertImageInBrowser(raw, files[0].file.name, {
            targetFormat: fmt,
            quality: 94,
            namePattern: '{name}_clean'
          });
          setResult({
            bytes: out.bytes,
            filename: out.filename,
            mimeType: out.mimeType,
            size: out.bytes.length,
            originalSize: raw.length,
            width: out.width,
            height: out.height,
            warnings: ['Image re-encoded cleanly on your device with EXIF/GPS tags stripped.'],
            previewUrl: createManagedBlobUrl(out.bytes, out.mimeType)
          });
          return;
        }
      }

      setProgress({ stage: 'Uploading to isolated temporary worker & processing', determinate: false });
      const fd = new FormData();

      if (tool.id === 'compare-pdf') {
        if (files.length < 2 || !files[0] || !files[1]) {
          throw new Error('Select two PDF files (Original and Revised) to compare.');
        }
        fd.append('file_a', files[0].file);
        fd.append('file_b', files[1].file);
        const report = await postServerRawJson<ResultState['compareReport']>(
          '/api/v1/pdf/compare',
          fd,
          controller.signal
        );
        setResult({
          filename: 'pdf-comparison-report.json',
          mimeType: 'application/json',
          size: JSON.stringify(report).length,
          bytes: new TextEncoder().encode(JSON.stringify(report, null, 2)),
          warnings: [],
          compareReport: report
        });
        return;
      }

      let endpoint = '';
      if (tool.id === 'word-to-pdf' || tool.id === 'office-to-pdf' || tool.id === 'jpg-to-pdf') {
        endpoint = '/api/v1/convert/to-pdf';
        fd.append('file', files[0]!.file);
        fd.append('paper_size', String(config.paperSize ?? 'a4'));
      } else if (tool.id === 'pdf-to-word') {
        endpoint = '/api/v1/convert/pdf-to-word';
        fd.append('file', files[0]!.file);
        fd.append('mode', String(config.mode ?? 'editable'));
      } else if (tool.id === 'pdf-to-excel') {
        endpoint = '/api/v1/convert/pdf-to-excel';
        fd.append('file', files[0]!.file);
        fd.append('output_format', String(config.outputFormat ?? 'xlsx'));
      } else if (tool.id === 'pdf-to-powerpoint') {
        endpoint = '/api/v1/convert/pdf-to-pptx';
        fd.append('file', files[0]!.file);
        fd.append('mode', String(config.mode ?? 'editable'));
      } else if (tool.id === 'pdf-to-jpg') {
        endpoint = '/api/v1/convert/pdf-to-images';
        fd.append('file', files[0]!.file);
        fd.append('image_format', String(config.format ?? 'jpg'));
        fd.append('dpi', String(config.dpi ?? 150));
        fd.append('quality', String(config.quality ?? 88));
        fd.append('pages', String(config.pages ?? ''));
      } else if (tool.id === 'pdf-extract') {
        endpoint = '/api/v1/pdf/extract';
        fd.append('file', files[0]!.file);
        fd.append('asset_type', String(config.assetType ?? 'images'));
      } else if (tool.id === 'pdf-to-pdfa') {
        endpoint = '/api/v1/pdf/repair';
        fd.append('file', files[0]!.file);
        fd.append('operation', String(config.operation ?? 'repair'));
      } else if (tool.id === 'protect-pdf') {
        endpoint = '/api/v1/pdf/protect';
        fd.append('file', files[0]!.file);
        fd.append('user_password', String(config.userPassword ?? ''));
        fd.append('owner_password', String(config.ownerPassword ?? ''));
        fd.append('allow_print', String(Boolean(config.allowPrint)));
        fd.append('allow_copy', String(Boolean(config.allowCopy)));
        fd.append('allow_modify', String(Boolean(config.allowModify)));
      } else if (tool.id === 'unlock-pdf') {
        endpoint = '/api/v1/pdf/unlock';
        fd.append('file', files[0]!.file);
        fd.append('password', String(config.password ?? ''));
        fd.append('new_password', String(config.newPassword ?? ''));
      } else if (tool.id === 'redact-pdf') {
        endpoint = '/api/v1/pdf/redact';
        fd.append('file', files[0]!.file);
        fd.append('terms', String(config.terms ?? ''));
        fd.append('case_sensitive', String(Boolean(config.caseSensitive)));
      } else if (tool.id === 'pdf-metadata') {
        const inspectFd = new FormData();
        inspectFd.append('file', files[0]!.file);
        const inspectedServer = await postServerRawJson<Record<string, unknown>>(
          '/api/v1/inspect',
          inspectFd,
          controller.signal
        );
        endpoint = '/api/v1/pdf/metadata/clean';
        fd.append('file', files[0]!.file);
        fd.append('remove_annotations', String(Boolean(config.removeAnnotations)));
        fd.append('flatten_forms', String(Boolean(config.flattenForms)));
        const job = await postServerFormJob(endpoint, fd, controller.signal);
        const outBytes = await fetchServerJobBytes(job.download_url, job.job_token);
        setResult({
          bytes: outBytes,
          filename: job.filename,
          mimeType: job.mime_type,
          size: job.size,
          originalSize: job.original_size ?? undefined,
          pageCount: job.page_count ?? undefined,
          warnings: job.warnings,
          jobId: job.job_id,
          jobToken: job.job_token,
          expiresAt: job.expires_at,
          inspectReport: inspectedServer
        });
        return;
      } else if (tool.id === 'convert-image') {
        endpoint = '/api/v1/images/convert';
        files.forEach((f) => fd.append('files', f.file));
        fd.append('target_format', String(config.targetFormat ?? 'jpg'));
        fd.append('quality', String(config.quality ?? 90));
        fd.append('background_color', String(config.backgroundColor ?? '#FFFFFF'));
        fd.append('strip_metadata', String(Boolean(config.stripMetadata)));
        fd.append('dpi', String(config.dpi ?? 300));
        fd.append('name_pattern', String(config.namePattern ?? '{name}'));
      } else if (tool.id === 'remove-background') {
        endpoint = '/api/v1/images/remove-background';
        fd.append('file', files[0]!.file);
        fd.append('mode', String(config.mode ?? 'auto_subject'));
        const rep =
          String(config.replacementBg ?? 'transparent') === 'custom'
            ? String(config.customColor ?? '#FFFFFF')
            : String(config.replacementBg ?? 'transparent');
        fd.append('replacement_bg', rep);
      } else if (tool.id === 'upscale-image') {
        endpoint = '/api/v1/images/upscale';
        fd.append('file', files[0]!.file);
        fd.append('scale', String(config.scale ?? 2));
        fd.append('denoise', String(Boolean(config.denoise)));
        fd.append('restore_contrast', String(Boolean(config.restoreContrast)));
      } else if (tool.id === 'face-blur') {
        endpoint = '/api/v1/images/face-blur';
        fd.append('file', files[0]!.file);
        fd.append('style', String(config.style ?? 'pixelate'));
        fd.append('strength', String(config.strength ?? 25));
      } else if (tool.id === 'gif-studio') {
        endpoint = '/api/v1/images/gif';
        files.forEach((f) => fd.append('files', f.file));
        fd.append('mode', String(config.mode ?? 'create'));
        fd.append('duration_ms', String(config.durationMs ?? 250));
        fd.append('colors', String(config.colors ?? 128));
      } else {
        throw new Error(`No execution handler wired for tool ${tool.id}.`);
      }

      const job = await postServerFormJob(endpoint, fd, controller.signal);
      setProgress({ stage: 'Downloading verified output', determinate: false });
      const outBytes = await fetchServerJobBytes(job.download_url, job.job_token);

      setResult({
        bytes: outBytes,
        filename: job.filename,
        mimeType: job.mime_type,
        size: job.size,
        originalSize: job.original_size ?? undefined,
        savedPercent: job.saved_percent ?? undefined,
        width: job.width ?? undefined,
        height: job.height ?? undefined,
        pageCount: job.page_count ?? undefined,
        warnings: job.warnings,
        constraintMessage: job.constraint_message ?? undefined,
        jobId: job.job_id,
        jobToken: job.job_token,
        expiresAt: job.expires_at,
        previewUrl: job.mime_type.startsWith('image/') ? createManagedBlobUrl(outBytes, job.mime_type) : undefined
      });
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setError(err instanceof Error ? err.message : 'Processing failed.');
      }
    } finally {
      setProcessing(false);
      setProgress(null);
      abortRef.current = null;
    }
  };

  const handleContinueWith = async (targetSlug: string) => {
    if (!result?.bytes) return;
    const outFile = bytesToFile(result.bytes, result.filename, result.mimeType);
    const inspected = await inspectBrowserFile(outFile);
    setStagedFiles([{ inspected, file: outFile }]);
    router.push(`/${targetSlug}`);
  };

  const handleDeleteTemp = async () => {
    if (!result?.jobId || !result?.jobToken) return;
    const ok = await deleteServerJob(result.jobId, result.jobToken);
    if (ok) setDeletedTemp(true);
  };

  const related = useMemo(() => getRelatedTools(tool.id), [tool.id]);
  const acceptAttr = tool.inputFormats.map((f) => `.${f}`).join(',');

  return (
    <div className="mx-auto max-w-[1320px] space-y-6 px-4 py-6 lg:px-6">
      <div className="flex flex-col gap-3 border-b border-[var(--cf-border)] pb-5 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--cf-text)]">{tool.title[locale]}</h1>
          <p className="mt-1 text-sm text-[var(--cf-text-secondary)]">{tool.description[locale]}</p>
        </div>
        <ProcessingLocationBadge location={willUseServer ? 'server' : 'browser'} locale={locale} />
      </div>

      {blockedByLocalOnly ? (
        <div className="flex items-start gap-3 rounded-[14px] border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-4 text-sm text-[#B45309] dark:text-[#FCD34D]">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">Blocked by Local-Only Mode</p>
            <p className="mt-0.5 text-xs">{dict.localOnlyBlockedMsg}</p>
          </div>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <UniversalDropzone
            locale={locale}
            accept={acceptAttr}
            multiple={tool.limits.maxFiles > 1}
            compact={files.length > 0}
            onFilesInspected={(entries) => {
              setFiles((prev) => (tool.limits.maxFiles === 1 ? entries.slice(0, 1) : [...prev, ...entries]));
              setResult(null);
              setError(null);
            }}
          />

          {files.length > 0 ? (
            <div className="cf-surface rounded-[14px] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--cf-text-secondary)]">
                  Selected Files ({files.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setFiles([]);
                    setResult(null);
                  }}
                  className="text-xs text-[var(--cf-text-muted)] hover:text-[#EF4444]"
                >
                  Clear
                </button>
              </div>
              {files.map(({ inspected }) => (
                <div
                  key={inspected.id}
                  className="flex items-center justify-between gap-3 rounded-[12px] border border-[var(--cf-border)] bg-[var(--cf-bg)] px-3 py-2.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <FileTypeIcon format={inspected.detectedFormat} size={32} />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[var(--cf-text)]">{inspected.name}</p>
                      <p className="font-mono text-[11px] text-[var(--cf-text-secondary)] cf-tabular">
                        {inspected.detectedFormat.toUpperCase()} · {formatBytes(inspected.size)}
                        {inspected.width && inspected.height ? ` · ${inspected.width}×${inspected.height}` : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFiles((prev) => prev.filter((item) => item.inspected.id !== inspected.id))}
                    className="rounded-lg p-1 text-[var(--cf-text-muted)] hover:text-[#EF4444]"
                    aria-label={`Remove ${inspected.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          {tool.id === 'pdf-metadata' && files[0] ? (
            <FileXRayPanel file={files[0].file} />
          ) : null}

          {processing && progress ? <HonestProgressBar progress={progress} /> : null}

          {error ? (
            <div className="flex items-start gap-2.5 rounded-[14px] border border-[#EF4444]/40 bg-[#EF4444]/10 p-4 text-xs text-[#DC2626] dark:text-[#FCA5A5]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="flex-1">
                <p className="font-semibold">Processing Error</p>
                <p className="mt-0.5">{error}</p>
              </div>
              <button type="button" onClick={handleRun} className="cf-btn-secondary px-2.5 py-1 text-xs">
                {dict.retryButton}
              </button>
            </div>
          ) : null}

          {result ? (
            <div className="cf-surface rounded-[16px] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-[#10B981]">
                  <CheckCircle2 className="h-5 w-5" />
                  <span className="text-sm font-semibold text-[var(--cf-text)]">{result.filename}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {result.bytes ? (
                    <button
                      type="button"
                      onClick={() => triggerBytesDownload(result.bytes!, result.filename, result.mimeType)}
                      className="cf-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                    >
                      <Download className="h-4 w-4" />
                      {dict.downloadButton}
                    </button>
                  ) : null}
                  {result.jobId && result.jobToken && !deletedTemp ? (
                    <button
                      type="button"
                      onClick={handleDeleteTemp}
                      className="cf-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs text-[#EF4444]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {dict.deleteTempButton}
                    </button>
                  ) : null}
                </div>
              </div>

              {deletedTemp ? (
                <p className="text-xs text-[#10B981]">Temporary server files were immediately purged.</p>
              ) : null}

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {result.originalSize ? (
                  <div className="rounded-[12px] bg-[var(--cf-subtle)] p-2.5">
                    <div className="text-[11px] text-[var(--cf-text-secondary)]">{dict.originalSize}</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold cf-tabular">{formatBytes(result.originalSize)}</div>
                  </div>
                ) : null}
                <div className="rounded-[12px] bg-[var(--cf-subtle)] p-2.5">
                  <div className="text-[11px] text-[var(--cf-text-secondary)]">{dict.outputSize}</div>
                  <div className="mt-0.5 font-mono text-sm font-semibold cf-tabular">{formatBytes(result.size)}</div>
                </div>
                {result.width && result.height ? (
                  <div className="rounded-[12px] bg-[var(--cf-subtle)] p-2.5">
                    <div className="text-[11px] text-[var(--cf-text-secondary)]">Dimensions</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold cf-tabular">
                      {result.width}×{result.height}
                    </div>
                  </div>
                ) : null}
                {result.pageCount ? (
                  <div className="rounded-[12px] bg-[var(--cf-subtle)] p-2.5">
                    <div className="text-[11px] text-[var(--cf-text-secondary)]">Pages / Items</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold cf-tabular">{result.pageCount}</div>
                  </div>
                ) : null}
              </div>

              {result.warnings.length > 0 ? (
                <div className="space-y-1 rounded-[12px] border border-[#F59E0B]/30 bg-[#F59E0B]/10 p-3 text-xs text-[#B45309] dark:text-[#FCD34D]">
                  {result.warnings.map((w, i) => (
                    <p key={i} className="flex items-start gap-1.5">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{w}</span>
                    </p>
                  ))}
                </div>
              ) : null}

              {result.previewUrl && beforePreviewUrl ? (
                <ComparisonSlider
                  beforeUrl={beforePreviewUrl}
                  afterUrl={result.previewUrl}
                  beforeMeta={result.originalSize ? formatBytes(result.originalSize) : undefined}
                  afterMeta={formatBytes(result.size)}
                />
              ) : result.previewUrl ? (
                <img
                  src={result.previewUrl}
                  alt={result.filename}
                  className="max-h-80 w-full rounded-[12px] border border-[var(--cf-border)] bg-[var(--cf-subtle)] object-contain"
                />
              ) : null}

              {result.textPreview ? (
                <pre className="max-h-72 overflow-auto rounded-[12px] border border-[var(--cf-border)] bg-[var(--cf-bg)] p-3 font-mono text-xs text-[var(--cf-text)]">
                  {result.textPreview}
                </pre>
              ) : null}

              {result.inspectReport ? (
                <pre className="max-h-64 overflow-auto rounded-[12px] border border-[var(--cf-border)] bg-[var(--cf-bg)] p-3 font-mono text-xs">
                  {JSON.stringify(result.inspectReport, null, 2)}
                </pre>
              ) : null}

              {result.compareReport ? (
                <div className="space-y-3">
                  <p className="text-xs font-semibold">
                    Changed Pages: {result.compareReport.total_changed_pages} (Original: {result.compareReport.pages_original}p · Revised: {result.compareReport.pages_revised}p)
                  </p>
                  {result.compareReport.pages.map((p) => (
                    <div key={p.page} className="rounded-[12px] border border-[var(--cf-border)] p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs font-medium">
                        <span>Page {p.page}</span>
                        <span className="font-mono cf-tabular">Visual diff: {p.visual_diff_percent}%</span>
                      </div>
                      {p.diff_preview_data_url ? (
                        <img src={p.diff_preview_data_url} alt={`Page ${p.page} diff`} className="max-h-64 rounded border border-[var(--cf-border)] object-contain" />
                      ) : null}
                      {p.diff_lines.length > 0 ? (
                        <pre className="max-h-40 overflow-auto rounded bg-[var(--cf-bg)] p-2 font-mono text-[11px]">
                          {p.diff_lines.join('\n')}
                        </pre>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}

              {related.length > 0 && result.bytes ? (
                <div className="border-t border-[var(--cf-border)] pt-3">
                  <p className="mb-2 text-xs font-medium text-[var(--cf-text-secondary)]">
                    {dict.continueWithTool}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {related.map((rel) => (
                      <button
                        key={rel.id}
                        type="button"
                        onClick={() => handleContinueWith(rel.slug)}
                        className="cf-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                      >
                        {rel.shortTitle[locale]}
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="space-y-4 lg:col-span-5">
          <div className="cf-surface rounded-[16px] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--cf-text)]">Operation Settings</h2>
              {tool.configFields.length > 0 ? (
                <button
                  type="button"
                  onClick={resetSettings}
                  className="inline-flex items-center gap-1 text-xs text-[var(--cf-text-secondary)] hover:text-[var(--cf-text)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {dict.resetButton}
                </button>
              ) : null}
            </div>

            {tool.configFields.length === 0 ? (
              <p className="text-xs text-[var(--cf-text-secondary)]">{tool.instructions[locale]}</p>
            ) : (
              <div className="space-y-3.5">
                {tool.configFields.map((field) => {
                  const val = config[field.key] ?? field.defaultValue;
                  const options =
                    tool.id === 'convert-image' && field.key === 'targetFormat' && serverCapabilities
                      ? field.options?.filter((opt) =>
                          ['jpg', 'png', 'webp', 'bmp', 'ico'].includes(opt.value) ||
                          serverCapabilities.supportedImageOutputs.includes(opt.value as never)
                        )
                      : field.options;

                  return (
                    <div key={field.key} className="space-y-1.5">
                      <label htmlFor={`cfg-${field.key}`} className="block text-xs font-medium text-[var(--cf-text)]">
                        {field.label[locale]}
                      </label>
                      {field.type === 'select' && options ? (
                        <select
                          id={`cfg-${field.key}`}
                          value={String(val)}
                          onChange={(e) => updateField(field.key, e.target.value)}
                          className="cf-input w-full px-3 py-2 text-xs sm:text-sm"
                        >
                          {options.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label[locale]}
                            </option>
                          ))}
                        </select>
                      ) : field.type === 'boolean' ? (
                        <label className="inline-flex items-center gap-2 text-xs text-[var(--cf-text-secondary)]">
                          <input
                            id={`cfg-${field.key}`}
                            type="checkbox"
                            checked={Boolean(val)}
                            onChange={(e) => updateField(field.key, e.target.checked)}
                            className="h-4 w-4 accent-[#7C3AED]"
                          />
                          <span>Enabled</span>
                        </label>
                      ) : field.type === 'range' ? (
                        <div className="flex items-center gap-3">
                          <input
                            id={`cfg-${field.key}`}
                            type="range"
                            min={field.min ?? 1}
                            max={field.max ?? 100}
                            step={field.step ?? 1}
                            value={Number(val)}
                            onChange={(e) => updateField(field.key, Number(e.target.value))}
                            className="flex-1 accent-[#7C3AED]"
                          />
                          <span className="w-10 text-right font-mono text-xs cf-tabular">{String(val)}</span>
                        </div>
                      ) : field.type === 'color' ? (
                        <div className="flex items-center gap-2">
                          <input
                            id={`cfg-${field.key}`}
                            type="color"
                            value={String(val)}
                            onChange={(e) => updateField(field.key, e.target.value)}
                            className="h-9 w-12 cursor-pointer rounded border border-[var(--cf-border-strong)] bg-transparent"
                          />
                          <input
                            type="text"
                            value={String(val)}
                            onChange={(e) => updateField(field.key, e.target.value)}
                            className="cf-input flex-1 px-3 py-1.5 font-mono text-xs"
                          />
                        </div>
                      ) : field.type === 'number' ? (
                        <input
                          id={`cfg-${field.key}`}
                          type="number"
                          min={field.min}
                          max={field.max}
                          value={Number(val)}
                          onChange={(e) => updateField(field.key, Number(e.target.value))}
                          className="cf-input w-full px-3 py-2 font-mono text-xs sm:text-sm cf-tabular"
                        />
                      ) : (
                        <input
                          id={`cfg-${field.key}`}
                          type={field.type === 'password' ? 'password' : 'text'}
                          value={String(val)}
                          placeholder={field.placeholder}
                          autoComplete="off"
                          onChange={(e) => updateField(field.key, e.target.value)}
                          className="cf-input w-full px-3 py-2 text-xs sm:text-sm"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                disabled={processing || files.length === 0 || blockedByLocalOnly}
                onClick={handleRun}
                className="cf-btn-primary cf-focus-ring inline-flex flex-1 items-center justify-center gap-2 px-4 py-2.5 text-sm"
              >
                <Play className="h-4 w-4" />
                {dict.processButton}
              </button>
              {processing ? (
                <button
                  type="button"
                  onClick={cancelOperation}
                  className="cf-btn-secondary inline-flex items-center gap-1.5 px-3 py-2.5 text-sm"
                >
                  <XCircle className="h-4 w-4" />
                  {dict.cancelButton}
                </button>
              ) : null}
            </div>
          </div>

          <div className="cf-surface rounded-[16px] p-4 space-y-2.5 text-xs">
            <h3 className="font-semibold text-[var(--cf-text)]">Supported Formats & Technical Scope</h3>
            <p className="text-[var(--cf-text-secondary)]">{tool.instructions[locale]}</p>
            <div className="flex flex-wrap gap-1">
              {tool.inputFormats.map((fmt) => (
                <span key={fmt} className="rounded bg-[var(--cf-subtle)] px-2 py-0.5 font-mono text-[10px] uppercase">
                  {fmt}
                </span>
              ))}
            </div>
            <p className="text-[11px] text-[var(--cf-text-muted)]">
              Engine: <span className="font-mono">{tool.engine}</span>
            </p>
            <p className="text-[11px] text-[var(--cf-text-muted)]">{tool.limitations[locale]}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default UniversalToolWorkspace;
