"""
Tách ảnh rương GPT image (nền xanh lá phông) thành hai ảnh trong suốt cho màn Rương (src/ui/camp/chest/art.ts).

    python tools/ui/process_chest_art.py <ảnh gốc chest_sheet.png> [thư mục ra, mặc định public/assets/ui]

Ảnh gốc: một tấm ngang, nửa trái là rương đóng, nửa phải là CÙNG cái rương đã mở nắp, nền xanh lá #00FF00 phẳng.
Ra:
    chest_closed.webp, chest_open.webp  cùng cỡ khung, RGBA. Hai rương đặt theo cùng một mốc (đáy chân rương ở
    cùng độ cao, tâm thân rương ở giữa khung), nên đổi ảnh đóng sang mở tại chỗ không bị nhảy hình.

Tách nền: alpha theo độ "lấn xanh" (G trừ max(R, B)), chỉ tính vùng nối với mép ảnh để không đục lỗ bên trong.
Khử ám xanh ở mép (kẹp G về max(R, B)) để viền mực không lộ viền xanh trên nền tối.
Cần Python 3.10+, Pillow (có WebP), numpy, scipy.
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

# Ngưỡng lấn xanh: dưới T0 là đặc, trên T1 là nền.
T0, T1 = 38.0, 150.0
OUT_W = 512
QUALITY = 86


def key_green(rgb: np.ndarray) -> np.ndarray:
    """RGB (h, w, 3) uint8 -> RGBA float, nền xanh trong suốt, mép đã khử ám xanh."""
    f = rgb.astype(np.float32)
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    spill = g - np.maximum(r, b)
    a = 1.0 - np.clip((spill - T0) / (T1 - T0), 0.0, 1.0)
    # Chỉ vùng xanh nối với mép là nền (bên trong rương không có xanh, nhưng giữ cho chắc).
    bgish = spill > T0
    lab, _ = ndimage.label(bgish)
    border = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
    reach = np.isin(lab, border[border > 0])
    a = np.where(reach, a, 1.0)
    # Bỏ vụn: vùng đặc nhỏ không nối với thân rương.
    solid = a > 0.5
    lab2, n2 = ndimage.label(solid)
    if n2 > 1:
        sizes = ndimage.sum(solid, lab2, range(1, n2 + 1))
        keep = 1 + int(np.argmax(sizes))
        small = solid & (lab2 != keep)
        for i, s in enumerate(sizes, start=1):
            if i != keep and s > 400:
                small &= lab2 != i
        a = np.where(small, 0.0, a)
    # Khử ám xanh.
    g2 = np.minimum(g, np.maximum(r, b) + 6)
    out = np.dstack([r, g2, b, a * 255.0])
    return out


def bbox(alpha: np.ndarray, thr: float = 24) -> tuple[int, int, int, int]:
    ys, xs = np.nonzero(alpha > thr)
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def body_center_x(alpha: np.ndarray, y0: int, y1: int) -> float:
    """Tâm ngang của thân rương: lấy trung điểm phần đặc ở dải 30% dưới cùng (chân và thân, không có nắp)."""
    band = alpha[int(y1 - (y1 - y0) * 0.3) : y1] > 128
    xs = np.nonzero(band.any(axis=0))[0]
    return (xs.min() + xs.max() + 1) / 2


def main() -> None:
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    src = Path(sys.argv[1])
    out_dir = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("public/assets/ui")
    img = np.asarray(Image.open(src).convert("RGB"))
    h, w, _ = img.shape
    halves = {"closed": img[:, : w // 2], "open": img[:, w // 2 :]}
    keyed = {k: key_green(v) for k, v in halves.items()}
    boxes = {k: bbox(v[..., 3]) for k, v in keyed.items()}
    centers = {k: body_center_x(keyed[k][..., 3], boxes[k][1], boxes[k][3]) for k in keyed}

    # Khung chung: đủ chỗ cho rương mở (cao hơn vì nắp dựng), đáy và tâm thân trùng nhau.
    margin = 14
    half_w = max(max(centers[k] - boxes[k][0], boxes[k][2] - centers[k]) for k in keyed) + margin
    top = max(boxes[k][3] - boxes[k][1] for k in keyed) + margin
    fw, fh = int(round(half_w * 2)), int(round(top + margin))
    scale = OUT_W / fw
    ow, oh = OUT_W, int(round(fh * scale))
    out_dir.mkdir(parents=True, exist_ok=True)
    for k, rgba in keyed.items():
        x0, y0, x1, y1 = boxes[k]
        frame = np.zeros((fh, fw, 4), np.float32)
        dx = int(round(half_w - centers[k]))
        dy = int(round(fh - margin - y1))
        crop = rgba[y0:y1, x0:x1]
        frame[dy + y0 : dy + y1, dx + x0 : dx + x1] = crop
        im = Image.fromarray(np.clip(frame, 0, 255).astype(np.uint8), "RGBA")
        # Thu nhỏ trên kênh nhân alpha để mép không ám màu nền.
        im = im.convert("RGBa").resize((ow, oh), Image.LANCZOS).convert("RGBA")
        path = out_dir / f"chest_{k}.webp"
        im.save(path, "WEBP", quality=QUALITY, method=6)
        print(f"{path}  {ow}x{oh}  {path.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
