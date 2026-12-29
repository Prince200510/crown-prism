from __future__ import annotations

import io
from dataclasses import dataclass, field
from typing import Any

import pikepdf
from PIL import Image, ImageOps

from engines.security.validation import sanitize_filename

try:
    import pillow_heif
    pillow_heif.register_heif_opener()
except Exception:
    pass


@dataclass
class CompressionOutput:
    data: bytes
    filename: str
    mime_type: str
    original_size: int
    compressed_size: int
    saved_percent: float
    width: int | None = None
    height: int | None = None
    quality_applied: int | None = None
    warnings: list[str] = field(default_factory=list)
    constraint_message: str | None = None
    metadata: dict[str, Any] = field(default_factory=dict)


def _save_pil_candidate(img: Image.Image, fmt: str, quality: int, bg_hex: str) -> bytes:
    buf = io.BytesIO()
    fmt_lower = fmt.lower()
    if fmt_lower in ("jpg", "jpeg"):
        work = img
        if work.mode in ("RGBA", "LA", "P"):
            bg = Image.new("RGB", work.size, bg_hex)
            rgba = work.convert("RGBA")
            bg.paste(rgba, mask=rgba.split()[3])
            work = bg
        elif work.mode != "RGB":
            work = work.convert("RGB")
        work.save(buf, format="JPEG", quality=quality, optimize=True, progressive=True)
    elif fmt_lower == "webp":
        work = img if img.mode in ("RGB", "RGBA") else img.convert("RGBA")
        work.save(buf, format="WEBP", quality=quality, method=4)
    elif fmt_lower == "png":
        work = img
        if quality < 85:
            colors = max(16, min(256, int(quality * 2.8)))
            work = work.convert("RGBA").quantize(colors=colors, method=Image.Quantize.FASTOCTREE)
        work.save(buf, format="PNG", optimize=True, compress_level=9)
    else:
        raise ValueError(f"Unsupported compression target format '{fmt}'.")
    return buf.getvalue()


def compress_image_to_target(
    image_bytes: bytes,
    filename: str,
    target_max_bytes: int,
    target_min_bytes: int = 0,
    output_format: str = "jpg",
    allow_resize: bool = True,
    background_color: str = "#FFFFFF",
) -> CompressionOutput:
    if target_max_bytes < 1024:
        raise ValueError("Target size must be at least 1 KB.")

    stem = sanitize_filename(filename).rsplit(".", 1)[0]
    original_size = len(image_bytes)
    with Image.open(io.BytesIO(image_bytes)) as opened:
        base_img = ImageOps.exif_transpose(opened).copy()

    orig_w, orig_h = base_img.size
    scales = [1.0, 0.85, 0.72, 0.6, 0.48, 0.36, 0.25, 0.18, 0.12] if allow_resize else [1.0]
    best_data: bytes | None = None
    best_quality = 92
    best_size = (orig_w, orig_h)
    warnings: list[str] = []

    for scale in scales:
        w = max(16, int(round(orig_w * scale)))
        h = max(16, int(round(orig_h * scale)))
        work = base_img if scale == 1.0 else base_img.resize((w, h), Image.Resampling.LANCZOS)

        low = 10
        high = 95
        scale_best: tuple[bytes, int] | None = None
        for _ in range(8):
            mid = (low + high) // 2
            candidate = _save_pil_candidate(work, output_format, mid, background_color)
            if len(candidate) <= target_max_bytes:
                scale_best = (candidate, mid)
                low = mid + 1
            else:
                high = mid - 1
            if low > high:
                break

        if scale_best is not None:
            best_data, best_quality = scale_best
            best_size = (w, h)
            break

        fallback = _save_pil_candidate(work, output_format, 10, background_color)
        best_data = fallback
        best_quality = 10
        best_size = (w, h)

    assert best_data is not None
    compressed_size = len(best_data)
    constraint_message: str | None = None

    if compressed_size > target_max_bytes:
        constraint_message = (
            f"Smallest valid {output_format.upper()} at {best_size[0]}x{best_size[1]} is "
            f"{compressed_size / 1024:.1f} KB, above the {target_max_bytes / 1024:.1f} KB limit. "
            "Enable dimension downscaling, switch to JPEG/WebP, or increase the target limit."
        )
        warnings.append(constraint_message)
    if target_min_bytes > 0 and compressed_size < target_min_bytes:
        warnings.append(
            f"Output size ({compressed_size / 1024:.1f} KB) is below requested minimum "
            f"({target_min_bytes / 1024:.1f} KB). Increase dimensions or target range."
        )

    mime_map = {"jpg": "image/jpeg", "jpeg": "image/jpeg", "webp": "image/webp", "png": "image/png"}
    ext = "jpg" if output_format.lower() == "jpeg" else output_format.lower()
    saved_pct = round(((original_size - compressed_size) / max(1, original_size)) * 100.0, 2)

    return CompressionOutput(
        data=best_data,
        filename=f"{stem}_compressed.{ext}",
        mime_type=mime_map.get(ext, "application/octet-stream"),
        original_size=original_size,
        compressed_size=compressed_size,
        saved_percent=saved_pct,
        width=best_size[0],
        height=best_size[1],
        quality_applied=best_quality,
        warnings=warnings,
        constraint_message=constraint_message,
        metadata={
            "original_width": orig_w,
            "original_height": orig_h,
            "final_width": best_size[0],
            "final_height": best_size[1],
            "target_met": compressed_size <= target_max_bytes,
        },
    )


