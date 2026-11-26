import { COMBAT } from "../../data/moves";
import type { MoveDef } from "../../data/moves";
import { hitEnemy, hitSpec } from "../combat/damage";
import { spawnTypedProjectile } from "../combat/projectiles";
import { shapeHitsCircle, shapeReach } from "../combat/shapes";
import { SIM_DT, secondsToTicks } from "../core/constants";
import type { EntityId, PlayerEntity } from "../core/entity";
import { ALL_BUTTONS_MASK, Button, emptyCommand, sanitizeCommand } from "../core/input";
import type { InputCommand } from "../core/input";
import type { World } from "../core/world";
import {
  START_OK,
  START_UNAVAILABLE,
  canMoveCancel,
  continuePursuit,
  pickPressed,
  startEclipseFinisher,
  tryStart,
} from "./actions";
import type { AimContext } from "./actions";
import {
  actionDurationTicks,
  clearAction,
  comboTier,
  currentMove,
  dashRechargeTicks,
  maxDashCharges,
  moveTicks,
} from "./state";
import {
  fireMoveProjectile,
  moveDamageMul,
  moveRadiusMul,
  scaledShapeCopy,
  scaledShapeScratch,
  syncPlayerStats,
} from "./variants";

/*
 * Hệ người chơi, chia ba pha trong một bước của World:
 *   updatePlayerPre: đọc lệnh, đồng hồ, bộ đệm input, máy trạng thái hành động, đặt vận tốc.
 *   updatePlayerCombat: sau khi di chuyển, mở cửa sổ trúng, đánh trúng quái, đánh dấu khi lướt.
 *   advancePlayer: tăng actionTick (hoặc giảm dừng hình).
 */

const EMPTY_CMD: InputCommand = emptyCommand();
const cmdScratch: InputCommand = emptyCommand();
const aim: AimContext = { baseX: 0, baseZ: 1, explicit: false, moving: false, moveDirX: 0, moveDirZ: 0 };
const near: EntityId[] = [];

export function updatePlayerPre(world: World, p: PlayerEntity, raw: InputCommand | undefined): void {
  const cmd = sanitizeCommand(raw ?? EMPTY_CMD, cmdScratch);
  p.prevButtons = p.buttons;
  p.buttons = cmd.buttons;
  const hasAim = cmd.aimX !== 0 || cmd.aimZ !== 0;
  if (hasAim) {
    p.aimX = cmd.aimX;
    p.aimZ = cmd.aimZ;
  }

  syncPlayerStats(p);
  tickTimers(world, p);
  if (p.action === "dead") {
    p.vx = 0;
    p.vz = 0;
    return;
  }

  // Bấm nút thì ghi vào bộ đệm (kể cả lúc đang dừng hình, để bấm trong lúc khựng vẫn ăn).
  const pressed = p.buttons & ~p.prevButtons;
  if (pressed !== 0) {
    p.bufferButton = pickPressed(pressed);
    p.bufferTicks = Math.max(1, secondsToTicks(COMBAT.inputBufferSec));
  }

  if (p.hitstopTicks > 0) return;

  if (p.chainTicks > 0) {
    p.chainTicks--;
    if (p.chainTicks === 0) p.chainNext = "atk1";
  }

  if (p.action !== "none" && p.actionTick >= actionDurationTicks(p)) finishAction(world, p);

  if (p.eclipseTicks > 0) {
    p.eclipseTicks--;
    if (p.eclipseTicks === 0) {
      world.emit({ type: "eclipse", tick: world.tick, id: p.id, active: false });
      startEclipseFinisher(world, p);
    }
  }

  // Hướng gốc cho đòn mới.
  const m2 = cmd.moveX * cmd.moveX + cmd.moveZ * cmd.moveZ;
  aim.moving = m2 > 1e-6;
  if (aim.moving) {
    const inv = 1 / Math.sqrt(m2);
    aim.moveDirX = cmd.moveX * inv;
    aim.moveDirZ = cmd.moveZ * inv;
  }
  aim.explicit = hasAim;
  if (hasAim) {
    aim.baseX = cmd.aimX;
    aim.baseZ = cmd.aimZ;
  } else if (aim.moving) {
    aim.baseX = aim.moveDirX;
    aim.baseZ = aim.moveDirZ;
  } else {
    aim.baseX = p.fx;
    aim.baseZ = p.fz;
  }

  handleRequests(world, p);
  if (p.bufferTicks > 0) {
    p.bufferTicks--;
    if (p.bufferTicks === 0) p.bufferButton = 0;
  }
  // Đẩy cần sau mốc hủy: bỏ phần thu đòn, chạy ngay trong bước này (chuỗi chém vẫn nối nếu bấm lại kịp).
  if (aim.moving && canMoveCancel(p)) clearAction(p);

  applyMotion(world, p, cmd, hasAim);
}

