import type { PlayerEntity } from "../sim/core/entity";
import { t } from "./i18n";
import { mountHeroAvatar } from "./storyText";

/** Hồi một lần từ chừng này phần máu tối đa trở lên thì thanh nháy sáng. Hồi lẻ (hồi dần, Huyết Ảnh) chỉ ánh nhẹ. */
const FLASH_HEAL_FRAC = 0.03;
/** Giữ ánh hồi nhẹ chừng này giây sau lần hồi lẻ cuối. */
const GLOW_HOLD_SEC = 0.6;

/**
 * Khung góc trái trên: ảnh đại diện trong ấn, thanh máu có vệt trễ và vệt Huyết Ảnh, dòng đợt quái (sân thử).
 * Không ghi tên nhân vật: chơi một mình thì tên không giúp gì giữa trận, ảnh đại diện đã đủ nhận ra.
 * Máu tăng nhiều thì thanh nháy sáng, hồi lẻ thì ánh nhẹ. Máu thấp thì thanh đập và low = true để HUD bật viền cảnh báo.
 * Vệt Huyết Ảnh (PlayerEntity.rallyHp) nối sau phần máu còn lại: phần máu đánh trả để lấy lại được.
 */
export class StatusPanel {
  readonly root: HTMLDivElement;
  private readonly hpBox: HTMLElement;
  private readonly hpFill: HTMLElement;
  private readonly hpLag: HTMLElement;
  private readonly hpRally: HTMLElement;
  private readonly hpText: HTMLElement;
  private readonly waveEl: HTMLElement;
  private readonly crest: HTMLElement;
  /** Khóa chuỗi của dòng đợt khi đang hiện chữ thay số (ví dụ "đã dọn sạch sân"). */
  private waveText = "";
  private hp = -1;
  private maxHp = -1;
  private lag = 1;
  private lagHold = 0;
  private lagWritten = -1;
  private rallyWritten = -1;
  /** Giây còn lại của ánh hồi nhẹ. */
  private glow = 0;
  /** Máu đang ở mức thấp (30% trở xuống, còn sống). */
  low = false;
  private waveKey = "";

  constructor(parent: HTMLElement) {
    const root = document.createElement("div");
    root.className = "nst-status";
    root.innerHTML = `
      <div class="nst-crest"><span class="nst-crest-text"></span></div>
      <div class="nst-bars">
        <div class="nst-hp"><i class="nst-hp-lag"></i><i class="nst-hp-rally"></i><i class="nst-hp-fill"></i><span class="nst-hp-text"></span></div>
        <div class="nst-wave"></div>
      </div>`;
    parent.appendChild(root);
    this.root = root;
    this.hpBox = root.querySelector(".nst-hp") as HTMLElement;
    this.hpFill = root.querySelector(".nst-hp-fill") as HTMLElement;
    this.hpLag = root.querySelector(".nst-hp-lag") as HTMLElement;
    this.hpRally = root.querySelector(".nst-hp-rally") as HTMLElement;
    this.hpText = root.querySelector(".nst-hp-text") as HTMLElement;
    this.waveEl = root.querySelector(".nst-wave") as HTMLElement;
    this.crest = root.querySelector(".nst-crest-text") as HTMLElement;
    // Ảnh đại diện Dạ Liêm thay chữ trong ấn (ảnh lỗi thì giữ chữ).
    mountHeroAvatar(root.querySelector(".nst-crest") as HTMLElement);
    this.relang();
  }

  /** Viết lại chữ theo ngôn ngữ hiện tại. */
  relang(): void {
    this.crest.innerHTML = t("hud.crest");
    this.root.setAttribute("aria-label", t("hud.name"));
    if (this.waveKey) {
      const [i, n] = this.waveKey.split("/").map(Number);
      this.waveKey = "";
      this.setWave(i ?? 0, n ?? 0);
    } else if (this.waveText) {
      this.waveEl.textContent = t(this.waveText);
    }
  }

  /** Trả về lượng máu vừa mất (để HUD nháy viền đỏ). */
  update(p: PlayerEntity | undefined, dt: number): number {
    if (!p) return 0;
    const hp = Math.max(0, p.hp);
    const max = Math.max(1, p.maxHp);
    const frac = Math.min(1, hp / max);
    let lost = 0;
    if (hp !== this.hp || max !== this.maxHp) {
      if (this.hp >= 0 && hp < this.hp && max === this.maxHp) {
        lost = this.hp - hp;
        this.lagHold = 0.45;
      } else {
        // Hồi máu: hồi nhiều thì thanh nháy sáng một nhịp, hồi lẻ (hồi dần, Huyết Ảnh) thì ánh nhẹ cho khỏi chớp liên tục.
        if (this.hp >= 0 && hp > this.hp && hp > 0) {
          if (hp - this.hp >= max * FLASH_HEAL_FRAC) {
            this.hpBox.animate([{ filter: "brightness(1.9)" }, { filter: "none" }], { duration: 380, easing: "ease-out" });
          } else {
            if (this.glow <= 0) this.hpBox.classList.add("mend");
            this.glow = GLOW_HOLD_SEC;
          }
        }
        this.lag = frac;
      }
      this.hp = hp;
      this.maxHp = max;
      this.hpFill.style.transform = `scaleX(${frac.toFixed(4)})`;
      this.hpText.textContent = `${Math.ceil(hp)} / ${Math.round(max)}`;
      const low = frac <= 0.3 && hp > 0;
      if (low !== this.low) {
        this.low = low;
        this.hpBox.classList.toggle("low", low);
      }
    }
    // Vệt trễ: giữ một nhịp rồi tụt về máu thật.
    if (this.lag > frac) {
      if (this.lagHold > 0) this.lagHold -= dt;
      else this.lag = Math.max(frac, this.lag - dt * 0.8);
    } else {
      this.lag = frac;
    }
    const q = Math.round(this.lag * 1000);
    if (q !== this.lagWritten) {
      this.lagWritten = q;
      this.hpLag.style.transform = `scaleX(${(q / 1000).toFixed(3)})`;
    }
    // Vệt Huyết Ảnh: từ đầu thanh tới máu + phần lấy lại được (nằm dưới phần máu thật nên chỉ lộ đoạn sau).
    const rally = hp > 0 && p.rallyHp > 0 ? p.rallyHp : 0;
    const r = rally > 0 ? Math.round(Math.min(1, (hp + rally) / max) * 1000) : 0;
    if (r !== this.rallyWritten) {
      this.rallyWritten = r;
      this.hpRally.style.transform = `scaleX(${(r / 1000).toFixed(3)})`;
      this.hpBox.classList.toggle("rally", r > 0);
    }
    if (this.glow > 0) {
      this.glow -= dt;
      if (this.glow <= 0) this.hpBox.classList.remove("mend");
    }
    return lost;
  }

  /** index tính từ 0. */
  setWave(index: number, total: number): void {
    const key = `${index}/${total}`;
    if (key === this.waveKey) return;
    this.waveKey = key;
    this.waveText = "";
    this.waveEl.innerHTML = total > 0 ? t("hud.wave", { n: Math.min(index + 1, total), total }) : "";
  }

  /** Xóa dòng đợt, hoặc thay bằng chuỗi theo khóa textKey. */
  clearWave(textKey = ""): void {
    this.waveKey = "";
    this.waveText = textKey;
    this.waveEl.textContent = textKey ? t(textKey) : "";
  }
}
