// Màn hướng dẫn lúc mở game trên điện thoại (chưa cài): xoay ngang, chạm để vào toàn màn hình, cách cài vào màn hình
// chính. Thêm lớp nhắc xoay ngang luôn phủ lên khi cầm dọc (ẩn hiện bằng CSS).

import "../ui/fonts";
import "./pwa.css";
import {
  canPromptInstall,
  deviceKind,
  enterFullscreen,
  fullscreenSupported,
  initInstallPrompt,
  isInstalled,
  isStandalone,
  isTouchDevice,
  onInstallChange,
  promptInstall,
  type DeviceKind,
} from "./device";

const APP_NAME = "Nguyệt Dạ Sát Thủ";

const INSTALL_STEPS: Record<DeviceKind, string[]> = {
  ios: [
    "Mở trang này bằng Safari.",
    "Bấm nút Chia sẻ (ô vuông có mũi tên lên) ở thanh dưới.",
    "Chọn \"Thêm vào MH chính\" rồi bấm Thêm.",
    "Mở game từ biểu tượng mới trên màn hình chính để chơi toàn màn hình.",
  ],
  android: [
    "Mở menu ba chấm của Chrome (hoặc bấm nút Cài game nếu có).",
    "Chọn \"Cài đặt ứng dụng\" hoặc \"Thêm vào màn hình chính\".",
    "Mở game từ biểu tượng mới để chơi toàn màn hình, không có thanh địa chỉ.",
  ],
  desktop: [
    "Bấm biểu tượng Cài đặt ở cuối thanh địa chỉ của Chrome hoặc Edge.",
    "Mở game từ lối tắt vừa tạo.",
  ],
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = cls;
  if (text !== undefined) node.textContent = text;
  parent.appendChild(node);
  return node;
}

function phoneIcon(parent: HTMLElement): void {
  const wrap = el("div", "nst-pwa__phone", parent);
  wrap.innerHTML =
    '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="20" y="6" width="24" height="52" rx="4" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="32" cy="51" r="2.2" fill="currentColor"/></svg>';
}

function mountRotateLayer(): void {
  const root = el("div", "nst-rotate", document.body);
  root.setAttribute("role", "alert");
  phoneIcon(root);
  el("p", "nst-rotate__title", root, "Xoay ngang điện thoại");
  el("p", "nst-rotate__sub", root, `${APP_NAME} chỉ chơi được ở màn hình ngang. Hãy tắt khóa xoay màn hình nếu máy không tự xoay.`);
  if (fullscreenSupported() && !isStandalone()) {
    const btn = el("button", "nst-pwa__btn nst-pwa__btn--main", root, "Toàn màn hình");
    btn.type = "button";
    btn.addEventListener("click", () => void enterFullscreen());
  }
}

function openGuide(): void {
  const kind = deviceKind();
  const layer = el("div", "nst-pwa", document.body);
  layer.setAttribute("role", "dialog");
  layer.setAttribute("aria-modal", "true");
  const box = el("div", "nst-pwa__box", layer);
  el("h1", "nst-pwa__title", box, APP_NAME);

  const start = el("ol", "nst-pwa__start", box);
  el("li", "", start, "Xoay ngang điện thoại.");
  el(
    "li",
    "",
    start,
    fullscreenSupported()
      ? "Chạm nút bên dưới để phóng toàn màn hình rồi vào game."
      : "Trình duyệt này không phóng toàn màn hình được. Cài game vào màn hình chính (cách làm bên dưới) để chơi toàn màn hình.",
  );

  const actions = el("div", "nst-pwa__actions", box);
  const play = el("button", "nst-pwa__btn nst-pwa__btn--main", actions, fullscreenSupported() ? "Toàn màn hình và chơi" : "Vào game");
  play.type = "button";
  const install = el("button", "nst-pwa__btn", actions, "Cài game");
  install.type = "button";

  const steps = el("div", "nst-pwa__install", box);
  el("p", "nst-pwa__install-head", steps, "Cài vào màn hình chính");
  const list = el("ol", "nst-pwa__steps", steps);
  for (const s of INSTALL_STEPS[kind]) el("li", "", list, s);

  const refresh = (): void => {
    install.hidden = isInstalled() || !canPromptInstall();
    steps.hidden = isInstalled();
  };
  refresh();
  const off = onInstallChange(refresh);

  const close = (): void => {
    off();
    layer.remove();
    document.getElementById("game-canvas")?.focus();
  };
  play.addEventListener("click", () => {
    void enterFullscreen();
    close();
  });
  install.addEventListener("click", () => void promptInstall());
}

/** Gọi một lần lúc khởi động, trước khi dựng game. */
export function setupPwa(): void {
  initInstallPrompt();
  if (!isTouchDevice()) return;
  mountRotateLayer();
  if (!isStandalone()) openGuide();
}
