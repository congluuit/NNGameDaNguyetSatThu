<p align="center">
  <img src="docs/media/banner.jpg" alt="Nguyệt Dạ Sát Thủ" width="100%" />
</p>

<p align="center">
  <b>Nguyệt Dạ Sát Thủ</b> là game hành động roguelite góc nhìn từ trên xuống, chạy hoàn toàn trên trình duyệt.<br/>
  <i>A top-down action roguelite that runs entirely in the browser.</i>
</p>

<p align="center">
  <a href="#tiếng-việt">Tiếng Việt</a> &nbsp;|&nbsp; <a href="#english">English</a>
</p>

<p align="center">
  <img src="docs/media/gameplay.gif" alt="Gameplay" width="720" />
  <br/>
  <sub>Clip đầy đủ 42 giây có tiếng / Full 42 s clip with sound: <a href="docs/media/gameplay.mp4">docs/media/gameplay.mp4</a></sub>
</p>

## Tiếng Việt

Viết bằng Babylon.js 9 và TypeScript. Chơi offline như một ứng dụng PWA, co-op tối đa 4 người qua mạng LAN bằng WebRTC, không cần server.

### Giới thiệu

Bạn vào vai Dạ Liêm, sát thủ mang Huyết Nguyệt Ấn bị cấm, chém đường xuống từng tầng của Vực.
Mỗi ải gồm 10 phòng: dọn quái, chọn 1 trong 3 ân thưởng, sang phòng kế, phòng cuối là boss hai giai đoạn.
Hết lượt thì về trại lửa nâng trang bị, mở cây Nguyệt Ấn, mở rương, đọc lại mảnh ký ức.

Repo này mở ra để ai đang làm game hành động thời gian thực trên web có thể tham khảo: cách tách phần mô phỏng
tất định khỏi phần hiển thị, cách điều khiển "cảm giác đánh" bằng dữ liệu, và cách thêm co-op LAN không server
lên trên nền đó.

![Ảnh trong game](docs/media/screens.jpg)

### Tính năng

- **Chiến đấu**: chuỗi 4 đòn, lướt bất tử, ba skill và chiêu cuối Huyết Nguyệt Thực. Đâm lưng, đánh dấu rồi kết liễu,
  combo, dừng hình riêng từng thực thể, rung camera tích lũy, bộ đệm phím và khoảng hủy đòn.
- **Cấu trúc lượt chơi**: 3 chapter, 9 ải, 20 loại quái có đòn ba pha kèm vạch báo, tinh anh và boss,
  23 ân thưởng trong lượt (biến thể chiêu, vòng nguyên tố, chỉ số), Chapter Traits và chấm 3 sao.
- **Ngoài trận**: 6 ô trang bị với 5 độ hiếm, cây Nguyệt Ấn 17 nút, rương có bảo hiểm, Codex,
  21 mảnh ký ức, tranh truyện, thoại ở trại lửa. Lưu bằng IndexedDB, xuất và nhập dạng chữ để chuyển máy.
- **Co-op LAN**: WebRTC DataChannel, thông tin kết nối nén vào mã QR (khoảng 120 ký tự), máy chủ phòng chạy sim duy nhất,
  gửi snapshot nén delta 30 lần mỗi giây, hồi sinh đồng đội, mỗi người tự chọn ân thưởng. Không cần server tín hiệu, không cần STUN.
- **Hình và tiếng**: đổ bóng chia bậc kèm viền mực, texture VFX đen trắng được tô màu lúc chạy bằng shader dải màu,
  SFX tổng hợp bằng code, nhạc CC0, giao diện tiếng Việt và tiếng Anh.
- **Chạy được nhiều nơi**: bàn phím chuột hoặc cảm ứng, cài như PWA với service worker tự cập nhật, ba mức chất lượng đồ họa.

### Công nghệ

