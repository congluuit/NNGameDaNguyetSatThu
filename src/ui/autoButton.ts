/**
 * Nút Auto trên HUD: một nút tròn chỉ có biểu tượng, nằm ngay bên trái panel phòng ("Phòng 1 / 10") để mép trên
 * gọn một dải. Bật tắt tự đánh (src/game/autoPlay.ts). Bật thì nút đỏ có vòng sáng xoay chậm để người chơi luôn
 * biết bot đang cầm lái. Phím T cũng bật tắt. Trang thử không có ctx.auto thì không hiện nút.
 * Panel phòng dài ngắn theo chữ và số chấm phòng, nên vị trí nút đo theo bề rộng thật của panel (ResizeObserver).
 */
import "./autoButton.css";
import type { PresentationContext } from "../game/context";
import { onLangChange, registerStrings, t } from "./i18n";

registerStrings("vi", {
  "hud.autoLabel": "Tự đánh",
  "hud.autoOn": "Tự đánh: bật. Chạm cần hoặc nút để tự điều khiển.",
  "hud.autoOff": "Tự đánh: tắt",
});
registerStrings("en", {
  "hud.autoLabel": "Auto battle",
  "hud.autoOn": "Auto battle on. Touch the stick or a button to take over.",
  "hud.autoOff": "Auto battle off",
});

/** Vòng mũi tên quay về kèm tam giác chạy: "tự chơi". Nét theo currentColor. */
const AUTO_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
  <path d="M19.2 12a7.2 7.2 0 1 1-2.1-5.1"/><path d="M17.6 3.4v3.7h-3.7"/><path d="M10.2 9v6l4.8-3z" fill="currentColor" stroke-width="1.4"/></svg>`;

export interface AutoButton {
  dispose(): void;
}

export function createAutoButton(ctx: PresentationContext, hudSafe: HTMLElement): AutoButton {
  const auto = ctx.auto;
  if (!auto) return { dispose: () => undefined };
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "nst-run-auto";
  btn.innerHTML = `<span class="nst-run-auto-face" aria-hidden="true">${AUTO_ICON}<span class="nst-run-auto-ring"></span></span>`;
  hudSafe.appendChild(btn);
  const note = document.createElement("div");
  note.className = "nst-run-auto-note";
  note.setAttribute("role", "status");
  hudSafe.appendChild(note);
  let noteTimer = 0;

  // Bám theo panel phòng: nút đứng sát bên trái panel, panel ẩn (màn kết quả, sân thử) thì nút ẩn theo.
  const roomEl = hudSafe.querySelector<HTMLElement>(".nst-room");
  let ro: ResizeObserver | null = null;
  const place = (): void => {
    const w = roomEl ? roomEl.offsetWidth : 0;
    btn.style.setProperty("--room-w", `${w}px`);
    btn.classList.toggle("off-room", roomEl !== null && w === 0);
  };
  if (roomEl && typeof ResizeObserver !== "undefined") {
    ro = new ResizeObserver(place);
    ro.observe(roomEl);
  }
  place();

  const render = (): void => {
    btn.classList.toggle("on", auto.on);
    btn.setAttribute("aria-pressed", String(auto.on));
    btn.setAttribute("aria-label", t("hud.autoLabel"));
    btn.title = `${t("hud.autoLabel")} (T)`;
  };
  const flash = (): void => {
    note.textContent = t(auto.on ? "hud.autoOn" : "hud.autoOff");
    note.classList.add("show");
    window.clearTimeout(noteTimer);
    noteTimer = window.setTimeout(() => note.classList.remove("show"), auto.on ? 2600 : 1200);
  };
  const toggle = (): void => {
    auto.set(!auto.on);
    flash();
  };

  btn.addEventListener("pointerdown", (e) => e.stopPropagation());
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    btn.blur();
    toggle();
  });
  const onKey = (e: KeyboardEvent): void => {
    if (e.code !== "KeyT" || e.repeat || ctx.app.mode !== "run") return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    e.preventDefault();
    toggle();
  };
  window.addEventListener("keydown", onKey);

  render();
  const offs = [auto.onChange(render), onLangChange(render)];
  return {
    dispose(): void {
      for (const off of offs) off();
      ro?.disconnect();
      window.removeEventListener("keydown", onKey);
      window.clearTimeout(noteTimer);
      btn.remove();
      note.remove();
    },
  };
}
