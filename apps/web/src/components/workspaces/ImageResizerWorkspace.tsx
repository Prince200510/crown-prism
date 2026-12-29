'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, Download, Lock, Play, RotateCcw, Unlock } from 'lucide-react';
import {
  compressImageToTargetInBrowser,
  physicalUnitsToPixels,
  resizeImageInBrowser
} from '@crownprism/browser-processing';
import { formatBytes } from '@crownprism/file-validation';
import type { ToolDefinition } from '@crownprism/shared-types';
import { ProcessingLocationBadge } from '@crownprism/ui';
import { UniversalDropzone } from '@/components/UniversalDropzone';
import { createManagedBlobUrl, triggerBytesDownload } from '@/lib/download';
import { useCrownStore, type WorkspaceFileEntry } from '@/lib/store';

const ASPECT_PRESETS = [
  { label: 'Original', ratio: null },
  { label: '1:1', ratio: 1 },
  { label: '3:2', ratio: 3 / 2 },
  { label: '2:3', ratio: 2 / 3 },
  { label: '4:3', ratio: 4 / 3 },
  { label: '3:4', ratio: 3 / 4 },
  { label: '5:4', ratio: 5 / 4 },
  { label: '4:5', ratio: 4 / 5 },
  { label: '16:9', ratio: 16 / 9 },
  { label: '9:16', ratio: 9 / 16 },
  { label: '21:9', ratio: 21 / 9 }
];

const RESOLUTION_PRESETS = [
  { label: 'Full HD 1920×1080', w: 1920, h: 1080 },
  { label: 'QHD 2560×1440', w: 2560, h: 1440 },
  { label: '4K UHD 3840×2160', w: 3840, h: 2160 },
  { label: '8K 7680×4320', w: 7680, h: 4320 },
  { label: 'Square 1080×1080', w: 1080, h: 1080 },
  { label: 'Portrait 1080×1350', w: 1080, h: 1350 },
  { label: 'Story 1080×1920', w: 1080, h: 1920 },
  { label: 'HD 1280×720', w: 1280, h: 720 },
  { label: 'Form Photo 350×450', w: 350, h: 450 },
  { label: 'Signature 300×120', w: 300, h: 120 }
];

