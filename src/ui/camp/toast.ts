/** Thông báo ngắn ở giữa dưới (đã chép, đã nhận quà, chuỗi sai...). Tự tắt sau vài giây. */
export interface Toast {
  show(text: string, bad?: boolean): void;
  dispose(): void;
}

export function createToast(parent: HTMLElement): Toast {
  const el = document.createElement("div");
  el.className = "nst-camp-toast";
  el.setAttribute("role", "status");
  parent.appendChild(el);
  let timer = 0;
  return {
    show(text: string, bad = false): void {
      el.textContent = text;
      el.classList.toggle("bad", bad);
      el.classList.add("on");
      window.clearTimeout(timer);
      timer = window.setTimeout(() => el.classList.remove("on"), 2200);
    },
    dispose(): void {
      window.clearTimeout(timer);
      el.remove();
    },
  };
}
