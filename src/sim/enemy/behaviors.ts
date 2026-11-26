import type { EnemyStats } from "../../data/enemies";
import { COMBAT } from "../../data/moves";
import { secondsToTicks } from "../core/constants";
import type { EnemyEntity, EntityId, PlayerEntity } from "../core/entity";
import { turnToward } from "../core/vec";
import type { World } from "../core/world";
import { bossChase } from "./boss";
import { beginEnemyAttack, releaseToken } from "./enemyState";

/*
 * Hành vi di chuyển và chọn đòn của từng kiểu quái khi đang tự do (chase). Sân trống nên đi thẳng
 * tới mục tiêu, cộng thêm lực tách nhẹ giữa quái với nhau để bầy không dồn thành một cục.
 */

const near: EntityId[] = [];
const steer = { x: 0, z: 0 };

export function runBehavior(
  world: World,
  e: EnemyEntity,
  stats: EnemyStats,
  target: PlayerEntity,
  turn: number,
): void {
  const dx = target.x - e.x;
  const dz = target.z - e.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  const inv = d > 1e-6 ? 1 / d : 0;
  const tx = dx * inv;
  const tz = dz * inv;

  switch (stats.ai) {
    case "dummy":
      return;
    case "swarm":
      swarm(world, e, stats, tx, tz, d);
      break;
    case "shooter":
      shooter(world, e, stats, tx, tz, d);
      break;
    case "charger":
    case "elite":
    case "leaper":
      bruiser(world, e, stats, tx, tz, d);
      break;
    case "exploder":
      exploder(world, e, stats, tx, tz, d);
      break;
    case "caster":
      caster(world, e, stats, tx, tz, d);
      break;
    case "boss":
      bossChase(world, e, stats, tx, tz, d);
      break;
  }
  if (e.state === "chase") turnToward(e, dx, dz, turn);
}

/** Đặt vận tốc theo hướng (x, z) đã cộng lực tách, độ lớn speed. */
function moveAlong(world: World, e: EnemyEntity, x: number, z: number, speed: number, separate: boolean): void {
  steer.x = x;
  steer.z = z;
  if (separate) addSeparation(world, e);
  const l = Math.sqrt(steer.x * steer.x + steer.z * steer.z);
  if (l < 1e-6) {
    e.vx = 0;
    e.vz = 0;
    return;
  }
  const k = speed / Math.max(1, l);
  e.vx = steer.x * k;
  e.vz = steer.z * k;
}

/** Lực đẩy ra khỏi các quái đứng quá gần, cộng vào steer. */
function addSeparation(world: World, e: EnemyEntity): void {
  const range = e.radius * 2.6;
  world.queryNear(e.x, e.z, range, near);
  for (const id of near) {
    if (id === e.id) continue;
    const o = world.getEntity(id);
    if (!o || o.kind !== "enemy") continue;
    const ox = e.x - o.x;
    const oz = e.z - o.z;
    const d2 = ox * ox + oz * oz;
    const r = range + o.radius - e.radius;
    if (d2 >= r * r || d2 < 1e-10) continue;
    const d = Math.sqrt(d2);
    const w = (1 - d / r) * 1.2;
    steer.x += (ox / d) * w;
    steer.z += (oz / d) * w;
  }
}

/** Chọn ngẫu nhiên (theo world.rng) một đòn có tầm phủ tới mục tiêu. */
function pickAttack(world: World, stats: EnemyStats, d: number): string {
  let count = 0;
  for (const id in stats.attacks) {
    const a = stats.attacks[id];
    if (a && d <= a.range) count++;
  }
  if (count === 0) return "";
  let k = count === 1 ? 0 : world.rng.int(0, count);
  for (const id in stats.attacks) {
    const a = stats.attacks[id];
    if (!a || d > a.range) continue;
    if (k === 0) return id;
    k--;
  }
  return "";
}

function tryAttack(world: World, e: EnemyEntity, stats: EnemyStats, d: number): boolean {
  if (e.attackCd > 0) return false;
  const id = pickAttack(world, stats, d);
  if (id === "") return false;
  beginEnemyAttack(world, e, id);
  return true;
}

