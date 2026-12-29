'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Code2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  Grid,
  Grid2x2,
  Layers,
  Palette,
  Redo2,
  RotateCcw,
  Shield,
  Sliders,
  Sparkles,
  SplitSquareHorizontal,
  Square,
  Trash2,
  Type,
  Undo2
} from 'lucide-react';
import {
  applyImageEditsInBrowser,
  combineImagesInBrowser,
  computeImageHistogramInBrowser,
  extractPaletteFromImage,
  generateFaviconBundleInBrowser,
  type ImageAdjustments,
  type ImageOverlayLayer,
  type RgbHistogramData
} from '@crownprism/browser-processing';
import type { ToolDefinition } from '@crownprism/shared-types';
import { ComparisonSlider, ProcessingLocationBadge } from '@crownprism/ui';
import { UniversalDropzone } from '@/components/UniversalDropzone';
import { createManagedBlobUrl, triggerBytesDownload } from '@/lib/download';
import { useCrownStore, type WorkspaceFileEntry } from '@/lib/store';

const DEFAULT_ADJ: ImageAdjustments = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
  exposure: 0,
  temperature: 0,
  vignette: 0,
  sharpen: 0,
  blur: 0,
  pixelate: 1,
  grayscale: false,
  invert: false,
  rotate: 0,
  flipH: false,
  flipV: false,
  borderPx: 0,
  borderColor: '#FFFFFF',
  roundedRadius: 0,
  watermarkText: '',
  watermarkOpacity: 0.45,
  watermarkColor: '#FFFFFF',
  layers: []
};

interface FilterPreset {
  id: string;
  label: string;
  patch: Partial<ImageAdjustments>;
}

const STUDIO_PRESETS: FilterPreset[] = [
  {
    id: 'original',
    label: 'Original',
    patch: { brightness: 100, contrast: 100, saturation: 100, exposure: 0, temperature: 0, vignette: 0, sharpen: 0, grayscale: false, invert: false }
  },
  {
    id: 'studio-crisp',
    label: 'Studio Crisp',
    patch: { brightness: 104, contrast: 112, saturation: 108, exposure: 4, temperature: 2, vignette: 10, sharpen: 25, grayscale: false }
  },
  {
    id: 'warm-film',
    label: 'Warm Editorial',
    patch: { brightness: 102, contrast: 106, saturation: 112, exposure: 3, temperature: 22, vignette: 20, sharpen: 10, grayscale: false }
  },
  {
    id: 'cool-slate',
    label: 'Cool Slate',
    patch: { brightness: 100, contrast: 110, saturation: 88, exposure: 0, temperature: -24, vignette: 16, sharpen: 15, grayscale: false }
  },
  {
    id: 'mono-noir',
    label: 'Mono Noir',
    patch: { brightness: 102, contrast: 132, saturation: 0, exposure: 0, temperature: 0, vignette: 28, sharpen: 25, grayscale: true }
  },
  {
    id: 'doc-boost',
    label: 'Document Boost',
    patch: { brightness: 110, contrast: 138, saturation: 20, exposure: 8, temperature: 0, vignette: 0, sharpen: 45, grayscale: false }
  },
  {
    id: 'matte-vintage',
    label: 'Matte Vintage',
    patch: { brightness: 105, contrast: 88, saturation: 78, exposure: 6, temperature: 16, vignette: 26, sharpen: 0, grayscale: false }
  },
  {
    id: 'vivid-pop',
    label: 'Vivid Pop',
    patch: { brightness: 103, contrast: 116, saturation: 136, exposure: 4, temperature: 4, vignette: 8, sharpen: 20, grayscale: false }
  }
];

function hexToRgbHsl(hex: string) {
  const clean = hex.replace('#', '');
  const n = Number.parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
  }
  return {
    rgb: `rgb(${r}, ${g}, ${b})`,
    hsl: `hsl(${Math.round(h)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`
  };
}

