import { ENEMIES } from "../data/enemies";
import type { Game } from "../game/game";
import { buildRunTools } from "./tuningRun";

/** Người chơi tại máy (khớp LOCAL_PLAYER trong game.ts, không import để trang thử khỏi kéo theo Babylon). */
const LOCAL_PLAYER = 0;

/**
 * Công cụ thử: bất tử, không hồi chiêu, đầy gauge, tốc độ thời gian, sinh quái, đợt quái,
 * chơi lại, chế độ viền, hiện FPS. Các API của tầng khác được gọi qua kiểm tra tồn tại
 * lúc chạy, thiếu thì nút bị làm mờ chứ không vỡ.
 */

interface Cheats {
  godMode?: boolean;
  noCooldown?: boolean;
  infiniteGauge?: boolean;
}
interface Director {
  paused?: boolean;
  skipWave?: () => void;
}
interface LooseWorld {
  cheats?: Cheats;
  director?: Director;
  arenaHalfSize?: number;
  entityCount?: number;
  spawnEnemy?: (archetype: string, x: number, z: number) => unknown;
  getPlayerEntity?: (pid: number) => { x: number; z: number } | undefined;
}
interface LooseRenderer {
  setOutlineMode?: (mode: "off" | "hull" | "post") => void;
  setShadowMode?: (mode: "high" | "disc" | "off") => void;
  getShadowMode?: () => "high" | "disc" | "off";
  engine?: { getFps(): number };
}

const TIME_SCALES = [0, 0.1, 0.25, 0.5, 1];

export interface ToolsView {
  root: HTMLElement;
  /** Gọi định kỳ khi bảng mở để đồng bộ trạng thái (cheats có thể đổi từ nơi khác). */
  refresh(): void;
  dispose(): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

export function buildTools(game: Game, say: (msg: string) => void): ToolsView {
  const world = game.world as unknown as LooseWorld;
  const renderer = game.renderer as unknown as LooseRenderer;
  const root = el("div");
  const refreshers: Array<() => void> = [];

  // ---- Gian lận
  root.appendChild(el("h2", "", "Công cụ thử"));
  const cheatBox = (key: keyof Cheats, label: string): void => {
    const wrap = el("label", "check");
    const box = el("input");
    box.type = "checkbox";
    wrap.append(box, document.createTextNode(label));
    box.addEventListener("change", () => {
      if (!world.cheats) return;
      world.cheats[key] = box.checked;
      box.blur();
    });
    refreshers.push(() => {
      const ok = world.cheats !== undefined;
      wrap.classList.toggle("na", !ok);
      box.disabled = !ok;
      box.checked = ok && world.cheats?.[key] === true;
    });
    root.appendChild(wrap);
  };
  cheatBox("godMode", "Bất tử");
  cheatBox("noCooldown", "Không hồi chiêu");
  cheatBox("infiniteGauge", "Đầy thanh Huyết Nguyệt");

  // ---- Tốc độ thời gian
  root.appendChild(el("div", "hint", "Tốc độ thời gian"));
  const speedRow = el("div", "btns");
  const speedBtns = TIME_SCALES.map((s) => {
    const b = el("button", "", s === 0 ? "Dừng" : `x${String(s).replace(".", ",")}`);
    b.addEventListener("click", () => {
      game.timeScale = s;
      refreshSpeed();
    });
    speedRow.appendChild(b);
    return b;
  });
  const refreshSpeed = (): void => speedBtns.forEach((b, i) => b.classList.toggle("on", game.timeScale === TIME_SCALES[i]));
  refreshers.push(refreshSpeed);
  root.appendChild(speedRow);

  // ---- Sinh quái
  root.appendChild(el("div", "hint", "Sinh quái quanh người chơi"));
  const spawnLine = el("div", "line");
  const archSel = el("select");
  for (const k of Object.keys(ENEMIES)) archSel.appendChild(new Option(k, k));
  const countIn = el("input");
  countIn.type = "number";
  countIn.min = "1";
  countIn.max = "60";
  countIn.value = "5";
  const spawnBtn = el("button", "main", "Sinh");
  spawnBtn.addEventListener("click", () => {
    const fn = world.spawnEnemy;
    if (typeof fn !== "function") return say("Chưa có world.spawnEnemy");
    const n = Math.max(1, Math.min(60, Math.floor(Number(countIn.value) || 1)));
    const p = world.getPlayerEntity?.(LOCAL_PLAYER);
    const px = p?.x ?? 0;
    const pz = p?.z ?? 0;
    const lim = (world.arenaHalfSize ?? 15) - 1;
    const clamp = (v: number): number => Math.max(-lim, Math.min(lim, v));
    let made = 0;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const r = 4.5 + Math.random() * 2.5 + Math.floor(i / 12) * 1.5;
      try {
        fn.call(world, archSel.value, clamp(px + Math.cos(a) * r), clamp(pz + Math.sin(a) * r));
        made++;
      } catch (err) {
        say(`Lỗi sinh quái: ${String(err)}`);
        break;
      }
    }
    if (made) say(`Đã sinh ${made} con ${archSel.value}`);
  });
  spawnLine.append(archSel, countIn, spawnBtn);
  root.appendChild(spawnLine);
  refreshers.push(() => spawnBtn.classList.toggle("na", typeof world.spawnEnemy !== "function"));

