import "./dock.css";
import { COMBAT, MOVES } from "../data/moves";
import type { MoveId } from "../data/moves";
import { SIM_HZ } from "../sim/core/constants";
import type { PlayerEntity } from "../sim/core/entity";
import type { ButtonName } from "../sim/core/input";
import { dashRechargeTicks, maxDashCharges } from "../sim/player/state";
import { onLangChange, t } from "./i18n";
import { ICONS, MOON_SVG } from "./icons";
import { primaryKey } from "./keyLabels";
import { isTouchMode, onTouchModeChange } from "./touchMode";

/**
 * Cụm ô chiêu dùng chung cho HUD và điều khiển cảm ứng: HUD vẽ hồi chiêu lên đây,
 * TouchSource gắn sự kiện chạm vào chính các ô này. Mỗi #ui-root có đúng một cụm,
 * ai cần thì acquire, xong thì release (đếm tham chiếu).
 */

export type DockSlot = "attack" | "dash" | "skill1" | "skill2" | "skill3" | "ultimate";
export const DOCK_SLOTS: readonly DockSlot[] = ["attack", "dash", "skill1", "skill2", "skill3", "ultimate"];

export const SLOT_BUTTON: Readonly<Record<DockSlot, ButtonName>> = {
  attack: "Attack",
  dash: "Dash",
  skill1: "Skill1",
  skill2: "Skill2",
  skill3: "Skill3",
  ultimate: "Ultimate",
};

/** Tên ô chiêu theo ngôn ngữ hiện tại (khóa "skill.<ô>"). */
function slotName(slot: DockSlot): string {
  return t(`skill.${slot}`);
}

const SEAL_ROT: Readonly<Partial<Record<DockSlot, number>>> = { skill1: -5, skill2: 3, skill3: -3 };

const SKILL_MOVES: readonly MoveId[] = ["crescent", "pursuit", "whirl"];

/** Số chấm lướt tối đa vẽ được (COMBAT.dashCharges cộng phần thưởng). */
const MAX_PIPS = 4;

interface SkillCache {
  ticks: number;
  /** Tick lớn nhất thấy được kể từ lúc bắt đầu hồi, dự phòng khi MOVES chưa có cooldown. */
  observedMax: number;
}

function secondsText(ticks: number): string {
  if (ticks <= 0) return "";
  const s = ticks / SIM_HZ;
  return s < 1 ? s.toFixed(1) : String(Math.ceil(s));
}

export class SkillDock {
  readonly root: HTMLDivElement;
  readonly seals: Readonly<Record<DockSlot, HTMLDivElement>>;
  refs = 0;
  private readonly cdText = new Map<HTMLElement, string>();
  private readonly vars = new Map<string, string>();
  private readonly skills: SkillCache[] = [0, 1, 2].map(() => ({ ticks: 0, observedMax: 1 }));
  private readonly pips: HTMLElement;
  private pipCount = -1;
  private pipOn = -1;
  private readonly moonShadow: SVGCircleElement | null;
  private readonly resizeObs: ResizeObserver;
  private readonly offTouch: () => void;
  private readonly offLang: () => void;
  private wasReady = false;

  constructor(uiRoot: HTMLElement) {
    const root = document.createElement("div");
    root.className = "nst-dock";
    const seals = {} as Record<DockSlot, HTMLDivElement>;
    for (const slot of DOCK_SLOTS) {
      const el = document.createElement("div");
      el.dataset.slot = slot;
      el.setAttribute("role", "button");
      el.setAttribute("aria-label", slotName(slot));
      const shape = slot === "attack" ? "round" : slot === "dash" ? "ink" : slot === "ultimate" ? "moon" : "square";
      el.className = `nst-seal ${shape}`;
      el.innerHTML =
        (slot === "ultimate" ? MOON_SVG : ICONS[slot]) +
        `<div class="nst-cd"></div><div class="nst-cdt"></div>` +
        (slot === "attack" ? "" : `<span class="nst-key">${primaryKey(SLOT_BUTTON[slot])}</span>`) +
        `<span class="nst-label">${slotName(slot)}</span>`;
      // Ấn vuông đóng hơi lệch như dấu đóng tay.
      const rot = SEAL_ROT[slot];
      if (rot) el.style.setProperty("--rot", `${rot}deg`);
      root.appendChild(el);
      seals[slot] = el;
    }
    this.root = root;
    this.seals = seals;
    this.pips = document.createElement("div");
    this.pips.className = "nst-pips";
    seals.dash.appendChild(this.pips);
    this.moonShadow = seals.ultimate.querySelector(".nst-moon-shadow");
    uiRoot.appendChild(root);

    this.resizeObs = new ResizeObserver(() => this.layout());
    this.resizeObs.observe(root);
    this.offTouch = onTouchModeChange(() => this.layout());
    // Đổi ngôn ngữ: viết lại nhãn tên chiêu.
    this.offLang = onLangChange(() => {
      for (const slot of DOCK_SLOTS) {
        const el = this.seals[slot];
        el.setAttribute("aria-label", slotName(slot));
        const label = el.querySelector(".nst-label");
        if (label) label.textContent = slotName(slot);
      }
    });
    this.layout();
  }

