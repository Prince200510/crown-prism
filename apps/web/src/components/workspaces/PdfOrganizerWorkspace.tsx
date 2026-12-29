'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Download,
  FilePlus2,
  Files,
  GripVertical,
  LayoutGrid,
  Play,
  Plus,
  RotateCw,
  Trash2
} from 'lucide-react';
import {
  inspectPdfPagesInBrowser,
  mergePdfsInBrowser,
  organizePdfInBrowser,
  renderPdfPagesBatch,
  splitPdfInBrowser,
  type MergePageSpec,
  type PaperSizeKey
} from '@crownprism/browser-processing';
import { formatBytes, inspectBrowserFile } from '@crownprism/file-validation';
import type { ProcessingProgress, ToolDefinition } from '@crownprism/shared-types';
import { HonestProgressBar, ProcessingLocationBadge, SkeletonBlock } from '@crownprism/ui';
import { UniversalDropzone } from '@/components/UniversalDropzone';
import { fetchServerJobBytes, postServerFormJob } from '@/lib/apiClient';
import { triggerBytesDownload } from '@/lib/download';
import { useCrownStore, type WorkspaceFileEntry } from '@/lib/store';

interface MergeDocumentCard {
  fileId: string;
  entry: WorkspaceFileEntry;
  pageCount: number;
  rotation: number;
  coverUrl?: string;
}

interface VisualPageCard {
  uid: string;
  fileId: string;
  pageIndex: number;
  sourceName: string;
  rotation: number;
  isBlank: boolean;
  detectedBlank?: boolean;
  pixelHash?: string;
  thumbnailUrl?: string;
}

