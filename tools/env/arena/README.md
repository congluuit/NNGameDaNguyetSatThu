# Chuẩn hóa bộ đạo cụ phòng đấu

`build-arena-kits.cjs` dựng ba bộ đạo cụ `public/assets/env/arena/<theme>.glb` cho ba chapter: `forest` (Rừng Rễ Đen), `crystal` (Hang Tinh Thể), `sunken` (Thành Chìm), từ hai loại nguồn theo bảng `arena-kits.config.json`. Nguồn, tác giả, giấy phép ghi ở `docs/ASSET_CREDITS.md` (mục Môi trường phòng đấu).

- Mẫu cộng đồng Meshy (CC0), bảng `themes.<theme>.meshy.pieces`: cột, cổng, cây, gốc, rễ, đá, nấm, tinh thể, măng đá, tượng, chuông, xe goòng, rương, thùng, thuyền... Phần này do `meshyPieces.cjs` xử lý (giảm lưới giữ đường nối UV bằng meshoptimizer, đặt gốc giữa đáy, phóng về mét, tách phần tự phát sáng theo màu texture, gom texture vào tối đa hai atlas webp 1024 của chủ đề `<theme>_atlas<k>.webp`). Lưới ra tên `<khóa>@tex<k>` (phần thường) và `<khóa>@glow<k>` (phần tự phát sáng), UV trỏ vào atlas k.
- Món CC0 cũ còn giữ (KayKit, Kenney), bảng `themes.<theme>.parts`: tường bao, đuốc gắn cột, cờ, sỏi sát mép sân, rong thấp sát mép, khối đá thấp làm vách hang (tường bao của Hang Tinh Thể). Lưới chỉ có vị trí, pháp tuyến, màu đỉnh và UV chiếu hộp: màu lấy mẫu từ texture bảng màu của KayKit hoặc màu vật liệu Kenney, đổi tông bằng `tint` hoặc `colors`; phần phát sáng tách sang lưới `<khóa>__glow`.

Lúc chạy mỗi khóa là một lưới nguồn thin instance (`src/render/arena/themeKit.ts`), khóa ít bản thì gộp lưới theo vật liệu. Món Meshy dùng vật liệu chia bậc có texture atlas cộng ánh lấp và viền sáng màu chủ đề (`propLight.ts`, đổi theo `mood.ts`); lúc nạp, tam giác được đổi chiều cho khớp pháp tuyến (vài mẫu Meshy quấn ngược), phần tự phát sáng dùng shader dải màu nhấp nháy của chủ đề đọc độ sáng từ atlas (`envShaders.ts`, bản ATLAS).

## Chuẩn bị (làm một lần)

Không cài gì vào `package.json` của dự án. Dùng lại thư viện `@gltf-transform` đã cài ở thư mục tạm của nhánh quái (hoặc cài mới ngoài ổ C):

```
mkdir %WORK%\nanosatthu-enemies\node-tools
cd %WORK%\nanosatthu-enemies\node-tools
npm init -y
npm install @gltf-transform/core@4 @gltf-transform/functions@4 @gltf-transform/extensions@4
```

Tải file gốc, mỗi bộ vào một thư mục rỗng riêng:

- KayKit Dungeon Remastered: `https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/main/addons/kaykit_dungeon_remastered/Assets/gltf/<tên>.gltf.glb`, lưu thành `<tên>.glb` (wall, wall_broken, wall_arched, barrier_column, pillar, pillar_decorated, column, torch_mounted, banner_patternA_red, rubble_half, rubble_large).
- KayKit Halloween Bits: `.../KayKit-Halloween-Bits-1.0/main/addons/kaykit_halloween_bits/Assets/gltf/<tên>.gltf` kèm `<tên>.bin` và `halloweenbits_texture.png` (arch, arch_gate, tree_dead_large, tree_dead_medium, bone_A, skull, ribcage, post_skull).
- Kenney Nature Kit và Space Kit: tải zip từ https://kenney.nl/assets/nature-kit và https://kenney.nl/assets/space-kit, giải nén, dùng thư mục `Models/GLTF format`.