def _optimize_pdf_pass(
    pdf_bytes: bytes,
    max_image_dim: int | None,
    jpeg_quality: int,
    grayscale: bool,
    strip_metadata: bool,
    linearize: bool,
) -> bytes:
    with pikepdf.open(io.BytesIO(pdf_bytes)) as pdf:
        if strip_metadata:
            for key in list(pdf.docinfo.keys()):
                del pdf.docinfo[key]
            if "/Metadata" in pdf.Root:
                del pdf.Root["/Metadata"]

        if max_image_dim is not None or grayscale:
            processed_objgen: set[tuple[int, int]] = set()
            for page in pdf.pages:
                for img_key, raw_obj in list(page.get_images().items()):
                    objgen = raw_obj.objgen
                    if objgen != (0, 0) and objgen in processed_objgen:
                        continue
                    processed_objgen.add(objgen)
                    try:
                        pdf_img = pikepdf.PdfImage(raw_obj)
                        if pdf_img.image_mask or "/SMask" in raw_obj:
                            continue
                        pil_img = pdf_img.as_pil_image()
                        if grayscale:
                            pil_img = pil_img.convert("L")
                        elif pil_img.mode not in ("RGB", "L"):
                            pil_img = pil_img.convert("RGB")
                        if max_image_dim is not None and max(pil_img.size) > max_image_dim:
                            pil_img.thumbnail((max_image_dim, max_image_dim), Image.Resampling.LANCZOS)
                        encoded = io.BytesIO()
                        pil_img.save(encoded, format="JPEG", quality=jpeg_quality, optimize=True)
                        new_bytes = encoded.getvalue()
                        if len(new_bytes) < len(raw_obj.read_raw_bytes()) or grayscale:
                            raw_obj.write(new_bytes, filter=pikepdf.Name("/DCTDecode"))
                            raw_obj["/Width"] = pil_img.width
                            raw_obj["/Height"] = pil_img.height
                            raw_obj["/ColorSpace"] = (
                                pikepdf.Name("/DeviceGray")
                                if pil_img.mode == "L"
                                else pikepdf.Name("/DeviceRGB")
                            )
                            raw_obj["/BitsPerComponent"] = 8
                    except Exception:
                        continue

        pdf.remove_unreferenced_resources()
        out = io.BytesIO()
        pdf.save(
            out,
            linearize=linearize,
            object_stream_mode=pikepdf.ObjectStreamMode.generate,
            recompress_flate=True,
        )
        return out.getvalue()


def compress_pdf_adaptive(
    pdf_bytes: bytes,
    filename: str,
    preset: str = "balanced",
    target_max_bytes: int = 0,
    image_dpi: int = 150,
    jpeg_quality: int = 75,
    grayscale: bool = False,
    strip_metadata: bool = True,
    linearize: bool = True,
) -> CompressionOutput:
    stem = sanitize_filename(filename).rsplit(".", 1)[0]
    original_size = len(pdf_bytes)
    warnings: list[str] = []

    if target_max_bytes > 0:
        stages: list[tuple[int | None, int, bool]] = [
            (None, 90, grayscale),
            (1600, 80, grayscale),
            (1200, 68, grayscale),
            (960, 55, grayscale),
            (720, 42, True),
            (540, 30, True),
        ]
        best_bytes = pdf_bytes
        applied_quality = 90
        for dim_cap, q, gray in stages:
            candidate = _optimize_pdf_pass(pdf_bytes, dim_cap, q, gray, strip_metadata, linearize)
            if len(candidate) < len(best_bytes):
                best_bytes = candidate
                applied_quality = q
            if len(best_bytes) <= target_max_bytes:
                break
        constraint_msg: str | None = None
        if len(best_bytes) > target_max_bytes:
            constraint_msg = (
                f"Smallest non-destructive PDF size achieved is {len(best_bytes) / 1024:.1f} KB "
                f"(requested <= {target_max_bytes / 1024:.1f} KB). Vector content and fonts were preserved; "
                "split the document into parts or raise the target limit."
            )
            warnings.append(constraint_msg)
        saved_pct = round(((original_size - len(best_bytes)) / max(1, original_size)) * 100.0, 2)
        return CompressionOutput(
            data=best_bytes,
            filename=f"{stem}_compressed.pdf",
            mime_type="application/pdf",
            original_size=original_size,
            compressed_size=len(best_bytes),
            saved_percent=saved_pct,
            quality_applied=applied_quality,
            warnings=warnings,
            constraint_message=constraint_msg,
            metadata={"target_met": len(best_bytes) <= target_max_bytes, "linearized": linearize},
        )

    if preset == "lossless":
        max_dim = None
        quality = 95
    elif preset == "strong":
        max_dim = 900
        quality = 55
    elif preset == "custom":
        max_dim = max(300, int(image_dpi * 8.5))
        quality = max(20, min(95, jpeg_quality))
    else:
        max_dim = 1400
        quality = 75

    out_bytes = _optimize_pdf_pass(pdf_bytes, max_dim, quality, grayscale, strip_metadata, linearize)
    if len(out_bytes) >= original_size and preset == "lossless":
        warnings.append("PDF streams were already tightly compressed; structural optimization yielded minimal byte reduction.")

    saved_pct = round(((original_size - len(out_bytes)) / max(1, original_size)) * 100.0, 2)
    return CompressionOutput(
        data=out_bytes,
        filename=f"{stem}_compressed.pdf",
        mime_type="application/pdf",
        original_size=original_size,
        compressed_size=len(out_bytes),
        saved_percent=saved_pct,
        quality_applied=quality,
        warnings=warnings,
        metadata={"preset": preset, "linearized": linearize},
    )
