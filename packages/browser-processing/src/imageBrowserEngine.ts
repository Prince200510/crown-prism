import JSZip from 'jszip';
import {
  buildOutputFilename,
  detectFileFormatFromBytes,
  getMimeTypeForFormat,
  sanitizeSvgContent
} from '@crownprism/file-validation';
import type { FileFormat, ProcessingProgress } from '@crownprism/shared-types';

export interface BrowserImageResult {
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
  format: FileFormat;
  width: number;
  height: number;
  originalSize: number;
  qualityApplied?: number;
  warnings: string[];
  constraintMessage?: string;
}

export interface ImageResizeOptions {
  width: number;
  height: number;
  fit: 'contain' | 'cover' | 'pad' | 'stretch';
  preventEnlargement?: boolean;
  backgroundColor?: string;
  transparentPadding?: boolean;
  outputFormat?: 'jpg' | 'png' | 'webp' | 'bmp';
  quality?: number;
  focalX?: number;
  focalY?: number;
  cropRect?: { x: number; y: number; width: number; height: number };
}

export interface TargetCompressOptions {
  targetMaxBytes: number;
  targetMinBytes?: number;
  format: 'jpg' | 'webp' | 'png';
  allowResize: boolean;
  backgroundColor?: string;
  onProgress?: (p: ProcessingProgress) => void;
}

export interface ImageOverlayLayer {
  id: string;
  kind: 'text' | 'rect' | 'blur-mask' | 'pixelate-mask';
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  fontSize?: number;
  color: string;
  opacity: number;
  visible: boolean;
}

export interface RgbHistogramData {
  bins: number;
  r: number[];
  g: number[];
  b: number[];
  luma: number[];
  meanLuma: number;
  shadowClipPct: number;
  highlightClipPct: number;
}

export interface EncoderBenchmarkRow {
  format: 'jpg' | 'webp' | 'png';
  bytes: number;
  savedPercent: number;
  width: number;
  height: number;
}

export interface ImageAdjustments {
  brightness: number;
  contrast: number;
  saturation: number;
  exposure: number;
  temperature: number;
  vignette?: number;
  sharpen?: number;
  blur: number;
  pixelate: number;
  grayscale: boolean;
  invert: boolean;
  rotate: number;
  flipH: boolean;
  flipV: boolean;
  borderPx: number;
  borderColor: string;
  roundedRadius: number;
  watermarkText?: string;
  watermarkOpacity?: number;
  watermarkColor?: string;
  layers?: ImageOverlayLayer[];
}

function createBmpBytes(imageData: ImageData): Uint8Array {
  const { width, height, data } = imageData;
  const rowSize = Math.floor((24 * width + 31) / 32) * 4;
  const pixelArraySize = rowSize * height;
  const fileSize = 54 + pixelArraySize;
  const buffer = new ArrayBuffer(fileSize);
  const view = new DataView(buffer);

  view.setUint8(0, 0x42);
  view.setUint8(1, 0x4d);
  view.setUint32(2, fileSize, true);
  view.setUint32(10, 54, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 24, true);
  view.setUint32(34, pixelArraySize, true);

  const out = new Uint8Array(buffer);
  for (let y = 0; y < height; y++) {
    const srcRow = height - 1 - y;
    const dstOffset = 54 + y * rowSize;
    for (let x = 0; x < width; x++) {
      const s = (srcRow * width + x) * 4;
      const d = dstOffset + x * 3;
      out[d] = data[s + 2] ?? 0;
      out[d + 1] = data[s + 1] ?? 0;
      out[d + 2] = data[s] ?? 0;
    }
  }
  return out;
}

export function createIcoFromPng(pngBytes: Uint8Array, width: number, height: number): Uint8Array {
  const headerSize = 6 + 16;
  const total = headerSize + pngBytes.length;
  const buffer = new ArrayBuffer(total);
  const view = new DataView(buffer);
  view.setUint16(0, 0, true);
  view.setUint16(2, 1, true);
  view.setUint16(4, 1, true);
  view.setUint8(6, width >= 256 ? 0 : width);
  view.setUint8(7, height >= 256 ? 0 : height);
  view.setUint8(8, 0);
  view.setUint8(9, 0);
  view.setUint16(10, 1, true);
  view.setUint16(12, 32, true);
  view.setUint32(14, pngBytes.length, true);
  view.setUint32(18, headerSize, true);
  new Uint8Array(buffer).set(pngBytes, headerSize);
  return new Uint8Array(buffer);
}

