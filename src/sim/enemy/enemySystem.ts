import { getEnemyAttack, getEnemyStats } from "../../data/enemies";
import type { EnemyAttack } from "../../data/enemies";
import { COMBAT } from "../../data/moves";
import { hitPlayer } from "../combat/damage";
import { shapeHitsCircle, shapeReach } from "../combat/shapes";
import { enemySpeedMul } from "../combat/status";
import { SIM_DT, secondsToTicks } from "../core/constants";
import type { EnemyEntity, EntityId } from "../core/entity";
import { turnToward } from "../core/vec";
import type { World } from "../core/world";
import {
  emitLeapTelegraph,
  faceLock,
  fireVolley,
  landLeap,
  leapVelocity,
  lockTarget,
  lockTicks,
  needsLock,
  placeAttackHazards,
  selfDestruct,
} from "./attackEffects";
import { runBehavior } from "./behaviors";
import { bossCooldownMul, bossSpecialEnd, bossSpecialStart, bossSpeedMul, updateBossPhase } from "./boss";
import { beginEnemyAttack, releaseToken, setEnemyState } from "./enemyState";

/*
 * Hệ quái, chia ba pha trong một bước của World:
 *   updateEnemyPre: đồng hồ, máy trạng thái (spawn, chase, windup, strike, recover, stagger), đặt vận tốc.
 *   updateEnemyCombat: trong pha strike, vùng trúng chạm người chơi thì gây sát thương.
 *   advanceEnemy: tăng stateTick (hoặc giảm dừng hình).
 * Thông số đọc từ src/data/enemies.ts mỗi tick.
 */

const DEG2RAD = Math.PI / 180;
const near: EntityId[] = [];

export function updateEnemyPre(world: World, e: EnemyEntity): void {
  const stats = getEnemyStats(e.archetype);
  // Tốc độ chạy hiện tại: hệ số phòng và làm chậm (status), cộng hệ số giai đoạn của boss.
  // Mọi chỗ di chuyển trong behaviors đọc e.moveSpeed. Vận tốc lao (lungeSpeed) không bị nhân.
  e.moveSpeed = stats.moveSpeed * enemySpeedMul(world, e) * bossSpeedMul(stats, e);
  if (e.markTicks > 0) e.markTicks--;
  if (e.attackCd > 0) e.attackCd--;
  if (e.maxArmor > 0 && e.armor <= 0) {
    if (e.armorRegenTicks > 0) e.armorRegenTicks--;
    if (e.armorRegenTicks <= 0) e.armor = e.maxArmor;
  }
  if (e.hasToken) e.tokenTicks++;
  if (e.hitstopTicks > 0) return;

  e.vx = 0;
  e.vz = 0;
  const target = world.nearestAlivePlayer(e.x, e.z);
  e.targetId = target ? target.id : 0;
  if (stats.ai === "boss" && updateBossPhase(world, e, stats)) return;

  switch (e.state) {
    case "spawn": {
      // Boss đứng yên lâu hơn cho màn camera giới thiệu (máy nào cũng diễn, kể cả khách co-op).
      const sec = stats.ai === "boss" ? COMBAT.bossSpawnSec : COMBAT.enemySpawnSec;
      if (e.stateTick >= secondsToTicks(sec)) setEnemyState(e, "chase");
      return;
    }
    case "stagger":
      if (e.stateTick < e.stateDuration) return;
      setEnemyState(e, "chase");
      break;
    case "windup":
    case "strike":
    case "recover":
      updateAttack(world, e);
      return;
    default:
      break;
  }

  if (!target) {
    if (e.state !== "idle") setEnemyState(e, "idle");
    releaseToken(world, e);
    return;
  }
  if (e.state === "idle") setEnemyState(e, "chase");
  const turn = stats.turnSpeedDeg * DEG2RAD * SIM_DT;
  runBehavior(world, e, stats, target, turn);
}

function updateAttack(world: World, e: EnemyEntity): void {
  const atk = getEnemyAttack(e.archetype, e.attackId);
  if (!atk) {
    endAttack(world, e, undefined);
    return;
  }
  switch (e.state) {
    case "windup": {
      // Hết phần track thì chốt điểm mục tiêu (nhảy vồ, bẫy tại mục tiêu), đúng một lần.
      if (!e.lockOn && needsLock(atk) && e.stateTick >= lockTicks(atk)) {
        lockTarget(world, e, atk);
        if (atk.leap) emitLeapTelegraph(world, e, atk, e.stateTick);
      }
      const total = secondsToTicks(atk.windup);
      if (e.stateTick >= total) {
        enterStrike(world, e, atk);
        applyStrikeMotion(e, atk);
        return;
      }
      // Phần đầu của windup còn xoay theo mục tiêu, phần sau khóa hướng cho người chơi né.
      const target = e.targetId ? world.getEntity(e.targetId) : undefined;
      if (target && e.stateTick < secondsToTicks(atk.windup * atk.track)) {
        const stats = getEnemyStats(e.archetype);
        turnToward(e, target.x - e.x, target.z - e.z, stats.turnSpeedDeg * DEG2RAD * SIM_DT);
      }
      return;
    }
    case "strike":
      if (e.stateTick >= Math.max(1, secondsToTicks(atk.strike))) {
        setEnemyState(e, "recover");
        if (atk.leap) landLeap(world, e, atk);
        if (atk.special) bossSpecialEnd(world, e, atk.special);
        if (atk.selfDestruct) selfDestruct(world, e);
        return;
      }
      applyStrikeMotion(e, atk);
      return;
    case "recover":
      if (e.stateTick >= secondsToTicks(atk.recover)) endAttack(world, e, atk);
      return;
    default:
      return;
  }
}

