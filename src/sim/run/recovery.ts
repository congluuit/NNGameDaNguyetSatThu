import { RECOVERY } from "../../data/recovery";
import { SIM_HZ, secondsToTicks } from "../core/constants";
import type { PlayerEntity } from "../core/entity";
import type { World } from "../core/world";
import { healPlayer } from "./rewardOffer";

/*
 * Hồi máu tự nhiên, không cần thẻ phần thưởng (số trong src/data/recovery.ts):
 * - Hồi dần: lúc đang đánh, không mất máu một lúc thì máu tự hồi chậm.
 * - Nghỉ chân: phòng đã sạch (pha "reward", "door") thì hồi nhanh tới trần calmLeft đặt lúc dọn phòng.
 *   Trong lúc nghỉ chân không có hồi dần, để đứng chờ ở cửa không hồi đầy máu.
 * - Huyết Ảnh: mất máu thì một phần thành rallyHp, đánh trúng quái lấy lại dần, để lâu thì tụt.
 *
 * Máu là số nguyên: phần hồi lẻ dồn vào regenAcc, đủ 1 thì cộng và phát "heal" (source "regen").
 */

/** Phòng đã sạch, người chơi đang chọn phần thưởng hoặc đi tới cửa. */
function isCalm(world: World): boolean {
  const phase = world.run.state.phase;
  return phase === "reward" || phase === "door";
}

/** Phòng kế là phòng boss (nghỉ chân lâu hơn trước trận cuối). */
function nextRoomIsBoss(world: World): boolean {
  const run = world.run;
  return run.stageConfig?.rooms[run.state.roomIndex + 1]?.kind === "boss";
}

/** Gọi mỗi bước cho từng người chơi còn trong world. Lượt chơi đã kết thúc thì đứng yên. */
export function updateRecovery(world: World, p: PlayerEntity): void {
  if (p.action === "dead") {
    p.rallyHp = 0;
    p.rallyHoldTicks = 0;
    p.regenAcc = 0;
    return;
  }
  const phase = world.run.state.phase;
  if (phase === "victory" || phase === "defeat") return;

  // Huyết Ảnh: giữ một nhịp rồi tụt đều. Máu có thể tăng từ chỗ khác (thẻ máu tối đa, hồi sinh), nên kẹp mỗi bước.
  if (p.rallyHp > 0) {
    if (p.rallyHoldTicks > 0) p.rallyHoldTicks--;
    else p.rallyHp = Math.max(0, p.rallyHp - (p.maxHp * RECOVERY.rallyDecayPctPerSec) / SIM_HZ);
    if (p.hp + p.rallyHp > p.maxHp) p.rallyHp = Math.max(0, p.maxHp - p.hp);
  }
  if (p.regenDelayTicks > 0) p.regenDelayTicks--;

  if (p.hp >= p.maxHp) {
    p.regenAcc = 0;
    return;
  }
  const calm = isCalm(world);
  let perSec = 0;
  if (calm) {
    if (p.calmLeft > 0) perSec = nextRoomIsBoss(world) ? RECOVERY.calmBeforeBossPctPerSec : RECOVERY.calmPctPerSec;
  } else if (p.regenDelayTicks <= 0) {
    perSec = RECOVERY.regenPctPerSec;
  }
  if (perSec <= 0) return;

  let gain = (p.maxHp * perSec) / SIM_HZ;
  if (calm) {
    gain = Math.min(gain, p.calmLeft);
    p.calmLeft -= gain;
  }
  p.regenAcc += gain;
  if (p.regenAcc >= 1) {
    const whole = Math.floor(p.regenAcc);
    p.regenAcc -= whole;
    healPlayer(world, p, whole, "regen");
  }
}

/** Dọn xong phòng: đặt lượng máu được hồi trong lúc nghỉ chân. */
export function beginCalm(world: World, p: PlayerEntity): void {
  const cap = nextRoomIsBoss(world) ? RECOVERY.calmCapBeforeBossPct : RECOVERY.calmCapPct;
  p.calmLeft = p.maxHp * cap;
}

/**
 * Người chơi vừa mất lost máu (đã trừ vào hp): hoãn hồi dần, một phần thành vệt Huyết Ảnh.
 * Gục thì bỏ vệt.
 */
export function onPlayerHurt(p: PlayerEntity, lost: number): void {
  if (lost <= 0) return;
  p.regenDelayTicks = secondsToTicks(RECOVERY.regenDelaySec);
  p.regenAcc = 0;
  if (p.hp <= 0) {
    p.rallyHp = 0;
    p.rallyHoldTicks = 0;
    return;
  }
  p.rallyHp = Math.min(p.maxHp - p.hp, p.rallyHp + lost * RECOVERY.rallyRatio);
  p.rallyHoldTicks = secondsToTicks(RECOVERY.rallyHoldSec);
}

/** Một đòn của người chơi vừa trúng quái: lấy lại một ít máu từ vệt Huyết Ảnh (phát "heal" source "rally"). */
export function rallyOnHit(world: World, p: PlayerEntity): void {
  if (p.rallyHp <= 0 || p.action === "dead") return;
  const per = Math.max(1, Math.round(p.maxHp * RECOVERY.rallyPerHitPct));
  const amount = Math.min(per, Math.ceil(p.rallyHp));
  p.rallyHp = Math.max(0, p.rallyHp - amount);
  healPlayer(world, p, amount, "rally");
}