export async function loadBrowserImageElement(bytes: Uint8Array, filename = ''): Promise<HTMLImageElement> {
  const detected = detectFileFormatFromBytes(bytes, filename);
  let payload = bytes;
  const mime = getMimeTypeForFormat(detected);
  if (detected === 'svg') {
    const clean = sanitizeSvgContent(new TextDecoder('utf-8').decode(bytes));
    payload = new TextEncoder().encode(clean);
  }
  const blob = new Blob([payload.slice().buffer], { type: mime });
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Unable to decode ${detected.toUpperCase()} image in browser.`));
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function encodeCanvas(
  canvas: HTMLCanvasElement,
  format: 'jpg' | 'png' | 'webp' | 'bmp' | 'ico',
  quality: number
): Promise<Uint8Array> {
  if (format === 'bmp') {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable.');
    return createBmpBytes(ctx.getImageData(0, 0, canvas.width, canvas.height));
  }
  if (format === 'ico') {
    const iconCanvas = document.createElement('canvas');
    iconCanvas.width = Math.min(256, canvas.width);
    iconCanvas.height = Math.min(256, canvas.height);
    const ctx = iconCanvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable.');
    ctx.drawImage(canvas, 0, 0, iconCanvas.width, iconCanvas.height);
    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      iconCanvas.toBlob((b) => (b ? resolve(b) : reject(new Error('ICO encode failed.'))), 'image/png');
    });
    return createIcoFromPng(new Uint8Array(await pngBlob.arrayBuffer()), iconCanvas.width, iconCanvas.height);
  }
  const mime = format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error(`Encoding ${format.toUpperCase()} failed.`))),
      mime,
      Math.max(0.05, Math.min(1, quality / 100))
    );
  });
  return new Uint8Array(await blob.arrayBuffer());
}

export async function convertImageInBrowser(
  bytes: Uint8Array,
  filename: string,
  options: {
    targetFormat: 'jpg' | 'png' | 'webp' | 'bmp' | 'ico';
    quality?: number;
    backgroundColor?: string;
    namePattern?: string;
    index?: number;
  }
): Promise<BrowserImageResult> {
  const detected = detectFileFormatFromBytes(bytes, filename);
  const warnings: string[] = [];
  if ((detected === 'png' || detected === 'webp' || detected === 'gif' || detected === 'svg') && (options.targetFormat === 'jpg' || options.targetFormat === 'bmp')) {
    warnings.push(`Transparency was flattened onto ${options.backgroundColor ?? '#FFFFFF'} because ${options.targetFormat.toUpperCase()} does not support alpha channels.`);
  }
  if (detected === 'gif') {
    warnings.push('Static image conversion preserves the first frame of GIF files.');
  }

  const img = await loadBrowserImageElement(bytes, filename);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || 512;
  canvas.height = img.naturalHeight || 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  if (options.targetFormat === 'jpg' || options.targetFormat === 'bmp') {
    ctx.fillStyle = options.backgroundColor ?? '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const quality = options.quality ?? 90;
  const outBytes = await encodeCanvas(canvas, options.targetFormat, quality);
  return {
    bytes: outBytes,
    filename: buildOutputFilename(filename, options.targetFormat, options.namePattern ?? '{name}', options.index ?? 1),
    mimeType: getMimeTypeForFormat(options.targetFormat),
    format: options.targetFormat,
    width: canvas.width,
    height: canvas.height,
    originalSize: bytes.length,
    qualityApplied: quality,
    warnings
  };
}

export function physicalUnitsToPixels(value: number, unit: 'px' | 'cm' | 'mm' | 'in', dpi: number): number {
  if (unit === 'px') return Math.round(value);
  if (unit === 'in') return Math.round(value * dpi);
  if (unit === 'cm') return Math.round((value / 2.54) * dpi);
  return Math.round((value / 25.4) * dpi);
}

export async function resizeImageInBrowser(
  bytes: Uint8Array,
  filename: string,
  options: ImageResizeOptions
): Promise<BrowserImageResult> {
  const img = await loadBrowserImageElement(bytes, filename);
  const srcX = options.cropRect ? Math.max(0, options.cropRect.x) : 0;
  const srcY = options.cropRect ? Math.max(0, options.cropRect.y) : 0;
  const srcW = options.cropRect ? Math.min(img.naturalWidth - srcX, options.cropRect.width) : img.naturalWidth;
  const srcH = options.cropRect ? Math.min(img.naturalHeight - srcY, options.cropRect.height) : img.naturalHeight;

  let reqW = Math.max(1, Math.round(options.width));
  let reqH = Math.max(1, Math.round(options.height));

  if (options.preventEnlargement && reqW > srcW && reqH > srcH) {
    reqW = srcW;
    reqH = srcH;
  }

  let outW = reqW;
  let outH = reqH;
  if (options.fit === 'contain') {
    const scale = Math.min(reqW / srcW, reqH / srcH);
    outW = Math.max(1, Math.round(srcW * scale));
    outH = Math.max(1, Math.round(srcH * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  const outFormat = options.outputFormat ?? 'jpg';
  if (outFormat === 'jpg' || outFormat === 'bmp' || (options.fit === 'pad' && !options.transparentPadding)) {
    ctx.fillStyle = options.backgroundColor ?? '#FFFFFF';
    ctx.fillRect(0, 0, outW, outH);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (options.fit === 'cover') {
    const targetRatio = outW / outH;
    const srcRatio = srcW / srcH;
    const fx = options.focalX ?? 0.5;
    const fy = options.focalY ?? 0.5;
    let cropW = srcW;
    let cropH = srcH;
    let cx = srcX;
    let cy = srcY;
    if (srcRatio > targetRatio) {
      cropW = srcH * targetRatio;
      cx = srcX + (srcW - cropW) * fx;
    } else {
      cropH = srcW / targetRatio;
      cy = srcY + (srcH - cropH) * fy;
    }
    ctx.drawImage(img, cx, cy, cropW, cropH, 0, 0, outW, outH);
  } else if (options.fit === 'pad') {
    const scale = Math.min(outW / srcW, outH / srcH);
    const drawW = Math.round(srcW * scale);
    const drawH = Math.round(srcH * scale);
    ctx.drawImage(img, srcX, srcY, srcW, srcH, Math.round((outW - drawW) / 2), Math.round((outH - drawH) / 2), drawW, drawH);
  } else {
    ctx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, outW, outH);
  }

  const quality = options.quality ?? 90;
  const outBytes = await encodeCanvas(canvas, outFormat, quality);
  return {
    bytes: outBytes,
    filename: buildOutputFilename(filename, outFormat, '{name}_resized'),
    mimeType: getMimeTypeForFormat(outFormat),
    format: outFormat,
    width: outW,
    height: outH,
    originalSize: bytes.length,
    qualityApplied: quality,
    warnings: []
  };
}

export async function compressImageToTargetInBrowser(
  bytes: Uint8Array,
  filename: string,
  options: TargetCompressOptions
): Promise<BrowserImageResult> {
  const img = await loadBrowserImageElement(bytes, filename);
  const warnings: string[] = [];

  const renderAtScale = (scale: number): HTMLCanvasElement => {
    const c = document.createElement('canvas');
    c.width = Math.max(16, Math.round(img.naturalWidth * scale));
    c.height = Math.max(16, Math.round(img.naturalHeight * scale));
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    if (options.format === 'jpg') {
      ctx.fillStyle = options.backgroundColor ?? '#FFFFFF';
      ctx.fillRect(0, 0, c.width, c.height);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c;
  };

  let bestBytes: Uint8Array | null = null;
  let bestQuality = 92;
  let bestW = img.naturalWidth;
  let bestH = img.naturalHeight;

  const scales = options.allowResize ? [1, 0.85, 0.72, 0.6, 0.48, 0.36, 0.25, 0.18] : [1];
  let stepCounter = 0;

  for (const scale of scales) {
    const canvas = renderAtScale(scale);
    if (options.format === 'png') {
      stepCounter++;
      options.onProgress?.({
        stage: 'Measuring PNG size',
        determinate: true,
        current: stepCounter,
        total: scales.length
      });
      const candidate = await encodeCanvas(canvas, 'png', 100);
      if (candidate.length <= options.targetMaxBytes) {
        bestBytes = candidate;
        bestQuality = 100;
        bestW = canvas.width;
        bestH = canvas.height;
        break;
      }
      bestBytes = candidate;
      bestW = canvas.width;
      bestH = canvas.height;
      continue;
    }

    let low = 8;
    let high = 100;
    let scaleBest: { bytes: Uint8Array; quality: number } | null = null;

    for (let iter = 0; iter < 8; iter++) {
      const mid = Math.round((low + high) / 2);
      stepCounter++;
      options.onProgress?.({
        stage: `Evaluating ${options.format.toUpperCase()} quality ${mid}% at ${canvas.width}×${canvas.height}`,
        determinate: false
      });
      const encoded = await encodeCanvas(canvas, options.format, mid);
      if (encoded.length <= options.targetMaxBytes) {
        scaleBest = { bytes: encoded, quality: mid };
        low = mid + 1;
      } else {
        high = mid - 1;
      }
      if (low > high) break;
    }

    if (scaleBest) {
      bestBytes = scaleBest.bytes;
      bestQuality = scaleBest.quality;
      bestW = canvas.width;
      bestH = canvas.height;
      break;
    }
    const minProbe = await encodeCanvas(canvas, options.format, 8);
    bestBytes = minProbe;
    bestQuality = 8;
    bestW = canvas.width;
    bestH = canvas.height;
  }

  if (!bestBytes) {
    throw new Error('Compression failed to generate a valid image candidate.');
  }

  let constraintMessage: string | undefined;
  if (bestBytes.length > options.targetMaxBytes) {
    constraintMessage =
      options.format === 'png'
        ? `Lossless PNG at ${bestW}×${bestH} is ${Math.ceil(bestBytes.length / 1024)} KB, above ${Math.floor(options.targetMaxBytes / 1024)} KB. Switch format to JPEG/WebP or enable dimension downscaling.`
        : `Even at minimum usable quality (${bestQuality}%), ${bestW}×${bestH} is ${Math.ceil(bestBytes.length / 1024)} KB. Enable dimension downscaling or raise the target size limit.`;
    warnings.push(constraintMessage);
  }
  if (options.targetMinBytes && bestBytes.length < options.targetMinBytes) {
    warnings.push(
      `Compressed size (${(bestBytes.length / 1024).toFixed(1)} KB) fell below minimum ${(options.targetMinBytes / 1024).toFixed(1)} KB. Increase dimensions or quality.`
    );
  }

  return {
    bytes: bestBytes,
    filename: buildOutputFilename(filename, options.format, '{name}_compressed'),
    mimeType: getMimeTypeForFormat(options.format),
    format: options.format,
    width: bestW,
    height: bestH,
    originalSize: bytes.length,
    qualityApplied: bestQuality,
    warnings,
    constraintMessage
  };
}

export async function applyImageEditsInBrowser(
  bytes: Uint8Array,
  filename: string,
  adjustments: ImageAdjustments,
  outputFormat: 'png' | 'jpg' | 'webp' = 'png'
): Promise<BrowserImageResult> {
  const img = await loadBrowserImageElement(bytes, filename);
  const rad = (adjustments.rotate * Math.PI) / 180;
  const sin = Math.abs(Math.sin(rad));
  const cos = Math.abs(Math.cos(rad));
  const baseW = Math.round(img.naturalWidth * cos + img.naturalHeight * sin);
  const baseH = Math.round(img.naturalWidth * sin + img.naturalHeight * cos);
  const border = Math.max(0, adjustments.borderPx);
  const canvas = document.createElement('canvas');
  canvas.width = baseW + border * 2;
  canvas.height = baseH + border * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable.');

  if (border > 0 || outputFormat === 'jpg') {
    ctx.fillStyle = border > 0 ? adjustments.borderColor : '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  ctx.save();
  if (adjustments.roundedRadius > 0) {
    const r = Math.min(adjustments.roundedRadius, baseW / 2, baseH / 2);
    const x = border;
    const y = border;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + baseW, y, x + baseW, y + baseH, r);
    ctx.arcTo(x + baseW, y + baseH, x, y + baseH, r);
    ctx.arcTo(x, y + baseH, x, y, r);
    ctx.arcTo(x, y, x + baseW, y, r);
    ctx.closePath();
    ctx.clip();
  }

  const brightnessFactor = Math.max(0.1, (adjustments.brightness / 100) * (1 + adjustments.exposure / 100));
  const filterParts = [
    `brightness(${brightnessFactor.toFixed(2)})`,
    `contrast(${adjustments.contrast}%)`,
    `saturate(${adjustments.saturation}%)`,
    adjustments.grayscale ? 'grayscale(100%)' : '',
    adjustments.invert ? 'invert(100%)' : '',
    adjustments.blur > 0 ? `blur(${adjustments.blur}px)` : ''
  ].filter(Boolean);
  ctx.filter = filterParts.join(' ');

  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(rad);
  ctx.scale(adjustments.flipH ? -1 : 1, adjustments.flipV ? -1 : 1);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  ctx.restore();

  if (adjustments.temperature !== 0) {
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = imgData.data;
    const shift = adjustments.temperature * 0.6;
    for (let i = 0; i < d.length; i += 4) {
      d[i] = Math.min(255, Math.max(0, (d[i] ?? 0) + shift));
      d[i + 2] = Math.min(255, Math.max(0, (d[i + 2] ?? 0) - shift));
    }
    ctx.putImageData(imgData, 0, 0);
  }

  if (adjustments.pixelate > 1) {
    const block = Math.max(2, adjustments.pixelate);
    const small = document.createElement('canvas');
    small.width = Math.max(1, Math.floor(canvas.width / block));
    small.height = Math.max(1, Math.floor(canvas.height / block));
    const sctx = small.getContext('2d');
    if (sctx) {
      sctx.drawImage(canvas, 0, 0, small.width, small.height);
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(small, 0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = true;
    }
  }

  if (adjustments.sharpen && adjustments.sharpen > 0) {
    const amount = Math.min(1.5, adjustments.sharpen / 100);
    const src = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const dst = ctx.createImageData(canvas.width, canvas.height);
    const s = src.data;
    const o = dst.data;
    const w = canvas.width;
    const h = canvas.height;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) {
          const center = s[idx + c] ?? 0;
          const neighbors =
            ((s[idx - 4 + c] ?? 0) +
              (s[idx + 4 + c] ?? 0) +
              (s[idx - w * 4 + c] ?? 0) +
              (s[idx + w * 4 + c] ?? 0)) *
            0.25;
          o[idx + c] = Math.min(255, Math.max(0, Math.round(center + (center - neighbors) * amount * 1.6)));
        }
        o[idx + 3] = s[idx + 3] ?? 255;
      }
    }
    ctx.putImageData(dst, 0, 0);
  }

  if (adjustments.vignette && adjustments.vignette > 0) {
    const strength = Math.min(0.85, (adjustments.vignette / 100) * 0.8);
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const outerR = Math.hypot(cx, cy);
    const grad = ctx.createRadialGradient(cx, cy, outerR * 0.35, cx, cy, outerR);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(0,0,0,${strength.toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  if (adjustments.layers && adjustments.layers.length > 0) {
    for (const layer of adjustments.layers) {
      if (!layer.visible) continue;
      const lx = Math.round(layer.x * canvas.width);
      const ly = Math.round(layer.y * canvas.height);
      const lw = Math.max(8, Math.round(layer.width * canvas.width));
      const lh = Math.max(8, Math.round(layer.height * canvas.height));

      ctx.save();
      ctx.globalAlpha = Math.max(0.05, Math.min(1, layer.opacity));

      if (layer.kind === 'blur-mask') {
        const patch = document.createElement('canvas');
        patch.width = lw;
        patch.height = lh;
        const pctx = patch.getContext('2d');
        if (pctx) {
          pctx.filter = `blur(${Math.max(8, Math.round(Math.min(lw, lh) * 0.14))}px)`;
          pctx.drawImage(canvas, lx, ly, lw, lh, 0, 0, lw, lh);
          ctx.drawImage(patch, lx, ly);
        }
      } else if (layer.kind === 'pixelate-mask') {
        const block = Math.max(6, Math.round(Math.min(lw, lh) * 0.14));
        const tiny = document.createElement('canvas');
        tiny.width = Math.max(2, Math.floor(lw / block));
        tiny.height = Math.max(2, Math.floor(lh / block));
        const tctx = tiny.getContext('2d');
        if (tctx) {
          tctx.drawImage(canvas, lx, ly, lw, lh, 0, 0, tiny.width, tiny.height);
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(tiny, 0, 0, tiny.width, tiny.height, lx, ly, lw, lh);
          ctx.imageSmoothingEnabled = true;
        }
      } else if (layer.kind === 'rect') {
        ctx.strokeStyle = layer.color;
        ctx.lineWidth = Math.max(3, Math.round(canvas.width * 0.005));
        ctx.fillStyle = `${layer.color}26`;
        ctx.fillRect(lx, ly, lw, lh);
        ctx.strokeRect(lx, ly, lw, lh);
      } else if (layer.kind === 'text') {
        const fontPx = Math.max(14, Math.round((layer.fontSize ?? 28) * (canvas.width / 800)));
        ctx.font = `700 ${fontPx}px Inter, system-ui, sans-serif`;
        ctx.fillStyle = layer.color;
        ctx.textBaseline = 'top';
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 4;
        ctx.fillText(layer.text ?? '', lx, ly, lw);
      }

      ctx.restore();
    }
  }

  if (adjustments.watermarkText && adjustments.watermarkText.trim().length > 0) {
    ctx.save();
    ctx.globalAlpha = adjustments.watermarkOpacity ?? 0.45;
    ctx.fillStyle = adjustments.watermarkColor ?? '#FFFFFF';
    ctx.font = `600 ${Math.max(18, Math.round(canvas.width * 0.045))}px Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(adjustments.watermarkText, canvas.width / 2, canvas.height - Math.max(36, canvas.height * 0.08));
    ctx.restore();
  }

  const outBytes = await encodeCanvas(canvas, outputFormat, 92);
  return {
    bytes: outBytes,
    filename: buildOutputFilename(filename, outputFormat, '{name}_edited'),
    mimeType: getMimeTypeForFormat(outputFormat),
    format: outputFormat,
    width: canvas.width,
    height: canvas.height,
    originalSize: bytes.length,
    warnings: []
  };
}

