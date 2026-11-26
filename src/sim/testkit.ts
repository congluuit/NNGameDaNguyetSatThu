/*
 * Hàm dựng sẵn cho test của sim (không import vitest để file này vẫn thuần sim).
 */
import { TRIAL_ARENA } from "../data/arenas";
import type { ArenaConfig } from "../data/arenas";
import { DEFAULT_HERO } from "../data/heroes";
import { COMBAT } from "../data/moves";
import type { EnemyEntity, Entity, PlayerEntity } from "./core/entity";
import type { SimEvent } from "./core/events";
import { Button } from "./core/input";
import type { InputCommand } from "./core/input";
import { setupRun, worldOptionsFor, worldOptionsForStage } from "./core/scenario";
import { STAGE_1_1 } from "../data/stages";
import type { StageConfig } from "../data/stages";
import { World } from "./core/world";
import type { CommandFrame } from "./core/world";
import { setEnemyState } from "./enemy/enemyState";

export function makeWorld(seed = 1, arena: ArenaConfig = TRIAL_ARENA): World {
  return new World(worldOptionsFor(arena, seed));
}

export function addPlayer(w: World, x = 0, z = 0): PlayerEntity {
  return w.spawnPlayer(0, DEFAULT_HERO, x, z);
}

/** Sinh quái và cho qua pha sinh ra ngay, hướng nhìn (fx, fz). */
export function addEnemy(w: World, archetype: string, x: number, z: number, fx = 0, fz = -1): EnemyEntity {
  const e = w.spawnEnemy(archetype, x, z);
  setEnemyState(e, "idle");
  e.fx = e.prevFx = fx;
  e.fz = e.prevFz = fz;
  return e;
}

export function frame(c: Partial<InputCommand> = {}): CommandFrame {
  return new Map([[0, { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, buttons: 0, ...c }]]);
}

/** Chạy n bước với cùng một lệnh, trả về mọi sự kiện. */
export function run(w: World, n: number, f: CommandFrame = frame()): SimEvent[] {
  const out: SimEvent[] = [];
  for (let i = 0; i < n; i++) {
    w.step(f);
    for (const e of w.drainEvents()) out.push(e);
  }
  return out;
}

export function ofType<T extends SimEvent["type"]>(events: SimEvent[], type: T): Extract<SimEvent, { type: T }>[] {
  return events.filter((e): e is Extract<SimEvent, { type: T }> => e.type === type);
}

/** Tìm trường số không hữu hạn (NaN, Infinity) trong thực thể, trả về tên trường đầu tiên. */
export function findNonFinite(e: Entity): string | null {
  for (const [k, v] of Object.entries(e)) {
    if (typeof v === "number" && !Number.isFinite(v)) return k;
    if (Array.isArray(v)) for (const x of v) if (typeof x === "number" && !Number.isFinite(x)) return k;
  }
  return null;
}

// ---------------------------------------------------------------- lượt chơi (Phase 2)

/** World đang ở phòng 0 của một lượt chơi, một người chơi (playerId 0). */
export function makeRunWorld(seed = 1, stage: StageConfig = STAGE_1_1, playerCount = 1): World {
  const w = new World(worldOptionsForStage(stage, seed));
  const slots = Array.from({ length: playerCount }, (_, i) => ({ playerId: i, heroId: DEFAULT_HERO }));
  setupRun(w, stage, slots);
  return w;
}

/**
 * Bot cho cả lượt chơi (người chơi 0): đánh như botCommand khi đang đánh, chọn lựa chọn đầu tiên khi có bảng
 * phần thưởng, chạy thẳng tới cửa khi cửa mở.
 */
export function runBotCommand(w: World, out: InputCommand): InputCommand {
  const s = w.run.state;
  out.choice = 0;
  if (s.phase === "fighting" || s.phase === "idle") return botCommand(w, out);
  out.moveX = 0;
  out.moveZ = 0;
  out.aimX = 0;
  out.aimZ = 0;
  out.buttons = 0;
  if (s.phase === "reward") {
    if (s.players[0]?.offer) out.choice = 1;
    return out;
  }
  const p = w.getPlayerEntity(0);
  if (s.phase === "door" && p && p.action !== "dead") {
    const dx = s.doorX - p.x;
    const dz = s.doorZ - p.z;
    const l = Math.sqrt(dx * dx + dz * dz);
    if (l > 1e-6) {
      out.moveX = dx / l;
      out.moveZ = dz / l;
    }
  }
  return out;
}

/**
 * Qua phòng hiện tại thật nhanh (công cụ thử): skipRoom, chờ bảng phần thưởng, mọi người chơi chọn `choice`,
 * dịch người chơi 0 tới cửa, bước tới khi vào phòng kế. Phòng cuối thì dừng ở victory.
 * Trả về mọi sự kiện đã phát.
 */
export function passRoom(w: World, choice = 1, maxTicks = 600): SimEvent[] {
  const out: SimEvent[] = [];
  const start = w.run.state.roomIndex;
  w.run.skipRoom();
  const cmds = new Map<number, InputCommand>();
  for (const pid of Object.keys(w.run.state.players).map(Number)) {
    cmds.set(pid, { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, buttons: 0, choice });
  }
  for (let i = 0; i < maxTicks; i++) {
    const s = w.run.state;
    if (s.phase === "victory" || s.phase === "defeat") break;
    if (s.phase === "fighting" && s.roomIndex !== start) break;
    if (s.phase === "door") {
      const p = w.getPlayerEntity(0);
      if (p) {
        p.x = s.doorX;
        p.z = s.doorZ;
      }
    }
    w.step(cmds);
    for (const e of w.drainEvents()) out.push(e);
  }
  return out;
}

/**
 * Bot đơn giản: chạy tới quái gần nhất, giữ nút đánh, thỉnh thoảng bấm skill, đầy thanh thì bật chiêu cuối.
 * Dùng chung cho test đợt quái và test tất định.
 */
export function botCommand(w: World, out: InputCommand): InputCommand {
  out.moveX = 0;
  out.moveZ = 0;
  out.aimX = 0;
  out.aimZ = 0;
  out.buttons = 0;
  const p = w.getPlayerEntity(0);
  if (!p || p.action === "dead") return out;
  let best = Infinity;
  let tx = 0;
  let tz = 0;
  for (const e of w.entities()) {
    if (e.kind !== "enemy" || e.state === "spawn") continue;
    const d = (e.x - p.x) ** 2 + (e.z - p.z) ** 2;
    if (d < best) {
      best = d;
      tx = e.x - p.x;
      tz = e.z - p.z;
    }
  }
  if (best === Infinity) return out;
  const d = Math.sqrt(best);
  out.aimX = tx / d;
  out.aimZ = tz / d;
  if (d > 2) {
    out.moveX = out.aimX;
    out.moveZ = out.aimZ;
  }
  out.buttons = Button.Attack;
  const t = w.tick;
  if (t % 90 === 0) out.buttons |= Button.Skill3;
  else if (t % 47 === 0) out.buttons |= Button.Skill1;
  else if (t % 131 === 0) out.buttons |= Button.Skill2;
  else if (t % 173 === 0) out.buttons |= Button.Dash;
  else if (p.gauge >= COMBAT.gaugeMax && t % 2 === 0) out.buttons |= Button.Ultimate;
  return out;
}
