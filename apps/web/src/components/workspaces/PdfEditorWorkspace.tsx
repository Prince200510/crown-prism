'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Bold,
  ChevronLeft,
  ChevronRight,
  Circle,
  Copy,
  Download,
  Eraser,
  Highlighter,
  ImagePlus,
  Italic,
  Keyboard,
  Layers,
  Maximize2,
  Minimize2,
  Minus,
  MousePointer2,
  PenTool,
  Pencil,
  Plus,
  QrCode,
  Redo2,
  Search,
  ShieldAlert,
  Square,
  Stamp,
  StickyNote,
  TextCursorInput,
  Trash2,
  Type,
  Underline,
  Undo2,
  X
} from 'lucide-react';
import {
  applyPdfEditsInBrowser,
  inspectPdfPagesInBrowser,
  removeBackgroundLocalInBrowser,
  renderPdfPageToDataUrl,
  renderPdfPagesBatch,
  type PdfEditorOverlayItem,
  type PdfExistingTextSpan,
  type PdfTextReplacementItem
} from '@crownprism/browser-processing';
import type { ToolDefinition } from '@crownprism/shared-types';
import { ProcessingLocationBadge, SkeletonBlock } from '@crownprism/ui';
import { UniversalDropzone } from '@/components/UniversalDropzone';
import { fetchServerJobBytes, postServerFormJob } from '@/lib/apiClient';
import { triggerBytesDownload } from '@/lib/download';
import { useCrownStore, type WorkspaceFileEntry } from '@/lib/store';

interface RedactBox {
  id: string;
  page_index: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

type DragAction =
  | {
      kind: 'overlay-move' | 'overlay-resize';
      id: string;
      startClientX: number;
      startClientY: number;
      origX: number;
      origY: number;
      origW: number;
      origH: number;
    }
  | {
      kind: 'redact-move' | 'redact-resize';
      id: string;
      startClientX: number;
      startClientY: number;
      origX: number;
      origY: number;
      origW: number;
      origH: number;
    };

export function PdfEditorWorkspace({ tool }: { tool: ToolDefinition }) {
  const locale = useCrownStore((s) => s.locale);
  const localOnlyMode = useCrownStore((s) => s.localOnlyMode);
  const stagedFiles = useCrownStore((s) => s.stagedFiles);
  const recordRecentTool = useCrownStore((s) => s.recordRecentTool);

  const [entry, setEntry] = useState<WorkspaceFileEntry | null>(() =>
    stagedFiles.find((f) => f.inspected.detectedFormat === 'pdf') ?? null
  );
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [pageSizes, setPageSizes] = useState<Array<{ width: number; height: number }>>([]);
  const [activePage, setActivePage] = useState(0);
  const [pageCache, setPageCache] = useState<Record<number, { dataUrl: string; spans: PdfExistingTextSpan[] }>>({});
  const [thumbnails, setThumbnails] = useState<Record<number, string>>({});
  const [zoom, setZoom] = useState(1.1);

  const [toolMode, setToolMode] = useState<'edit-text' | 'select' | 'draw'>('edit-text');
  const [overlays, setOverlays] = useState<PdfEditorOverlayItem[]>([]);
  const [textEdits, setTextEdits] = useState<Record<string, PdfTextReplacementItem>>({});
  const [editingSpanId, setEditingSpanId] = useState<string | null>(null);
  const [inlineEditingOverlayId, setInlineEditingOverlayId] = useState<string | null>(null);

  const [history, setHistory] = useState<Array<{ overlays: PdfEditorOverlayItem[]; textEdits: Record<string, PdfTextReplacementItem> }>>([
    { overlays: [], textEdits: {} }
  ]);
  const [histIdx, setHistIdx] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedRedactId, setSelectedRedactId] = useState<string | null>(null);
  const [clipboardOverlay, setClipboardOverlay] = useState<PdfEditorOverlayItem | null>(null);

  const [redactBoxes, setRedactBoxes] = useState<RedactBox[]>([]);
  const [watermarkText, setWatermarkText] = useState('');
  const [headerText, setHeaderText] = useState('');
  const [footerText, setFooterText] = useState('');
  const [addPageNumbers, setAddPageNumbers] = useState(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [findTerm, setFindTerm] = useState('');
  const [replaceTerm, setReplaceTerm] = useState('');
  const [stampMenuOpen, setStampMenuOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const [sigModalOpen, setSigModalOpen] = useState(false);
  const [sigTab, setSigTab] = useState<'draw' | 'type' | 'upload'>('draw');
  const [typedSig, setTypedSig] = useState('Prince Maurya');
  const [sigFont, setSigFont] = useState<'Georgia, serif' | 'cursive' | 'Inter, sans-serif'>('Georgia, serif');
  const [sigPreview, setSigPreview] = useState<string | null>(null);
  const sigCanvasRef = useRef<HTMLCanvasElement>(null);
  const sigDrawingRef = useRef(false);

  const [activeStroke, setActiveStroke] = useState<Array<{ x: number; y: number }>>([]);
  const [snapCenterX, setSnapCenterX] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const dragRef = useRef<DragAction | null>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    recordRecentTool(tool.id);
  }, [tool.id, recordRecentTool]);

  useEffect(() => {
    if (!entry) return;
    let cancelled = false;
    setError(null);
    setPageCache({});
    setThumbnails({});
    setOverlays([]);
    setTextEdits({});
    setRedactBoxes([]);
    setSelectedId(null);
    setEditingSpanId(null);

    entry.file
      .arrayBuffer()
      .then(async (buf) => {
        const bytes = new Uint8Array(buf);
        const info = await inspectPdfPagesInBrowser(bytes);
        if (cancelled) return;
        setPdfBytes(bytes);
        setPageCount(info.pageCount);
        setPageSizes(info.pages);
        setActivePage(0);

        const thumbNums = Array.from({ length: Math.min(info.pageCount, 24) }, (_, i) => i + 1);
        const batch = await renderPdfPagesBatch(bytes, thumbNums, 0.25, 'image/jpeg', 0.72, false);
        if (cancelled) return;
        const map: Record<number, string> = {};
        batch.forEach((b) => {
          map[b.pageNumber - 1] = b.dataUrl;
        });
        setThumbnails(map);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to open PDF.');
      });

    return () => {
      cancelled = true;
    };
  }, [entry]);

  useEffect(() => {
    if (!pdfBytes || pageCount === 0) return;
    if (pageCache[activePage]) return;
    let cancelled = false;
    renderPdfPageToDataUrl(pdfBytes, activePage + 1, 1.75, 'image/png', 0.92, true)
      .then((snap) => {
        if (cancelled) return;
        setPageCache((prev) => ({
          ...prev,
          [activePage]: { dataUrl: snap.dataUrl, spans: snap.textSpans ?? [] }
        }));
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to render PDF page.');
      });
    return () => {
      cancelled = true;
    };
  }, [pdfBytes, activePage, pageCount, pageCache]);

  const commitState = useCallback(
    (nextOverlays: PdfEditorOverlayItem[], nextEdits: Record<string, PdfTextReplacementItem>) => {
      setHistory((prev) => {
        const sliced = prev.slice(0, histIdx + 1);
        sliced.push({ overlays: nextOverlays, textEdits: nextEdits });
        setHistIdx(sliced.length - 1);
        return sliced;
      });
      setOverlays(nextOverlays);
      setTextEdits(nextEdits);
    },
    [histIdx]
  );

