/**
 * HUD co-op trong lượt chơi, chỉ hiện khi phòng có từ hai người:
 * - Bảng đồng đội bên trái dưới khung combo: chấm màu ấn, tên, thanh máu nhỏ, gục thì hiện tiến độ hồi sinh.
 * - Tên nổi trên đầu đồng đội (chiếu ra màn mỗi khung, ẩn khi ra ngoài khung nhìn).
 * - Vòng tiến độ trên đồng đội đã gục, kèm "Đứng cạnh để hồi sinh" khi mình còn sống mà đứng xa.
 *   Đồng đội gục ngoài khung nhìn thì vòng nhỏ bám mép màn để tìm đường.
 * - Mình gục: biểu ngữ giữa màn, không chặn bấm, "Chờ đồng đội hồi sinh" kèm tiến độ.
 * - Dòng báo khi có người gục và khi được hồi sinh (sự kiện death, revive).
 * - Ghi chú trong màn cài đặt lúc chơi chung: mở cài đặt không dừng trận (setPaused không có tác dụng).
 * Không phần nào bấm được, không che cụm nút chiêu hay cần ảo.
 */
import "./coop.css";
import { COOP } from "../../data/coop";
import type { PresentationContext } from "../../game/context";
import { secondsToTicks } from "../../sim/core/constants";
import type { PlayerEntity } from "../../sim/core/entity";
import { setText } from "../camp/screenFrame";
import { t } from "../i18n";
import type { CoopNotices } from "./notices";
import { memberName, playerColor } from "./util";

export interface CoopHud {
  update(dt: number): void;
  relang(): void;
  dispose(): void;
}

/** Độ cao (mét) đặt tên trên đầu và tâm vòng hồi sinh. Tham số trình bày. */
const TAG_Y = 2.3;
const RING_Y = 0.5;
/** Lề (px) giữ vòng hồi sinh bám mép khi đồng đội ở ngoài khung nhìn. */
const EDGE = 40;
/** Khung kẹp theo chiều dọc: từ EDGE_TOP px tới EDGE_BOTTOM chiều cao màn. */
const EDGE_TOP = 96;
const EDGE_BOTTOM = 0.45;

interface Mate {
  playerId: number;
  row: HTMLElement;
  name: HTMLElement;
  fill: HTMLElement;
  state: HTMLElement;
  tag: HTMLElement;
  ring: HTMLElement;
  ringName: HTMLElement;
  ringHint: HTMLElement;
  key: string;
  tagKey: string;
  ringKey: string;
}