export function PdfOrganizerWorkspace({ tool }: { tool: ToolDefinition }) {
  const locale = useCrownStore((s) => s.locale);
  const localOnlyMode = useCrownStore((s) => s.localOnlyMode);
  const stagedFiles = useCrownStore((s) => s.stagedFiles);
  const recordRecentTool = useCrownStore((s) => s.recordRecentTool);

  const isMerge = tool.id === 'merge-pdf';
  const isSplit = tool.id === 'split-pdf';

  const [viewMode, setViewMode] = useState<'files' | 'pages'>(isMerge ? 'files' : 'pages');
  const [docs, setDocs] = useState<MergeDocumentCard[]>([]);
  const [pages, setPages] = useState<VisualPageCard[]>([]);
  const [selectedSplitPages, setSelectedSplitPages] = useState<number[]>([]);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const [paperSize, setPaperSize] = useState<PaperSizeKey>('original');
  const [splitMode, setSplitMode] = useState<'ranges' | 'every_n' | 'each_page' | 'odd' | 'even' | 'bookmarks' | 'max_size'>('ranges');
  const [splitExpr, setSplitExpr] = useState('1-2');
  const [everyN, setEveryN] = useState(2);
  const [maxSizeKb, setMaxSizeKb] = useState(500);
  const [layoutMode, setLayoutMode] = useState<'standard' | 'reverse' | 'nup_2' | 'nup_4' | 'booklet' | 'interleave'>('standard');
  const [marginPt, setMarginPt] = useState(0);
  const [cropInsetPt, setCropInsetPt] = useState(0);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<ProcessingProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<{ bytes: Uint8Array; filename: string; mimeType: string; pageCount?: number } | null>(null);

  const initializedFromStaged = useRef(false);
  const quickAddRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    recordRecentTool(tool.id);
  }, [tool.id, recordRecentTool]);

  const appendEntries = async (entries: WorkspaceFileEntry[]) => {
    const accepted = entries.filter((e) => tool.inputFormats.includes(e.inspected.detectedFormat));
    if (accepted.length === 0) return;

    const replaceAll = tool.limits.maxFiles === 1;
    const toProcess = replaceAll ? accepted.slice(0, 1) : accepted;
    const newDocs: MergeDocumentCard[] = [];
    const newPages: VisualPageCard[] = [];

    for (const entry of toProcess) {
      const fileId = entry.inspected.id;
      const raw = new Uint8Array(await entry.file.arrayBuffer());
      if (entry.inspected.detectedFormat === 'pdf') {
        try {
          const info = await inspectPdfPagesInBrowser(raw);
          const count = info.pageCount;
          newDocs.push({ fileId, entry, pageCount: count, rotation: 0 });
          for (let p = 0; p < count; p++) {
            newPages.push({
              uid: `${fileId}-p${p}-${Math.random().toString(36).slice(2, 6)}`,
              fileId,
              pageIndex: p,
              sourceName: entry.file.name,
              rotation: 0,
              isBlank: false
            });
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : `Unable to open ${entry.file.name}.`);
        }
      } else {
        const imgUrl = URL.createObjectURL(entry.file);
        newDocs.push({ fileId, entry, pageCount: 1, rotation: 0, coverUrl: imgUrl });
        newPages.push({
          uid: `${fileId}-img-${Math.random().toString(36).slice(2, 6)}`,
          fileId,
          pageIndex: 0,
          sourceName: entry.file.name,
          rotation: 0,
          isBlank: false,
          thumbnailUrl: imgUrl
        });
      }
    }

    setDocs((prev) => (replaceAll ? newDocs : [...prev, ...newDocs]));
    setPages((prev) => (replaceAll ? newPages : [...prev, ...newPages]));
    setOutput(null);
    setError(null);

    for (const docCard of newDocs) {
      if (docCard.entry.inspected.detectedFormat !== 'pdf') continue;
      try {
        const raw = new Uint8Array(await docCard.entry.file.arrayBuffer());
        const pagesToRender = Array.from({ length: Math.min(docCard.pageCount, 30) }, (_, i) => i + 1);
        const snapshots = await renderPdfPagesBatch(raw, pagesToRender, 0.38, 'image/jpeg', 0.8);
        const cover = snapshots[0]?.dataUrl;
        if (cover) {
          setDocs((prev) => prev.map((d) => (d.fileId === docCard.fileId ? { ...d, coverUrl: cover } : d)));
        }
        const byPage = new Map(snapshots.map((s) => [s.pageNumber - 1, s]));
        setPages((prev) =>
          prev.map((pg) => {
            if (pg.fileId !== docCard.fileId) return pg;
            const snap = byPage.get(pg.pageIndex);
            if (!snap) return pg;
            return {
              ...pg,
              thumbnailUrl: snap.dataUrl,
              detectedBlank: snap.isBlank,
              pixelHash: snap.pixelHash
            };
          })
        );
      } catch {
        void 0;
      }
    }
  };

  useEffect(() => {
    if (initializedFromStaged.current) return;
    initializedFromStaged.current = true;
    const initial = stagedFiles.filter((f) => tool.inputFormats.includes(f.inspected.detectedFormat));
    if (initial.length > 0) {
      void appendEntries(initial);
    }
  }, [stagedFiles, tool.inputFormats]);

  const reorderDocs = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= docs.length || toIdx >= docs.length) return;
    const nextDocs = [...docs];
    const [moved] = nextDocs.splice(fromIdx, 1);
    if (!moved) return;
    nextDocs.splice(toIdx, 0, moved);
    setDocs(nextDocs);
    const orderMap = new Map(nextDocs.map((d, i) => [d.fileId, i]));
    setPages((prev) =>
      [...prev].sort((a, b) => {
        const ia = orderMap.get(a.fileId) ?? 9999;
        const ib = orderMap.get(b.fileId) ?? 9999;
        return ia - ib;
      })
    );
  };

  const rotateDoc = (fileId: string) => {
    setDocs((prev) => prev.map((d) => (d.fileId === fileId ? { ...d, rotation: (d.rotation + 90) % 360 } : d)));
    setPages((prev) => prev.map((p) => (p.fileId === fileId ? { ...p, rotation: (p.rotation + 90) % 360 } : p)));
  };

  const removeDoc = (fileId: string) => {
    setDocs((prev) => prev.filter((d) => d.fileId !== fileId));
    setPages((prev) => prev.filter((p) => p.fileId !== fileId));
  };

  const reorderPages = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= pages.length || toIdx >= pages.length) return;
    setPages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      if (moved) next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const rotatePage = (uid: string) => {
    setPages((prev) => prev.map((p) => (p.uid === uid ? { ...p, rotation: (p.rotation + 90) % 360 } : p)));
  };

  const duplicatePage = (index: number) => {
    setPages((prev) => {
      const target = prev[index];
      if (!target) return prev;
      const copy = [...prev];
      copy.splice(index + 1, 0, { ...target, uid: `${target.uid}-dup-${Date.now()}` });
      return copy;
    });
  };

  const deletePage = (uid: string) => {
    setPages((prev) => prev.filter((p) => p.uid !== uid));
  };

  const insertBlankPage = () => {
    setViewMode('pages');
    setPages((prev) => [
      ...prev,
      {
        uid: `blank-${Date.now()}`,
        fileId: '__blank__',
        pageIndex: 0,
        sourceName: 'Blank Page',
        rotation: 0,
        isBlank: true
      }
    ]);
  };

  const toggleSplitPageClick = (pageNumber: number) => {
    setSplitMode('ranges');
    setSelectedSplitPages((prev) => {
      const next = prev.includes(pageNumber)
        ? prev.filter((p) => p !== pageNumber)
        : [...prev, pageNumber].sort((a, b) => a - b);
      if (next.length > 0) {
        setSplitExpr(next.join(','));
      }
      return next;
    });
  };

  const handleExecute = async () => {
    if (docs.length === 0) return;
    setError(null);
    setOutput(null);
    setProcessing(true);
    try {
      const loaded = await Promise.all(
        docs.map(async (d) => ({
          fileId: d.fileId,
          name: d.entry.file.name,
          bytes: new Uint8Array(await d.entry.file.arrayBuffer()),
          rotation: d.rotation,
          pageCount: d.pageCount
        }))
      );

      if (isMerge) {
        const indexByFileId = new Map(loaded.map((l, idx) => [l.fileId, idx]));
        let specs: MergePageSpec[];
        if (viewMode === 'files') {
          specs = [];
          loaded.forEach((docItem, sIdx) => {
            for (let p = 0; p < docItem.pageCount; p++) {
              specs.push({ sourceIndex: sIdx, pageIndex: p, rotation: docItem.rotation });
            }
          });
        } else {
          specs = pages.map((p) => ({
            sourceIndex: p.isBlank ? -1 : (indexByFileId.get(p.fileId) ?? 0),
            pageIndex: p.pageIndex,
            rotation: p.rotation,
            isBlank: p.isBlank
          }));
        }
        const res = await mergePdfsInBrowser(
          loaded.map((l) => ({ name: l.name, bytes: l.bytes })),
          { paperSize, pageSpecs: specs, onProgress: (p) => setProgress(p) }
        );
        setOutput({ bytes: res.bytes, filename: res.filename, mimeType: res.mimeType, pageCount: res.pageCount });
      } else if (isSplit) {
        if (splitMode === 'bookmarks') {
          if (localOnlyMode) {
            throw new Error('Bookmark splitting requires temporary server processing. Disable Local-Only Mode or choose another split mode.');
          }
          setProgress({ stage: 'Splitting PDF by bookmarks on server', determinate: false });
          const fd = new FormData();
          fd.append('file', docs[0]!.entry.file);
          fd.append('mode', 'bookmarks');
          const job = await postServerFormJob('/api/v1/pdf/split', fd);
          const bytes = await fetchServerJobBytes(job.download_url, job.job_token);
          setOutput({ bytes, filename: job.filename, mimeType: job.mime_type, pageCount: job.page_count ?? undefined });
        } else {
          const res = await splitPdfInBrowser(loaded[0]!.bytes, loaded[0]!.name, {
            mode: splitMode,
            expression: splitExpr,
            everyN,
            maxSizeKb,
            onProgress: (p) => setProgress(p)
          });
          setOutput({ bytes: res.bytes, filename: res.filename, mimeType: res.mimeType, pageCount: res.pageCount });
        }
      } else {
        const res = await organizePdfInBrowser(
          loaded.map((l) => ({ name: l.name, bytes: l.bytes })),
          {
            pageOrder: pages.filter((p) => !p.isBlank).map((p) => ({ pageIndex: p.pageIndex, rotation: p.rotation })),
            layoutMode,
            marginPt,
            cropInsetPt,
            onProgress: (p) => setProgress(p)
          }
        );
        setOutput({ bytes: res.bytes, filename: res.filename, mimeType: res.mimeType, pageCount: res.pageCount });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF operation failed.');
    } finally {
      setProcessing(false);
      setProgress(null);
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-6 px-4 py-6 lg:px-6">
      <div className="flex flex-col gap-3 border-b border-[var(--cf-border)] pb-5 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{tool.title[locale]}</h1>
          <p className="mt-1 text-sm text-[var(--cf-text-secondary)]">{tool.description[locale]}</p>
        </div>
        <ProcessingLocationBadge location={splitMode === 'bookmarks' ? 'server' : 'browser'} locale={locale} />
      </div>

      {docs.length === 0 ? (
        <UniversalDropzone
          locale={locale}
          accept={tool.inputFormats.map((f) => `.${f}`).join(',')}
          multiple={tool.limits.maxFiles > 1}
          onFilesInspected={(entries) => void appendEntries(entries)}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {isMerge ? (
                  <div className="inline-flex rounded-[12px] border border-[var(--cf-border-strong)] bg-[var(--cf-surface)] p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setViewMode('files')}
                      className={`inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 font-medium transition ${
                        viewMode === 'files' ? 'bg-[#7C3AED] text-white' : 'text-[var(--cf-text-secondary)]'
                      }`}
                    >
                      <Files className="h-3.5 w-3.5" />
                      By File ({docs.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('pages')}
                      className={`inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 font-medium transition ${
                        viewMode === 'pages' ? 'bg-[#7C3AED] text-white' : 'text-[var(--cf-text-secondary)]'
                      }`}
                    >
                      <LayoutGrid className="h-3.5 w-3.5" />
                      By Page ({pages.length})
                    </button>
                  </div>
                ) : (
                  <span className="text-xs font-semibold uppercase tracking-wider text-[var(--cf-text-secondary)]">
                    {isSplit ? `Click pages to select (${pages.length} total)` : `Drag pages to reorder (${pages.length} pages)`}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={quickAddRef}
                  type="file"
                  multiple={tool.limits.maxFiles > 1}
                  accept={tool.inputFormats.map((f) => `.${f}`).join(',')}
                  className="hidden"
                  onChange={async (e) => {
                    const selected = Array.from(e.target.files ?? []);
                    e.target.value = '';
                    const inspectedEntries: WorkspaceFileEntry[] = [];
                    for (const file of selected) {
                      inspectedEntries.push({ inspected: await inspectBrowserFile(file), file });
                    }
                    await appendEntries(inspectedEntries);
                  }}
                />
                {tool.limits.maxFiles > 1 ? (
                  <button
                    type="button"
                    onClick={() => quickAddRef.current?.click()}
                    className="cf-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add PDF / Image
                  </button>
                ) : null}
                {!isSplit ? (
                  <>
                    <button type="button" onClick={insertBlankPage} className="cf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs">
                      <FilePlus2 className="h-3.5 w-3.5" /> Blank Page
                    </button>
                    {viewMode === 'pages' ? (
                      <>
                        <button type="button" onClick={() => setPages((prev) => prev.filter((p) => !p.detectedBlank))} className="cf-btn-secondary px-2.5 py-1.5 text-xs">
                          Remove Blank
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const seen = new Set<string>();
                            setPages((prev) =>
                              prev.filter((p) => {
                                if (!p.pixelHash) return true;
                                if (seen.has(p.pixelHash)) return false;
                                seen.add(p.pixelHash);
                                return true;
                              })
                            );
                          }}
                          className="cf-btn-secondary px-2.5 py-1.5 text-xs"
                        >
                          Remove Duplicates
                        </button>
                      </>
                    ) : null}
                  </>
                ) : null}
              </div>
            </div>

            {isMerge && viewMode === 'files' ? (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
                {docs.map((d, idx) => (
                  <div
                    key={d.fileId}
                    draggable
                    onDragStart={() => setDragIndex(idx)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverIndex(idx);
                    }}
                    onDragLeave={() => setDragOverIndex(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragIndex !== null) reorderDocs(dragIndex, idx);
                      setDragIndex(null);
                      setDragOverIndex(null);
                    }}
                    onDragEnd={() => {
                      setDragIndex(null);
                      setDragOverIndex(null);
                    }}
                    className={`cf-card flex cursor-grab flex-col justify-between rounded-[12px] p-2 transition active:cursor-grabbing ${
                      dragOverIndex === idx ? 'ring-2 ring-[#7C3AED] border-[#7C3AED]' : ''
                    }`}
                  >
                    <div>
                      <div className="mb-1.5 flex items-center justify-between text-[11px]">
                        <span className="inline-flex items-center gap-0.5 font-mono font-semibold text-[#7C3AED]">
                          <GripVertical className="h-3 w-3 text-[var(--cf-text-muted)]" />
                          File #{idx + 1}
                        </span>
                        <span className="rounded bg-[var(--cf-subtle)] px-1.5 py-0.5 font-mono text-[10px] cf-tabular">
                          {d.pageCount}p
                        </span>
                      </div>
                      <div className="relative flex h-36 items-center justify-center overflow-hidden rounded-[8px] border border-[var(--cf-border)] bg-white p-1">
                        {d.coverUrl ? (
                          <img
                            src={d.coverUrl}
                            alt={d.entry.file.name}
                            style={{ transform: `rotate(${d.rotation}deg)` }}
                            className="pointer-events-none h-full w-full object-contain transition-transform"
                          />
                        ) : (
                          <SkeletonBlock className="h-full w-full rounded-[6px]" />
                        )}
                      </div>
                      <p className="mt-1.5 truncate text-[11px] font-semibold text-[var(--cf-text)]" title={d.entry.file.name}>
                        {d.entry.file.name}
                      </p>
                      <p className="font-mono text-[10px] text-[var(--cf-text-secondary)] cf-tabular">
                        {formatBytes(d.entry.file.size)}
                        {d.rotation > 0 ? ` · ${d.rotation}°` : ''}
                      </p>
                    </div>
                    <div className="mt-2 flex items-center justify-between border-t border-[var(--cf-border)] pt-1.5">
                      <div className="flex items-center gap-0.5">
                        <button type="button" onClick={() => reorderDocs(idx, idx - 1)} disabled={idx === 0} aria-label="Move file earlier" className="rounded p-1 hover:bg-[var(--cf-subtle)] disabled:opacity-35">
                          <ArrowLeft className="h-3 w-3" />
                        </button>
                        <button type="button" onClick={() => reorderDocs(idx, idx + 1)} disabled={idx === docs.length - 1} aria-label="Move file later" className="rounded p-1 hover:bg-[var(--cf-subtle)] disabled:opacity-35">
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </div>
                      <div className="flex items-center gap-0.5">
                        <button type="button" onClick={() => rotateDoc(d.fileId)} aria-label="Rotate all pages" className="rounded p-1 hover:bg-[var(--cf-subtle)]">
                          <RotateCw className="h-3 w-3" />
                        </button>
                        <button type="button" onClick={() => removeDoc(d.fileId)} aria-label="Remove file" className="rounded p-1 text-[#EF4444] hover:bg-[var(--cf-subtle)]">
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() => quickAddRef.current?.click()}
                  className="flex min-h-[210px] flex-col items-center justify-center gap-1.5 rounded-[12px] border-2 border-dashed border-[var(--cf-border-strong)] bg-[var(--cf-surface)] p-3 text-center text-[11px] font-medium text-[var(--cf-text-secondary)] transition hover:border-[#7C3AED] hover:text-[#7C3AED]"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#7C3AED]/12 text-[#7C3AED]">
                    <Plus className="h-4 w-4" />
                  </span>
                  <span>Add PDF / image</span>
                  <span className="text-[10px] text-[var(--cf-text-muted)]">Drag to reorder</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6">
                {pages.map((p, idx) => {
                  const splitSelected = isSplit && selectedSplitPages.includes(idx + 1);
                  return (
                    <div
                      key={p.uid}
                      draggable={!isSplit}
                      onClick={() => {
                        if (isSplit) toggleSplitPageClick(idx + 1);
                      }}
                      onDragStart={() => setDragIndex(idx)}
                      onDragOver={(e) => {
                        if (isSplit) return;
                        e.preventDefault();
                        setDragOverIndex(idx);
                      }}
                      onDragLeave={() => setDragOverIndex(null)}
                      onDrop={(e) => {
                        if (isSplit) return;
                        e.preventDefault();
                        if (dragIndex !== null) reorderPages(dragIndex, idx);
                        setDragIndex(null);
                        setDragOverIndex(null);
                      }}
                      onDragEnd={() => {
                        setDragIndex(null);
                        setDragOverIndex(null);
                      }}
                      className={`cf-card flex flex-col justify-between rounded-[12px] p-2 transition ${
                        isSplit ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
                      } ${
                        dragOverIndex === idx || splitSelected ? 'ring-2 ring-[#7C3AED] border-[#7C3AED]' : ''
                      }`}
                    >
                      <div className="relative flex h-28 items-center justify-center overflow-hidden rounded-[8px] border border-[var(--cf-border)] bg-white p-0.5">
                        {p.isBlank ? (
                          <span className="text-[10px] text-slate-400">Blank</span>
                        ) : p.thumbnailUrl ? (
                          <img
                            src={p.thumbnailUrl}
                            alt={`Page ${idx + 1}`}
                            style={{ transform: `rotate(${p.rotation}deg)` }}
                            className="pointer-events-none h-full w-full object-contain transition-transform"
                          />
                        ) : (
                          <SkeletonBlock className="h-full w-full rounded-[6px]" />
                        )}
                        <span className="absolute top-1 left-1 rounded bg-black/70 px-1 py-0.5 font-mono text-[9px] text-white cf-tabular">
                          #{idx + 1}
                        </span>
                        {p.detectedBlank ? (
                          <span className="absolute right-1 bottom-1 rounded bg-[#F59E0B] px-1 py-0.5 text-[8px] font-semibold text-black">
                            Blank
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 truncate text-[10px] text-[var(--cf-text-secondary)]" title={p.sourceName}>
                        {p.sourceName}
                      </p>
                      {!isSplit ? (
                        <div className="mt-1.5 flex items-center justify-between gap-0.5">
                          <button type="button" onClick={() => reorderPages(idx, idx - 1)} aria-label="Move left" className="rounded p-0.5 hover:bg-[var(--cf-subtle)]">
                            <ArrowLeft className="h-3 w-3" />
                          </button>
                          <button type="button" onClick={() => reorderPages(idx, idx + 1)} aria-label="Move right" className="rounded p-0.5 hover:bg-[var(--cf-subtle)]">
                            <ArrowRight className="h-3 w-3" />
                          </button>
                          <button type="button" onClick={() => rotatePage(p.uid)} aria-label="Rotate page" className="rounded p-0.5 hover:bg-[var(--cf-subtle)]">
                            <RotateCw className="h-3 w-3" />
                          </button>
                          <button type="button" onClick={() => duplicatePage(idx)} aria-label="Duplicate page" className="rounded p-0.5 hover:bg-[var(--cf-subtle)]">
                            <Copy className="h-3 w-3" />
                          </button>
                          <button type="button" onClick={() => deletePage(p.uid)} aria-label="Delete page" className="rounded p-0.5 text-[#EF4444] hover:bg-[var(--cf-subtle)]">
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-4 lg:col-span-4">
            <div className="cf-surface rounded-[16px] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">Configuration</h2>
                <button
                  type="button"
                  onClick={() => {
                    setDocs([]);
                    setPages([]);
                    setOutput(null);
                  }}
                  className="text-xs text-[var(--cf-text-muted)] hover:text-[#EF4444]"
                >
                  Clear All
                </button>
              </div>

              {isMerge ? (
                <div className="space-y-2">
                  <div className="rounded-[12px] bg-[var(--cf-subtle)] px-3 py-2 font-mono text-xs cf-tabular">
                    {docs.length} file(s) · {pages.length} total pages queued
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium">Output Paper Size</label>
                    <select value={paperSize} onChange={(e) => setPaperSize(e.target.value as PaperSizeKey)} className="cf-input w-full px-3 py-2 text-xs">
                      <option value="original">Keep Original Sizes</option>
                      <option value="a4">A4</option>
                      <option value="letter">US Letter</option>
                      <option value="legal">Legal</option>
                      <option value="a3">A3</option>
                      <option value="a5">A5</option>
                    </select>
                  </div>
                </div>
              ) : null}

              {isSplit ? (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium">Split Strategy</label>
                    <select
                      value={splitMode}
                      onChange={(e) => setSplitMode(e.target.value as typeof splitMode)}
                      className="cf-input w-full px-3 py-2 text-xs"
                    >
                      <option value="ranges">Custom Ranges (e.g. 1-5,8,12-16; separate files with ;)</option>
                      <option value="every_n">Split Every N Pages</option>
                      <option value="each_page">Extract Every Page Individually (ZIP)</option>
                      <option value="odd">Odd Pages Only</option>
                      <option value="even">Even Pages Only</option>
                      <option value="bookmarks">Split by Bookmarks (Server)</option>
                      <option value="max_size">Split by Approximate Max Size (KB)</option>
                    </select>
                  </div>
                  {splitMode === 'ranges' ? (
                    <div className="space-y-1">
                      <label className="block text-xs font-medium">Page Expression</label>
                      <input value={splitExpr} onChange={(e) => setSplitExpr(e.target.value)} className="cf-input w-full px-3 py-2 font-mono text-xs" placeholder="1-3,5,7-9" />
                    </div>
                  ) : null}
                  {splitMode === 'every_n' ? (
                    <div className="space-y-1">
                      <label className="block text-xs font-medium">Pages Per Split</label>
                      <input type="number" min={1} value={everyN} onChange={(e) => setEveryN(Number(e.target.value))} className="cf-input w-full px-3 py-2 font-mono text-xs" />
                    </div>
                  ) : null}
                  {splitMode === 'max_size' ? (
                    <div className="space-y-1">
                      <label className="block text-xs font-medium">Max Chunk Size (KB)</label>
                      <input type="number" min={50} value={maxSizeKb} onChange={(e) => setMaxSizeKb(Number(e.target.value))} className="cf-input w-full px-3 py-2 font-mono text-xs" />
                    </div>
                  ) : null}
                </div>
              ) : null}

              {tool.id === 'organize-pdf' ? (
                <div className="space-y-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-medium">Layout Transform</label>
                    <select value={layoutMode} onChange={(e) => setLayoutMode(e.target.value as typeof layoutMode)} className="cf-input w-full px-3 py-2 text-xs">
                      <option value="standard">Standard Reorder &amp; Rotate</option>
                      <option value="reverse">Reverse Page Order</option>
                      <option value="nup_2">2 Pages Per Sheet (N-up)</option>
                      <option value="nup_4">4 Pages Per Sheet (N-up)</option>
                      <option value="booklet">Booklet Imposition</option>
                      <option value="interleave">Interleave Front &amp; Back Scans (2 PDFs)</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="block text-xs font-medium">Add Margins (pt)</label>
                      <input type="number" min={0} max={144} value={marginPt} onChange={(e) => setMarginPt(Number(e.target.value))} className="cf-input w-full px-3 py-2 font-mono text-xs" />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-medium">Crop Inset (pt)</label>
                      <input type="number" min={0} max={144} value={cropInsetPt} onChange={(e) => setCropInsetPt(Number(e.target.value))} className="cf-input w-full px-3 py-2 font-mono text-xs" />
                    </div>
                  </div>
                </div>
              ) : null}

              <button
                type="button"
                disabled={processing || pages.length === 0}
                onClick={handleExecute}
                className="cf-btn-primary inline-flex w-full items-center justify-center gap-2 px-4 py-2.5 text-sm"
              >
                <Play className="h-4 w-4" />
                {tool.shortTitle[locale]}
              </button>

              {processing && progress ? <HonestProgressBar progress={progress} /> : null}
              {error ? <p className="text-xs text-[#EF4444]">{error}</p> : null}

              {output ? (
                <div className="rounded-[12px] border border-[#10B981]/30 bg-[#10B981]/10 p-3 space-y-2">
                  <p className="text-xs font-semibold text-[var(--cf-text)]">{output.filename}</p>
                  <p className="font-mono text-[11px] text-[var(--cf-text-secondary)] cf-tabular">
                    {formatBytes(output.bytes.length)}{output.pageCount ? ` · ${output.pageCount} pages` : ''}
                  </p>
                  <button
                    type="button"
                    onClick={() => triggerBytesDownload(output.bytes, output.filename, output.mimeType)}
                    className="cf-btn-primary inline-flex w-full items-center justify-center gap-1.5 px-3 py-2 text-xs"
                  >
                    <Download className="h-3.5 w-3.5" /> Download Output
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default PdfOrganizerWorkspace;
