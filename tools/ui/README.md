# tools/ui

## process_ui_art.py

Biến ảnh GPT image thành bốn tấm ảnh cho màn Trang bị và màn Nguyệt Ấn (nạp ở `src/ui/camp/art.ts`).

```
python tools/ui/process_ui_art.py <thư mục ảnh gốc> [thư mục ra, mặc định public/assets/ui]
```

Cần Python 3.10+, Pillow (có WebP), numpy, scipy.

| File gốc | Ra | Việc |
|---|---|---|
| `equip_sheet.png` | `equip_icons.webp` 960x480, ô 160 | Lưới 6x3 trên nền trắng. Cột theo `EQUIP_SLOTS`, hàng là món thứ mấy trong ô (bảng `ITEM_ROW` trong art.ts). Tách nền trắng theo vùng nối với mép ô (lỗ trắng lớn kín bên trong như lỗ đồng xu cũng tách), tách màu viền mực khỏi nền để không lộ viền sáng trên nền tối, cắt sát rồi đặt giữa ô |
| `sigil_glyphs.png` | `sigil_glyphs.webp` 768x384, ô 128 | Lưới 6x3 ký hiệu trắng trên nền đen, đọc theo hàng (`GLYPH_ORDER` trong art.ts). Trắng có alpha bằng độ sáng, CSS dùng làm mask rồi tô màu nhánh |
| `sigil_board.png` | `sigil_board.webp` 800x800 | Vòng ấn nền bảng Nguyệt Ấn, mask như trên |
| `hero_ink.png` | `hero_ink.webp` 480x720 | Dạ Liêm nét mực sau bảng chỉ số màn Trang bị, mask như trên |

Thêm món đồ hay nút ấn mới: vẽ thêm ô vào tấm gốc (hoặc tấm mới), sửa bảng chỉ số trong `art.ts`. Món chưa có ảnh vẫn
hiện biểu tượng SVG cũ.

Ảnh gốc lần đầu (2026-11-17) nằm ở `%WORK%\nanosatthu-ui-polish\raw`, lời nhắc ở `prompts.md` cùng thư mục.

## capture_codex.py

Chụp chân dung Codex (`public/assets/codex/<loại>.webp`, 384x384) từ chính model 3D của quái trong game, bằng Chrome
headless qua trang `src/render/dev/portraitShot.html?who=enemy&arch=<loại>`. Khung từng loại (clip, tư thế, tâm
khung, độ rộng, góc nhìn, đèn) ở bảng `ENEMY_FRAMING` trong `src/render/dev/portraitEnemy.ts`.

```
python tools/ui/capture_codex.py [--port 5180] [--only boss,elite] [--q "span=0.6&yaw=10"]
```

Cần dev server đang chạy. Tấm tổng hợp để soát ghi ở `%WORK%/nst-fixes/codex/codex_sheet.jpg`.
