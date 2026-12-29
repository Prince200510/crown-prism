from __future__ import annotations

import io
import zipfile
from dataclasses import dataclass, field
from typing import Any

import cv2
import numpy as np
from PIL import Image, ImageOps, features

from engines.security.validation import detect_format_from_bytes, sanitize_filename

HEIF_AVAILABLE = False
try:
    import pillow_heif
    pillow_heif.register_heif_opener()
    HEIF_AVAILABLE = True
except Exception:
    HEIF_AVAILABLE = False

AVIF_AVAILABLE = bool(features.check("avif"))


@dataclass
class ImageEngineOutput:
    data: bytes
    filename: str
    mime_type: str
    format: str
    width: int
    height: int
    original_size: int
    warnings: list[str] = field(default_factory=list)
    metadata: dict[str, Any] = field(default_factory=dict)


def probe_image_capabilities() -> dict[str, Any]:
    inputs = ["jpg", "jpeg", "jfif", "png", "webp", "bmp", "tiff", "gif", "ico", "psd"]
    outputs = ["jpg", "png", "webp", "bmp", "tiff", "gif", "ico"]
    if AVIF_AVAILABLE:
        inputs.append("avif")
        outputs.append("avif")
    if HEIF_AVAILABLE:
        inputs.extend(["heic", "heif"])
        outputs.append("heic")
    return {
        "heif_available": HEIF_AVAILABLE,
        "avif_available": AVIF_AVAILABLE,
        "supported_inputs": inputs,
        "supported_outputs": outputs,
    }


def _open_pil(image_bytes: bytes) -> Image.Image:
    img = Image.open(io.BytesIO(image_bytes))
    return ImageOps.exif_transpose(img)


def convert_image_server(
    image_bytes: bytes,
    filename: str,
    target_format: str,
    quality: int = 90,
    background_color: str = "#FFFFFF",
    strip_metadata: bool = True,
    dpi: int = 300,
    name_pattern: str = "{name}",
    index: int = 1,
) -> ImageEngineOutput:
    caps = probe_image_capabilities()
    fmt = target_format.lower()
    if fmt == "jpeg":
        fmt = "jpg"
    if fmt not in caps["supported_outputs"]:
        raise ValueError(f"Output encoder '{fmt}' is not available on this worker.")

    detected = detect_format_from_bytes(image_bytes, filename)
    warnings: list[str] = []

    with Image.open(io.BytesIO(image_bytes)) as opened:
        is_animated = getattr(opened, "is_animated", False)
        icc = None if strip_metadata else opened.info.get("icc_profile")
        img = ImageOps.exif_transpose(opened)
        has_alpha = img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info)

        if has_alpha and fmt in ("jpg", "bmp"):
            warnings.append(
                f"Alpha transparency was flattened onto {background_color} because {fmt.upper()} has no alpha channel."
            )
        if is_animated and fmt != "gif":
            warnings.append(f"Animated source converted to static {fmt.upper()} using frame 1.")

        out_buf = io.BytesIO()
        save_kwargs: dict[str, Any] = {"dpi": (dpi, dpi)}
        if icc:
            save_kwargs["icc_profile"] = icc

        if fmt == "jpg":
            work = img
            if has_alpha:
                bg = Image.new("RGB", work.size, background_color)
                rgba = work.convert("RGBA")
                bg.paste(rgba, mask=rgba.split()[3])
                work = bg
            else:
                work = work.convert("RGB")
            work.save(out_buf, format="JPEG", quality=quality, optimize=True, progressive=True, **save_kwargs)
            mime = "image/jpeg"
        elif fmt == "png":
            work = img.convert("RGBA") if has_alpha else img.convert("RGB")
            work.save(out_buf, format="PNG", optimize=True, **save_kwargs)
            mime = "image/png"
        elif fmt == "webp":
            work = img.convert("RGBA") if has_alpha else img.convert("RGB")
            work.save(out_buf, format="WEBP", quality=quality, method=4)
            mime = "image/webp"
        elif fmt == "avif":
            work = img.convert("RGBA") if has_alpha else img.convert("RGB")
            work.save(out_buf, format="AVIF", quality=quality)
            mime = "image/avif"
        elif fmt == "heic":
            work = img.convert("RGB")
            work.save(out_buf, format="HEIF", quality=quality)
            mime = "image/heic"
        elif fmt == "bmp":
            work = img.convert("RGB")
            work.save(out_buf, format="BMP")
            mime = "image/bmp"
        elif fmt == "tiff":
            work = img.convert("RGBA") if has_alpha else img.convert("RGB")
            work.save(out_buf, format="TIFF", compression="tiff_deflate", **save_kwargs)
            mime = "image/tiff"
        elif fmt == "gif":
            work = img.convert("P", palette=Image.Palette.ADAPTIVE, colors=256)
            work.save(out_buf, format="GIF", optimize=True)
            mime = "image/gif"
        elif fmt == "ico":
            work = img.convert("RGBA")
            work.thumbnail((256, 256), Image.Resampling.LANCZOS)
            work.save(out_buf, format="ICO", sizes=[(work.width, work.height)])
            mime = "image/x-icon"
        else:
            raise ValueError(f"Unsupported format '{fmt}'.")

        width, height = img.size

    stem = sanitize_filename(filename).rsplit(".", 1)[0]
    rendered_name = (
        name_pattern.replace("{name}", stem)
        .replace("{index}", str(index).zfill(3))
        .replace("{ext}", fmt)
    )
    out_name = f"{sanitize_filename(rendered_name)}.{fmt}"

    return ImageEngineOutput(
        data=out_buf.getvalue(),
        filename=out_name,
        mime_type=mime,
        format=fmt,
        width=width,
        height=height,
        original_size=len(image_bytes),
        warnings=warnings,
        metadata={"source_format": detected},
    )