function applyStrikeMotion(e: EnemyEntity, atk: EnemyAttack): void {
  if (atk.leap) {
    leapVelocity(e, atk);
    return;
  }
  if (atk.lungeSpeed > 0) {
    e.vx = e.fx * atk.lungeSpeed;
    e.vz = e.fz * atk.lungeSpeed;
  }
}

function enterStrike(world: World, e: EnemyEntity, atk: EnemyAttack): void {
  setEnemyState(e, "strike");
  e.hitIds.length = 0;
  if (atk.leap) {
    // Nhảy vồ: swing phát lúc chạm đất (landLeap), ở đây chỉ cất cánh về điểm rơi.
    if (!e.lockOn) {
      lockTarget(world, e, atk);
      emitLeapTelegraph(world, e, atk, secondsToTicks(atk.windup));
    }
    faceLock(e);
  } else {
    world.emit({
      type: "swing",
      tick: world.tick,
      id: e.id,
      moveId: e.attackId,
      hitIndex: 0,
      x: e.x,
      z: e.z,
      dirX: e.fx,
      dirZ: e.fz,
      // Đòn không có vùng trúng quanh thân (bắn đạn, bẫy, đòn đặc biệt của boss) thì vẽ theo vạch báo.
      shape: shapeReach(atk.shape) > 0 ? atk.shape : atk.telegraph,
      ticks: Math.max(1, secondsToTicks(atk.strike)),
    });
  }
  if (atk.projectile) fireVolley(world, e, atk.projectile, atk.projectileCount ?? 1, atk.spreadDeg ?? 0, false);
  if (atk.hazard) placeAttackHazards(world, e, atk, atk.hazard);
  if (atk.special) bossSpecialStart(world, e, atk.special);
}

function endAttack(world: World, e: EnemyEntity, atk: EnemyAttack | undefined): void {
  // Chuỗi lặp (repeat): ra lại đúng đòn này ngay, có vạch báo mới, chưa tính nghỉ.
  if (atk && (e.chainLeft ?? 0) > 0 && e.attackId !== "" && e.targetId !== 0) {
    e.chainLeft = (e.chainLeft ?? 1) - 1;
    beginEnemyAttack(world, e, e.attackId, true);
    return;
  }
  e.chainLeft = 0;
  setEnemyState(e, "chase");
  e.attackId = "";
  e.attackCd = atk ? secondsToTicks(atk.cooldown * bossCooldownMul(getEnemyStats(e.archetype), e)) : 0;
  releaseToken(world, e);
}

export function updateEnemyCombat(world: World, e: EnemyEntity): void {
  if (e.state !== "strike" || e.hitstopTicks > 0) return;
  const atk = getEnemyAttack(e.archetype, e.attackId);
  // Đòn bắn đạn, đòn không có vùng trúng (bán kính 0) và nhảy vồ (đánh lúc chạm đất) không đánh quanh thân.
  if (!atk || atk.projectile || atk.leap || shapeReach(atk.shape) <= 0) return;
  world.queryNear(e.x, e.z, shapeReach(atk.shape), near);
  near.sort(byNumber);
  for (const id of near) {
    if (e.hitIds.includes(id)) continue;
    const p = world.getEntity(id);
    if (!p || p.kind !== "player") continue;
    if (!shapeHitsCircle(atk.shape, e.x, e.z, e.fx, e.fz, p.x, p.z, p.radius)) continue;
    if (!hitPlayer(world, e.id, e.x, e.z, p, atk.damage, atk.knockback, atk.hitstop, atk.weight, e.attackId)) continue;
    e.hitIds.push(id);
    const stop = secondsToTicks(atk.hitstop);
    if (stop > e.hitstopTicks) e.hitstopTicks = stop;
  }
}

/** Cuối bước: tăng stateTick, hoặc tiêu một tick dừng hình. */
export function advanceEnemy(e: EnemyEntity): void {
  if (e.hitstopTicks > 0) {
    e.hitstopTicks--;
    return;
  }
  e.stateTick++;
}

function byNumber(a: number, b: number): number {
  return a - b;
}