export function ImageResizerWorkspace({ tool }: { tool: ToolDefinition }) {
  const locale = useCrownStore((s) => s.locale);
  const stagedFiles = useCrownStore((s) => s.stagedFiles);
  const recordRecentTool = useCrownStore((s) => s.recordRecentTool);

  const [entry, setEntry] = useState<WorkspaceFileEntry | null>(() =>
    stagedFiles.find((f) => tool.inputFormats.includes(f.inspected.detectedFormat)) ?? null
  );
  const [origW, setOrigW] = useState(1200);
  const [origH, setOrigH] = useState(800);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [unit, setUnit] = useState<'px' | '%' | 'cm' | 'mm' | 'in' | 'mp'>('px');
  const [dpi, setDpi] = useState(300);
  const [widthVal, setWidthVal] = useState(1200);
  const [heightVal, setHeightVal] = useState(800);
  const [percentVal, setPercentVal] = useState(100);
  const [megapixels, setMegapixels] = useState(2);
  const [lockAspect, setLockAspect] = useState(true);
  const [fit, setFit] = useState<'contain' | 'cover' | 'pad' | 'stretch'>('contain');
  const [preventEnlargement, setPreventEnlargement] = useState(false);
  const [bgColor, setBgColor] = useState('#FFFFFF');
  const [transparentPadding, setTransparentPadding] = useState(false);
  const [outputFormat, setOutputFormat] = useState<'jpg' | 'png' | 'webp'>('jpg');
  const [maxKb, setMaxKb] = useState(0);
  const [focalX, setFocalX] = useState(0.5);
  const [focalY, setFocalY] = useState(0.5);

  const [cropX, setCropX] = useState(0);
  const [cropY, setCropY] = useState(0);
  const [cropW, setCropW] = useState(100);
  const [cropH, setCropH] = useState(100);
  const cropBoxRef = useRef<HTMLDivElement>(null);
  const cropDragRef = useRef<{ mode: 'move' | 'resize'; sx: number; sy: number; ox: number; oy: number; ow: number; oh: number } | null>(null);

  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ bytes: Uint8Array; filename: string; mimeType: string; width: number; height: number; previewUrl: string } | null>(null);

  useEffect(() => {
    recordRecentTool(tool.id);
  }, [tool.id, recordRecentTool]);

  useEffect(() => {
    if (!entry) return;
    const url = URL.createObjectURL(entry.file);
    setPreviewUrl(url);
    const img = new Image();
    img.onload = () => {
      setOrigW(img.naturalWidth);
      setOrigH(img.naturalHeight);
      setWidthVal(img.naturalWidth);
      setHeightVal(img.naturalHeight);
    };
    img.src = url;
    setResult(null);
    return () => URL.revokeObjectURL(url);
  }, [entry]);

  useEffect(() => {
    return () => {
      if (result?.previewUrl) URL.revokeObjectURL(result.previewUrl);
    };
  }, [result?.previewUrl]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = cropDragRef.current;
      const box = cropBoxRef.current;
      if (!d || !box) return;
      const rect = box.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dxPct = ((e.clientX - d.sx) / rect.width) * 100;
      const dyPct = ((e.clientY - d.sy) / rect.height) * 100;
      if (d.mode === 'move') {
        setCropX(Math.max(0, Math.min(100 - d.ow, Math.round(d.ox + dxPct))));
        setCropY(Math.max(0, Math.min(100 - d.oh, Math.round(d.oy + dyPct))));
      } else {
        setCropW(Math.max(10, Math.min(100 - d.ox, Math.round(d.ow + dxPct))));
        setCropH(Math.max(10, Math.min(100 - d.oy, Math.round(d.oh + dyPct))));
      }
    };
    const onUp = () => {
      cropDragRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  const computedPixels = (() => {
    if (unit === '%') {
      return {
        w: Math.max(1, Math.round((origW * percentVal) / 100)),
        h: Math.max(1, Math.round((origH * percentVal) / 100))
      };
    }
    if (unit === 'mp') {
      const ratio = origW / Math.max(1, origH);
      const targetPixels = Math.max(0.05, megapixels) * 1_000_000;
      const h = Math.max(1, Math.round(Math.sqrt(targetPixels / ratio)));
      const w = Math.max(1, Math.round(h * ratio));
      return { w, h };
    }
    return {
      w: physicalUnitsToPixels(widthVal, unit, dpi),
      h: physicalUnitsToPixels(heightVal, unit, dpi)
    };
  })();

  const handleWidthChange = (nextW: number) => {
    setWidthVal(nextW);
    if (lockAspect && origW > 0) {
      setHeightVal(Number(((nextW * origH) / origW).toFixed(unit === 'px' ? 0 : 2)));
    }
  };

  const handleHeightChange = (nextH: number) => {
    setHeightVal(nextH);
    if (lockAspect && origH > 0) {
      setWidthVal(Number(((nextH * origW) / origH).toFixed(unit === 'px' ? 0 : 2)));
    }
  };

  const applyAspectRatio = (ratio: number | null) => {
    if (ratio === null) {
      setWidthVal(origW);
      setHeightVal(origH);
      setUnit('px');
      return;
    }
    setUnit('px');
    const newH = Math.max(1, Math.round(computedPixels.w / ratio));
    setWidthVal(computedPixels.w);
    setHeightVal(newH);
    setFit('cover');
  };

  const handleResize = async () => {
    if (!entry) return;
    setProcessing(true);
    setError(null);
    try {
      const raw = new Uint8Array(await entry.file.arrayBuffer());
      const useCrop = cropX > 0 || cropY > 0 || cropW < 100 || cropH < 100;
      const cropRect = useCrop
        ? {
            x: Math.round((cropX / 100) * origW),
            y: Math.round((cropY / 100) * origH),
            width: Math.max(10, Math.round((cropW / 100) * origW)),
            height: Math.max(10, Math.round((cropH / 100) * origH))
          }
        : undefined;

      const resized = await resizeImageInBrowser(raw, entry.file.name, {
        width: tool.id === 'crop-image' && cropRect ? cropRect.width : computedPixels.w,
        height: tool.id === 'crop-image' && cropRect ? cropRect.height : computedPixels.h,
        fit,
        preventEnlargement,
        backgroundColor: bgColor,
        transparentPadding,
        outputFormat,
        focalX,
        focalY,
        cropRect
      });

      let finalBytes = resized.bytes;
      if (maxKb > 0 && finalBytes.length > maxKb * 1024) {
        const compressed = await compressImageToTargetInBrowser(finalBytes, resized.filename, {
          targetMaxBytes: maxKb * 1024,
          format: outputFormat,
          allowResize: false,
          backgroundColor: bgColor
        });
        finalBytes = compressed.bytes;
      }

      setResult({
        bytes: finalBytes,
        filename: resized.filename,
        mimeType: resized.mimeType,
        width: resized.width,
        height: resized.height,
        previewUrl: createManagedBlobUrl(finalBytes, resized.mimeType)
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Resize failed.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-6 px-4 py-6 lg:px-6">
      <div className="flex flex-col gap-3 border-b border-[var(--cf-border)] pb-5 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{tool.title[locale]}</h1>
          <p className="mt-1 text-sm text-[var(--cf-text-secondary)]">{tool.description[locale]}</p>
        </div>
        <ProcessingLocationBadge location="browser" locale={locale} />
      </div>

      {!entry ? (
        <UniversalDropzone
          locale={locale}
          accept=".jpg,.jpeg,.png,.webp,.bmp,.gif,.svg"
          multiple={false}
          onFilesInspected={(entries) => setEntry(entries[0] ?? null)}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="cf-surface rounded-[16px] p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">{entry.file.name}</span>
                <span className="font-mono text-[var(--cf-text-secondary)] cf-tabular">
                  Original: {origW}×{origH} px · {formatBytes(entry.file.size)}
                </span>
              </div>
              {previewUrl ? (
                <div ref={cropBoxRef} className="relative flex aspect-[16/10] items-center justify-center overflow-hidden rounded-[12px] bg-[var(--cf-subtle)] select-none">
                  <img src={previewUrl} alt="Source preview" className="pointer-events-none max-h-full max-w-full object-contain" />
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      cropDragRef.current = { mode: 'move', sx: e.clientX, sy: e.clientY, ox: cropX, oy: cropY, ow: cropW, oh: cropH };
                    }}
                    className="absolute cursor-move border-2 border-[#7C3AED] bg-[#7C3AED]/10"
                    style={{
                      left: `${cropX}%`,
                      top: `${cropY}%`,
                      width: `${Math.min(100 - cropX, cropW)}%`,
                      height: `${Math.min(100 - cropY, cropH)}%`
                    }}
                  >
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        cropDragRef.current = { mode: 'resize', sx: e.clientX, sy: e.clientY, ox: cropX, oy: cropY, ow: cropW, oh: cropH };
                      }}
                      title="Drag to resize crop frame"
                      className="absolute -right-1.5 -bottom-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-white bg-[#7C3AED]"
                    />
                  </div>
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                <label className="space-y-1">
                  <span>Crop Left ({cropX}%)</span>
                  <input type="range" min={0} max={80} value={cropX} onChange={(e) => setCropX(Number(e.target.value))} className="w-full accent-[#7C3AED]" />
                </label>
                <label className="space-y-1">
                  <span>Crop Top ({cropY}%)</span>
                  <input type="range" min={0} max={80} value={cropY} onChange={(e) => setCropY(Number(e.target.value))} className="w-full accent-[#7C3AED]" />
                </label>
                <label className="space-y-1">
                  <span>Crop Width ({cropW}%)</span>
                  <input type="range" min={10} max={100} value={cropW} onChange={(e) => setCropW(Number(e.target.value))} className="w-full accent-[#7C3AED]" />
                </label>
                <label className="space-y-1">
                  <span>Crop Height ({cropH}%)</span>
                  <input type="range" min={10} max={100} value={cropH} onChange={(e) => setCropH(Number(e.target.value))} className="w-full accent-[#7C3AED]" />
                </label>
              </div>
            </div>

            {result ? (
              <div className="cf-surface rounded-[16px] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">{result.filename}</p>
                    <p className="font-mono text-xs text-[var(--cf-text-secondary)] cf-tabular">
                      Final: {result.width}×{result.height} px · {formatBytes(result.bytes.length)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => triggerBytesDownload(result.bytes, result.filename, result.mimeType)}
                    className="cf-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                  >
                    <Download className="h-4 w-4" /> Download
                  </button>
                </div>
                <img src={result.previewUrl} alt="Resized output" className="max-h-72 w-full rounded-[12px] bg-[var(--cf-subtle)] object-contain" />
              </div>
            ) : null}
          </div>

          <div className="space-y-4 lg:col-span-5">
            <div className="cf-surface rounded-[16px] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">Dimensions & Presets</h2>
                <button
                  type="button"
                  onClick={() => {
                    setUnit('px');
                    setWidthVal(origW);
                    setHeightVal(origH);
                    setCropX(0);
                    setCropY(0);
                    setCropW(100);
                    setCropH(100);
                  }}
                  className="inline-flex items-center gap-1 text-xs text-[var(--cf-text-secondary)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reset
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {(['px', '%', 'cm', 'mm', 'in', 'mp'] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setUnit(u)}
                    className={`rounded-[10px] py-1.5 font-mono text-xs uppercase ${
                      unit === u ? 'bg-[#7C3AED] text-white' : 'border border-[var(--cf-border)] bg-[var(--cf-bg)]'
                    }`}
                  >
                    {u}
                  </button>
                ))}
              </div>

              {unit === '%' ? (
                <div className="space-y-1">
                  <label className="text-xs font-medium">Scale Percentage ({percentVal}%)</label>
                  <input type="range" min={5} max={400} value={percentVal} onChange={(e) => setPercentVal(Number(e.target.value))} className="w-full accent-[#7C3AED]" />
                </div>
              ) : unit === 'mp' ? (
                <div className="space-y-1">
                  <label className="text-xs font-medium">Target Megapixels</label>
                  <input type="number" step={0.1} min={0.1} max={50} value={megapixels} onChange={(e) => setMegapixels(Number(e.target.value))} className="cf-input w-full px-3 py-2 font-mono text-xs" />
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-end gap-2">
                    <div className="flex-1 space-y-1">
                      <label className="text-xs font-medium">Width ({unit})</label>
                      <input type="number" min={1} step={unit === 'px' ? 1 : 0.1} value={widthVal} onChange={(e) => handleWidthChange(Number(e.target.value))} className="cf-input w-full px-3 py-2 font-mono text-xs" />
                    </div>
                    <button
                      type="button"
                      onClick={() => setLockAspect(!lockAspect)}
                      aria-label="Toggle aspect ratio lock"
                      className="cf-btn-secondary h-9 px-2.5"
                    >
                      {lockAspect ? <Lock className="h-4 w-4 text-[#7C3AED]" /> : <Unlock className="h-4 w-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const prevW = widthVal;
                        setWidthVal(heightVal);
                        setHeightVal(prevW);
                      }}
                      aria-label="Swap width and height"
                      className="cf-btn-secondary h-9 px-2.5"
                    >
                      <ArrowLeftRight className="h-4 w-4" />
                    </button>
                    <div className="flex-1 space-y-1">
                      <label className="text-xs font-medium">Height ({unit})</label>
                      <input type="number" min={1} step={unit === 'px' ? 1 : 0.1} value={heightVal} onChange={(e) => handleHeightChange(Number(e.target.value))} className="cf-input w-full px-3 py-2 font-mono text-xs" />
                    </div>
                  </div>
                  {unit !== 'px' ? (
                    <div className="space-y-1">
                      <label className="text-xs font-medium">Print Resolution (DPI)</label>
                      <input type="number" min={72} max={1200} value={dpi} onChange={(e) => setDpi(Number(e.target.value))} className="cf-input w-full px-3 py-1.5 font-mono text-xs" />
                    </div>
                  ) : null}
                </div>
              )}

              <div className="rounded-[12px] bg-[var(--cf-subtle)] px-3 py-2 font-mono text-xs cf-tabular">
                Live Output Target: <strong>{computedPixels.w} × {computedPixels.h} px</strong>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium">Aspect Ratio Presets</label>
                <div className="flex flex-wrap gap-1.5">
                  {ASPECT_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => applyAspectRatio(p.ratio)}
                      className="rounded-[8px] border border-[var(--cf-border)] bg-[var(--cf-bg)] px-2 py-1 font-mono text-[11px] hover:border-[#7C3AED]"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium">Resolution & Form Presets</label>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const preset = RESOLUTION_PRESETS.find((p) => p.label === e.target.value);
                    if (preset) {
                      setUnit('px');
                      setLockAspect(false);
                      setWidthVal(preset.w);
                      setHeightVal(preset.h);
                    }
                  }}
                  className="cf-input w-full px-3 py-2 text-xs"
                >
                  <option value="">Choose a resolution preset…</option>
                  {RESOLUTION_PRESETS.map((p) => (
                    <option key={p.label} value={p.label}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Strategy</label>
                  <select value={fit} onChange={(e) => setFit(e.target.value as typeof fit)} className="cf-input w-full px-3 py-2 text-xs">
                    <option value="contain">Contain (No Distortion)</option>
                    <option value="cover">Cover (Crop to Fill)</option>
                    <option value="pad">Pad to Exact Dimensions</option>
                    <option value="stretch">Stretch (Explicit)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Format</label>
                  <select value={outputFormat} onChange={(e) => setOutputFormat(e.target.value as typeof outputFormat)} className="cf-input w-full px-3 py-2 text-xs">
                    <option value="jpg">JPEG</option>
                    <option value="png">PNG</option>
                    <option value="webp">WebP</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span>Max File Size KB (0 = off)</span>
                  <input type="number" min={0} value={maxKb} onChange={(e) => setMaxKb(Number(e.target.value))} className="cf-input w-full px-3 py-1.5 font-mono text-xs" />
                </label>
                <label className="space-y-1">
                  <span>Padding Background</span>
                  <input type="color" value={bgColor} onChange={(e) => setBgColor(e.target.value)} className="h-8 w-full rounded border border-[var(--cf-border)]" />
                </label>
              </div>

              {fit === 'cover' ? (
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span>Focal X ({Math.round(focalX * 100)}%)</span>
                    <input type="range" min={0} max={1} step={0.05} value={focalX} onChange={(e) => setFocalX(Number(e.target.value))} className="w-full accent-[#7C3AED]" />
                  </label>
                  <label className="space-y-1">
                    <span>Focal Y ({Math.round(focalY * 100)}%)</span>
                    <input type="range" min={0} max={1} step={0.05} value={focalY} onChange={(e) => setFocalY(Number(e.target.value))} className="w-full accent-[#7C3AED]" />
                  </label>
                </div>
              ) : null}

              <div className="flex flex-wrap gap-4 text-xs">
                <label className="inline-flex items-center gap-2">
                  <input type="checkbox" checked={preventEnlargement} onChange={(e) => setPreventEnlargement(e.target.checked)} className="accent-[#7C3AED]" />
                  Prevent enlargement
                </label>
                <label className="inline-flex items-center gap-2">
                  <input type="checkbox" checked={transparentPadding} onChange={(e) => setTransparentPadding(e.target.checked)} className="accent-[#7C3AED]" />
                  Transparent padding (PNG/WebP)
                </label>
              </div>

              {error ? <p className="text-xs text-[#EF4444]">{error}</p> : null}

              <button type="button" disabled={processing} onClick={handleResize} className="cf-btn-primary inline-flex w-full items-center justify-center gap-2 px-4 py-2.5 text-sm">
                <Play className="h-4 w-4" /> {processing ? 'Resizing…' : 'Apply & Export'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default ImageResizerWorkspace;
