// Nhịp khung hình: đo tần số làm tươi thật của màn hình (nhịp requestAnimationFrame) và giới hạn số khung vẽ
// mỗi giây theo cài đặt (0 là theo màn hình: 60, 90, 120, 144 Hz... trình duyệt cho bao nhiêu vẽ bấy nhiêu).
// Không dùng engine.maxFPS của Babylon: bộ đếm của nó bỏ nhầm khung khi nhịp rAF lệch vài phần mười mili giây
// quanh đúng mức giới hạn (màn 60 Hz, giới hạn 60), làm hình giật.

/** Dung sai nhịp rAF (ms): khung tới sớm hơn hạn trong khoảng này vẫn được vẽ. */
const JITTER_MS = 2;
/** Cửa sổ đo tần số màn hình, giây. */
const MEASURE_SEC = 1;

let rafCount = 0;
let rafElapsed = 0;
let measuredHz = 0;

/** Tần số làm tươi đo được (số lần rAF mỗi giây, làm tròn), 0 khi chưa đo xong. */
export function displayHz(): number {
  return measuredHz;
}

/**
 * Bộ giới hạn khung: gọi tick(dtMs) mỗi lần rAF, trả về số giây cần đưa cho khung vẽ (gộp cả các nhịp đã bỏ),
 * hoặc -1 nếu bỏ nhịp này.
 */
export class FrameLimiter {
  /** Số khung tối đa mỗi giây, 0 là không giới hạn. */
  cap = 0;
  private budget = 0;
  private pending = 0;

  tick(dtMs: number): number {
    const dt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
    measure(dt);
    this.pending += dt;
    if (this.cap > 0) {
      const min = 1000 / this.cap;
      this.budget += dt;
      if (this.budget < min - JITTER_MS) return -1;
      this.budget -= min;
      // Khựng lâu (tab ẩn, máy bận) thì bắt đầu lại, không vẽ dồn nhiều khung liền nhau.
      if (this.budget > min) this.budget = 0;
    } else {
      this.budget = 0;
    }
    const out = this.pending / 1000;
    this.pending = 0;
    return out;
  }
}

function measure(dtMs: number): void {
  // Bỏ các nhịp quá dài (tab ẩn, khựng nạp asset) để số đo là tần số màn hình chứ không phải độ giật.
  if (dtMs <= 0 || dtMs > 100) return;
  rafCount++;
  rafElapsed += dtMs / 1000;
  if (rafElapsed < MEASURE_SEC) return;
  measuredHz = Math.round(rafCount / rafElapsed);
  rafCount = 0;
  rafElapsed = 0;
}
