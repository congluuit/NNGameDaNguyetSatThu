"""Chụp chuỗi khung một kịch bản của trang thử VFX (sandbox/fxdemo.html) ở 844x390 bằng Chrome headless.

Cách chạy (dev server đang chạy, ví dụ npx vite --port 5196 --strictPort):
    python tools/vfx/capture_fx.py "<tên kịch bản>" <thư mục ra> <giây1,giây2,...> [--cam 11] [--port 5196] [--sheet]

Trang thử nhận shots=<các mốc>, tự chạy sim giả theo bước cố định, dừng ở từng mốc, ghi ảnh canvas (JPEG)
vào thẻ ẩn #shotData. Script đọc DOM bằng --dump-dom (ảnh chụp màn hình headless không có lớp WebGL) rồi
ghi từng khung ra file, --sheet ghép thêm một tấm tổng hợp các khung cạnh nhau.
"""
import argparse
import base64
import io
import os
import re
import subprocess
import unicodedata
import urllib.parse
from pathlib import Path

CHROME = os.environ.get("CHROME", r"C:\Program Files\Google\Chrome\Application\chrome.exe")


def slug(name: str) -> str:
    s = unicodedata.normalize("NFKD", name.replace("đ", "d").replace("Đ", "D")).encode("ascii", "ignore").decode()
    return re.sub(r"[^A-Za-z0-9]+", "_", s).strip("_").lower()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("name")
    ap.add_argument("out")
    ap.add_argument("times")
    ap.add_argument("--cam", default="")
    ap.add_argument("--port", default="5196")
    ap.add_argument("--sheet", action="store_true")
    ap.add_argument("--pre", default="", help="kịch bản chạy trước, cách nhau dấu |")
    ap.add_argument("--hide", default="", help="ẩn lưới theo tên, cách nhau dấu phẩy (soi lỗi)")
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    q = {"ui": "0", "play": a.name, "shots": a.times}
    if a.cam:
        q["cam"] = a.cam
    if a.pre:
        q["pre"] = a.pre
    if a.hide:
        q["hide"] = a.hide
    url = f"http://localhost:{a.port}/sandbox/fxdemo.html?" + urllib.parse.urlencode(q, quote_via=urllib.parse.quote)
    profile = out / ".chrome-profile"
    dom = subprocess.run(
        [CHROME, "--headless=new", "--enable-unsafe-swiftshader", f"--user-data-dir={profile}", "--window-size=860,485", "--hide-scrollbars",
         "--virtual-time-budget=60000", "--dump-dom", url],
        capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=300,
    ).stdout
    m = re.search(r'<textarea id="shotData"[^>]*>(.*?)</textarea>', dom, re.S)
    if not m:
        raise SystemExit("Không thấy #shotData: trang chưa chạy xong hoặc lỗi. Thử tăng --virtual-time-budget.")
    urls = m.group(1).split()
    times = a.times.split(",")
    base = slug(a.name + ("_" + a.pre if a.pre else ""))
    files = []
    for t, u in zip(times, urls):
        raw = base64.b64decode(u.split(",", 1)[1])
        f = out / f"{base}_{t}.jpg"
        f.write_bytes(raw)
        files.append(f)
        print(f)
    if a.sheet and files:
        from PIL import Image

        imgs = [Image.open(io.BytesIO(f.read_bytes())) for f in files]
        w, h = imgs[0].size
        cols = 2 if len(imgs) > 1 else 1
        rows = (len(imgs) + cols - 1) // cols
        sheet = Image.new("RGB", (w * cols, h * rows))
        for i, im in enumerate(imgs):
            sheet.paste(im, ((i % cols) * w, (i // cols) * h))
        sf = out / f"{base}_sheet.jpg"
        sheet.save(sf, quality=88)
        print(sf)


if __name__ == "__main__":
    main()
