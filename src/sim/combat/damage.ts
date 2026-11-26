import { getEnemyStats } from "../../data/enemies";
import { getHeroStats } from "../../data/heroes";
import { COMBAT } from "../../data/moves";
import { secondsToTicks } from "../core/constants";
import type { EnemyEntity, EntityId, PlayerEntity } from "../core/entity";
import type { World } from "../core/world";
import {
  comboTier,
  hasSuperArmor,
  isPlayerInvulnerable,
  maxDashCharges,
  setAction,
  tierValue,
} from "../player/state";
import { placeHazard } from "../enemy/attackEffects";
import { releaseToken, setEnemyState } from "../enemy/enemyState";
import { onPlayerHurt, rallyOnHit } from "../run/recovery";
import { cosDeg } from "../core/vec";

/** Thông số một lần trúng quái. Dùng chung một object (hitSpec) để không cấp phát mỗi đòn. */
export interface EnemyHitSpec {
  moveId: string;
  damage: number;
  knockback: number;
  stagger: number;
  hitstop: number;
  weight: 0 | 1 | 2;
  gauge: number;
  /** Thưởng sát thương lên quái bị đánh dấu (0.6 là +60%). */
  markBonus: number;
  /** Hướng đòn (đơn vị): xét đâm lưng và hướng đẩy lùi. (0, 0) thì lấy hướng từ người đánh tới mục tiêu. */
  dirX: number;
  dirZ: number;
}

export const hitSpec: EnemyHitSpec = {
  moveId: "",
  damage: 0,
  knockback: 0,
  stagger: 0,
  hitstop: 0,
  weight: 0,
  gauge: 0,
  markBonus: 0,
  dirX: 0,
  dirZ: 0,
};

/**
 * Áp một đòn của người chơi (hoặc đạn của người chơi) lên quái: đâm lưng, đánh dấu, combo, chí mạng,
 * giáp cứng, đẩy lùi, choáng, chết. Trả về số tick dừng hình áp cho mục tiêu, -1 nếu không trúng
 * (quái đang sinh ra hoặc đã chết).
 * Người đánh tự quyết định có nhận dừng hình hay không.
 */
