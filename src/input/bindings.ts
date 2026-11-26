import type { ButtonName } from "../sim/core/input";

/**
 * Gán phím. Phím dùng KeyboardEvent.code (theo vị trí phím, không phụ thuộc bố cục bàn phím).
 * Chuột ghi là "Mouse0" (trái), "Mouse1" (giữa), "Mouse2" (phải).
 */
export interface KeyBindings {
  moveUp: readonly string[];
  moveDown: readonly string[];
  moveLeft: readonly string[];
  moveRight: readonly string[];
  buttons: Readonly<Record<ButtonName, readonly string[]>>;
}

export const DEFAULT_BINDINGS: KeyBindings = {
  moveUp: ["KeyW", "ArrowUp"],
  moveDown: ["KeyS", "ArrowDown"],
  moveLeft: ["KeyA", "ArrowLeft"],
  moveRight: ["KeyD", "ArrowRight"],
  buttons: {
    Attack: ["Mouse0"],
    Dash: ["Space"],
    Skill1: ["KeyQ"],
    Skill2: ["KeyE"],
    Skill3: ["KeyR"],
    Ultimate: ["KeyF"],
  },
};
