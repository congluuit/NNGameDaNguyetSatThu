import { COMBAT } from "../../data/moves";
import { ORBS, REWARD_TUNING } from "../../data/rewards";
import type { OrbElement, OrbLevel } from "../../data/rewards";
import { SIM_DT, secondsToTicks } from "../core/constants";
import type { EnemyEntity, EntityId, PlayerEntity } from "../core/entity";
import { detCos, detSin } from "../core/vec";
import type { World } from "../core/world";
import { hitEnemy, hitSpec } from "./damage";
import { applyPoison, applySlow } from "./status";

/*
 * Vòng nguyên tố: các quả cầu bay quanh người chơi (PlayerEntity.mods.orbs), chạm quái thì gây sát thương
 * và hiệu ứng theo hệ (ORBS trong src/data/rewards.ts). Cầu không phải thực thể: vị trí suy ra từ
 * PlayerEntity.orbAngle (radian), cầu thứ i trong n cầu lệch góc i * 2π / n, bán kính quỹ đạo
 * REWARD_TUNING.orbOrbitRadius, vị trí (x + sin(góc) * r, z + cos(góc) * r). Render tự tính cùng công thức để vẽ.
 *
 * Mỗi quái có một đồng hồ chung e.orbCdTicks: cầu nào chạm trước thì mọi cầu phải chờ orbRehitSec mới chạm lại.
 * Sát thương cầu đi qua hitEnemy nên có damageMul, chí mạng, combo, nạp thanh như đòn thường.
 */

const TWO_PI = 2 * Math.PI;
const DEG2RAD = Math.PI / 180;

/** moveId của sự kiện hit theo hệ (hằng sẵn để không ghép chuỗi mỗi lần trúng). */
export const ORB_MOVE_IDS: Record<OrbElement, string> = {
  fire: "orb_fire",
  ice: "orb_ice",
  lightning: "orb_lightning",
  poison: "orb_poison",
  shadow: "orb_shadow",
};

const nearOrb: EntityId[] = [];
const nearChain: EntityId[] = [];
const chainVisited: EntityId[] = [];

/** Gọi mỗi tick cho từng người chơi còn sống, trong pha chiến đấu của bước sim. */
export function updateOrbs(world: World, p: PlayerEntity): void {
  const orbs = p.mods.orbs;
  const n = orbs.length;
  if (n === 0) return;

  let angle = p.orbAngle + REWARD_TUNING.orbSpeedDeg * DEG2RAD * SIM_DT;
  if (angle >= TWO_PI || angle < 0) angle -= Math.floor(angle / TWO_PI) * TWO_PI;
  if (angle >= TWO_PI) angle = 0;
  p.orbAngle = angle;

  const orbit = REWARD_TUNING.orbOrbitRadius;
  const touch = REWARD_TUNING.orbRadius;
  for (let i = 0; i < n; i++) {
    const slot = orbs[i];
    if (!slot) continue;
    const levels = ORBS[slot.element];
    const lv = levels[Math.max(0, Math.min(slot.level, levels.length) - 1)];
    if (!lv) continue;
    const a = angle + (i * TWO_PI) / n;
    const ox = p.x + detSin(a) * orbit;
    const oz = p.z + detCos(a) * orbit;
    world.queryNear(ox, oz, touch, nearOrb);
    nearOrb.sort(byNumber);
    for (const id of nearOrb) {
      const e = world.getEntity(id);
      if (!e || e.kind !== "enemy" || e.state === "spawn" || e.orbCdTicks > 0) continue;
      const dx = e.x - ox;
      const dz = e.z - oz;
      const r = touch + e.radius;
      if (dx * dx + dz * dz > r * r) continue;
      orbHit(world, p, e, slot.element, lv);
    }
  }
}

/** Một quả cầu chạm quái e: sát thương rồi hiệu ứng theo hệ. */
function orbHit(world: World, p: PlayerEntity, e: EnemyEntity, element: OrbElement, lv: OrbLevel): void {
  const ex = e.x;
  const ez = e.z;
  setOrbSpec(ORB_MOVE_IDS[element], lv.damage);
  if (hitEnemy(world, p, p.id, p.x, p.z, e, hitSpec) < 0) return;
  e.orbCdTicks = secondsToTicks(REWARD_TUNING.orbRehitSec);
  const alive = world.isLive(e);
  switch (element) {
    case "ice":
      if (alive && lv.slow > 0) applySlow(world, e, lv.slow, secondsToTicks(lv.slowSec));
      break;
    case "poison":
      if (alive && lv.poisonDps > 0) applyPoison(world, e, lv.poisonDps, secondsToTicks(lv.poisonSec), p.id);
      break;
    case "shadow":
      if (alive && lv.mark) {
        e.markTicks = Math.max(1, secondsToTicks(COMBAT.markDurationSec));
        world.emit({ type: "mark", tick: world.tick, targetId: e.id, sourceId: p.id });
      }
      break;
    case "lightning":
      if (lv.chains > 0) chainLightning(world, p, e.id, ex, ez, lv);
      break;
    case "fire":
      break;
  }
}

/**
 * Sét nhảy: từ quái vừa trúng sang quái gần nhất trong chainRange chưa trúng trong lần nhảy này,
 * tối đa lv.chains lần. Khoảng cách tính tới mép thân, hòa thì lấy id nhỏ.
 */
function chainLightning(world: World, p: PlayerEntity, firstId: EntityId, fromX: number, fromZ: number, lv: OrbLevel): void {
  const range = REWARD_TUNING.chainRange;
  chainVisited.length = 0;
  chainVisited.push(firstId);
  let fx = fromX;
  let fz = fromZ;
  for (let k = 0; k < lv.chains; k++) {
    world.queryNear(fx, fz, range, nearChain);
    let best: EnemyEntity | undefined;
    let bestD = Infinity;
    for (const id of nearChain) {
      if (chainVisited.includes(id)) continue;
      const t = world.getEntity(id);
      if (!t || t.kind !== "enemy" || t.state === "spawn") continue;
      const dx = t.x - fx;
      const dz = t.z - fz;
      const d = Math.sqrt(dx * dx + dz * dz) - t.radius;
      if (d > range) continue;
      if (d < bestD || (d === bestD && best !== undefined && t.id < best.id)) {
        best = t;
        bestD = d;
      }
    }
    if (!best) return;
    chainVisited.push(best.id);
    const tx = best.x;
    const tz = best.z;
    world.emit({ type: "chain", tick: world.tick, fromX: fx, fromZ: fz, toX: tx, toZ: tz });
    setOrbSpec(ORB_MOVE_IDS.lightning, lv.damage * REWARD_TUNING.chainDamageMul);
    hitEnemy(world, p, p.id, fx, fz, best, hitSpec);
    fx = tx;
    fz = tz;
  }
}

function setOrbSpec(moveId: string, damage: number): void {
  hitSpec.moveId = moveId;
  hitSpec.damage = damage;
  hitSpec.knockback = 1;
  hitSpec.stagger = 0.1;
  hitSpec.hitstop = 0;
  hitSpec.weight = 0;
  hitSpec.gauge = 1;
  hitSpec.markBonus = 0;
  hitSpec.dirX = 0;
  hitSpec.dirZ = 0;
}

function byNumber(a: number, b: number): number {
  return a - b;
}
