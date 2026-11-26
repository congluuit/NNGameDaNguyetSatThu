# Nguồn tài nguyên bên ngoài

## Model quái (public/assets/enemies)

Cả 4 model lấy từ cùng một bộ, đã được chuẩn hóa bằng `tools/enemies/build-enemies.cjs` (gắn vũ khí, cắt bớt clip, đổi tên file).

- Bộ: KayKit Character Pack: Skeletons 1.0
- Tác giả: Kay Lousberg (www.kaylousberg.com)
- Giấy phép: Creative Commons Zero (CC0 1.0 Universal), dùng được cho dự án thương mại, không bắt buộc ghi công. Nội dung `LICENSE.txt` trong repo ghi rõ: "License: (Creative Commons Zero, CC0)".
- Repo: https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0 (commit `15b62b9bad122f72926c10fb14d622c73819fa54`)
- Trang gốc: https://kaylousberg.itch.io/kaykit-skeletons
- Ngày tải: 2026-11-14

| File trong dự án | File gốc | Vũ khí gắn thêm (cùng bộ) |
| --- | --- | --- |
| `public/assets/enemies/swarm.glb` | `Characters/gltf/Skeleton_Minion.glb` | `Assets/gltf/Skeleton_Blade.gltf` (tay phải) |
| `public/assets/enemies/shooter.glb` | `Characters/gltf/Skeleton_Mage.glb` | `Assets/gltf/Skeleton_Staff.gltf` (tay phải) |
| `public/assets/enemies/charger.glb` | `Characters/gltf/Skeleton_Rogue.glb` | `Assets/gltf/Skeleton_Blade.gltf` (hai tay) |
| `public/assets/enemies/elite.glb` | `Characters/gltf/Skeleton_Warrior.glb` | `Assets/gltf/Skeleton_Axe.gltf` (tay phải), `Assets/gltf/Skeleton_Shield_Large_A.gltf` (tay trái) |

Đường dẫn tải trực tiếp (thay `<file>` bằng tên trong bảng):

```
https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0/15b62b9bad122f72926c10fb14d622c73819fa54/addons/kaykit_character_pack_skeletons/<file>
```

Tác giả không bắt buộc ghi công, nhưng nên giữ dòng "Skeleton enemies by Kay Lousberg (KayKit), CC0" trong màn hình credits của game.

## Boss chapter 1 "Mộc Ma canh cổng" (public/assets/enemies/boss.glb)

