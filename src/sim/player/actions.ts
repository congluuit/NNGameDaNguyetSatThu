import { COMBAT, MOVES } from "../../data/moves";
import type { MoveDef } from "../../data/moves";
import { secondsToTicks } from "../core/constants";
import type { EnemyEntity, PlayerEntity } from "../core/entity";
import type { SkillSlot } from "../core/events";
import { Button } from "../core/input";
import type { World } from "../core/world";
import { currentMove, dashRechargeTicks, moveTicks, setAction } from "./state";
import { findAimTarget, findPursuitTarget } from "./targeting";
import { placeDashBlast } from "./variants";

/*
 * Bắt đầu các hành động của người chơi từ nút bấm. Mọi thông số đọc từ MOVES, COMBAT mỗi lần gọi.
 */

/** Kết quả thử bắt đầu một nút. */
export const START_OK = 0;
/** Chưa tới lúc hủy đòn hiện tại: giữ trong bộ đệm. */
export const START_WAIT = 1;
/** Không dùng được (đang hồi, thiếu thanh, không có mục tiêu): bỏ khỏi bộ đệm. */
export const START_UNAVAILABLE = 2;
export type StartResult = typeof START_OK | typeof START_WAIT | typeof START_UNAVAILABLE;

/** Thứ tự ưu tiên khi bấm nhiều nút cùng bước. */
const PRIORITY: readonly number[] = [
  Button.Dash,
  Button.Ultimate,
  Button.Skill2,
  Button.Skill1,
  Button.Skill3,
  Button.Attack,
];

export function pickPressed(pressed: number): number {
  for (const b of PRIORITY) if ((pressed & b) !== 0) return b;
  return 0;
}

/** Hướng gốc của đòn: hướng ngắm nếu có, không thì hướng chạy, không thì hướng đang nhìn. */
export interface AimContext {
  baseX: number;
  baseZ: number;
  /** Người chơi tự ngắm (chuột, cần ngắm). false thì đòn tự tìm quái quanh người. */
  explicit: boolean;
  moving: boolean;
  moveDirX: number;
  moveDirZ: number;
}

function move(id: string): MoveDef | undefined {
  return (MOVES as Record<string, MoveDef>)[id];
}

/**
 * Hành động hiện tại có cho nút này cắt ngang không.
 *   - Lướt hủy được mọi đòn ngay lập tức (trừ lướt chồng lướt, Huyết Nguyệt), và thoát được thế khựng vì trúng
 *     đòn sau COMBAT.hurtDashCancelSec.
 *   - Skill và Huyết Nguyệt hủy được đánh thường bất kỳ lúc nào: bấm chiêu giữa chuỗi chém là ra chiêu ngay.
 *   - Còn lại đợi tới cancelFrom của đòn (nút đánh thường đợi attackCancelFrom nếu đòn có).
 */
export function canInterrupt(p: PlayerEntity, button: number): boolean {
  switch (p.action) {
    case "none":
      return true;
    case "dead":
      return false;
    case "hurt":
      return button === Button.Dash && p.actionTick >= secondsToTicks(COMBAT.hurtDashCancelSec);
    default: {
      const m = currentMove(p);
      if (!m) return true;
      if (p.moveId === "eclipse" || p.moveId === "eclipseFinisher") return false;
      if (button === Button.Dash) return p.action !== "dash" || p.actionTick >= moveTicks(p, m.cancelFrom);
      if (p.action === "attack" && button !== Button.Attack) return true;
      const from = button === Button.Attack ? (m.attackCancelFrom ?? m.cancelFrom) : m.cancelFrom;
      return p.actionTick >= moveTicks(p, from);
    }
  }
}

/**
 * Đẩy cần di chuyển giữa đòn thì bỏ phần thu đòn để chạy ngay: từ cancelFrom, khi không giữ nút đánh và không
 * có nút nào đang chờ trong bộ đệm. Đòn kênh, chuỗi tự nối, Huyết Nguyệt (noMoveCancel) không bỏ.
 */
export function canMoveCancel(p: PlayerEntity): boolean {
  if (p.action !== "attack" && p.action !== "skill" && p.action !== "dash") return false;
  const m = currentMove(p);
  if (!m || m.noMoveCancel) return false;
  if ((p.buttons & Button.Attack) !== 0) return false;
  if (p.bufferTicks > 0 && p.bufferButton !== 0) return false;
  return p.actionTick >= moveTicks(p, m.cancelFrom);
}

