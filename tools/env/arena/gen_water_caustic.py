"""Sinh ảnh xám vân sáng đáy nước lặp liền (tileable) cho vật liệu nước của phòng đấu.

Theo pipeline VFX của dự án: chỉ là ảnh đen trắng, màu tô lúc chạy bằng dải màu trong shader
(src/render/arena/envShaders.ts). Vân là mạng lưới sáng của nhiễu Worley (F2 - F1) trên lưới tuần hoàn,
nên mép trái phải, trên dưới khớp nhau.

    python tools/env/arena/gen_water_caustic.py [--out public/assets/env/arena/water_caustic.png] [--size 512]
"""
import argparse
import os

import numpy as np
from PIL import Image, ImageFilter


def worley_edges(size: int, cells: int, rng: np.random.Generator) -> np.ndarray:
    # Mỗi ô lưới một điểm hạt; khoảng cách tính có quấn mép để ảnh lặp liền.
    pts = (np.stack(np.meshgrid(np.arange(cells), np.arange(cells), indexing="ij"), -1) + rng.random((cells, cells, 2))) / cells
    pts = pts.reshape(-1, 2)
    ys, xs = np.mgrid[0:size, 0:size] / size
    f1 = np.full((size, size), 9.0)
    f2 = np.full((size, size), 9.0)
    for px, py in pts:
        dx = np.abs(xs - px)
        dy = np.abs(ys - py)
        dx = np.minimum(dx, 1 - dx)
        dy = np.minimum(dy, 1 - dy)
        d = np.sqrt(dx * dx + dy * dy)
        f2 = np.where(d < f1, f1, np.minimum(f2, d))
        f1 = np.minimum(f1, d)
    e = (f2 - f1) * cells
    return np.clip(1.0 - e / 0.32, 0, 1) ** 2.2


def main() -> None:
    ap = argparse.ArgumentParser()
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
    ap.add_argument("--out", default=os.path.join(root, "public", "assets", "env", "arena", "water_caustic.png"))
    ap.add_argument("--size", type=int, default=512)
    a = ap.parse_args()
    rng = np.random.default_rng(20261116)
    big = worley_edges(a.size, 6, rng)
    small = worley_edges(a.size, 11, rng)
    v = np.clip(big * 0.75 + small * 0.4, 0, 1)
    img = Image.fromarray((v * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    img.save(a.out, optimize=True)
    print("ghi", a.out, os.path.getsize(a.out), "byte")


if __name__ == "__main__":
    main()