export function createCoopHud(ctx: PresentationContext, hud: HTMLElement, safe: HTMLElement, notices: CoopNotices): CoopHud {
  const layer = document.createElement("div");
  layer.className = "nst-coop-layer";
  hud.appendChild(layer);
  const panel = document.createElement("div");
  panel.className = "nst-coop-team";
  safe.appendChild(panel);
  const down = document.createElement("div");
  down.className = "nst-coop-down";
  down.innerHTML = `<div class="nst-coop-down-title"></div><div class="nst-coop-down-sub"></div><div class="nst-coop-down-bar"><i></i></div>`;
  hud.appendChild(down);
  const downTitle = down.querySelector(".nst-coop-down-title") as HTMLElement;
  const downSub = down.querySelector(".nst-coop-down-sub") as HTMLElement;
  const downFill = down.querySelector(".nst-coop-down-bar i") as HTMLElement;

  const mates = new Map<number, Mate>();
  const pt = { x: 0, y: 0 };
  let shown = false;
  let downShown = false;
  let downKey = -1;
  let note: HTMLElement | null = null;

  const fullTicks = (): number => Math.max(1, secondsToTicks(COOP.reviveSec));
  const active = (): boolean => ctx.app.mode === "run" && ctx.coop.state.members.length > 1;
  const nameOf = (playerId: number): string => {
    if (playerId === ctx.localPlayer) return t("coop.you");
    return memberName(ctx.coop.state.members.find((m) => m.playerId === playerId), playerId);
  };
  const playerOfEntity = (id: number): PlayerEntity | undefined => {
    const e = ctx.sim.getEntity(id);
    return e && e.kind === "player" ? e : undefined;
  };

  function mate(playerId: number): Mate {
    let m = mates.get(playerId);
    if (m) return m;
    const color = playerColor(playerId);
    const row = document.createElement("div");
    row.className = "nst-coop-mate";
    row.style.setProperty("--pc", color);
    row.innerHTML = `<i class="nst-coop-mate-seal"></i><span class="nst-coop-mate-body"><span class="nst-coop-mate-name"></span><span class="nst-coop-mate-bar"><i></i></span></span><em class="nst-coop-mate-state"></em>`;
    panel.appendChild(row);
    const tag = document.createElement("div");
    tag.className = "nst-coop-nametag";
    tag.style.setProperty("--pc", color);
    const ring = document.createElement("div");
    ring.className = "nst-coop-ring";
    ring.style.setProperty("--pc", color);
    ring.innerHTML = `<span class="nst-coop-ring-name"></span><i class="nst-coop-ring-disc"><i></i></i><span class="nst-coop-ring-hint"></span>`;
    layer.append(tag, ring);
    m = {
      playerId,
      row,
      name: row.querySelector(".nst-coop-mate-name") as HTMLElement,
      fill: row.querySelector(".nst-coop-mate-bar i") as HTMLElement,
      state: row.querySelector(".nst-coop-mate-state") as HTMLElement,
      tag,
      ring,
      ringName: ring.querySelector(".nst-coop-ring-name") as HTMLElement,
      ringHint: ring.querySelector(".nst-coop-ring-hint") as HTMLElement,
      key: "",
      tagKey: "",
      ringKey: "",
    };
    mates.set(playerId, m);
    return m;
  }

  function dropMate(m: Mate): void {
    m.row.remove();
    m.tag.remove();
    m.ring.remove();
    mates.delete(m.playerId);
  }

  /** Chiếu điểm thế giới ra màn. Trả "in" nếu trong khung, "out" nếu ngoài (pt đã kẹp vào mép), "none" nếu không vẽ được. */
  function project(x: number, y: number, z: number, clamp: boolean): "in" | "out" | "none" {
    const w = ctx.canvas.clientWidth;
    const h = ctx.canvas.clientHeight;
    if (w === 0 || h === 0) return "none";
    const front = ctx.view.worldToScreen(x, y, z, pt);
    if (front && pt.x >= 0 && pt.x <= w && pt.y >= 0 && pt.y <= h) return "in";
    if (!clamp) return "none";
    // Kẹp vào khung từ dưới hàng khung máu tới giữa màn: nửa dưới là cần ảo và cụm nút chiêu.
    const top = EDGE_TOP;
    const bottom = Math.max(top + 40, h * EDGE_BOTTOM);
    // Sau camera: lật qua tâm màn rồi mới kẹp.
    const sx = front ? pt.x : w - pt.x;
    const sy = front ? pt.y : h - pt.y;
    pt.x = Math.max(EDGE, Math.min(w - EDGE, sx));
    pt.y = Math.max(top, Math.min(bottom, sy));
    return "out";
  }

  function updateMate(m: Mate, p: PlayerEntity | undefined, me: PlayerEntity | undefined): void {
    const dead = !!p && p.action === "dead";
    const hpFrac = p ? Math.max(0, Math.min(1, p.hp / Math.max(1, p.maxHp))) : 0;
    const revFrac = dead && p ? Math.max(0, Math.min(1, p.reviveTicks / fullTicks())) : 0;
    const name = nameOf(m.playerId);
    // Bảng bên trái.
    const key = `${name}|${dead ? 1 : 0}|${Math.round((dead ? revFrac : hpFrac) * 100)}|${p ? 1 : 0}`;
    if (key !== m.key) {
      m.key = key;
      setText(m.name, name);
      m.row.classList.toggle("down", dead);
      m.row.classList.toggle("gone", !p);
      m.row.classList.toggle("low", !dead && hpFrac < 0.3);
      m.fill.style.transform = `scaleX(${dead ? revFrac : hpFrac})`;
      setText(m.state, dead ? t("coop.downTag") : "");
    }
    // Tên nổi trên đầu (đồng đội còn đứng).
    let tagKey = "";
    let ringKey = "";
    if (p) {
      const pos = ctx.view.getDisplayPosition(p.id) ?? p;
      if (!dead && project(pos.x, TAG_Y, pos.z, false) === "in") tagKey = `${Math.round(pt.x)},${Math.round(pt.y)}`;
      if (dead) {
        const where = project(pos.x, RING_Y, pos.z, true);
        if (where !== "none") {
          let hint = "";
          if (where === "in" && me && me.action !== "dead") {
            const dx = me.x - p.x;
            const dz = me.z - p.z;
            hint = dx * dx + dz * dz <= COOP.reviveRadius * COOP.reviveRadius ? t("coop.reviving") : t("coop.reviveHint");
          }
          ringKey = `${Math.round(pt.x)},${Math.round(pt.y)},${where},${Math.round(revFrac * 100)},${hint},${name}`;
          if (ringKey !== m.ringKey) {
            m.ring.style.transform = `translate(${Math.round(pt.x)}px, ${Math.round(pt.y)}px)`;
            m.ring.style.setProperty("--p", revFrac.toFixed(3));
            m.ring.classList.toggle("edge", where === "out");
            m.ring.classList.toggle("near", hint === t("coop.reviving"));
            setText(m.ringName, name);
            setText(m.ringHint, hint);
          }
        }
      }
    }
    if (tagKey !== m.tagKey) {
      if (tagKey) {
        const [x, y] = tagKey.split(",");
        m.tag.style.transform = `translate(${x}px, ${y}px)`;
        setText(m.tag, name);
      }
      m.tag.classList.toggle("on", !!tagKey);
      m.tagKey = tagKey;
    } else if (tagKey && m.tag.textContent !== name) setText(m.tag, name);
    if (ringKey !== m.ringKey) {
      m.ring.classList.toggle("on", !!ringKey);
      m.ringKey = ringKey;
    }
  }

  function updateDown(me: PlayerEntity | undefined): void {
    const phase = ctx.sim.run.state.phase;
    const on = !!me && me.action === "dead" && phase !== "victory" && phase !== "defeat";
    if (on !== downShown) {
      downShown = on;
      down.classList.toggle("on", on);
      document.documentElement.classList.toggle("nst-coop-downed", on);
      if (on) relangDown();
    }
    if (!on || !me) return;
    const frac = Math.max(0, Math.min(1, me.reviveTicks / fullTicks()));
    const k = Math.round(frac * 200);
    if (k === downKey) return;
    downKey = k;
    downFill.style.transform = `scaleX(${frac.toFixed(3)})`;
    down.classList.toggle("reviving", frac > 0);
  }

  function relangDown(): void {
    setText(downTitle, t("coop.downTitle"));
    setText(downSub, t("coop.downSub"));
  }

  /** Ghi chú trong màn cài đặt trong lượt chơi (src/ui/camp/runSettings.ts dựng màn, ui co-op chỉ chen một dòng). */
  function syncSettingsNote(on: boolean): void {
    if (!note) {
      const head = ctx.uiRoot.querySelector<HTMLElement>(".nst-run-set .nst-set .nst-camp-head-text");
      if (!head) return;
      note = document.createElement("div");
      note.className = "nst-coop-setnote";
      head.appendChild(note);
    }
    note.classList.toggle("on", on);
    if (on) setText(note, t("coop.runNote"));
  }

  const offs = [
    ctx.bus.on("revive", (e) => {
      if (!active()) return;
      const name = nameOf(e.playerId);
      const by = e.byId ? playerOfEntity(e.byId) : undefined;
      notices.show(by ? t("coop.revived", { by: nameOf(by.playerId), name }) : t("coop.selfRevived", { name }));
    }),
    ctx.bus.on("death", (e) => {
      if (!active()) return;
      const p = playerOfEntity(e.id);
      if (!p || p.playerId === ctx.localPlayer) return;
      // Cả phòng gục là thua, màn kết quả đã đủ rõ.
      const phase = ctx.sim.run.state.phase;
      if (phase !== "defeat") notices.show(t("coop.downed", { name: nameOf(p.playerId) }), true);
    }),
  ];

  return {
    update(): void {
      const on = active();
      if (on !== shown) {
        shown = on;
        layer.classList.toggle("on", on);
        panel.classList.toggle("on", on);
        if (!on) {
          for (const m of Array.from(mates.values())) dropMate(m);
          down.classList.remove("on");
          downShown = false;
          document.documentElement.classList.remove("nst-coop-downed");
        }
      }
      syncSettingsNote(ctx.coop.state.status === "inRun" || on);
      if (!on) return;
      const st = ctx.coop.state;
      const local = ctx.localPlayer;
      const me = ctx.sim.getPlayerEntity(local);
      const seen = new Set<number>();
      for (const mem of st.members) {
        if (mem.playerId === local) continue;
        seen.add(mem.playerId);
        updateMate(mate(mem.playerId), ctx.sim.getPlayerEntity(mem.playerId), me);
      }
      for (const m of Array.from(mates.values())) if (!seen.has(m.playerId)) dropMate(m);
      updateDown(me);
    },
    relang(): void {
      for (const m of mates.values()) {
        m.key = "";
        m.ringKey = "";
        m.tagKey = "";
      }
      if (downShown) relangDown();
      if (note?.classList.contains("on")) setText(note, t("coop.runNote"));
    },
    dispose(): void {
      for (const off of offs) off();
      layer.remove();
      panel.remove();
      down.remove();
      note?.remove();
      document.documentElement.classList.remove("nst-coop-downed");
    },
  };
}
