/**
 * Cài đặt trong lượt chơi: nút tròn nhỏ trên HUD (cạnh thanh máu) mở màn cài đặt rút gọn
 * (âm lượng, chất lượng, ngôn ngữ, rung, nút "Về trại" có xác nhận). Mở màn là dừng sim, đóng là chạy tiếp:
 * người chơi phải tin rằng mở cài đặt giữa trận thì không ai đánh mình. Phím Escape mở hoặc đóng màn.
 */
import "./camp.css";
import type { PresentationContext } from "../../game/context";
import { onLangChange, t } from "../i18n";
import { CAMP_ICONS } from "./campIcons";
import { createSettingsScreen } from "./settings";
import { createToast } from "./toast";

export interface RunSettings {
  close(): void;
  dispose(): void;
}

export function createRunSettings(ctx: PresentationContext, hudSafe: HTMLElement): RunSettings {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "nst-run-gear";
  btn.innerHTML = `<span>${CAMP_ICONS.settings}</span>`;
  hudSafe.appendChild(btn);

  const layer = document.createElement("div");
  layer.className = "nst-camp-theme nst-camp-host nst-run-set";
  ctx.uiRoot.appendChild(layer);
  const toast = createToast(layer);
  const screen = createSettingsScreen({ ctx, host: layer, requestClose: () => setOpen(false) }, { inRun: true, toast });

  function setOpen(on: boolean): void {
    if (on) screen.open();
    else screen.close();
    ctx.actions.setPaused(on && ctx.app.mode === "run");
  }
  const toggle = (): void => setOpen(!screen.isOpen());

  const relang = (): void => {
    btn.setAttribute("aria-label", t("hud.settings"));
    // Di chuột lên nút thì nhắc phím tắt (bố cục cảm ứng là mặc định nên người chơi máy tính dễ không biết).
    btn.title = `${t("hud.settings")} (Esc)`;
  };
  relang();

  btn.addEventListener("pointerdown", (e) => e.stopPropagation());
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    btn.blur();
    toggle();
  });

  const onKey = (e: KeyboardEvent): void => {
    if (e.code !== "Escape" || ctx.app.mode !== "run") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    toggle();
  };
  window.addEventListener("keydown", onKey, { capture: true });

  const offs = [
    onLangChange(relang),
    ctx.app.onMode((m) => {
      if (m !== "run") setOpen(false);
    }),
  ];

  return {
    close: () => setOpen(false),
    dispose(): void {
      for (const off of offs) off();
      window.removeEventListener("keydown", onKey, { capture: true });
      screen.dispose();
      toast.dispose();
      layer.remove();
      btn.remove();
    },
  };
}
