/**
 * Chuyển động "có lực" cho giao diện, dựng trên Web Animations API (không thư viện ngoài):
 * nảy (punch), rung (shake), đóng dấu (slam), bật vào (popIn), đếm số chạy (countUp), chữ bay lên
 * (floatText), chớp màn (flashScreen) và nhóm hẹn giờ hủy được (Sequence).
 *
 * Nguyên tắc rút từ các bài "game feel":
 * - Mỗi thao tác có một nhịp chuẩn bị ngắn (thu lại, rung, sáng dần) rồi mới bùng, để mắt kịp chờ.
 * - Bùng thì vượt quá (scale 1.3 rồi 0.94 rồi 1), không dừng cứng.
 * - Thứ quan trọng hơn thì lâu hơn, to hơn, nhiều lớp hơn; thứ lặp lại nhiều (giữ nút nâng cấp) thì nhỏ và nhanh.
 *
 * Dùng thuộc tính rời scale, rotate, translate nên chồng được lên transform sẵn có của phần tử
 * (ví dụ translateX(-50%) để căn giữa) mà không phá bố cục.
 */

/** Người dùng xin giảm chuyển động, hoặc trang thử đang ở chế độ chụp ảnh (?still). */
export function reducedMotion(): boolean {
  if (typeof document === "undefined") return true;
  if (document.documentElement.classList.contains("still")) return true;
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Đường cong vượt quá kiểu lò xo, dùng chung. */
export const EASE_BACK = "cubic-bezier(0.2, 1.5, 0.4, 1)";
export const EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)";
export const EASE_IN = "cubic-bezier(0.55, 0, 0.9, 0.4)";

function play(el: Element, frames: Keyframe[], opts: KeyframeAnimationOptions): Animation | null {
  if (!(el instanceof HTMLElement || el instanceof SVGElement) || reducedMotion()) return null;
  try {
    return el.animate(frames, opts);
  } catch {
    return null;
  }
}

export interface PunchOpts {
  /** Độ phồng ở đỉnh. */
  scale?: number;
  ms?: number;
  delay?: number;
  /** Nghiêng nhẹ lúc phồng (độ). */
  rot?: number;
}

/** Nảy: phồng vượt rồi co nhẹ rồi về. Dùng cho số vừa tăng, ô vừa nâng cấp. */
export function punch(el: Element, o: PunchOpts = {}): Animation | null {
  const s = o.scale ?? 1.28;
  const r = o.rot ?? 0;
  return play(
    el,
    [
      { scale: String(s), rotate: `${r}deg` },
      { scale: String(1 - (s - 1) * 0.22), rotate: `${-r * 0.4}deg`, offset: 0.45 },
      { scale: "1", rotate: "0deg" },
    ],
    { duration: o.ms ?? 360, delay: o.delay ?? 0, easing: "ease-out" },
  );
}

export interface ShakeOpts {
  /** Biên độ ban đầu (px), tắt dần. */
  amp?: number;
  ms?: number;
  delay?: number;
  /** Số nhịp rung. */
  beats?: number;
}

/** Rung tắt dần (trauma shake): lệch ngẫu nhiên, mỗi nhịp nhỏ hơn nhịp trước. */
export function shake(el: Element, o: ShakeOpts = {}): Animation | null {
  const amp = o.amp ?? 6;
  const beats = o.beats ?? 9;
  const frames: Keyframe[] = [];
  for (let i = 0; i < beats; i++) {
    const k = 1 - i / beats;
    const a = amp * k * k;
    const x = (Math.random() * 2 - 1) * a;
    const y = (Math.random() * 2 - 1) * a * 0.6;
    frames.push({ translate: `${x.toFixed(1)}px ${y.toFixed(1)}px` });
  }
  frames.push({ translate: "0px 0px" });
  return play(el, frames, { duration: o.ms ?? 380, delay: o.delay ?? 0, easing: "linear" });
}

export interface SlamOpts {
  /** Cỡ lúc bắt đầu rơi xuống. */
  from?: number;
  /** Góc nghiêng cuối (độ), giống con dấu đóng lệch. */
  rot?: number;
  ms?: number;
  delay?: number;
  blur?: boolean;
}

/** Đóng dấu: từ to và mờ rơi mạnh xuống, đè hơi lún rồi nảy về. Phần tử ẩn trong lúc chờ delay. */
export function slam(el: Element, o: SlamOpts = {}): Animation | null {
  const from = o.from ?? 2.4;
  const rot = o.rot ?? 0;
  const blur = o.blur !== false;
  return play(
    el,
    [
      { scale: String(from), rotate: `${rot - 8}deg`, opacity: 0, filter: blur ? "blur(8px)" : "none" },
      { scale: "0.9", rotate: `${rot}deg`, opacity: 1, filter: "blur(0px)", offset: 0.55, easing: "ease-out" },
      { scale: "1.04", rotate: `${rot}deg`, offset: 0.78 },
      { scale: "1", rotate: `${rot}deg`, opacity: 1, filter: "blur(0px)" },
    ],
    { duration: o.ms ?? 420, delay: o.delay ?? 0, easing: EASE_IN, fill: "backwards" },
  );
}

