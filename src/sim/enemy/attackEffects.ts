import type { AttackHazard, BossHazard, EnemyAttack } from "../../data/enemies";
import { hitPlayer } from "../combat/damage";
import { spawnTypedProjectile } from "../combat/projectiles";
import { shapeHitsCircle } from "../combat/shapes";
import { SIM_DT, secondsToTicks } from "../core/constants";
import type { EnemyEntity, EntityId } from "../core/entity";
import { cosDeg, randomUnit, sinDeg } from "../core/vec";
import type { World } from "../core/world";
import { addHazard } from "../run/hazards";
import { releaseToken } from "./enemyState";

/*
 * Hiệu ứng đòn của quái khai bằng dữ liệu (EnemyAttack, Phase 4): loạt đạn xòe, bẫy theo đòn, nhảy vồ,
 * dịch chuyển ra sau lưng, tự hủy. Dùng chung cho quái thường và boss, không có AI riêng cho từng loại.
 *
 * Điểm chốt (lockX, lockZ) của đòn nhảy vồ và bẫy đặt tại mục tiêu được chốt đúng một lần mỗi đòn,
 * lúc hết phần track của windup (track 0 là chốt ngay lúc bắt đầu gồng). Dùng cờ lockOn thay vì so stateTick
 * vì stateTick có thể lặp lại một giá trị sau dừng hình.
 */

const dir = { x: 0, z: 0 };
const pos = { x: 0, z: 0 };

// ---------------------------------------------------------------- chốt mục tiêu

/** Đòn có cần chốt điểm mục tiêu không (nhảy vồ, bẫy tại mục tiêu). */
export function needsLock(atk: EnemyAttack): boolean {
  return atk.leap === true || atk.hazard?.at === "target";
}

/** Tick trong windup lúc chốt điểm mục tiêu (hết phần track). */
export function lockTicks(atk: EnemyAttack): number {
  return secondsToTicks(atk.windup * atk.track);
}

/** Chốt vị trí mục tiêu hiện tại (mất mục tiêu thì lấy điểm trước mặt), kẹp trong sân. */
export function lockTarget(world: World, e: EnemyEntity, atk: EnemyAttack): void {
  const t = e.targetId ? world.getEntity(e.targetId) : undefined;
  let x: number;
  let z: number;
  if (t) {
    x = t.x;
    z = t.z;
  } else {
    const r = Math.min(atk.range, 4);
    x = e.x + e.fx * r;
    z = e.z + e.fz * r;
  }
  world.clampToArena(x, z, e.radius, pos);
  e.lockX = pos.x;
  e.lockZ = pos.z;
  e.lockOn = true;
}

/**
 * Vạch báo của đòn nhảy vồ: đặt tại điểm rơi, không gắn theo quái, ticks tính tới lúc chạm đất
 * (phần windup còn lại cộng cả pha strike). elapsed là số tick windup đã trôi.
 */
export function emitLeapTelegraph(world: World, e: EnemyEntity, atk: EnemyAttack, elapsed: number): void {
  const lx = e.lockX ?? e.x;
  const lz = e.lockZ ?? e.z;
  let dx = lx - e.x;
  let dz = lz - e.z;
  const l = Math.sqrt(dx * dx + dz * dz);
  if (l > 1e-6) {
    dx /= l;
    dz /= l;
  } else {
    dx = e.fx;
    dz = e.fz;
  }
  world.emit({
    type: "telegraph",
    tick: world.tick,
    id: e.id,
    attackId: e.attackId,
    shape: atk.telegraph,
    x: lx,
    z: lz,
    dirX: dx,
    dirZ: dz,
    ticks: Math.max(1, secondsToTicks(atk.windup) - elapsed) + Math.max(1, secondsToTicks(atk.strike)),
    attached: false,
  });
}

// ---------------------------------------------------------------- dịch chuyển