/** Đồng hồ chạy cả lúc dừng hình: hồi chiêu, hồi lướt, bất tử, rớt combo, cheat. */
function tickTimers(world: World, p: PlayerEntity): void {
  const cd = p.cooldowns;
  const maxDash = maxDashCharges(p);
  if (world.cheats.noCooldown) {
    cd[0] = 0;
    cd[1] = 0;
    cd[2] = 0;
    p.dashCharges = maxDash;
    p.dashRechargeTicks = 0;
  } else {
    if (cd[0] > 0) cd[0]--;
    if (cd[1] > 0) cd[1]--;
    if (cd[2] > 0) cd[2]--;
    if (p.dashCharges < maxDash) {
      if (p.dashRechargeTicks > 0) p.dashRechargeTicks--;
      if (p.dashRechargeTicks <= 0) {
        p.dashCharges++;
        p.dashRechargeTicks = p.dashCharges < maxDash ? dashRechargeTicks(p) : 0;
      }
    } else {
      // Thừa lần lướt (bảng chỉnh giảm số lần tích) thì cắt bớt.
      if (p.dashCharges > maxDash) p.dashCharges = maxDash;
      p.dashRechargeTicks = 0;
    }
  }
  if (world.cheats.infiniteGauge) p.gauge = COMBAT.gaugeMax;
  if (p.invulnTicks > 0) p.invulnTicks--;
  if (p.comboTicks > 0) {
    p.comboTicks--;
    if (p.comboTicks === 0 && p.combo > 0) {
      p.combo = 0;
      world.emit({
        type: "combo",
        tick: world.tick,
        id: p.id,
        count: 0,
        tier: comboTier(0),
        tierUp: false,
        dropped: true,
      });
    }
  }
}

/** Hành động chạy hết thời gian: nối Truy Ảnh nếu còn mục tiêu, không thì về tự do. */
function finishAction(world: World, p: PlayerEntity): void {
  if (p.moveId === "pursuit" && continuePursuit(world, p)) return;
  if (p.moveId === "pursuit") {
    p.pursuitLeft = 0;
    p.pursuitVisited.length = 0;
  }
  clearAction(p);
}

/** Lấy nút trong bộ đệm (ưu tiên) hoặc nút đánh đang giữ, thử bắt đầu hành động. */
function handleRequests(world: World, p: PlayerEntity): void {
  if (p.bufferTicks > 0 && p.bufferButton !== 0) {
    const r = tryStart(world, p, p.bufferButton, aim);
    if (r === START_OK || r === START_UNAVAILABLE) {
      p.bufferButton = 0;
      p.bufferTicks = 0;
    }
    if (r !== START_UNAVAILABLE) return;
  }
  if ((p.buttons & Button.Attack) !== 0) tryStart(world, p, Button.Attack, aim);
}

