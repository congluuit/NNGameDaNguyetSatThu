# Chuẩn hóa model quái

Script `build-enemies.cjs` lấy 4 nhân vật trong bộ KayKit Character Pack: Skeletons (CC0), gắn vũ khí vào xương `handslot`, chỉ giữ các clip cần dùng rồi xuất ra `public/assets/enemies/<archetype>.glb` cùng `manifest.json`.

Bảng chọn model, vũ khí, clip và chiều cao mục tiêu nằm trong `enemies.config.json`. Muốn đổi clip hay vũ khí thì sửa file này rồi chạy lại.

## Chuẩn bị (làm một lần)

Không cài gì vào `package.json` của dự án. Cài thư viện vào một thư mục làm việc riêng ngoài repo (dưới đây gọi là `%WORK%`):

```
mkdir %WORK%\nanosatthu-enemies\node-tools
cd %WORK%\nanosatthu-enemies\node-tools
npm init -y
npm install @gltf-transform/core@4 @gltf-transform/functions@4
```

Tải file gốc từ repo `KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0` (commit `15b62b9b`), mỗi lần tải vào một thư mục rỗng riêng:

- Nhân vật: `addons/kaykit_character_pack_skeletons/Characters/gltf/Skeleton_{Minion,Mage,Rogue,Warrior}.glb`
- Vũ khí: `addons/kaykit_character_pack_skeletons/Assets/gltf/` các file `Skeleton_Blade`, `Skeleton_Axe`, `Skeleton_Staff`, `Skeleton_Shield_Large_A` (cả `.gltf` lẫn `.bin`) và `skeleton_texture.png`

## Chạy

Từ thư mục gốc dự án:

```
node tools/enemies/build-enemies.cjs ^
  --deps %WORK%\nanosatthu-enemies\node-tools ^
  --chars %WORK%\nanosatthu-enemies\dl-kaykit-skeletons-1.0 ^
  --weapons %WORK%\nanosatthu-enemies\dl-kaykit-skeletons-weapons
```

Tham số tùy chọn: `--out` (mặc định `public/assets/enemies`), `--config` (mặc định `tools/enemies/enemies.config.json`).

## Script làm gì

1. Đo chiều cao model ở tư thế gốc (chưa có vũ khí), tính `scale` để đạt `targetHeight`, ghi `height` sau khi scale.
2. Xác định hướng nhìn bằng cách so tâm mắt với tâm đầu theo trục Z. Bộ KayKit nhìn về +Z nên `yawOffsetDeg` là 0.
3. Xóa mọi clip không nằm trong `clips`, kể cả dữ liệu keyframe đi kèm.
4. Gắn vũ khí vào `handslot.r` hoặc `handslot.l` với transform đơn vị (cách KayKit thiết kế).
5. Tính `strikeAt`: tìm nhịp vung nhanh nhất của `handslot.r` trong clip đánh, lấy lúc cú vung đó dừng lại. Có thể ghi đè bằng `"strikeAt": 0.5` trong config của từng archetype.
6. Gộp dữ liệu trùng, bỏ keyframe thừa, gom về một buffer rồi ghi GLB.

## Boss (Treant, FBX)

Mục `boss` trong config lấy cây người `Treant 2` trong bộ Free Treant Pack của Tennessippi (CC0, xem `docs/ASSET_CREDITS.md`). Bộ này chỉ có FBX nên cần thêm hai gói vào thư mục `--deps`:

```
cd %WORK%\nanosatthu-boss-asset\node-tools
npm install @gltf-transform/core@4 @gltf-transform/functions@4 fbx2gltf@0.9.7-p1 sharp@0.35.5
```

`sharp` phải đúng phiên bản mà `@gltf-transform/functions` kéo theo (qua `ndarray-pixels`). Nếu có hai bản sharp khác nhau, libvips nạp hai lần và báo lỗi `colourspace: parameter space not set`.

Tải `Treant Package.7z` từ https://tennessippistudios.itch.io/treant-pack vào một thư mục rỗng, giải nén ra thư mục khác, rồi chỉ dựng boss (các mục khác trong `manifest.json` giữ nguyên):

```
node tools/enemies/build-enemies.cjs ^
  --deps %WORK%\nanosatthu-boss-asset\node-tools ^
  --boss "%WORK%\nanosatthu-boss-asset\extracted\Treant Package" ^
  --work %WORK%\nanosatthu-boss-asset\work\fbx ^
  --only boss
```

Các khóa config mới (đều tùy chọn, 4 quái KayKit không dùng nên kết quả của chúng không đổi):

- `sourceArg`: tên tham số dòng lệnh chứa thư mục nguồn (mặc định `chars`). Boss dùng `--boss`.
- `source` đuôi `.fbx`: script gọi FBX2glTF (trong gói `fbx2gltf`) đổi sang GLB, ghi vào `--work`.
- `clipPrefix`: bỏ tiền tố tên clip, ví dụ `Tree02|Idle` thành `Idle`.
- `textures`: gắn `baseColor`, `normal` vào mọi vật liệu, thu về `maxSize` cạnh, `normalFormat` là `png` hoặc `jpeg`. Cần vì đường dẫn ảnh trong FBX là của máy tác giả.
- `derivedClips`: tạo clip mới từ một đoạn clip có sẵn. Bộ Treant không có clip trúng đòn nên `Hit` lấy 0,15 giây đầu của `Death1`, chạy tới rồi lùi lại (`pingpong`).
- `strikeSlot` nhận mảng xương, lấy tay nào vung nhanh hơn.
- `yawOffsetDeg`: ghi đè hướng khi model không có mắt để dò. Treant nhìn về +Z như KayKit nên là 0 (đã kiểm tra bằng vị trí mũi chân và gót chân sau khi nạp vào Babylon).
- `attackClips`: `{ "<attackId>": { "windup", "strike", "recover", "strikeAt" } }`. Thiếu `windup` hay `recover` thì dùng clip `strike`. Thiếu `strikeAt` thì tính như mục 5 trên clip `strike`. Kết quả ghi vào manifest dưới khóa `attackClips`, mỗi mục luôn có đủ 4 trường.
- `--only a,b`: chỉ dựng các archetype này và gộp vào `manifest.json` đang có.