/** Bật vào từ nhỏ, vượt nhẹ rồi về. Phần tử ẩn trong lúc chờ delay. */
export function popIn(el: Element, delay = 0, ms = 380, from = 0.3): Animation | null {
  return play(
    el,
    [
      { scale: String(from), opacity: 0 },
      { scale: "1.12", opacity: 1, offset: 0.6 },
      { scale: "1", opacity: 1 },
    ],
    { duration: ms, delay, easing: "ease-out", fill: "backwards" },
  );
}

/** Trượt và hiện dần (cho dòng chữ phụ). */
export function riseIn(el: Element, delay = 0, ms = 320, dy = 10): Animation | null {
  return play(
    el,
    [
      { translate: `0 ${dy}px`, opacity: 0 },
      { translate: "0 0", opacity: 1 },
    ],
    { duration: ms, delay, easing: EASE_OUT, fill: "backwards" },
  );
}

export interface CountOpts {
  from?: number;
  ms?: number;
  delay?: number;
  /** Định dạng số mỗi khung (mặc định làm tròn). */
  fmt?: (v: number) => string;
  /** Gọi khi chạy xong. */
  done?: () => void;
}

/**
 * Đếm số chạy từ from tới to, chậm dần về cuối. Ghi textContent mỗi khung. Trả hàm hủy (hủy thì ghi
 * luôn số cuối). Phần tử bị gỡ khỏi trang giữa chừng thì tự dừng.
 */
export function countUp(el: HTMLElement, to: number, o: CountOpts = {}): () => void {
  const fmt = o.fmt ?? ((v: number) => String(Math.round(v)));
  const from = o.from ?? 0;
  const ms = o.ms ?? 900;
  if (reducedMotion() || ms <= 0 || from === to) {
    el.textContent = fmt(to);
    o.done?.();
    return () => {};
  }
  el.textContent = fmt(from);
  let raf = 0;
  let start = -1;
  const delay = o.delay ?? 0;
  const step = (now: number): void => {
    if (!el.isConnected) return;
    if (start < 0) start = now + delay;
    const k = Math.max(0, Math.min(1, (now - start) / ms));
    const e = 1 - (1 - k) ** 3;
    el.textContent = fmt(from + (to - from) * e);
    if (k < 1) raf = requestAnimationFrame(step);
    else o.done?.();
  };
  raf = requestAnimationFrame(step);
  return () => {
    cancelAnimationFrame(raf);
    if (el.isConnected) el.textContent = fmt(to);
  };
}

// ---------------- Lớp phủ dùng chung (chữ bay, chớp màn, canvas hạt) ----------------

let layer: HTMLDivElement | null = null;

/**
 * Lớp phủ cố định toàn màn, nằm trên giao diện, không bắt chạm. Tạo một lần khi cần.
 * Chứa canvas hạt, chữ bay và lớp chớp.
 */
export function juiceLayer(): HTMLDivElement {
  if (layer && layer.isConnected) return layer;
  layer = document.createElement("div");
  layer.className = "nst-juice";
  layer.setAttribute("aria-hidden", "true");
  document.body.appendChild(layer);
  return layer;
}

export interface FloatOpts {
  color?: string;
  /** Lớp thêm (big, gold...). */
  cls?: string;
  /** Độ cao bay lên (px). */
  rise?: number;
  ms?: number;
  delay?: number;
}

/** Chữ bay lên rồi tan tại tâm của phần tử (hoặc tọa độ màn). Dùng cho "+1,2%", "Cấp 10". */
export function floatText(at: Element | { x: number; y: number }, text: string, o: FloatOpts = {}): void {
  if (reducedMotion()) return;
  const p = "x" in at ? at : centerOf(at);
  if (!p) return;
  const el = document.createElement("div");
  el.className = `nst-juice-float${o.cls ? ` ${o.cls}` : ""}`;
  el.textContent = text;
  if (o.color) el.style.setProperty("--fc", o.color);
  el.style.left = `${Math.round(p.x)}px`;
  el.style.top = `${Math.round(p.y)}px`;
  juiceLayer().appendChild(el);
  const rise = o.rise ?? 42;
  const a = el.animate(
    [
      { translate: "-50% -50%", scale: "0.6", opacity: 0 },
      { translate: `-50% calc(-50% - ${rise * 0.35}px)`, scale: "1.15", opacity: 1, offset: 0.18 },
      { translate: `-50% calc(-50% - ${rise * 0.7}px)`, scale: "1", opacity: 1, offset: 0.6 },
      { translate: `-50% calc(-50% - ${rise}px)`, scale: "0.95", opacity: 0 },
    ],
    { duration: o.ms ?? 950, delay: o.delay ?? 0, easing: "ease-out", fill: "both" },
  );
  a.onfinish = () => el.remove();
  a.oncancel = () => el.remove();
}

