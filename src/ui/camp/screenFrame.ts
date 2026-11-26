/**
 * Khung dùng chung cho màn phủ của trại lửa: gốc .nst-camp-screen, hàng tiêu đề, nút đóng tròn, vùng thân.
 * Màn nào cũng dựng bằng hàm này để giống nhau (nhánh "ui trang bị" dùng lại được).
 * Chạm trong màn không lọt xuống cần ảo hay canvas.
 */
import { CAMP_ICONS } from "./campIcons";

export interface ScreenFrame {
  root: HTMLDivElement;
  head: HTMLElement;
  kicker: HTMLElement;
  title: HTMLElement;
  sub: HTMLElement;
  /** Chỗ chen thêm nút, viên thuốc vào hàng tiêu đề (trước nút đóng). */
  headExtra: HTMLElement;
  close: HTMLButtonElement;
  body: HTMLElement;
  setOpen(on: boolean): void;
  isOpen(): boolean;
}

export function createScreenFrame(host: HTMLElement, variant: string, onClose: () => void): ScreenFrame {
  const root = document.createElement("div");
  root.className = `nst-camp-screen ${variant}`;
  root.innerHTML = `<div class="nst-camp-head">
      <div class="nst-camp-head-text"><div class="nst-camp-kicker"></div><div class="nst-camp-title"></div><div class="nst-camp-sub"></div></div>
      <div class="nst-camp-head-extra"></div>
      <button type="button" class="nst-camp-close">${CAMP_ICONS.close}</button>
    </div><div class="nst-camp-body"></div>`;
  const q = <T extends HTMLElement>(sel: string): T => root.querySelector(sel) as T;
  const close = q<HTMLButtonElement>(".nst-camp-close");
  close.addEventListener("click", (e) => {
    e.stopPropagation();
    onClose();
  });
  const stop = (e: Event): void => e.stopPropagation();
  root.addEventListener("pointerdown", stop);
  root.addEventListener("pointerup", stop);
  root.addEventListener("wheel", stop, { passive: true });
  root.addEventListener("contextmenu", (e) => e.preventDefault());
  host.appendChild(root);
  let open = false;
  return {
    root,
    head: q(".nst-camp-head"),
    kicker: q(".nst-camp-kicker"),
    title: q(".nst-camp-title"),
    sub: q(".nst-camp-sub"),
    headExtra: q(".nst-camp-head-extra"),
    close,
    body: q(".nst-camp-body"),
    setOpen(on: boolean): void {
      if (on === open) return;
      open = on;
      root.classList.toggle("on", on);
      if (!on && root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    },
    isOpen: () => open,
  };
}

/** Gán chữ chỉ khi đổi (tránh ghi DOM thừa). */
export function setText(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}
