import { SIM_HZ } from "../sim/core/constants";
import { t } from "./i18n";

/** Một tin chờ hiện trên biểu ngữ. */
interface BannerMsg {
  title: string;
  sub: string;
  variant: string;
  priority: number;
}

/** Thời gian một biểu ngữ, ms. Phần giữ chữ kết thúc ở 80%. */
const BANNER_MS = 1300;

/**
 * Biểu ngữ giữa trên màn: "Phòng 2", "Huyết Nguyệt Thực", "Cửa đã mở"... hiện rồi tự mờ.
 * Mỗi lúc chỉ một tin. Tin mới quan trọng ngang hoặc hơn thì thay ngay, tin kém quan trọng hơn thì chờ
 * tin đang hiện tắt rồi mới hiện (chỉ giữ tin chờ mới nhất), để "Cửa đã mở" không bị nuốt mất khi
 * người chơi vừa bật chiêu cuối. Độ ưu tiên: 0 thường, 1 tinh anh, 2 chiêu cuối, 3 boss.
 */
export class Banner {
  private readonly root: HTMLDivElement;
  private readonly title: HTMLElement;
  private readonly sub: HTMLElement;
  private anim: Animation | null = null;
  private priority = -1;
  private queued: BannerMsg | null = null;

  constructor(parent: HTMLElement) {
    this.root = document.createElement("div");
    this.root.className = "nst-banner";
    this.root.innerHTML = `<div class="nst-banner-title"></div><div class="nst-banner-sub"></div>`;
    parent.appendChild(this.root);
    this.title = this.root.querySelector(".nst-banner-title") as HTMLElement;
    this.sub = this.root.querySelector(".nst-banner-sub") as HTMLElement;
  }

  show(title: string, sub = "", variant = "", priority = 0): void {
    const busy = this.anim !== null && this.anim.playState === "running" && (this.anim.currentTime as number) < BANNER_MS * 0.8;
    if (busy && priority < this.priority) {
      this.queued = { title, sub, variant, priority };
      return;
    }
    this.play({ title, sub, variant, priority });
  }

  hide(): void {
    this.queued = null;
    this.anim?.cancel();
    this.anim = null;
    this.priority = -1;
  }

  private play(m: BannerMsg): void {
    this.title.textContent = m.title;
    this.sub.textContent = m.sub;
    this.root.className = `nst-banner ${m.variant}`;
    this.priority = m.priority;
    this.anim?.cancel();
    const anim = this.root.animate(
      [
        { opacity: 0, transform: "translateX(-50%) scale(1.12)" },
        { opacity: 1, transform: "translateX(-50%) scale(1)", offset: 0.12 },
        { opacity: 1, transform: "translateX(-50%) scale(1)", offset: 0.8 },
        { opacity: 0, transform: "translateX(-50%) scale(0.98)" },
      ],
      { duration: BANNER_MS, easing: "ease-out", fill: "forwards" },
    );
    this.anim = anim;
    anim.onfinish = () => {
      if (this.anim !== anim) return;
      this.priority = -1;
      const next = this.queued;
      this.queued = null;
      if (next) this.play(next);
    };
  }
}

/** Dòng đếm ngược Huyết Nguyệt Thực ở mép trên. */
export class EclipseTimer {
  private readonly root: HTMLDivElement;
  private readonly secs: HTMLElement;
  private readonly tint: HTMLDivElement;
  private on = false;
  private text = "";

  constructor(parent: HTMLElement, tintParent: HTMLElement) {
    this.tint = document.createElement("div");
    this.tint.className = "nst-eclipse-tint";
    tintParent.prepend(this.tint);
    this.root = document.createElement("div");
    this.root.className = "nst-eclipse-timer";
    this.root.innerHTML = `<span></span><b></b>`;
    parent.appendChild(this.root);
    this.secs = this.root.querySelector("b") as HTMLElement;
    this.relang();
  }

