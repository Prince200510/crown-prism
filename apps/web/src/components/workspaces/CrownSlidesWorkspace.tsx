'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Circle,
  Copy,
  Download,
  FileUp,
  ImagePlus,
  Play,
  Plus,
  Square,
  Trash2,
  Type,
  X
} from 'lucide-react';
import JSZip from 'jszip';
import {
  exportSlidesToPptx,
  imagesToPdfInBrowser,
  type CrownSlideItem,
  type CrownSlidePage
} from '@crownprism/browser-processing';
import type { ToolDefinition } from '@crownprism/shared-types';
import { ProcessingLocationBadge } from '@crownprism/ui';
import { postServerRawJson } from '@/lib/apiClient';
import { triggerBytesDownload } from '@/lib/download';
import { useCrownStore } from '@/lib/store';

function defaultDeck(): CrownSlidePage[] {
  return [
    {
      id: 'slide-1',
      title: 'Title Slide',
      background: '#171321',
      items: [
        {
          id: 't1',
          type: 'text',
          x: 8,
          y: 26,
          w: 84,
          h: 18,
          text: 'CrownPrism Executive Deck',
          fontSize: 34,
          bold: true,
          color: '#F5F3FF'
        },
        {
          id: 't2',
          type: 'text',
          x: 8,
          y: 48,
          w: 75,
          h: 12,
          text: 'Your files. Your rules. Export directly to PPTX, PDF, or slide images.',
          fontSize: 16,
          color: '#C4B5FD'
        }
      ]
    },
    {
      id: 'slide-2',
      title: 'Key Metrics',
      background: '#FFFFFF',
      items: [
        {
          id: 't3',
          type: 'text',
          x: 6,
          y: 8,
          w: 80,
          h: 14,
          text: 'Operational Highlights',
          fontSize: 28,
          bold: true,
          color: '#171526'
        },
        {
          id: 'r1',
          type: 'rect',
          x: 6,
          y: 28,
          w: 40,
          h: 36,
          fillColor: '#7C3AED'
        },
        {
          id: 't4',
          type: 'text',
          x: 10,
          y: 38,
          w: 32,
          h: 18,
          text: '100% Local-First Browser Engines',
          fontSize: 18,
          bold: true,
          color: '#FFFFFF'
        }
      ]
    }
  ];
}