/** Dịch chuyển ra sau lưng mục tiêu, cách behind mét, quay mặt về mục tiêu, phát sự kiện blink. */
export function blinkBehind(world: World, e: EnemyEntity, behind: number): void {
  const t = e.targetId ? world.getEntity(e.targetId) : undefined;
  if (!t) return;
  world.clampToArena(t.x - t.fx * behind, t.z - t.fz * behind, e.radius, pos);
  world.emit({ type: "blink", tick: world.tick, id: e.id, fromX: e.x, fromZ: e.z, toX: pos.x, toZ: pos.z });
  e.x = e.prevX = pos.x;
  e.z = e.prevZ = pos.z;
  e.kbX = 0;
  e.kbZ = 0;
  const dx = t.x - e.x;
  const dz = t.z - e.z;
  const l = Math.sqrt(dx * dx + dz * dz);
  if (l > 1e-6) {
    e.fx = e.prevFx = dx / l;
    e.fz = e.prevFz = dz / l;
  }
}

// ---------------------------------------------------------------- nhảy vồ

/** Trong pha strike của đòn nhảy vồ: vận tốc để tới đúng điểm rơi khi hết strike. */
export function leapVelocity(e: EnemyEntity, atk: EnemyAttack): void {
  const left = Math.max(1, secondsToTicks(atk.strike) - e.stateTick);
  const k = 1 / (left * SIM_DT);
  e.vx = ((e.lockX ?? e.x) - e.x) * k;
  e.vz = ((e.lockZ ?? e.z) - e.z) * k;
}

/** Quay mặt về điểm rơi lúc cất cánh. */
export function faceLock(e: EnemyEntity): void {
  const dx = (e.lockX ?? e.x) - e.x;
  const dz = (e.lockZ ?? e.z) - e.z;
  const l = Math.sqrt(dx * dx + dz * dz);
  if (l > 1e-6) {
    e.fx = dx / l;
    e.fz = dz / l;
  }
}

/** Chạm đất: phát swing tại chỗ đáp, gây sát thương theo shape lên người chơi trong vùng. */
export function landLeap(world: World, e: EnemyEntity, atk: EnemyAttack): void {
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
    shape: atk.shape,
    ticks: 1,
  });
  if (atk.damage <= 0) return;
  hitIdsScratch.length = 0;
  for (const p of world.entities()) {
    if (p.kind === "player" && shapeHitsCircle(atk.shape, e.x, e.z, e.fx, e.fz, p.x, p.z, p.radius)) hitIdsScratch.push(p.id);
  }
  for (const id of hitIdsScratch) {
    const p = world.getEntity(id);
    if (!p || p.kind !== "player") continue;
    if (!hitPlayer(world, e.id, e.x, e.z, p, atk.damage, atk.knockback, atk.hitstop, atk.weight, e.attackId)) continue;
    const stop = secondsToTicks(atk.hitstop);
    if (stop > e.hitstopTicks) e.hitstopTicks = stop;
  }
  hitIdsScratch.length = 0;
}

const hitIdsScratch: EntityId[] = [];

// ---------------------------------------------------------------- tự hủy

/** Quái tự chết (nổ xong): phát death không có người giết, despawn "killed". Không tính công, không rơi thưởng. */
export function selfDestruct(world: World, e: EnemyEntity): void {
  releaseToken(world, e);
  e.hp = 0;
  e.vx = 0;
  e.vz = 0;
  world.emit({ type: "death", tick: world.tick, id: e.id, killerId: null });
  world.despawn(e.id, "killed");
}

// ---------------------------------------------------------------- đạn

/**
 * Một loạt đạn từ thân quái. spreadDeg >= 360: tỏa đều quanh thân bắt đầu từ hướng nhìn.
 * Nhỏ hơn: count viên chia đều trong cung spreadDeg quanh hướng nhìn. half = true thì lệch nửa bước góc.
 */