`windup` và `strike` trong manifest dùng chung một clip, `strikeAt` là tỉ lệ thời gian trong clip lúc đòn trúng. Không có clip `recover` riêng, phần sau `strikeAt` của clip đánh đóng vai trò hồi chiêu.

## Quái Phase 4 (15 archetype, Quaternius và KayKit Adventurers)

Nguồn, giấy phép, đã sửa gì: `docs/ASSET_CREDITS.md`. Chuẩn bị thêm (mỗi lần tải vào một thư mục rỗng riêng):

- `--adv`: `KayKit-Character-Pack-Adventures-1.0` (commit `672074b7`), các file `Characters/gltf/{Barbarian,Knight,Mage,Rogue,Rogue_Hooded}.glb` và `*_texture.png` cùng thư mục.
- `--pp`: GLB của Quaternius tải từ poly.pizza (`https://static.poly.pizza/<ResourceID>.glb`, ResourceID đọc trong trang `https://poly.pizza/m/<id>`), đặt tên `mushnub.glb`, `spider.glb`, `ghost.glb`, `wolf_a.glb`, `giant.glb`, `zombie_b.glb`, `yeti_a.glb`, `fish.glb`.
- `--weapons`: một thư mục gộp vũ khí của bộ Skeletons (thêm `Skeleton_Arrow`, `Skeleton_Shield_Large_B`) và bộ Adventurers (`Assets/gltf/*.gltf`, `.bin`, `*_texture.png`). Tên file hai bộ không trùng nhau, 4 quái cũ vẫn ra đúng như trước.

```
node tools/enemies/build-enemies.cjs --deps %WORK%\nanosatthu-enemies\node-tools ^
  --chars %WORK%\nanosatthu-enemies\dl-kaykit-skeletons-1.0 ^
  --weapons %WORK%\nanosatthu-p4-enemies\dl\weapons ^
  --adv %WORK%\nanosatthu-p4-enemies\dl\kaykit-adv\chars ^
  --pp %WORK%\nanosatthu-p4-enemies\dl\pp ^
  --only spore,crawler,shardling,leaper,golem,geomancer,elite2,boss2,drowned,harpooner,shieldGuard,bloater,tidecaller,elite3,boss3
```

Khóa config thêm cho đợt này (đều tùy chọn, mục cũ không dùng nên không đổi):

- `measure: "skinned"`: đo chiều cao trên lưới da đã áp bộ xương ở khung đầu của clip idle, bỏ vũ khí cầm tay. Bắt buộc với model Quaternius vì node lưới da mang scale 100 mà glTF bỏ qua.
- `palette: true`: gộp các vật liệu màu phẳng thành một vật liệu dùng ảnh bảng màu, một lượt vẽ thân.
- `recolor: { saturation, hue, brightness, lightness }`: đổi màu ảnh baseColor bằng sharp.modulate (cần sharp trong `--deps`).
- `tone: { mul: [r,g,b], emissive: [r,g,b] }`: ghi vào manifest, render nhân màu và cộng phát sáng (tông chapter).
- `dropNodes`: bỏ node (vũ khí, phụ kiện gắn sẵn của bộ Adventurers).
- `weapons[].scale | translation | rotationDeg | dirArg`: đặt lại vũ khí trong tay, lấy từ thư mục khác `--weapons`.
- `derivedClips.<tên>.reverse`: phát ngược (clip chết ngược thành clip trồi dậy). `end` thiếu là hết clip.
- `groundAlign`, `yOffset`: dời model lên xuống khi đáy lệch mặt đất (chưa con nào cần).

Script luôn làm thêm hai việc an toàn cho mọi model: gộp các skin cùng bộ xương về một skin, và đặt lại `skin.skeleton` về gốc chung của các xương khi node đang khai báo không phải gốc chung (lỗi của Mushnub, Wolf, Fish: Babylon phóng to nhánh đầu 100 lần).

`strikeAt`: mục do script dựng ghi thêm `strikeAtUnit: "fraction"`, nghĩa là strikeAt (cả của từng đòn) là tỉ lệ trong clip. `EnemyTemplate.strikeAtFor` đổi ra giây theo độ dài clip. 5 mục cũ không có khóa này nên render vẫn đọc số cũ như giây, giữ nguyên hành vi.

## Xem thử

Chạy dev server của dự án (`npm run dev`) rồi mở `/tools/enemies/preview.html`. Trang này nạp mọi quái theo manifest, áp `scale` và `yawOffsetDeg`, mũi tên đỏ dưới chân là hướng +Z. Các nút phía trên phát từng khóa clip, nút `strike` dừng đúng tại `strikeAt`. `window.__enemies.pose(tên, clip, tỉ lệ)` dừng một con ở khung bất kỳ.

`/tools/enemies/lineup.html` dựng bằng đúng phần render của game (vật liệu chia bậc, tông chapter, viền mực, bóng, camera) với sim giả, hero đứng cạnh để so tỉ lệ, quái quay mặt về hero. Tham số: `set=ch1|ch2|ch3|new|only` (`only=a,b,c`), `state=`, `attack=`, `cam=near|far`, `arena=1` (sân thật), `ui=0`. Các nút đổi trạng thái và hạ cả bầy để xem clip chết.
