import { COMBAT, MOVES } from "../../data/moves";
import type { MoveDef } from "../../data/moves";
import { secondsToTicks } from "../core/constants";
import type { PlayerAction, PlayerEntity } from "../core/entity";

/*
 * Các hàm nhỏ về trạng thái người chơi, dùng chung cho máy trạng thái hành động và hệ sát thương.
 * Không import combat để tránh vòng phụ thuộc.
 */

/** Đòn đang chạy, undefined nếu không có (đứng, chạy, khựng, chết). */
export function currentMove(p: PlayerEntity): MoveDef | undefined {
  if (p.moveId === "") return undefined;
  return (MOVES as Record<string, MoveDef>)[p.moveId];
}

/** Đổi giây trong đòn sang tick, có tính hệ số tốc độ của hành động. */
export function moveTicks(p: PlayerEntity, seconds: number): number {
  return secondsToTicks(seconds / (p.actionSpeed > 0 ? p.actionSpeed : 1));
}

/** Tổng số tick của hành động hiện tại. Chết thì không bao giờ hết. */
export function actionDurationTicks(p: PlayerEntity): number {
  if (p.action === "dead") return Number.MAX_SAFE_INTEGER;
  if (p.action === "hurt") return secondsToTicks(COMBAT.hurtSec);
  const m = currentMove(p);
  return m ? moveTicks(p, m.duration) : 0;
}

/** Đặt hành động mới, xóa sổ sách của hành động cũ. Không phát sự kiện. */
export function setAction(p: PlayerEntity, action: PlayerAction, moveId: string, speed: number): void {
  p.action = action;
  p.moveId = moveId;
  p.actionTick = 0;
  p.actionSeq++;
  p.actionSpeed = speed;
  p.hitWindow = -1;
  p.hitWindowStopped = false;
  p.hitIds.length = 0;
  p.projFired = false;
  p.lungeDist = 0;
}

/** Về trạng thái tự do. */
export function clearAction(p: PlayerEntity): void {
  p.action = "none";
  p.moveId = "";
  p.actionTick = 0;
  p.actionSpeed = 1;
  p.hitWindow = -1;
  p.hitIds.length = 0;
  p.lungeDist = 0;
}

/** Người chơi đang bất tử (vừa trúng đòn, trong khoảng bất tử của đòn) hoặc đã chết. */
export function isPlayerInvulnerable(p: PlayerEntity): boolean {
  if (p.action === "dead" || p.invulnTicks > 0) return true;
  const m = currentMove(p);
  if (!m || !m.invuln) return false;
  return p.actionTick >= moveTicks(p, m.invuln.from) && p.actionTick < moveTicks(p, m.invuln.to);
}

/** Hành động có giáp cứng: trúng đòn vẫn mất máu nhưng không bị khựng. */
export function hasSuperArmor(p: PlayerEntity): boolean {
  if (p.action === "skill") return true;
  return p.moveId === "eclipse" || p.moveId === "eclipseFinisher";
}

/** Số lần lướt tích tối đa: COMBAT.dashCharges cộng phần thưởng (mods.dashChargesAdd). Ui dùng để vẽ ô lướt. */
export function maxDashCharges(p: PlayerEntity): number {
  return Math.max(0, Math.round(COMBAT.dashCharges + p.mods.dashChargesAdd));
}

/** Số tick để hồi một lần lướt, đã nhân mods.dashRechargeMul. */
export function dashRechargeTicks(p: PlayerEntity): number {
  return secondsToTicks(COMBAT.dashRechargeSec * p.mods.dashRechargeMul);
}

/** Mốc combo hiện tại: số mốc trong COMBAT.comboTiers đã vượt. */
export function comboTier(count: number): number {
  const tiers = COMBAT.comboTiers;
  let t = 0;
  for (let i = 0; i < tiers.length; i++) {
    if (count >= (tiers[i] ?? Infinity)) t = i + 1;
  }
  return t;
}

/** Phần tử thứ i của bảng hệ số, thiếu thì lấy phần tử cuối, rỗng thì 1. */
export function tierValue(table: readonly number[], tier: number): number {
  if (table.length === 0) return 1;
  return table[Math.min(tier, table.length - 1)] ?? 1;
}
