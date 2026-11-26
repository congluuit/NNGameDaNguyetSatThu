// Nhận biết máy, toàn màn hình kèm khóa ngang, bắt hộp cài PWA của trình duyệt.
// Cách làm theo NANOTienNghich (src/ui/device/device.ts), rút gọn cho game này.

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type DeviceKind = "ios" | "android" | "desktop";

export function deviceKind(): DeviceKind {
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/i.test(ua) || matchMedia("(pointer: coarse)").matches) return "android";
  return "desktop";
}

export function isTouchDevice(): boolean {
  return deviceKind() !== "desktop";
}

/** Đang mở từ biểu tượng trên màn hình chính. */
export function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    matchMedia("(display-mode: standalone)").matches ||
    matchMedia("(display-mode: fullscreen)").matches ||
    nav.standalone === true
  );
}

export function fullscreenSupported(): boolean {
  return document.fullscreenEnabled === true && typeof document.documentElement.requestFullscreen === "function";
}

export function isFullscreen(): boolean {
  return !!document.fullscreenElement;
}

/** Toàn màn hình rồi khóa ngang (Android chỉ cho khóa khi đã toàn màn hình). Gọi trong lúc người chơi vừa chạm. */
export async function enterFullscreen(): Promise<boolean> {
  if (!fullscreenSupported()) return false;
  if (!isFullscreen()) {
    try {
      await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    } catch {
      return false;
    }
  }
  try {
    const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    await o.lock?.("landscape");
  } catch {
    // Máy không cho khóa hướng, lớp nhắc xoay ngang lo phần còn lại.
  }
  return true;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = (): void => listeners.forEach((fn) => fn());

/** Gọi sớm lúc khởi động để giữ lại hộp cài của Chrome, Edge. */
export function initInstallPrompt(): void {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installed = true;
    emit();
  });
}

export function canPromptInstall(): boolean {
  return deferred !== null;
}

export function isInstalled(): boolean {
  return installed || isStandalone();
}

export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const ev = deferred;
  if (!ev) return "unavailable";
  deferred = null;
  try {
    await ev.prompt();
    const choice = await ev.userChoice;
    if (choice.outcome === "accepted") installed = true;
    emit();
    return choice.outcome;
  } catch {
    emit();
    return "unavailable";
  }
}

export function onInstallChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
