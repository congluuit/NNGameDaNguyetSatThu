"""Xử lý ảnh lửa, khói do GPT image tạo thành texture xám cho src/render/fx (lửa trại, đuốc, cổng, sương).

Cách chạy (Python 3.10+, cần Pillow và numpy):
    python tools/vfx/process_env_fire.py <thư mục ảnh gốc> [thư mục ra, mặc định public/assets/vfx]

Thư mục ảnh gốc cần có:
    flame_flipbook.png  lưới 4x4 khung ngọn lửa trắng trên nền đen
    flame_strip.png     dải lưỡi lửa lặp được (cuộn UV)
    smoke_tile.png      khói lặp được (nhiễu méo UV, cột khói, sương)

Các bước: đưa về xám, cắt mức đen, giãn mức. Flipbook: tách từng ô theo lưới, căn lại mọi ngọn lửa
(giữa theo trọng tâm độ sáng, đáy về cùng một hàng, cùng tỉ lệ), làm tối mép ô để không bao giờ lộ ô
vuông. Ảnh lặp: làm liền mép bằng cách trộn với bản dời nửa ảnh ở dải sát mép. Đổi cỡ về lũy thừa của 2.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

GRID = 4
CELL_OUT = 256
BLACK_CUT = 10.0


def gray(path: Path) -> np.ndarray:
    a = np.asarray(Image.open(path).convert("L")).astype(np.float32)
    a = np.clip((a - BLACK_CUT) / (255.0 - BLACK_CUT), 0.0, 1.0)
    return a


def save(a: np.ndarray, path: Path, size: int) -> None:
    img = Image.fromarray(np.clip(a * 255.0 + 0.5, 0, 255).astype(np.uint8))
    if img.size != (size, size):
        img = img.resize((size, size), Image.LANCZOS)
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, optimize=True)
    print(f"ghi {path} {size}x{size}")


def flipbook(src: np.ndarray) -> np.ndarray:
    h, w = src.shape
    ch, cw = h / GRID, w / GRID
    cells = []
    for r in range(GRID):
        for c in range(GRID):
            cell = src[int(r * ch):int((r + 1) * ch), int(c * cw):int((c + 1) * cw)]
            # Bỏ dải sát mép ô gốc (ảnh GPT đôi khi lấn qua ô bên).
            m = max(2, int(min(cell.shape) * 0.02))
            cell = cell.copy()
            cell[:m, :] = 0
            cell[-m:, :] = 0
            cell[:, :m] = 0
            cell[:, -m:] = 0
            cells.append(cell)
    # Hộp bao, trọng tâm ngang và đáy của từng ngọn lửa.
    info = []
    for cell in cells:
        mask = cell > 0.06
        ys, xs = np.nonzero(mask)
        if len(ys) == 0:
            info.append(None)
            continue
        wts = cell[ys, xs]
        cx = float((xs * wts).sum() / wts.sum())
        info.append((int(ys.min()), int(ys.max()), cx))
    tallest = max(i[1] - i[0] for i in info if i)
    # Cùng một tỉ lệ cho mọi ô: ngọn cao nhất chiếm 88% chiều cao ô ra.
    scale = CELL_OUT * 0.88 / tallest
    out = np.zeros((CELL_OUT * GRID, CELL_OUT * GRID), np.float32)
    base_row = CELL_OUT * 0.965
    yy, xx = np.mgrid[0:CELL_OUT, 0:CELL_OUT].astype(np.float32)
    edge = np.minimum.reduce([xx, yy, CELL_OUT - 1 - xx, CELL_OUT - 1 - yy]) / (CELL_OUT * 0.05)
    feather = np.clip(edge, 0, 1) ** 2
    for i, cell in enumerate(cells):
        if not info[i]:
            continue
        top, bottom, cx = info[i]
        img = Image.fromarray((cell * 255).astype(np.uint8))
        nw, nh = max(1, round(cell.shape[1] * scale)), max(1, round(cell.shape[0] * scale))
        img = img.resize((nw, nh), Image.LANCZOS)
        canvas = Image.new("L", (CELL_OUT, CELL_OUT), 0)
        ox = round(CELL_OUT / 2 - cx * scale)
        oy = round(base_row - bottom * scale)
        canvas.paste(img, (ox, oy))
        a = np.asarray(canvas).astype(np.float32) / 255.0 * feather
        r, c = divmod(i, GRID)
        out[r * CELL_OUT:(r + 1) * CELL_OUT, c * CELL_OUT:(c + 1) * CELL_OUT] = a
    return out


def seamless(a: np.ndarray) -> np.ndarray:
    """Làm liền mép: ở dải sát mép lấy bản dời nửa ảnh (liền qua mép), giữa ảnh giữ bản gốc."""
    for axis in (0, 1):
        n = a.shape[axis]
        rolled = np.roll(a, n // 2, axis=axis)
        d = np.minimum(np.arange(n), n - 1 - np.arange(n)) / n
        wgt = np.clip((0.18 - d) / 0.12, 0, 1)
        wgt = wgt * wgt * (3 - 2 * wgt)
        shape = [1, 1]
        shape[axis] = n
        wgt = wgt.reshape(shape)
        a = a * (1 - wgt) + rolled * wgt
    return a


def main() -> None:
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)
    src = Path(sys.argv[1])
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).resolve().parents[2] / "public" / "assets" / "vfx"
    save(flipbook(gray(src / "flame_flipbook.png")), out / "env_flame_flipbook.png", CELL_OUT * GRID)
    save(seamless(gray(src / "flame_strip.png")), out / "env_flame_strip.png", 512)
    save(seamless(gray(src / "smoke_tile.png")), out / "env_smoke.png", 512)


if __name__ == "__main__":
    main()
