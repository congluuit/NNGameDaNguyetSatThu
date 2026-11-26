// Chọn clip và tốc độ phát cho quái có model. Thuần logic (không Babylon) để test được.
//   - Mỗi trạng thái có một chuỗi khóa thay thế: clip riêng của đòn (attackClips) trước, rồi clip theo
//     trạng thái chung (clips.windup...), rồi idle.
//   - Một clip có thể phủ nhiều pha của đòn. Clip phủ cả windup lẫn pha sau: phần trước strikeAt kéo
//     giãn cho vừa thời gian gồng của sim, phần sau trải đều trên các pha sau. Clip chỉ phủ các pha từ
//     strike trở đi (hoặc chỉ windup): trải đều cả clip trên các pha nó phủ.
import type { EnemyState } from "../../sim/core/entity";

export type EnemyClipKey = "idle" | "move" | "windup" | "strike" | "recover" | "stagger" | "death" | "spawn";

/** Ba pha của một đòn quái. */
export type AttackClipPhase = "windup" | "strike" | "recover";

/** Khóa clip của một pha trong một đòn, dùng chung bảng với EnemyClipKey. */
export function attackClipKey(attackId: string, phase: AttackClipPhase): string {
  return `atk:${attackId}:${phase}`;
}

/** Thứ tự clip thay thế khi model thiếu clip cho trạng thái. */
export const STATE_FALLBACK: Record<EnemyState | "death", EnemyClipKey[]> = {
  spawn: ["spawn", "idle"],
  idle: ["idle"],
  chase: ["move", "idle"],
  windup: ["windup", "strike", "idle"],
  strike: ["strike", "windup", "idle"],
  // Không có clip thu đòn riêng thì phần sau strikeAt của clip đánh chính là thu đòn.
  recover: ["recover", "strike", "windup", "idle"],
  stagger: ["stagger", "idle"],
  death: ["death"],
};

const ATTACK_ORDER: Record<AttackClipPhase, AttackClipPhase[]> = {
  windup: ["windup", "strike"],
  strike: ["strike", "windup"],
  recover: ["recover", "strike", "windup"],
};

export const ATTACK_PHASES: readonly AttackClipPhase[] = ["windup", "strike", "recover"];

export function isAttackPhase(s: string): s is AttackClipPhase {
  return s === "windup" || s === "strike" || s === "recover";
}

/** Chuỗi khóa clip thử lần lượt cho một trạng thái (và đòn đang ra, nếu có). */
export function clipChain(state: EnemyState | "death", attackId: string): string[] {
  const base = STATE_FALLBACK[state];
  if (!attackId || !isAttackPhase(state)) return base;
  return [...ATTACK_ORDER[state].map((p) => attackClipKey(attackId, p)), ...base];
}

/** Khóa đầu tiên trong chuỗi mà model có. */
export function pickClipKey(has: (key: string) => boolean, state: EnemyState | "death", attackId: string): string | undefined {
  return clipChain(state, attackId).find(has);
}

export interface AttackPlayback {
  /** Hệ số tốc độ phát. */
  speed: number;
  /** Bắt đầu phát từ giây này của clip khi phải phát lại từ đầu pha. */
  startSec: number;
}

/**
 * Tốc độ và điểm bắt đầu của clip cho pha phase.
 * covers: các pha (0 windup, 1 strike, 2 recover) dùng chung clip này. durations: thời lượng sim của ba pha.
 */
export function attackPlayback(
  phase: number,
  covers: readonly number[],
  clipSec: number,
  strikeAt: number,
  durations: readonly [number, number, number],
): AttackPlayback {
  const first = Math.min(...covers);
  const last = Math.max(...covers);
  const S = Math.min(clipSec * 0.95, Math.max(0, strikeAt));
  const sum = (a: number, b: number): number => {
    let t = 0;
    for (let i = a; i <= b; i++) t += durations[i]!;
    return Math.max(1e-3, t);
  };
  if (first === 0 && last > 0) {
    // Một clip liền từ gồng tới ra đòn: tách tại strikeAt.
    if (phase === 0) return { speed: clamp(S / durations[0], 0.25, 3), startSec: 0 };
    return { speed: clamp((clipSec - S) / sum(1, last), 0.4, 3), startSec: S };
  }
  const lo = phase === 0 ? 0.25 : 0.4;
  return { speed: clamp(clipSec / sum(first, last), lo, 3), startSec: 0 };
}

/**
 * Đổi strikeAt của manifest ra giây. Mục do pipeline Phase 4 dựng ghi strikeAtUnit "fraction" (tỉ lệ
 * trong clip, cách build-enemies.cjs đo); mục cũ không ghi thì giữ nguyên số như trước (coi là giây).
 */
export function strikeSeconds(value: number, unit: string | undefined, clipSec: number | undefined): number {
  if (unit !== "fraction" || clipSec === undefined || !(clipSec > 0)) return value;
  return Math.min(1, Math.max(0, value)) * clipSec;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