  // ---- Đợt quái, chơi lại
  root.appendChild(el("div", "hint", "Đợt quái"));
  const waveRow = el("div", "btns");
  const pauseBtn = el("button", "", "Dừng đợt quái");
  pauseBtn.addEventListener("click", () => {
    if (!world.director) return say("Chưa có world.director");
    world.director.paused = !world.director.paused;
    refreshWave();
  });
  const skipBtn = el("button", "", "Bỏ qua đợt");
  skipBtn.addEventListener("click", () => {
    const d = world.director;
    if (!d || typeof d.skipWave !== "function") return say("Chưa có director.skipWave");
    d.skipWave();
    say("Đã bỏ qua đợt hiện tại");
  });
  const restartBtn = el("button", "main", "Chơi lại");
  restartBtn.addEventListener("click", () => {
    try {
      game.restart();
      say("Đã dựng lại sân");
    } catch (err) {
      say(`Lỗi chơi lại: ${String(err)}`);
    }
  });
  waveRow.append(pauseBtn, skipBtn, restartBtn);
  root.appendChild(waveRow);
  const refreshWave = (): void => {
    const d = world.director;
    pauseBtn.classList.toggle("na", !d);
    skipBtn.classList.toggle("na", !d || typeof d.skipWave !== "function");
    pauseBtn.classList.toggle("on", d?.paused === true);
    pauseBtn.textContent = d?.paused ? "Tiếp tục đợt quái" : "Dừng đợt quái";
  };
  refreshers.push(refreshWave);

  // ---- Lượt chơi (Phase 2): pha, phòng, bỏ qua phòng, tới boss, tặng phần thưởng
  const runTools = buildRunTools(game, say);
  root.appendChild(runTools.root);
  refreshers.push(runTools.refresh);

  // ---- Viền
  const outlineLine = el("div", "line");
  outlineLine.appendChild(el("label", "", "Viền"));
  const outlineSel = el("select");
  for (const [v, t] of [["post", "Hậu xử lý"], ["hull", "Lưới lật mặt"], ["off", "Tắt"]] as const) outlineSel.appendChild(new Option(t, v));
  outlineSel.addEventListener("change", () => {
    if (typeof renderer.setOutlineMode !== "function") return say("Chưa có renderer.setOutlineMode");
    renderer.setOutlineMode(outlineSel.value as "off" | "hull" | "post");
    outlineSel.blur();
  });
  outlineLine.appendChild(outlineSel);
  root.appendChild(outlineLine);
  refreshers.push(() => outlineLine.classList.toggle("na", typeof renderer.setOutlineMode !== "function"));

  // ---- Bóng
  const shadowLine = el("div", "line");
  shadowLine.appendChild(el("label", "", "Bóng"));
  const shadowSel = el("select");
  for (const [v, t] of [["high", "Cao cấp (theo dáng nhân vật)"], ["disc", "Thường (đĩa tròn)"], ["off", "Tắt"]] as const) shadowSel.appendChild(new Option(t, v));
  if (typeof renderer.getShadowMode === "function") shadowSel.value = renderer.getShadowMode();
  shadowSel.addEventListener("change", () => {
    if (typeof renderer.setShadowMode !== "function") return say("Chưa có renderer.setShadowMode");
    renderer.setShadowMode(shadowSel.value as "high" | "disc" | "off");
    shadowSel.blur();
  });
  shadowLine.appendChild(shadowSel);
  root.appendChild(shadowLine);

  // ---- FPS
  const fpsWrap = el("label", "check");
  const fpsBox = el("input");
  fpsBox.type = "checkbox";
  fpsWrap.append(fpsBox, document.createTextNode("Hiện FPS và số thực thể"));
  root.appendChild(fpsWrap);
  const fpsEl = el("div", "nst-tune-fps");
  let fpsTimer = 0;
  const drawFps = (): void => {
    const fps = renderer.engine ? Math.round(renderer.engine.getFps()) : 0;
    fpsEl.textContent = `FPS ${fps}\nThực thể ${world.entityCount ?? "?"}\nThời gian x${game.timeScale}`;
  };
  fpsBox.addEventListener("change", () => {
    fpsBox.blur();
    if (fpsBox.checked) {
      document.body.appendChild(fpsEl);
      drawFps();
      fpsTimer = window.setInterval(drawFps, 250);
    } else {
      window.clearInterval(fpsTimer);
      fpsEl.remove();
    }
  });

  const refresh = (): void => {
    for (const r of refreshers) r();
  };
  refresh();
  return {
    root,
    refresh,
    dispose(): void {
      runTools.dispose();
      window.clearInterval(fpsTimer);
      fpsEl.remove();
    },
  };
}
