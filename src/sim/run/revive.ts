import { COOP } from "../../data/coop";
import { secondsToTicks } from "../core/constants";
import type { EntityId, PlayerEntity } from "../core/entity";
import type { World } from "../core/world";
import { clearAction } from "../player/state";

/*
 * Hồi sinh đồng đội (co-op). Người chơi gục (action "dead") không bị hủy. Đồng đội còn sống đứng trong
 * COOP.reviveRadius thì mỗi tick nạp tiến độ (mỗi người đứng cạnh nạp một tick), không ai cạnh thì tụt.
 * Đầy thì đứng dậy với COOP.reviveHpPct máu, bất tử một lúc. Chỉ chạy khi lượt chơi có từ hai người.
 */

/** Số tick tiến độ để hồi sinh xong. */
export function reviveFullTicks(): number {
  return Math.max(1, secondsToTicks(COOP.reviveSec));
}

/** Cập nhật tiến độ hồi sinh của mọi người chơi đã gục. playerIds theo thứ tự tăng dần. */
export function updateRevives(world: World, playerIds: readonly number[]): void {
  const full = reviveFullTicks();
  const r2 = COOP.reviveRadius * COOP.reviveRadius;
  for (const pid of playerIds) {
    const p = world.getPlayerEntity(pid);
    if (!p || p.action !== "dead") continue;
    let helpers = 0;
    let nearest: PlayerEntity | undefined;
    let nearestD2 = Infinity;
    for (const qid of playerIds) {
      if (qid === pid) continue;
      const q = world.getPlayerEntity(qid);
      if (!q || q.action === "dead") continue;
      const dx = q.x - p.x;
      const dz = q.z - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > r2) continue;
      helpers++;
      if (d2 < nearestD2) {
        nearestD2 = d2;
        nearest = q;
      }
    }
    if (helpers > 0) {
      p.reviveTicks += helpers;
      if (p.reviveTicks >= full) revivePlayer(world, p, COOP.reviveHpPct, nearest ? nearest.id : 0);
    } else if (p.reviveTicks > 0) {
      p.reviveTicks = Math.max(0, p.reviveTicks - COOP.reviveDecayRate);
    }
  }
}

/** Đứng dậy ngay với hpPct máu tối đa. byId là đồng đội hồi sinh (0 nếu tự đứng dậy). */
export function revivePlayer(world: World, p: PlayerEntity, hpPct: number, byId: EntityId): void {
  if (p.action !== "dead") return;
  clearAction(p);
  p.actionSeq++;
  p.hp = Math.max(1, Math.min(p.maxHp, Math.round(p.maxHp * hpPct)));
  p.invulnTicks = Math.max(p.invulnTicks, secondsToTicks(COOP.reviveInvulnSec));
  p.reviveTicks = 0;
  p.hitstopTicks = 0;
  p.vx = 0;
  p.vz = 0;
  p.kbX = 0;
  p.kbZ = 0;
  p.bufferButton = 0;
  p.bufferTicks = 0;
  world.emit({ type: "revive", tick: world.tick, id: p.id, playerId: p.playerId, byId, hp: p.hp });
}

/** Dọn xong phòng: mọi người chơi đã gục tự đứng dậy (nếu bật). */
export function reviveAllDowned(world: World, playerIds: readonly number[]): void {
  if (COOP.roomClearReviveHpPct <= 0) return;
  for (const pid of playerIds) {
    const p = world.getPlayerEntity(pid);
    if (p && p.action === "dead") revivePlayer(world, p, COOP.roomClearReviveHpPct, 0);
  }
}

/** Hệ số máu và sát thương quái theo số người chơi trong lượt. */
export function coopEnemyScale(playerCount: number): { hp: number; damage: number } {
  const extra = Math.max(0, playerCount - 1);
  return { hp: 1 + extra * COOP.enemyHpPerExtraPlayer, damage: 1 + extra * COOP.enemyDamagePerExtraPlayer };
}
