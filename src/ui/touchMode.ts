/**
 * Chế độ cảm ứng dùng chung cho HUD và TouchSource. Game làm cho điện thoại nên bố cục cảm ứng
 * (cần ảo trái, cụm nút phải) là MẶC ĐỊNH trên mọi thiết bị, chuột cũng bấm được các nút.
 * Thêm ?pc vào URL để dùng bố cục máy tính (hàng ô chiêu giữa dưới, gợi ý phím).
 * Trạng thái phản ánh ra class "nst-touch" trên thẻ <html>, CSS dựa vào đó để đổi bố cục.
 */

type Listener = (touch: boolean) => void;

let installed = false;
let touch = false;
let coarse = false;
let forced = false;
const listeners = new Set<Listener>();

function set(value: boolean): void {
  if (forced) value = true;
  if (value === touch) return;
  touch = value;
  document.documentElement.classList.toggle("nst-touch", touch);
  for (const fn of listeners) fn(touch);
}

function onPointerDown(e: PointerEvent): void {
  if (e.pointerType === "touch" || e.pointerType === "pen") set(true);
}

function install(): void {
  if (installed) return;
  installed = true;
  coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  forced = !new URLSearchParams(location.search).has("pc");
  window.addEventListener("pointerdown", onPointerDown, { capture: true, passive: true });
  set(coarse || forced);
}

export function isTouchMode(): boolean {
  install();
  return touch;
}

/** Nghe đổi chế độ. Trả về hàm hủy. */
export function onTouchModeChange(fn: Listener): () => void {
  install();
  listeners.add(fn);
  return () => listeners.delete(fn);
}