- Bộ: Free Treant Pack (2 cây người, mỗi cây có bản sáng và tối, 10 animation)
- Tác giả: Tennessippi (https://tennessippistudios.itch.io)
- Giấy phép: CC0, trang tải ghi "CC0 No Attribution Required", mục Asset license trên itch.io cũng ghi CC0. Dùng thương mại được, không bắt buộc ghi công. Trang ghi thêm "No generative AI was used".
- Trang gốc: https://tennessippistudios.itch.io/treant-pack (giá "Name your own price", tải miễn phí không cần đăng nhập)
- File tải: `Treant Package.7z` (46.456.071 byte)
- Ngày tải: 2026-11-15

File dùng: `Treant 2/Tree02_FBX.fbx`, texture `Treant 2/Treant_2 Textures/Tree02 Albedo Dark.png` và `Tree02 Normal.png`. Đã đổi FBX sang GLB, thu texture từ 2048 xuống 1024 (JPEG), bỏ các clip Death2, Death3, River Dance, và tạo thêm clip `Hit` (trúng đòn) từ 0,15 giây đầu của `Death1` chạy tới rồi lùi lại. Toàn bộ làm bằng `tools/enemies/build-enemies.cjs`.

Nên ghi trong màn hình credits: "Treant boss by Tennessippi, CC0".

## Lửa và khói môi trường (public/assets/vfx/env_*.png)

Tạo bằng GPT Image (OpenAI) ngày 2026-11-16, không lấy từ nguồn ngoài. Ảnh gốc
đã xử lý bằng `tools/vfx/process_env_fire.py` (xám hóa, cắt mức đen, căn ô flipbook, làm liền mép, đổi cỡ).

| File | Nội dung | Lời nhắc tóm tắt |
| --- | --- | --- |
| `public/assets/vfx/env_flame_flipbook.png` | Lưới 4x4 khung ngọn lửa trại | 16 khung liên tiếp của một ngọn lửa trại, trắng xám trên nền đen tuyệt đối, căn giữa đáy mỗi ô |
| `public/assets/vfx/env_flame_strip.png` | Lưỡi lửa lặp hai chiều để cuộn UV | Nhiều lưỡi lửa dọc mảnh uốn lượn, lặp liền mép, trắng xám trên nền đen |
| `public/assets/vfx/env_smoke.png` | Khói lặp hai chiều | Khói mỏng cuộn xoáy, lặp liền mép, xám nhạt trên nền đen |

---

# Phase 4

Ghi công: "3D models from the Meshy Community (meshy.ai), CC0 1.0. Rigging, remeshing and animation made with Meshy (meshy.ai)." Mẫu cộng đồng Meshy theo điều 3.3 "Community License" của https://www.meshy.ai/terms-of-use là CC0 1.0 (không bắt buộc ghi công, vẫn ghi tác giả từng mẫu ở mục trại lửa). Phần rig, remesh, động tác làm bằng tài khoản Meshy của dự án là "Customer Output"; nếu tài khoản dùng gói miễn phí thì đoạn "CC BY 4.0 License" của cùng trang cấp theo CC BY 4.0 kèm điều kiện ghi công cho Meshy, nên giữ câu "made with Meshy" ở màn hình credits. Mọi asset khác của Phase 4 là CC0 hoặc do dự án tự tạo.

## Model quái

15 archetype mới trong `public/assets/enemies/` lấy từ ba nguồn, đều CC0 (dùng thương mại được, không bắt buộc ghi công). Mọi file đều đi qua `tools/enemies/build-enemies.cjs` với cấu hình trong `tools/enemies/enemies.config.json`. Ngày tải: 2026-11-16.

### Nguồn 1: Quaternius trên poly.pizza

- Tác giả: Quaternius (https://quaternius.com)
- Giấy phép: CC0 1.0. Trang từng model trên poly.pizza ghi `Licence: CC0 1.0`, cờ `Animated: true`.
- Tải: file GLB tĩnh của poly.pizza (`https://static.poly.pizza/<ResourceID>.glb`), không cần đăng nhập.

| Archetype | Model gốc | Trang gốc |
| --- | --- | --- |
| `spore` (Nấm Nổ) | Mushnub | https://poly.pizza/m/LWKmS30Xxl |
| `crawler` (Nhện Tinh Thể) | Spider | https://poly.pizza/m/yRYJiAJyiM |
| `shardling` (Tinh Linh Vỡ) | Ghost | https://poly.pizza/m/Iip30bDHmu |
| `leaper` (Thú Vồ) | Wolf | https://poly.pizza/m/P1gU3Qkr9r |
| `golem` (Thạch Nhân) | Giant | https://poly.pizza/m/BldaiPtyJa |
| `drowned` (Xác Chìm) | Zombie | https://poly.pizza/m/VlXjG0N8Eg |
| `bloater` (Xác Trương) | Yeti | https://poly.pizza/m/ceRHrn8HHE |
| `tidecaller` (Kẻ Gọi Triều) | Fish | https://poly.pizza/m/7V4gaDMQV8 |

### Nguồn 2: KayKit Character Pack: Adventurers 1.0

- Tác giả: Kay Lousberg (www.kaylousberg.com)
- Giấy phép: CC0. `LICENSE.txt` trong repo ghi "License: (Creative Commons Zero, CC0)".
- Repo: https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 (commit `672074b73ba276876a19e8816ecdc5241817ab47`)
- File: `addons/kaykit_character_pack_adventures/Characters/gltf/<tên>.glb` kèm `<tên>_texture.png`, vũ khí rời trong `Assets/gltf/`.

| Archetype | Model gốc | Giữ lại trong tay | Vũ khí gắn thêm |
| --- | --- | --- | --- |
| `geomancer` (Thầy Địa Mạch) | Mage.glb | 2H_Staff, mũ, áo choàng | |
| `elite2` (Tinh Vệ) | Knight.glb | 1H_Sword, Spike_Shield, mũ giáp, áo choàng | |
| `boss2` (Ảnh Sát Vô Danh) | Rogue_Hooded.glb | Knife, Knife_Offhand (hai dao) | |
| `harpooner` (Lính Lao) | Rogue.glb | (bỏ hết) | Skeleton_Arrow phóng to làm cây lao |
| `elite3` (Đội Trưởng Gác Thành) | Barbarian.glb | Barbarian_Round_Shield, mũ, áo choàng | Skeleton_Arrow phóng to làm cây giáo |
| `boss3` (Người Canh Thành) | Knight.glb | mũ giáp, áo choàng | `Assets/gltf/axe_2handed.gltf` kéo dài làm kích |

### Nguồn 3: KayKit Character Pack: Skeletons 1.0 (bộ đang dùng cho chapter 1)

- Tác giả, giấy phép, repo: như mục cũ trong `docs/ASSET_CREDITS.md` (commit `15b62b9bad122f72926c10fb14d622c73819fa54`).
- `shieldGuard` (Vệ Binh Khiên): `Characters/gltf/Skeleton_Warrior.glb` (cùng model gốc với `elite` chapter 1, nhưng cao 1,85 m thay vì 2,4, nhuộm rêu, cầm `Skeleton_Blade` và `Skeleton_Shield_Large_B`, đứng thủ khiên).
- Vũ khí mới lấy thêm từ `Assets/gltf/`: `Skeleton_Shield_Large_B.gltf`, `Skeleton_Arrow.gltf` (cùng `skeleton_texture.png`).

### Đã sửa gì (chung cho cả 15 con, đều bằng build-enemies.cjs)

- Chỉ giữ các clip cần dùng, gộp dữ liệu trùng, bỏ keyframe thừa, một buffer, xuất GLB.
- Model Quaternius màu phẳng (nhiều vật liệu không texture): gộp thành một vật liệu dùng ảnh bảng màu nhỏ (`palette`), mỗi con một lượt vẽ thân.
- Model có nhiều skin cùng bộ xương (Zombie, Fish): gộp về một skin.
- Mushnub, Wolf, Fish khai báo `skin.skeleton` không phải gốc chung của các xương: đặt lại về tổ tiên chung, nếu không loader Babylon phóng to nhánh đầu, chân 100 lần.
- Đổi màu texture theo chapter bằng `recolor` (sharp.modulate): Nấm Nổ ngả xanh độc, Nhện và Tinh Linh sáng lên ngả tinh thể, Thạch Nhân thành đá xám, Ảnh Sát Vô Danh thành áo choàng bóng tối tím đen. Phần còn lại nhuộm lúc chạy theo `tone` trong manifest.
- Tạo clip phụ khi thiếu: `Spider_Hit` (0,18 giây đầu của Spider_Death chạy tới rồi lùi), `Rise` của Giant và Zombie (clip Death phát ngược, làm clip trồi dậy).
- Bỏ vũ khí, phụ kiện không dùng của bộ Adventurers; phóng to `Skeleton_Arrow` thành lao, giáo; kéo dài rìu hai tay thành kích.

### Dòng nên ghi trong màn hình credits

- "Monsters by Quaternius (quaternius.com), CC0"
- "Adventurer and Skeleton characters by Kay Lousberg (KayKit), CC0"

## Môi trường phòng đấu

File gốc được chuẩn hóa bằng `tools/env/arena/build-arena-kits.cjs` (bảng chọn trong `arena-kits.config.json`, phần mẫu Meshy do `meshyPieces.cjs` xử lý). Kết quả: `public/assets/env/arena/forest.glb`, `crystal.glb`, `sunken.glb` và atlas texture `<theme>_atlas0.webp`, `<theme>_atlas1.webp` của từng chủ đề. Đạo cụ, cột và cổng là mẫu cộng đồng Meshy (CC0 1.0, http://creativecommons.org/publicdomain/zero/1.0/, giấy phép ghi trên từng trang mẫu và ở điều 3.3 https://www.meshy.ai/terms-of-use). Tường bao, đuốc, cờ, sỏi và rong thấp sát mép sân, khối đá vách hang vẫn là bộ CC0 cũ (KayKit, Kenney).

### Mẫu Meshy (lưới `<khóa>@tex<k>`, `<khóa>@glow<k>` trong <theme>.glb, texture trong <theme>_atlas)

Đã sửa chung: giảm lưới bằng meshoptimizer (giữ đường nối UV), đặt gốc ở giữa đáy, phóng về mét, texture màu thu về ô 512 (món lớn) hoặc 256, hạ sáng và độ bão hòa, gom vào hai atlas webp 1024 mỗi chủ đề, bỏ texture pháp tuyến, kim loại, độ nhám. Món tự phát sáng: tách tam giác theo màu texture thành lưới riêng, lúc chạy tô bằng dải màu nhấp nháy của chủ đề. Một mẫu dùng cho cả hai chủ đề thì ghi ở cả hai dòng (mỗi bộ có bản riêng).

| Chủ đề | Món | Tên mẫu | Tác giả | Giấy phép | Trang mẫu | Tam giác gốc, sau giảm | Ô texture, sửa thêm |
|---|---|---|---|---|---|---|---|
| forest | cây cổ thụ khô xoắn | Twisted Ancient Trunk | razorpro055 | CC0 | https://www.meshy.ai/posts/pinetree-b-01a12ba9-7aaa-75ac-9fa8-dc901a4058e2 | 4.287, 898 | 512 |
| forest | cây khô cành xòe | (trang không đặt tên) | zak.t.thorpe | CC0 | https://www.meshy.ai/posts/01990c71-48c6-7a98-87f0-71122ce214c3 | 417.671, 884 | 512 |
| forest | gốc cây | Ancient Tree Stump | mark | CC0 | https://www.meshy.ai/posts/01a1ca9b-3c32-7457-94b2-b9c8594d9d6c | 148.344, 650 | 256 |
| forest | rễ lớn | (trang không đặt tên) | hisooxx | CC0 | https://www.meshy.ai/posts/0198984a-8f39-7766-9cbe-703908896a55 | 1.130.861, 987 | 256 |
| forest | đá phủ rêu | (trang không đặt tên) | 3DMinisByChad | CC0 | https://www.meshy.ai/posts/0195f916-2af3-7f4b-8594-ece1d42a200d | 177.230, 588 | 256 |
| forest | đá phủ rêu nhỏ | (trang không đặt tên) | Sam_Xu | CC0 | https://www.meshy.ai/posts/0195f49f-7310-712c-a35c-a6fd3aea2a19 | 319.220, 600 | 256 |
| forest | đá dựng (vòng đá tinh anh) | (trang không đặt tên) | c884da29d297 | CC0 | https://www.meshy.ai/posts/019b1089-d229-7b44-badd-9c8a1b7ad75c | 47.732, 650 | 256 |
| forest | cụm nấm phát sáng | Emerald Glow Mushrooms | ryawesome23 | CC0 | https://www.meshy.ai/posts/green-glowing-mushrooms-01a0c4a6-1632-72df-a561-82074acdad32 | 10.282, 800 | 256, tách phần tự phát sáng |
| forest | cụm nấm có rễ | Glowing Mushroom Cluster | cayceeb12 | CC0 | https://www.meshy.ai/posts/glowing-mushroom-cluster-01a08cb8-81b8-71ff-be07-e7c1e852adb7 | 1.951.154, 768 | 256, tách phần tự phát sáng |
| forest | bụi gai khô | Tumbleweed Shadow | RaBBiT_Studios | CC0 | https://www.meshy.ai/posts/Tumbleweed-Shadow-01a06dbe-6562-76e9-bd67-210bc9e07ab3 | 1.023.294, 632 | 256 |
| forest | đống xương sọ | (trang không đặt tên) | Warface | CC0 | https://www.meshy.ai/posts/019c62a4-70e6-75de-814c-4fae2f840661 | 9.987, 692 | 256 |
| forest | cột đá cổ | Ancient Stone Pillar | UnrealJoelab | CC0 | https://www.meshy.ai/posts/019f5e75-4017-7983-ae3e-ae02ad283d03 | 261.306, 650 | 512 |
| forest | cột đá nứt dây leo (phòng tinh anh, boss) | (trang không đặt tên) | arq.thompson | CC0 | https://www.meshy.ai/posts/019a075f-0e37-78b4-a5ed-5a7e82d52f2c | 941.611, 698 | 256 |
| forest | tượng vua đổ (phòng boss) | Toppled King Statue | hans.stringuer | CC0 | https://www.meshy.ai/posts/fallen-king-statue-01a1e0a5-7b0b-71f3-b098-eb0754fc3ca2 | 2.107.820, 2.494 | 256 |
| forest | vòm cổng | (trang không đặt tên) | Omen | CC0 | https://www.meshy.ai/posts/0197794e-f5b1-7d93-98a4-058866b74629 | 10.000, 2.598 | 512 |
| forest | hai cánh cổng gỗ | (trang không đặt tên) | Proper | CC0 | https://www.meshy.ai/posts/0194d6f3-1c0b-7acc-bd4a-9eeb3671de2c | 206.120, 1119 + 876 | 256, tách đôi thành hai cánh, gốc ở bản lề |
| crystal | cụm tinh thể nhỏ (song cổng, đỉnh cột, chân vách) | (trang không đặt tên) | cayceeb12 | CC0 | https://www.meshy.ai/posts/0196d3b8-0aaf-7bb2-85a6-72cd4252ef2a | 587.135, 596 | 256, tách phần tự phát sáng |
| crystal | cụm tinh thể vừa | (trang không đặt tên) | cayceeb12 | CC0 | https://www.meshy.ai/posts/0196d3b3-0ad3-7bb2-82bb-8a08a28d2a9c | 336.025, 1.198 | 256, tách phần tự phát sáng |
| crystal | cụm tinh thể lớn | (trang không đặt tên) | cayceeb12 | CC0 | https://www.meshy.ai/posts/0196d3bd-0f30-7782-8d02-78ab224e7af8 | 682.190, 998 | 512, tách phần tự phát sáng |
| crystal | cột đá tự nhiên | Stalagmite Sentinel | hatsuki.graetz | CC0 | https://www.meshy.ai/posts/019e66e7-d344-72a3-aa9b-7a64f5942412 | 577.506, 650 | 256 |
| crystal | măng đá (cũng làm spike_b) | (trang không đặt tên) | pawcio6648 | CC0 | https://www.meshy.ai/posts/019573a4-8dae-7848-94b9-c8bb0d61c8e9 | 226.661, 650 | 256 |
| crystal | măng đá mảnh | Stone Spire | RaBBiT_Studios | CC0 | https://www.meshy.ai/posts/01a0caaa-d5fa-73e2-91d9-2ff531697ec0 | 137.480, 600 | 256 |
| crystal | đá hang | (trang không đặt tên) | arq.thompson | CC0 | https://www.meshy.ai/posts/019c16b7-d57e-79f4-a9dc-d3d521f8f325 | 2.178.809, 600 | 256 |
| crystal | đá hang dẹt | (trang không đặt tên) | ktmarine1999 | CC0 | https://www.meshy.ai/posts/0194aec6-b2b4-7116-8093-0745cfc728f1 | 114.421, 600 | 256 |
| crystal | tảng đá hang | (trang không đặt tên) | junkahhemail | CC0 | https://www.meshy.ai/posts/019811cb-1eac-70ad-a743-7610a41428a6 | 899.160, 640 | 256 |
| crystal | đống xương | (trang không đặt tên) | Warface | CC0 | https://www.meshy.ai/posts/019c62a4-70e6-75de-814c-4fae2f840661 | 9.987, 692 | 256 |
| crystal | xe goòng | (trang không đặt tên) | Illustros | CC0 | https://www.meshy.ai/posts/0195669e-04d3-74bf-9c76-8fa1c50f362e | 105.046, 1.294 | 256 |
| crystal | đèn mỏ | (trang không đặt tên) | Sam_Xu | CC0 | https://www.meshy.ai/posts/01986154-befe-7c96-b113-d028c2a67fb2 | 266.121, 796 | 256 |
| crystal | vòm cổng hang | (trang không đặt tên) | Mcklem | CC0 | https://www.meshy.ai/posts/019b3fc4-13a1-79e1-9673-080f780b0aee | 975.451, 2.489 | 512 |
| sunken | cột đá | Gothic Stone Pedestal | malhix91 | CC0 | https://www.meshy.ai/posts/01a16fbf-a0ea-71a5-a702-524aeee686d6 | 3.753, 451 | 256 |
| sunken | cột đá cổ nứt (phòng tinh anh, boss) | (trang không đặt tên) | MuiMui | CC0 | https://www.meshy.ai/posts/019b1cd5-2a5f-7654-9976-facbc271488f | 973.011, 692 | 256 |
| sunken | cột gãy | (trang không đặt tên) | MuiMui | CC0 | https://www.meshy.ai/posts/019b1cd3-b967-7078-9740-30fffba32e92 | 1.660.398, 893 | 256 |
| sunken | tường thành đổ (phòng boss) | (trang không đặt tên) | 2325296385 | CC0 | https://www.meshy.ai/posts/019d9f5e-78e5-7374-bb43-d98ab7d26585 | 428.294, 1.999 | 256 |
| sunken | vòm đổ | (trang không đặt tên) | Artisan | CC0 | https://www.meshy.ai/posts/019777d6-312c-7c19-aad9-176eaf3c0b95 | 299.074, 1.993 | 512 |
| sunken | cổng thành | Heraldic Castle Gate | isaacjenkins16 | CC0 | https://www.meshy.ai/posts/Heraldic-Castle-Gate-01a0aad2-a404-76a1-8dbe-55f27e62651e | 10.068, 2.495 | 512 |
| sunken | hai cánh cổng gỗ | (trang không đặt tên) | cmmbtmmppld | CC0 | https://www.meshy.ai/posts/019d45a0-4b9d-7254-b6da-bfe2f27cd967 | 58.440, 965 + 1035 | 256, tách đôi thành hai cánh, gốc ở bản lề |
| sunken | tượng than khóc | (trang không đặt tên) | timmaytheterrible | CC0 | https://www.meshy.ai/posts/019bf574-5149-7fed-bd0b-5972e5aeb123 | 10.248, 1.500 | 256 |
| sunken | tượng kỵ sĩ | (trang không đặt tên) | wiek.mg | CC0 | https://www.meshy.ai/posts/019bbc55-b166-759f-bb39-9d328855dd34 | 701.800, 997 | 512 |
| sunken | cột vỡ | (trang không đặt tên) | MuiMui | CC0 | https://www.meshy.ai/posts/019b1cd4-c2a7-763a-a9ed-ca84356ba88f | 973.279, 647 | 256 |
| sunken | đá phủ rêu | (trang không đặt tên) | Yoana | CC0 | https://www.meshy.ai/posts/019f11f5-543c-70ce-81ca-3965bde3af41 | 394.170, 600 | 256 |
| sunken | đá phủ rêu nhỏ | (trang không đặt tên) | Sam_Xu | CC0 | https://www.meshy.ai/posts/0195f49f-7310-712c-a35c-a6fd3aea2a19 | 319.220, 600 | 256 |
| sunken | rong biển | Seaweed | kiltedactivist | CC0 | https://www.meshy.ai/posts/seaweed-01a1275d-54c9-777e-a6c7-33d9b9879a97 | 10.952, 666 | 256 |
| sunken | cụm rong sáng | (trang không đặt tên) | Tansy | CC0 | https://www.meshy.ai/posts/0196e3f7-9e2d-7d7e-ae00-c6374241b655 | 47.700, 792 | 256, tách phần tự phát sáng |
| sunken | chuông lớn trong khung | (trang không đặt tên) | splitty1981 | CC0 | https://www.meshy.ai/posts/019788f7-0507-7499-8abf-55b803ed2e0e | 539.911, 2.483 | 512 |
| sunken | đống xương | (trang không đặt tên) | Warface | CC0 | https://www.meshy.ai/posts/019c62a4-70e6-75de-814c-4fae2f840661 | 9.987, 692 | 256 |
| sunken | rương mục | (trang không đặt tên) | Bane227 | CC0 | https://www.meshy.ai/posts/019dc08e-b831-7ebb-8e70-a5d9aadbfaf6 | 725.749, 990 | 256 |
| sunken | thùng mục | Mossbound Barrel | mb10071980 | CC0 | https://www.meshy.ai/posts/01a11290-45fb-72ad-b24e-9b7a4dd942fe | 4.735.562, 888 | 256 |
| sunken | xác thuyền nhỏ | (trang không đặt tên) | ayushprajapati2703 | CC0 | https://www.meshy.ai/posts/019d4962-ee25-70ca-b523-be9a0c920a0f | 434.903, 1.992 | 256 |

### Bộ CC0 cũ còn dùng (lưới màu đỉnh trong <theme>.glb)

Mọi bộ dưới đây là CC0 1.0, đã lấy màu từ texture bảng màu KayKit hoặc màu vật liệu Kenney ghi vào màu đỉnh, đổi tông tối, đưa gốc về giữa đáy, thêm UV chiếu hộp theo mét để phủ vân đá.

| Bộ | Tác giả | Giấy phép | Nguồn gốc | Món dùng |
|---|---|---|---|---|
| KayKit Dungeon Remastered 1.0 | Kay Lousberg (kaylousberg.com) | CC0 | https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0 (`addons/kaykit_dungeon_remastered/Assets/gltf`, nhánh `main`) | tường bao `wall`, `wall_broken`, `wall_arched`, tường thấp `barrier_column`, đuốc gắn cột `torch_mounted` (ngọn lửa vẫn là FireKit), cờ phòng tinh anh `banner_patternA_red` |
| Kenney Nature Kit 2.1 | Kenney (kenney.nl) | CC0 | https://kenney.nl/assets/nature-kit | sỏi sát mép sân `stone_smallA`, `rock_smallA`, rong thấp sát mép `plant_flatTall`, khối đá vách hang `rock_tallA`, `rock_tallB`, `rock_largeD` |
| Kenney Space Kit | Kenney (kenney.nl) | CC0 | https://kenney.nl/assets/space-kit | khối đá vách hang `meteor_detailed` |

Giữ món cũ ở những chỗ trên vì: tường bao giữ cách làm cũ theo yêu cầu; sỏi, rong thấp sát mép là vật rất nhỏ lặp nhiều (mỗi phòng vài chục viên), dùng mẫu Meshy tối thiểu vài trăm tam giác mỗi viên sẽ vượt ngân sách 80.000 tam giác đạo cụ mỗi phòng; vách hang là tường bao của Hang Tinh Thể, gồm khoảng 90 khối mỗi phòng. Đuốc gắn cột giữ model cũ vì vị trí lửa FireKit khớp theo hình đuốc này, các mẫu đuốc Meshy tìm được là đuốc cầm tay, không gắn tường được.

Không còn dùng (đã bỏ khỏi bộ): các món KayKit Halloween Bits (cổng vòm, vòm, cây chết, xương, sọ, cọc sọ), các món Kenney còn lại (đá lớn, nấm, gốc cây, khúc gỗ, cây tán tối, bụi, tượng, hoa súng, tảng đá), cột KayKit `pillar`, `pillar_decorated`, `column`, gạch đổ `rubble_half`, `rubble_large`, cụm tinh thể và quả chuông tự dựng bằng hình tiện tròn.

Texture:

- Vân sáng đáy nước `public/assets/env/arena/water_caustic.png`: ảnh xám tự sinh bằng `tools/env/arena/gen_water_caustic.py` (nhiễu Worley lặp liền), tô màu lúc chạy bằng shader dải màu.
- Nhiễu cho tinh thể, nấm nhấp nháy dùng lại `public/assets/vfx/env_smoke.png` của FireKit (đã ghi ở nguồn của nhánh vfx).
- Sàn, đất ngoài, vân đá phủ món cũ, quầng sáng: vẽ bằng canvas trong `src/render/arena/textures.ts` và `floorTextures.ts`, không dùng ảnh ngoài.
- Rễ bò của Rừng Rễ Đen vẫn sinh bằng code (ống trơn trong `src/render/arena/roots.ts`); rễ lớn quanh gốc cây là mẫu Meshy ở bảng trên.

## Trại lửa và nhân vật phụ

File gốc được chuẩn hóa bằng `tools/env/camp/build-camp.cjs`, kết quả ở `public/assets/env/camp/` (`camp_kit.glb`, `camp_atlas0.webp`, `camp_atlas1.webp`) và `public/assets/npc/`. Đạo cụ và nhân vật chính của trại là mẫu cộng đồng Meshy (CC0 1.0, http://creativecommons.org/publicdomain/zero/1.0/, giấy phép ghi trên từng trang mẫu và ở điều 3.3 https://www.meshy.ai/terms-of-use). Vài món nhỏ còn lại là bộ CC0 cũ (KayKit, Kenney).

### Đạo cụ mẫu Meshy (lưới `<id>@tex<k>` trong camp_kit.glb, texture trong camp_atlas)

Đã sửa chung: giảm lưới bằng meshoptimizer (giữ đường nối UV), đặt gốc ở giữa đáy, phóng về mét, texture màu thu về 1024 (món lớn) hoặc 512, hạ sáng và độ bão hòa, gom vào hai atlas webp, bỏ texture pháp tuyến, kim loại, độ nhám.

| Món (id) | Tên mẫu | Tác giả | Giấy phép | Trang mẫu | Tam giác gốc, sau giảm | Texture |
|---|---|---|---|---|---|---|
| lò rèn có đe (mForge) | stylized blacksmith forge | t-rexy | CC0 | https://www.meshy.ai/posts/01982f6a-5306-74bb-8881-2573af0c8fd2 | 42.267, 5.000 | 1024 |
| xe hàng (mCart) | medieval apothecary cart (tên lấy từ lời nhắc, trang không đặt tên đủ) | frozenrein01 | CC0 | https://www.meshy.ai/posts/0199b2b8-d52e-786f-88d5-18f82d72c74e | 9.954, 4.268 | 1024 |
| lều vải (mTent) | Sunlit Camp Retreat | Illustros | CC0 | https://www.meshy.ai/posts/0195ca65-41d8-7866-b072-bbefc33e38f8 | 186.873, 3.942 | 1024 |
| cờ hội (mBanner) | A stylized medieval war banner (tên lấy từ lời nhắc) | mato.hulla | CC0 | https://www.meshy.ai/posts/01985cee-460a-7de5-b5c1-01d7a1cd8e8d | 125.626, 2.482 | 512 |
| giá vũ khí (mRack) | Shadowforge Arsenal | abaddonant | CC0 | https://www.meshy.ai/posts/Shadowforge-Arsenal-01a06bcf-e955-7323-a562-1b35f790a86a | 9.745, 2.997 | 512 |
| cột đèn lồng (mLantern) | Rustic Lantern Post | 15756568954 | CC0 | https://www.meshy.ai/posts/01966a80-2e26-7905-92f8-08b8fab88b11 | 26.924, 2.000 | 512 |
| rương tiền (mChest) | create an ornate pirate chest (tên lấy từ lời nhắc) | drbaker171 | CC0 | https://www.meshy.ai/posts/0196933c-7230-7307-be41-6baf67d4e813 | 10.000, 2.686 | 512 |
| thùng và hòm gỗ (mCrates) | Crates and Barrel (tên lấy từ lời nhắc) | 2581072811 | CC0 | https://www.meshy.ai/posts/01969f73-a5d0-7962-ac20-3fc58618ce44 | 17.858, 2.999 | 512 |
| bệ đá khắc ấn có nến (mAltar) | Mystical Altar | ejrcomics | CC0 | https://www.meshy.ai/posts/mystical-altar-01a0681b-fbe5-7494-ae67-e0cd2b3795b9 | 4.192, 2.998 | 512 |
| vòng đá và củi hố lửa (mFirePit) | Campfire Setup | IfNode | CC0 | https://www.meshy.ai/posts/01980dcf-adc0-7f27-a273-1924da448fa9 | 10.000, 2.620 | 512 |
| khúc gỗ ngồi (mLog) | Log Slice | scholtz.erik | CC0 | https://www.meshy.ai/posts/019977b7-93a8-70bf-9bd5-55f22509bf4b | 185.047, 1.500 | 512 |
| đống củi (mFirewood) | Stacked Firewood | 15756568954 | CC0 | https://www.meshy.ai/posts/01966acc-6f02-75b1-bcc6-26b15524da0b | 48.594, 2.499 | 512 |
| đá tảng (mRock) | stone from survival game | flybomb4 | CC0 | https://www.meshy.ai/posts/0198472e-37ca-7173-85e7-37061ea97e59 | 17.768, 1.000 | 512 |
| cây khô gần trại (mDeadTree) | desert dead tree | 6404342001122 | CC0 | https://www.meshy.ai/posts/0197907b-8f11-77ca-b50c-bd21cfbfad9c | 10.000, 1.388 | 512 |

### Đạo cụ CC0 cũ còn dùng (lưới màu đỉnh trong camp_kit.glb)

| Bộ | Tác giả | Giấy phép | Nguồn gốc | Món dùng |
|---|---|---|---|---|
| KayKit Medieval Hexagon Pack 1.0 | Kay Lousberg (kaylousberg.com) | CC0 | https://github.com/KayKit-Game-Assets/KayKit-Medieval-Hexagon-Pack-1.0 | đá nhỏ `rock_single_A,B,D` (sỏi rải, than hồng hố lửa), thông xa `tree_single_B` |
| KayKit Halloween Bits 1.0 | Kay Lousberg | CC0 | https://github.com/KayKit-Game-Assets/KayKit-Halloween-Bits-1.0 | cây khô xa `tree_dead_large/medium/small`, nến `candle_triple` (ngọn lửa nến do script thêm) |
| Kenney Survival Kit 2.0 | Kenney (kenney.nl) | CC0 | https://kenney.nl/assets/survival-kit | gốc cây `tree-trunk` |
| Kenney Nature Kit 2.1 | Kenney (kenney.nl) | CC0 | https://kenney.nl/assets/nature-kit | gốc cây cũ `stump_old`, nấm `mushroom_redGroup`, `mushroom_tanGroup`, bụi `plant_bushLarge`, cỏ `grass_large`, thông tối `tree_pineTallA_detailed`, cây gầy `tree_thin_dark` |

### Nhân vật phụ (public/assets/npc)

Mẫu cộng đồng Meshy, đưa vào workspace Meshy, remesh (nếu nặng) và rig Humanoid trên trang web Meshy (không tốn credit), thêm hai động tác từ thư viện Meshy (một idle lặp, một động tác phụ dùng cả khi được gọi tới). Script chỉ giữ hai clip (đổi tên `idle`, `fidget`), bỏ texture pháp tuyến, kim loại, thu texture màu về 1024 webp, nén lưới.

| Nhân vật | Tên mẫu | Tác giả | Giấy phép | Trang mẫu | Đã sửa |
|---|---|---|---|---|---|
| Lão Khấu (smith) | Medieval Armorer | nikolas | CC0 | https://www.meshy.ai/posts/019818cf-41ca-7f99-ad97-cf79410683fa | remesh trên Meshy 209.548 còn 16.688 tam giác, rig, động tác Idle và Confused Scratch |
| Tịch Nguyệt (keeper) | Mystic Wanderer | richard.imp | CC0 | https://www.meshy.ai/posts/019c37aa-5756-7a32-a2d4-51bac38b81be | remesh trên Meshy 578.837 còn 16.174 tam giác, rig, động tác Idle 3 và Formal Bow |
| Mụ Xích (merchant) | #PBR#, Old witch | zak.t.thorpe | CC0 | https://www.meshy.ai/posts/0198f6e6-be23-79cb-a37c-fcebee22ab87 | giữ 20.750 tam giác, rig, động tác Idle 1 và Wave One Hand |

Lửa trại, khói, tàn lửa, sương dùng texture của FireKit (đã ghi ở nguồn của nhánh vfx). Đất, trời, trăng của trại vẫn vẽ bằng canvas trong `src/render/camp/campTextures.ts`.

## Tranh truyện, chân dung, ảnh Codex

### Ảnh

Các ảnh dưới đây (trừ bốn chân dung nhân vật ghi riêng ở bảng sau) do GPT Image (OpenAI) tạo riêng cho dự án, không dùng ảnh tải về,
không dùng Meshy. Phong cách chung: tranh mực tàu u tối, điểm đỏ thẫm và bạc, không chữ. Cắt và nén bằng Pillow.

| File | Nội dung | Kích thước |
|---|---|---|
| public/assets/story/prologue.webp | Dạ Liêm tỉnh dậy giữa sáu cái xác, trăng đỏ bị cắn | 1280x720 |
| public/assets/story/ch1_intro.webp | Lối vào Rừng Rễ Đen, Mộc Ma đứng canh cổng | 1280x720 |
| public/assets/story/ch1_outro.webp | Dạ Liêm quỳ với đôi liềm dính máu, bóng sáu đồng đội | 1280x720 |
| public/assets/story/ch2_intro.webp | Hang tinh thể, bóng người thầy trong mặt đá | 1280x720 |
| public/assets/story/ch2_outro.webp | Ảnh Sát Vô Danh hấp hối, lá lệnh niêm phong | 1280x720 |
| public/assets/story/ch3_intro.webp | Thành Chìm giữa hồ đen, Người Canh Thành trên tháp | 1280x720 |
| public/assets/story/ch3_outro.webp | Người Canh Thành gục, cầu thang xuống tầng bốn | 1280x720 |
| public/assets/codex/<archetype>.webp | Ảnh đại diện quái trong Codex (sinh theo tấm ghép 3x2 rồi cắt) | 256x256 |

Chân dung nhân vật không còn là tranh GPT: kết xuất từ chính model 3D trong game (cùng vật liệu chia bậc và viền mực,
ánh lửa trại ấm một bên, nền đêm đỏ thẫm) bằng trang src/render/dev/portraitShot.html, chụp qua Chrome headless.
Nguồn và giấy phép theo model gốc: ba nhân vật phụ là mẫu cộng đồng Meshy (CC0, xem mục trại lửa ở trên), Dạ Liêm là
model nhân vật chính của dự án (public/assets/hero/hero_fixed.glb).
Tham số chụp ghi ở đầu src/render/dev/portraitShot.ts.

| File | Nội dung | Kích thước |
|---|---|---|
| public/assets/story/npc_smith.webp | Chân dung Lão Khấu (public/assets/npc/smith.glb) | 384x384 |
| public/assets/story/npc_keeper.webp | Chân dung Tịch Nguyệt (public/assets/npc/keeper.glb) | 384x384 |
| public/assets/story/npc_merchant.webp | Chân dung Mụ Xích (public/assets/npc/merchant.glb) | 384x384 |
| public/assets/ui/hero_avatar.webp | Ảnh đại diện Dạ Liêm (public/assets/hero/hero_fixed.glb, tư thế idle_combat) | 384x384 |

### Chữ

Cốt truyện, mảnh ký ức, thoại, mô tả codex và bản dịch tiếng Anh (src/ui/i18n/contentEn.ts) viết riêng cho
dự án. Tên nhân vật phụ thêm vào: Lục Trầm, Mạc Tứ, A Sương (tiểu đội), Thẩm Khuyết (người thầy, nay là
Ảnh Sát Vô Danh). Không lấy tên riêng hay câu chữ từ game hoặc truyện khác.

## Nhạc nền và âm thanh

### Nhạc nền

Cả năm bản đều tải từ OpenGameArt, trang gốc ghi giấy phép CC0 (public domain, dùng thương mại được, không bắt buộc ghi công).
Ghi công dưới đây là để tôn trọng tác giả. Không dùng bản nào có giấy phép CC-BY-SA, GPL hay không rõ giấy phép.

Xử lý chung (đều bằng script của ffmpeg-skill: cut.py, join.py, audio.py, loudness.py): cắt ra một đoạn lặp, nối đuôi vào đầu
bằng crossfade nếu bản gốc không tự lặp, chuẩn hóa độ to hai lượt (loudnorm tuyến tính, không nén động), resample 44,1 kHz,
xuất OGG Vorbis và M4A (AAC) dự phòng. Bốn bản chiến đấu ở -20 LUFS, bản trại ở -23,4 LUFS (bản gốc ít đỉnh, đẩy lên nữa thì
loudnorm phải nén). Trong game hệ số TRACK_GAIN (src/audio/music.ts) hạ bốn bản chiến đấu 3 dB cho mọi bản cùng mức, thấp hơn SFX.

| File | Dùng cho | Bản gốc | Tác giả | Giấy phép | Đường dẫn gốc | Đã cắt, sửa |
|---|---|---|---|---|---|---|
| public/assets/music/camp.ogg, camp.m4a | Trại lửa | Self Discipline | Tsorthan Grove | CC0 | https://opengameart.org/content/self-discipline | Bản gốc 105 s, nhịp lặp 16 s, có đoạn kết mờ dần. Lấy 0 đến 96 s (6 chu kỳ), nối 1,5 s đầu đoạn kết (94 đến 97,5 s) vào đầu bằng crossfade 1,5 s. Vòng lặp 96 s, 96 kbps, 0,88 MB |
| public/assets/music/forest.ogg, forest.m4a | Chiến đấu chapter 1 (Rừng Rễ Đen) | Cynic Battle Loop (bản lặp của Battle Theme A) | Ferk, nhạc gốc của cynicmusic (Alex Smith) | CC0 | https://opengameart.org/content/cynic-battle-loop (gốc: https://opengameart.org/content/battle-theme-a) | Bản gốc đã lặp liền, giữ nguyên 92,08 s, chỉ chuẩn hóa và nén 96 kbps, 1,05 MB |
| public/assets/music/crystal.ogg, crystal.m4a | Chiến đấu chapter 2 (Hang Tinh Thể) | Crystal Cave (song18) | cynicmusic | CC0 | https://opengameart.org/content/crystal-cave-song18 | Bản gốc 49,6 s, 2 giây cuối mờ dần. Giải mã ra WAV, lấy 0 đến 46,5 s, nối đoạn 46,5 đến 49 s vào đầu bằng crossfade 1 s. Vòng lặp 48 s, 96 kbps, 0,38 MB |
| public/assets/music/sunken.ogg, sunken.m4a | Chiến đấu chapter 3 (Thành Chìm) | Epic March Loop (The March of Devil's Dome, bản lặp) | Eldritch Grim | CC0 | https://opengameart.org/content/epic-march-loop | Bản gốc đã lặp liền, giữ nguyên 43,58 s, 96 kbps, 0,51 MB |
| public/assets/music/boss.ogg, boss.m4a | Phòng boss (cả ba chapter) | Epic Boss Battle [Seamlessly Looping] | Juhani Junkala (đăng bởi SubspaceAudio) | CC0 | https://opengameart.org/content/boss-battle-music | Bản gốc đã lặp liền, giữ nguyên 123,43 s. Nén 92 kbps (thấp hơn mức 96 một chút) để file dưới 1,5 MB: 1,36 MB OGG, 1,45 MB M4A |

Số đo sau khi xuất (loudness.py --measure-only, OGG): camp -23,5 LUFS đỉnh -1,8 dBTP; forest -20,1 LUFS đỉnh -7,8; crystal
-20,1 LUFS đỉnh -5,5; sunken -20,1 LUFS đỉnh -8,5; boss -20,1 LUFS đỉnh -8,7. Chỗ nối vòng lặp đo bằng bước nhảy mẫu đầu so với
mẫu cuối, chia cho bước nhảy lớn thông thường (phân vị 99): mọi file dưới 0,8 (dưới 1 là không nghe ra tiếng tách).

Ứng viên đã xem nhưng không dùng: Oriental Somber, Orient Peace Valley, Asianoriental1 (Tozan, CC0, chất Á Đông nhưng bản
OGG chỉ 16 kHz, 39 đến 88 kbps, dựng từ MIDI); Dark Shrine Loop (qubodup, yd, CC0, dự phòng cho trại nếu muốn bớt chất Á Đông);
Dark Forest Theme (cynicmusic, CC0, u tối hơn nhưng không phải nhạc chiến đấu); Determined Pursuit (Emma_MA, CC0, dự phòng cho boss).
### SFX

Mọi SFX mới đều tổng hợp bằng code trong tools/sfx/gen_sfx.py (numpy, scipy), không dùng âm thu sẵn hay tải về.
Đợt Phase 4: run_victory, run_defeat, boss_phase, room_clear, chest_open, chest_rare, memory_unlock, page_turn, explode,
crystal_rise, water_column, shield_block, harpoon_throw, knife_throw.

## Texture hiệu ứng

Không tải tài sản ngoài. Mọi ảnh mới do GPT Image (OpenAI) tạo riêng cho dự án,
ngày 2026-11-16, xử lý bằng `tools/vfx/process_hazard_fx.py`. Quyền dùng: theo điều khoản OpenAI, người dùng sở hữu ảnh tạo ra.

Mọi lời nhắc đều kèm đoạn chung: "Strictly grayscale VFX texture for a game engine: pure solid black background,
the effect itself rendered only in white and shades of grey, brightness means density and glow. No color, no text,
no grid lines, no borders. Painterly realistic volumetric look like high-end hand-painted game VFX."

| File trong `public/assets/vfx` | Ảnh gốc | Lời nhắc (tóm tắt) |
|---|---|---|
| `fx_burst.webp` | `burst.png` | Flipbook 4x4, 16 khung vụ nổ: chớp lõi nhỏ, khối mây cuộn nổ nhanh có lõi nóng sáng, lớn chậm lại và xám dần, rã thành sợi mỏng |
| `fx_smoke.webp` | `smoke.png` | Flipbook 4x4, cụm khói bụi mềm: cụm đặc nhỏ, phồng thành đám mây tròn có viền sáng, loang ra rồi tan |
| `fx_splash.webp` | `splash.png` | Flipbook 4x4, cột nước nhìn ngang: vương miện nước bắn, cột nước cao sủi bọt, đổ xuống thành mảng và giọt, tan còn bụi nước. Đáy mỗi khung ở mép dưới ô |
| `fx_crystal.webp` | `crystal.png` | Flipbook 4x4, cụm gai tinh thể nhìn ngang: mảnh nhọn đâm lên, cụm 5 đến 7 gai sắc cạnh có khúc xạ, nứt sáng, vỡ thành mảnh bay và bụi lấp lánh |
| `fx_props.webp` ô 0 đến 3 | `weapons.png` | Lưới 2x2: mảnh tinh thể dài sắc, lao sắt có ngạnh, dao phi cong cán quấn vải, túi bào tử nấm phồng có lỗ |
| `fx_props.webp` ô 4 đến 7 | `debris.png` | Lưới 2x2: tảng đá vỡ, cụm đá vụn, cục thịt nhầy ướt (trừu tượng), giọt nước lớn |
| `fx_props.webp` ô 8 đến 11 | `singles.png` | Lưới 2x2: bóng sát thủ trùm mũ lao tới chém chéo (viền sáng), vết nứt đất nhìn từ trên, cầu nước xoáy, vệt chém chéo cong |

Dùng lại texture cũ: atlas hạt `spark.png`, `crescent.png` (ô sao tia, trăng khuyết) và các ô vẽ bằng code
(glow, streak, ring, shock, ember) cho chớp sáng, tia văng, vòng chấn.

# Phase 5

## Thư viện mã QR (đóng gói vào bản build, chạy offline)

| Gói | Phiên bản | Tác giả | Giấy phép | Dùng cho |
| --- | --- | --- | --- | --- |
| `qrcode-generator` | 2.0.4 | Kazuhiko Arase | MIT | Vẽ mã QR của mã mời co-op (`src/net/qr.ts`) |
| `jsqr` | 1.4.0 | Cosmo Wolfe | Apache-2.0 | Quét mã QR bằng camera khi trình duyệt không có BarcodeDetector (nạp lười) |

"QR Code" là nhãn hiệu đã đăng ký của DENSO WAVE INCORPORATED.

Cách nén thông tin kết nối WebRTC thành mã ngắn tham khảo ý tưởng "minimum viable SDP" của
https://github.com/fippo/minimal-webrtc và https://github.com/ntsd/sdp-compact, mã trong `src/net/sdpCodec.ts` viết mới.

## Ảnh màn Trang bị và Nguyệt Ấn (public/assets/ui)

Do GPT Image (OpenAI) tạo riêng cho dự án, không dùng ảnh tải về. Xử lý bằng tools/ui/process_ui_art.py.

| File | Nội dung | Kích thước |
|---|---|---|
| public/assets/ui/equip_icons.webp | 18 món trang bị vẽ màu nét mực, lưới 6x3 (cột theo ô đồ) | 960x480 |
| public/assets/ui/sigil_glyphs.webp | 17 ký hiệu nút cây Nguyệt Ấn và 1 ô dự phòng, trắng có alpha | 768x384 |
| public/assets/ui/sigil_board.webp | Vòng ấn Huyết Nguyệt làm nền bảng Nguyệt Ấn, trắng có alpha | 800x800 |
| public/assets/ui/hero_ink.webp | Dạ Liêm nét mực đứng thẳng, nền giữa màn Trang bị, trắng có alpha | 480x720 |