export async function computeImageHistogramInBrowser(
  bytes: Uint8Array,
  filename: string,
  adjustments?: ImageAdjustments
): Promise<RgbHistogramData> {
  const img = await loadBrowserImageElement(bytes, filename);
  const maxSide = 280;
  const scale = Math.min(1, maxSide / Math.max(1, img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  if (adjustments) {
    const brightnessFactor = Math.max(0.1, (adjustments.brightness / 100) * (1 + adjustments.exposure / 100));
    ctx.filter = [
      `brightness(${brightnessFactor.toFixed(2)})`,
      `contrast(${adjustments.contrast}%)`,
      `saturate(${adjustments.saturation}%)`,
      adjustments.grayscale ? 'grayscale(100%)' : '',
      adjustments.invert ? 'invert(100%)' : ''
    ]
      .filter(Boolean)
      .join(' ');
  }
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  const bins = 64;
  const r = new Array<number>(bins).fill(0);
  const g = new Array<number>(bins).fill(0);
  const b = new Array<number>(bins).fill(0);
  const luma = new Array<number>(bins).fill(0);
  const totalPixels = Math.max(1, w * h);
  let lumaSum = 0;
  let shadowClip = 0;
  let highlightClip = 0;
  const tempShift = (adjustments?.temperature ?? 0) * 0.6;

  for (let i = 0; i < data.length; i += 4) {
    const rv = Math.min(255, Math.max(0, (data[i] ?? 0) + tempShift));
    const gv = data[i + 1] ?? 0;
    const bv = Math.min(255, Math.max(0, (data[i + 2] ?? 0) - tempShift));
    const lv = 0.299 * rv + 0.587 * gv + 0.114 * bv;
    lumaSum += lv;
    if (lv <= 5) shadowClip++;
    if (lv >= 250) highlightClip++;
    const ri = Math.min(bins - 1, Math.floor((rv / 256) * bins));
    const gi = Math.min(bins - 1, Math.floor((gv / 256) * bins));
    const bi = Math.min(bins - 1, Math.floor((bv / 256) * bins));
    const li = Math.min(bins - 1, Math.floor((lv / 256) * bins));
    r[ri] = (r[ri] ?? 0) + 1;
    g[gi] = (g[gi] ?? 0) + 1;
    b[bi] = (b[bi] ?? 0) + 1;
    luma[li] = (luma[li] ?? 0) + 1;
  }

  const maxPeak = Math.max(1, ...r, ...g, ...b, ...luma);
  return {
    bins,
    r: r.map((v) => v / maxPeak),
    g: g.map((v) => v / maxPeak),
    b: b.map((v) => v / maxPeak),
    luma: luma.map((v) => v / maxPeak),
    meanLuma: Math.round(lumaSum / totalPixels),
    shadowClipPct: Number(((shadowClip / totalPixels) * 100).toFixed(1)),
    highlightClipPct: Number(((highlightClip / totalPixels) * 100).toFixed(1))
  };
}

export async function measureEncoderComparisonInBrowser(
  bytes: Uint8Array,
  filename: string,
  quality = 82
): Promise<EncoderBenchmarkRow[]> {
  const img = await loadBrowserImageElement(bytes, filename);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0);

  const formats: Array<'jpg' | 'webp' | 'png'> = ['jpg', 'webp', 'png'];
  const rows: EncoderBenchmarkRow[] = [];
  for (const fmt of formats) {
    const encoded = await encodeCanvas(canvas, fmt, fmt === 'png' ? 100 : quality);
    const saved = Number((((bytes.length - encoded.length) / Math.max(1, bytes.length)) * 100).toFixed(1));
    rows.push({
      format: fmt,
      bytes: encoded.length,
      savedPercent: saved,
      width: canvas.width,
      height: canvas.height
    });
  }
  return rows;
}

export async function removeBackgroundLocalInBrowser(
  bytes: Uint8Array,
  filename: string,
  options: { mode: 'signature' | 'backdrop'; tolerance?: number; replacementBg?: string }
): Promise<BrowserImageResult> {
  const img = await loadBrowserImageElement(bytes, filename);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable.');
  ctx.drawImage(img, 0, 0);
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imageData.data;

  const sampleCorners = [
    [0, 0],
    [canvas.width - 1, 0],
    [0, canvas.height - 1],
    [canvas.width - 1, canvas.height - 1]
  ];
  let refR = 255;
  let refG = 255;
  let refB = 255;
  if (options.mode === 'backdrop') {
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    for (const [cx, cy] of sampleCorners) {
      const idx = ((cy ?? 0) * canvas.width + (cx ?? 0)) * 4;
      sumR += data[idx] ?? 255;
      sumG += data[idx + 1] ?? 255;
      sumB += data[idx + 2] ?? 255;
    }
    refR = sumR / 4;
    refG = sumG / 4;
    refB = sumB / 4;
  }

  const tol = options.tolerance ?? (options.mode === 'signature' ? 58 : 42);
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;
    if (options.mode === 'signature') {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum > 255 - tol) {
        data[i + 3] = 0;
      } else if (lum > 255 - tol - 35) {
        data[i + 3] = Math.round(((255 - tol - lum) / 35) * 255);
      }
    } else {
      const dist = Math.hypot(r - refR, g - refG, b - refB);
      if (dist < tol) {
        data[i + 3] = 0;
      } else if (dist < tol + 25) {
        data[i + 3] = Math.round(((dist - tol) / 25) * 255);
      }
    }
  }
  ctx.putImageData(imageData, 0, 0);

  const outFormat: 'png' | 'jpg' = options.replacementBg && options.replacementBg !== 'transparent' ? 'jpg' : 'png';
  let finalCanvas = canvas;
  if (outFormat === 'jpg' && options.replacementBg) {
    finalCanvas = document.createElement('canvas');
    finalCanvas.width = canvas.width;
    finalCanvas.height = canvas.height;
    const fctx = finalCanvas.getContext('2d');
    if (fctx) {
      fctx.fillStyle = options.replacementBg;
      fctx.fillRect(0, 0, finalCanvas.width, finalCanvas.height);
      fctx.drawImage(canvas, 0, 0);
    }
  }

  const outBytes = await encodeCanvas(finalCanvas, outFormat, 94);
  return {
    bytes: outBytes,
    filename: buildOutputFilename(filename, outFormat, '{name}_nobg'),
    mimeType: getMimeTypeForFormat(outFormat),
    format: outFormat,
    width: finalCanvas.width,
    height: finalCanvas.height,
    originalSize: bytes.length,
    warnings: []
  };
}

