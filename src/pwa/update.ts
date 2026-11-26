// Tự nhận bản deploy mới: đăng ký service worker (public/sw.js), hỏi máy chủ có bản mới không khi mở lại game,
// khi quay lại tab và định kỳ. Có bản mới thì chờ lúc an toàn (không trong lượt chơi, không trong phòng co-op)
// rồi bảo service worker mới nhận quyền và tải lại trang, nên người chơi luôn chạy code và tài nguyên mới nhất
// mà không mất lượt đang đánh dở.
// Cách làm giống chế độ "autoUpdate" của vite-plugin-pwa (workbox-window): skipWaiting theo lệnh của trang,
// controllerchange thì reload, gọi registration.update() định kỳ.

import { registerStrings, t } from "../ui/i18n";

registerStrings("vi", { "pwa.updating": "Đang cập nhật bản mới" });
registerStrings("en", { "pwa.updating": "Updating to the new version" });

/** Hỏi bản mới định kỳ khi game đang mở. */
const CHECK_EVERY_MS = 5 * 60 * 1000;
/** Không hỏi dồn dập khi người chơi chuyển tab liên tục. */
const MIN_GAP_MS = 30 * 1000;

export interface AutoUpdateOptions {
  /** Lúc này tải lại trang được không (đang ở trại lửa hoặc màn nạp, không ở trong phòng co-op). */
  canApply(): boolean;
  /** Nghe các thay đổi có thể làm canApply đổi (đổi màn, vào hoặc rời phòng). Trả về hàm hủy. */
  onStateChange(fn: () => void): () => void;
}

/** ?nosw=1 gỡ service worker (soi lỗi bộ đệm). */
function swDisabled(): boolean {
  return new URLSearchParams(location.search).get("nosw") === "1";
}

export function initAutoUpdate(opts: AutoUpdateOptions): void {
  if (!("serviceWorker" in navigator)) return;
  const sw = navigator.serviceWorker;
  if (swDisabled()) {
    void sw.getRegistrations().then((list) => list.forEach((r) => void r.unregister()));
    return;
  }
  if (!import.meta.env.PROD) return;

  let reg: ServiceWorkerRegistration | null = null;
  /** Trang đã xin service worker mới nhận quyền, chờ controllerchange để tải lại. */
  let applying = false;
  let lastCheck = 0;

  const waitingWorker = (): ServiceWorker | null => {
    // Chỉ coi là bản mới khi trang đang có service worker điều khiển (lần cài đầu thì không có gì để thay).
    if (!reg || !sw.controller) return null;
    return reg.waiting;
  };

  const tryApply = (): void => {
    const next = waitingWorker();
    if (!next || applying || !opts.canApply()) return;
    applying = true;
    showUpdatingNote();
    next.postMessage({ type: "skipWaiting" });
    // Trình duyệt không báo controllerchange (hiếm): vẫn tải lại sau vài giây.
    window.setTimeout(() => location.reload(), 4000);
  };

  sw.addEventListener("controllerchange", () => {
    // Chỉ tải lại khi chính trang này xin đổi bản. Lần cài đầu (clients.claim) không cần.
    if (applying) location.reload();
  });

  const watch = (r: ServiceWorkerRegistration): void => {
    r.addEventListener("updatefound", () => {
      const installing = r.installing;
      if (!installing) return;
      installing.addEventListener("statechange", () => {
        if (installing.state === "installed") tryApply();
      });
    });
  };

  const check = (force = false): void => {
    const now = Date.now();
    if (!reg || (!force && now - lastCheck < MIN_GAP_MS)) return;
    lastCheck = now;
    reg.update().catch(() => undefined);
    tryApply();
  };

  const start = (): void => {
    sw.register("./sw.js", { scope: "./", updateViaCache: "none" })
      .then((r) => {
        reg = r;
        watch(r);
        tryApply();
        check(true);
      })
      .catch((err: unknown) => {
        console.warn("[pwa] không đăng ký được service worker", err);
      });
  };
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") check();
  });
  window.addEventListener("focus", () => check());
  window.addEventListener("online", () => check(true));
  window.setInterval(() => check(true), CHECK_EVERY_MS);
  opts.onStateChange(tryApply);
}

/** Dòng chữ nhỏ phủ màn trong lúc tải lại, để người chơi biết game không bị treo. */
function showUpdatingNote(): void {
  const el = document.createElement("div");
  el.className = "nst-update-note";
  el.setAttribute("role", "status");
  el.textContent = t("pwa.updating");
  document.body.appendChild(el);
}