/** Đặt vận tốc và hướng nhìn theo hành động, xử lý hiệu ứng theo thời gian của đòn. */
function applyMotion(world: World, p: PlayerEntity, cmd: InputCommand, hasAim: boolean): void {
  switch (p.action) {
    case "none": {
      p.vx = cmd.moveX * p.moveSpeed;
      p.vz = cmd.moveZ * p.moveSpeed;
      // Đang bấm nút chiến đấu thì quay theo hướng ngắm, không thì quay theo hướng chạy.
      const combat = (cmd.buttons & ALL_BUTTONS_MASK) !== 0;
      if (combat && hasAim) {
        p.fx = cmd.aimX;
        p.fz = cmd.aimZ;
      } else if (aim.moving) {
        p.fx = aim.moveDirX;
        p.fz = aim.moveDirZ;
      }
      return;
    }
    case "hurt":
    case "dead":
      p.vx = 0;
      p.vz = 0;
      return;
    default:
      break;
  }
  const m = currentMove(p);
  if (!m) {
    p.vx = 0;
    p.vz = 0;
    return;
  }
  const scale = m.moveScale * p.moveSpeed;
  p.vx = cmd.moveX * scale;
  p.vz = cmd.moveZ * scale;
  if (m.lunge && p.lungeDist > 0) {
    const from = moveTicks(p, m.lunge.from);
    const to = Math.max(from + 1, moveTicks(p, m.lunge.to));
    if (p.actionTick >= from && p.actionTick < to) {
      const speed = p.lungeDist / ((to - from) * SIM_DT);
      p.vx += p.fx * speed;
      p.vz += p.fz * speed;
    }
  }
  if (m.projectile && !p.projFired && p.actionTick >= moveTicks(p, m.projectile.at)) {
    p.projFired = true;
    fireMoveProjectile(world, p, m.projectile.type);
  }
  if (p.moveId === "whirl") pullEnemies(world, p, m);
}

/** Loạn Vũ hút nhẹ quái xung quanh vào. Quái còn giáp đứng vững. */
function pullEnemies(world: World, p: PlayerEntity, m: MoveDef): void {
  const radius = (m.params?.["pullRadius"] ?? 0) * p.mods.whirlRadiusMul;
  const speed = m.params?.["pullSpeed"] ?? 0;
  if (radius <= 0 || speed <= 0) return;
  const step = speed * SIM_DT;
  world.queryNear(p.x, p.z, radius, near);
  near.sort(byNumber);
  for (const id of near) {
    const e = world.getEntity(id);
    if (!e || e.kind !== "enemy" || e.state === "spawn" || e.armor > 0) continue;
    const dx = p.x - e.x;
    const dz = p.z - e.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    const stop = p.radius + e.radius + 0.1;
    if (d > radius || d <= stop) continue;
    const k = Math.min(step, d - stop) / d;
    e.x += dx * k;
    e.z += dz * k;
  }
}

