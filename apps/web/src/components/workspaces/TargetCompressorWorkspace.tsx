'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  BarChart3,
  CheckCircle2,
  Download,
  Play,
  ShieldAlert,
  Trash2
} from 'lucide-react';
import JSZip from 'jszip';
import {
  compressImageToTargetInBrowser,
  measureEncoderComparisonInBrowser,
  type EncoderBenchmarkRow
} from '@crownprism/browser-processing';
import { getDictionary } from '@crownprism/design-system';
import { formatBytes } from '@crownprism/file-validation';
import type { ProcessingProgress, ToolDefinition } from '@crownprism/shared-types';
import { ComparisonSlider, HonestProgressBar, ProcessingLocationBadge } from '@crownprism/ui';
import { UniversalDropzone } from '@/components/UniversalDropzone';
import { fetchServerJobBytes, postServerFormJob } from '@/lib/apiClient';
import { createManagedBlobUrl, triggerBytesDownload } from '@/lib/download';
import { useCrownStore, type WorkspaceFileEntry } from '@/lib/store';

const SIZE_PRESETS_KB = [10, 20, 30, 50, 100, 150, 200, 300, 500, 1024, 2048, 5120, 10240];

interface CompressedArtifact {
  id: string;
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
  originalSize: number;
  width?: number;
  height?: number;
  qualityApplied?: number;
  warnings: string[];
  constraintMessage?: string;
  beforeUrl?: string;
  previewUrl?: string;
}