export function CrownSlidesWorkspace({ tool }: { tool: ToolDefinition }) {
  const locale = useCrownStore((s) => s.locale);
  const localOnlyMode = useCrownStore((s) => s.localOnlyMode);
  const recordRecentTool = useCrownStore((s) => s.recordRecentTool);

  const [slides, setSlides] = useState<CrownSlidePage[]>(defaultDeck);
  const [activeIdx, setActiveIdx] = useState(0);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [aspect, setAspect] = useState<'16:9' | '4:3'>('16:9');
  const [presentMode, setPresentMode] = useState(false);
  const [editingSlideTextId, setEditingSlideTextId] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const pptxInputRef = useRef<HTMLInputElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const slideDragRef = useRef<{ mode: 'move' | 'resize'; id: string; sx: number; sy: number; ox: number; oy: number; ow: number; oh: number } | null>(null);

  useEffect(() => {
    recordRecentTool(tool.id);
  }, [tool.id, recordRecentTool]);

  useEffect(() => {
    if (!presentMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPresentMode(false);
      if (e.key === 'ArrowRight' || e.key === ' ') setActiveIdx((i) => Math.min(slides.length - 1, i + 1));
      if (e.key === 'ArrowLeft') setActiveIdx((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [presentMode, slides.length]);

  const currentSlide = slides[activeIdx] ?? slides[0]!;
  const selectedItem = currentSlide.items.find((it) => it.id === selectedItemId) ?? null;

  const updateSlide = (updater: (slide: CrownSlidePage) => CrownSlidePage) => {
    setSlides((prev) => prev.map((s, i) => (i === activeIdx ? updater(s) : s)));
  };

  const updateItem = (itemId: string, patch: Partial<CrownSlideItem>) => {
    updateSlide((s) => ({
      ...s,
      items: s.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it))
    }));
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = slideDragRef.current;
      const stage = stageRef.current;
      if (!d || !stage) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dxPct = ((e.clientX - d.sx) / rect.width) * 100;
      const dyPct = ((e.clientY - d.sy) / rect.height) * 100;
      setSlides((prev) =>
        prev.map((s, idx) => {
          if (idx !== activeIdx) return s;
          return {
            ...s,
            items: s.items.map((it) => {
              if (it.id !== d.id) return it;
              if (d.mode === 'move') {
                return {
                  ...it,
                  x: Math.max(0, Math.min(96, Math.round(d.ox + dxPct))),
                  y: Math.max(0, Math.min(96, Math.round(d.oy + dyPct)))
                };
              }
              return {
                ...it,
                w: Math.max(8, Math.min(100 - d.ox, Math.round(d.ow + dxPct))),
                h: Math.max(6, Math.min(100 - d.oy, Math.round(d.oh + dyPct)))
              };
            })
          };
        })
      );
    };
    const onUp = () => {
      slideDragRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [activeIdx]);

  const addItem = (type: CrownSlideItem['type'], imageDataUrl?: string) => {
    const item: CrownSlideItem = {
      id: `item-${Date.now()}`,
      type,
      x: 15,
      y: 25,
      w: type === 'text' ? 50 : 24,
      h: type === 'text' ? 14 : 24,
      text: type === 'text' ? 'New Text Block' : undefined,
      fontSize: 20,
      color: currentSlide.background === '#FFFFFF' ? '#171526' : '#F5F3FF',
      fillColor: '#7C3AED',
      imageDataUrl
    };
    updateSlide((s) => ({ ...s, items: [...s.items, item] }));
    setSelectedItemId(item.id);
  };

  const renderSlideToPngBytes = async (slide: CrownSlidePage): Promise<Uint8Array> => {
    const w = aspect === '16:9' ? 1280 : 1024;
    const h = aspect === '16:9' ? 720 : 768;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');
    ctx.fillStyle = slide.background;
    ctx.fillRect(0, 0, w, h);

    for (const item of slide.items) {
      const x = (item.x / 100) * w;
      const y = (item.y / 100) * h;
      const iw = (item.w / 100) * w;
      const ih = (item.h / 100) * h;
      if (item.type === 'rect') {
        ctx.fillStyle = item.fillColor ?? '#7C3AED';
        ctx.fillRect(x, y, iw, ih);
      } else if (item.type === 'circle') {
        ctx.fillStyle = item.fillColor ?? '#A78BFA';
        ctx.beginPath();
        ctx.ellipse(x + iw / 2, y + ih / 2, iw / 2, ih / 2, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (item.type === 'image' && item.imageDataUrl) {
        const img = await new Promise<HTMLImageElement>((res, rej) => {
          const el = new Image();
          el.onload = () => res(el);
          el.onerror = rej;
          el.src = item.imageDataUrl!;
        });
        ctx.drawImage(img, x, y, iw, ih);
      } else if (item.type === 'text') {
        ctx.fillStyle = item.color ?? '#171526';
        ctx.font = `${item.bold ? '700' : '400'} ${(item.fontSize ?? 20) * 1.4}px Inter, sans-serif`;
        ctx.fillText(item.text ?? '', x, y + (item.fontSize ?? 20) * 1.4, iw);
      }
    }
    const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej()), 'image/png'));
    return new Uint8Array(await blob.arrayBuffer());
  };

  const handleExportPptx = async () => {
    const bytes = await exportSlidesToPptx(slides, aspect);
    triggerBytesDownload(
      bytes,
      'crown-slides.pptx',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    );
    setStatus('Exported crown-slides.pptx');
  };

  const handleExportPdf = async () => {
    const imgs = await Promise.all(
      slides.map(async (s, idx) => ({ name: `slide_${idx + 1}.png`, bytes: await renderSlideToPngBytes(s) }))
    );
    const pdf = await imagesToPdfInBrowser(imgs, { paperSize: 'fit', marginPt: 0 });
    triggerBytesDownload(pdf.bytes, 'crown-slides.pdf', 'application/pdf');
    setStatus('Exported crown-slides.pdf');
  };

  const handleExportImagesZip = async () => {
    const zip = new JSZip();
    for (let i = 0; i < slides.length; i++) {
      zip.file(`slide_${String(i + 1).padStart(2, '0')}.png`, await renderSlideToPngBytes(slides[i]!));
    }
    const bytes = await zip.generateAsync({ type: 'uint8array' });
    triggerBytesDownload(bytes, 'crown-slides-images.zip', 'application/zip');
    setStatus('Exported slide PNG images ZIP');
  };

  const handleImportPptx = async (file: File) => {
    if (localOnlyMode) {
      setStatus('Importing existing PPTX files requires disabling Local-Only Mode.');
      return;
    }
    const fd = new FormData();
    fd.append('file', file);
    const parsed = await postServerRawJson<{ slides: CrownSlidePage[] }>('/api/v1/office/parse-pptx', fd);
    if (parsed.slides.length > 0) {
      setSlides(parsed.slides);
      setActiveIdx(0);
      setStatus(`Imported ${parsed.slides.length} slides from ${file.name}`);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-4 px-4 py-5 lg:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cf-border)] pb-4">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-bold tracking-tight">{tool.title[locale]}</h1>
          <ProcessingLocationBadge location="browser" locale={locale} compact />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <input ref={pptxInputRef} type="file" accept=".pptx" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleImportPptx(f); e.target.value = ''; }} />
          <button type="button" onClick={() => pptxInputRef.current?.click()} className="cf-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs">
            <FileUp className="h-3.5 w-3.5" /> Import PPTX
          </button>
          <button type="button" onClick={() => setPresentMode(true)} className="cf-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs">
            <Play className="h-3.5 w-3.5" /> Present
          </button>
          <button type="button" onClick={handleExportPptx} className="cf-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-xs">
            <Download className="h-3.5 w-3.5" /> PPTX
          </button>
          <button type="button" onClick={handleExportPdf} className="cf-btn-secondary px-2.5 py-1.5 text-xs">PDF</button>
          <button type="button" onClick={handleExportImagesZip} className="cf-btn-secondary px-2.5 py-1.5 text-xs">PNG ZIP</button>
        </div>
      </div>

      {status ? <p className="text-xs text-[#10B981]">{status}</p> : null}

      <div className="cf-surface flex flex-wrap items-center gap-2 rounded-[14px] p-2 text-xs">
        <button type="button" onClick={() => addItem('text')} className="cf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5"><Type className="h-3.5 w-3.5" /> Add Text</button>
        <button type="button" onClick={() => addItem('rect')} className="cf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5"><Square className="h-3.5 w-3.5" /> Rectangle</button>
        <button type="button" onClick={() => addItem('circle')} className="cf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5"><Circle className="h-3.5 w-3.5" /> Circle</button>
        <input ref={imgInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const r = new FileReader();
          r.onload = () => { if (typeof r.result === 'string') addItem('image', r.result); };
          r.readAsDataURL(f);
          e.target.value = '';
        }} />
        <button type="button" onClick={() => imgInputRef.current?.click()} className="cf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5"><ImagePlus className="h-3.5 w-3.5" /> Image</button>
        <select value={aspect} onChange={(e) => setAspect(e.target.value as '16:9' | '4:3')} className="cf-input px-2 py-1.5">
          <option value="16:9">Widescreen 16:9</option>
          <option value="4:3">Standard 4:3</option>
        </select>
        <label className="inline-flex items-center gap-1.5 ml-auto">
          <span>Slide Background</span>
          <input type="color" value={currentSlide.background} onChange={(e) => updateSlide((s) => ({ ...s, background: e.target.value }))} className="h-7 w-9 rounded border border-[var(--cf-border)]" />
        </label>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-2 lg:col-span-2">
          {slides.map((s, idx) => (
            <div
              key={s.id}
              onClick={() => { setActiveIdx(idx); setSelectedItemId(null); }}
              className={`cursor-pointer rounded-[12px] border p-2 ${
                idx === activeIdx ? 'border-[#7C3AED] ring-2 ring-[#7C3AED]/25' : 'border-[var(--cf-border)] bg-[var(--cf-surface)]'
              }`}
            >
              <div className="aspect-video w-full rounded border border-[var(--cf-border)]" style={{ backgroundColor: s.background }} />
              <div className="mt-1.5 flex items-center justify-between text-[11px]">
                <span className="font-mono">#{idx + 1}</span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    aria-label="Duplicate slide"
                    onClick={(e) => {
                      e.stopPropagation();
                      const clone: CrownSlidePage = { ...s, id: `slide-${Date.now()}`, items: s.items.map((it) => ({ ...it, id: `${it.id}-${Date.now()}` })) };
                      setSlides((prev) => [...prev.slice(0, idx + 1), clone, ...prev.slice(idx + 1)]);
                    }}
                    className="rounded p-0.5 hover:bg-[var(--cf-subtle)]"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                  {slides.length > 1 ? (
                    <button
                      type="button"
                      aria-label="Delete slide"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSlides((prev) => prev.filter((_, i) => i !== idx));
                        setActiveIdx(Math.max(0, idx - 1));
                      }}
                      className="rounded p-0.5 text-[#EF4444] hover:bg-[var(--cf-subtle)]"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          ))}
          <button
            type="button"
            onClick={() => {
              setSlides((prev) => [...prev, { id: `slide-${Date.now()}`, title: `Slide ${prev.length + 1}`, background: '#FFFFFF', items: [] }]);
              setActiveIdx(slides.length);
            }}
            className="cf-btn-secondary inline-flex w-full items-center justify-center gap-1 py-2 text-xs"
          >
            <Plus className="h-3.5 w-3.5" /> New Slide
          </button>
        </div>

        <div className="lg:col-span-7">
          <div
            ref={stageRef}
            className={`relative w-full overflow-hidden rounded-[16px] border border-[var(--cf-border-strong)] shadow-lg select-none ${
              aspect === '16:9' ? 'aspect-video' : 'aspect-[4/3]'
            }`}
            style={{ backgroundColor: currentSlide.background }}
            onPointerDown={() => {
              setSelectedItemId(null);
              setEditingSlideTextId(null);
            }}
          >
            {currentSlide.items.map((item) => (
              <div
                key={item.id}
                onPointerDown={(e) => {
                  if (editingSlideTextId === item.id) return;
                  e.stopPropagation();
                  setSelectedItemId(item.id);
                  slideDragRef.current = {
                    mode: 'move',
                    id: item.id,
                    sx: e.clientX,
                    sy: e.clientY,
                    ox: item.x,
                    oy: item.y,
                    ow: item.w,
                    oh: item.h
                  };
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (item.type === 'text') setEditingSlideTextId(item.id);
                }}
                style={{
                  left: `${item.x}%`,
                  top: `${item.y}%`,
                  width: `${item.w}%`,
                  height: `${item.h}%`,
                  backgroundColor: item.type === 'rect' || item.type === 'circle' ? item.fillColor : 'transparent',
                  borderRadius: item.type === 'circle' ? '9999px' : '6px'
                }}
                className={`absolute cursor-move p-1 ${
                  selectedItemId === item.id ? 'ring-2 ring-[#7C3AED]' : 'hover:ring-1 hover:ring-[#7C3AED]/60'
                }`}
              >
                {item.type === 'text' ? (
                  editingSlideTextId === item.id ? (
                    <textarea
                      autoFocus
                      value={item.text ?? ''}
                      onChange={(e) => updateItem(item.id, { text: e.target.value })}
                      onBlur={() => setEditingSlideTextId(null)}
                      style={{
                        color: item.color,
                        fontSize: `${item.fontSize ?? 20}px`,
                        fontWeight: item.bold ? 700 : 400
                      }}
                      className="h-full w-full resize-none bg-transparent leading-snug outline-none"
                    />
                  ) : (
                    <div
                      style={{
                        color: item.color,
                        fontSize: `${item.fontSize ?? 20}px`,
                        fontWeight: item.bold ? 700 : 400
                      }}
                      className="pointer-events-none h-full w-full leading-snug"
                    >
                      {item.text}
                    </div>
                  )
                ) : item.type === 'image' && item.imageDataUrl ? (
                  <img src={item.imageDataUrl} alt="Slide visual" className="pointer-events-none h-full w-full object-contain" />
                ) : null}

                {selectedItemId === item.id ? (
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      slideDragRef.current = {
                        mode: 'resize',
                        id: item.id,
                        sx: e.clientX,
                        sy: e.clientY,
                        ox: item.x,
                        oy: item.y,
                        ow: item.w,
                        oh: item.h
                      };
                    }}
                    className="absolute -right-1.5 -bottom-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-white bg-[#7C3AED]"
                  />
                ) : null}
              </div>
            ))}
          </div>
        </div>

        <div className="cf-surface rounded-[14px] p-4 space-y-3 text-xs lg:col-span-3">
          <h2 className="font-semibold">Element Inspector</h2>
          {!selectedItem ? (
            <p className="text-[var(--cf-text-secondary)]">Click any text box, shape, or image on the slide to edit properties.</p>
          ) : (
            <div className="space-y-3">
              {selectedItem.type === 'text' ? (
                <>
                  <label className="block space-y-1">
                    <span>Text</span>
                    <textarea
                      rows={3}
                      value={selectedItem.text ?? ''}
                      onChange={(e) => updateItem(selectedItem.id, { text: e.target.value })}
                      className="cf-input w-full p-2 text-xs"
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span>Font Size</span>
                      <input type="number" min={10} max={72} value={selectedItem.fontSize ?? 20} onChange={(e) => updateItem(selectedItem.id, { fontSize: Number(e.target.value) })} className="cf-input w-full px-2 py-1 font-mono" />
                    </label>
                    <label className="space-y-1">
                      <span>Color</span>
                      <input type="color" value={selectedItem.color ?? '#171526'} onChange={(e) => updateItem(selectedItem.id, { color: e.target.value })} className="h-8 w-full rounded" />
                    </label>
                  </div>
                  <label className="inline-flex items-center gap-2">
                    <input type="checkbox" checked={Boolean(selectedItem.bold)} onChange={(e) => updateItem(selectedItem.id, { bold: e.target.checked })} className="accent-[#7C3AED]" />
                    Bold
                  </label>
                </>
              ) : selectedItem.type === 'rect' || selectedItem.type === 'circle' ? (
                <label className="block space-y-1">
                  <span>Fill Color</span>
                  <input type="color" value={selectedItem.fillColor ?? '#7C3AED'} onChange={(e) => updateItem(selectedItem.id, { fillColor: e.target.value })} className="h-9 w-full rounded" />
                </label>
              ) : null}

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1"><span>X ({selectedItem.x}%)</span><input type="range" min={0} max={90} value={selectedItem.x} onChange={(e) => updateItem(selectedItem.id, { x: Number(e.target.value) })} className="w-full accent-[#7C3AED]" /></label>
                <label className="space-y-1"><span>Y ({selectedItem.y}%)</span><input type="range" min={0} max={90} value={selectedItem.y} onChange={(e) => updateItem(selectedItem.id, { y: Number(e.target.value) })} className="w-full accent-[#7C3AED]" /></label>
                <label className="space-y-1"><span>Width ({selectedItem.w}%)</span><input type="range" min={8} max={96} value={selectedItem.w} onChange={(e) => updateItem(selectedItem.id, { w: Number(e.target.value) })} className="w-full accent-[#7C3AED]" /></label>
                <label className="space-y-1"><span>Height ({selectedItem.h}%)</span><input type="range" min={6} max={96} value={selectedItem.h} onChange={(e) => updateItem(selectedItem.id, { h: Number(e.target.value) })} className="w-full accent-[#7C3AED]" /></label>
              </div>

              <button
                type="button"
                onClick={() => {
                  updateSlide((s) => ({ ...s, items: s.items.filter((it) => it.id !== selectedItem.id) }));
                  setSelectedItemId(null);
                }}
                className="cf-btn-secondary w-full py-1.5 text-[#EF4444]"
              >
                Delete Element
              </button>
            </div>
          )}
        </div>
      </div>

      {presentMode ? (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black p-6">
          <button type="button" onClick={() => setPresentMode(false)} className="absolute top-4 right-4 rounded-full bg-white/15 p-2 text-white">
            <X className="h-5 w-5" />
          </button>
          <div
            className="relative aspect-video w-full max-w-6xl overflow-hidden rounded-[12px]"
            style={{ backgroundColor: currentSlide.background }}
          >
            {currentSlide.items.map((item) => (
              <div
                key={item.id}
                style={{
                  left: `${item.x}%`,
                  top: `${item.y}%`,
                  width: `${item.w}%`,
                  height: `${item.h}%`,
                  backgroundColor: item.type === 'rect' || item.type === 'circle' ? item.fillColor : 'transparent',
                  borderRadius: item.type === 'circle' ? '9999px' : '6px'
                }}
                className="absolute p-2"
              >
                {item.type === 'text' ? (
                  <div style={{ color: item.color, fontSize: `${(item.fontSize ?? 20) * 1.25}px`, fontWeight: item.bold ? 700 : 400 }}>
                    {item.text}
                  </div>
                ) : item.type === 'image' && item.imageDataUrl ? (
                  <img src={item.imageDataUrl} alt="" className="h-full w-full object-contain" />
                ) : null}
              </div>
            ))}
          </div>
          <div className="mt-4 flex items-center gap-4 text-xs text-white/80">
            <button type="button" onClick={() => setActiveIdx((i) => Math.max(0, i - 1))} className="rounded bg-white/15 px-3 py-1">Prev</button>
            <span className="font-mono">{activeIdx + 1} / {slides.length}</span>
            <button type="button" onClick={() => setActiveIdx((i) => Math.min(slides.length - 1, i + 1))} className="rounded bg-white/15 px-3 py-1">Next</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default CrownSlidesWorkspace;
