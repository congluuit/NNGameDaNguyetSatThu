import "./perfStats.css";
import type { PresentationContext } from "../game/context";
import { onLangChange, t } from "./i18n";

/** Cập nhật chữ mỗi nửa giây: đủ nhanh để thấy tụt khung, không nhảy số liên tục. */
const REFRESH_SEC = 0.5;
/** Ngưỡng tô màu: dưới mức "warn" là vàng, dưới mức "bad" là đỏ (FPS), ngược lại với độ trễ. */
const FPS_WARN = 45;
const FPS_BAD = 25;
const PING_WARN = 120;
const PING_BAD = 250;

export interface PerfStats {
  update(dt: number): void;
  dispose(): void;
}

/**
 * Dòng FPS và độ trễ mạng ở giữa mép trên, hiện cả ở trại lửa lẫn trong trận, ẩn khi mở một màn phủ.
 * Bật tắt trong Cài đặt (settings.showStats, mặc định bật). FPS tự đếm khung qua update(dt).
 * Độ trễ chỉ hiện khi đang ở trong phòng co-op có máy khác: lấy số lớn nhất trong các máy khác
 * (host đo với từng khách, khách đo với host), vì máy chậm nhất quyết định độ giật của cả phòng.
 */
export function createPerfStats(ctx: PresentationContext): PerfStats {
  const root = document.createElement("div");
  root.className = "nst-perf";
  root.setAttribute("aria-hidden", "true");
  root.innerHTML = `<span class="nst-perf-fps"><b>--</b> FPS</span><span class="nst-perf-net"><span></span> <b>--</b> ms</span>`;
  ctx.uiRoot.appendChild(root);
  const fpsBox = root.querySelector<HTMLElement>(".nst-perf-fps")!;
  const fpsNum = fpsBox.querySelector("b")!;
  const netBox = root.querySelector<HTMLElement>(".nst-perf-net")!;
  const netLabel = netBox.querySelector("span")!;
  const netNum = netBox.querySelector("b")!;

  let frames = 0;
  let elapsed = 0;

  const enabled = (): boolean => ctx.meta.data.settings.showStats;
  const applyEnabled = (): void => {
    const on = enabled();
    if (root.classList.contains("on") === on) return;
    root.classList.toggle("on", on);
    frames = 0;
    elapsed = 0;
  };
  const relang = (): void => {
    netLabel.textContent = t("perf.net");
  };

  /** Độ trễ tệ nhất tới các máy khác trong phòng, -1 nếu chưa đo được, null nếu đang chơi đơn. */
  const worstPing = (): number | null => {
    const st = ctx.coop.state;
    if (st.status === "idle") return null;
    let worst: number | null = null;
    for (const m of st.members) {
      if (m.local) continue;
      worst = Math.max(worst ?? -1, m.pingMs);
    }
    return worst;
  };

  const level = (bad: boolean, warn: boolean): string => (bad ? "bad" : warn ? "warn" : "");
  const setLevel = (el: HTMLElement, lv: string): void => {
    el.classList.toggle("warn", lv === "warn");
    el.classList.toggle("bad", lv === "bad");
  };

  const render = (fps: number): void => {
    fpsNum.textContent = String(fps);
    setLevel(fpsBox, level(fps < FPS_BAD, fps < FPS_WARN));
    const ping = worstPing();
    netBox.hidden = ping === null;
    if (ping !== null) {
      const ms = Math.round(ping);
      netNum.textContent = ms < 0 ? "--" : String(ms);
      setLevel(netBox, ms < 0 ? "" : level(ms > PING_BAD, ms > PING_WARN));
    }
  };

  relang();
  applyEnabled();
  netBox.hidden = true;
  const offs = [ctx.meta.onChange(applyEnabled), onLangChange(relang)];

  return {
    update(dt: number): void {
      if (!enabled() || dt <= 0) return;
      frames++;
      elapsed += dt;
      if (elapsed < REFRESH_SEC) return;
      render(Math.round(frames / elapsed));
      frames = 0;
      elapsed = 0;
    },
    dispose(): void {
      for (const off of offs) off();
      root.remove();
    },
  };
}