export function TargetCompressorWorkspace({ tool }: { tool: ToolDefinition }) {
  const locale = useCrownStore((s) => s.locale);
  const localOnlyMode = useCrownStore((s) => s.localOnlyMode);
  const stagedFiles = useCrownStore((s) => s.stagedFiles);
  const recordRecentTool = useCrownStore((s) => s.recordRecentTool);
  const dict = getDictionary(locale);

  const isPdf = tool.id === 'compress-pdf';
  const [entries, setEntries] = useState<WorkspaceFileEntry[]>(() =>
    stagedFiles.filter((f) => tool.inputFormats.includes(f.inspected.detectedFormat))
  );
  const [targetKb, setTargetKb] = useState(isPdf ? 500 : 50);
  const [minKb, setMinKb] = useState(0);
  const [format, setFormat] = useState<'jpg' | 'webp' | 'png'>('jpg');
  const [allowResize, setAllowResize] = useState(true);
  const [pdfPreset, setPdfPreset] = useState<'lossless' | 'balanced' | 'strong' | 'custom'>('balanced');
  const [imageDpi, setImageDpi] = useState(150);
  const [jpegQuality, setJpegQuality] = useState(75);
  const [grayscale, setGrayscale] = useState(false);
  const [linearize, setLinearize] = useState(true);

  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<ProcessingProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<CompressedArtifact[]>([]);
  const [activePreviewId, setActivePreviewId] = useState<string | null>(null);
  const [encoderBench, setEncoderBench] = useState<EncoderBenchmarkRow[] | null>(null);
  const [benching, setBenching] = useState(false);

  useEffect(() => {
    recordRecentTool(tool.id);
  }, [tool.id, recordRecentTool]);

  useEffect(() => {
    return () => {
      for (const item of results) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
        if (item.beforeUrl) URL.revokeObjectURL(item.beforeUrl);
      }
    };
  }, [results]);

  const blocked = isPdf && localOnlyMode;
  const primaryEntry = entries[0] ?? null;

  const handleBenchmarkEncoders = async () => {
    if (!primaryEntry || isPdf) return;
    setBenching(true);
    setError(null);
    try {
      const raw = new Uint8Array(await primaryEntry.file.arrayBuffer());
      const rows = await measureEncoderComparisonInBrowser(raw, primaryEntry.file.name, 82);
      setEncoderBench(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Encoder comparison failed.');
    } finally {
      setBenching(false);
    }
  };

  const handleCompress = async () => {
    if (entries.length === 0 || blocked) return;
    setProcessing(true);
    setError(null);
    setResults([]);
    try {
      if (!isPdf) {
        const nextResults: CompressedArtifact[] = [];
        for (let i = 0; i < entries.length; i++) {
          const item = entries[i]!;
          const raw = new Uint8Array(await item.file.arrayBuffer());
          const out = await compressImageToTargetInBrowser(raw, item.file.name, {
            targetMaxBytes: targetKb * 1024,
            targetMinBytes: minKb > 0 ? minKb * 1024 : undefined,
            format,
            allowResize,
            onProgress: (p) =>
              setProgress(
                entries.length > 1
                  ? {
                      stage: `Compressing image ${i + 1} of ${entries.length} (${item.file.name})`,
                      determinate: true,
                      current: i + 1,
                      total: entries.length
                    }
                  : p
              )
          });
          nextResults.push({
            id: item.inspected.id,
            bytes: out.bytes,
            filename: out.filename,
            mimeType: out.mimeType,
            originalSize: out.originalSize,
            width: out.width,
            height: out.height,
            qualityApplied: out.qualityApplied,
            warnings: out.warnings,
            constraintMessage: out.constraintMessage,
            beforeUrl: URL.createObjectURL(item.file),
            previewUrl: createManagedBlobUrl(out.bytes, out.mimeType)
          });
        }
        setResults(nextResults);
        setActivePreviewId(nextResults[0]?.id ?? null);
      } else if (primaryEntry) {
        setProgress({ stage: 'Optimizing PDF streams and embedded images', determinate: false });
        const fd = new FormData();
        fd.append('file', primaryEntry.file);
        fd.append('preset', pdfPreset);
        fd.append('target_size_kb', String(pdfPreset === 'custom' ? targetKb : 0));
        fd.append('image_dpi', String(imageDpi));
        fd.append('jpeg_quality', String(jpegQuality));
        fd.append('grayscale', String(grayscale));
        fd.append('strip_metadata', 'true');
        fd.append('linearize', String(linearize));
        const job = await postServerFormJob('/api/v1/pdf/compress', fd);
        const bytes = await fetchServerJobBytes(job.download_url, job.job_token);
        const artifact: CompressedArtifact = {
          id: primaryEntry.inspected.id,
          bytes,
          filename: job.filename,
          mimeType: job.mime_type,
          originalSize: job.original_size ?? primaryEntry.file.size,
          qualityApplied: job.quality_applied ?? undefined,
          warnings: job.warnings,
          constraintMessage: job.constraint_message ?? undefined
        };
        setResults([artifact]);
        setActivePreviewId(artifact.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Compression failed.');
    } finally {
      setProcessing(false);
      setProgress(null);
    }
  };

  const handleDownloadAllZip = async () => {
    if (results.length === 0) return;
    const zip = new JSZip();
    for (const r of results) {
      zip.file(r.filename, r.bytes);
    }
    const zipBytes = await zip.generateAsync({ type: 'uint8array' });
    triggerBytesDownload(zipBytes, `crownprism-compressed-${results.length}-files.zip`, 'application/zip');
  };

  const activeResult = results.find((r) => r.id === activePreviewId) ?? results[0] ?? null;
  const activeSavedPct = activeResult
    ? (((activeResult.originalSize - activeResult.bytes.length) / Math.max(1, activeResult.originalSize)) * 100).toFixed(1)
    : null;

  const totalOrig = results.reduce((sum, r) => sum + r.originalSize, 0);
  const totalNew = results.reduce((sum, r) => sum + r.bytes.length, 0);
  const totalSavedPct =
    results.length > 0 ? (((totalOrig - totalNew) / Math.max(1, totalOrig)) * 100).toFixed(1) : null;

  return (
    <div className="mx-auto max-w-[1360px] space-y-5 px-4 py-5 lg:px-6">
      <div className="flex flex-col gap-3 border-b border-[var(--cf-border)] pb-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{tool.title[locale]}</h1>
          <p className="mt-1 text-sm text-[var(--cf-text-secondary)]">{tool.description[locale]}</p>
        </div>
        <ProcessingLocationBadge location={isPdf ? 'server' : 'browser'} locale={locale} />
      </div>

      {blocked ? (
        <div className="flex items-start gap-2.5 rounded-[14px] border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-4 text-xs text-[#B45309] dark:text-[#FCD34D]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{dict.localOnlyBlockedMsg}</span>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <UniversalDropzone
            locale={locale}
            accept={isPdf ? '.pdf' : '.jpg,.jpeg,.png,.webp,.bmp'}
            multiple={!isPdf}
            compact={entries.length > 0}
            onFilesInspected={(next) => {
              setEntries((prev) => (isPdf ? next.slice(0, 1) : [...prev, ...next]));
              setResults([]);
              setEncoderBench(null);
              setError(null);
            }}
          />

          {entries.length > 0 ? (
            <div className="cf-surface rounded-[16px] p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--cf-text)]">
                  Queue ({entries.length} {entries.length === 1 ? 'file' : 'files'})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setEntries([]);
                    setResults([]);
                    setEncoderBench(null);
                  }}
                  className="text-[var(--cf-text-muted)] hover:text-[#EF4444]"
                >
                  Clear
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {entries.map((item) => (
                  <span
                    key={item.inspected.id}
                    className="cf-inset inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px]"
                  >
                    <span className="max-w-[160px] truncate font-medium">{item.file.name}</span>
                    <span className="font-mono text-[10px] text-[var(--cf-text-muted)] cf-tabular">
                      {formatBytes(item.file.size)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEntries((prev) => prev.filter((x) => x.inspected.id !== item.inspected.id))}
                      aria-label={`Remove ${item.file.name}`}
                      className="text-[var(--cf-text-muted)] hover:text-[#EF4444]"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          {processing && progress ? <HonestProgressBar progress={progress} /> : null}
          {error ? <p className="rounded-[12px] bg-[#EF4444]/10 p-3 text-xs text-[#EF4444]">{error}</p> : null}

          {results.length > 1 ? (
            <div className="cf-surface rounded-[18px] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs">
                  <span className="font-semibold text-[var(--cf-text)]">
                    Batch Complete ({results.length} images)
                  </span>
                  <span className="ml-2 font-mono text-[#10B981] cf-tabular">
                    {formatBytes(totalOrig)} → {formatBytes(totalNew)} ({totalSavedPct}% saved)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadAllZip}
                  className="cf-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs"
                >
                  <Archive className="h-3.5 w-3.5" /> Download All ZIP
                </button>
              </div>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {results.map((r) => (
                  <div
                    key={r.id}
                    onClick={() => setActivePreviewId(r.id)}
                    className={`flex cursor-pointer items-center justify-between gap-2 rounded-[11px] border px-3 py-2 text-xs transition ${
                      activeResult?.id === r.id
                        ? 'border-[#7C3AED] bg-[#7C3AED]/10'
                        : 'border-[var(--cf-border)] bg-[var(--cf-surface)]'
                    }`}
                  >
                    <span className="truncate font-medium">{r.filename}</span>
                    <div className="flex shrink-0 items-center gap-2 font-mono text-[11px] cf-tabular">
                      <span className="text-[var(--cf-text-muted)]">{formatBytes(r.originalSize)}</span>
                      <span>→</span>
                      <span className="font-semibold text-[#10B981]">{formatBytes(r.bytes.length)}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          triggerBytesDownload(r.bytes, r.filename, r.mimeType);
                        }}
                        aria-label={`Download ${r.filename}`}
                        className="rounded-md p-1 hover:bg-[var(--cf-subtle)]"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {activeResult ? (
            <div className="cf-surface rounded-[18px] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-[#10B981]" />
                  <span className="text-sm font-semibold">{activeResult.filename}</span>
                </div>
                <button
                  type="button"
                  onClick={() => triggerBytesDownload(activeResult.bytes, activeResult.filename, activeResult.mimeType)}
                  className="cf-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                >
                  <Download className="h-4 w-4" /> Download
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="cf-inset rounded-[12px] p-2.5">
                  <div className="text-[11px] text-[var(--cf-text-secondary)]">Original</div>
                  <div className="font-mono text-sm font-semibold cf-tabular">{formatBytes(activeResult.originalSize)}</div>
                </div>
                <div className="cf-inset rounded-[12px] p-2.5">
                  <div className="text-[11px] text-[var(--cf-text-secondary)]">New Size</div>
                  <div className="font-mono text-sm font-semibold text-[#10B981] cf-tabular">{formatBytes(activeResult.bytes.length)}</div>
                </div>
                <div className="cf-inset rounded-[12px] p-2.5">
                  <div className="text-[11px] text-[var(--cf-text-secondary)]">Saved</div>
                  <div className="font-mono text-sm font-semibold cf-tabular">{activeSavedPct}%</div>
                </div>
                <div className="cf-inset rounded-[12px] p-2.5">
                  <div className="text-[11px] text-[var(--cf-text-secondary)]">Quality / Dim</div>
                  <div className="font-mono text-xs font-semibold cf-tabular">
                    {activeResult.qualityApplied ? `Q${activeResult.qualityApplied}` : 'Auto'}
                    {activeResult.width && activeResult.height ? ` · ${activeResult.width}×${activeResult.height}` : ''}
                  </div>
                </div>
              </div>

              {activeResult.constraintMessage ? (
                <div className="flex items-start gap-2 rounded-[12px] border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-3 text-xs text-[#B45309] dark:text-[#FCD34D]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{activeResult.constraintMessage}</span>
                </div>
              ) : null}

              {activeResult.beforeUrl && activeResult.previewUrl ? (
                <ComparisonSlider
                  beforeUrl={activeResult.beforeUrl}
                  afterUrl={activeResult.previewUrl}
                  beforeMeta={formatBytes(activeResult.originalSize)}
                  afterMeta={formatBytes(activeResult.bytes.length)}
                />
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="space-y-4 lg:col-span-5">
          <div className="cf-surface rounded-[18px] p-5 space-y-4">
            <h2 className="text-sm font-semibold">Target Size Controls</h2>

            {isPdf ? (
              <div className="space-y-3">
                <select value={pdfPreset} onChange={(e) => setPdfPreset(e.target.value as typeof pdfPreset)} className="cf-input w-full px-3 py-2 text-xs">
                  <option value="lossless">Lossless Structure Optimization</option>
                  <option value="balanced">Balanced (150 DPI, Quality 75)</option>
                  <option value="strong">Strong (100 DPI, Quality 55)</option>
                  <option value="custom">Custom Target Size &amp; DPI</option>
                </select>
                {pdfPreset === 'custom' ? (
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <label className="space-y-1">
                      <span>Image DPI</span>
                      <input type="number" min={50} max={300} value={imageDpi} onChange={(e) => setImageDpi(Number(e.target.value))} className="cf-input w-full px-3 py-1.5 font-mono" />
                    </label>
                    <label className="space-y-1">
                      <span>JPEG Quality</span>
                      <input type="number" min={20} max={95} value={jpegQuality} onChange={(e) => setJpegQuality(Number(e.target.value))} className="cf-input w-full px-3 py-1.5 font-mono" />
                    </label>
                  </div>
                ) : null}
                <div className="flex flex-wrap gap-4 text-xs">
                  <label className="inline-flex items-center gap-2">
                    <input type="checkbox" checked={grayscale} onChange={(e) => setGrayscale(e.target.checked)} className="accent-[#7C3AED]" />
                    Grayscale images
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input type="checkbox" checked={linearize} onChange={(e) => setLinearize(e.target.checked)} className="accent-[#7C3AED]" />
                    Linearize for web
                  </label>
                </div>
              </div>
            ) : null}

            {(!isPdf || pdfPreset === 'custom') ? (
              <div className="space-y-2.5">
                <label className="text-xs font-medium">Quick Target Size Presets</label>
                <div className="flex flex-wrap gap-1.5">
                  {SIZE_PRESETS_KB.map((kb) => (
                    <button
                      key={kb}
                      type="button"
                      onClick={() => {
                        setTargetKb(kb);
                        if (isPdf) setPdfPreset('custom');
                      }}
                      className={`rounded-full px-2.5 py-1 font-mono text-[11px] transition cf-tabular ${
                        targetKb === kb
                          ? 'bg-[#7C3AED] text-white shadow-sm'
                          : 'border border-[var(--cf-border)] bg-[var(--cf-surface)] hover:border-[#7C3AED]/45'
                      }`}
                    >
                      {kb >= 1024 ? `${kb / 1024} MB` : `${kb} KB`}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span>Max Target (KB)</span>
                    <input type="number" min={5} value={targetKb} onChange={(e) => setTargetKb(Number(e.target.value))} className="cf-input w-full px-3 py-2 font-mono" />
                  </label>
                  {!isPdf ? (
                    <label className="space-y-1">
                      <span>Optional Min (KB)</span>
                      <input type="number" min={0} value={minKb} onChange={(e) => setMinKb(Number(e.target.value))} className="cf-input w-full px-3 py-2 font-mono" />
                    </label>
                  ) : null}
                </div>
              </div>
            ) : null}

            {!isPdf ? (
              <div className="space-y-3 text-xs">
                <label className="block space-y-1">
                  <span>Encoder Format</span>
                  <select value={format} onChange={(e) => setFormat(e.target.value as typeof format)} className="cf-input w-full px-3 py-2">
                    <option value="jpg">JPEG (Best for photos under KB limit)</option>
                    <option value="webp">WebP (Smallest modern web size)</option>
                    <option value="png">PNG (Lossless)</option>
                  </select>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input type="checkbox" checked={allowResize} onChange={(e) => setAllowResize(e.target.checked)} className="accent-[#7C3AED]" />
                  Allow automatic dimension downscaling only when required
                </label>
              </div>
            ) : null}

            <button
              type="button"
              disabled={entries.length === 0 || processing || blocked}
              onClick={handleCompress}
              className="cf-btn-primary inline-flex w-full items-center justify-center gap-2 px-4 py-2.5 text-sm"
            >
              <Play className="h-4 w-4" />
              {processing
                ? 'Searching optimal encoding…'
                : entries.length > 1
                  ? `Compress ${entries.length} Images to Target`
                  : 'Compress to Target'}
            </button>
          </div>

          {!isPdf && primaryEntry ? (
            <div className="cf-surface rounded-[18px] p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold">
                  <BarChart3 className="h-4 w-4 text-[#7C3AED]" />
                  <span>Live Encoder Comparison</span>
                </div>
                <button
                  type="button"
                  disabled={benching}
                  onClick={handleBenchmarkEncoders}
                  className="cf-btn-secondary px-2.5 py-1 text-[11px]"
                >
                  {benching ? 'Measuring…' : encoderBench ? 'Re-Measure' : 'Compare Encoders'}
                </button>
              </div>

              {!encoderBench ? (
                <p className="text-[11px] text-[var(--cf-text-secondary)]">
                  Encode this image locally into JPEG, WebP, and PNG at Q82 to see real byte sizes before choosing an encoder.
                </p>
              ) : (
                <div className="space-y-2">
                  {(() => {
                    const maxBytes = Math.max(1, ...encoderBench.map((r) => r.bytes));
                    const minBytes = Math.min(...encoderBench.map((r) => r.bytes));
                    return encoderBench.map((row) => {
                      const pct = Math.max(6, Math.round((row.bytes / maxBytes) * 100));
                      const isSmallest = row.bytes === minBytes;
                      return (
                        <button
                          key={row.format}
                          type="button"
                          onClick={() => setFormat(row.format)}
                          className={`block w-full rounded-[12px] border p-2.5 text-left transition ${
                            format === row.format
                              ? 'border-[#7C3AED] bg-[#7C3AED]/8'
                              : 'border-[var(--cf-border)] bg-[var(--cf-surface)] hover:border-[#7C3AED]/40'
                          }`}
                        >
                          <div className="flex items-center justify-between font-mono text-[11px] cf-tabular">
                            <span className="font-semibold uppercase">
                              {row.format}
                              {isSmallest ? (
                                <span className="ml-1.5 rounded-full bg-[#10B981]/15 px-1.5 py-0.5 text-[9px] text-[#059669] dark:text-[#34D399]">
                                  Smallest
                                </span>
                              ) : null}
                            </span>
                            <span>
                              {formatBytes(row.bytes)} ({row.savedPercent >= 0 ? `-${row.savedPercent}%` : `+${Math.abs(row.savedPercent)}%`})
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--cf-subtle)]">
                            <div
                              className={`h-full rounded-full ${isSmallest ? 'bg-[#10B981]' : 'bg-[#7C3AED]'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </button>
                      );
                    });
                  })()}
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default TargetCompressorWorkspace;
