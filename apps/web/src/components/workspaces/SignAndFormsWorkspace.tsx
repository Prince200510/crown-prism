'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Calendar,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Download,
  Eraser,
  Info,
  PenTool,
  Trash2,
  Type
} from 'lucide-react';
import {
  applyPdfEditsInBrowser,
  inspectPdfPagesInBrowser,
  removeBackgroundLocalInBrowser,
  renderPdfPageToDataUrl,
  type PdfEditorOverlayItem,
  type PdfFormFieldSpec
} from '@crownprism/browser-processing';
import type { ToolDefinition } from '@crownprism/shared-types';
import { ProcessingLocationBadge, SkeletonBlock } from '@crownprism/ui';
import { UniversalDropzone } from '@/components/UniversalDropzone';
import { triggerBytesDownload } from '@/lib/download';
import { useCrownStore, type WorkspaceFileEntry } from '@/lib/store';

const SAVED_SIG_KEY = 'crownprism_optin_signature_v1';

interface PlacedItem {
  id: string;
  kind: 'signature' | 'date' | 'initials' | 'text-field' | 'checkbox-field';
  pageIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  value?: string | boolean;
  imageDataUrl?: string;
}

interface DragState {
  mode: 'move' | 'resize';
  id: string;
  startX: number;
  startY: number;
  origX: number;
  origY: number;
  origW: number;
  origH: number;
}