export function fireVolley(
  world: World,
  e: EnemyEntity,
  projType: string,
  count: number,
  spreadDeg: number,
  half: boolean,
): void {
  const n = Math.max(1, Math.floor(count));
  const off = e.radius + 0.3;
  dir.x = e.fx;
  dir.z = e.fz;
  let stepDeg = 0;
  if (spreadDeg >= 360) stepDeg = 360 / n;
  else if (n > 1) {
    stepDeg = spreadDeg / (n - 1);
    rotate(dir, cosDeg(-spreadDeg * 0.5), sinDeg(-spreadDeg * 0.5));
  }
  if (half && stepDeg > 0) rotate(dir, cosDeg(stepDeg * 0.5), sinDeg(stepDeg * 0.5));
  if (n === 1) {
    spawnTypedProjectile(world, e.id, e.team, projType, e.x + dir.x * off, e.z + dir.z * off, dir.x, dir.z);
    return;
  }
  // Chỉ tính sin, cos một lần cho bước góc, các hướng sau xoay vector bằng hằng số đó.
  const c = cosDeg(stepDeg);
  const s = sinDeg(stepDeg);
  for (let i = 0; i < n; i++) {
    spawnTypedProjectile(world, e.id, e.team, projType, e.x + dir.x * off, e.z + dir.z * off, dir.x, dir.z);
    rotate(dir, c, s);
  }
}

// ---------------------------------------------------------------- bẫy

/** Đặt một bẫy nhắm đội người chơi. */
export function placeHazard(
  world: World,
  sourceId: EntityId,
  h: BossHazard,
  x: number,
  z: number,
  delaySec: number,
  moveId: string,
): void {
  addHazard(world, {
    kind: h.kind,
    hits: "heroes",
    sourceId,
    x,
    z,
    radius: h.radius,
    delayTicks: Math.max(1, secondsToTicks(delaySec)),
    damage: h.damage,
    knockback: h.knockback,
    hitstop: h.hitstop,
    stagger: 0,
    weight: h.weight,
    moveId,
  });
}

/**
 * Bẫy theo đòn (EnemyAttack.hazard), gọi lúc vào pha strike. Tâm tại quái hoặc tại điểm mục tiêu đã chốt.
 * Có line: hàng bẫy từ quái chạy về phía tâm (tâm tại quái thì theo hướng nhìn), nổ lệch nhau.
 * Không có line: bẫy đầu tại tâm, các bẫy sau lệch ngẫu nhiên theo world.rng.
 */
export function placeAttackHazards(world: World, e: EnemyEntity, atk: EnemyAttack, h: AttackHazard): void {
  let cx = e.x;
  let cz = e.z;
  if (h.at === "target") {
    if (!e.lockOn) lockTarget(world, e, atk);
    cx = e.lockX ?? e.x;
    cz = e.lockZ ?? e.z;
  }
  const n = Math.max(1, Math.floor(h.count ?? 1));
  const line = h.line;
  if (line) {
    let dx = cx - e.x;
    let dz = cz - e.z;
    const l = Math.sqrt(dx * dx + dz * dz);
    if (l > 1e-6) {
      dx /= l;
      dz /= l;
    } else {
      dx = e.fx;
      dz = e.fz;
    }
    for (let i = 0; i < n; i++) {
      const d = line.step * (i + 1);
      world.clampToArena(e.x + dx * d, e.z + dz * d, 0.5, pos);
      placeHazard(world, e.id, h, pos.x, pos.z, h.delay + i * line.stepDelay, e.attackId);
    }
    return;
  }
  const next = (): number => world.rng.next();
  const lo = h.offsetMin ?? 1.5;
  const hi = h.offsetMax ?? 3;
  for (let i = 0; i < n; i++) {
    let x = cx;
    let z = cz;
    if (i > 0) {
      randomUnit(next, dir);
      const r = world.rng.range(lo, hi);
      x += dir.x * r;
      z += dir.z * r;
    }
    world.clampToArena(x, z, 0.5, pos);
    placeHazard(world, e.id, h, pos.x, pos.z, h.delay, e.attackId);
  }
}

/** Số lần ra đòn liên tiếp của đòn này ở giai đoạn hiện tại của quái. */
export function repeatCount(atk: EnemyAttack, e: EnemyEntity): number {
  const n = e.bossPhase >= 2 && atk.repeat2 !== undefined ? atk.repeat2 : (atk.repeat ?? 1);
  return Math.max(1, Math.floor(n));
}

/** Xoay vector (x, z) theo cos c, sin s (cùng chiều với turnToward), chuẩn hóa lại để sai số không dồn. */
export function rotate(v: { x: number; z: number }, c: number, s: number): void {
  const x = v.x * c - v.z * s;
  const z = v.x * s + v.z * c;
  const l = Math.sqrt(x * x + z * z);
  v.x = x / l;
  v.z = z / l;
}
