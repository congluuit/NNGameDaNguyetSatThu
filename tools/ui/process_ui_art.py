"""
Biến ảnh GPT image thành tấm ảnh dùng trong màn Trang bị và màn Nguyệt Ấn (src/ui/camp/art.ts).

    python tools/ui/process_ui_art.py <thư mục ảnh gốc> [thư mục ra, mặc định public/assets/ui]

Ảnh gốc (đặt đúng tên):
    equip_sheet.png   lưới 6 cột x 3 hàng, nền trắng tuyệt đối, đồ vẽ màu viền mực đen.
                      Cột theo EQUIP_SLOTS (weapon, helm, armor, gloves, boots, charm), hàng là món thứ 1, 2, 3.
    sigil_glyphs.png  lưới 6 x 3, ký hiệu trắng trên nền đen, đọc theo hàng (thứ tự trong art.ts).
    sigil_board.png   vòng ấn tròn trắng trên nền đen.
    hero_ink.png      Dạ Liêm nét mực trắng trên nền đen, đứng thẳng.

Ra:
    equip_icons.webp  960x480, ô 160, RGBA. Nền trắng tách theo vùng nối với mép ô, lỗ trắng lớn kín bên trong
                      (lỗ đồng xu) cũng tách. Mép viền mực tách màu khỏi nền trắng để không lộ viền sáng.
    sigil_glyphs.webp 768x384, ô 128, trắng có alpha = độ sáng (dùng làm mask-image, tô màu bằng CSS).
    sigil_board.webp  800x800, như trên.
    hero_ink.webp     cao 720, như trên.

Cần Python 3.10+, Pillow (có WebP), numpy, scipy.
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

COLS, ROWS = 6, 3


def cells(w: int, h: int):
    cw, ch = w / COLS, h / ROWS
    for r in range(ROWS):
        for c in range(COLS):
            yield r, c, int(round(c * cw)), int(round(r * ch)), int(round((c + 1) * cw)), int(round((r + 1) * ch))


def fit(img: Image.Image, box: int, side: int) -> Image.Image:
    """Đặt img (RGBA, đã cắt sát) vào ô vuông box, cạnh dài nhất bằng side, căn giữa."""
    w, h = img.size
    s = side / max(w, h)
    nw, nh = max(1, round(w * s)), max(1, round(h * s))
    small = img.convert("RGBa").resize((nw, nh), Image.LANCZOS).convert("RGBA")
    out = Image.new("RGBA", (box, box), (0, 0, 0, 0))
    out.paste(small, ((box - nw) // 2, (box - nh) // 2))
    return out


def crop_alpha(rgba: np.ndarray, thr: int = 8) -> np.ndarray:
    ys, xs = np.nonzero(rgba[..., 3] > thr)
    if len(xs) == 0:
        return rgba
    return rgba[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1]


# ---------------- Trang bị: nền trắng, đồ màu ----------------

def cut_white(cell: np.ndarray) -> np.ndarray:
    rgb = cell.astype(np.float32)
    mn, mx = rgb.min(axis=2), rgb.max(axis=2)
    near_white = (mn > 226) & (mx - mn < 22)
    # Nền: vùng gần trắng nối với mép ô.
    lab, n = ndimage.label(near_white)
    border = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
    bg = np.isin(lab, border[border > 0])
    # Lỗ trắng tinh lớn kín bên trong (lỗ vuông đồng xu) cũng là nền.
    strict = (mn > 238) & (mx - mn < 14) & ~bg
    lab2, n2 = ndimage.label(strict)
    if n2:
        sizes = ndimage.sum(strict, lab2, range(1, n2 + 1))
        for i, s in enumerate(sizes, start=1):
            if s > 220:
                bg |= lab2 == i
    fg = ~bg
    # Bỏ vụn nhỏ.
    lab3, n3 = ndimage.label(fg)
    if n3:
        sizes = ndimage.sum(fg, lab3, range(1, n3 + 1))
        keep = np.isin(lab3, [i + 1 for i, s in enumerate(sizes) if s >= 120])
        fg &= keep
    alpha = fg.astype(np.float32)
    # Dải mép 2px: ước alpha từ độ tối (trộn giữa viền mực và nền trắng), tách màu khỏi nền trắng.
    dist = ndimage.distance_transform_edt(fg)
    band = fg & (dist <= 2.0)
    lum = rgb @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    ink = 22.0
    a = np.clip((255.0 - lum) / (255.0 - ink), 0.0, 1.0)
    alpha[band] = a[band]
    out = rgb.copy()
    safe = np.maximum(alpha, 1e-3)[..., None]
    unmixed = (rgb - (1.0 - alpha[..., None]) * 255.0) / safe
    out[band] = np.clip(unmixed[band], 0, 255)
    rgba = np.dstack([out, alpha * 255.0]).astype(np.uint8)
    rgba[alpha <= 0.02] = 0
    return rgba


def equip(src: Path, dst: Path) -> None:
    im = np.asarray(Image.open(src).convert("RGB"))
    h, w = im.shape[:2]
    box, side = 160, 150
    atlas = Image.new("RGBA", (COLS * box, ROWS * box), (0, 0, 0, 0))
    for r, c, x0, y0, x1, y1 in cells(w, h):
        cell = im[y0:y1, x0:x1].copy()
        cell[:3], cell[-3:], cell[:, :3], cell[:, -3:] = 255, 255, 255, 255
        rgba = crop_alpha(cut_white(cell))
        atlas.paste(fit(Image.fromarray(rgba, "RGBA"), box, side), (c * box, r * box))
    atlas.save(dst / "equip_icons.webp", "WEBP", quality=90, alpha_quality=100, method=6)


# ---------------- Mask trắng trên nền đen ----------------

def to_mask(gray: np.ndarray, cut: float = 14.0) -> np.ndarray:
    g = gray.astype(np.float32)
    lit = g > cut
    if not lit.any():
        return np.zeros(g.shape, np.uint8)
    hi = float(np.percentile(g[lit], 99.5))
    g = np.clip((g - cut) / max(1.0, hi - cut), 0.0, 1.0)
    return (g * 255).astype(np.uint8)


def white_rgba(mask: np.ndarray) -> np.ndarray:
    h, w = mask.shape
    out = np.full((h, w, 4), 255, np.uint8)
    out[..., 3] = mask
    return out


def glyphs(src: Path, dst: Path) -> None:
    g = np.asarray(Image.open(src).convert("L"))
    h, w = g.shape
    box, side = 128, 112
    atlas = Image.new("RGBA", (COLS * box, ROWS * box), (255, 255, 255, 0))
    for r, c, x0, y0, x1, y1 in cells(w, h):
        cell = g[y0:y1, x0:x1].copy()
        cell[:4], cell[-4:], cell[:, :4], cell[:, -4:] = 0, 0, 0, 0
        rgba = crop_alpha(white_rgba(to_mask(cell)), 24)
        atlas.paste(fit(Image.fromarray(rgba, "RGBA"), box, side), (c * box, r * box))
    atlas.save(dst / "sigil_glyphs.webp", "WEBP", quality=92, alpha_quality=100, method=6)


def single(src: Path, dst: Path, name: str, size: tuple[int, int], pad: float = 0.0) -> None:
    g = np.asarray(Image.open(src).convert("L"))
    rgba = crop_alpha(white_rgba(to_mask(g, 16)), 20)
    img = Image.fromarray(rgba, "RGBA").convert("RGBa")
    tw, th = size
    iw, ih = img.size
    s = min(tw * (1 - pad) / iw, th * (1 - pad) / ih)
    nw, nh = round(iw * s), round(ih * s)
    img = img.resize((nw, nh), Image.LANCZOS).convert("RGBA")
    out = Image.new("RGBA", size, (255, 255, 255, 0))
    out.paste(img, ((tw - nw) // 2, (th - nh) // 2))
    out.save(dst / name, "WEBP", quality=88, alpha_quality=90, method=6)


def main() -> None:
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)
    src = Path(sys.argv[1])
    dst = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).resolve().parents[2] / "public" / "assets" / "ui"
    dst.mkdir(parents=True, exist_ok=True)
    jobs = [
        ("equip_sheet.png", lambda p: equip(p, dst)),
        ("sigil_glyphs.png", lambda p: glyphs(p, dst)),
        ("sigil_board.png", lambda p: single(p, dst, "sigil_board.webp", (800, 800))),
        ("hero_ink.png", lambda p: single(p, dst, "hero_ink.webp", (480, 720))),
    ]
    for name, fn in jobs:
        p = src / name
        if p.exists():
            fn(p)
            print("ok", name)
        else:
            print("bỏ qua (không có)", name)


if __name__ == "__main__":
    main()
