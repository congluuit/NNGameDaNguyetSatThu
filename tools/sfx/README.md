# Bộ sinh SFX

Tổng hợp toàn bộ hiệu ứng âm thanh bằng code (numpy, scipy, soundfile). Không có file thu âm nào. Lõi DSP lấy từ một dự án cũ của tác giả rồi chỉnh cho chất sát thủ song kiếm và trăng máu.

## Cách chạy

Cần Python 3.10 trở lên với `numpy`, `scipy`, `soundfile` (`pip install numpy scipy soundfile`). Bản soundfile trên pip đã kèm libsndfile có Vorbis, không cần ffmpeg.

```
python tools/sfx/gen_sfx.py                  # sinh lại toàn bộ vào public/assets/sfx/
python tools/sfx/gen_sfx.py hit_crit dash    # chỉ sinh vài âm, manifest được gộp chứ không ghi đè
python tools/sfx/gen_sfx.py --wav            # xuất WAV 16 bit thay vì OGG
python tools/sfx/gen_sfx.py --list           # liệt kê tên âm
```

Seed cố định, chạy lại cho ra đúng âm cũ: mẫu sau khi giải mã giống hệt từng bit. Riêng byte của file OGG vẫn đổi mỗi lần chạy vì libsndfile gắn số serial ngẫu nhiên cho luồng Ogg, nên git sẽ thấy file đổi dù âm không đổi. Toàn bộ mất khoảng 10 giây.

Sau khi ghi, script đọc lại từng file đã mã hoá và in thời lượng, đỉnh, RMS, trọng tâm phổ. File bị đánh dấu `LOI` nếu im lặng, bị clip, dài quá `max_dur`, có click ở mép, có DC, hoặc (với âm lặp) chỗ nối bị giật. Các biến thể của cùng một âm phải khác nhau đo được (lệch phổ, trọng tâm phổ hoặc thời lượng). Có lỗi thì mã thoát là 1.

## Đầu ra

- `public/assets/sfx/<ten>_<n>.ogg`: OGG Vorbis mono 44,1 kHz, quality khoảng 0,6, đỉnh khoảng -3 dBFS. Âm một biến thể không có hậu tố số.
- Mỗi file OGG (trừ âm lặp) có khoảng 3 ms lặng ở đầu. Đây là chủ ý: Vorbis gây pre-echo trước cú đánh đầu tiên, đệm lặng là hết click.
- `public/assets/sfx/manifest.json`, mỗi âm có:
  - `files`, `durations` (giây), `duration` (dài nhất)
  - `peakMs`: thời điểm biên độ lớn nhất trong từng file. Dùng để canh nhịp với hình ảnh, ví dụ `ult_start` phồng lên rồi mới bùng.
  - `volume`: âm lượng gợi ý 0 đến 1 (các file đều chuẩn hoá đỉnh nên cân âm lượng ở đây)
  - `cooldownMs`: khoảng chặn phát trùng gợi ý
  - `pick`: `random` (chọn ngẫu nhiên, tránh lặp lại file vừa phát), `index` (game chọn theo chỉ số, ví dụ `combo_tier_up` có 3 mốc), `loop` (phát lặp)
  - `loop`, `category`

`skill_whirl` là vòng lặp liền mạch 1,5 giây (nối đuôi vào đầu không giật). Khi bắt đầu và dừng nên ramp gain khoảng 10 đến 20 ms vì file không có fade.

## Thêm âm mới

1. Viết một hàm trong `gen_sfx.py` nhận `(v, rng)`, trả về mảng numpy. `v` là chỉ số biến thể từ 0, `rng` đã gieo seed riêng cho biến thể đó. Dùng `pick(v, a, b, c)` để đổi tham số theo biến thể.
2. Gắn decorator đăng ký:

   ```python
   @sfx("ten_am", seed=900, variants=3, volume=0.6, cooldown=60, max_dur=0.5, category="enemy")
   def ten_am(v, rng):
       dur = pick(v, 0.2, 0.22, 0.25)
       x = blade_swish(rng, dur, 1200, 5000, 2000)
       x = reverb(x, rng, rt=0.2, wet=0.1)
       return finish(x, fade_out=0.02)
   ```

   `seed` phải khác các âm khác (biến thể dùng `seed * 10 + v`). `max_dur` là ngưỡng kiểm tra dài bất thường, tính cả đuôi reverb.
3. Luôn kết thúc bằng `finish()` (cắt lặng đầu đuôi, fade, chuẩn hoá). Âm lặp dùng `periodic_render()` và `finish_loop()`, xem `skill_whirl`.
4. Chạy `python tools/sfx/gen_sfx.py ten_am` và đọc bảng số liệu.

Khối dựng có sẵn: trong `sfxcore.py` (noise, envelope, `svf` lọc quét, `formant`, `fm_bell`, `fm_tone`, `partials`, `gong`, `roar_voice`, `reverb`, `grains`...) và ở đầu `gen_sfx.py` (`blade_swish`, `blade_ring`, `mini_cut`, `blood_splat`, `heartbeat`).
