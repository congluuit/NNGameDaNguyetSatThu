import type { SimView } from "../game/context";
import { t } from "./i18n";
import { enemyLabel } from "./storyText";

/**
 * Thanh máu boss mảnh ở mép trên giữa màn: tên, máu có vệt trễ, vạch giáp bạc, mốc 50%.
 * Đọc thực thể qua sim.getEntity(run.state.bossId) mỗi khung, chỉ ghi DOM khi giá trị đổi.
 */
export class BossBar {
  private readonly root: HTMLDivElement;
  private readonly fill: HTMLElement;
  private readonly lag: HTMLElement;
  private readonly armor: HTMLElement;
  private readonly phaseEl: HTMLElement;
  private readonly nameEl: HTMLElement;
  private shown = false;
  private hpQ = -1;
  private armorQ = -1;
  private lagFrac = 1;
  private lagHold = 0;
  private lagQ = -1;
  private phase = 1;
  /** Loại boss đang hiện (đổi tên khi đổi boss). */
  private archetype = "boss";

  constructor(parent: HTMLElement) {
    this.root = document.createElement("div");
    this.root.className = "nst-boss";
    this.root.innerHTML = `<div class="nst-boss-head"><span class="nst-boss-name"></span><span class="nst-boss-phase"></span></div>
      <div class="nst-boss-bar"><i class="nst-boss-lag"></i><i class="nst-boss-fill"></i><i class="nst-boss-half"></i></div>
      <div class="nst-boss-armor"><i></i></div>`;
    this.nameEl = this.root.querySelector(".nst-boss-name") as HTMLElement;
    this.nameEl.textContent = enemyLabel(this.archetype);
    this.fill = this.root.querySelector(".nst-boss-fill") as HTMLElement;
    this.lag = this.root.querySelector(".nst-boss-lag") as HTMLElement;
    this.armor = this.root.querySelector(".nst-boss-armor") as HTMLElement;
    this.phaseEl = this.root.querySelector(".nst-boss-phase") as HTMLElement;
    parent.appendChild(this.root);
  }

  get visible(): boolean {
    return this.shown;
  }

  /** Gọi mỗi khung. Trả false khi không có boss (thanh ẩn). */
  update(sim: SimView, dt: number): boolean {
    const id = sim.run.state.bossId;
    const e = id ? sim.getEntity(id) : undefined;
    const alive = !!e && e.kind === "enemy" && e.hp > 0;
    this.setShown(alive);
    if (!alive || !e || e.kind !== "enemy") return false;
    if (e.archetype !== this.archetype) {
      this.archetype = e.archetype;
      this.nameEl.textContent = enemyLabel(e.archetype);
    }

    const frac = Math.max(0, Math.min(1, e.hp / Math.max(1, e.maxHp)));
    const q = Math.round(frac * 1000);
    if (q !== this.hpQ) {
      if (this.hpQ >= 0 && q < this.hpQ) this.lagHold = 0.35;
      else if (q > this.hpQ) this.lagFrac = frac;
      this.hpQ = q;
      this.fill.style.transform = `scaleX(${(q / 1000).toFixed(3)})`;
    }
    if (this.lagFrac > frac) {
      if (this.lagHold > 0) this.lagHold -= dt;
      else this.lagFrac = Math.max(frac, this.lagFrac - dt * 0.6);
    } else this.lagFrac = frac;
    const lq = Math.round(this.lagFrac * 1000);
    if (lq !== this.lagQ) {
      this.lagQ = lq;
      this.lag.style.transform = `scaleX(${(lq / 1000).toFixed(3)})`;
    }

    const aq = e.maxArmor > 0 && e.armor > 0 ? Math.round((e.armor / e.maxArmor) * 500) : 0;
    if (aq !== this.armorQ) {
      this.armorQ = aq;
      this.armor.classList.toggle("on", aq > 0);
      (this.armor.firstElementChild as HTMLElement).style.transform = `scaleX(${(aq / 500).toFixed(3)})`;
    }
    const ph = e.bossPhase || 1;
    if (ph !== this.phase) this.setPhase(ph);
    return true;
  }

  /** Đổi ngôn ngữ: viết lại tên và nhãn giai đoạn. */
  relang(): void {
    this.nameEl.textContent = enemyLabel(this.archetype);
    this.setPhase(this.phase);
  }

  /** Boss sang giai đoạn mới: nháy thanh. */
  onPhase(phase: number): void {
    this.setPhase(phase);
    this.root.classList.remove("flash");
    void this.root.offsetWidth;
    this.root.classList.add("flash");
  }

  reset(): void {
    this.setShown(false);
    this.hpQ = -1;
    this.armorQ = -1;
    this.lagQ = -1;
    this.lagFrac = 1;
    this.setPhase(1);
  }

  private setPhase(phase: number): void {
    this.phase = phase;
    this.root.classList.toggle("enraged", phase >= 2);
    this.phaseEl.textContent = phase >= 2 ? t("run.enraged") : "";
  }

  private setShown(on: boolean): void {
    if (on === this.shown) return;
    this.shown = on;
    this.root.classList.toggle("on", on);
    if (!on) {
      this.hpQ = -1;
      this.lagFrac = 1;
    }
  }
}