  /** Vẽ trạng thái chiêu của người chơi. Chỉ ghi DOM khi giá trị đổi. */
  update(p: PlayerEntity | undefined): void {
    if (!p) return;
    const s = this.seals;

    // Lướt: chấm số lần còn, hết lần thì hiện thời gian hồi lần kế. Số lần tối đa có thể tăng
    // nhờ phần thưởng (Liên Ảnh Bộ), vẽ tối đa MAX_PIPS chấm.
    const hasMods = p.mods !== undefined;
    const maxCharges = Math.max(1, Math.min(MAX_PIPS, hasMods ? maxDashCharges(p) : Math.round(COMBAT.dashCharges)));
    if (maxCharges !== this.pipCount) {
      this.pipCount = maxCharges;
      this.pipOn = -1;
      this.pips.innerHTML = "<i></i>".repeat(maxCharges);
      this.pips.dataset.n = String(maxCharges);
    }
    if (p.dashCharges !== this.pipOn) {
      this.pipOn = p.dashCharges;
      this.pips.querySelectorAll("i").forEach((pip, i) => pip.classList.toggle("on", i < p.dashCharges));
      s.dash.classList.toggle("empty", p.dashCharges <= 0);
    }
    const rechargeMax = Math.max(1, hasMods ? dashRechargeTicks(p) : COMBAT.dashRechargeSec * SIM_HZ, p.dashRechargeTicks);
    const dashWait = p.dashCharges <= 0 ? p.dashRechargeTicks : 0;
    this.setCd(s.dash, dashWait / rechargeMax, secondsText(dashWait));

    // Ba skill.
    for (let i = 0; i < 3; i++) {
      const slot = (["skill1", "skill2", "skill3"] as const)[i]!;
      const ticks = p.cooldowns[i] ?? 0;
      const c = this.skills[i]!;
      if (ticks > c.ticks) c.observedMax = Math.max(ticks, 1);
      if (ticks <= 0 && c.ticks > 0) this.flash(s[slot]);
      c.ticks = ticks;
      const dataCd = MOVES[SKILL_MOVES[i]!]?.cooldown ?? 0;
      const max = dataCd > 0 ? Math.max(dataCd * SIM_HZ, ticks) : c.observedMax;
      this.setCd(s[slot], ticks / max, secondsText(ticks));
      this.toggle(s[slot], "cooling", ticks > 0);
    }

    // Chiêu cuối: trăng nạp dần, bật thì vòng ngoài là thời gian còn lại.
    const ult = s.ultimate;
    const gaugeMax = Math.max(1, COMBAT.gaugeMax);
    const active = p.eclipseTicks > 0;
    const frac = Math.min(1, Math.max(0, p.gauge / gaugeMax));
    const ready = !active && frac >= 1;
    this.toggle(ult, "active", active);
    this.toggle(ult, "ready", ready);
    if (ready && !this.wasReady) this.flash(ult);
    this.wasReady = ready;
    let ring = frac;
    let lit = frac;
    if (active) {
      ring = p.eclipseTicks / Math.max(1, COMBAT.eclipseDurationSec * SIM_HZ);
      lit = 1;
    }
    this.setVar(ult, "--ring", (Math.round(Math.min(1, ring) * 200) / 2).toFixed(1));
    if (this.moonShadow) {
      const dx = (Math.round(lit * 200) / 200) * 74;
      const key = `moon:${dx}`;
      if (this.vars.get("moon") !== key) {
        this.vars.set("moon", key);
        this.moonShadow.setAttribute("transform", `translate(${dx.toFixed(2)} 0)`);
      }
    }
    this.setText(ult.querySelector(".nst-cdt") as HTMLElement, active ? secondsText(p.eclipseTicks) : "");
  }

