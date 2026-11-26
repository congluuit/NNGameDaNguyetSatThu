# Chuẩn hóa model cho cảnh trại lửa

Script `build-camp.cjs` dựng asset của trại lửa từ hai loại nguồn:

- Mẫu cộng đồng Meshy (CC0): các đạo cụ chính (lò rèn, xe hàng, lều, cờ, giá vũ khí, đèn lồng, rương, thùng hòm, bệ ấn, hố lửa, khúc gỗ, củi, đá tảng, cây khô) và ba nhân vật phụ (đã remesh, rig, thêm động tác trên trang Meshy).
- Vài món CC0 cũ còn dùng (KayKit, Kenney: cây xa, nấm, cỏ, bụi, gốc cây, sỏi, nến).

Kết quả:

- `public/assets/env/camp/camp_kit.glb`: món cũ là lưới màu đỉnh không vật liệu (phần tự phát sáng tách thành `<id>@warm`, `<id>@cold`); món Meshy là lưới `<id>@tex<k>` có UV trỏ vào atlas `camp_atlas<k>.webp` cùng thư mục. Đơn vị mét, gốc ở giữa đáy.
- `public/assets/npc/<id>.glb` và `manifest.json`: nhân vật phụ `smith`, `keeper`, `merchant`, mỗi file hai clip `idle` (lặp) và `fidget` (động tác phụ, cũng dùng khi được gọi tới).

Bảng món, cỡ, số tam giác đích, cỡ texture, luật hạ tông nằm trong `camp.config.json` (`pieces` cho món cũ, `meshy.pieces` cho món Meshy, `npcs` cho nhân vật). Bố cục đặt món nằm trong code (`src/render/camp/campProps.ts`). Nguồn, tác giả, giấy phép: `docs/ASSET_CREDITS.md`, mục Phase 4, trại lửa.

## Chuẩn bị (làm một lần)

Không cài gì vào `package.json` của dự án. Cài thư viện vào một thư mục làm việc riêng ngoài repo (dưới đây gọi là `%WORK%`):

```
cd %WORK%\nanosatthu-p4-camp\node-tools
npm init -y
npm install @gltf-transform/core@4 @gltf-transform/functions@4 @gltf-transform/extensions@4 sharp meshoptimizer
```

Món cũ: tải vào thư mục `--dl`, mỗi bộ một thư mục con đúng tên trong `camp.config.json` (`sources.*.dir`): các bộ KayKit tải thẳng từ GitHub `KayKit-Game-Assets/<tên repo>` nhánh `main`; `kenney-survival/x`, `kenney-nature/x` giải nén từ kenney.nl.

Mẫu Meshy: tải vào thư mục `--meshy-dl` (mặc định là `--dl`):

- `props/<tên>.glb`: đạo cụ, tải bằng nút Download (định dạng glb) trên trang mẫu cộng đồng ghi trong `docs/ASSET_CREDITS.md`. Tên file đúng như `meshy.pieces[].file`.
- `rigged/<id>.glb`: nhân vật phụ. Trên trang mẫu bấm Rig (Humanoid), mẫu quá nặng thì Meshy hỏi remesh trước (đã chọn Custom 16.000 tam giác, Triangle), rồi ở trang Animate thêm hai động tác từ Library, tải bằng nút tải ở khung xem: glb, Skeleton template Mixamo, Animation "All Added", Single file. Tên clip trong file (ví dụ `Idle_3`, `Formal_Bow`) ghi ở `npcs[].clips`.

## Chạy

Từ thư mục gốc dự án:

```
node tools/env/camp/build-camp.cjs ^
  --deps %WORK%\nanosatthu-p4-camp\node-tools ^
  --dl %WORK%\nanosatthu-p4-camp\dl ^
  --meshy-dl %WORK%\nanosatthu-p4-meshycamp\dl
```

Tham số tùy chọn: `--only kit` hoặc `--only npc`, `--config`, `--env-out`, `--npc-out`.

## Script làm gì

Món Meshy (`meshy.pieces`):

1. Đọc lưới, nhân ma trận thế giới, hàn đỉnh trùng vị trí và UV.
2. Giảm lưới về `tris` bằng meshoptimizer: trước hết giữ đường nối UV, chưa tới đích thì cho gộp qua đường nối (Permissive), cuối cùng mới giảm thô.
3. Đặt gốc ở giữa đáy, phóng theo `height` (chiều cao) hoặc `length` (cạnh ngang dài nhất), xoay `rotY` nếu cần.
4. Texture màu thu về `tex` cạnh (1024 hoặc 512), hạ tông theo `grade`, chèn viền đệm lặp mép, xếp vào atlas 2048 rộng (chiều cao cắt về lũy thừa 2), ghi webp. UV đổi về ô của món. Bỏ texture pháp tuyến, kim loại, độ nhám (vật liệu chia bậc của game chỉ dùng màu).

Món cũ (`pieces`): lấy màu đỉnh từ màu vật liệu nhân texture tại UV, tách lớp tự phát sáng, hạ tông theo nguồn, phóng về mét, gộp đỉnh trùng.

Nhân vật Meshy (`npcs`, `src: "meshy"`): giữ lưới da và bộ xương, chỉ giữ các clip trong `clips` (đổi tên thành khóa, clip có thể lấy từ file khác cùng bộ xương), bỏ texture phụ, texture màu thu về `tex` webp, nén lưới (KHR_mesh_quantization), ghi `manifest.json` (`file`, `height` ở tư thế bind).

## Xem thử

`npx vite --port <cổng> --strictPort` rồi mở `/src/render/dev/campDemo.html` (tham số ghi ở đầu `src/render/dev/campDemo.ts`). Chân dung nhân vật phụ chụp lại bằng `/src/render/dev/portraitShot.html` (tham số ghi ở đầu `src/render/dev/portraitShot.ts`).
