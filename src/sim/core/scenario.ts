import type { ArenaConfig } from "../../data/arenas";
import type { HeroLook } from "../../data/gearLook";
import type { MetaBonus } from "../../data/metaStats";
import type { StageConfig } from "../../data/stages";
import { clearHazards } from "../run/hazards";
import type { PlayerId } from "./input";
import type { World, WorldOptions } from "./world";

export interface PlayerSlot {
  playerId: PlayerId;
  heroId: string;
  /** Thưởng ngoài trận mang vào lượt chơi (chỉ dùng với setupRun). */
  bonus?: MetaBonus | null;
  /** Đồ đang mặc, chỉ để trình bày (PlayerEntity.look). */
  look?: HeroLook | null;
}

export function worldOptionsFor(arena: ArenaConfig, seed: number): WorldOptions {
  return { seed, arenaHalfSize: arena.halfSize, gridCellSize: arena.gridCellSize, arena };
}

function spawnPlayers(world: World, players: ReadonlyArray<PlayerSlot>): void {
  players.forEach((p, i) => {
    const e = world.spawnPlayer(p.playerId, p.heroId, (i - (players.length - 1) / 2) * 1.5, 0);
    if (p.look) e.look = { ...p.look };
  });
}

/**
 * Dựng sân thử chiến đấu Phase 1: người chơi xếp quanh tâm, director chờ firstWaveDelaySec
 * rồi tung đợt quái đầu. Quái sinh theo world.rng nên cùng seed, cùng lệnh thì cùng diễn biến.
 */
export function setupTrial(world: World, arena: ArenaConfig, players: ReadonlyArray<PlayerSlot>): void {
  spawnPlayers(world, players);
  world.director.reset(arena);
}

/**
 * Dựng lại sân thử: hủy mọi thực thể (có phát despawn reason "removed"), đặt lại director,
 * sinh lại người chơi. Cheats giữ nguyên.
 */
export function restartTrial(world: World, arena: ArenaConfig, players: ReadonlyArray<PlayerSlot>): void {
  const ids: number[] = [];
  for (const e of world.entities()) ids.push(e.id);
  for (const id of ids) world.despawn(id, "removed");
  setupTrial(world, arena, players);
}

/**
 * Sân thử cũ của Phase 0: người chơi xếp quanh tâm, quái (enemyArchetype) rải ngẫu nhiên bằng RNG
 * của world, ngoài vùng an toàn quanh tâm. Không có đợt quái.
 */
export function setupSandbox(world: World, arena: ArenaConfig, players: ReadonlyArray<PlayerSlot>): void {
  spawnPlayers(world, players);

  const margin = 2;
  const lim = arena.halfSize - margin;
  const safe2 = arena.spawnSafeRadius * arena.spawnSafeRadius;
  for (let i = 0; i < arena.enemyCount; i++) {
    let x = 0;
    let z = 0;
    // Thử tối đa 32 lần cho mỗi con, hết lượt thì đặt ở mép sân.
    let placed = false;
    for (let attempt = 0; attempt < 32 && !placed; attempt++) {
      x = world.rng.range(-lim, lim);
      z = world.rng.range(-lim, lim);
      placed = x * x + z * z >= safe2;
    }
    if (!placed) {
      x = lim;
      z = lim;
    }
    world.spawnEnemy(arena.enemyArchetype, x, z);
  }
}

/** World cho một lượt chơi: cỡ sân lấy theo phòng đầu, các phòng sau do run tự đổi. */
export function worldOptionsForStage(stage: StageConfig, seed: number): WorldOptions {
  return { seed, arenaHalfSize: stage.rooms[0]?.halfSize ?? 16, gridCellSize: 2 };
}

/** Bắt đầu lượt chơi trên world đang trống. */
export function setupRun(world: World, stage: StageConfig, players: ReadonlyArray<PlayerSlot>): void {
  world.run.start(stage, players);
}

/** Chơi lại stage từ đầu: hủy mọi thực thể (despawn reason "removed"), gỡ bẫy, bắt đầu lượt mới. */
export function restartRun(world: World, stage: StageConfig, players: ReadonlyArray<PlayerSlot>): void {
  const ids: number[] = [];
  for (const e of world.entities()) ids.push(e.id);
  for (const id of ids) world.despawn(id, "removed");
  clearHazards(world);
  setupRun(world, stage, players);
}