  relang(): void {
    (this.root.firstElementChild as HTMLElement).textContent = t("hud.eclipse");
  }

  update(eclipseTicks: number): void {
    const on = eclipseTicks > 0;
    if (on !== this.on) {
      this.on = on;
      this.root.classList.toggle("on", on);
      this.tint.classList.toggle("on", on);
    }
    if (!on) return;
    const text = (eclipseTicks / SIM_HZ).toFixed(1);
    if (text !== this.text) {
      this.text = text;
      this.secs.textContent = text;
    }
  }
}

/** Viền đỏ nháy khi người chơi mất máu. */
export class HurtVignette {
  private readonly root: HTMLDivElement;

  constructor(parent: HTMLElement) {
    this.root = document.createElement("div");
    this.root.className = "nst-vignette";
    parent.prepend(this.root);
  }

  pulse(strength: number): void {
    const peak = Math.min(1, 0.45 + strength);
    this.root.animate([{ opacity: peak }, { opacity: 0 }], { duration: 420, easing: "ease-out" });
  }
}

/**
 * Viền đỏ đập theo nhịp tim khi máu thấp. Thanh máu nằm ở góc, còn mắt người chơi dán vào nhân vật giữa
 * màn, nên cảnh báo sống còn phải nằm ở mép màn, chỗ khóe mắt vẫn thấy. Giảm chuyển động thì đứng yên.
 */
export class LowHealthEdge {
  private readonly root: HTMLDivElement;
  private on = false;

  constructor(parent: HTMLElement) {
    this.root = document.createElement("div");
    this.root.className = "nst-lowhp";
    parent.prepend(this.root);
  }

  set(on: boolean): void {
    if (on === this.on) return;
    this.on = on;
    this.root.classList.toggle("on", on);
  }
}

/** Màn phủ có tiêu đề và một nút (chết, dọn sạch sân). Chữ truyền vào là khóa i18n. */
export class Modal {
  readonly root: HTMLDivElement;
  private readonly button: HTMLButtonElement;
  visible = false;

  private readonly keys: [string, string, string, string];

  constructor(parent: HTMLElement, variant: string, title: string, sub: string, buttonText: string, keyHint: string, onClick: () => void) {
    this.keys = [title, sub, buttonText, keyHint];
    this.root = document.createElement("div");
    this.root.className = `nst-modal ${variant}`;
    this.root.innerHTML = `<div class="nst-modal-box">
      <div class="nst-modal-title"></div><div class="nst-modal-sub"></div><div class="nst-modal-note"></div>
      <button class="nst-btn" type="button"></button><span class="nst-modal-key"></span></div>`;
    this.button = this.root.querySelector("button") as HTMLButtonElement;
    this.relang();
    this.button.addEventListener("click", (e) => {
      e.stopPropagation();
      onClick();
    });
    // Chạm vào màn phủ không lọt xuống cần ảo hay canvas.
    this.root.addEventListener("pointerdown", (e) => e.stopPropagation());
    parent.appendChild(this.root);
  }

  relang(): void {
    const [title, sub, btn, key] = this.keys;
    (this.root.querySelector(".nst-modal-title") as HTMLElement).textContent = t(title);
    (this.root.querySelector(".nst-modal-sub") as HTMLElement).textContent = t(sub);
    (this.root.querySelector(".nst-modal-key") as HTMLElement).textContent = t(key);
    this.button.textContent = t(btn);
  }

  /** Khối chữ thêm dưới dòng phụ (HTML đã thoát), "" để bỏ. */
  setNote(html: string): void {
    (this.root.querySelector(".nst-modal-note") as HTMLElement).innerHTML = html;
  }

  setVisible(on: boolean): void {
    if (on === this.visible) return;
    this.visible = on;
    this.root.classList.toggle("on", on);
    if (on) this.button.focus({ preventScroll: true });
    else this.button.blur();
  }
}
