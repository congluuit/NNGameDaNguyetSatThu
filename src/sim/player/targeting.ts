import type { EnemyEntity, EntityId, PlayerEntity } from "../core/entity";
import { cosDeg } from "../core/vec";
import type { World } from "../core/world";

const near: EntityId[] = [];

/** Quái có thể nhắm: còn sống và đã qua pha sinh ra. */
function targetable(world: World, id: EntityId): EnemyEntity | undefined {
  const e = world.getEntity(id);
  if (!e || e.kind !== "enemy" || e.state === "spawn") return undefined;
  return e;
}

/**
 * Tự ngắm: quái gần nhất trong hình quạt góc angleDeg, bán kính range quanh hướng (baseX, baseZ) đơn vị.
 * Khoảng cách tính tới mép thân quái. Hòa thì lấy id nhỏ.
 */
export function findAimTarget(
  world: World,
  p: PlayerEntity,
  baseX: number,
  baseZ: number,
  range: number,
  angleDeg: number,
): EnemyEntity | undefined {
  const cosHalf = angleDeg >= 360 ? -2 : cosDeg(angleDeg * 0.5);
  world.queryNear(p.x, p.z, range, near);
  let best: EnemyEntity | undefined;
  let bestD = Infinity;
  for (const id of near) {
    const e = targetable(world, id);
    if (!e) continue;
    const dx = e.x - p.x;
    const dz = e.z - p.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    const edge = d - e.radius;
    if (edge > range) continue;
    if (d > 1e-6 && dx * baseX + dz * baseZ < cosHalf * d) continue;
    if (edge < bestD || (edge === bestD && best && e.id < best.id)) {
      bestD = edge;
      best = e;
    }
  }
  return best;
}

/**
 * Mục tiêu kế của Truy Ảnh từ vị trí (x, z): ưu tiên quái bị đánh dấu gần nhất, không có thì quái gần nhất.
 * Bỏ qua các id trong exclude.
 */
export function findPursuitTarget(
  world: World,
  x: number,
  z: number,
  range: number,
  exclude: readonly EntityId[],
): EnemyEntity | undefined {
  world.queryNear(x, z, range, near);
  let best: EnemyEntity | undefined;
  let bestD = Infinity;
  let bestMarked = false;
  for (const id of near) {
    if (exclude.includes(id)) continue;
    const e = targetable(world, id);
    if (!e) continue;
    const dx = e.x - x;
    const dz = e.z - z;
    const d = Math.sqrt(dx * dx + dz * dz) - e.radius;
    if (d > range) continue;
    const marked = e.markTicks > 0;
    if (bestMarked && !marked) continue;
    const better = (marked && !bestMarked) || d < bestD || (d === bestD && best !== undefined && e.id < best.id);
    if (better) {
      best = e;
      bestD = d;
      bestMarked = marked;
    }
  }
  return best;
}