def batch_convert_images_server(
    files: list[tuple[str, bytes]],
    target_format: str,
    quality: int = 90,
    background_color: str = "#FFFFFF",
    strip_metadata: bool = True,
    dpi: int = 300,
    name_pattern: str = "{name}",
) -> ImageEngineOutput:
    if len(files) == 1:
        fname, data = files[0]
        return convert_image_server(
            data, fname, target_format, quality, background_color, strip_metadata, dpi, name_pattern, 1
        )
    zip_buf = io.BytesIO()
    all_warnings: list[str] = []
    used_names: set[str] = set()
    total_original = 0

    with zipfile.ZipFile(zip_buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for idx, (fname, data) in enumerate(files, start=1):
            total_original += len(data)
            res = convert_image_server(
                data, fname, target_format, quality, background_color, strip_metadata, dpi, name_pattern, idx
            )
            out_name = res.filename
            if out_name in used_names:
                stem, ext = out_name.rsplit(".", 1)
                out_name = f"{stem}_{idx}.{ext}"
            used_names.add(out_name)
            zf.writestr(out_name, res.data)
            all_warnings.extend(res.warnings[:1])

    return ImageEngineOutput(
        data=zip_buf.getvalue(),
        filename=f"crownprism_batch_{target_format}.zip",
        mime_type="application/zip",
        format="zip",
        width=0,
        height=0,
        original_size=total_original,
        warnings=list(dict.fromkeys(all_warnings)),
        metadata={"converted_count": len(files)},
    )


def resize_image_server(
    image_bytes: bytes,
    filename: str,
    width: int,
    height: int,
    fit: str = "contain",
    prevent_enlargement: bool = False,
    background_color: str = "#FFFFFF",
    output_format: str = "jpg",
    quality: int = 90,
) -> ImageEngineOutput:
    img = _open_pil(image_bytes)
    orig_w, orig_h = img.size
    req_w = max(1, min(16000, width))
    req_h = max(1, min(16000, height))

    if prevent_enlargement and req_w > orig_w and req_h > orig_h:
        req_w, req_h = orig_w, orig_h

    if fit == "contain":
        copy = img.copy()
        copy.thumbnail((req_w, req_h), Image.Resampling.LANCZOS)
        resized = copy
    elif fit == "cover":
        resized = ImageOps.fit(img, (req_w, req_h), method=Image.Resampling.LANCZOS)
    elif fit == "pad":
        copy = img.copy()
        copy.thumbnail((req_w, req_h), Image.Resampling.LANCZOS)
        mode = "RGBA" if output_format in ("png", "webp") and background_color == "transparent" else "RGB"
        fill = (0, 0, 0, 0) if mode == "RGBA" else background_color
        canvas = Image.new(mode, (req_w, req_h), fill)
        px = (req_w - copy.width) // 2
        py = (req_h - copy.height) // 2
        if copy.mode == "RGBA" and mode == "RGBA":
            canvas.paste(copy, (px, py), copy)
        else:
            canvas.paste(copy.convert(mode), (px, py))
        resized = canvas
    else:
        resized = img.resize((req_w, req_h), Image.Resampling.LANCZOS)

    out_buf = io.BytesIO()
    fmt = output_format.lower()
    if fmt in ("jpg", "jpeg"):
        resized.convert("RGB").save(out_buf, format="JPEG", quality=quality, optimize=True)
        ext, mime = "jpg", "image/jpeg"
    elif fmt == "webp":
        resized.save(out_buf, format="WEBP", quality=quality)
        ext, mime = "webp", "image/webp"
    else:
        resized.save(out_buf, format="PNG", optimize=True)
        ext, mime = "png", "image/png"

    stem = sanitize_filename(filename).rsplit(".", 1)[0]
    return ImageEngineOutput(
        data=out_buf.getvalue(),
        filename=f"{stem}_resized.{ext}",
        mime_type=mime,
        format=ext,
        width=resized.width,
        height=resized.height,
        original_size=len(image_bytes),
    )


def remove_background_server(
    image_bytes: bytes,
    filename: str,
    mode: str = "auto_subject",
    replacement_bg: str = "transparent",
) -> ImageEngineOutput:
    pil_img = _open_pil(image_bytes).convert("RGB")
    rgb = np.asarray(pil_img)
    h, w = rgb.shape[:2]

    if mode == "signature":
        gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
        alpha = np.clip((235 - gray.astype(np.float32)) * 4.5, 0, 255).astype(np.uint8)
        alpha[gray > 220] = 0
    elif mode == "backdrop":
        corners = np.array([rgb[0, 0], rgb[0, w - 1], rgb[h - 1, 0], rgb[h - 1, w - 1]], dtype=np.float32)
        bg_ref = np.median(corners, axis=0)
        dist = np.linalg.norm(rgb.astype(np.float32) - bg_ref, axis=2)
        alpha = np.clip((dist - 28.0) * 8.0, 0, 255).astype(np.uint8)
    else:
        max_side = 1024
        scale = min(1.0, max_side / max(h, w))
        small = cv2.resize(rgb, (max(32, int(w * scale)), max(32, int(h * scale))), interpolation=cv2.INTER_AREA)
        sh, sw = small.shape[:2]
        mask = np.zeros((sh, sw), np.uint8)
        rect = (max(2, int(sw * 0.06)), max(2, int(sh * 0.06)), max(10, int(sw * 0.88)), max(10, int(sh * 0.88)))
        bg_model = np.zeros((1, 65), np.float64)
        fg_model = np.zeros((1, 65), np.float64)
        try:
            cv2.grabCut(small, mask, rect, bg_model, fg_model, 5, cv2.GC_INIT_WITH_RECT)
            fg_mask = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
            kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
            fg_mask = cv2.morphologyEx(fg_mask, cv2.MORPH_CLOSE, kernel)
            fg_mask = cv2.GaussianBlur(fg_mask, (5, 5), 0)
            alpha = cv2.resize(fg_mask, (w, h), interpolation=cv2.INTER_LINEAR)
        except Exception:
            alpha = np.full((h, w), 255, dtype=np.uint8)

    rgba = np.dstack([rgb, alpha])
    out_pil = Image.fromarray(rgba, mode="RGBA")
    out_buf = io.BytesIO()
    stem = sanitize_filename(filename).rsplit(".", 1)[0]

    if replacement_bg and replacement_bg != "transparent":
        bg = Image.new("RGB", (w, h), replacement_bg)
        bg.paste(out_pil, mask=out_pil.split()[3])
        bg.save(out_buf, format="JPEG", quality=93, optimize=True)
        return ImageEngineOutput(
            data=out_buf.getvalue(),
            filename=f"{stem}_nobg.jpg",
            mime_type="image/jpeg",
            format="jpg",
            width=w,
            height=h,
            original_size=len(image_bytes),
        )

    out_pil.save(out_buf, format="PNG", optimize=True)
    return ImageEngineOutput(
        data=out_buf.getvalue(),
        filename=f"{stem}_nobg.png",
        mime_type="image/png",
        format="png",
        width=w,
        height=h,
        original_size=len(image_bytes),
    )


def upscale_and_restore_server(
    image_bytes: bytes,
    filename: str,
    scale: int = 2,
    denoise: bool = True,
    restore_contrast: bool = True,
) -> ImageEngineOutput:
    pil_img = _open_pil(image_bytes).convert("RGB")
    factor = max(2, min(4, scale))
    target_w = pil_img.width * factor
    target_h = pil_img.height * factor
    if target_w * target_h > 40_000_000:
        raise ValueError("Upscaled image exceeds safe 40 MP memory ceiling.")

    arr = cv2.cvtColor(np.asarray(pil_img), cv2.COLOR_RGB2BGR)
    if denoise:
        arr = cv2.fastNlMeansDenoisingColored(arr, None, 5, 5, 7, 15)
    upscaled = cv2.resize(arr, (target_w, target_h), interpolation=cv2.INTER_LANCZOS4)

    if restore_contrast:
        lab = cv2.cvtColor(upscaled, cv2.COLOR_BGR2LAB)
        l_ch, a_ch, b_ch = cv2.split(lab)
        clahe = cv2.createCLAHE(clipLimit=1.8, tileGridSize=(8, 8))
        merged = cv2.merge([clahe.apply(l_ch), a_ch, b_ch])
        upscaled = cv2.cvtColor(merged, cv2.COLOR_LAB2BGR)

    blurred = cv2.GaussianBlur(upscaled, (0, 0), 1.2)
    sharpened = cv2.addWeighted(upscaled, 1.35, blurred, -0.35, 0)
    rgb_out = cv2.cvtColor(sharpened, cv2.COLOR_BGR2RGB)
    out_pil = Image.fromarray(rgb_out)
    out_buf = io.BytesIO()
    out_pil.save(out_buf, format="PNG", optimize=True)
    stem = sanitize_filename(filename).rsplit(".", 1)[0]

    return ImageEngineOutput(
        data=out_buf.getvalue(),
        filename=f"{stem}_{factor}x.png",
        mime_type="image/png",
        format="png",
        width=target_w,
        height=target_h,
        original_size=len(image_bytes),
    )


def blur_faces_server(
    image_bytes: bytes,
    filename: str,
    style: str = "pixelate",
    strength: int = 25,
) -> ImageEngineOutput:
    pil_img = _open_pil(image_bytes).convert("RGB")
    bgr = cv2.cvtColor(np.asarray(pil_img), cv2.COLOR_RGB2BGR)
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
    detector = cv2.CascadeClassifier(cascade_path)
    faces = detector.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=5, minSize=(30, 30))

    for (x, y, w, h) in faces:
        roi = bgr[y : y + h, x : x + w]
        if style == "pixelate":
            blocks = max(4, min(20, 24 - strength // 3))
            small = cv2.resize(roi, (blocks, blocks), interpolation=cv2.INTER_LINEAR)
            bgr[y : y + h, x : x + w] = cv2.resize(small, (w, h), interpolation=cv2.INTER_NEAREST)
        else:
            k = max(15, (strength * 2) | 1)
            bgr[y : y + h, x : x + w] = cv2.GaussianBlur(roi, (k, k), 0)

    rgb_out = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    out_buf = io.BytesIO()
    Image.fromarray(rgb_out).save(out_buf, format="PNG", optimize=True)
    stem = sanitize_filename(filename).rsplit(".", 1)[0]

    return ImageEngineOutput(
        data=out_buf.getvalue(),
        filename=f"{stem}_faces_masked.png",
        mime_type="image/png",
        format="png",
        width=pil_img.width,
        height=pil_img.height,
        original_size=len(image_bytes),
        warnings=(["No frontal faces automatically detected; use Image Editor for angled profiles."] if len(faces) == 0 else []),
        metadata={"faces_detected": int(len(faces))},
    )


def gif_studio_server(
    files: list[tuple[str, bytes]],
    mode: str = "create",
    duration_ms: int = 250,
    colors: int = 128,
) -> ImageEngineOutput:
    if not files:
        raise ValueError("Provide at least one image or GIF.")
    first_name, first_bytes = files[0]
    stem = sanitize_filename(first_name).rsplit(".", 1)[0]

    if mode == "extract":
        zip_buf = io.BytesIO()
        frame_count = 0
        with Image.open(io.BytesIO(first_bytes)) as gif, zipfile.ZipFile(zip_buf, "w", zipfile.ZIP_DEFLATED) as zf:
            n_frames = getattr(gif, "n_frames", 1)
            for idx in range(n_frames):
                gif.seek(idx)
                frame_io = io.BytesIO()
                gif.convert("RGBA").save(frame_io, format="PNG")
                zf.writestr(f"{stem}_frame_{str(idx + 1).zfill(3)}.png", frame_io.getvalue())
                frame_count += 1
        return ImageEngineOutput(
            data=zip_buf.getvalue(),
            filename=f"{stem}_frames.zip",
            mime_type="application/zip",
            format="zip",
            width=0,
            height=0,
            original_size=len(first_bytes),
            metadata={"frame_count": frame_count},
        )

    if mode == "optimize":
        frames: list[Image.Image] = []
        durations: list[int] = []
        with Image.open(io.BytesIO(first_bytes)) as gif:
            n_frames = getattr(gif, "n_frames", 1)
            for idx in range(n_frames):
                gif.seek(idx)
                durations.append(int(gif.info.get("duration", duration_ms)))
                q_frame = gif.convert("RGB").quantize(colors=max(16, min(256, colors)), method=Image.Quantize.FASTOCTREE)
                frames.append(q_frame)
        out_buf = io.BytesIO()
        frames[0].save(
            out_buf,
            format="GIF",
            save_all=True,
            append_images=frames[1:],
            duration=durations,
            loop=0,
            optimize=True,
        )
        return ImageEngineOutput(
            data=out_buf.getvalue(),
            filename=f"{stem}_optimized.gif",
            mime_type="image/gif",
            format="gif",
            width=frames[0].width,
            height=frames[0].height,
            original_size=len(first_bytes),
            metadata={"frame_count": len(frames)},
        )

    opened_frames = [_open_pil(b).convert("RGB") for _, b in files]
    target_size = opened_frames[0].size
    quantized = [
        f.resize(target_size, Image.Resampling.LANCZOS).quantize(colors=max(16, min(256, colors)))
        for f in opened_frames
    ]
    out_buf = io.BytesIO()
    quantized[0].save(
        out_buf,
        format="GIF",
        save_all=True,
        append_images=quantized[1:],
        duration=max(40, duration_ms),
        loop=0,
        optimize=True,
    )
    return ImageEngineOutput(
        data=out_buf.getvalue(),
        filename="crownprism-animation.gif",
        mime_type="image/gif",
        format="gif",
        width=target_size[0],
        height=target_size[1],
        original_size=sum(len(b) for _, b in files),
        metadata={"frame_count": len(quantized)},
    )


def _order_quad_points(pts: np.ndarray) -> np.ndarray:
    rect = np.zeros((4, 2), dtype="float32")
    s = pts.sum(axis=1)
    rect[0] = pts[np.argmin(s)]
    rect[2] = pts[np.argmax(s)]
    diff = np.diff(pts, axis=1)
    rect[1] = pts[np.argmin(diff)]
    rect[3] = pts[np.argmax(diff)]
    return rect


def scan_document_image_server(
    image_bytes: bytes,
    filename: str,
    scan_mode: str = "bw",
    auto_crop: bool = True,
) -> ImageEngineOutput:
    pil_img = _open_pil(image_bytes).convert("RGB")
    bgr = cv2.cvtColor(np.asarray(pil_img), cv2.COLOR_RGB2BGR)
    h, w = bgr.shape[:2]

    warped = bgr
    if auto_crop:
        ratio = h / 600.0 if h > 600 else 1.0
        small = cv2.resize(bgr, (int(w / ratio), int(h / ratio)))
        gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
        blur = cv2.GaussianBlur(gray, (5, 5), 0)
        edged = cv2.Canny(blur, 60, 180)
        contours, _ = cv2.findContours(edged, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
        contours = sorted(contours, key=cv2.contourArea, reverse=True)[:5]
        doc_quad = None
        for c in contours:
            peri = cv2.arcLength(c, True)
            approx = cv2.approxPolyDP(c, 0.02 * peri, True)
            if len(approx) == 4 and cv2.contourArea(approx) > (small.shape[0] * small.shape[1] * 0.18):
                doc_quad = approx.reshape(4, 2) * ratio
                break
        if doc_quad is not None:
            rect = _order_quad_points(doc_quad)
            tl, tr, br, bl = rect
            max_w = int(max(np.linalg.norm(br - bl), np.linalg.norm(tr - tl)))
            max_h = int(max(np.linalg.norm(tr - br), np.linalg.norm(tl - bl)))
            if max_w > 100 and max_h > 100:
                dst = np.array([[0, 0], [max_w - 1, 0], [max_w - 1, max_h - 1], [0, max_h - 1]], dtype="float32")
                matrix = cv2.getPerspectiveTransform(rect, dst)
                warped = cv2.warpPerspective(bgr, matrix, (max_w, max_h))

    if scan_mode in ("bw", "receipt"):
        gray = cv2.cvtColor(warped, cv2.COLOR_BGR2GRAY)
        dilated = cv2.dilate(gray, np.ones((7, 7), np.uint8))
        bg = cv2.medianBlur(dilated, 21)
        norm = 255 - cv2.absdiff(gray, bg)
        norm = cv2.normalize(norm, None, alpha=0, beta=255, norm_type=cv2.NORM_MINMAX)
        block_size = 21 if scan_mode == "bw" else 15
        c_val = 11 if scan_mode == "bw" else 8
        scanned = cv2.adaptiveThreshold(norm, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, block_size, c_val)
        out_pil = Image.fromarray(scanned).convert("RGB")
    elif scan_mode == "grayscale":
        gray = cv2.cvtColor(warped, cv2.COLOR_BGR2GRAY)
        clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
        out_pil = Image.fromarray(clahe.apply(gray)).convert("RGB")
    else:
        planes = cv2.split(warped)
        result_planes = []
        for plane in planes:
            dilated = cv2.dilate(plane, np.ones((7, 7), np.uint8))
            bg = cv2.medianBlur(dilated, 21)
            diff = 255 - cv2.absdiff(plane, bg)
            result_planes.append(cv2.normalize(diff, None, alpha=0, beta=255, norm_type=cv2.NORM_MINMAX))
        merged = cv2.merge(result_planes)
        out_pil = Image.fromarray(cv2.cvtColor(merged, cv2.COLOR_BGR2RGB))

    out_buf = io.BytesIO()
    out_pil.save(out_buf, format="JPEG", quality=92, optimize=True)
    stem = sanitize_filename(filename).rsplit(".", 1)[0]
    return ImageEngineOutput(
        data=out_buf.getvalue(),
        filename=f"{stem}_scanned.jpg",
        mime_type="image/jpeg",
        format="jpg",
        width=out_pil.width,
        height=out_pil.height,
        original_size=len(image_bytes),
    )
