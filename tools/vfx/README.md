# tools/vfx

## process_env_fire.py

Biến ảnh lửa, khói do GPT image tạo thành texture xám cho lửa và khói môi trường (`src/render/fx/fireKit.ts`:
lửa trại, đuốc trên cột, lòng cổng, cột khói, sương ở trại).

Chạy lại:

```
python tools/vfx/process_env_fire.py <thư mục ảnh gốc>
```

Cần Python 3.10+, Pillow, numpy. Thư mục ra mặc định là `public/assets/vfx`.

Ảnh gốc (đặt tên đúng như dưới, nền đen tuyệt đối, ngọn lửa hoặc khói trắng xám):

| File gốc | Ra | Việc |
|---|---|---|
| `flame_flipbook.png` | `env_flame_flipbook.png` 1024x1024 | Lưới 4x4 khung ngọn lửa. Tách ô, căn lại từng ngọn (giữa theo trọng tâm, đáy cùng một hàng, cùng tỉ lệ), mép ô tối để không lộ ô vuông |
| `flame_strip.png` | `env_flame_strip.png` 512x512 | Lưỡi lửa lặp, cuộn UV. Làm liền mép |
| `smoke_tile.png` | `env_smoke.png` 512x512 | Khói lặp: nhiễu méo UV cho lửa, cột khói, sương. Làm liền mép |

Mọi ảnh đều đưa về xám, cắt mức đen (dưới 10/255 thành 0) rồi giãn mức. Màu tô lúc chạy bằng dải màu ba
điểm trong shader (`src/render/fx/fireShaders.ts`), bảng màu ở `FIRE_PALETTES`.

Lời nhắc dùng để tạo ảnh gốc ghi trong `docs/ASSET_CREDITS.md`.

## process_hazard_fx.py

Biến ảnh GPT image (đen trắng trên nền đen) thành năm trang xám 1024x1024 (lưới 4x4, ô 256) cho bẫy, đạn,
nhân vật Phase 4 (`src/vfx/rampSprites.ts`, `src/vfx/hazardKinds.ts`, `src/vfx/projectileFx.ts`).

```
python tools/vfx/process_hazard_fx.py <thư mục ảnh gốc> [thư mục ra, mặc định public/assets/vfx]
```

Cần Python 3.10+, Pillow (có WebP), numpy.

| File gốc | Ra | Việc |
|---|---|---|
| `burst.png` | `fx_burst.webp` | Flipbook 16 khung vụ nổ cuộn mây. Căn trọng tâm vào giữa ô, chung một tỉ lệ |
| `smoke.png` | `fx_smoke.webp` | Flipbook 16 khung cụm khói, bụi. Căn như trên |
| `splash.png` | `fx_splash.webp` | Flipbook cột nước dựng rồi đổ. Đáy hình về sát mép dưới ô (neo đất) |
| `crystal.png` | `fx_crystal.webp` | Flipbook cụm gai tinh thể trồi rồi vỡ. Neo đáy như trên |
| `weapons.png`, `debris.png`, `singles.png` (mỗi ảnh lưới 2x2) | `fx_props.webp` | 12 ô rời theo `PROP`: mảnh tinh thể, lao, dao (xoay mũi về bên phải), túi bào tử, đá, đá vụn, thịt nhầy, giọt nước, bóng sát thủ, vết nứt, cầu nước, vệt chém |

Các bước: về xám, cắt mức đen (dưới 12/255), giãn mức, xóa dải sát mép ô gốc, căn khung, làm tối mép ô (mipmap
không lấn ô bên), xuất WebP xám chất lượng 88. Năm tấm tổng cộng khoảng 335 KB, tấm lớn nhất khoảng 100 KB.

Màu tô lúc chạy bằng dải ba điểm trong `RAMP_FRAGMENT` (`src/vfx/shaders.ts`), bảng màu ở `src/vfx/palettes.ts`.
Lời nhắc dùng để tạo ảnh gốc ghi ở `docs/ASSET_CREDITS.md`.

## capture_fx.py

Chụp chuỗi khung một kịch bản của trang thử `sandbox/fxdemo.html` ở 844x390 bằng Chrome headless, để tự xem lại hiệu ứng.

```
npx vite --port 5196 --strictPort
python tools/vfx/capture_fx.py "Bẫy cột nước (tide)" <thư mục ra> 0.7,1.2,1.5,1.9 --cam 11 --sheet
```

Trang thử nhận `shots=<các mốc giây>`: chạy sim giả theo bước cố định, dừng ở từng mốc, ghi ảnh canvas vào thẻ
ẩn `#shotData`; script đọc DOM (`--dump-dom`, vì ảnh chụp màn hình headless không có lớp WebGL) rồi ghi từng
khung ra JPEG. Tùy chọn: `--cam <mét>` kéo camera lại gần, `--pre "<kịch bản>"` chạy trước (ví dụ đổi màu nền),
`--hide <tên lưới>` ẩn lưới để soi lớp nào gây lỗi hình, `--sheet` ghép thêm tấm tổng hợp.
