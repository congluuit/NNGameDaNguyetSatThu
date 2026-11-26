import { Button } from "../sim/core/input";
import type { InputCommand } from "../sim/core/input";
import { DOCK_SLOTS, SLOT_BUTTON, acquireSkillDock, releaseSkillDock } from "../ui/skillDock";
import type { SkillDock } from "../ui/skillDock";
import { isTouchMode, onTouchModeChange } from "../ui/touchMode";
import type { InputContext, InputSource } from "./types";

/** Bán kính cần ảo (px CSS) ở cỡ chuẩn, vùng chết tính theo tỉ lệ bán kính. */
const STICK_RADIUS = 48;
const DEAD_ZONE = 0.16;
/** Kéo quá bán kính này (tỉ lệ) thì đế cần trôi theo ngón. */
const FOLLOW_RATIO = 1.35;

/**
 * Điều khiển cảm ứng: cần ảo động ở nửa trái (chạm đâu hiện đó), cụm nút ấn triện bên phải.
 * Các nút chính là ô chiêu của HUD (skillDock), nên hồi chiêu chỉ vẽ một lần.
 * Nhiều ngón cùng lúc: mỗi pointerId giữ một vai trò riêng, có setPointerCapture.
 * Không ghi aim: sim tự ngắm quái gần.
 */
export class TouchSource implements InputSource {
  readonly name = "touch";
  private readonly uiRoot: HTMLElement;
  private readonly dock: SkillDock;
  private readonly zone: HTMLDivElement;
  private readonly base: HTMLDivElement;
  private readonly knob: HTMLDivElement;
  private readonly cleanup: Array<() => void> = [];

  private stickId = -1;
  private originX = 0;
  private originY = 0;
  /** Trục cần theo màn hình: phải là +x, lên trên là +y. Độ dài 0 đến 1. */
  private axisX = 0;
  private axisY = 0;
  /** pointerId đang giữ nút nào. */
  private readonly held = new Map<number, number>();
  private latched = 0;

  constructor(uiRoot: HTMLElement) {
    this.uiRoot = uiRoot;
    this.dock = acquireSkillDock(uiRoot);

    this.zone = document.createElement("div");
    this.zone.className = "nst-stick-zone";
    this.base = document.createElement("div");
    this.base.className = "nst-stick-base";
    this.knob = document.createElement("div");
    this.knob.className = "nst-stick-knob";
    this.zone.append(this.base, this.knob);
    this.dock.root.prepend(this.zone);
    this.placeIdle();

    this.listen(this.zone, "pointerdown", this.onStickDown);
    this.listen(this.zone, "pointermove", this.onStickMove);
    this.listen(this.zone, "pointerup", this.onStickUp);
    this.listen(this.zone, "pointercancel", this.onStickUp);
    this.listen(this.zone, "lostpointercapture", this.onStickUp);

    for (const slot of DOCK_SLOTS) {
      const el = this.dock.seals[slot];
      const bit = Button[SLOT_BUTTON[slot]];
      const down = (e: PointerEvent): void => this.onButtonDown(e, el, bit);
      const up = (e: PointerEvent): void => this.onButtonUp(e, el);
      this.listen(el, "pointerdown", down);
      this.listen(el, "pointerup", up);
      this.listen(el, "pointercancel", up);
      this.listen(el, "lostpointercapture", up);
    }

    // Chặn cuộn, phóng to, menu ngữ cảnh, bôi đen khi giữ lâu.
    const prevent = (e: Event): void => {
      if (e.cancelable) e.preventDefault();
    };
    this.listen(uiRoot, "contextmenu", prevent);
    this.listen(this.dock.root, "touchstart", prevent, { passive: false });
    this.listen(this.dock.root, "touchmove", prevent, { passive: false });
    this.listen(document, "gesturestart", prevent);
    const preventOnTouch = (e: Event): void => {
      if (isTouchMode()) prevent(e);
    };
    this.listen(document, "dblclick", preventOnTouch);
    this.listen(document, "selectstart", preventOnTouch);
    this.cleanup.push(onTouchModeChange((on) => (on ? this.placeIdle() : this.reset())));
    const onResize = (): void => {
      if (this.stickId < 0) this.placeIdle();
    };
    this.listen(window, "resize", onResize);
  }

  contribute(cmd: InputCommand, ctx: InputContext): void {
    const right = this.axisX;
    const up = this.axisY;
    if (right !== 0 || up !== 0) {
      // Giống bàn phím: đổi hướng màn hình sang XZ bằng hướng camera.
      const fx = ctx.cameraForwardX;
      const fz = ctx.cameraForwardZ;
      cmd.moveX += right * fz + up * fx;
      cmd.moveZ += -right * fx + up * fz;
    }
    let buttons = this.latched;
    for (const bit of this.held.values()) buttons |= bit;
    cmd.buttons |= buttons;
  }

