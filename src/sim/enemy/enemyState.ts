import { getEnemyAttack } from "../../data/enemies";
import { secondsToTicks } from "../core/constants";
import type { EnemyEntity, EnemyState } from "../core/entity";
import type { World } from "../core/world";
import { blinkBehind, emitLeapTelegraph, lockTarget, lockTicks, needsLock, repeatCount } from "./attackEffects";

/** Đổi trạng thái quái: đặt lại đếm tick, tăng stateSeq để render phát lại clip. */
export function setEnemyState(e: EnemyEntity, state: EnemyState): void {
  e.state = state;
  e.stateTick = 0;
  e.stateSeq++;
  e.stateDuration = 0;
}

/** Trả attack token (nếu đang giữ). */
export function releaseToken(world: World, e: EnemyEntity): void {
  if (!e.hasToken) return;
  e.hasToken = false;
  e.tokenTicks = 0;
  if (world.tokensInUse > 0) world.tokensInUse--;
}

/**
 * Bắt đầu một đòn: vào windup, phát vạch báo. chained = true khi đây là lần lặp tiếp theo của chuỗi
 * (EnemyAttack.repeat), không đặt lại số lần còn lại.
 *
 * Đòn có blink thì dịch chuyển trước rồi mới phát vạch báo (tại chỗ mới). Đòn nhảy vồ phát vạch báo tại điểm rơi
 * lúc chốt mục tiêu: track 0 thì ngay tại đây, còn không thì trong windup (enemySystem).
 */
export function beginEnemyAttack(world: World, e: EnemyEntity, attackId: string, chained = false): void {
  const atk = getEnemyAttack(e.archetype, attackId);
  if (!atk) return;
  setEnemyState(e, "windup");
  e.attackId = attackId;
  e.hitIds.length = 0;
  e.vx = 0;
  e.vz = 0;
  if (!chained) e.chainLeft = repeatCount(atk, e) - 1;
  e.lockOn = false;
  if (atk.blink) blinkBehind(world, e, atk.blink.behind);
  const lockNow = needsLock(atk) && lockTicks(atk) === 0;
  if (lockNow) lockTarget(world, e, atk);
  if (atk.leap) {
    if (lockNow) emitLeapTelegraph(world, e, atk, 0);
    return;
  }
  world.emit({
    type: "telegraph",
    tick: world.tick,
    id: e.id,
    attackId,
    shape: atk.telegraph,
    x: e.x,
    z: e.z,
    dirX: e.fx,
    dirZ: e.fz,
    ticks: Math.max(1, secondsToTicks(atk.windup)),
    attached: atk.track > 0,
  });
}