export function hitEnemy(
  world: World,
  attacker: PlayerEntity | undefined,
  sourceId: EntityId,
  ox: number,
  oz: number,
  target: EnemyEntity,
  spec: EnemyHitSpec,
): number {
  if (target.state === "spawn" || !world.isLive(target)) return -1;
  const stats = getEnemyStats(target.archetype);

  // Hướng đòn: cho sẵn (đạn) hoặc từ người đánh tới mục tiêu.
  let dirX = spec.dirX;
  let dirZ = spec.dirZ;
  if (dirX === 0 && dirZ === 0) {
    const dx = target.x - ox;
    const dz = target.z - oz;
    const l = Math.sqrt(dx * dx + dz * dz);
    if (l > 1e-6) {
      dirX = dx / l;
      dirZ = dz / l;
    } else {
      dirX = target.fx;
      dirZ = target.fz;
    }
  }

  // Đâm lưng: quái quay lưng về phía đòn, tức hướng nhìn của quái gần trùng hướng đòn.
  const backstab = target.fx * dirX + target.fz * dirZ >= COMBAT.backstabDot;
  const marked = target.markTicks > 0;
  const mods = attacker ? attacker.mods : undefined;

  let mult = 1;
  if (backstab) mult *= 1 + COMBAT.backstabBonus + (mods ? mods.backstabBonusAdd : 0);
  if (marked && spec.markBonus > 0) mult *= 1 + spec.markBonus;
  // Hành Hình: quái bị đánh dấu nhận thêm sát thương từ mọi nguồn của người chơi này.
  if (marked && mods && mods.markDamageAdd > 0) mult *= 1 + mods.markDamageAdd;
  let crit = false;
  if (attacker && mods) {
    mult *= tierValue(COMBAT.comboDamageMult, comboTier(attacker.combo));
    mult *= mods.damageMul;
    const hero = getHeroStats(attacker.heroId);
    if (world.rng.chance(hero.critChance + mods.critChanceAdd)) {
      crit = true;
      mult *= hero.critMultiplier + mods.critMultAdd;
    }
  }
  // Khiên trước mặt (Phase 4): đòn tới từ trong cung trước mặt chỉ ăn một phần. Đang choáng hoặc giáp đã vỡ thì hết tác dụng.
  // (dirX, dirZ) là hướng đòn đi vào mục tiêu, nên đòn từ phía trước có hướng ngược với hướng nhìn của quái.
  const guard = stats.frontGuard;
  const guarded = guard !== undefined
    && target.state !== "stagger"
    && !(target.maxArmor > 0 && target.armor <= 0)
    && -(target.fx * dirX + target.fz * dirZ) >= cosDeg(guard.arcDeg * 0.5);
  if (guarded) mult *= guard.damageMul;
  const damage = Math.max(1, Math.round(spec.damage * mult));

  let armored = guarded;
  let hpLoss = damage;
  let breakArmor = false;
  if (target.armor > 0) {
    armored = true;
    hpLoss = Math.round(damage * COMBAT.armorHpRatio);
    target.armor -= damage;
    if (target.armor <= 0) {
      target.armor = 0;
      breakArmor = true;
      target.armorRegenTicks = secondsToTicks(stats.armorRegenSec);
    }
  }
  target.hp -= hpLoss;
  const killed = target.hp <= 0;
  if (killed) target.hp = 0;
  world.run.state.stats.damageDealt += damage;

  const stop = secondsToTicks(spec.hitstop);
  if (stop > target.hitstopTicks) target.hitstopTicks = stop;

  if (!armored) {
    const kb = spec.knockback * stats.knockbackScale;
    target.kbX = dirX * kb;
    target.kbZ = dirZ * kb;
    const st = secondsToTicks(spec.stagger * stats.staggerScale);
    if (st > 0) staggerEnemy(world, target, st);
  }

  world.emit({
    type: "hit",
    tick: world.tick,
    sourceId,
    targetId: target.id,
    damage,
    crit,
    x: target.x - dirX * target.radius,
    z: target.z - dirZ * target.radius,
    dirX: armored ? 0 : dirX,
    dirZ: armored ? 0 : dirZ,
    moveId: spec.moveId,
    weight: spec.weight,
    backstab,
    marked,
    armored,
    killed,
  });

  if (breakArmor && !killed) {
    world.emit({ type: "armorBreak", tick: world.tick, id: target.id });
    staggerEnemy(world, target, secondsToTicks(stats.armorBreakStaggerSec));
  }

  if (attacker) {
    creditHit(world, attacker, spec.gauge);
    // Huyết Ảnh: chỉ đòn chủ động (weight > 0) lấy lại máu, vòng nguyên tố tự quay thì không.
    if (spec.weight > 0) rallyOnHit(world, attacker);
  }

  if (killed) killEnemy(world, target, attacker, sourceId, marked);
  return stop;
}

/**
 * Quy trình quái chết vì bị giết (máu đã về 0, sự kiện hit killed = true đã phát): trả token, phát death,
 * despawn "killed", cộng stats.killsBy theo archetype, đặt bẫy deathBurst nếu loại quái có.
 * Nếu do người chơi giết (killer) thì tính công: stats.kills, hồi máu healOnKill, hồi một lần lướt khi quái
 * đang bị đánh dấu. Quái tự hủy không đi qua đây (src/sim/enemy/attackEffects.ts selfDestruct).
 */
export function killEnemy(
  world: World,
  target: EnemyEntity,
  killer: PlayerEntity | undefined,
  sourceId: EntityId,
  marked: boolean,
): void {
  releaseToken(world, target);
  world.emit({ type: "death", tick: world.tick, id: target.id, killerId: sourceId });
  world.despawn(target.id, "killed");
  const stats = world.run.state.stats;
  stats.killsBy[target.archetype] = (stats.killsBy[target.archetype] ?? 0) + 1;
  const burst = getEnemyStats(target.archetype).deathBurst;
  if (burst) placeHazard(world, target.id, burst, target.x, target.z, burst.delay, "deathBurst");
  if (!killer || !world.isLive(killer)) return;
  world.run.state.stats.kills++;
  const max = maxDashCharges(killer);
  if (marked && killer.dashCharges < max) {
    killer.dashCharges++;
    if (killer.dashCharges >= max) killer.dashRechargeTicks = 0;
  }
  const heal = killer.mods.healOnKill;
  if (heal > 0 && killer.action !== "dead") {
    const amount = Math.min(heal, killer.maxHp - killer.hp);
    if (amount > 0) {
      killer.hp += amount;
      if (killer.hp + killer.rallyHp > killer.maxHp) killer.rallyHp = killer.maxHp - killer.hp;
      world.emit({ type: "heal", tick: world.tick, id: killer.id, amount, source: "kill" });
    }
  }
}

