import "./fonts";
import "./hud.css";
import type { AppMode, PresentationContext, PresentationModule } from "../game/context";
import { createCampShell } from "./camp";
import { createAutoButton } from "./autoButton";
import { createRunSettings } from "./camp/runSettings";
import { createCoopHud } from "./coop/coopHud";
import { createCoopNotices } from "./coop/notices";
import { onLangChange, t } from "./i18n";
import { ComboMeter } from "./combo";
import { FloatLayer } from "./floatLayer";
import { createKeyHints, renderKeyHints } from "./keyLabels";
import { LastHit, fellHtml } from "./lastHit";
import type { FellBy } from "./lastHit";
import { Banner, EclipseTimer, HurtVignette, LowHealthEdge, Modal } from "./overlays";
import { createPerfStats } from "./perfStats";
import { createRunHud } from "./runHud";
import { acquireSkillDock, releaseSkillDock } from "./skillDock";
import { StatusPanel } from "./statusPanel";

export interface HudCallbacks {
  /** Người chơi bấm thử lại ở sân thử (sau khi chết hoặc dọn xong sân). */
  onRestart(): void;
}

/** Trễ trước khi hiện màn chết, để kịp xem nhân vật ngã. */
const DEATH_DELAY_SEC = 0.9;

/**
 * Bảng gợi ý phím (bố cục máy tính) chỉ hiện ở vài lượt chơi đầu, và trong mỗi lượt chỉ ở phòng đầu.
 * Sau đó người chơi đã thuộc, mỗi ô chiêu cũng đã ghi phím riêng. Sân thử thì luôn hiện.
 */
const KEY_HINT_RUNS = 3;
const KEY_HINT_STORE = "nst.keyHintRuns";

/** Đếm thêm một lượt chơi đã thấy gợi ý phím, trả về số lượt (lưu cục bộ, lỗi thì coi như lượt đầu). */
function countHintRun(): number {
  try {
    const n = (Number(localStorage.getItem(KEY_HINT_STORE)) || 0) + 1;
    localStorage.setItem(KEY_HINT_STORE, String(n));
    return n;
  } catch {
    return 1;
  }
}

/**
 * HUD: máu, lướt, hồi chiêu, thanh Huyết Nguyệt, combo, số sát thương, máu quái, đợt quái.
 * Đọc trạng thái người chơi tại máy mỗi khung, chỉ ghi DOM khi giá trị đổi.
 * Cụm ô chiêu dùng chung với TouchSource (skillDock.ts).
 *
 * Hai chế độ: sân thử (run.state.phase = "idle") giữ hành vi Phase 1 (biểu ngữ đợt, màn chết,
 * màn "Sân đã sạch"); lượt chơi thì phần riêng nằm ở runHud.ts (phòng, phần thưởng, boss, kết quả).
 */
