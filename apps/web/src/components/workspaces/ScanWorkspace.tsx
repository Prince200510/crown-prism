'use client';

import React, { useEffect, useState } from 'react';
import { Download, Play, Trash2 } from 'lucide-react';
import {
  applyScanFilterInBrowser,
  combineImagesInBrowser,
  imagesToPdfInBrowser
} from '@crownprism/browser-processing';
import type { ToolDefinition } from '@crownprism/shared-types';
import { ProcessingLocationBadge } from '@crownprism/ui';
import { UniversalDropzone } from '@/components/UniversalDropzone';
import { fetchServerJobBytes, postServerFormJob } from '@/lib/apiClient';
import { createManagedBlobUrl, triggerBytesDownload } from '@/lib/download';
import { useCrownStore, type WorkspaceFileEntry } from '@/lib/store';

interface ScannedPage {
  id: string;
  name: string;
  bytes: Uint8Array;
  previewUrl: string;
}

export function ScanWorkspace({ tool }: { tool: ToolDefinition }) {
  const locale = useCrownStore((s) => s.locale);
  const localOnlyMode = useCrownStore((s) => s.localOnlyMode);
  const recordRecentTool = useCrownStore((s) => s.recordRecentTool);

  const [rawPages, setRawPages] = useState<WorkspaceFileEntry[]>([]);
  const [scannedPages, setScannedPages] = useState<ScannedPage[]>([]);
  const [scanMode, setScanMode] = useState<'bw' | 'grayscale' | 'color' | 'receipt' | 'id_card'>('bw');
  const [usePerspectiveServer, setUsePerspectiveServer] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    recordRecentTool(tool.id);
  }, [tool.id, recordRecentTool]);

  const effectiveServer = usePerspectiveServer && !localOnlyMode;

  const handleScanAll = async () => {
    if (rawPages.length === 0) return;
    setProcessing(true);
    setError(null);
    try {
      const processed: ScannedPage[] = [];
      for (const entry of rawPages) {
        if (effectiveServer) {
          const fd = new FormData();
          fd.append('file', entry.file);
          fd.append('scan_mode', scanMode === 'id_card' ? 'color' : scanMode);
          fd.append('auto_crop', 'true');
          const job = await postServerFormJob('/api/v1/images/scan', fd);
          const bytes = await fetchServerJobBytes(job.download_url, job.job_token);
          processed.push({
            id: entry.inspected.id,
            name: job.filename,
            bytes,
            previewUrl: createManagedBlobUrl(bytes, job.mime_type)
          });
        } else {
          const raw = new Uint8Array(await entry.file.arrayBuffer());
          const out = await applyScanFilterInBrowser(
            raw,
            entry.file.name,
            scanMode === 'id_card' ? 'color' : scanMode
          );
          processed.push({
            id: entry.inspected.id,
            name: out.filename,
            bytes: out.bytes,
            previewUrl: createManagedBlobUrl(out.bytes, out.mimeType)
          });
        }
      }

      if (scanMode === 'id_card' && processed.length >= 2) {
        const combined = await combineImagesInBrowser(
          processed.slice(0, 2).map((p) => ({ name: p.name, bytes: p.bytes })),
          'vertical',
          40,
          '#FFFFFF'
        );
        setScannedPages([
          {
            id: `id-card-${Date.now()}`,
            name: 'id-card-layout.png',
            bytes: combined.bytes,
            previewUrl: createManagedBlobUrl(combined.bytes, combined.mimeType)
          }
        ]);
      } else {
        setScannedPages(processed);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Scan processing failed.');
    } finally {
      setProcessing(false);
    }
  };

  const handleExportPdf = async () => {
    if (scannedPages.length === 0) return;
    const pdf = await imagesToPdfInBrowser(
      scannedPages.map((p) => ({ name: p.name, bytes: p.bytes })),
      { paperSize: 'a4', orientation: 'auto', marginPt: 18 }
    );
    triggerBytesDownload(pdf.bytes, 'crown-scan-document.pdf', 'application/pdf');
  };

  return (
    <div className="mx-auto max-w-[1320px] space-y-6 px-4 py-6 lg:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cf-border)] pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{tool.title[locale]}</h1>
          <p className="mt-1 text-sm text-[var(--cf-text-secondary)]">{tool.description[locale]}</p>
        </div>
        <ProcessingLocationBadge location={effectiveServer ? 'server' : 'browser'} locale={locale} />
      </div>

      <UniversalDropzone
        locale={locale}
        accept=".jpg,.jpeg,.png,.webp"
        multiple
        compact={rawPages.length > 0}
        onFilesInspected={(entries) => setRawPages((prev) => [...prev, ...entries])}
      />

      <div className="cf-surface flex flex-wrap items-center gap-3 rounded-[14px] p-4 text-xs">
        <select value={scanMode} onChange={(e) => setScanMode(e.target.value as typeof scanMode)} className="cf-input px-3 py-2">
          <option value="bw">Black &amp; White Clean Scan</option>
          <option value="grayscale">Clean Grayscale</option>
          <option value="color">Shadow-Reduced Color</option>
          <option value="receipt">Receipt High-Contrast</option>
          <option value="id_card">ID Card (Front + Back on 1 Page)</option>
        </select>

        <label className="inline-flex items-center gap-2">
          <input
            type="checkbox"
            disabled={localOnlyMode}
            checked={effectiveServer}
            onChange={(e) => setUsePerspectiveServer(e.target.checked)}
            className="accent-[#7C3AED]"
          />
          Auto Edge Detection &amp; 4-Point Perspective Crop (OpenCV Server)
        </label>

        <button type="button" disabled={rawPages.length === 0 || processing} onClick={handleScanAll} className="cf-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs ml-auto">
          <Play className="h-3.5 w-3.5" /> {processing ? 'Scanning…' : `Process ${rawPages.length} Page(s)`}
        </button>

        {scannedPages.length > 0 ? (
          <button type="button" onClick={handleExportPdf} className="cf-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs">
            <Download className="h-3.5 w-3.5" /> Export Multi-Page PDF
          </button>
        ) : null}
      </div>

      {error ? <p className="text-xs text-[#EF4444]">{error}</p> : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {scannedPages.map((p, idx) => (
          <div key={p.id} className="cf-card rounded-[14px] p-3 space-y-2">
            <img src={p.previewUrl} alt={`Scanned page ${idx + 1}`} className="aspect-[3/4] w-full rounded-[10px] bg-white object-contain" />
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono">Page {idx + 1}</span>
              <div className="flex gap-2">
                <button type="button" onClick={() => triggerBytesDownload(p.bytes, p.name, 'image/jpeg')} className="text-[#7C3AED] hover:underline">JPG</button>
                <button type="button" onClick={() => setScannedPages((prev) => prev.filter((x) => x.id !== p.id))} className="text-[#EF4444]"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default ScanWorkspace;