  dispose(): void {
    this.resizeObs.disconnect();
    this.offTouch();
    this.offLang();
    this.root.remove();
  }

  /** Đặt vị trí, cỡ từng ô theo chế độ (cảm ứng hay máy tính) và cỡ màn hình. */
  layout(): void {
    const W = this.root.clientWidth;
    const H = this.root.clientHeight;
    if (W === 0 || H === 0) return;
    const place = (slot: DockSlot, cx: number, cy: number, d: number): void => {
      const el = this.seals[slot];
      el.style.display = "";
      el.style.setProperty("--d", `${Math.round(d)}px`);
      el.style.left = `${Math.round(cx - d / 2)}px`;
      el.style.top = `${Math.round(cy - d / 2)}px`;
    };

    if (isTouchMode()) {
      const s = Math.min(1.3, Math.max(0.78, Math.min(W, H) / 390));
      const ax = W - 58 * s;
      const ay = H - 60 * s;
      const polar = (deg: number, r: number): [number, number] => {
        const a = (deg * Math.PI) / 180;
        return [ax + Math.cos(a) * r * s, ay - Math.sin(a) * r * s];
      };
      place("attack", ax, ay, 76 * s);
      // Lướt nằm sát nút Đánh, không ô nào chen giữa. Ba skill cùng cỡ, cách đều trên một cung
      // quanh nút Đánh, chiêu cuối ở vòng ngoài giữa skill 1 và skill 2.
      place("dash", ...polar(194, 74), 50 * s);
      place("skill1", ...polar(156, 92), 46 * s);
      place("skill2", ...polar(120, 92), 46 * s);
      place("skill3", ...polar(84, 92), 46 * s);
      place("ultimate", ...polar(138, 150), 50 * s);
      return;
    }

    // Máy tính: hàng ngang giữa dưới, ô Đánh ẩn (đã có chuột).
    this.seals.attack.style.display = "none";
    const row: Array<[DockSlot, number]> = [
      ["dash", 50],
      ["skill1", 56],
      ["skill2", 56],
      ["skill3", 56],
      ["ultimate", 66],
    ];
    const gap = 22;
    const total = row.reduce((sum, [, d]) => sum + d, 0) + gap * (row.length - 1);
    let x = (W - total) / 2;
    const baseY = H - 34;
    for (const [slot, d] of row) {
      place(slot, x + d / 2, baseY - d / 2, d);
      x += d + gap;
    }
  }

  private setCd(el: HTMLElement, frac: number, text: string): void {
    const q = Math.round(Math.min(1, Math.max(0, frac)) * 240) / 240;
    this.setVar(el, "--cd", q.toFixed(4));
    this.setText(el.querySelector(".nst-cdt") as HTMLElement, text);
  }

  private setVar(el: HTMLElement, name: string, value: string): void {
    const key = (el.dataset.slot ?? "") + name;
    if (this.vars.get(key) === value) return;
    this.vars.set(key, value);
    el.style.setProperty(name, value);
  }

  private setText(el: HTMLElement | null, text: string): void {
    if (!el || this.cdText.get(el) === text) return;
    this.cdText.set(el, text);
    el.textContent = text;
  }

  private toggle(el: HTMLElement, cls: string, on: boolean): void {
    if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on);
  }

  private flash(el: HTMLElement): void {
    el.classList.remove("flash");
    void el.offsetWidth;
    el.classList.add("flash");
  }
}

const docks = new WeakMap<HTMLElement, SkillDock>();

/** Lấy cụm ô chiêu của uiRoot, tạo nếu chưa có. */
export function acquireSkillDock(uiRoot: HTMLElement): SkillDock {
  let dock = docks.get(uiRoot);
  if (!dock) {
    dock = new SkillDock(uiRoot);
    docks.set(uiRoot, dock);
  }
  dock.refs++;
  return dock;
}

export function releaseSkillDock(uiRoot: HTMLElement, dock: SkillDock): void {
  dock.refs--;
  if (dock.refs <= 0 && docks.get(uiRoot) === dock) {
    dock.dispose();
    docks.delete(uiRoot);
  }
}