export interface FlyOpts {
  /** Màu viền và quầng của khối bay. */
  color?: string;
  ms?: number;
  /** Độ cong (px), khối bay vồng lên rồi mới hạ xuống đích. */
  arc?: number;
  /** Cỡ lúc tới đích so với lúc đi. */
  endScale?: number;
  /** Gọi khi tới đích (kể cả khi bỏ qua vì giảm chuyển động hoặc không đo được vị trí). */
  done?: () => void;
}

/**
 * Bay một bản sao biểu tượng từ phần tử from tới phần tử to (theo vị trí trên màn), vồng lên rồi thu nhỏ.
 * Ân thưởng vừa chọn bay về nút danh sách đã nhặt, đồ rơi bay về túi. Bản sao chỉ mang hình
 * (innerHTML của from) trong một khối tròn màu, không phụ thuộc CSS của màn gốc.
 */
export function flyTo(from: Element, to: Element | null, o: FlyOpts = {}): void {
  const a = centerOf(from);
  const b = to ? centerOf(to) : null;
  if (reducedMotion() || !a || !b) {
    o.done?.();
    return;
  }
  const r = from.getBoundingClientRect();
  const size = Math.max(24, Math.min(r.width, r.height));
  const el = document.createElement("div");
  el.className = "nst-juice-fly";
  el.innerHTML = from.innerHTML;
  el.style.width = el.style.height = `${Math.round(size)}px`;
  el.style.left = `${Math.round(a.x - size / 2)}px`;
  el.style.top = `${Math.round(a.y - size / 2)}px`;
  if (o.color) el.style.setProperty("--fc", o.color);
  juiceLayer().appendChild(el);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const arc = o.arc ?? 70;
  const end = o.endScale ?? 0.45;
  const anim = el.animate(
    [
      { translate: "0 0", scale: "1", opacity: 1 },
      { translate: `${(dx * 0.35).toFixed(0)}px ${(dy * 0.35 - arc).toFixed(0)}px`, scale: "1.15", opacity: 1, offset: 0.35 },
      { translate: `${dx.toFixed(0)}px ${dy.toFixed(0)}px`, scale: String(end), opacity: 0.9 },
    ],
    { duration: o.ms ?? 520, easing: "cubic-bezier(0.45, 0, 0.6, 1)", fill: "forwards" },
  );
  let landed = false;
  const land = (): void => {
    if (landed) return;
    landed = true;
    el.remove();
    o.done?.();
  };
  anim.onfinish = land;
  anim.oncancel = land;
}

/** Chớp sáng toàn màn (cộng sáng). Dùng khi ra đồ Huyền thoại, khi đóng dấu qua ải. */
export function flashScreen(color = "#fff", peak = 0.55, ms = 380): void {
  if (reducedMotion()) return;
  const el = document.createElement("div");
  el.className = "nst-juice-flash";
  el.style.background = color;
  juiceLayer().appendChild(el);
  const a = el.animate([{ opacity: peak }, { opacity: 0 }], { duration: ms, easing: "ease-out" });
  a.onfinish = () => el.remove();
  a.oncancel = () => el.remove();
}

export function centerOf(el: Element): { x: number; y: number } | null {
  if (!el.isConnected) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/**
 * Nhóm hẹn giờ cho một màn diễn: at(ms, fn) hẹn, cancel() hủy hết (khi đóng màn, khi bấm bỏ qua).
 * Mọi hiệu ứng nhiều nhịp nên đi qua đây để không còn hạt bắn ra sau khi màn đã đóng.
 */
export class Sequence {
  private timers: number[] = [];
  private anims: Animation[] = [];

  at(ms: number, fn: () => void): void {
    if (ms <= 0) {
      fn();
      return;
    }
    this.timers.push(window.setTimeout(fn, ms));
  }

  /** Giữ hoạt ảnh để hủy cùng. Trả lại chính nó cho tiện viết liền. */
  keep(a: Animation | null): Animation | null {
    if (a) this.anims.push(a);
    return a;
  }

  /** Hủy hẹn giờ. finish = true thì tua mọi hoạt ảnh đã giữ tới cuối, false thì hủy hẳn. */
  cancel(finish = true): void {
    for (const id of this.timers) window.clearTimeout(id);
    this.timers = [];
    for (const a of this.anims) {
      try {
        if (finish) a.finish();
        else a.cancel();
      } catch {
        // Hoạt ảnh vô hạn không tua được: hủy.
        a.cancel();
      }
    }
    this.anims = [];
  }
}