function HistogramCanvas({ data }: { data: RgbHistogramData }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const drawChannel = (vals: number[], fill: string, stroke: string) => {
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let i = 0; i < vals.length; i++) {
        const x = (i / Math.max(1, vals.length - 1)) * w;
        const y = h - (vals[i] ?? 0) * (h - 6);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.25;
      ctx.stroke();
    };

    drawChannel(data.r, 'rgba(239,68,68,0.22)', 'rgba(239,68,68,0.85)');
    drawChannel(data.g, 'rgba(16,185,129,0.22)', 'rgba(16,185,129,0.85)');
    drawChannel(data.b, 'rgba(59,130,246,0.22)', 'rgba(59,130,246,0.85)');
    drawChannel(data.luma, 'rgba(167,139,250,0.14)', 'rgba(167,139,250,0.9)');
  }, [data]);

  return (
    <div className="cf-inset rounded-[12px] p-2.5 space-y-2">
      <div className="flex items-center justify-between text-[10px] font-medium text-[var(--cf-text-muted)]">
        <span className="inline-flex items-center gap-1">
          <Activity className="h-3 w-3 text-[#7C3AED]" />
          Live RGB &amp; Luminance Histogram
        </span>
        <span className="font-mono cf-tabular">Mean {data.meanLuma}/255</span>
      </div>
      <canvas ref={ref} width={320} height={84} className="h-[84px] w-full rounded-[8px]" />
      <div className="flex items-center justify-between font-mono text-[10px] text-[var(--cf-text-muted)] cf-tabular">
        <span>Shadows clip {data.shadowClipPct}%</span>
        <span>Highlights clip {data.highlightClipPct}%</span>
      </div>
    </div>
  );
}