/** Cắt ngang đòn của quái và cho choáng ít nhất ticks tick. */
function staggerEnemy(world: World, e: EnemyEntity, ticks: number): void {
  if (e.state === "stagger") {
    const left = e.stateDuration - e.stateTick;
    if (ticks > left) {
      e.stateDuration = e.stateTick + ticks;
    }
    return;
  }
  releaseToken(world, e);
  setEnemyState(e, "stagger");
  e.attackId = "";
  e.stateDuration = ticks;
}

/** Cộng combo và thanh Huyết Nguyệt cho người đánh, phát sự kiện combo. */
function creditHit(world: World, p: PlayerEntity, gauge: number): void {
  const before = comboTier(p.combo);
  p.combo++;
  p.comboTicks = secondsToTicks(COMBAT.comboDropSec);
  const stats = world.run.state.stats;
  if (p.combo > stats.maxCombo) stats.maxCombo = p.combo;
  const tier = comboTier(p.combo);
  world.emit({
    type: "combo",
    tick: world.tick,
    id: p.id,
    count: p.combo,
    tier,
    tierUp: tier > before,
    dropped: false,
  });
  if (p.eclipseTicks === 0 && gauge > 0) {
    // Nguyệt Cơ (mods.gaugeGainMul) nhân với hệ số của trait phòng (run.state.gaugeGainMul).
    const gain = gauge * tierValue(COMBAT.comboGaugeMult, tier) * p.mods.gaugeGainMul * world.run.state.gaugeGainMul;
    p.gauge = Math.min(COMBAT.gaugeMax, p.gauge + gain);
  }
}

/**
 * Áp đòn của quái lên người chơi. Bất tử (lướt, vừa trúng đòn), godMode thì bỏ qua và trả false.
 */
export function hitPlayer(
  world: World,
  sourceId: EntityId,
  ox: number,
  oz: number,
  target: PlayerEntity,
  damage: number,
  knockback: number,
  hitstopSec: number,
  weight: 0 | 1 | 2,
  moveId: string,
): boolean {
  if (!world.isLive(target) || isPlayerInvulnerable(target) || world.cheats.godMode) return false;
  let dirX = target.x - ox;
  let dirZ = target.z - oz;
  const l = Math.sqrt(dirX * dirX + dirZ * dirZ);
  if (l > 1e-6) {
    dirX /= l;
    dirZ /= l;
  } else {
    dirX = -target.fx;
    dirZ = -target.fz;
  }
  // Hệ số phòng (độ khó, trait) rồi hệ số giảm sát thương của người chơi (Thiết Bì).
  const scaled = damage * world.run.state.enemyDamageMul * target.mods.damageTakenMul;
  const dmg = damage > 0 ? Math.max(1, Math.round(scaled)) : 0;
  const hpBefore = target.hp;
  target.hp -= dmg;
  const killed = target.hp <= 0;
  if (killed) target.hp = 0;
  world.run.state.stats.damageTaken += hpBefore - target.hp;
  // Hoãn hồi dần, một phần máu vừa mất thành vệt Huyết Ảnh (gục thì bỏ vệt).
  onPlayerHurt(target, hpBefore - target.hp);
  const stop = secondsToTicks(hitstopSec);
  if (stop > target.hitstopTicks) target.hitstopTicks = stop;

  world.emit({
    type: "hit",
    tick: world.tick,
    sourceId,
    targetId: target.id,
    damage: dmg,
    crit: false,
    x: target.x - dirX * target.radius,
    z: target.z - dirZ * target.radius,
    dirX,
    dirZ,
    moveId,
    weight,
    backstab: false,
    marked: false,
    armored: false,
    killed,
  });

  if (killed) {
    setAction(target, "dead", "", 1);
    target.vx = 0;
    target.vz = 0;
    target.kbX = 0;
    target.kbZ = 0;
    if (target.eclipseTicks > 0) {
      target.eclipseTicks = 0;
      world.emit({ type: "eclipse", tick: world.tick, id: target.id, active: false });
    }
    world.emit({ type: "death", tick: world.tick, id: target.id, killerId: sourceId });
    return true;
  }

  target.invulnTicks = secondsToTicks(COMBAT.hurtInvulnSec);
  if (!hasSuperArmor(target)) {
    const kb = knockback * COMBAT.playerKnockbackScale;
    target.kbX = dirX * kb;
    target.kbZ = dirZ * kb;
    setAction(target, "hurt", "", 1);
    target.vx = 0;
    target.vz = 0;
    target.pursuitLeft = 0;
  }
  return true;
}
