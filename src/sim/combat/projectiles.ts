import { PROJECTILES } from "../../data/moves";
import { secondsToTicks } from "../core/constants";
import type { EntityId, PlayerEntity, ProjectileEntity, Team } from "../core/entity";
import type { World } from "../core/world";
import { hitEnemy, hitPlayer, hitSpec } from "./damage";

const near: EntityId[] = [];

/** Phóng đạn theo loại trong PROJECTILES, từ (x, z) hướng (dirX, dirZ) đơn vị. */
export function spawnTypedProjectile(
  world: World,
  ownerId: EntityId,
  team: Team,
  projType: string,
  x: number,
  z: number,
  dirX: number,
  dirZ: number,
): ProjectileEntity | undefined {
  const def = PROJECTILES[projType];
  if (!def) return undefined;
  return world.spawnProjectile({
    ownerId,
    team,
    x,
    z,
    vx: dirX * def.speed,
    vz: dirZ * def.speed,
    radius: def.radius,
    ttlTicks: Math.max(1, secondsToTicks(def.life)),
    projType,
  });
}

/**
 * Một bước của đạn sau khi đã di chuyển: trúng thân đội kia (mỗi mục tiêu một lần), rồi giảm tuổi thọ,
 * ra khỏi sân thì biến mất. Đạn không xuyên thì biến mất ngay khi trúng.
 * sourceId của sự kiện hit là chủ đạn, moveId là loại đạn.
 */
export function updateProjectile(world: World, pr: ProjectileEntity): void {
  const def = PROJECTILES[pr.projType];
  if (def) {
    const owner = world.getEntity(pr.ownerId);
    const ownerPlayer = owner && owner.kind === "player" ? owner : undefined;
    world.queryNear(pr.x, pr.z, pr.radius, near);
    // Lưới trả theo ô, sắp theo id để thứ tự trúng (và lượt tung chí mạng) luôn như nhau.
    near.sort(byNumber);
    for (const id of near) {
      if (pr.hitIds.includes(id)) continue;
      const t = world.getEntity(id);
      if (!t || t.kind === "projectile" || t.team === pr.team) continue;
      const dx = t.x - pr.x;
      const dz = t.z - pr.z;
      const r = t.radius + pr.radius;
      if (dx * dx + dz * dz > r * r) continue;
      let landed = false;
      if (t.kind === "enemy") {
        if (t.state === "spawn") continue;
        hitSpec.moveId = pr.projType;
        hitSpec.damage = def.damage * projectileDamageMul(pr.projType, ownerPlayer);
        hitSpec.knockback = def.knockback;
        hitSpec.stagger = def.stagger;
        hitSpec.hitstop = def.hitstop;
        hitSpec.weight = def.weight;
        hitSpec.gauge = def.gauge;
        hitSpec.markBonus = 0;
        hitSpec.dirX = pr.fx;
        hitSpec.dirZ = pr.fz;
        landed = hitEnemy(world, ownerPlayer, pr.ownerId, pr.x, pr.z, t, hitSpec) >= 0;
      } else {
        landed = hitPlayer(
          world, pr.ownerId, pr.x - pr.fx, pr.z - pr.fz, t, def.damage, def.knockback, def.hitstop, def.weight, pr.projType,
        );
      }
      if (!landed) continue;
      pr.hitIds.push(id);
      if (!def.pierce) {
        world.despawn(pr.id, "removed");
        return;
      }
    }
  }
  pr.ttl--;
  const h = world.arenaHalfSize;
  if (pr.ttl <= 0) world.despawn(pr.id, "expired");
  else if (Math.abs(pr.x) > h || Math.abs(pr.z) > h) world.despawn(pr.id, "outOfBounds");
}

/**
 * Hệ số sát thương riêng của loại đạn theo phần thưởng của chủ đạn: sóng bên của Nguyệt Trảm
 * (mods.crescentSideDamage) và sóng kiếm đòn thứ tư (mods.finisherWaveMul). Đọc lúc trúng.
 * Tạm thời suy từ projType vì ProjectileEntity chưa có trường hệ số sát thương riêng.
 */
function projectileDamageMul(projType: string, owner: PlayerEntity | undefined): number {
  if (!owner) return 1;
  if (projType === "crescentSide") return owner.mods.crescentSideDamage;
  if (projType === "finisherWave") return owner.mods.finisherWaveMul;
  return 1;
}

function byNumber(a: number, b: number): number {
  return a - b;
}