export function ImageEditorWorkspace({ tool }: { tool: ToolDefinition }) {
  const locale = useCrownStore((s) => s.locale);
  const stagedFiles = useCrownStore((s) => s.stagedFiles);
  const recordRecentTool = useCrownStore((s) => s.recordRecentTool);

  const [tab, setTab] = useState<'adjust' | 'collage' | 'utilities'>('adjust');
  const [inspectorTab, setInspectorTab] = useState<'tone' | 'layers' | 'export'>('tone');
  const [activePreset, setActivePreset] = useState<string>('original');
  const [files, setFiles] = useState<WorkspaceFileEntry[]>(() =>
    stagedFiles.filter((f) => tool.inputFormats.includes(f.inspected.detectedFormat))
  );
  const [adj, setAdj] = useState<ImageAdjustments>(DEFAULT_ADJ);
  const [adjHistory, setAdjHistory] = useState<ImageAdjustments[]>([DEFAULT_ADJ]);
  const [adjIdx, setAdjIdx] = useState(0);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [compareMode, setCompareMode] = useState(false);

  const [outputFormat, setOutputFormat] = useState<'png' | 'jpg' | 'webp'>('png');
  const [beforeUrl, setBeforeUrl] = useState<string | null>(null);
  const [afterUrl, setAfterUrl] = useState<string | null>(null);
  const [editedBytes, setEditedBytes] = useState<Uint8Array | null>(null);
  const [rawBytes, setRawBytes] = useState<Uint8Array | null>(null);
  const [histogram, setHistogram] = useState<RgbHistogramData | null>(null);
  const [palette, setPalette] = useState<string[]>([]);
  const [pickedHex, setPickedHex] = useState('#7C3AED');
  const [base64Text, setBase64Text] = useState('');
  const [collageDir, setCollageDir] = useState<'horizontal' | 'vertical' | 'grid'>('horizontal');
  const [rendering, setRendering] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const dragLayerRef = useRef<{
    id: string;
    mode: 'move' | 'resize';
    sx: number;
    sy: number;
    ox: number;
    oy: number;
    ow: number;
    oh: number;
  } | null>(null);

  useEffect(() => {
    recordRecentTool(tool.id);
  }, [tool.id, recordRecentTool]);

  useEffect(() => {
    const first = files[0];
    if (!first) return;
    const url = URL.createObjectURL(first.file);
    setBeforeUrl(url);
    first.file.arrayBuffer().then(async (buf) => {
      const bytes = new Uint8Array(buf);
      setRawBytes(bytes);
      const colors = await extractPaletteFromImage(bytes, first.file.name);
      setPalette(colors);
    });
    return () => URL.revokeObjectURL(url);
  }, [files]);

  useEffect(() => {
    const first = files[0];
    if (!first || !rawBytes) return;
    let active = true;
    const timer = window.setTimeout(() => {
      computeImageHistogramInBrowser(rawBytes, first.file.name, adj)
        .then((h) => {
          if (active) setHistogram(h);
        })
        .catch(() => void 0);
    }, 120);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [files, rawBytes, adj.brightness, adj.contrast, adj.saturation, adj.exposure, adj.temperature, adj.grayscale, adj.invert]);

  const updateAdj = (next: ImageAdjustments) => {
    setAdj(next);
    setAdjHistory((prev) => {
      const sliced = prev.slice(0, adjIdx + 1);
      sliced.push(next);
      setAdjIdx(sliced.length - 1);
      return sliced;
    });
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragLayerRef.current;
      const stage = stageRef.current;
      if (!d || !stage) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dx = (e.clientX - d.sx) / rect.width;
      const dy = (e.clientY - d.sy) / rect.height;
      setAdj((prev) => ({
        ...prev,
        layers: (prev.layers ?? []).map((layer) => {
          if (layer.id !== d.id) return layer;
          if (d.mode === 'move') {
            return {
              ...layer,
              x: Math.max(0, Math.min(1 - layer.width, d.ox + dx)),
              y: Math.max(0, Math.min(1 - layer.height, d.oy + dy))
            };
          }
          return {
            ...layer,
            width: Math.max(0.08, Math.min(1 - layer.x, d.ow + dx)),
            height: Math.max(0.06, Math.min(1 - layer.y, d.oh + dy))
          };
        })
      }));
      setAfterUrl(null);
    };
    const onUp = () => {
      dragLayerRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          const next = Math.min(adjHistory.length - 1, adjIdx + 1);
          setAdjIdx(next);
          setAdj(adjHistory[next] ?? DEFAULT_ADJ);
        } else {
          const next = Math.max(0, adjIdx - 1);
          setAdjIdx(next);
          setAdj(adjHistory[next] ?? DEFAULT_ADJ);
        }
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedLayerId) {
        e.preventDefault();
        updateAdj({
          ...adj,
          layers: (adj.layers ?? []).filter((l) => l.id !== selectedLayerId)
        });
        setSelectedLayerId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [adj, adjHistory, adjIdx, selectedLayerId]);

  useEffect(() => {
    return () => {
      if (afterUrl) URL.revokeObjectURL(afterUrl);
    };
  }, [afterUrl]);

  const layers = adj.layers ?? [];
  const selectedLayer = layers.find((l) => l.id === selectedLayerId) ?? null;

  const addLayer = (kind: ImageOverlayLayer['kind']) => {
    const id = `layer-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const count = layers.length + 1;
    const item: ImageOverlayLayer =
      kind === 'text'
        ? {
            id,
            kind,
            label: `Text ${count}`,
            x: 0.14,
            y: 0.14,
            width: 0.5,
            height: 0.14,
            text: 'CrownPrism Studio',
            fontSize: 32,
            color: '#FFFFFF',
            opacity: 1,
            visible: true
          }
        : kind === 'blur-mask'
          ? {
              id,
              kind,
              label: `Privacy Blur ${count}`,
              x: 0.25,
              y: 0.35,
              width: 0.36,
              height: 0.16,
              color: '#7C3AED',
              opacity: 1,
              visible: true
            }
          : kind === 'pixelate-mask'
            ? {
                id,
                kind,
                label: `Mosaic Mask ${count}`,
                x: 0.25,
                y: 0.55,
                width: 0.36,
                height: 0.16,
                color: '#0D9488',
                opacity: 1,
                visible: true
              }
            : {
                id,
                kind,
                label: `Callout Box ${count}`,
                x: 0.2,
                y: 0.2,
                width: 0.34,
                height: 0.24,
                color: '#7C3AED',
                opacity: 0.9,
                visible: true
              };
    updateAdj({ ...adj, layers: [...layers, item] });
    setSelectedLayerId(id);
    setInspectorTab('layers');
    setAfterUrl(null);
    setCompareMode(false);
  };

  const moveLayerOrder = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= layers.length) return;
    const next = [...layers];
    const [moved] = next.splice(index, 1);
    if (moved) next.splice(target, 0, moved);
    updateAdj({ ...adj, layers: next });
    setAfterUrl(null);
  };

  const applyEdits = async (enableCompare = false) => {
    const first = files[0];
    if (!first) return;
    setRendering(true);
    try {
      const bytes = rawBytes ?? new Uint8Array(await first.file.arrayBuffer());
      const out = await applyImageEditsInBrowser(bytes, first.file.name, adj, outputFormat);
      setEditedBytes(out.bytes);
      const nextUrl = createManagedBlobUrl(out.bytes, out.mimeType);
      setAfterUrl(nextUrl);
      if (enableCompare) setCompareMode(true);
      setStatus(`Rendered ${out.width}×${out.height} ${outputFormat.toUpperCase()} (${(out.bytes.length / 1024).toFixed(1)} KB)`);
    } finally {
      setRendering(false);
    }
  };

  const handleBuildCollage = async () => {
    if (files.length < 2) {
      setStatus('Add at least two images to create a collage.');
      return;
    }
    const loaded = await Promise.all(
      files.map(async (f) => ({ name: f.file.name, bytes: new Uint8Array(await f.file.arrayBuffer()) }))
    );
    const out = await combineImagesInBrowser(loaded, collageDir);
    setEditedBytes(out.bytes);
    setAfterUrl(createManagedBlobUrl(out.bytes, out.mimeType));
    setStatus(`Combined ${files.length} images (${out.width}×${out.height})`);
  };

  const handleGenerateFavicons = async () => {
    const first = files[0];
    if (!first) return;
    const bytes = new Uint8Array(await first.file.arrayBuffer());
    const zipBytes = await generateFaviconBundleInBrowser(bytes, first.file.name);
    triggerBytesDownload(zipBytes, 'crownprism-favicons.zip', 'application/zip');
    setStatus('Downloaded Favicon & App Icon ZIP bundle.');
  };

  const handleImageToBase64 = () => {
    const first = files[0];
    if (!first) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setBase64Text(reader.result);
    };
    reader.readAsDataURL(first.file);
  };

  const handleBase64Download = () => {
    const clean = base64Text.trim();
    if (!clean) return;
    const parts = clean.split(',');
    const header = parts.length > 1 ? parts[0] : 'data:image/png;base64';
    const b64 = parts.length > 1 ? parts[1]! : parts[0]!;
    const raw = atob(b64);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    const mime = /data:([^;]+)/.exec(header ?? '')?.[1] ?? 'image/png';
    const ext = mime.split('/')[1] ?? 'png';
    triggerBytesDownload(bytes, `decoded-image.${ext}`, mime);
  };

  const colorInfo = hexToRgbHsl(pickedHex);

  return (
    <div className="mx-auto max-w-[1400px] space-y-5 px-4 py-5 lg:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cf-border)] pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{tool.title[locale]}</h1>
          <p className="text-sm text-[var(--cf-text-secondary)]">{tool.description[locale]}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ProcessingLocationBadge location="browser" locale={locale} compact />
          {(['adjust', 'collage', 'utilities'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                tab === t ? 'bg-[#7C3AED] text-white shadow-sm' : 'cf-btn-secondary'
              }`}
            >
              {t === 'adjust' ? 'Studio Editor' : t === 'collage' ? 'Collage & Stitch' : 'Favicon / Base64 / Palette'}
            </button>
          ))}
        </div>
      </div>

      <UniversalDropzone
        locale={locale}
        accept=".jpg,.jpeg,.png,.webp,.bmp,.gif"
        multiple
        compact={files.length > 0}
        onFilesInspected={(entries) => {
          setFiles((prev) => [...prev, ...entries]);
          setAfterUrl(null);
          setEditedBytes(null);
        }}
      />

      {status ? <p className="text-xs font-medium text-[#10B981]">{status}</p> : null}

      {tab === 'adjust' && files[0] ? (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-7">
            <div className="cf-surface flex flex-wrap items-center justify-between gap-2 rounded-[16px] px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={adjIdx <= 0}
                  onClick={() => {
                    const next = Math.max(0, adjIdx - 1);
                    setAdjIdx(next);
                    setAdj(adjHistory[next] ?? DEFAULT_ADJ);
                  }}
                  aria-label="Undo edit"
                  className="cf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 disabled:opacity-40"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={adjIdx >= adjHistory.length - 1}
                  onClick={() => {
                    const next = Math.min(adjHistory.length - 1, adjIdx + 1);
                    setAdjIdx(next);
                    setAdj(adjHistory[next] ?? DEFAULT_ADJ);
                  }}
                  aria-label="Redo edit"
                  className="cf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 disabled:opacity-40"
                >
                  <Redo2 className="h-3.5 w-3.5" />
                </button>
                <span className="mx-1 h-4 w-px bg-[var(--cf-border)]" />
                <button type="button" onClick={() => addLayer('text')} className="cf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5">
                  <Type className="h-3.5 w-3.5 text-[#7C3AED]" /> Text
                </button>
                <button type="button" onClick={() => addLayer('blur-mask')} className="cf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5">
                  <Shield className="h-3.5 w-3.5 text-[#0D9488]" /> Blur Mask
                </button>
                <button type="button" onClick={() => addLayer('pixelate-mask')} className="cf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5">
                  <Grid2x2 className="h-3.5 w-3.5 text-[#F97316]" /> Mosaic
                </button>
                <button type="button" onClick={() => addLayer('rect')} className="cf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5">
                  <Square className="h-3.5 w-3.5 text-[#2563EB]" /> Box
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (!compareMode && !afterUrl) {
                      void applyEdits(true);
                    } else {
                      setCompareMode((c) => !c);
                    }
                  }}
                  className={`inline-flex items-center gap-1 rounded-[10px] px-2.5 py-1.5 text-xs font-medium transition ${
                    compareMode ? 'bg-[#7C3AED] text-white' : 'cf-btn-secondary'
                  }`}
                >
                  <SplitSquareHorizontal className="h-3.5 w-3.5" /> Compare
                </button>
              </div>
            </div>

            {compareMode && beforeUrl && afterUrl ? (
              <ComparisonSlider beforeUrl={beforeUrl} afterUrl={afterUrl} />
            ) : beforeUrl ? (
              <div className="cf-inset cf-stage-grid relative flex min-h-[380px] max-h-[540px] w-full items-center justify-center overflow-hidden rounded-[18px] p-5">
                <div ref={stageRef} className="relative inline-block max-h-[480px] max-w-full select-none">
                  <img
                    src={beforeUrl}
                    alt="Live preview"
                    draggable={false}
                    style={{
                      filter: [
                        `brightness(${Math.max(0.1, (adj.brightness / 100) * (1 + adj.exposure / 100)).toFixed(2)})`,
                        `contrast(${adj.contrast}%)`,
                        `saturate(${adj.saturation}%)`,
                        adj.grayscale ? 'grayscale(100%)' : '',
                        adj.invert ? 'invert(100%)' : '',
                        adj.blur > 0 ? `blur(${adj.blur}px)` : ''
                      ]
                        .filter(Boolean)
                        .join(' '),
                      transform: `rotate(${adj.rotate}deg) scaleX(${adj.flipH ? -1 : 1}) scaleY(${adj.flipV ? -1 : 1})`,
                      borderRadius: `${adj.roundedRadius}px`,
                      border: adj.borderPx > 0 ? `${Math.min(24, adj.borderPx)}px solid ${adj.borderColor}` : undefined
                    }}
                    className="block max-h-[480px] max-w-full object-contain transition-[filter]"
                  />

                  {(adj.vignette ?? 0) > 0 ? (
                    <div
                      className="pointer-events-none absolute inset-0"
                      style={{
                        borderRadius: `${adj.roundedRadius}px`,
                        background: `radial-gradient(circle, rgba(0,0,0,0) 40%, rgba(0,0,0,${(((adj.vignette ?? 0) / 100) * 0.78).toFixed(2)}) 100%)`
                      }}
                    />
                  ) : null}

                  {layers.map((layer) => {
                    if (!layer.visible) return null;
                    const isSelected = layer.id === selectedLayerId;
                    return (
                      <div
                        key={layer.id}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setSelectedLayerId(layer.id);
                          dragLayerRef.current = {
                            id: layer.id,
                            mode: 'move',
                            sx: e.clientX,
                            sy: e.clientY,
                            ox: layer.x,
                            oy: layer.y,
                            ow: layer.width,
                            oh: layer.height
                          };
                        }}
                        style={{
                          left: `${layer.x * 100}%`,
                          top: `${layer.y * 100}%`,
                          width: `${layer.width * 100}%`,
                          height: `${layer.height * 100}%`,
                          opacity: layer.opacity
                        }}
                        className={`absolute cursor-move touch-none ${
                          isSelected ? 'ring-2 ring-[#7C3AED] ring-offset-1' : 'hover:ring-1 hover:ring-[#A78BFA]'
                        } ${
                          layer.kind === 'blur-mask'
                            ? 'rounded-[8px] border border-dashed border-white/70 bg-black/20 backdrop-blur-md'
                            : layer.kind === 'pixelate-mask'
                              ? 'rounded-[8px] border border-dashed border-[#0D9488] bg-[repeating-conic-gradient(rgba(15,23,42,0.55)_0%_25%,rgba(255,255,255,0.28)_0%_50%)] bg-[length:12px_12px]'
                              : layer.kind === 'rect'
                                ? 'rounded-[6px] border-2'
                                : ''
                        }`}
                      >
                        {layer.kind === 'rect' ? (
                          <div
                            className="h-full w-full"
                            style={{ borderColor: layer.color, backgroundColor: `${layer.color}24` }}
                          />
                        ) : null}
                        {layer.kind === 'text' ? (
                          <div
                            className="h-full w-full overflow-hidden font-bold leading-tight drop-shadow"
                            style={{ color: layer.color, fontSize: `${Math.max(12, Math.round((layer.fontSize ?? 28) * 0.65))}px` }}
                          >
                            {layer.text}
                          </div>
                        ) : null}
                        {isSelected ? (
                          <div
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              dragLayerRef.current = {
                                id: layer.id,
                                mode: 'resize',
                                sx: e.clientX,
                                sy: e.clientY,
                                ox: layer.x,
                                oy: layer.y,
                                ow: layer.width,
                                oh: layer.height
                              };
                            }}
                            title="Drag to resize layer"
                            className="absolute -right-1.5 -bottom-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-full border-2 border-white bg-[#7C3AED] shadow"
                          />
                        ) : null}
                      </div>
                    );
                  })}

                  {adj.watermarkText ? (
                    <span
                      style={{ opacity: adj.watermarkOpacity ?? 0.45, color: adj.watermarkColor ?? '#FFFFFF' }}
                      className="pointer-events-none absolute right-0 bottom-4 left-0 text-center text-lg font-semibold drop-shadow"
                    >
                      {adj.watermarkText}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {STUDIO_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setActivePreset(preset.id);
                      setAfterUrl(null);
                      updateAdj({ ...adj, ...preset.patch });
                    }}
                    className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
                      activePreset === preset.id
                        ? 'bg-[#7C3AED] text-white shadow-sm'
                        : 'cf-glass-pill text-[var(--cf-text-secondary)] hover:text-[var(--cf-text)]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="cf-surface rounded-[18px] p-4 space-y-4 text-xs lg:col-span-5">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--cf-border)] pb-3">
              <div className="flex items-center gap-1">
                {(
                  [
                    ['tone', 'Tone & FX', Sliders],
                    ['layers', `Layers (${layers.length})`, Layers],
                    ['export', 'Export', Download]
                  ] as const
                ).map(([id, label, Icon]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setInspectorTab(id)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                      inspectorTab === id
                        ? 'bg-[#7C3AED] text-white'
                        : 'text-[var(--cf-text-secondary)] hover:bg-[var(--cf-subtle)] hover:text-[var(--cf-text)]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setActivePreset('original');
                  setSelectedLayerId(null);
                  updateAdj(DEFAULT_ADJ);
                  setAfterUrl(null);
                  setCompareMode(false);
                }}
                className="inline-flex items-center gap-1 text-[var(--cf-text-muted)] hover:text-[var(--cf-text)]"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </button>
            </div>

            {histogram ? <HistogramCanvas data={histogram} /> : null}

            {inspectorTab === 'tone' ? (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {(
                  [
                    ['brightness', 'Brightness', 20, 200],
                    ['contrast', 'Contrast', 20, 200],
                    ['saturation', 'Saturation', 0, 220],
                    ['exposure', 'Exposure', -60, 60],
                    ['temperature', 'Temperature', -60, 60],
                    ['vignette', 'Vignette', 0, 100],
                    ['sharpen', 'Sharpen', 0, 100],
                    ['blur', 'Blur (px)', 0, 20],
                    ['pixelate', 'Pixelate Block', 1, 28],
                    ['rotate', 'Rotate / Straighten (°)', -180, 180],
                    ['borderPx', 'Border Width (px)', 0, 60],
                    ['roundedRadius', 'Rounded Corners (px)', 0, 160]
                  ] as const
                ).map(([key, label, min, max]) => (
                  <label key={key} className="block space-y-1">
                    <div className="flex justify-between">
                      <span className="text-[var(--cf-text-secondary)]">{label}</span>
                      <span className="font-mono cf-tabular">{String(adj[key] ?? 0)}</span>
                    </div>
                    <input
                      type="range"
                      min={min}
                      max={max}
                      value={Number(adj[key] ?? 0)}
                      onChange={(e) => {
                        setAfterUrl(null);
                        setActivePreset('custom');
                        updateAdj({ ...adj, [key]: Number(e.target.value) });
                      }}
                      className="w-full accent-[#7C3AED]"
                    />
                  </label>
                ))}

                <div className="flex flex-wrap gap-2 pt-2">
                  <button type="button" onClick={() => { setAfterUrl(null); updateAdj({ ...adj, flipH: !adj.flipH }); }} className="cf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1"><FlipHorizontal2 className="h-3.5 w-3.5" /> Flip H</button>
                  <button type="button" onClick={() => { setAfterUrl(null); updateAdj({ ...adj, flipV: !adj.flipV }); }} className="cf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1"><FlipVertical2 className="h-3.5 w-3.5" /> Flip V</button>
                  <label className="inline-flex items-center gap-1.5 px-2"><input type="checkbox" checked={adj.grayscale} onChange={(e) => { setAfterUrl(null); updateAdj({ ...adj, grayscale: e.target.checked }); }} className="accent-[#7C3AED]" /> Grayscale</label>
                  <label className="inline-flex items-center gap-1.5 px-2"><input type="checkbox" checked={adj.invert} onChange={(e) => { setAfterUrl(null); updateAdj({ ...adj, invert: e.target.checked }); }} className="accent-[#7C3AED]" /> Invert</label>
                </div>
              </div>
            ) : null}

            {inspectorTab === 'layers' ? (
              <div className="space-y-3">
                {layers.length === 0 ? (
                  <div className="cf-inset rounded-[12px] p-4 text-center text-[var(--cf-text-muted)]">
                    Add Text, Privacy Blur Mask, Mosaic Censor, or Callout Box from the toolbar above. Drag and resize layers directly on the image.
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {layers.map((layer, idx) => (
                      <div
                        key={layer.id}
                        onClick={() => setSelectedLayerId(layer.id)}
                        className={`flex cursor-pointer items-center justify-between gap-2 rounded-[11px] border px-2.5 py-2 transition ${
                          layer.id === selectedLayerId
                            ? 'border-[#7C3AED] bg-[#7C3AED]/10'
                            : 'border-[var(--cf-border)] bg-[var(--cf-surface)]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: layer.color }} />
                          <span className="truncate font-medium">{layer.label}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              updateAdj({
                                ...adj,
                                layers: layers.map((l) => (l.id === layer.id ? { ...l, visible: !l.visible } : l))
                              });
                            }}
                            aria-label="Toggle layer visibility"
                            className="rounded p-1 hover:bg-[var(--cf-subtle)]"
                          >
                            {layer.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5 opacity-50" />}
                          </button>
                          <button type="button" disabled={idx === 0} onClick={(e) => { e.stopPropagation(); moveLayerOrder(idx, -1); }} aria-label="Move layer down" className="rounded p-1 hover:bg-[var(--cf-subtle)] disabled:opacity-30">
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button type="button" disabled={idx === layers.length - 1} onClick={(e) => { e.stopPropagation(); moveLayerOrder(idx, 1); }} aria-label="Move layer up" className="rounded p-1 hover:bg-[var(--cf-subtle)] disabled:opacity-30">
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const clone: ImageOverlayLayer = {
                                ...layer,
                                id: `layer-${Date.now()}`,
                                label: `${layer.label} copy`,
                                x: Math.min(0.8, layer.x + 0.04),
                                y: Math.min(0.8, layer.y + 0.04)
                              };
                              updateAdj({ ...adj, layers: [...layers, clone] });
                            }}
                            aria-label="Duplicate layer"
                            className="rounded p-1 hover:bg-[var(--cf-subtle)]"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              updateAdj({ ...adj, layers: layers.filter((l) => l.id !== layer.id) });
                              if (selectedLayerId === layer.id) setSelectedLayerId(null);
                            }}
                            aria-label="Delete layer"
                            className="rounded p-1 text-[#EF4444] hover:bg-[#EF4444]/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {selectedLayer ? (
                  <div className="cf-inset rounded-[12px] p-3 space-y-2.5">
                    <div className="font-semibold text-[var(--cf-text)]">Selected: {selectedLayer.label}</div>
                    {selectedLayer.kind === 'text' ? (
                      <>
                        <input
                          value={selectedLayer.text ?? ''}
                          onChange={(e) =>
                            updateAdj({
                              ...adj,
                              layers: layers.map((l) => (l.id === selectedLayer.id ? { ...l, text: e.target.value } : l))
                            })
                          }
                          placeholder="Overlay text"
                          className="cf-input w-full px-2.5 py-1.5"
                        />
                        <label className="block space-y-1">
                          <div className="flex justify-between">
                            <span>Font Size</span>
                            <span className="font-mono">{selectedLayer.fontSize ?? 28}px</span>
                          </div>
                          <input
                            type="range"
                            min={12}
                            max={96}
                            value={selectedLayer.fontSize ?? 28}
                            onChange={(e) =>
                              updateAdj({
                                ...adj,
                                layers: layers.map((l) => (l.id === selectedLayer.id ? { ...l, fontSize: Number(e.target.value) } : l))
                              })
                            }
                            className="w-full accent-[#7C3AED]"
                          />
                        </label>
                      </>
                    ) : null}
                    <div className="flex items-center gap-3">
                      <label className="flex items-center gap-2">
                        <span>Color</span>
                        <input
                          type="color"
                          value={selectedLayer.color}
                          onChange={(e) =>
                            updateAdj({
                              ...adj,
                              layers: layers.map((l) => (l.id === selectedLayer.id ? { ...l, color: e.target.value } : l))
                            })
                          }
                          className="h-7 w-10 rounded"
                        />
                      </label>
                      <label className="flex-1 space-y-0.5">
                        <div className="flex justify-between">
                          <span>Opacity</span>
                          <span className="font-mono">{Math.round(selectedLayer.opacity * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={10}
                          max={100}
                          value={Math.round(selectedLayer.opacity * 100)}
                          onChange={(e) =>
                            updateAdj({
                              ...adj,
                              layers: layers.map((l) => (l.id === selectedLayer.id ? { ...l, opacity: Number(e.target.value) / 100 } : l))
                            })
                          }
                          className="w-full accent-[#7C3AED]"
                        />
                      </label>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {inspectorTab === 'export' ? (
              <div className="space-y-3">
                <label className="block space-y-1">
                  <span className="text-[var(--cf-text-secondary)]">Bottom Text Watermark</span>
                  <input
                    value={adj.watermarkText ?? ''}
                    onChange={(e) => setAdj({ ...adj, watermarkText: e.target.value })}
                    placeholder="Optional watermark text"
                    className="cf-input w-full px-3 py-2"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[var(--cf-text-secondary)]">Export Binary Format</span>
                  <select value={outputFormat} onChange={(e) => setOutputFormat(e.target.value as typeof outputFormat)} className="cf-input w-full px-3 py-2">
                    <option value="png">PNG (Lossless + Alpha)</option>
                    <option value="jpg">JPEG (Compact Photo)</option>
                    <option value="webp">WebP (Modern Web)</option>
                  </select>
                </label>
              </div>
            ) : null}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={rendering}
                onClick={() => void applyEdits(false)}
                className="cf-btn-primary inline-flex flex-1 items-center justify-center gap-1.5 py-2.5 text-xs sm:text-sm"
              >
                <Sparkles className="h-4 w-4" /> {rendering ? 'Rendering…' : 'Render Output'}
              </button>
              {editedBytes ? (
                <button
                  type="button"
                  onClick={() => triggerBytesDownload(editedBytes, `crownprism-edited.${outputFormat}`, `image/${outputFormat === 'jpg' ? 'jpeg' : outputFormat}`)}
                  className="cf-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[#10B981]"
                >
                  <Download className="h-4 w-4" /> Download
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {tab === 'collage' ? (
        <div className="cf-surface rounded-[18px] p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <select value={collageDir} onChange={(e) => setCollageDir(e.target.value as typeof collageDir)} className="cf-input px-3 py-2 text-xs">
              <option value="horizontal">Combine Horizontally</option>
              <option value="vertical">Combine Vertically</option>
              <option value="grid">Auto Grid Collage</option>
            </select>
            <button type="button" onClick={handleBuildCollage} className="cf-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs">
              <Grid className="h-4 w-4" /> Build Collage ({files.length} images)
            </button>
            {editedBytes ? (
              <button type="button" onClick={() => triggerBytesDownload(editedBytes, 'crownprism-collage.png', 'image/png')} className="cf-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs">
                <Download className="h-4 w-4" /> Download Collage PNG
              </button>
            ) : null}
          </div>
          {afterUrl ? <img src={afterUrl} alt="Collage" className="max-h-96 rounded-[12px] border border-[var(--cf-border)] object-contain" /> : null}
        </div>
      ) : null}

      {tab === 'utilities' ? (
        <div className="grid gap-4 md:grid-cols-3">
          <div className="cf-surface rounded-[16px] p-4 space-y-3 text-xs">
            <div className="flex items-center gap-1.5 font-semibold"><Palette className="h-4 w-4 text-[#7C3AED]" /> Extracted Palette &amp; Color Converter</div>
            <div className="flex flex-wrap gap-2">
              {palette.map((hex) => (
                <button key={hex} type="button" onClick={() => setPickedHex(hex)} className="flex items-center gap-1.5 rounded-lg border border-[var(--cf-border)] px-2 py-1 font-mono text-[11px]">
                  <span className="h-3.5 w-3.5 rounded" style={{ backgroundColor: hex }} />
                  {hex}
                </button>
              ))}
            </div>
            <input type="color" value={pickedHex} onChange={(e) => setPickedHex(e.target.value)} className="h-9 w-full rounded" />
            <div className="space-y-1 font-mono text-[11px]">
              <div>HEX: {pickedHex.toUpperCase()}</div>
              <div>RGB: {colorInfo.rgb}</div>
              <div>HSL: {colorInfo.hsl}</div>
            </div>
          </div>

          <div className="cf-surface rounded-[16px] p-4 space-y-3 text-xs">
            <div className="flex items-center gap-1.5 font-semibold"><Sparkles className="h-4 w-4 text-[#7C3AED]" /> Favicon &amp; App Icon Generator</div>
            <p className="text-[var(--cf-text-secondary)]">Generates favicon.ico, 16–512px PNG icons, apple-touch-icon, and site.webmanifest in a single ZIP.</p>
            <button type="button" disabled={!files[0]} onClick={handleGenerateFavicons} className="cf-btn-primary w-full py-2 text-xs">
              Generate Favicon ZIP
            </button>
          </div>

          <div className="cf-surface rounded-[16px] p-4 space-y-3 text-xs">
            <div className="flex items-center gap-1.5 font-semibold"><Code2 className="h-4 w-4 text-[#7C3AED]" /> Image ↔ Base64</div>
            <div className="flex gap-2">
              <button type="button" disabled={!files[0]} onClick={handleImageToBase64} className="cf-btn-secondary flex-1 py-1.5">Image → Base64</button>
              <button type="button" onClick={handleBase64Download} className="cf-btn-primary flex-1 py-1.5">Base64 → Image</button>
            </div>
            <textarea rows={5} value={base64Text} onChange={(e) => setBase64Text(e.target.value)} placeholder="data:image/png;base64,..." className="cf-input w-full p-2 font-mono text-[11px]" />
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default ImageEditorWorkspace;
