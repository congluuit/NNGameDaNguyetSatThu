import type { RunPlayerState } from "../sim/run/runState";
import { t } from "./i18n";
import { categoryLabel, escapeHtml, getRewardDef, levelDotsHtml, rewardDesc, rewardIconHtml, rewardName } from "./runText";

/**
 * Nút tròn nhỏ ở mép phải (số món đã nhặt). Chạm thì mở danh sách gọn, chạm lần nữa hoặc chạm
 * ra ngoài thì đóng. Sim không tạm dừng. Danh sách chỉ dựng lại khi bộ phần thưởng đổi.
 */
export class RewardList {
  private readonly btn: HTMLButtonElement;
  private readonly count: HTMLElement;
  private readonly panel: HTMLDivElement;
  private readonly list: HTMLElement;
  private readonly titleEl: HTMLElement;
  private shown = false;
  private open = false;
  private key = "";
  private n = -1;
  private latest: RunPlayerState | null = null;

  constructor(parent: HTMLElement) {
    this.btn = document.createElement("button");
    this.btn.type = "button";
    this.btn.className = "nst-rwlist-btn";
    this.btn.setAttribute("aria-label", t("run.list.title"));
    this.btn.innerHTML = `<span class="nst-rwlist-dot"><b></b></span>`;
    this.count = this.btn.querySelector("b") as HTMLElement;
    this.panel = document.createElement("div");
    this.panel.className = "nst-rwlist";
    this.panel.innerHTML = `<div class="nst-rwlist-title"></div><div class="nst-rwlist-items"></div>`;
    this.list = this.panel.querySelector(".nst-rwlist-items") as HTMLElement;
    this.titleEl = this.panel.querySelector(".nst-rwlist-title") as HTMLElement;
    this.titleEl.textContent = t("run.list.title");

    const stop = (e: Event): void => e.stopPropagation();
    this.btn.addEventListener("pointerdown", stop);
    this.panel.addEventListener("pointerdown", stop);
    this.panel.addEventListener("wheel", stop, { passive: true });
    this.btn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.setOpen(!this.open);
      this.btn.blur();
    });
    this.panel.addEventListener("click", (e) => {
      e.stopPropagation();
      this.setOpen(false);
    });
    parent.append(this.btn, this.panel);
  }

  /** Nút tròn (đích bay của ân thưởng vừa chọn). */
  get anchor(): HTMLElement {
    return this.btn;
  }

  /** Gọi mỗi khung với trạng thái người chơi tại máy (null khi không trong lượt chơi). */
  update(ps: RunPlayerState | null, allowed: boolean): void {
    this.latest = ps;
    const n = ps ? ps.order.length : 0;
    const show = allowed && n > 0;
    if (show !== this.shown) {
      this.shown = show;
      this.btn.classList.toggle("on", show);
      if (!show) this.setOpen(false);
    }
    if (n !== this.n) {
      this.n = n;
      this.count.textContent = String(n);
    }
    if (this.open) this.render();
  }

  /** Đổi ngôn ngữ: viết lại tiêu đề, danh sách dựng lại ở lần mở kế. */
  relang(): void {
    this.titleEl.textContent = t("run.list.title");
    this.btn.setAttribute("aria-label", t("run.list.title"));
    this.key = "";
    if (this.open) this.render();
  }

  close(): void {
    this.setOpen(false);
  }

  reset(): void {
    this.setOpen(false);
    this.key = "";
    this.list.innerHTML = "";
  }

  dispose(): void {
    document.removeEventListener("pointerdown", this.onOutside, { capture: true });
    this.btn.remove();
    this.panel.remove();
  }

  private render(): void {
    const ps = this.latest;
    if (!ps) return;
    const key = ps.order.map((id) => `${id}:${ps.rewards[id] ?? 0}`).join("|");
    if (key === this.key) return;
    this.key = key;
    let html = "";
    // Mới nhặt nằm trên cùng.
    for (let i = ps.order.length - 1; i >= 0; i--) {
      const id = ps.order[i]!;
      const def = getRewardDef(id);
      const lv = ps.rewards[id] ?? 1;
      const cat = def?.category ?? "stat";
      html += `<div class="nst-rwlist-item cat-${cat}">${rewardIconHtml(id, "sm")}
        <div class="nst-rwlist-body"><div class="nst-rwlist-head"><b>${escapeHtml(rewardName(def, id))}</b>
        ${def?.instant ? "" : levelDotsHtml(lv, lv, def?.maxLevel ?? 3)}<span class="nst-rwlist-cat">${categoryLabel(cat)}</span></div>
        <div class="nst-rwlist-desc">${escapeHtml(rewardDesc(def, lv))}</div></div></div>`;
    }
    this.list.innerHTML = html;
  }

  private setOpen(on: boolean): void {
    if (on && !this.shown) on = false;
    if (on === this.open) return;
    this.open = on;
    this.panel.classList.toggle("on", on);
    this.btn.classList.toggle("open", on);
    if (on) {
      this.render();
      document.addEventListener("pointerdown", this.onOutside, { capture: true });
    } else {
      document.removeEventListener("pointerdown", this.onOutside, { capture: true });
    }
  }

  /** Chạm ra ngoài thì đóng, chạm đó vẫn đi tiếp xuống game. */
  private readonly onOutside = (e: PointerEvent): void => {
    const t = e.target as Node | null;
    if (t && (this.panel.contains(t) || this.btn.contains(t))) return;
    this.setOpen(false);
  };
}