export function tryStart(world: World, p: PlayerEntity, button: number, aim: AimContext): StartResult {
  if (!isAvailable(world, p, button)) return START_UNAVAILABLE;
  if (!canInterrupt(p, button)) return START_WAIT;
  switch (button) {
    case Button.Attack:
      startAttack(world, p, aim);
      return START_OK;
    case Button.Dash:
      startDash(world, p, aim);
      return START_OK;
    case Button.Skill1:
      startCrescent(world, p, aim);
      return START_OK;
    case Button.Skill2:
      return startPursuit(world, p) ? START_OK : START_UNAVAILABLE;
    case Button.Skill3:
      startSimple(world, p, "whirl", "skill3", 2, aim.baseX, aim.baseZ);
      return START_OK;
    case Button.Ultimate:
      startEclipse(world, p);
      return START_OK;
    default:
      return START_UNAVAILABLE;
  }
}

function isAvailable(world: World, p: PlayerEntity, button: number): boolean {
  if (p.action === "dead") return false;
  switch (button) {
    case Button.Attack:
      return true;
    case Button.Dash:
      return world.cheats.noCooldown || p.dashCharges > 0;
    case Button.Skill1:
      return p.cooldowns[0] <= 0;
    case Button.Skill2:
      return p.cooldowns[1] <= 0;
    case Button.Skill3:
      return p.cooldowns[2] <= 0;
    case Button.Ultimate:
      return p.eclipseTicks === 0 && (world.cheats.infiniteGauge || p.gauge >= COMBAT.gaugeMax);
    default:
      return false;
  }
}

function emitStart(world: World, p: PlayerEntity, slot: SkillSlot): void {
  world.emit({
    type: "actionStart",
    tick: world.tick,
    id: p.id,
    slot,
    moveId: p.moveId,
    dirX: p.fx,
    dirZ: p.fz,
  });
}

function face(p: PlayerEntity, x: number, z: number): void {
  const l = Math.sqrt(x * x + z * z);
  if (l < 1e-9) return;
  p.fx = x / l;
  p.fz = z / l;
}

/** Quay về phía quái và trả về khoảng cách mép thân tới mép thân. */
function faceTarget(p: PlayerEntity, t: EnemyEntity): number {
  const dx = t.x - p.x;
  const dz = t.z - p.z;
  face(p, dx, dz);
  return Math.sqrt(dx * dx + dz * dz) - p.radius - t.radius;
}

/**
 * Mục tiêu tự ngắm của một đòn: ưu tiên quái trong hình quạt quanh hướng gốc. Không có mà người chơi
 * không tự ngắm thì lấy quái gần nhất ở mọi hướng, để chém thường tự quay về phía có quái.
 */
function autoTarget(world: World, p: PlayerEntity, aim: AimContext, range: number): EnemyEntity | undefined {
  const t = findAimTarget(world, p, aim.baseX, aim.baseZ, range, COMBAT.autoAimAngleDeg);
  if (t || aim.explicit) return t;
  return findAimTarget(world, p, aim.baseX, aim.baseZ, Math.max(range, COMBAT.autoAimAnyRange), 360);
}

function startAttack(world: World, p: PlayerEntity, aim: AimContext): void {
  let id = p.chainTicks > 0 ? p.chainNext : "atk1";
  let m = move(id);
  if (!m) {
    id = "atk1";
    m = MOVES.atk1;
  }
  // Huyết Nguyệt và Tật Phong (mods.attackSpeedMul) nhân dồn.
  const speed = (p.eclipseTicks > 0 ? COMBAT.eclipseAttackSpeed : 1) * p.mods.attackSpeedMul;
  p.pursuitLeft = 0;
  setAction(p, "attack", id, speed);
  face(p, aim.baseX, aim.baseZ);
  const target = autoTarget(world, p, aim, COMBAT.autoAimRange);
  let lunge = m.lunge ? m.lunge.distance : 0;
  if (target) {
    const gap = faceTarget(p, target);
    // Không lao quá thân quái: dừng cách mép khoảng 0.25 m.
    lunge = Math.max(0, Math.min(lunge, gap - 0.25));
  }
  p.lungeDist = lunge;
  p.chainNext = m.next ?? "atk1";
  p.chainTicks = moveTicks(p, m.duration) + secondsToTicks(COMBAT.chainResetSec);
  emitStart(world, p, "attack");
}

function startDash(world: World, p: PlayerEntity, aim: AimContext): void {
  p.pursuitLeft = 0;
  setAction(p, "dash", "dash", 1);
  if (aim.moving) face(p, aim.moveDirX, aim.moveDirZ);
  const m = MOVES.dash;
  p.lungeDist = m.lunge ? m.lunge.distance : 0;
  if (!world.cheats.noCooldown) {
    p.dashCharges--;
    if (p.dashRechargeTicks <= 0) p.dashRechargeTicks = dashRechargeTicks(p);
  }
  emitStart(world, p, "dash");
  placeDashBlast(world, p);
}

