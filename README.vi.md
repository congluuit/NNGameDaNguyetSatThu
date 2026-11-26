<p align="center">
  <img src="docs/media/banner.jpg" alt="Nguyệt Dạ Sát Thủ" width="100%" />
</p>

<p align="center">
  <b>Nguyệt Dạ Sát Thủ</b> là game hành động roguelite góc nhìn từ trên xuống, chạy hoàn toàn trên trình duyệt.<br/>
  Viết bằng Babylon.js 9 và TypeScript. Chơi offline như một ứng dụng PWA, co-op tối đa 4 người qua mạng LAN bằng WebRTC, không cần server.
</p>

<p align="center">
  <a href="README.md">English</a>
</p>

<p align="center">
  <img src="docs/media/gameplay.gif" alt="Gameplay" width="720" />
  <br/>
  <sub>Bản xem nhanh. Clip đầy đủ 42 giây có tiếng: <a href="docs/media/gameplay.mp4">docs/media/gameplay.mp4</a></sub>
</p>

## Giới thiệu

Bạn vào vai Dạ Liêm, sát thủ mang Huyết Nguyệt Ấn bị cấm, chém đường xuống từng tầng của Vực.
Mỗi ải gồm 10 phòng: dọn quái, chọn 1 trong 3 ân thưởng, sang phòng kế, phòng cuối là boss hai giai đoạn.
Hết lượt thì về trại lửa nâng trang bị, mở cây Nguyệt Ấn, mở rương, đọc lại mảnh ký ức.

Repo này mở ra để ai đang làm game hành động thời gian thực trên web có thể tham khảo: cách tách phần mô phỏng
tất định khỏi phần hiển thị, cách điều khiển "cảm giác đánh" bằng dữ liệu, và cách thêm co-op LAN không server
lên trên nền đó.

![Ảnh trong game](docs/media/screens.jpg)

## Tính năng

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

## Công nghệ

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

## Kiến trúc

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

## Chơi ngay trên máy (không cần biết code)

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

## Chạy cho lập trình viên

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

## Điều khiển

| Việc | Bàn phím, chuột | Cảm ứng |
|---|---|---|
| Di chuyển | WASD hoặc phím mũi tên | Cần ảo bên trái |
| Đánh thường | Chuột trái | Nút đánh |
| Lướt | Space | Nút lướt |
| Skill 1, 2, 3 | Q, E, R | Nút skill |
| Chiêu cuối Huyết Nguyệt | F | Nút chiêu cuối |

## Ghi công và giấy phép

- **Mã nguồn** theo [giấy phép MIT](LICENSE).
- **Hình ảnh tự làm** cho game (model nhân vật chính, tranh truyện, ảnh UI, texture VFX, ảnh codex và chân dung)
  cùng SFX tổng hợp thuộc bản quyền tác giả. Bạn được dùng để chạy và học từ repo này, nhưng vui lòng không đem
  sang dự án khác.
- **Tài nguyên bên thứ ba** giữ giấy phép gốc: model KayKit, Quaternius, Kenney, Tennessippi (CC0), mẫu cộng đồng Meshy
  (CC0, rig và animation làm bằng [Meshy](https://www.meshy.ai)), nhạc CC0 từ OpenGameArt, font Be Vietnam Pro và
  Shantell Sans (SIL OFL 1.1). Thư viện: `qrcode-generator` (MIT), `jsqr` (Apache-2.0).
  Danh sách đầy đủ kèm nguồn ở [docs/ASSET_CREDITS.md](docs/ASSET_CREDITS.md).
- Nhạc trong clip xem thử là "Metal Cinematic Trailer" của ikoliks (Pixabay Content License).