  const undo = useCallback(() => {
    if (histIdx <= 0) return;
    const nextIdx = histIdx - 1;
    const snap = history[nextIdx];
    if (!snap) return;
    setHistIdx(nextIdx);
    setOverlays(snap.overlays);
    setTextEdits(snap.textEdits);
  }, [histIdx, history]);

  const redo = useCallback(() => {
    if (histIdx >= history.length - 1) return;
    const nextIdx = histIdx + 1;
    const snap = history[nextIdx];
    if (!snap) return;
    setHistIdx(nextIdx);
    setOverlays(snap.overlays);
    setTextEdits(snap.textEdits);
  }, [histIdx, history]);

  const currentSize = pageSizes[activePage] ?? { width: 595, height: 842 };
  const currentPageData = pageCache[activePage];
  const selectedOverlay = overlays.find((o) => o.id === selectedId) ?? null;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        redo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && selectedOverlay) {
        setClipboardOverlay(structuredClone(selectedOverlay));
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && clipboardOverlay) {
        const clone: PdfEditorOverlayItem = {
          ...structuredClone(clipboardOverlay),
          id: `ov-${Date.now()}`,
          pageIndex: activePage,
          x: clipboardOverlay.x + 16,
          y: clipboardOverlay.y + 16
        };
        commitState([...overlays, clone], textEdits);
        setSelectedId(clone.id);
      } else if (e.key === 'Escape') {
        setSelectedId(null);
        setSelectedRedactId(null);
        setEditingSpanId(null);
        setInlineEditingOverlayId(null);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && (selectedId || selectedRedactId)) {
        e.preventDefault();
        if (selectedId) {
          commitState(overlays.filter((o) => o.id !== selectedId), textEdits);
          setSelectedId(null);
        }
        if (selectedRedactId) {
          setRedactBoxes((prev) => prev.filter((b) => b.id !== selectedRedactId));
          setSelectedRedactId(null);
        }
      } else if (selectedId && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 2;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        commitState(
          overlays.map((o) => (o.id === selectedId ? { ...o, x: Math.max(0, o.x + dx), y: Math.max(0, o.y + dy) } : o)),
          textEdits
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePage, clipboardOverlay, commitState, overlays, redo, selectedId, selectedOverlay, selectedRedactId, textEdits, undo]);

  const handleGlobalPointerMove = useCallback(
    (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const dx = (e.clientX - drag.startClientX) / zoom;
      const dy = (e.clientY - drag.startClientY) / zoom;

      if (drag.kind === 'overlay-move') {
        let nextX = Math.max(0, Math.min(currentSize.width - 10, drag.origX + dx));
        const nextY = Math.max(0, Math.min(currentSize.height - 10, drag.origY + dy));
        const centerDiff = Math.abs(nextX + drag.origW / 2 - currentSize.width / 2);
        if (centerDiff < 6) {
          nextX = currentSize.width / 2 - drag.origW / 2;
          setSnapCenterX(true);
        } else {
          setSnapCenterX(false);
        }
        setOverlays((prev) =>
          prev.map((o) => (o.id === drag.id ? { ...o, x: Math.round(nextX), y: Math.round(nextY) } : o))
        );
      } else if (drag.kind === 'overlay-resize') {
        setOverlays((prev) =>
          prev.map((o) =>
            o.id === drag.id
              ? {
                  ...o,
                  width: Math.max(24, Math.round(drag.origW + dx)),
                  height: Math.max(16, Math.round(drag.origH + dy))
                }
              : o
          )
        );
      } else if (drag.kind === 'redact-move') {
        setRedactBoxes((prev) =>
          prev.map((b) =>
            b.id === drag.id
              ? {
                  ...b,
                  x: Math.max(0, Math.round(drag.origX + dx)),
                  y: Math.max(0, Math.round(drag.origY + dy))
                }
              : b
          )
        );
      } else if (drag.kind === 'redact-resize') {
        setRedactBoxes((prev) =>
          prev.map((b) =>
            b.id === drag.id
              ? {
                  ...b,
                  width: Math.max(20, Math.round(drag.origW + dx)),
                  height: Math.max(12, Math.round(drag.origH + dy))
                }
              : b
          )
        );
      }
    },
    [currentSize.height, currentSize.width, zoom]
  );

  const handleGlobalPointerUp = useCallback(() => {
    if (!dragRef.current) return;
    const wasOverlay = dragRef.current.kind.startsWith('overlay');
    dragRef.current = null;
    setSnapCenterX(false);
    if (wasOverlay) {
      setOverlays((latest) => {
        setHistory((h) => {
          const sliced = h.slice(0, histIdx + 1);
          sliced.push({ overlays: latest, textEdits });
          setHistIdx(sliced.length - 1);
          return sliced;
        });
        return latest;
      });
    }
  }, [histIdx, textEdits]);

  useEffect(() => {
    window.addEventListener('pointermove', handleGlobalPointerMove);
    window.addEventListener('pointerup', handleGlobalPointerUp);
    return () => {
      window.removeEventListener('pointermove', handleGlobalPointerMove);
      window.removeEventListener('pointerup', handleGlobalPointerUp);
    };
  }, [handleGlobalPointerMove, handleGlobalPointerUp]);

  const addOverlay = (type: PdfEditorOverlayItem['type'], extra: Partial<PdfEditorOverlayItem> = {}) => {
    setToolMode('select');
    const item: PdfEditorOverlayItem = {
      id: `ov-${Date.now()}`,
      pageIndex: activePage,
      type,
      x: 72,
      y: 96,
      width: type === 'highlight' ? 190 : type === 'qr' ? 96 : type === 'signature' ? 170 : 180,
      height: type === 'highlight' ? 22 : type === 'qr' ? 96 : type === 'signature' ? 64 : type === 'line' || type === 'arrow' ? 40 : 40,
      color: type === 'highlight' ? '#FDE047' : type === 'stamp' ? '#EF4444' : '#171526',
      opacity: type === 'highlight' ? 0.42 : 1,
      strokeWidth: 2,
      fontSize: 16,
      fontFamily: 'helvetica',
      align: 'left',
      text:
        type === 'text'
          ? 'Double-click to edit text'
          : type === 'stamp'
            ? 'APPROVED'
            : type === 'note'
              ? 'Review Note'
              : type === 'qr'
                ? 'https://crownprism.local'
                : undefined,
      ...extra
    };
    commitState([...overlays, item], textEdits);
    setSelectedId(item.id);
    if (type === 'text') setInlineEditingOverlayId(item.id);
  };

  const addRedactBox = () => {
    setToolMode('select');
    const id = `red-${Date.now()}`;
    setRedactBoxes((prev) => [
      ...prev,
      { id, page_index: activePage, x: 72, y: 120, width: 190, height: 32 }
    ]);
    setSelectedRedactId(id);
    setSelectedId(null);
  };

  const openSpanEditor = (span: PdfExistingTextSpan) => {
    if (!textEdits[span.id]) {
      const created: PdfTextReplacementItem = {
        id: span.id,
        pageIndex: span.pageIndex,
        x: span.x,
        y: span.y,
        width: span.width,
        height: span.height,
        originalText: span.originalText,
        newText: span.originalText,
        fontSize: span.fontSize,
        color: '#171526',
        bgColor: span.bgColor,
        bold: span.bold,
        italic: span.italic,
        fontFamily: span.fontFamily
      };
      setTextEdits((prev) => ({ ...prev, [span.id]: created }));
    }
    setEditingSpanId(span.id);
    setSelectedId(null);
  };

  const updateTextEdit = (spanId: string, patch: Partial<PdfTextReplacementItem>) => {
    setTextEdits((prev) => {
      const current = prev[spanId];
      if (!current) return prev;
      return { ...prev, [spanId]: { ...current, ...patch } };
    });
  };

  const handleFindAndReplacePage = () => {
    if (!findTerm.trim() || !currentPageData) return;
    let replaced = 0;
    const nextEdits = { ...textEdits };
    for (const span of currentPageData.spans) {
      const existing = nextEdits[span.id]?.newText ?? span.originalText;
      if (existing.includes(findTerm)) {
        nextEdits[span.id] = {
          id: span.id,
          pageIndex: span.pageIndex,
          x: span.x,
          y: span.y,
          width: span.width,
          height: span.height,
          originalText: span.originalText,
          newText: existing.split(findTerm).join(replaceTerm),
          fontSize: span.fontSize,
          color: nextEdits[span.id]?.color ?? '#171526',
          bgColor: span.bgColor,
          bold: span.bold,
          italic: span.italic,
          fontFamily: span.fontFamily
        };
        replaced++;
      }
    }
    commitState(overlays, nextEdits);
    setStatus(replaced > 0 ? `Replaced "${findTerm}" in ${replaced} text block(s) on Page ${activePage + 1}.` : `No match for "${findTerm}" on Page ${activePage + 1}.`);
  };

  const generateTypedSignatureUrl = () => {
    const c = document.createElement('canvas');
    c.width = 500;
    c.height = 160;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#171526';
    ctx.font = `italic 52px ${sigFont}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(typedSig || 'Signature', 20, 84);
    return c.toDataURL('image/png');
  };

  const placeSignatureOnCanvas = () => {
    const dataUrl = sigTab === 'type' ? generateTypedSignatureUrl() : sigPreview;
    if (!dataUrl) return;
    addOverlay('signature', { imageDataUrl: dataUrl, width: 170, height: 64, x: 340, y: 660 });
    setSigModalOpen(false);
    setStatus('Signature placed — drag anywhere on the page or resize using the corner handle.');
  };

  const updateSelectedOverlay = (patch: Partial<PdfEditorOverlayItem>) => {
    if (!selectedId) return;
    commitState(
      overlays.map((o) => (o.id === selectedId ? { ...o, ...patch } : o)),
      textEdits
    );
  };

  const activeTextEdit = editingSpanId ? textEdits[editingSpanId] ?? null : null;
  const changedTextEdits = Object.values(textEdits).filter((e) => e.newText !== e.originalText);

  const handleExport = async () => {
    if (!pdfBytes || !entry) return;
    setExporting(true);
    setError(null);
    setStatus(null);
    try {
      let workingBytes = pdfBytes;
      let serverAppliedText = false;

      if (redactBoxes.length > 0) {
        if (localOnlyMode) {
          throw new Error('Permanent redaction requires isolated server content scrubbing. Disable Local-Only Mode to apply permanent redaction.');
        }
        const fd = new FormData();
        fd.append('file', new File([workingBytes.slice().buffer], entry.file.name, { type: 'application/pdf' }));
        fd.append('boxes_json', JSON.stringify(redactBoxes));
        const job = await postServerFormJob('/api/v1/pdf/redact', fd);
        workingBytes = await fetchServerJobBytes(job.download_url, job.job_token);
      }

      if (changedTextEdits.length > 0 && !localOnlyMode) {
        try {
          const fd = new FormData();
          fd.append('file', new File([workingBytes.slice().buffer], entry.file.name, { type: 'application/pdf' }));
          fd.append('edits_json', JSON.stringify(changedTextEdits));
          const job = await postServerFormJob('/api/v1/pdf/edit-text', fd);
          workingBytes = await fetchServerJobBytes(job.download_url, job.job_token);
          serverAppliedText = true;
        } catch {
          serverAppliedText = false;
        }
      }

      const edited = await applyPdfEditsInBrowser(workingBytes, entry.file.name, {
        overlays,
        textReplacements: serverAppliedText ? [] : changedTextEdits,
        watermark: watermarkText
          ? { text: watermarkText, opacity: 0.22, rotation: -35, fontSize: 42, color: '#7C3AED' }
          : undefined,
        headerFooter:
          headerText || footerText || addPageNumbers
            ? {
                headerText: headerText || undefined,
                footerText: footerText || undefined,
                addPageNumbers,
                pageNumberPosition: 'bottom-right',
                fontSize: 10
              }
            : undefined
      });
      triggerBytesDownload(edited.bytes, edited.filename, edited.mimeType);
      setStatus(
        serverAppliedText
          ? `Exported PDF with ${changedTextEdits.length} server-replaced text block(s) and ${overlays.length} overlay object(s).`
          : `Exported PDF locally with ${changedTextEdits.length} replaced text block(s) and ${overlays.length} overlay object(s).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF export failed.');
    } finally {
      setExporting(false);
    }
  };

  const pageOverlays = overlays.filter((o) => o.pageIndex === activePage);

  const moveOverlayZOrder = (id: string, delta: number) => {
    const idx = overlays.findIndex((o) => o.id === id);
    if (idx < 0) return;
    const target = idx + delta;
    if (target < 0 || target >= overlays.length) return;
    const next = [...overlays];
    const [moved] = next.splice(idx, 1);
    if (moved) next.splice(target, 0, moved);
    commitState(next, textEdits);
  };

  const duplicateOverlayById = (id: string) => {
    const src = overlays.find((o) => o.id === id);
    if (!src) return;
    const clone: PdfEditorOverlayItem = {
      ...src,
      id: `ov-${Date.now()}`,
      x: src.x + 16,
      y: src.y + 16
    };
    commitState([...overlays, clone], textEdits);
    setSelectedId(clone.id);
  };

  const STAMP_PRESETS: Array<{ label: string; color: string }> = [
    { label: 'APPROVED', color: '#10B981' },
    { label: 'CONFIDENTIAL', color: '#EF4444' },
    { label: 'VERIFIED', color: '#2563EB' },
    { label: 'PAID', color: '#0D9488' },
    { label: 'DRAFT', color: '#F59E0B' },
    { label: 'FINAL', color: '#7C3AED' }
  ];

  return (
    <div
      className={
        fullscreen
          ? 'fixed inset-0 z-50 overflow-y-auto bg-[var(--cf-bg)] px-4 py-4 lg:px-6 space-y-3'
          : 'mx-auto max-w-[1440px] space-y-4 px-4 py-5 lg:px-6'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cf-border)] pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">{tool.title[locale]}</h1>
          <p className="text-xs text-[var(--cf-text-secondary)]">
            Click any existing PDF text to edit it in place, drag &amp; resize overlays/signatures directly on the canvas, or add permanent redaction boxes.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ProcessingLocationBadge
            location={redactBoxes.length > 0 || (changedTextEdits.length > 0 && !localOnlyMode) ? 'server' : 'browser'}
            locale={locale}
            compact
          />
          {entry ? (
            <button type="button" disabled={exporting} onClick={handleExport} className="cf-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs">
              <Download className="h-4 w-4" /> {exporting ? 'Exporting…' : 'Export Edited PDF'}
            </button>
          ) : null}
        </div>
      </div>

      {!entry ? (
        <UniversalDropzone
          locale={locale}
          accept=".pdf"
          multiple={false}
          onFilesInspected={(entries) => setEntry(entries[0] ?? null)}
        />
      ) : (
        <>
          <div className="cf-surface flex flex-wrap items-center gap-1.5 rounded-[14px] p-2 text-xs">
            <button type="button" onClick={undo} aria-label="Undo" className="cf-btn-secondary p-1.5"><Undo2 className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={redo} aria-label="Redo" className="cf-btn-secondary p-1.5"><Redo2 className="h-3.5 w-3.5" /></button>

            <span className="mx-1 h-5 w-px bg-[var(--cf-border-strong)]" />

            <button
              type="button"
              onClick={() => setToolMode('edit-text')}
              className={`inline-flex items-center gap-1 rounded-[10px] px-2.5 py-1.5 font-medium ${
                toolMode === 'edit-text' ? 'bg-[#7C3AED] text-white' : 'cf-btn-secondary'
              }`}
            >
              <TextCursorInput className="h-3.5 w-3.5" /> Edit Existing Text
            </button>
            <button
              type="button"
              onClick={() => setToolMode('select')}
              className={`inline-flex items-center gap-1 rounded-[10px] px-2.5 py-1.5 font-medium ${
                toolMode === 'select' ? 'bg-[#7C3AED] text-white' : 'cf-btn-secondary'
              }`}
            >
              <MousePointer2 className="h-3.5 w-3.5" /> Move / Select
            </button>
            <button
              type="button"
              onClick={() => setToolMode(toolMode === 'draw' ? 'select' : 'draw')}
              className={`inline-flex items-center gap-1 rounded-[10px] px-2.5 py-1.5 font-medium ${
                toolMode === 'draw' ? 'bg-[#7C3AED] text-white' : 'cf-btn-secondary'
              }`}
            >
              <Pencil className="h-3.5 w-3.5" /> Freehand
            </button>

            <span className="mx-1 h-5 w-px bg-[var(--cf-border-strong)]" />

            <button type="button" onClick={() => addOverlay('text')} className="cf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5"><Type className="h-3.5 w-3.5" /> Add Text</button>
            <button type="button" onClick={() => setSigModalOpen(true)} className="cf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5"><PenTool className="h-3.5 w-3.5 text-[#7C3AED]" /> Signature</button>
            <button type="button" onClick={() => addOverlay('highlight')} className="cf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5"><Highlighter className="h-3.5 w-3.5" /> Highlight</button>
            <button type="button" onClick={() => addOverlay('rect')} className="cf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5"><Square className="h-3.5 w-3.5" /> Rect</button>
            <button type="button" onClick={() => addOverlay('circle')} className="cf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5"><Circle className="h-3.5 w-3.5" /> Circle</button>
            <button type="button" onClick={() => addOverlay('arrow')} className="cf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5"><ArrowUpRight className="h-3.5 w-3.5" /> Arrow</button>
            <button type="button" onClick={() => setStampMenuOpen((o) => !o)} className={`inline-flex items-center gap-1 rounded-[10px] px-2.5 py-1.5 font-medium ${stampMenuOpen ? 'bg-[#7C3AED] text-white' : 'cf-btn-secondary'}`}><Stamp className="h-3.5 w-3.5" /> Stamp</button>
            <button type="button" onClick={() => addOverlay('note')} className="cf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5"><StickyNote className="h-3.5 w-3.5" /> Note</button>
            <button type="button" onClick={() => addOverlay('qr')} className="cf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5"><QrCode className="h-3.5 w-3.5" /> QR</button>
            <input ref={imgInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const r = new FileReader();
              r.onload = () => { if (typeof r.result === 'string') addOverlay('image', { imageDataUrl: r.result, width: 150, height: 110 }); };
              r.readAsDataURL(f);
              e.target.value = '';
            }} />
            <button type="button" onClick={() => imgInputRef.current?.click()} className="cf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5"><ImagePlus className="h-3.5 w-3.5" /> Image</button>
            <button type="button" onClick={() => setSearchOpen(!searchOpen)} className="cf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5"><Search className="h-3.5 w-3.5" /> Find &amp; Replace</button>
            <button type="button" onClick={addRedactBox} className="inline-flex items-center gap-1 rounded-[10px] border border-[#EF4444]/50 bg-[#EF4444]/10 px-2.5 py-1.5 font-medium text-[#DC2626] dark:text-[#FCA5A5]">
              <Eraser className="h-3.5 w-3.5" /> Permanent Redact
            </button>
          </div>

          {stampMenuOpen ? (
            <div className="cf-surface flex flex-wrap items-center gap-2 rounded-[12px] p-2.5 text-xs">
              <span className="font-semibold text-[var(--cf-text-secondary)]">Quick Stamps:</span>
              {STAMP_PRESETS.map((st) => (
                <button
                  key={st.label}
                  type="button"
                  onClick={() => {
                    addOverlay('stamp', { text: st.label, color: st.color, width: 146, height: 42, fontSize: 16, bold: true });
                    setStampMenuOpen(false);
                  }}
                  style={{ borderColor: st.color, color: st.color }}
                  className="rounded-[8px] border-2 px-2.5 py-1 font-mono text-[11px] font-bold tracking-wider transition hover:opacity-80"
                >
                  {st.label}
                </button>
              ))}
            </div>
          ) : null}

          {searchOpen ? (
            <div className="cf-surface flex flex-wrap items-center gap-2 rounded-[12px] p-2.5 text-xs">
              <input value={findTerm} onChange={(e) => setFindTerm(e.target.value)} placeholder="Find existing text on page…" className="cf-input px-2.5 py-1.5" />
              <input value={replaceTerm} onChange={(e) => setReplaceTerm(e.target.value)} placeholder="Replace with…" className="cf-input px-2.5 py-1.5" />
              <button type="button" onClick={handleFindAndReplacePage} className="cf-btn-primary px-3 py-1.5 text-xs">Replace on Page</button>
            </div>
          ) : null}

          {status ? <p className="text-xs text-[#10B981]">{status}</p> : null}
          {error ? <p className="text-xs text-[#EF4444]">{error}</p> : null}

          <div className="grid gap-4 lg:grid-cols-12">
            <div className="cf-surface max-h-[680px] space-y-2 overflow-y-auto rounded-[14px] p-3 lg:col-span-2">
              <div className="text-[11px] font-semibold uppercase text-[var(--cf-text-secondary)]">Pages ({pageCount})</div>
              {Array.from({ length: pageCount }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    setActivePage(i);
                    setEditingSpanId(null);
                    setSelectedId(null);
                  }}
                  className={`flex w-full flex-col gap-1.5 rounded-[10px] border p-1.5 text-left transition ${
                    i === activePage ? 'border-[#7C3AED] bg-[#7C3AED]/10 ring-1 ring-[#7C3AED]' : 'border-[var(--cf-border)] bg-[var(--cf-bg)]'
                  }`}
                >
                  {thumbnails[i] ? (
                    <img src={thumbnails[i]} alt={`Page ${i + 1}`} className="aspect-[3/4] w-full rounded bg-white object-contain" />
                  ) : (
                    <SkeletonBlock className="aspect-[3/4] w-full rounded-[6px]" />
                  )}
                  <div className="flex items-center justify-between px-1 font-mono text-[10px]">
                    <span>Page {i + 1}</span>
                    <span className="text-[var(--cf-text-muted)]">
                      {overlays.filter((o) => o.pageIndex === i).length +
                        changedTextEdits.filter((e) => e.pageIndex === i).length +
                        redactBoxes.filter((b) => b.page_index === i).length}
                    </span>
                  </div>
                </button>
              ))}
            </div>

            <div className="cf-inset cf-stage-grid relative flex flex-col items-center overflow-auto rounded-[18px] p-5 lg:col-span-7">
              <div
                className="relative bg-white shadow-lg select-none"
                style={{
                  width: `${currentSize.width * zoom}px`,
                  height: `${currentSize.height * zoom}px`,
                  cursor: toolMode === 'draw' ? 'crosshair' : 'default'
                }}
                onPointerDown={(e) => {
                  if (e.target === e.currentTarget) {
                    setSelectedId(null);
                    setSelectedRedactId(null);
                    setEditingSpanId(null);
                    setInlineEditingOverlayId(null);
                  }
                  if (toolMode !== 'draw') return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  setActiveStroke([{ x: (e.clientX - rect.left) / zoom, y: (e.clientY - rect.top) / zoom }]);
                }}
                onPointerMove={(e) => {
                  if (toolMode !== 'draw' || activeStroke.length === 0) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  setActiveStroke((prev) => [...prev, { x: (e.clientX - rect.left) / zoom, y: (e.clientY - rect.top) / zoom }]);
                }}
                onPointerUp={() => {
                  if (toolMode !== 'draw' || activeStroke.length < 2) {
                    setActiveStroke([]);
                    return;
                  }
                  commitState(
                    [
                      ...overlays,
                      {
                        id: `ink-${Date.now()}`,
                        pageIndex: activePage,
                        type: 'freehand',
                        x: 0,
                        y: 0,
                        width: currentSize.width,
                        height: currentSize.height,
                        color: '#7C3AED',
                        strokeWidth: 2,
                        points: activeStroke
                      }
                    ],
                    textEdits
                  );
                  setActiveStroke([]);
                }}
              >
                {currentPageData ? (
                  <img src={currentPageData.dataUrl} alt={`PDF page ${activePage + 1}`} className="pointer-events-none h-full w-full" />
                ) : (
                  <SkeletonBlock className="h-full w-full rounded-none" />
                )}

                {snapCenterX ? (
                  <div className="pointer-events-none absolute top-0 bottom-0 left-1/2 w-px bg-[#7C3AED]" />
                ) : null}

                {(currentPageData?.spans ?? []).map((span) => {
                  const edit = textEdits[span.id];
                  const isChanged = edit && edit.newText !== edit.originalText;
                  const isEditingThis = editingSpanId === span.id;
                  if (toolMode !== 'edit-text' && !isChanged && !isEditingThis) return null;
                  return (
                    <div
                      key={span.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        openSpanEditor(span);
                      }}
                      style={{
                        left: `${span.x * zoom}px`,
                        top: `${span.y * zoom}px`,
                        minWidth: `${Math.max(24, span.width * zoom)}px`,
                        minHeight: `${Math.max(14, span.height * zoom)}px`,
                        backgroundColor: isChanged || isEditingThis ? edit?.bgColor ?? span.bgColor : 'transparent'
                      }}
                      title="Click to edit existing PDF text"
                      className={`absolute transition ${
                        isEditingThis
                          ? 'z-30 ring-2 ring-[#7C3AED]'
                          : isChanged
                            ? 'z-20 cursor-text ring-1 ring-[#10B981]/60'
                            : 'z-10 cursor-text border border-dashed border-transparent hover:border-[#7C3AED] hover:bg-[#7C3AED]/10'
                      }`}
                    >
                      {isEditingThis && edit ? (
                        <input
                          autoFocus
                          value={edit.newText}
                          onChange={(e) => updateTextEdit(span.id, { newText: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === 'Escape') setEditingSpanId(null);
                          }}
                          style={{
                            fontSize: `${edit.fontSize * zoom}px`,
                            color: edit.color,
                            fontWeight: edit.bold ? 700 : 400,
                            fontStyle: edit.italic ? 'italic' : 'normal',
                            textDecoration: edit.underline ? 'underline' : 'none',
                            width: `${Math.max(span.width * zoom + 24, edit.newText.length * edit.fontSize * zoom * 0.62)}px`
                          }}
                          className="bg-transparent leading-none outline-none"
                        />
                      ) : isChanged && edit ? (
                        <span
                          style={{
                            fontSize: `${edit.fontSize * zoom}px`,
                            color: edit.color,
                            fontWeight: edit.bold ? 700 : 400,
                            fontStyle: edit.italic ? 'italic' : 'normal',
                            textDecoration: edit.underline ? 'underline' : 'none',
                            whiteSpace: 'pre'
                          }}
                          className="block leading-none"
                        >
                          {edit.newText}
                        </span>
                      ) : null}
                    </div>
                  );
                })}

                {activeStroke.length > 1 ? (
                  <svg className="pointer-events-none absolute inset-0 z-20 h-full w-full">
                    <polyline
                      fill="none"
                      stroke="#7C3AED"
                      strokeWidth={2 * zoom}
                      points={activeStroke.map((p) => `${p.x * zoom},${p.y * zoom}`).join(' ')}
                    />
                  </svg>
                ) : null}

                {overlays
                  .filter((o) => o.pageIndex === activePage)
                  .map((ov) =>
                    ov.type === 'freehand' && ov.points ? (
                      <svg key={ov.id} className="pointer-events-none absolute inset-0 z-20 h-full w-full">
                        <polyline
                          fill="none"
                          stroke={ov.color ?? '#7C3AED'}
                          strokeWidth={(ov.strokeWidth ?? 2) * zoom}
                          points={ov.points.map((p) => `${p.x * zoom},${p.y * zoom}`).join(' ')}
                        />
                      </svg>
                    ) : (
                      <div
                        key={ov.id}
                        onPointerDown={(e) => {
                          if (inlineEditingOverlayId === ov.id) return;
                          e.stopPropagation();
                          setSelectedId(ov.id);
                          setSelectedRedactId(null);
                          setEditingSpanId(null);
                          dragRef.current = {
                            kind: 'overlay-move',
                            id: ov.id,
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            origX: ov.x,
                            origY: ov.y,
                            origW: ov.width,
                            origH: ov.height
                          };
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          if (ov.type === 'text' || ov.type === 'stamp' || ov.type === 'note' || ov.type === 'link') {
                            setInlineEditingOverlayId(ov.id);
                          }
                        }}
                        style={{
                          left: `${ov.x * zoom}px`,
                          top: `${ov.y * zoom}px`,
                          width: `${ov.width * zoom}px`,
                          height: `${ov.height * zoom}px`,
                          opacity: ov.opacity ?? 1,
                          transform: ov.rotation ? `rotate(${ov.rotation}deg)` : undefined,
                          backgroundColor:
                            ov.type === 'highlight'
                              ? ov.color
                              : ov.type === 'note'
                                ? '#FEF08A'
                                : ov.fillColor ?? 'transparent',
                          border:
                            ov.type === 'rect' || ov.type === 'stamp' || ov.type === 'circle'
                              ? `2px solid ${ov.color}`
                              : undefined,
                          borderRadius: ov.type === 'circle' ? '9999px' : '4px'
                        }}
                        className={`absolute z-30 cursor-move ${selectedId === ov.id ? 'ring-2 ring-[#7C3AED]' : 'hover:ring-1 hover:ring-[#7C3AED]/60'}`}
                      >
                        {(ov.type === 'image' || ov.type === 'signature') && ov.imageDataUrl ? (
                          <img src={ov.imageDataUrl} alt="" className="pointer-events-none h-full w-full object-contain" />
                        ) : ov.type === 'qr' ? (
                          <div className="flex h-full w-full items-center justify-center border border-dashed border-[#7C3AED] bg-white/90 font-mono text-[10px] text-[#171526]">
                            QR: {ov.text}
                          </div>
                        ) : ov.type === 'line' || ov.type === 'arrow' ? (
                          <svg className="pointer-events-none h-full w-full overflow-visible">
                            <line x1={0} y1={0} x2={ov.width * zoom} y2={ov.height * zoom} stroke={ov.color ?? '#171526'} strokeWidth={(ov.strokeWidth ?? 2) * zoom} />
                          </svg>
                        ) : inlineEditingOverlayId === ov.id ? (
                          <textarea
                            autoFocus
                            value={ov.text ?? ''}
                            onChange={(e) => updateSelectedOverlay({ text: e.target.value })}
                            onBlur={() => setInlineEditingOverlayId(null)}
                            style={{
                              color: ov.color,
                              fontSize: `${(ov.fontSize ?? 15) * zoom}px`,
                              fontWeight: ov.bold ? 700 : 400,
                              fontStyle: ov.italic ? 'italic' : 'normal',
                              textDecoration: ov.underline ? 'underline' : 'none',
                              textAlign: ov.align ?? 'left'
                            }}
                            className="h-full w-full resize-none bg-white/85 px-1 outline-none"
                          />
                        ) : (
                          <div
                            style={{
                              color: ov.color,
                              fontSize: `${(ov.fontSize ?? 15) * zoom}px`,
                              fontWeight: ov.bold ? 700 : 400,
                              fontStyle: ov.italic ? 'italic' : 'normal',
                              textDecoration: ov.underline ? 'underline' : 'none',
                              textAlign: ov.align ?? 'left',
                              whiteSpace: 'pre-wrap'
                            }}
                            className="pointer-events-none h-full w-full overflow-hidden px-1 leading-snug"
                          >
                            {ov.text}
                          </div>
                        )}

                        {selectedId === ov.id ? (
                          <div
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              dragRef.current = {
                                kind: 'overlay-resize',
                                id: ov.id,
                                startClientX: e.clientX,
                                startClientY: e.clientY,
                                origX: ov.x,
                                origY: ov.y,
                                origW: ov.width,
                                origH: ov.height
                              };
                            }}
                            title="Drag to resize"
                            className="absolute -right-1.5 -bottom-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-white bg-[#7C3AED] shadow"
                          />
                        ) : null}
                      </div>
                    )
                  )}

                {redactBoxes
                  .filter((b) => b.page_index === activePage)
                  .map((b) => (
                    <div
                      key={b.id}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setSelectedRedactId(b.id);
                        setSelectedId(null);
                        dragRef.current = {
                          kind: 'redact-move',
                          id: b.id,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          origX: b.x,
                          origY: b.y,
                          origW: b.width,
                          origH: b.height
                        };
                      }}
                      style={{
                        left: `${b.x * zoom}px`,
                        top: `${b.y * zoom}px`,
                        width: `${b.width * zoom}px`,
                        height: `${b.height * zoom}px`
                      }}
                      className={`absolute z-30 flex cursor-move items-center justify-center border-2 border-[#EF4444] bg-black/85 font-mono text-[10px] text-white ${
                        selectedRedactId === b.id ? 'ring-2 ring-white' : ''
                      }`}
                    >
                      PERMANENT REDACT
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          dragRef.current = {
                            kind: 'redact-resize',
                            id: b.id,
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            origX: b.x,
                            origY: b.y,
                            origW: b.width,
                            origH: b.height
                          };
                        }}
                        className="absolute -right-1.5 -bottom-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-white bg-[#EF4444]"
                      />
                    </div>
                  ))}
              </div>

              <div className="cf-surface sticky bottom-2 z-40 mt-4 flex flex-wrap items-center gap-2 rounded-full px-3 py-1.5 text-xs shadow-lg">
                <div className="flex items-center gap-1 font-mono">
                  <button type="button" onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))} aria-label="Zoom out" className="rounded-full p-1 hover:bg-[var(--cf-subtle)]"><Minus className="h-3.5 w-3.5" /></button>
                  <span className="w-11 text-center cf-tabular">{Math.round(zoom * 100)}%</span>
                  <button type="button" onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))} aria-label="Zoom in" className="rounded-full p-1 hover:bg-[var(--cf-subtle)]"><Plus className="h-3.5 w-3.5" /></button>
                  <button type="button" onClick={() => setZoom(1.1)} className="rounded-full px-2 py-0.5 text-[11px] text-[var(--cf-text-secondary)] hover:bg-[var(--cf-subtle)]">Fit</button>
                </div>
                <span className="h-4 w-px bg-[var(--cf-border-strong)]" />
                <div className="flex items-center gap-1 font-mono">
                  <button type="button" disabled={activePage <= 0} onClick={() => setActivePage((p) => Math.max(0, p - 1))} aria-label="Previous page" className="rounded-full p-1 hover:bg-[var(--cf-subtle)] disabled:opacity-35"><ChevronLeft className="h-3.5 w-3.5" /></button>
                  <span className="px-1 text-[var(--cf-text-secondary)] cf-tabular">{activePage + 1} / {pageCount}</span>
                  <button type="button" disabled={activePage >= pageCount - 1} onClick={() => setActivePage((p) => Math.min(pageCount - 1, p + 1))} aria-label="Next page" className="rounded-full p-1 hover:bg-[var(--cf-subtle)] disabled:opacity-35"><ChevronRight className="h-3.5 w-3.5" /></button>
                </div>
                <span className="h-4 w-px bg-[var(--cf-border-strong)]" />
                <button type="button" onClick={() => setFullscreen((f) => !f)} aria-label="Toggle fullscreen studio" title="Fullscreen Studio" className="rounded-full p-1 text-[var(--cf-text-secondary)] hover:bg-[var(--cf-subtle)] hover:text-[var(--cf-text)]">
                  {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                </button>
                <button type="button" onClick={() => setShortcutsOpen((s) => !s)} aria-label="Keyboard shortcuts" title="Keyboard shortcuts" className="rounded-full p-1 text-[var(--cf-text-secondary)] hover:bg-[var(--cf-subtle)] hover:text-[var(--cf-text)]">
                  <Keyboard className="h-3.5 w-3.5" />
                </button>
              </div>
              {shortcutsOpen ? (
                <div className="cf-surface mt-2 flex flex-wrap items-center justify-center gap-3 rounded-[12px] px-3 py-2 font-mono text-[11px] text-[var(--cf-text-secondary)]">
                  <span>Ctrl+Z Undo</span>
                  <span>Ctrl+Shift+Z Redo</span>
                  <span>Ctrl+C / V Copy-Paste</span>
                  <span>Delete Remove</span>
                  <span>Double-click Edit Text</span>
                </div>
              ) : null}
            </div>

            <div className="space-y-4 lg:col-span-3">
              {activeTextEdit ? (
                <div className="cf-surface rounded-[14px] border-[#7C3AED]/40 p-4 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <h2 className="font-semibold text-[#7C3AED]">Editing Existing PDF Text</h2>
                    <button type="button" onClick={() => setEditingSpanId(null)}><X className="h-3.5 w-3.5" /></button>
                  </div>
                  <p className="text-[11px] text-[var(--cf-text-muted)]">
                    Original: <span className="font-mono">&ldquo;{activeTextEdit.originalText}&rdquo;</span>
                  </p>
                  <textarea
                    rows={3}
                    value={activeTextEdit.newText}
                    onChange={(e) => updateTextEdit(activeTextEdit.id, { newText: e.target.value })}
                    className="cf-input w-full p-2 text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span>Font Size</span>
                      <input type="number" min={6} max={72} value={Math.round(activeTextEdit.fontSize)} onChange={(e) => updateTextEdit(activeTextEdit.id, { fontSize: Number(e.target.value) })} className="cf-input w-full px-2 py-1 font-mono" />
                    </label>
                    <label className="space-y-1">
                      <span>Font</span>
                      <select value={activeTextEdit.fontFamily ?? 'helvetica'} onChange={(e) => updateTextEdit(activeTextEdit.id, { fontFamily: e.target.value as 'helvetica' | 'times' | 'courier' })} className="cf-input w-full px-2 py-1">
                        <option value="helvetica">Helvetica</option>
                        <option value="times">Times</option>
                        <option value="courier">Courier</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span>Text Color</span>
                      <input type="color" value={activeTextEdit.color} onChange={(e) => updateTextEdit(activeTextEdit.id, { color: e.target.value })} className="h-8 w-full rounded" />
                    </label>
                    <label className="space-y-1">
                      <span>Paper Fill</span>
                      <input type="color" value={activeTextEdit.bgColor} onChange={(e) => updateTextEdit(activeTextEdit.id, { bgColor: e.target.value })} className="h-8 w-full rounded" />
                    </label>
                  </div>
                  <div className="flex gap-1.5">
                    <button type="button" onClick={() => updateTextEdit(activeTextEdit.id, { bold: !activeTextEdit.bold })} className={`rounded-lg p-1.5 ${activeTextEdit.bold ? 'bg-[#7C3AED] text-white' : 'cf-btn-secondary'}`}><Bold className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => updateTextEdit(activeTextEdit.id, { italic: !activeTextEdit.italic })} className={`rounded-lg p-1.5 ${activeTextEdit.italic ? 'bg-[#7C3AED] text-white' : 'cf-btn-secondary'}`}><Italic className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => updateTextEdit(activeTextEdit.id, { underline: !activeTextEdit.underline })} className={`rounded-lg p-1.5 ${activeTextEdit.underline ? 'bg-[#7C3AED] text-white' : 'cf-btn-secondary'}`}><Underline className="h-3.5 w-3.5" /></button>
                    <button
                      type="button"
                      onClick={() => updateTextEdit(activeTextEdit.id, { newText: activeTextEdit.originalText })}
                      className="cf-btn-secondary ml-auto px-2 py-1 text-[11px]"
                    >
                      Revert
                    </button>
                  </div>
                </div>
              ) : (
                <div className="cf-surface rounded-[14px] p-4 space-y-3 text-xs">
                  <h2 className="font-semibold">Element Properties</h2>
                  {!selectedOverlay ? (
                    <p className="text-[var(--cf-text-secondary)]">
                      {toolMode === 'edit-text'
                        ? `Detected ${currentPageData?.spans.length ?? 0} editable text blocks on this page. Click any text on the PDF to edit it, or drag any added element.`
                        : 'Click an overlay to move, resize, or customize its style.'}
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {selectedOverlay.text !== undefined ? (
                        <textarea rows={2} value={selectedOverlay.text} onChange={(e) => updateSelectedOverlay({ text: e.target.value })} className="cf-input w-full px-2.5 py-1.5" />
                      ) : null}
                      <div className="flex gap-1.5">
                        <button type="button" onClick={() => updateSelectedOverlay({ bold: !selectedOverlay.bold })} className={`rounded-lg p-1.5 ${selectedOverlay.bold ? 'bg-[#7C3AED] text-white' : 'cf-btn-secondary'}`}><Bold className="h-3.5 w-3.5" /></button>
                        <button type="button" onClick={() => updateSelectedOverlay({ italic: !selectedOverlay.italic })} className={`rounded-lg p-1.5 ${selectedOverlay.italic ? 'bg-[#7C3AED] text-white' : 'cf-btn-secondary'}`}><Italic className="h-3.5 w-3.5" /></button>
                        <button type="button" onClick={() => updateSelectedOverlay({ underline: !selectedOverlay.underline })} className={`rounded-lg p-1.5 ${selectedOverlay.underline ? 'bg-[#7C3AED] text-white' : 'cf-btn-secondary'}`}><Underline className="h-3.5 w-3.5" /></button>
                        <select value={selectedOverlay.fontFamily ?? 'helvetica'} onChange={(e) => updateSelectedOverlay({ fontFamily: e.target.value as 'helvetica' | 'times' | 'courier' })} className="cf-input flex-1 px-2 py-1 text-xs">
                          <option value="helvetica">Helvetica</option>
                          <option value="times">Times</option>
                          <option value="courier">Courier</option>
                        </select>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1"><span>Color</span><input type="color" value={selectedOverlay.color ?? '#171526'} onChange={(e) => updateSelectedOverlay({ color: e.target.value })} className="h-8 w-full rounded" /></label>
                        <label className="space-y-1"><span>Font Size</span><input type="number" min={8} max={72} value={selectedOverlay.fontSize ?? 14} onChange={(e) => updateSelectedOverlay({ fontSize: Number(e.target.value) })} className="cf-input w-full px-2 py-1 font-mono" /></label>
                        <label className="space-y-1"><span>Opacity ({Math.round((selectedOverlay.opacity ?? 1) * 100)}%)</span><input type="range" min={0.1} max={1} step={0.05} value={selectedOverlay.opacity ?? 1} onChange={(e) => updateSelectedOverlay({ opacity: Number(e.target.value) })} className="w-full accent-[#7C3AED]" /></label>
                        <label className="space-y-1"><span>Rotation ({selectedOverlay.rotation ?? 0}°)</span><input type="range" min={-180} max={180} value={selectedOverlay.rotation ?? 0} onChange={(e) => updateSelectedOverlay({ rotation: Number(e.target.value) })} className="w-full accent-[#7C3AED]" /></label>
                      </div>
                      <button type="button" onClick={() => { commitState(overlays.filter((o) => o.id !== selectedOverlay.id), textEdits); setSelectedId(null); }} className="cf-btn-secondary w-full py-1.5 text-[#EF4444]">
                        Delete Selected Element
                      </button>
                    </div>
                  )}
                </div>
              )}

              {pageOverlays.length > 0 ? (
                <div className="cf-surface rounded-[14px] p-3.5 space-y-2 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--cf-text)]">
                    <Layers className="h-3.5 w-3.5 text-[#7C3AED]" />
                    <span>Page {activePage + 1} Layers ({pageOverlays.length})</span>
                  </div>
                  <div className="space-y-1 max-h-40 overflow-y-auto">
                    {pageOverlays.map((ov) => (
                      <div
                        key={ov.id}
                        onClick={() => {
                          setSelectedId(ov.id);
                          setSelectedRedactId(null);
                          setEditingSpanId(null);
                        }}
                        className={`flex cursor-pointer items-center justify-between gap-1.5 rounded-[9px] border px-2 py-1.5 text-[11px] transition ${
                          selectedId === ov.id
                            ? 'border-[#7C3AED] bg-[#7C3AED]/10'
                            : 'border-[var(--cf-border)] bg-[var(--cf-surface)]'
                        }`}
                      >
                        <span className="truncate font-medium capitalize">
                          {ov.type}{ov.text ? ` · ${ov.text}` : ''}
                        </span>
                        <div className="flex shrink-0 items-center gap-0.5">
                          <button type="button" onClick={(e) => { e.stopPropagation(); moveOverlayZOrder(ov.id, -1); }} aria-label="Send backward" className="rounded p-0.5 hover:bg-[var(--cf-subtle)]"><ArrowDown className="h-3 w-3" /></button>
                          <button type="button" onClick={(e) => { e.stopPropagation(); moveOverlayZOrder(ov.id, 1); }} aria-label="Bring forward" className="rounded p-0.5 hover:bg-[var(--cf-subtle)]"><ArrowUp className="h-3 w-3" /></button>
                          <button type="button" onClick={(e) => { e.stopPropagation(); duplicateOverlayById(ov.id); }} aria-label="Duplicate object" className="rounded p-0.5 hover:bg-[var(--cf-subtle)]"><Copy className="h-3 w-3" /></button>
                          <button type="button" onClick={(e) => { e.stopPropagation(); commitState(overlays.filter((x) => x.id !== ov.id), textEdits); if (selectedId === ov.id) setSelectedId(null); }} aria-label="Remove object" className="rounded p-0.5 text-[#EF4444] hover:bg-[#EF4444]/10"><Trash2 className="h-3 w-3" /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {changedTextEdits.length > 0 ? (
                <div className="cf-surface rounded-[14px] p-3.5 space-y-1.5 text-xs">
                  <div className="font-semibold text-[#10B981]">Edited Existing Text ({changedTextEdits.length})</div>
                  {changedTextEdits.slice(0, 6).map((ed) => (
                    <button key={ed.id} type="button" onClick={() => { setActivePage(ed.pageIndex); setEditingSpanId(ed.id); }} className="block w-full truncate rounded bg-[var(--cf-subtle)] px-2 py-1 text-left text-[11px]">
                      P{ed.pageIndex + 1}: {ed.newText || '(removed)'}
                    </button>
                  ))}
                </div>
              ) : null}

              <div className="cf-surface rounded-[14px] p-4 space-y-2.5 text-xs">
                <h2 className="font-semibold">Watermark, Header &amp; Footer</h2>
                <input value={watermarkText} onChange={(e) => setWatermarkText(e.target.value)} placeholder="Diagonal text watermark" className="cf-input w-full px-2.5 py-1.5" />
                <input value={headerText} onChange={(e) => setHeaderText(e.target.value)} placeholder="Header text (all pages)" className="cf-input w-full px-2.5 py-1.5" />
                <input value={footerText} onChange={(e) => setFooterText(e.target.value)} placeholder="Footer text (all pages)" className="cf-input w-full px-2.5 py-1.5" />
                <label className="inline-flex items-center gap-2">
                  <input type="checkbox" checked={addPageNumbers} onChange={(e) => setAddPageNumbers(e.target.checked)} className="accent-[#7C3AED]" />
                  Add Page Numbers (1 / N)
                </label>
              </div>

              {redactBoxes.length > 0 ? (
                <div className="rounded-[14px] border border-[#EF4444]/40 bg-[#EF4444]/10 p-3 space-y-2 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-[#DC2626] dark:text-[#FCA5A5]">
                    <ShieldAlert className="h-4 w-4" />
                    Permanent Redaction Boxes ({redactBoxes.length})
                  </div>
                  <p className="text-[11px]">Drag and resize redaction boxes directly on the PDF canvas.</p>
                  <button type="button" onClick={() => setRedactBoxes([])} className="cf-btn-secondary w-full py-1 text-[11px] text-[#EF4444]">
                    Clear All Redaction Boxes
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </>
      )}

      {sigModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm" onClick={() => setSigModalOpen(false)}>
          <div className="cf-surface w-full max-w-lg rounded-[20px] p-5 shadow-2xl space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">Insert Visual Signature</h2>
              <button type="button" onClick={() => setSigModalOpen(false)}><X className="h-4 w-4" /></button>
            </div>
            <div className="flex gap-2 text-xs">
              {(['draw', 'type', 'upload'] as const).map((t) => (
                <button key={t} type="button" onClick={() => setSigTab(t)} className={`rounded-[10px] px-3 py-1.5 capitalize ${sigTab === t ? 'bg-[#7C3AED] text-white' : 'cf-btn-secondary'}`}>
                  {t}
                </button>
              ))}
            </div>
            {sigTab === 'draw' ? (
              <div className="space-y-2">
                <canvas
                  ref={sigCanvasRef}
                  width={460}
                  height={150}
                  onPointerDown={(e) => {
                    sigDrawingRef.current = true;
                    const ctx = sigCanvasRef.current?.getContext('2d');
                    const r = e.currentTarget.getBoundingClientRect();
                    if (ctx) {
                      ctx.strokeStyle = '#171526';
                      ctx.lineWidth = 2.6;
                      ctx.lineCap = 'round';
                      ctx.beginPath();
                      ctx.moveTo(e.clientX - r.left, e.clientY - r.top);
                    }
                  }}
                  onPointerMove={(e) => {
                    if (!sigDrawingRef.current) return;
                    const ctx = sigCanvasRef.current?.getContext('2d');
                    const r = e.currentTarget.getBoundingClientRect();
                    if (ctx) {
                      ctx.lineTo(e.clientX - r.left, e.clientY - r.top);
                      ctx.stroke();
                    }
                  }}
                  onPointerUp={() => {
                    sigDrawingRef.current = false;
                    if (sigCanvasRef.current) setSigPreview(sigCanvasRef.current.toDataURL('image/png'));
                  }}
                  className="w-full cursor-crosshair rounded-[12px] border border-[var(--cf-border-strong)] bg-white touch-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    const c = sigCanvasRef.current;
                    c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
                    setSigPreview(null);
                  }}
                  className="cf-btn-secondary px-2.5 py-1 text-xs"
                >
                  Clear Pad
                </button>
              </div>
            ) : sigTab === 'type' ? (
              <div className="space-y-2">
                <input value={typedSig} onChange={(e) => setTypedSig(e.target.value)} className="cf-input w-full px-3 py-2 text-sm" />
                <div className="flex gap-2 text-xs">
                  {(
                    [
                      ['Georgia, serif', 'Serif Italic'],
                      ['cursive', 'Script'],
                      ['Inter, sans-serif', 'Clean Sans']
                    ] as const
                  ).map(([font, label]) => (
                    <button key={font} type="button" onClick={() => setSigFont(font)} className={`rounded-lg px-2.5 py-1 ${sigFont === font ? 'bg-[#7C3AED] text-white' : 'cf-btn-secondary'}`}>
                      {label}
                    </button>
                  ))}
                </div>
                <div className="rounded-[12px] border border-[var(--cf-border)] bg-white p-4 text-center text-3xl italic text-[#171526]" style={{ fontFamily: sigFont }}>
                  {typedSig || 'Signature'}
                </div>
              </div>
            ) : (
              <div className="space-y-2 text-xs">
                <input
                  type="file"
                  accept="image/*"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const raw = new Uint8Array(await f.arrayBuffer());
                    const cleaned = await removeBackgroundLocalInBrowser(raw, f.name, { mode: 'signature', replacementBg: 'transparent' });
                    const copy = new Uint8Array(cleaned.bytes.byteLength);
                    copy.set(cleaned.bytes);
                    const reader = new FileReader();
                    reader.onload = () => {
                      if (typeof reader.result === 'string') setSigPreview(reader.result);
                    };
                    reader.readAsDataURL(new Blob([copy.buffer], { type: 'image/png' }));
                  }}
                />
                {sigPreview ? <img src={sigPreview} alt="Signature preview" className="max-h-24 rounded border bg-white p-2" /> : null}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSigModalOpen(false)} className="cf-btn-secondary px-3 py-1.5 text-xs">Cancel</button>
              <button type="button" onClick={placeSignatureOnCanvas} className="cf-btn-primary px-4 py-1.5 text-xs">Place Draggable Signature</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default PdfEditorWorkspace;