/**
 * Bầy đàn: có token thì lao vào cắn, chưa có thì đi vòng quanh người chơi ở bán kính orbitRadius chờ lượt.
 */
function swarm(world: World, e: EnemyEntity, stats: EnemyStats, tx: number, tz: number, d: number): void {
  if (stats.usesToken) {
    if (e.hasToken && e.tokenTicks > secondsToTicks(COMBAT.tokenHoldSec)) releaseToken(world, e);
    const askRange = stats.orbitRadius + 1.5;
    if (!e.hasToken && e.attackCd === 0 && d <= askRange && world.tokensInUse < COMBAT.attackTokens) {
      e.hasToken = true;
      e.tokenTicks = 0;
      world.tokensInUse++;
    }
  }
  const free = !stats.usesToken || e.hasToken;
  if (free) {
    if (tryAttack(world, e, stats, d)) return;
    moveAlong(world, e, tx, tz, e.moveSpeed, true);
    return;
  }
  const ring = stats.orbitRadius;
  if (d > ring + 1.5) {
    moveAlong(world, e, tx, tz, e.moveSpeed, true);
    return;
  }
  // Đi vòng: thành phần tiếp tuyến cộng thành phần kéo về đúng bán kính vòng.
  const radial = clamp(d - ring, -1, 1);
  const sx = -tz * e.orbitSign * 0.8 + tx * radial;
  const sz = tx * e.orbitSign * 0.8 + tz * radial;
  moveAlong(world, e, sx, sz, e.moveSpeed * 0.6, true);
}

/** Bắn xa: giữ khoảng cách [keepMin, keepMax], đi ngang khi đã vừa tầm, bắn khi đã quay mặt về mục tiêu. */
function shooter(world: World, e: EnemyEntity, stats: EnemyStats, tx: number, tz: number, d: number): void {
  // Người chơi áp sát quá thì ưu tiên lùi ra, chưa bắn.
  const facing = e.fx * tx + e.fz * tz;
  if (facing > 0.8 && d >= stats.keepMin * 0.6 && tryAttack(world, e, stats, d)) return;
  if (d < stats.keepMin) moveAlong(world, e, -tx, -tz, e.moveSpeed, true);
  else if (d > stats.keepMax) moveAlong(world, e, tx, tz, e.moveSpeed, true);
  else moveAlong(world, e, -tz * e.orbitSign, tx * e.orbitSign, e.moveSpeed * 0.4, true);
}

/**
 * Xông thẳng, tinh anh, nhảy vồ: đi tới, vào tầm thì ra đòn (vạch báo và giữ hướng do pha windup lo).
 * Tinh anh không tách khỏi quái khác (thân nặng, đi thẳng).
 */
function bruiser(world: World, e: EnemyEntity, stats: EnemyStats, tx: number, tz: number, d: number): void {
  if (tryAttack(world, e, stats, d)) return;
  const stopAt = e.radius + 1.2;
  if (d > stopAt) moveAlong(world, e, tx, tz, e.moveSpeed, stats.ai !== "elite");
}

/** Tự nổ: chạy thẳng vào mục tiêu (không dừng), vào tầm thì ra đòn. */
function exploder(world: World, e: EnemyEntity, stats: EnemyStats, tx: number, tz: number, d: number): void {
  if (tryAttack(world, e, stats, d)) return;
  moveAlong(world, e, tx, tz, e.moveSpeed, true);
}

/**
 * Đặt bẫy từ xa: giữ khoảng cách như shooter nhưng không cần quay mặt về mục tiêu mới ra đòn
 * (bẫy đặt tại chỗ mục tiêu, phần windup tự xoay người).
 */
function caster(world: World, e: EnemyEntity, stats: EnemyStats, tx: number, tz: number, d: number): void {
  if (d >= stats.keepMin * 0.6 && tryAttack(world, e, stats, d)) return;
  if (d < stats.keepMin) moveAlong(world, e, -tx, -tz, e.moveSpeed, true);
  else if (d > stats.keepMax) moveAlong(world, e, tx, tz, e.moveSpeed, true);
  else moveAlong(world, e, -tz * e.orbitSign, tx * e.orbitSign, e.moveSpeed * 0.4, true);
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