export async function extractPaletteFromImage(bytes: Uint8Array, filename = ''): Promise<string[]> {
  const img = await loadBrowserImageElement(bytes, filename);
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];
  ctx.drawImage(img, 0, 0, 64, 64);
  const data = ctx.getImageData(0, 0, 64, 64).data;
  const buckets = new Map<string, number>();
  for (let i = 0; i < data.length; i += 4) {
    if ((data[i + 3] ?? 255) < 128) continue;
    const r = Math.round((data[i] ?? 0) / 32) * 32;
    const g = Math.round((data[i + 1] ?? 0) / 32) * 32;
    const b = Math.round((data[i + 2] ?? 0) / 32) * 32;
    const hex = `#${[r, g, b].map((v) => Math.min(255, v).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
    buckets.set(hex, (buckets.get(hex) ?? 0) + 1);
  }
  return [...buckets.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([hex]) => hex);
}

export async function generateFaviconBundleInBrowser(bytes: Uint8Array, filename: string): Promise<Uint8Array> {
  const img = await loadBrowserImageElement(bytes, filename);
  const zip = new JSZip();
  const sizes = [16, 32, 48, 64, 128, 180, 192, 512];
  let png32: Uint8Array | null = null;

  for (const size of sizes) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, size, size);
    const pngBytes = await encodeCanvas(canvas, 'png', 100);
    if (size === 32) png32 = pngBytes;
    const name = size === 180 ? 'apple-touch-icon.png' : `icon-${size}x${size}.png`;
    zip.file(name, pngBytes);
  }
  if (png32) {
    zip.file('favicon.ico', createIcoFromPng(png32, 32, 32));
  }
  const manifest = {
    name: 'CrownPrism App Icons',
    icons: [
      { src: '/icon-192x192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512x512.png', sizes: '512x512', type: 'image/png' }
    ]
  };
  zip.file('site.webmanifest', JSON.stringify(manifest, null, 2));
  return zip.generateAsync({ type: 'uint8array' });
}

export async function combineImagesInBrowser(
  files: Array<{ name: string; bytes: Uint8Array }>,
  direction: 'horizontal' | 'vertical' | 'grid',
  gapPx = 12,
  backgroundColor = '#FFFFFF'
): Promise<BrowserImageResult> {
  const imgs = await Promise.all(files.map((f) => loadBrowserImageElement(f.bytes, f.name)));
  if (imgs.length === 0) throw new Error('Select at least two images to combine.');
  let totalW = 0;
  let totalH = 0;
  const cols = direction === 'grid' ? Math.ceil(Math.sqrt(imgs.length)) : direction === 'horizontal' ? imgs.length : 1;
  const rows = Math.ceil(imgs.length / cols);

  if (direction === 'horizontal') {
    const targetH = Math.min(...imgs.map((im) => im.naturalHeight));
    const widths = imgs.map((im) => Math.round((im.naturalWidth / im.naturalHeight) * targetH));
    totalW = widths.reduce((a, b) => a + b, 0) + gapPx * (imgs.length + 1);
    totalH = targetH + gapPx * 2;
    const canvas = document.createElement('canvas');
    canvas.width = totalW;
    canvas.height = totalH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, totalW, totalH);
    let x = gapPx;
    imgs.forEach((im, idx) => {
      const w = widths[idx] ?? targetH;
      ctx.drawImage(im, x, gapPx, w, targetH);
      x += w + gapPx;
    });
    const outBytes = await encodeCanvas(canvas, 'png', 95);
    return {
      bytes: outBytes,
      filename: 'crownprism-collage.png',
      mimeType: 'image/png',
      format: 'png',
      width: totalW,
      height: totalH,
      originalSize: files.reduce((sum, f) => sum + f.bytes.length, 0),
      warnings: []
    };
  }

  const cellW = 600;
  const cellH = direction === 'vertical' ? 0 : 600;
  if (direction === 'vertical') {
    const targetW = Math.min(1600, Math.max(...imgs.map((im) => im.naturalWidth)));
    const heights = imgs.map((im) => Math.round((im.naturalHeight / im.naturalWidth) * targetW));
    totalW = targetW + gapPx * 2;
    totalH = heights.reduce((a, b) => a + b, 0) + gapPx * (imgs.length + 1);
    const canvas = document.createElement('canvas');
    canvas.width = totalW;
    canvas.height = totalH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, totalW, totalH);
    let y = gapPx;
    imgs.forEach((im, idx) => {
      const h = heights[idx] ?? targetW;
      ctx.drawImage(im, gapPx, y, targetW, h);
      y += h + gapPx;
    });
    const outBytes = await encodeCanvas(canvas, 'png', 95);
    return {
      bytes: outBytes,
      filename: 'crownprism-collage.png',
      mimeType: 'image/png',
      format: 'png',
      width: totalW,
      height: totalH,
      originalSize: files.reduce((sum, f) => sum + f.bytes.length, 0),
      warnings: []
    };
  }

  totalW = cols * cellW + gapPx * (cols + 1);
  totalH = rows * cellH + gapPx * (rows + 1);
  const canvas = document.createElement('canvas');
  canvas.width = totalW;
  canvas.height = totalH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable.');
  ctx.fillStyle = backgroundColor;
  ctx.fillRect(0, 0, totalW, totalH);
  imgs.forEach((im, idx) => {
    const c = idx % cols;
    const r = Math.floor(idx / cols);
    const x = gapPx + c * (cellW + gapPx);
    const y = gapPx + r * (cellH + gapPx);
    const scale = Math.min(cellW / im.naturalWidth, cellH / im.naturalHeight);
    const dw = im.naturalWidth * scale;
    const dh = im.naturalHeight * scale;
    ctx.drawImage(im, x + (cellW - dw) / 2, y + (cellH - dh) / 2, dw, dh);
  });
  const outBytes = await encodeCanvas(canvas, 'png', 95);
  return {
    bytes: outBytes,
    filename: 'crownprism-collage.png',
    mimeType: 'image/png',
    format: 'png',
    width: totalW,
    height: totalH,
    originalSize: files.reduce((sum, f) => sum + f.bytes.length, 0),
    warnings: []
  };
}

export async function applyScanFilterInBrowser(
  bytes: Uint8Array,
  filename: string,
  mode: 'bw' | 'grayscale' | 'color' | 'receipt'
): Promise<BrowserImageResult> {
  const img = await loadBrowserImageElement(bytes, filename);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable.');
  ctx.drawImage(img, 0, 0);
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = imgData.data;

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] ?? 0;
    const g = d[i + 1] ?? 0;
    const b = d[i + 2] ?? 0;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (mode === 'bw' || mode === 'receipt') {
      const thresh = mode === 'receipt' ? 168 : 155;
      const v = lum > thresh ? 255 : Math.max(0, Math.round(lum * 0.45));
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
    } else if (mode === 'grayscale') {
      const boosted = Math.min(255, Math.max(0, Math.round((lum - 128) * 1.25 + 138)));
      d[i] = boosted;
      d[i + 1] = boosted;
      d[i + 2] = boosted;
    } else {
      d[i] = Math.min(255, Math.max(0, Math.round((r - 120) * 1.18 + 130)));
      d[i + 1] = Math.min(255, Math.max(0, Math.round((g - 120) * 1.18 + 130)));
      d[i + 2] = Math.min(255, Math.max(0, Math.round((b - 120) * 1.18 + 130)));
    }
  }
  ctx.putImageData(imgData, 0, 0);
  const outBytes = await encodeCanvas(canvas, 'jpg', 92);
  return {
    bytes: outBytes,
    filename: buildOutputFilename(filename, 'jpg', '{name}_scan'),
    mimeType: 'image/jpeg',
    format: 'jpg',
    width: canvas.width,
    height: canvas.height,
    originalSize: bytes.length,
    warnings: []
  };
}
