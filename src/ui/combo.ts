import { COMBAT } from "../data/moves";
import { SIM_HZ } from "../sim/core/constants";
import type { PlayerEntity } from "../sim/core/entity";
import { t } from "./i18n";

/** Màu và khóa tên theo mốc combo (mốc 0 là chưa tới mốc nào). */
const TIERS: ReadonlyArray<{ color: string; glow: string; name: string }> = [
  { color: "#e8e8ee", glow: "transparent", name: "" },
  { color: "#f2c6c0", glow: "#e0384a55", name: "hud.tier1" },
  { color: "#ff4d5e", glow: "#ff2a40aa", name: "hud.tier2" },
  { color: "#ffb347", glow: "#ff5a1fcc", name: "hud.tier3" },
];

export function comboTierOf(count: number): number {
  let tier = 0;
  COMBAT.comboTiers.forEach((t, i) => {
    if (count >= t) tier = i + 1;
  });
  return tier;
}

/** Hệ số dạng "1,2" theo dấu thập phân của ngôn ngữ. */
function multText(v: number): string {
  return String(Math.round(v * 100) / 100).replace(".", t("num.decimal"));
}

/**
 * Số combo to bên trái: nảy mỗi lần tăng, đổi màu theo mốc, mờ khi rớt. Từ mốc 1 trở đi có dòng hệ số
 * (sát thương, nạp trăng) để người chơi thấy combo nuôi chiêu cuối: hai hệ thống chạm nhau ở đây,
 * nên HUD phải nói ra, không để người chơi tự đoán.
 */
export class ComboMeter {
  readonly root: HTMLDivElement;
  private readonly num: HTMLElement;
  private readonly tierEl: HTMLElement;
  private readonly timer: HTMLElement;
  private readonly label: HTMLElement;
  private readonly mult: HTMLElement;
  private count = 0;
  private tier = -1;
  private timerQ = -1;
  /** Mốc lấy từ sự kiện combo (nguồn chuẩn), -1 thì tự tính từ COMBAT.comboTiers. */
  private eventTier = -1;

  constructor(parent: HTMLElement) {
    const root = document.createElement("div");
    root.className = "nst-combo";
    root.innerHTML = `<span class="nst-combo-num">0</span><span class="nst-combo-label"></span>
      <span class="nst-combo-tier"></span><span class="nst-combo-mult"></span><div class="nst-combo-timer"><i></i></div>`;
    parent.appendChild(root);
    this.root = root;
    this.num = root.querySelector(".nst-combo-num") as HTMLElement;
    this.tierEl = root.querySelector(".nst-combo-tier") as HTMLElement;
    this.timer = root.querySelector(".nst-combo-timer > i") as HTMLElement;
    this.label = root.querySelector(".nst-combo-label") as HTMLElement;
    this.mult = root.querySelector(".nst-combo-mult") as HTMLElement;
    this.relang();
  }

  relang(): void {
    this.label.textContent = t("hud.combo");
    const tier = TIERS[this.tier];
    if (tier) this.tierEl.textContent = tier.name ? t(tier.name) : "";
    this.writeMult();
  }

  private writeMult(): void {
    const tier = Math.max(0, this.tier);
    if (tier === 0) {
      this.mult.innerHTML = "";
      return;
    }
    const dmg = COMBAT.comboDamageMult[tier] ?? 1;
    const moon = COMBAT.comboGaugeMult[tier] ?? 1;
    this.mult.innerHTML = `<span>${t("hud.multDmg", { v: multText(dmg) })}</span><span class="moon">${t("hud.multMoon", { v: multText(moon) })}</span>`;
  }

  /** Gọi khi có sự kiện combo của người chơi tại máy. */
  onEvent(tier: number, dropped: boolean): void {
    this.eventTier = dropped ? -1 : tier;
  }

  update(p: PlayerEntity | undefined): void {
    const count = p ? Math.max(0, p.combo) : 0;
    if (count !== this.count) {
      const rose = count > this.count;
      this.count = count;
      if (count > 0) {
        this.num.textContent = String(count);
        this.root.classList.add("on");
        if (rose) {
          this.num.animate(
            [{ transform: "scale(1.45) rotate(-4deg)" }, { transform: "scale(0.94)" }, { transform: "scale(1)" }],
            { duration: 220, easing: "ease-out" },
          );
        }
      } else {
        this.root.classList.remove("on");
        this.eventTier = -1;
      }
    }
    if (count <= 0) return;

    const tier = Math.min(TIERS.length - 1, this.eventTier >= 0 ? this.eventTier : comboTierOf(count));
    if (tier !== this.tier) {
      const up = tier > this.tier && this.tier >= 0;
      this.tier = tier;
      const tierDef = TIERS[tier]!;
      this.root.style.setProperty("--tier-color", tierDef.color);
      this.root.style.setProperty("--tier-glow", tierDef.glow);
      this.tierEl.textContent = tierDef.name ? t(tierDef.name) : "";
      this.writeMult();
      if (up) {
        this.tierEl.animate(
          [{ transform: "translateX(-14px)", opacity: 0 }, { transform: "none", opacity: 1 }],
          { duration: 260, easing: "ease-out" },
        );
      }
    }
    const max = Math.max(1, COMBAT.comboDropSec * SIM_HZ);
    const q = Math.round(Math.min(1, (p?.comboTicks ?? 0) / max) * 100);
    if (q !== this.timerQ) {
      this.timerQ = q;
      this.timer.style.transform = `scaleX(${q / 100})`;
    }
  }
}
