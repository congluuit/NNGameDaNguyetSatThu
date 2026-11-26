import "./clearStamp.css";
import { registerStrings } from "./i18n";
import { JUICE_COLORS, Sequence, burstAt, inkSplatSvg, reducedMotion, ringAt, riseIn, shake, slam } from "./juice";

registerStrings("vi", {
  "clear.room": "Phòng Sạch",
  "clear.elite": "Hạ Tinh Anh",
});
registerStrings("en", {
  "clear.room": "Room Cleared",
  "clear.elite": "Elite Down",
});

/** Tổng thời gian con dấu (ms). Sim chờ 0,8 giây rồi mới chào phần thưởng, bảng phủ lên phần đuôi. */
const TOTAL_MS = 1000;
const EXIT_AT_MS = 720;

/**
 * Con dấu "Phòng Sạch" khi dọn hết quái một phòng (phòng tinh anh: "Hạ Tinh Anh", màu hổ phách).
 * Chữ đóng xuống trên vết mực, rung nhẹ, mực văng và tia lửa, rồi bay lên tan đi đúng lúc bảng phần thưởng
 * hiện. Phòng boss không dùng (màn kết quả có con dấu riêng). Không bắt chạm, nằm dưới bảng phần thưởng.
 */
export class ClearStamp {
  private readonly root: HTMLDivElement;
  private readonly ink: HTMLElement;
  private readonly title: HTMLElement;
  private readonly sub: HTMLElement;
  private readonly seq = new Sequence();

  constructor(parent: HTMLElement) {
    this.root = document.createElement("div");
    this.root.className = "nst-clear";
    this.root.setAttribute("aria-live", "polite");
    this.root.innerHTML = `<div class="nst-clear-ink">${inkSplatSvg(13, { spikes: 7, drops: 10, stretch: 1.8 })}</div>
      <div class="nst-clear-title"></div><div class="nst-clear-sub"></div>`;
    this.ink = this.root.querySelector(".nst-clear-ink") as HTMLElement;
    this.title = this.root.querySelector(".nst-clear-title") as HTMLElement;
    this.sub = this.root.querySelector(".nst-clear-sub") as HTMLElement;
    parent.appendChild(this.root);
  }

  play(title: string, sub: string, elite: boolean): void {
    this.seq.cancel(false);
    this.title.textContent = title;
    this.sub.textContent = sub;
    this.root.className = `nst-clear on${elite ? " elite" : ""}`;
    this.seq.at(TOTAL_MS, () => this.hide());
    // Vết mực mặc định ẩn, chỉ hoạt ảnh đưa nó lên. Giảm chuyển động thì cho hiện sẵn.
    const still = reducedMotion();
    this.ink.style.opacity = still ? "0.9" : "";
    if (still) return;
    const keep = (a: Animation | null): void => void this.seq.keep(a);
    const accent = elite ? "#e9a13a" : JUICE_COLORS.crimson;

    keep(
      this.ink.animate(
        [
          { scale: "0.2", rotate: "-14deg", opacity: 0 },
          { scale: "1.08", rotate: "2deg", opacity: 0.95, offset: 0.6 },
          { scale: "1", rotate: "0deg", opacity: 0.9 },
        ],
        { duration: 300, delay: 40, easing: "ease-out", fill: "both" },
      ),
    );
    const ms = 360;
    keep(slam(this.title, { from: 2.3, rot: -4, ms, delay: 60 }));
    this.seq.at(60 + ms * 0.55, () => {
      keep(shake(this.root, { amp: 5, ms: 280 }));
      ringAt(this.title, { color: accent, from: 24, to: 150, ms: 500, width: 3 });
      burstAt(this.title, { colors: [JUICE_COLORS.blood, "#3a0710"], count: 14, speed: [220, 520], life: [0.3, 0.6], size: [2.2, 5], kinds: ["ink"], radius: 26, drag: 4.5, gravity: 240 });
      burstAt(this.title, { colors: [accent, JUICE_COLORS.gold, JUICE_COLORS.paper], count: 18, speed: [180, 460], life: [0.3, 0.7], size: [1.8, 3.8], kinds: ["spark", "dot"], radius: 26 });
    });
    keep(riseIn(this.sub, 300, 260, -6));
    this.seq.at(EXIT_AT_MS, () => {
      keep(this.root.animate([{ opacity: 1, translate: "0 0" }, { opacity: 0, translate: "0 -18px" }], { duration: 260, easing: "ease-in", fill: "forwards" }));
    });
  }

  hide(): void {
    this.seq.cancel(false);
    this.root.className = "nst-clear";
  }
}