export function SignAndFormsWorkspace({ tool }: { tool: ToolDefinition }) {
  const locale = useCrownStore((s) => s.locale);
  const stagedFiles = useCrownStore((s) => s.stagedFiles);
  const recordRecentTool = useCrownStore((s) => s.recordRecentTool);

  const [entry, setEntry] = useState<WorkspaceFileEntry | null>(() =>
    stagedFiles.find((f) => f.inspected.detectedFormat === 'pdf') ?? null
  );
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [pageSizes, setPageSizes] = useState<Array<{ width: number; height: number }>>([]);
  const [activePage, setActivePage] = useState(0);
  const [pageImages, setPageImages] = useState<Record<number, string>>({});

  const [sigMode, setSigMode] = useState<'draw' | 'type' | 'upload'>('draw');
  const [typedSig, setTypedSig] = useState('Prince Maurya');
  const [sigDataUrl, setSigDataUrl] = useState<string | null>(null);
  const [initialsText, setInitialsText] = useState('PM');
  const [consentSaveLocal, setConsentSaveLocal] = useState(false);
  const [flattenForms, setFlattenForms] = useState(false);

  const [items, setItems] = useState<PlacedItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const drawCanvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const dragRef = useRef<DragState | null>(null);
  const zoom = 1.05;

  useEffect(() => {
    recordRecentTool(tool.id);
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem(SAVED_SIG_KEY);
      if (saved) {
        setSigDataUrl(saved);
        setConsentSaveLocal(true);
      }
    }
  }, [tool.id, recordRecentTool]);

  useEffect(() => {
    if (!entry) return;
    let active = true;
    setPageImages({});
    entry.file.arrayBuffer().then(async (buf) => {
      const bytes = new Uint8Array(buf);
      const info = await inspectPdfPagesInBrowser(bytes);
      if (!active) return;
      setPdfBytes(bytes);
      setPageCount(info.pageCount);
      setPageSizes(info.pages);
      setActivePage(0);
    });
    return () => {
      active = false;
    };
  }, [entry]);

  useEffect(() => {
    if (!pdfBytes || pageCount === 0 || pageImages[activePage]) return;
    let active = true;
    renderPdfPageToDataUrl(pdfBytes, activePage + 1, 1.5, 'image/png', 0.9)
      .then((snap) => {
        if (active) setPageImages((prev) => ({ ...prev, [activePage]: snap.dataUrl }));
      });
    return () => {
      active = false;
    };
  }, [pdfBytes, activePage, pageCount, pageImages]);

  const currentSize = pageSizes[activePage] ?? { width: 595, height: 842 };

  const onPointerMove = useCallback(
    (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const dx = (e.clientX - d.startX) / zoom;
      const dy = (e.clientY - d.startY) / zoom;
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== d.id) return it;
          if (d.mode === 'move') {
            return {
              ...it,
              x: Math.max(0, Math.min(currentSize.width - 20, Math.round(d.origX + dx))),
              y: Math.max(0, Math.min(currentSize.height - 20, Math.round(d.origY + dy)))
            };
          }
          return {
            ...it,
            width: Math.max(24, Math.round(d.origW + dx)),
            height: Math.max(18, Math.round(d.origH + dy))
          };
        })
      );
    },
    [currentSize.height, currentSize.width]
  );

  const onPointerUp = useCallback(() => {
    dragRef.current = null;
  }, []);

  useEffect(() => {
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [onPointerMove, onPointerUp]);

  const clearDrawPad = () => {
    const c = drawCanvasRef.current;
    if (!c) return;
    c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    setSigDataUrl(null);
  };

  const captureDrawnSig = () => {
    const c = drawCanvasRef.current;
    if (!c) return;
    const url = c.toDataURL('image/png');
    setSigDataUrl(url);
    if (consentSaveLocal) window.localStorage.setItem(SAVED_SIG_KEY, url);
  };

  const buildTypedSig = () => {
    const c = document.createElement('canvas');
    c.width = 480;
    c.height = 160;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#171526';
    ctx.font = 'italic 54px Georgia, serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(typedSig, 20, 86);
    const url = c.toDataURL('image/png');
    setSigDataUrl(url);
    if (consentSaveLocal) window.localStorage.setItem(SAVED_SIG_KEY, url);
  };

  const handleUploadSig = async (file: File) => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const cleaned = await removeBackgroundLocalInBrowser(bytes, file.name, { mode: 'signature', replacementBg: 'transparent' });
    const copy = new Uint8Array(cleaned.bytes.byteLength);
    copy.set(cleaned.bytes);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSigDataUrl(reader.result);
        if (consentSaveLocal) window.localStorage.setItem(SAVED_SIG_KEY, reader.result);
      }
    };
    reader.readAsDataURL(new Blob([copy.buffer], { type: 'image/png' }));
  };

  const placeItem = (kind: PlacedItem['kind']) => {
    if (kind === 'signature' && !sigDataUrl) {
      setStatus('Draw, type, or upload your signature first.');
      return;
    }
    const id = `pl-${Date.now()}`;
    const item: PlacedItem = {
      id,
      kind,
      pageIndex: activePage,
      x: 100,
      y: 120 + (items.length % 5) * 44,
      width: kind === 'signature' ? 160 : kind === 'checkbox-field' ? 22 : kind === 'initials' ? 64 : 180,
      height: kind === 'signature' ? 60 : kind === 'checkbox-field' ? 22 : 26,
      label:
        kind === 'signature'
          ? 'Signature'
          : kind === 'date'
            ? `Date: ${new Date().toISOString().slice(0, 10)}`
            : kind === 'initials'
              ? initialsText || 'PM'
              : kind === 'text-field'
                ? `field_${items.length + 1}`
                : `check_${items.length + 1}`,
      value: kind === 'checkbox-field' ? true : '',
      imageDataUrl: kind === 'signature' ? sigDataUrl ?? undefined : undefined
    };
    setItems((prev) => [...prev, item]);
    setSelectedId(id);
    setStatus('Drag or resize the placed item anywhere on the PDF page.');
  };

  const handleExportSigned = async () => {
    if (!pdfBytes || !entry) return;
    const overlays: PdfEditorOverlayItem[] = [];
    const formFields: PdfFormFieldSpec[] = [];

    for (const it of items) {
      if (it.kind === 'signature' && it.imageDataUrl) {
        overlays.push({
          id: it.id,
          pageIndex: it.pageIndex,
          type: 'signature',
          x: it.x,
          y: it.y,
          width: it.width,
          height: it.height,
          imageDataUrl: it.imageDataUrl
        });
      } else if (it.kind === 'date') {
        overlays.push({
          id: it.id,
          pageIndex: it.pageIndex,
          type: 'text',
          x: it.x,
          y: it.y,
          width: it.width,
          height: it.height,
          fontSize: 12,
          color: '#171526',
          text: it.label
        });
      } else if (it.kind === 'initials') {
        overlays.push({
          id: it.id,
          pageIndex: it.pageIndex,
          type: 'stamp',
          x: it.x,
          y: it.y,
          width: it.width,
          height: it.height,
          fontSize: 13,
          color: '#4C1D95',
          text: it.label
        });
      } else if (it.kind === 'text-field' || it.kind === 'checkbox-field') {
        formFields.push({
          pageIndex: it.pageIndex,
          type: it.kind === 'text-field' ? 'text' : 'checkbox',
          name: it.label,
          x: it.x,
          y: it.y,
          width: it.width,
          height: it.height,
          value: it.value
        });
      }
    }

    const out = await applyPdfEditsInBrowser(pdfBytes, entry.file.name, {
      overlays,
      formFields,
      flattenForms
    });
    triggerBytesDownload(out.bytes, out.filename.replace('_edited', '_signed'), out.mimeType);
    setStatus('Exported signed PDF with placed signatures and form fields.');
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 lg:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cf-border)] pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{tool.title[locale]}</h1>
          <p className="text-sm text-[var(--cf-text-secondary)]">
            Create your signature and drag/resize signatures, dates, initials, and fillable form fields directly onto your PDF.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ProcessingLocationBadge location="browser" locale={locale} compact />
          {entry ? (
            <button type="button" onClick={handleExportSigned} className="cf-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs">
              <Download className="h-4 w-4" /> Export Signed PDF
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex items-start gap-2.5 rounded-[14px] border border-[#3B82F6]/30 bg-[#3B82F6]/10 p-3.5 text-xs text-[#1D4ED8] dark:text-[#93C5FD]">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          <strong>Visual Signature Notice:</strong> Drawn, typed, and image signatures placed here are visual electronic signatures, distinct from X.509 PKI certificate-backed cryptographic signatures.
        </span>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-4">
          <div className="cf-surface rounded-[16px] p-4 space-y-3">
            <h2 className="text-sm font-semibold">1. Create Signature</h2>
            <div className="flex gap-2 text-xs">
              {(['draw', 'type', 'upload'] as const).map((m) => (
                <button key={m} type="button" onClick={() => setSigMode(m)} className={`rounded-[10px] px-3 py-1.5 capitalize ${sigMode === m ? 'bg-[#7C3AED] text-white' : 'cf-btn-secondary'}`}>
                  {m}
                </button>
              ))}
            </div>

            {sigMode === 'draw' ? (
              <div className="space-y-2">
                <canvas
                  ref={drawCanvasRef}
                  width={380}
                  height={130}
                  onPointerDown={(e) => {
                    drawingRef.current = true;
                    const ctx = drawCanvasRef.current?.getContext('2d');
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
                    if (!drawingRef.current) return;
                    const ctx = drawCanvasRef.current?.getContext('2d');
                    const r = e.currentTarget.getBoundingClientRect();
                    if (ctx) {
                      ctx.lineTo(e.clientX - r.left, e.clientY - r.top);
                      ctx.stroke();
                    }
                  }}
                  onPointerUp={() => {
                    drawingRef.current = false;
                    captureDrawnSig();
                  }}
                  className="w-full cursor-crosshair rounded-[12px] border border-[var(--cf-border-strong)] bg-white touch-none"
                />
                <button type="button" onClick={clearDrawPad} className="cf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs">
                  <Eraser className="h-3.5 w-3.5" /> Clear Pad
                </button>
              </div>
            ) : sigMode === 'type' ? (
              <div className="flex gap-2">
                <input value={typedSig} onChange={(e) => setTypedSig(e.target.value)} className="cf-input flex-1 px-3 py-2 text-sm" />
                <button type="button" onClick={buildTypedSig} className="cf-btn-primary px-3 py-2 text-xs">Create</button>
              </div>
            ) : (
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleUploadSig(f);
                }}
                className="text-xs"
              />
            )}

            {sigDataUrl ? (
              <div className="rounded-[12px] border border-[var(--cf-border)] bg-white p-2">
                <img src={sigDataUrl} alt="Prepared signature" className="max-h-20 object-contain" />
              </div>
            ) : null}

            <label className="inline-flex items-center gap-2 text-xs text-[var(--cf-text-secondary)]">
              <input
                type="checkbox"
                checked={consentSaveLocal}
                onChange={(e) => {
                  setConsentSaveLocal(e.target.checked);
                  if (!e.target.checked) window.localStorage.removeItem(SAVED_SIG_KEY);
                  else if (sigDataUrl) window.localStorage.setItem(SAVED_SIG_KEY, sigDataUrl);
                }}
                className="accent-[#7C3AED]"
              />
              Remember signature in this browser (opt-in)
            </label>
          </div>

          <div className="cf-surface rounded-[16px] p-4 space-y-2.5 text-xs">
            <h2 className="text-sm font-semibold">2. Place Draggable Elements</h2>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" disabled={!entry} onClick={() => placeItem('signature')} className="cf-btn-primary inline-flex items-center justify-center gap-1.5 py-2">
                <PenTool className="h-3.5 w-3.5" /> Place Signature
              </button>
              <button type="button" disabled={!entry} onClick={() => placeItem('date')} className="cf-btn-secondary inline-flex items-center justify-center gap-1.5 py-2">
                <Calendar className="h-3.5 w-3.5" /> + Date Stamp
              </button>
              <button type="button" disabled={!entry} onClick={() => placeItem('text-field')} className="cf-btn-secondary inline-flex items-center justify-center gap-1.5 py-2">
                <Type className="h-3.5 w-3.5" /> + Form Input
              </button>
              <button type="button" disabled={!entry} onClick={() => placeItem('checkbox-field')} className="cf-btn-secondary inline-flex items-center justify-center gap-1.5 py-2">
                <CheckSquare className="h-3.5 w-3.5" /> + Checkbox
              </button>
            </div>
            <div className="flex gap-2">
              <input value={initialsText} onChange={(e) => setInitialsText(e.target.value)} placeholder="Initials (e.g. PM)" className="cf-input flex-1 px-2.5 py-1.5" />
              <button type="button" disabled={!entry} onClick={() => placeItem('initials')} className="cf-btn-secondary px-3 py-1.5">+ Initials</button>
            </div>
            <label className="inline-flex items-center gap-2 pt-1">
              <input type="checkbox" checked={flattenForms} onChange={(e) => setFlattenForms(e.target.checked)} className="accent-[#7C3AED]" />
              Flatten form fields on export
            </label>
            {status ? <p className="text-[#10B981]">{status}</p> : null}
          </div>
        </div>

        <div className="space-y-4 lg:col-span-8">
          {!entry ? (
            <UniversalDropzone
              locale={locale}
              accept=".pdf"
              multiple={false}
              onFilesInspected={(entries) => setEntry(entries[0] ?? null)}
            />
          ) : (
            <div className="cf-surface rounded-[16px] p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">{entry.file.name}</span>
                <div className="flex items-center gap-2 font-mono">
                  <button type="button" disabled={activePage <= 0} onClick={() => setActivePage((p) => p - 1)} className="cf-btn-secondary p-1 disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
                  <span>Page {activePage + 1} / {pageCount}</span>
                  <button type="button" disabled={activePage >= pageCount - 1} onClick={() => setActivePage((p) => p + 1)} className="cf-btn-secondary p-1 disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
                </div>
              </div>

              <div className="flex justify-center overflow-auto rounded-[12px] bg-[var(--cf-subtle)] p-4">
                <div
                  className="relative bg-white shadow-lg select-none"
                  style={{ width: `${currentSize.width * zoom}px`, height: `${currentSize.height * zoom}px` }}
                  onPointerDown={() => setSelectedId(null)}
                >
                  {pageImages[activePage] ? (
                    <img src={pageImages[activePage]} alt={`Page ${activePage + 1}`} className="pointer-events-none h-full w-full" />
                  ) : (
                    <SkeletonBlock className="h-full w-full rounded-none" />
                  )}

                  {items
                    .filter((it) => it.pageIndex === activePage)
                    .map((it) => (
                      <div
                        key={it.id}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setSelectedId(it.id);
                          dragRef.current = {
                            mode: 'move',
                            id: it.id,
                            startX: e.clientX,
                            startY: e.clientY,
                            origX: it.x,
                            origY: it.y,
                            origW: it.width,
                            origH: it.height
                          };
                        }}
                        style={{
                          left: `${it.x * zoom}px`,
                          top: `${it.y * zoom}px`,
                          width: `${it.width * zoom}px`,
                          height: `${it.height * zoom}px`
                        }}
                        className={`absolute z-20 flex cursor-move items-center justify-center rounded ${
                          selectedId === it.id ? 'ring-2 ring-[#7C3AED]' : 'ring-1 ring-[#7C3AED]/40'
                        } ${it.kind === 'text-field' || it.kind === 'checkbox-field' ? 'bg-[#3B82F6]/15 border border-[#3B82F6]' : ''}`}
                      >
                        {it.kind === 'signature' && it.imageDataUrl ? (
                          <img src={it.imageDataUrl} alt="Signature" className="pointer-events-none h-full w-full object-contain" />
                        ) : it.kind === 'checkbox-field' ? (
                          <span className="font-mono text-xs font-bold text-[#1D4ED8]">✓</span>
                        ) : (
                          <span className="truncate px-1 font-mono text-xs text-[#171526]">{it.label}</span>
                        )}

                        {selectedId === it.id ? (
                          <>
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={() => setItems((prev) => prev.filter((x) => x.id !== it.id))}
                              className="absolute -top-2.5 -right-2.5 rounded-full bg-[#EF4444] p-0.5 text-white shadow"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                            <div
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                dragRef.current = {
                                  mode: 'resize',
                                  id: it.id,
                                  startX: e.clientX,
                                  startY: e.clientY,
                                  origX: it.x,
                                  origY: it.y,
                                  origW: it.width,
                                  origH: it.height
                                };
                              }}
                              className="absolute -right-1.5 -bottom-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-white bg-[#7C3AED]"
                            />
                          </>
                        ) : null}
                      </div>
                    ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default SignAndFormsWorkspace;