Mẫu Meshy: tải vào một thư mục rỗng (ví dụ `%WORK%
anosatthu-p4-mesharena\dl\props`), mỗi mẫu một file glb đặt tên đúng `meshy.pieces[].file`, bằng nút Download (định dạng glb) trên trang mẫu ghi trong `docs/ASSET_CREDITS.md`. Thư viện cần thêm `sharp` và `meshoptimizer` (cài cùng chỗ với `@gltf-transform`, như `tools/env/camp/README.md`).

## Chạy

Từ thư mục gốc dự án:

```
node tools/env/arena/build-arena-kits.cjs ^
  --deps %WORK%\nanosatthu-enemies\node-tools ^
  --dungeon %WORK%\nanosatthu-p4-arena\dl\kaykit-dungeon ^
  --halloween %WORK%\nanosatthu-p4-arena\dl\kaykit-halloween ^
  --nature "%WORK%\nanosatthu-p4-arena\dl\kenney-nature\Models\GLTF format" ^
  --space "%WORK%\nanosatthu-p4-arena\dl\kenney-space\Models\GLTF format"
python tools/env/arena/gen_water_caustic.py
```

Tham số tùy chọn: `--only forest,sunken` (chỉ dựng vài bộ), `--out` (mặc định `public/assets/env/arena`). Script in số tam giác và cỡ (mét) của từng khóa.

## Bảng cấu hình

- `src`: `<gói>/<file>`, gói là `dungeon`, `halloween`, `nature`, `space`.
- `tint`: nhân màu (sRGB 0..1). `colors`: ghi đè màu theo tên vật liệu gốc. `glow`: vật liệu tách sang lưới phát sáng. `excludeMaterials`: bỏ hẳn.
- `nodes`, `excludeNodes`: chỉ lấy hoặc bỏ nút theo tên. `pivotNode`: giữ điểm xoay ở nút đó (ghi vào translation của nút, cánh cổng xoay quanh bản lề).
- `origin: "keep"`: giữ gốc của file (đuốc, cờ gắn mặt tường). Mặc định gốc về giữa đáy.
- `height`: co đều về chiều cao đích. Thường để nguyên cỡ thật, lúc chạy `dress.ts` co theo bố cục.
- `meshy.pieces[]` (món Meshy): `key`, `file`, `tris` (tam giác đích), `tex` (cạnh ô atlas: 512 cho món lớn, 256 cho món nhỏ), `height` hoặc `width` hoặc `length` (mét), `rotY`, `sink`, `grade` (`sat`, `val` hạ độ bão hòa, độ sáng texture), `glow` (luật tách phần tự phát sáng theo màu texture tại tam giác: `hueMin`, `hueMax`, `minSat`, `minVal`, `minY` theo tỉ lệ chiều cao; hoặc `all`), `split` (`left`, `right`: nửa cánh cổng, gốc ở bản lề, ghi vào translation của nút), `shareTex` (dùng chung ô texture với khóa khác: hai cánh cổng). Bảng `meshy` ở gốc: cỡ atlas, số atlas tối đa, chất lượng webp, `grade` chung.
- Ngân sách: mỗi phòng dưới 80.000 tam giác đạo cụ, nên món lặp nhiều (đá, măng đá, gốc cây, bụi, cột) để 600 đến 700 tam giác, món lớn ít bản (tượng, vòm, chuông, cổng) 2.000 đến 2.500. Đo bằng trang thử phòng (`window.__demo.renderer.arenaStats().propTris`).
- `parts`: gộp nhiều nguồn vào một khóa, mỗi nguồn có `scale`, `rotX`, `rotY` (độ), `offset`. Nguồn `lathe` dựng hình tiện tròn từ biên dạng (`segments`, `profile` là `[bán kính, cao]`, `flat` cho mặt sắc, `glow` cho phần phát sáng): cụm tinh thể và quả chuông.

Thêm khóa mới thì thêm vào bảng, chạy lại, rồi dùng tên khóa trong `src/render/arena/dress.ts`.
