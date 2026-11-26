import type { ViewApi } from "../game/context";
import { TRAITS } from "../data/stages";
import { t } from "./i18n";
import { escapeHtml, stageName, traitDesc, traitName } from "./runText";

/**
 * Giới thiệu stage và Chapter Traits lúc bắt đầu lượt chơi, tự tan, không chặn điều khiển. Nằm sát mép
 * trên, không che nhân vật và quái giữa sân. Thời gian hiện dài thêm theo số trait để kịp đọc.
 */
export class StageIntro {
  private readonly root: HTMLDivElement;
  private anim: Animation | null = null;

  constructor(parent: HTMLElement) {
    this.root = document.createElement("div");
    this.root.className = "nst-intro";
    parent.appendChild(this.root);
  }

  show(stageId: string, traits: readonly string[], durationMs?: number): void {
    let html = `<div class="nst-intro-kicker">${t("run.intro")}</div><div class="nst-intro-name">${escapeHtml(stageName(stageId))}</div>`;
    const rows = traits.filter((id) => TRAITS[id] !== undefined);
    if (rows.length) {
      html += `<div class="nst-intro-traits">`;
      for (const id of rows) html += `<div class="nst-intro-trait"><b>${escapeHtml(traitName(id))}</b><span>${escapeHtml(traitDesc(id))}</span></div>`;
      html += `</div>`;
    }
    this.root.innerHTML = html;
    const ms = durationMs ?? Math.min(5200, 2400 + 1300 * rows.length);
    this.anim?.cancel();
    this.anim = this.root.animate(
      [
        { opacity: 0, transform: "translate(-50%, -6px)" },
        { opacity: 1, transform: "translate(-50%, 0)", offset: 0.1 },
        { opacity: 1, transform: "translate(-50%, 0)", offset: 0.82 },
        { opacity: 0, transform: "translate(-50%, 4px)" },
      ],
      { duration: ms, easing: "ease-out", fill: "forwards" },
    );
  }

  hide(): void {
    this.anim?.cancel();
    this.anim = null;
  }
}

/** Phủ đen rồi tan nhanh khi sang phòng mới, che lúc render dựng lại sân. */
export class RoomFade {
  private readonly root: HTMLDivElement;
  private anim: Animation | null = null;

  constructor(parent: HTMLElement) {
    this.root = document.createElement("div");
    this.root.className = "nst-roomfade";
    parent.appendChild(this.root);
  }

  play(durationMs = 450): void {
    this.anim?.cancel();
    this.anim = this.root.animate(
      [{ opacity: 1 }, { opacity: 0.92, offset: 0.25 }, { opacity: 0 }],
      { duration: durationMs, easing: "ease-in" },
    );
  }

  cancel(): void {
    this.anim?.cancel();
    this.anim = null;
  }
}

/**
 * Mũi tên ở mép màn trỏ về phía cửa khi cửa nằm ngoài khung nhìn. Cửa trong khung nhìn thì
 * mũi tên đứng ngay trên cửa, chĩa xuống. Chỉ ghi DOM khi vị trí làm tròn đổi.
 */
export class DoorArrow {
  private readonly root: HTMLDivElement;
  private readonly glyph: HTMLElement;
  private active = false;
  private x = 0;
  private z = 0;
  private key = "";
  private readonly pt = { x: 0, y: 0 };

  constructor(parent: HTMLElement) {
    this.root = document.createElement("div");
    this.root.className = "nst-door";
    this.root.innerHTML = `<span class="nst-door-glyph"><svg viewBox="0 0 48 48" aria-hidden="true">
      <path d="M14 10 L38 24 L14 38 L20 24Z" fill="currentColor"/></svg></span>`;
    parent.appendChild(this.root);
    this.glyph = this.root.querySelector(".nst-door-glyph") as HTMLElement;
  }

  show(x: number, z: number): void {
    this.x = x;
    this.z = z;
    if (!this.active) {
      this.active = true;
      this.key = "";
      this.root.classList.add("on");
    }
  }

  hide(): void {
    if (!this.active) return;
    this.active = false;
    this.root.classList.remove("on");
  }

  update(view: ViewApi, canvas: HTMLCanvasElement): void {
    if (!this.active) return;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w === 0 || h === 0) return;
    const front = view.worldToScreen(this.x, 0.6, this.z, this.pt);
    const m = 34;
    let px = this.pt.x;
    let py = this.pt.y;
    let angle: number;
    let near = false;
    if (front && px >= m && px <= w - m && py >= m + 20 && py <= h - m) {
      // Cửa đang trong khung nhìn: đặt mũi tên ngay trên cửa, chĩa xuống.
      near = true;
      py -= 42;
      angle = 90;
    } else {
      const cx = w / 2;
      const cy = h / 2;
      let dx = px - cx;
      let dy = py - cy;
      if (!front) {
        dx = -dx;
        dy = -dy;
      }
      if (Math.abs(dx) < 1e-3 && Math.abs(dy) < 1e-3) dy = -1;
      const t = Math.min((cx - m) / Math.max(1e-3, Math.abs(dx)), (cy - m) / Math.max(1e-3, Math.abs(dy)));
      px = cx + dx * t;
      py = cy + dy * t;
      angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    }
    const key = `${Math.round(px)},${Math.round(py)},${Math.round(angle / 3)},${near ? 1 : 0}`;
    if (key === this.key) return;
    this.key = key;
    this.root.style.transform = `translate(${Math.round(px)}px, ${Math.round(py)}px)`;
    this.glyph.style.transform = `rotate(${Math.round(angle)}deg)`;
    this.root.classList.toggle("near", near);
  }
}