export function updatePlayerCombat(world: World, p: PlayerEntity): void {
  if (p.action === "dead" || p.hitstopTicks > 0) return;
  if (p.action === "dash") {
    markOnDash(world, p);
    return;
  }
  if (p.action !== "attack" && p.action !== "skill") return;
  const m = currentMove(p);
  if (!m || m.hits.length === 0) return;

  let index = -1;
  let start = 0;
  let end = 0;
  for (let i = 0; i < m.hits.length; i++) {
    const h = m.hits[i];
    if (!h) continue;
    const s = moveTicks(p, h.start);
    const e = Math.max(s + 1, moveTicks(p, h.end));
    if (p.actionTick >= s && p.actionTick < e) {
      index = i;
      start = s;
      end = e;
      break;
    }
  }
  const hit = index >= 0 ? m.hits[index] : undefined;
  if (!hit) return;

  // Loạn Vũ có thể rộng hơn (mods.whirlRadiusMul). Không sửa MOVES tại chỗ.
  const radiusMul = moveRadiusMul(p);
  if (p.hitWindow !== index) {
    p.hitWindow = index;
    p.hitWindowStopped = false;
    p.hitIds.length = 0;
    world.emit({
      type: "swing",
      tick: world.tick,
      id: p.id,
      moveId: p.moveId,
      hitIndex: index,
      x: p.x,
      z: p.z,
      dirX: p.fx,
      dirZ: p.fz,
      shape: radiusMul === 1 ? hit.shape : scaledShapeCopy(hit.shape, radiusMul),
      ticks: end - start,
    });
    // Huyết Nguyệt: mỗi đòn đánh thường phóng thêm một sóng kiếm.
    if (index === 0 && m.slot === "attack" && p.eclipseTicks > 0) {
      spawnTypedProjectile(world, p.id, p.team, "eclipseWave", p.x + p.fx * 0.6, p.z + p.fz * 0.6, p.fx, p.fz);
    }
    // Liêm Phong: đòn thứ tư phóng thêm sóng kiếm.
    if (index === 0 && p.moveId === "atk4" && p.mods.finisherWaveMul > 0) {
      spawnTypedProjectile(world, p.id, p.team, "finisherWave", p.x + p.fx * 0.6, p.z + p.fz * 0.6, p.fx, p.fz);
    }
  }

  const shape = scaledShapeScratch(hit.shape, radiusMul);
  const damage = hit.damage * moveDamageMul(p);
  const markBonus = p.moveId === "pursuit" ? m.params?.["markBonus"] ?? 0 : 0;
  world.queryNear(p.x, p.z, shapeReach(shape), near);
  near.sort(byNumber);
  let maxStop = 0;
  for (const id of near) {
    if (p.hitIds.includes(id)) continue;
    const e = world.getEntity(id);
    if (!e || e.kind !== "enemy" || e.state === "spawn") continue;
    if (!shapeHitsCircle(shape, p.x, p.z, p.fx, p.fz, e.x, e.z, e.radius)) continue;
    p.hitIds.push(id);
    hitSpec.moveId = p.moveId;
    hitSpec.damage = damage;
    hitSpec.knockback = hit.knockback;
    hitSpec.stagger = hit.stagger;
    hitSpec.hitstop = hit.hitstop;
    hitSpec.weight = hit.weight;
    hitSpec.gauge = hit.gauge;
    hitSpec.markBonus = markBonus;
    hitSpec.dirX = 0;
    hitSpec.dirZ = 0;
    const stop = hitEnemy(world, p, p.id, p.x, p.z, e, hitSpec);
    if (stop > maxStop) maxStop = stop;
  }
  // Người đánh chỉ khựng một lần cho mỗi cửa sổ, lấy mức lớn nhất trong bước đầu tiên trúng.
  if (maxStop > 0 && !p.hitWindowStopped) {
    p.hitWindowStopped = true;
    if (maxStop > p.hitstopTicks) p.hitstopTicks = maxStop;
  }
}

/** Lướt xuyên qua quái thì đánh dấu nó (mỗi con một lần mỗi lần lướt). */
function markOnDash(world: World, p: PlayerEntity): void {
  world.queryNear(p.x, p.z, p.radius, near);
  near.sort(byNumber);
  for (const id of near) {
    if (p.hitIds.includes(id)) continue;
    const e = world.getEntity(id);
    if (!e || e.kind !== "enemy" || e.state === "spawn") continue;
    const dx = e.x - p.x;
    const dz = e.z - p.z;
    const r = e.radius + p.radius;
    if (dx * dx + dz * dz > r * r) continue;
    p.hitIds.push(id);
    e.markTicks = Math.max(1, secondsToTicks(COMBAT.markDurationSec));
    world.emit({ type: "mark", tick: world.tick, targetId: e.id, sourceId: p.id });
  }
}

/** Cuối bước: tăng actionTick, hoặc tiêu một tick dừng hình. */
export function advancePlayer(p: PlayerEntity): void {
  if (p.hitstopTicks > 0) {
    p.hitstopTicks--;
    return;
  }
  if (p.action !== "none" && p.action !== "dead") p.actionTick++;
}

function byNumber(a: number, b: number): number {
  return a - b;
}