function startCrescent(world: World, p: PlayerEntity, aim: AimContext): void {
  const m = MOVES.crescent;
  const range = m.params?.["aimRange"] ?? COMBAT.autoAimRange;
  const target = autoTarget(world, p, aim, range);
  if (target) startSimple(world, p, "crescent", "skill1", 0, target.x - p.x, target.z - p.z);
  else startSimple(world, p, "crescent", "skill1", 0, aim.baseX, aim.baseZ);
}

/** Bắt đầu một skill không cần chọn mục tiêu đặc biệt, đặt hồi chiêu ô slotIndex. */
function startSimple(
  world: World,
  p: PlayerEntity,
  id: "whirl" | "crescent",
  slot: SkillSlot,
  slotIndex: 0 | 1 | 2,
  dirX: number,
  dirZ: number,
): void {
  p.pursuitLeft = 0;
  setAction(p, "skill", id, 1);
  face(p, dirX, dirZ);
  setCooldown(world, p, slotIndex, MOVES[id].cooldown ?? 0);
  emitStart(world, p, slot);
}

function setCooldown(world: World, p: PlayerEntity, slotIndex: 0 | 1 | 2, seconds: number): void {
  p.cooldowns[slotIndex] = world.cheats.noCooldown ? 0 : secondsToTicks(seconds);
}

/** Truy Ảnh: cần có mục tiêu trong tầm, không có thì không ra chiêu và không tốn hồi chiêu. */
function startPursuit(world: World, p: PlayerEntity): boolean {
  const m = MOVES.pursuit;
  const range = m.params?.["range"] ?? 10;
  const target = findPursuitTarget(world, p.x, p.z, range, []);
  if (!target) return false;
  p.pursuitVisited.length = 0;
  p.pursuitLeft = Math.max(1, Math.floor((m.params?.["maxTargets"] ?? 3) + p.mods.pursuitTargetsAdd));
  setCooldown(world, p, 1, m.cooldown ?? 0);
  pursuitHop(world, p, target);
  return true;
}

/** Nối sang mục tiêu kế của Truy Ảnh. Trả false nếu hết mục tiêu. */
export function continuePursuit(world: World, p: PlayerEntity): boolean {
  if (p.pursuitLeft <= 0) return false;
  const range = MOVES.pursuit.params?.["range"] ?? 10;
  const target = findPursuitTarget(world, p.x, p.z, range, p.pursuitVisited);
  if (!target) return false;
  pursuitHop(world, p, target);
  return true;
}

const clampOut = { x: 0, z: 0 };

/** Dịch chuyển ra sau lưng mục tiêu, quay mặt vào nó, bắt đầu một nhát chém. */
function pursuitHop(world: World, p: PlayerEntity, t: EnemyEntity): void {
  const gap = MOVES.pursuit.params?.["behindGap"] ?? 0.15;
  const back = t.radius + p.radius + gap;
  world.clampToArena(t.x - t.fx * back, t.z - t.fz * back, p.radius, clampOut);
  world.emit({
    type: "blink",
    tick: world.tick,
    id: p.id,
    fromX: p.x,
    fromZ: p.z,
    toX: clampOut.x,
    toZ: clampOut.z,
  });
  p.x = p.prevX = clampOut.x;
  p.z = p.prevZ = clampOut.z;
  p.kbX = 0;
  p.kbZ = 0;
  setAction(p, "skill", "pursuit", 1);
  faceTarget(p, t);
  p.prevFx = p.fx;
  p.prevFz = p.fz;
  p.pursuitVisited.push(t.id);
  p.pursuitLeft--;
  emitStart(world, p, "skill2");
}

function startEclipse(world: World, p: PlayerEntity): void {
  p.pursuitLeft = 0;
  setAction(p, "skill", "eclipse", 1);
  p.gauge = 0;
  p.eclipseTicks = Math.max(1, secondsToTicks(COMBAT.eclipseDurationSec + p.mods.eclipseDurationAdd));
  world.emit({ type: "eclipse", tick: world.tick, id: p.id, active: true });
  emitStart(world, p, "ultimate");
}

/** Nhát kết khi hết Huyết Nguyệt, cắt ngang mọi hành động (trừ chết). */
export function startEclipseFinisher(world: World, p: PlayerEntity): void {
  if (p.action === "dead") return;
  p.pursuitLeft = 0;
  setAction(p, "skill", "eclipseFinisher", 1);
  p.vx = 0;
  p.vz = 0;
  emitStart(world, p, "ultimate");
}
