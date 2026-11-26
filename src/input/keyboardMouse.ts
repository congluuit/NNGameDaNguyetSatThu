import { Button } from "../sim/core/input";
import type { ButtonName, InputCommand } from "../sim/core/input";
import { DEFAULT_BINDINGS } from "./bindings";
import type { KeyBindings } from "./bindings";
import { isTouchMode } from "../ui/touchMode";
import type { InputContext, InputSource } from "./types";

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
}

/**
 * Bàn phím và chuột. WASD đi theo hướng màn hình (đổi sang XZ bằng hướng camera),
 * chuột chiếu xuống sàn để ra hướng ngắm.
 * Lần bấm ngắn hơn một khung vẫn được giữ lại tới lần lấy mẫu kế tiếp.
 */
export class KeyboardMouseSource implements InputSource {
  readonly name = "keyboardMouse";
  private readonly held = new Set<string>();
  /** Nút đã nhấn kể từ lần lấy mẫu trước, kể cả khi đã nhả. */
  private latched = 0;
  private pointerX = 0;
  private pointerY = 0;
  private hasPointer = false;
  private readonly codeToButton = new Map<string, number>();
  private readonly gameCodes = new Set<string>();
  private readonly cleanup: Array<() => void> = [];
  private readonly bindings: KeyBindings;
  private readonly element: HTMLElement;

  constructor(element: HTMLElement, bindings: KeyBindings = DEFAULT_BINDINGS) {
    this.element = element;
    this.bindings = bindings;
    for (const name of Object.keys(bindings.buttons) as ButtonName[]) {
      for (const code of bindings.buttons[name]) this.codeToButton.set(code, Button[name]);
    }
    for (const list of [bindings.moveUp, bindings.moveDown, bindings.moveLeft, bindings.moveRight]) {
      for (const code of list) this.gameCodes.add(code);
    }
    for (const code of this.codeToButton.keys()) this.gameCodes.add(code);

    this.listen(window, "keydown", this.onKeyDown);
    this.listen(window, "keyup", this.onKeyUp);
    this.listen(window, "blur", () => this.reset());
    this.listen(element, "pointerdown", this.onPointerDown);
    this.listen(window, "pointerup", this.onPointerUp);
    this.listen(window, "pointermove", this.onPointerMove);
    this.listen(element, "contextmenu", (e) => e.preventDefault());
  }

  contribute(cmd: InputCommand, ctx: InputContext): void {
    const b = this.bindings;
    const right = this.axis(b.moveRight) - this.axis(b.moveLeft);
    const up = this.axis(b.moveUp) - this.axis(b.moveDown);
    if (right !== 0 || up !== 0) {
      // Phải màn hình = forward xoay 90 độ theo chiều kim đồng hồ khi nhìn từ trên xuống.
      const fx = ctx.cameraForwardX;
      const fz = ctx.cameraForwardZ;
      let mx = right * fz + up * fx;
      let mz = -right * fx + up * fz;
      const len = Math.hypot(mx, mz);
      if (len > 1) {
        mx /= len;
        mz /= len;
      }
      cmd.moveX += mx;
      cmd.moveZ += mz;
    }

    // Ngắm theo con trỏ chỉ dành cho bố cục máy tính (?pc). Ở bố cục cảm ứng con trỏ thường nằm trên nút Đánh
    // hay cần ảo, lấy nó làm hướng ngắm thì mọi đòn chém lệch về góc màn hình thay vì tự tìm quái.
    if (!isTouchMode() && cmd.aimX === 0 && cmd.aimZ === 0 && this.hasPointer && ctx.aimOrigin) {
      const p = ctx.projectToGround(this.pointerX, this.pointerY);
      if (p) {
        const dx = p.x - ctx.aimOrigin.x;
        const dz = p.z - ctx.aimOrigin.z;
        const len = Math.hypot(dx, dz);
        if (len > 1e-3) {
          cmd.aimX = dx / len;
          cmd.aimZ = dz / len;
        }
      }
    }

    let buttons = this.latched;
    for (const code of this.held) buttons |= this.codeToButton.get(code) ?? 0;
    cmd.buttons |= buttons;
  }

  endSample(): void {
    this.latched = 0;
  }

  reset(): void {
    this.held.clear();
    this.latched = 0;
  }

  dispose(): void {
    for (const off of this.cleanup) off();
    this.cleanup.length = 0;
    this.reset();
  }

  private axis(codes: readonly string[]): number {
    for (const c of codes) if (this.held.has(c)) return 1;
    return 0;
  }

  private press(code: string): void {
    this.held.add(code);
    this.latched |= this.codeToButton.get(code) ?? 0;
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (isTypingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!this.gameCodes.has(e.code)) return;
    e.preventDefault();
    if (!e.repeat) this.press(e.code);
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.held.delete(e.code);
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (e.pointerType === "touch") return;
    this.updatePointer(e);
    this.element.focus({ preventScroll: true });
    this.syncMouseButtons(e.buttons);
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (e.pointerType === "touch") return;
    this.syncMouseButtons(e.buttons, false);
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (e.pointerType === "touch") return;
    this.updatePointer(e);
    // Bấm thêm nút chuột khi đang giữ nút khác chỉ sinh pointermove, nên đồng bộ ở đây luôn.
    this.syncMouseButtons(e.buttons, e.target === this.element);
  };

  /**
   * e.buttons: bit 1 trái, bit 2 phải, bit 4 giữa. Chỉ nhận bấm mới khi con trỏ nằm trên canvas,
   * để bấm vào UI HTML phủ bên trên không thành đòn đánh.
   */
  private syncMouseButtons(mask: number, allowPress = true): void {
    const map: ReadonlyArray<[number, string]> = [
      [1, "Mouse0"],
      [4, "Mouse1"],
      [2, "Mouse2"],
    ];
    for (const [bit, code] of map) {
      const down = (mask & bit) !== 0;
      if (down && allowPress && !this.held.has(code)) this.press(code);
      else if (!down) this.held.delete(code);
    }
  }

  private updatePointer(e: PointerEvent): void {
    if (e.pointerType === "touch") return;
    this.pointerX = e.clientX;
    this.pointerY = e.clientY;
    this.hasPointer = true;
  }

  private listen<K extends keyof WindowEventMap>(
    target: Window | HTMLElement,
    type: K,
    handler: (e: WindowEventMap[K]) => void,
  ): void {
    const fn = handler as EventListener;
    target.addEventListener(type, fn);
    this.cleanup.push(() => target.removeEventListener(type, fn));
  }
}