  endSample(): void {
    this.latched = 0;
  }

  reset(): void {
    for (const el of Object.values(this.dock.seals)) el.classList.remove("down");
    this.held.clear();
    this.latched = 0;
    this.releaseStick();
  }

  dispose(): void {
    for (const off of this.cleanup) off();
    this.cleanup.length = 0;
    this.reset();
    this.zone.remove();
    releaseSkillDock(this.uiRoot, this.dock);
  }

  // ------------------------------------------------------------ cần ảo

  private readonly onStickDown = (e: PointerEvent): void => {
    if (this.stickId >= 0 || e.button > 0) return;
    e.preventDefault();
    this.stickId = e.pointerId;
    try {
      this.zone.setPointerCapture(e.pointerId);
    } catch {
      // Pointer đã mất (trình duyệt cũ), bỏ qua.
    }
    const r = this.zone.getBoundingClientRect();
    this.originX = e.clientX - r.left;
    this.originY = e.clientY - r.top;
    this.zone.classList.add("active");
    this.applyStick(e);
  };

  private readonly onStickMove = (e: PointerEvent): void => {
    if (e.pointerId !== this.stickId) return;
    this.applyStick(e);
  };

  private readonly onStickUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.stickId) return;
    this.releaseStick();
  };

  private applyStick(e: PointerEvent): void {
    const r = this.zone.getBoundingClientRect();
    const px = e.clientX - r.left;
    const py = e.clientY - r.top;
    const R = this.radius();
    let dx = px - this.originX;
    let dy = py - this.originY;
    let len = Math.hypot(dx, dy);
    // Kéo quá xa thì kéo đế theo, đổi hướng gấp không phải đưa ngón về giữa.
    if (len > R * FOLLOW_RATIO) {
      const k = (len - R * FOLLOW_RATIO) / len;
      this.originX += dx * k;
      this.originY += dy * k;
      dx = px - this.originX;
      dy = py - this.originY;
      len = Math.hypot(dx, dy);
    }
    const clamped = Math.min(len, R);
    const nx = len > 1e-6 ? dx / len : 0;
    const ny = len > 1e-6 ? dy / len : 0;
    const t = clamped / R;
    const mag = t <= DEAD_ZONE ? 0 : Math.min(1, (t - DEAD_ZONE) / (1 - DEAD_ZONE));
    this.axisX = nx * mag;
    this.axisY = -ny * mag;
    this.base.style.transform = `translate(${this.originX}px, ${this.originY}px)`;
    this.knob.style.transform = `translate(${this.originX + nx * clamped}px, ${this.originY + ny * clamped}px)`;
  }

  private releaseStick(): void {
    this.stickId = -1;
    this.axisX = 0;
    this.axisY = 0;
    this.zone.classList.remove("active");
    this.placeIdle();
  }

  private radius(): number {
    const s = Math.min(1.3, Math.max(0.8, Math.min(window.innerWidth, window.innerHeight) / 390));
    return STICK_RADIUS * s;
  }

  /** Vị trí nghỉ (mờ) gợi ý chỗ đặt ngón trái. */
  private placeIdle(): void {
    const h = this.zone.clientHeight || window.innerHeight;
    const x = 40 + this.radius() * 1.4;
    const y = h - 30 - this.radius() * 1.4;
    this.originX = x;
    this.originY = y;
    this.base.style.transform = `translate(${x}px, ${y}px)`;
    this.knob.style.transform = `translate(${x}px, ${y}px)`;
  }

  // ------------------------------------------------------------ nút

  private onButtonDown(e: PointerEvent, el: HTMLElement, bit: number): void {
    if (this.held.has(e.pointerId)) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // Bỏ qua nếu pointer không còn.
    }
    this.held.set(e.pointerId, bit);
    this.latched |= bit;
    el.classList.add("down");
    navigator.vibrate?.(8);
  }

  private onButtonUp(e: PointerEvent, el: HTMLElement): void {
    const bit = this.held.get(e.pointerId);
    if (bit === undefined) return;
    this.held.delete(e.pointerId);
    let still = false;
    for (const b of this.held.values()) if (b === bit) still = true;
    if (!still) el.classList.remove("down");
  }

  private listen<E extends Event>(
    target: EventTarget,
    type: string,
    handler: (e: E) => void,
    options?: AddEventListenerOptions,
  ): void {
    const fn = handler as unknown as EventListener;
    target.addEventListener(type, fn, options);
    this.cleanup.push(() => target.removeEventListener(type, fn, options));
  }
}