export function createHud(ctx: PresentationContext, cb: HudCallbacks): PresentationModule {
  const hud = document.createElement("div");
  hud.className = "nst-hud";
  ctx.uiRoot.appendChild(hud);

  const floats = new FloatLayer(ctx, hud);
  const vignette = new HurtVignette(hud);
  const lowEdge = new LowHealthEdge(hud);
  const safe = document.createElement("div");
  safe.className = "nst-safe";
  hud.appendChild(safe);
  const eclipse = new EclipseTimer(safe, hud);
  const status = new StatusPanel(safe);
  const combo = new ComboMeter(safe);
  const banner = new Banner(safe);
  const keys = createKeyHints(safe);
  const dock = acquireSkillDock(ctx.uiRoot);
  const lastHit = new LastHit(ctx);
  const run = createRunHud(ctx, hud, safe, banner, lastHit);
  const runSettings = createRunSettings(ctx, safe);
  const autoBtn = createAutoButton(ctx, safe);
  const camp = createCampShell(ctx);
  // Co-op: thông báo phòng (trại và lượt chơi), bảng đồng đội và hồi sinh (chỉ khi phòng có từ hai người).
  const coopNotes = createCoopNotices(ctx);
  const coopHud = createCoopHud(ctx, hud, safe, coopNotes);
  // Dòng FPS và độ trễ mạng, bật tắt trong Cài đặt.
  const perf = createPerfStats(ctx);

  // Đổi màn: lớp trên <html> ẩn hoặc hiện HUD chiến đấu, cần ảo, cụm nút chiêu và vỏ trại lửa.
  const applyMode = (mode: AppMode): void => {
    const cls = document.documentElement.classList;
    cls.toggle("nst-mode-camp", mode === "camp");
    cls.toggle("nst-mode-run", mode === "run");
    cls.toggle("nst-mode-loading", mode === "loading");
  };
  applyMode(ctx.app.mode);

  let deadFor = 0;
  let lastPlayerId = -1;
  /** Đòn cuối của lần chết đang hiện ở sân thử (vẽ lại khi đổi ngôn ngữ). */
  let deathFell: FellBy | null = null;

  const closeTrialModals = (): void => {
    death.setVisible(false);
    clear.setVisible(false);
    deadFor = 0;
  };
  const restart = (): void => {
    closeTrialModals();
    cb.onRestart();
  };
  const death = new Modal(hud, "death", "modal.death.title", "modal.death.sub", "modal.retry", "modal.keyR", restart);
  const clear = new Modal(hud, "clear", "modal.clear.title", "modal.clear.sub", "modal.again", "modal.keyR", restart);

  // Phím R ở màn chết hoặc dọn sân: bắt ở pha capture để phím không lọt xuống thành Loạn Vũ.
  const onKey = (e: KeyboardEvent): void => {
    if (!death.visible && !clear.visible) return;
    if (e.code === "KeyR" || e.code === "Enter") {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) restart();
    }
  };
  window.addEventListener("keydown", onKey, { capture: true });

  const offs = [
    ctx.bus.on("runStart", () => {
      closeTrialModals();
      status.clearWave("");
      keys.classList.toggle("off", countHintRun() > KEY_HINT_RUNS);
    }),
    ctx.bus.on("roomEnter", (e) => {
      if (e.index > 0) keys.classList.add("off");
    }),
    ctx.bus.on("wave", (e) => {
      // Trong lượt chơi chỉ báo phòng lo phần đợt (runHud), không hiện biểu ngữ mỗi đợt.
      if (run.inRun()) return;
      status.setWave(e.index, e.total);
      clear.setVisible(false);
      const n = Math.min(e.index + 1, e.total);
      banner.show(t("hud.waveBanner", { n }), e.total > 0 ? t("run.banner.count", { n, total: e.total }) : "");
    }),
    ctx.bus.on("arenaClear", () => {
      if (run.inRun()) return;
      status.clearWave("hud.arenaClear");
      clear.setVisible(true);
    }),
    ctx.bus.on("combo", (e) => {
      const me = ctx.sim.getPlayerEntity(ctx.localPlayer);
      if (me && e.id === me.id) combo.onEvent(e.tier, e.dropped);
    }),
    ctx.bus.on("eclipse", (e) => {
      const me = ctx.sim.getPlayerEntity(ctx.localPlayer);
      if (me && e.id === me.id && e.active) banner.show(t("hud.eclipse"), t("hud.eclipseSub"), "eclipse", 2);
    }),
    ctx.app.onMode(applyMode),
    // Đổi ngôn ngữ: viết lại mọi chữ đang hiện của HUD.
    onLangChange(() => {
      status.relang();
      combo.relang();
      eclipse.relang();
      death.relang();
      death.setNote(fellHtml(deathFell));
      clear.relang();
      renderKeyHints(keys);
      run.relang();
      coopHud.relang();
    }),
  ];

  return {
    update(dt: number): void {
      perf.update(dt);
      const p = ctx.sim.getPlayerEntity(ctx.localPlayer);
      if (p && p.id !== lastPlayerId) {
        // Thực thể người chơi mới (vừa dựng lại sân): đóng các màn phủ cũ.
        const first = lastPlayerId < 0;
        lastPlayerId = p.id;
        if (!first) closeTrialModals();
      }
      const lost = status.update(p, dt);
      if (lost > 0 && p) vignette.pulse(lost / Math.max(1, p.maxHp));
      lowEdge.set(status.low);
      combo.update(p);
      dock.update(p);
      eclipse.update(p ? p.eclipseTicks : 0);

      // Màn chết kiểu Phase 1 chỉ dùng ở sân thử. Lượt chơi có màn kết quả riêng (runEnd).
      const inRun = run.inRun();
      if (inRun && (death.visible || clear.visible)) closeTrialModals();
      if (!inRun && p && p.action === "dead") {
        deadFor += dt;
        if (deadFor >= DEATH_DELAY_SEC && !death.visible) {
          deathFell = lastHit.snapshot();
          death.setNote(fellHtml(deathFell));
          banner.hide();
          death.setVisible(true);
        }
      } else if (deadFor > 0 || death.visible) {
        deadFor = 0;
        death.setVisible(false);
      }
      run.update(dt);
      coopHud.update(dt);
      floats.update(dt);
    },
    dispose(): void {
      for (const off of offs) off();
      window.removeEventListener("keydown", onKey, { capture: true });
      run.dispose();
      lastHit.dispose();
      runSettings.dispose();
      autoBtn.dispose();
      coopHud.dispose();
      coopNotes.dispose();
      perf.dispose();
      camp.dispose();
      floats.dispose();
      releaseSkillDock(ctx.uiRoot, dock);
      hud.remove();
    },
  };
}