| Phần | Dùng |
|---|---|
| Engine | [Babylon.js 9](https://www.babylonjs.com/) (`@babylonjs/core`, import theo module để tree-shake) |
| Ngôn ngữ | TypeScript strict (`exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`) |
| Build, dev server | Vite 8 |
| Test | Vitest, chạy sim không giao diện bằng Node (khoảng 440 test) |
| UI | HTML và CSS thuần phủ trên canvas, không dùng framework |
| Mạng | WebRTC DataChannel, QR bằng `qrcode-generator` và `jsqr` |
| Lưu | IndexedDB, dự phòng localStorage |
| Offline | Service worker tự viết, bảng phiên bản điền lúc build |
| Công cụ asset | Script Node (glTF-Transform, meshoptimizer) và Python (Pillow, numpy, scipy) trong `tools/` |

### Kiến trúc

Phần mô phỏng không biết gì về màn hình. Mọi thứ nhìn thấy và nghe thấy đều phản ứng theo sự kiện do sim phát ra,
nên làm co-op chỉ còn là gửi lệnh đi một chiều và gửi trạng thái về chiều kia.

```mermaid
flowchart LR
  input["input/<br/>bàn phím, chuột, cảm ứng"] -->|InputCommand| sim
  net["net/<br/>co-op WebRTC"] -->|InputCommand từ máy khác| sim
  sim["sim/ + data/<br/>bước cố định 60 Hz<br/>RNG có seed, không DOM"] -->|SimEvent| bus((bus sự kiện))
  bus --> render["render/<br/>scene Babylon"]
  bus --> vfx["vfx/"]
  bus --> audio["audio/"]
  bus --> ui["ui/<br/>HUD HTML"]
  sim -->|WorldSnapshot| net
  meta["meta/<br/>lưu game, trang bị, ấn"] --> sim
```

| Thư mục | Chứa gì |
|---|---|
| `src/sim` | Luật chơi thuần: thực thể, chiến đấu, AI quái, điều phối lượt chơi. Không Babylon, không DOM, không `Math.random`. Canh bằng `tsconfig.sim.json` và một test ranh giới |
| `src/data` | Mọi con số chỉnh được: đòn đánh, quái, ân thưởng, ải, trang bị, cây ấn, khóa chữ truyện |
| `src/render` | Scene Babylon, hiển thị nhân vật và quái, trộn animation, phòng đấu, trại lửa, viền mực |
| `src/vfx`, `src/audio` | Hiệu ứng và âm thanh, chạy theo `SimEvent` |
| `src/ui` | HUD, menu, các màn ở trại, đa ngôn ngữ, bộ hiệu ứng "juice" |
| `src/input` | Gộp bàn phím, chuột, cảm ứng thành một `InputCommand` cho mỗi người chơi |
| `src/net` | Phiên co-op, nén SDP, snapshot delta, QR |
| `src/meta` | File lưu, đồ rơi, rương, tiến trình |
| `src/game` | Ghép mọi phần, vòng lặp chính, tự đánh |
| `src/debug` | Bảng chỉnh trực tiếp và công cụ thử (`?debug`) |
| `sandbox/` | Các trang thử độc lập: VFX, HUD, trại lửa, giao diện co-op, xem nhân vật |
| `tools/` | Pipeline asset (model, bộ môi trường, SFX, VFX, ảnh UI) và bộ mô phỏng cân bằng |

Chi tiết hơn: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

### Chơi ngay trên máy (không cần biết code)

1. Cài [Node.js](https://nodejs.org) (bản LTS).
2. Tải repo này về (nút **Code** màu xanh, chọn **Download ZIP**) rồi giải nén.
3. Chạy file khởi động:
   - **Windows**: bấm đúp `play.bat`.
   - **macOS**: bấm đúp `play.command`. Lần đầu nếu máy chặn, bấm chuột phải vào file và chọn **Open**.
     Nếu báo file không chạy được, mở Terminal gõ `chmod +x play.command` một lần.
   - **Linux**: chạy `bash play.command`.

Lần đầu file sẽ cài thư viện và build game, xong tự mở trình duyệt. Nếu cổng mặc định (4173) đang bị chiếm,
file tự chuyển sang cổng trống kế tiếp. Giữ cửa sổ đó mở trong lúc chơi.

**iPhone, iPad, Android** không chạy được các file này nhưng vẫn chơi được: chạy file khởi động trên máy tính cùng
Wi-Fi, rồi mở địa chỉ `Network` mà nó in ra bằng Safari hoặc Chrome trên điện thoại.

### Chạy cho lập trình viên

Cần Node 22 trở lên.

```bash
npm install
npm run dev          # http://localhost:5173
```

| Lệnh | Việc |
|---|---|
| `npm run dev` | Chạy bản dev, có `window.__nst` trong console |
| `npm run dev:lan` | Bản dev HTTPS trên mạng LAN (cổng 5182), để điện thoại cùng Wi-Fi quét được mã QR co-op |
| `npm test` | Chạy test đơn vị và test mô phỏng |
| `npm run typecheck` | Kiểm kiểu toàn bộ và riêng phần sim không DOM |
| `npm run build` | Kiểm kiểu rồi build ra `dist/` |
| `npm run preview` | Phục vụ thư mục `dist/` |

Tham số URL hay dùng: `?seed=123` cố định bố cục, `?run` bỏ qua trại lửa, `?trial` mở sân thử chiến đấu,
`?debug` bật bảng chỉnh ở bản build.

Trang thử (khi chạy `npm run dev`): `/sandbox/fxdemo.html`, `/sandbox/hud-demo.html`, `/sandbox/camp-demo.html`,
`/sandbox/coop-demo.html`, `/sandbox/viewer.html`.

### Điều khiển

| Việc | Bàn phím, chuột | Cảm ứng |
|---|---|---|
| Di chuyển | WASD hoặc phím mũi tên | Cần ảo bên trái |
| Đánh thường | Chuột trái | Nút đánh |
| Lướt | Space | Nút lướt |
| Skill 1, 2, 3 | Q, E, R | Nút skill |
| Chiêu cuối Huyết Nguyệt | F | Nút chiêu cuối |

### Ghi công và giấy phép

- **Mã nguồn** theo [giấy phép MIT](LICENSE).
- **Hình ảnh tự làm** cho game (model nhân vật chính, tranh truyện, ảnh UI, texture VFX, ảnh codex và chân dung)
  cùng SFX tổng hợp thuộc bản quyền tác giả. Bạn được dùng để chạy và học từ repo này, nhưng vui lòng không đem
  sang dự án khác.
- **Tài nguyên bên thứ ba** giữ giấy phép gốc: model KayKit, Quaternius, Kenney, Tennessippi (CC0), mẫu cộng đồng Meshy
  (CC0, rig và animation làm bằng [Meshy](https://www.meshy.ai)), nhạc CC0 từ OpenGameArt, font Be Vietnam Pro và
  Shantell Sans (SIL OFL 1.1). Thư viện: `qrcode-generator` (MIT), `jsqr` (Apache-2.0).
  Danh sách đầy đủ kèm nguồn ở [docs/ASSET_CREDITS.md](docs/ASSET_CREDITS.md).
- Nhạc trong clip xem thử là "Metal Cinematic Trailer" của ikoliks (Pixabay Content License).

---

## English

Built with Babylon.js 9 and TypeScript. Plays offline as a PWA, supports up to 4 players over LAN with WebRTC, no server required.

### About

You play Dạ Liêm, an assassin carrying the forbidden Blood Moon Sigil, fighting down through the layers of the Abyss.
Each stage is a run of 10 rooms: clear the room, pick 1 of 3 rewards, move on, and face a two-phase boss at the end.
Between runs you return to the campfire to upgrade gear, grow the sigil tree, open chests and read recovered memories.

This repository is shared as a reference for anyone building a real-time action game for the web. It shows one way
to keep a deterministic simulation separate from rendering, to drive a lot of "game feel" from data, and to add
serverless LAN co-op on top of that.

### Features

- **Combat**: 4-hit combo, dash with i-frames, three skills and a Blood Moon ultimate. Backstab bonus, mark and
  execute, combo meter, per-entity hitstop, trauma camera shake, input buffering and cancel windows.
- **Run structure**: 3 chapters, 9 stages, 20 enemy types with three-phase telegraphed attacks, elites and bosses,
  23 in-run rewards (skill variants, elemental orbs, stats), chapter traits and 3-star ratings.
- **Meta progression**: 6 gear slots with 5 rarities, a 17-node sigil tree, gear chests with pity, a codex,
  21 memory fragments, story panels and campfire dialogue. Saves to IndexedDB, with export and import as text.
- **Co-op over LAN**: WebRTC DataChannel, connection info compressed into a QR code (about 120 characters),
  host-authoritative simulation with delta snapshots at 30 Hz, revives and per-player rewards. No signalling server and no STUN.
- **Look and sound**: toon shading with ink outlines, grayscale VFX textures colourised at runtime by a ramp shader,
  synthesised SFX, CC0 music, Vietnamese and English UI.
- **Runs everywhere**: keyboard and mouse or touch controls, installable PWA with an auto-updating service worker,
  three graphics quality levels.

### Tech stack

| Area | Choice |
|---|---|
| Engine | [Babylon.js 9](https://www.babylonjs.com/) (`@babylonjs/core`, tree-shaken module imports) |
| Language | TypeScript (strict, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`) |
| Build and dev server | Vite 8 |
| Tests | Vitest, running the simulation headless in Node (about 440 tests) |
| UI | Plain HTML and CSS over the canvas, no framework |
| Networking | WebRTC DataChannel, QR via `qrcode-generator` and `jsqr` |
| Storage | IndexedDB with localStorage fallback |
| Offline | Hand-written service worker, revision table injected at build time |
| Asset tooling | Node (glTF-Transform, meshoptimizer) and Python (Pillow, numpy, scipy) scripts in `tools/` |

### Architecture

The simulation knows nothing about the screen. Everything you see or hear is a reaction to events the simulation emits,
which is what makes co-op a matter of shipping inputs one way and snapshots the other.

```mermaid
flowchart LR
  input["input/<br/>keyboard, mouse, touch"] -->|InputCommand| sim
  net["net/<br/>WebRTC co-op"] -->|remote InputCommand| sim
  sim["sim/ + data/<br/>fixed 60 Hz step<br/>seeded RNG, no DOM"] -->|SimEvent| bus((event bus))
  bus --> render["render/<br/>Babylon scene"]
  bus --> vfx["vfx/"]
  bus --> audio["audio/"]
  bus --> ui["ui/<br/>HTML HUD"]
  sim -->|WorldSnapshot| net
  meta["meta/<br/>save, gear, sigils"] --> sim
```

| Folder | What lives there |
|---|---|
| `src/sim` | Game rules only: entities, combat, enemy AI, run director. No Babylon, no DOM, no `Math.random`. Enforced by `tsconfig.sim.json` and a boundary test |
| `src/data` | Every tunable number: moves, enemies, rewards, stages, gear, sigils, story text keys |
| `src/render` | Babylon scene, hero and enemy views, animation mixing, arenas, campfire, ink outlines |
| `src/vfx`, `src/audio` | Effects and sound, driven by `SimEvent` |
| `src/ui` | HUD, menus, camp screens, i18n, "juice" animation helpers |
| `src/input` | Keyboard, mouse and touch merged into one `InputCommand` per player |
| `src/net` | Co-op session, SDP compression, delta snapshots, QR |
| `src/meta` | Save file, loot, chests, progression |
| `src/game` | Wires everything together, main loop, auto battle |
| `src/debug` | Live tuning panel and dev tools (`?debug`) |
| `sandbox/` | Standalone test pages: VFX, HUD, camp, co-op UI, hero viewer |
| `tools/` | Asset pipelines (models, environment kits, SFX, VFX, UI art) and a balance simulator |

More detail, in Vietnamese: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

### Play it on your machine (no coding needed)

1. Install [Node.js](https://nodejs.org) (the LTS version).
2. Download this repository (green **Code** button, then **Download ZIP**) and unzip it.
3. Run the launcher:
   - **Windows**: double-click `play.bat`.
   - **macOS**: double-click `play.command`. If macOS blocks it the first time, right-click it and choose **Open**.
     If it says the file is not executable, run `chmod +x play.command` once in Terminal.
   - **Linux**: run `bash play.command`.

The first run installs dependencies and builds the game, then your browser opens it. If the default port (4173) is
already taken, the launcher moves to the next free port by itself. Keep the window open while you play.

**iPhone, iPad and Android** cannot run these scripts, but they can play: start the launcher on a computer on the same
Wi-Fi and open the `Network` address it prints in Safari or Chrome on the phone.

### Getting started (developers)

Requires Node 22 or newer.

```bash
npm install
npm run dev          # http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run dev` | Dev server. `window.__nst` is available in the console |
| `npm run dev:lan` | HTTPS dev server on your LAN (port 5182), so phones on the same Wi-Fi can scan co-op QR codes |
| `npm test` | Unit and simulation tests |
| `npm run typecheck` | Type check the whole project and the DOM-free simulation separately |
| `npm run build` | Type check, then build to `dist/` |
| `npm run preview` | Serve `dist/` |

Useful URL flags: `?seed=123` fixes the layout, `?run` skips the campfire, `?trial` opens the combat sandbox,
`?debug` enables the tuning panel in a production build.

Sandbox pages (with `npm run dev`): `/sandbox/fxdemo.html`, `/sandbox/hud-demo.html`, `/sandbox/camp-demo.html`,
`/sandbox/coop-demo.html`, `/sandbox/viewer.html`.

### Controls

| Action | Keyboard and mouse | Touch |
|---|---|---|
| Move | WASD or arrow keys | Left virtual stick |
| Attack | Left mouse button | Attack button |
| Dash | Space | Dash button |
| Skills 1, 2, 3 | Q, E, R | Skill buttons |
| Blood Moon ultimate | F | Ultimate button |

### Credits and license

- **Code** is released under the [MIT License](LICENSE).
- **Original art** made for this game (hero model, story panels, UI art, VFX textures, codex and portrait renders)
  and the synthesised sound effects are © the author. You may use them to run and study this repository,
  but please do not reuse them in other projects.
- **Third-party assets** keep their own licenses: KayKit, Quaternius, Kenney and Tennessippi models (CC0),
  Meshy community models (CC0, rigging and animation made with [Meshy](https://www.meshy.ai)), CC0 music from OpenGameArt,
  and the fonts Be Vietnam Pro and Shantell Sans (SIL OFL 1.1). Libraries: `qrcode-generator` (MIT), `jsqr` (Apache-2.0).
  The full list with sources is in [docs/ASSET_CREDITS.md](docs/ASSET_CREDITS.md).
- The music in the preview clip is "Metal Cinematic Trailer" by ikoliks (Pixabay Content License).
