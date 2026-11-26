import type { DirectorState } from "../director/director";
import type { Hazard } from "../run/hazards";
import type { RunState } from "../run/runState";
import type { EnemyEntity, Entity, InterpKeys, PlayerEntity, ProjectileEntity } from "./entity";
import { World } from "./world";
import type { Cheats, WorldOptions } from "./world";

/**
 * v3: thêm run, hazards, nextHazardId, arenaHalfSize. v4: PlayerEntity.look (đồ đang mặc, để trình bày).
 * v5: hồi máu tự nhiên (PlayerEntity.rallyHp, rallyHoldTicks, regenDelayTicks, regenAcc, calmLeft).
 */
export const SNAPSHOT_VERSION = 5;

type Stripped<T> = Omit<T, InterpKeys>;

/** Thực thể dạng object thuần, đã bỏ các trường chỉ dùng cho nội suy. */
export type EntitySnapshot = Stripped<PlayerEntity> | Stripped<EnemyEntity> | Stripped<ProjectileEntity>;

/**
 * Trạng thái world dạng object thuần, chuyển JSON hoặc structuredClone được.
 * Cấu hình tĩnh (cỡ lưới, danh sách đợt của sân thử) không nằm trong đây mà truyền lại khi khôi phục.
 * Trong lượt chơi, cấu hình phòng được run sinh lại từ run.roomVariant nên không cần truyền.
 */
export interface WorldSnapshot {
  version: number;
  tick: number;
  nextId: number;
  rngState: number;
  entities: EntitySnapshot[];
  director: DirectorState;
  cheats: Cheats;
  /** Trạng thái lượt chơi (phase "idle" ở sân thử). */
  run: RunState;
  hazards: Hazard[];
  nextHazardId: number;
  arenaHalfSize: number;
}

/**
 * Chép sâu giá trị thuần (số, chuỗi, mảng, object lồng như PlayerMods với mảng orbs), để snapshot
 * và world không dùng chung tham chiếu nào.
 */
function deepCopy<T>(v: T): T {
  if (Array.isArray(v)) return v.map(deepCopy) as T;
  if (v !== null && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const k in v) out[k] = deepCopy((v as Record<string, unknown>)[k]);
    return out as T;
  }
  return v;
}

function stripEntity(e: Entity): EntitySnapshot {
  const { prevX: _px, prevZ: _pz, prevFx: _pfx, prevFz: _pfz, ...rest } = e;
  return deepCopy(rest);
}

function copyRunState(s: RunState): RunState {
  return JSON.parse(JSON.stringify(s)) as RunState;
}

export function snapshotWorld(world: World): WorldSnapshot {
  const entities: EntitySnapshot[] = [];
  for (const e of world.entities()) entities.push(stripEntity(e));
  return {
    version: SNAPSHOT_VERSION,
    tick: world.tick,
    nextId: world.peekNextId(),
    rngState: world.rng.getState(),
    entities,
    director: world.director.getState(),
    cheats: { ...world.cheats },
    run: copyRunState(world.run.getState()),
    hazards: world.hazards.map((h) => ({ ...h })),
    nextHazardId: world.nextHazardId,
    arenaHalfSize: world.arenaHalfSize,
  };
}

/** Ghi trạng thái snapshot vào một world có sẵn. Không phát sự kiện. */
export function applySnapshot(world: World, snap: WorldSnapshot): void {
  if (snap.version !== SNAPSHOT_VERSION) {
    throw new Error(`Snapshot phiên bản ${snap.version}, cần ${SNAPSHOT_VERSION}`);
  }
  const entities = snap.entities.map(
    (s) => deepCopy({ ...s, prevX: s.x, prevZ: s.z, prevFx: s.fx, prevFz: s.fz }) as Entity,
  );
  world.replaceState(snap.tick, snap.nextId, snap.rngState, entities);
  world.arenaHalfSize = snap.arenaHalfSize;
  world.hazards = snap.hazards.map((h) => ({ ...h }));
  world.nextHazardId = snap.nextHazardId;
  world.director.setState(snap.director);
  Object.assign(world.cheats, snap.cheats);
  // Sau director: run dựng lại cấu hình phòng cho director (setArena) mà không đụng tiến trình đợt.
  world.run.setState(copyRunState(snap.run));
}

export function restoreWorld(snap: WorldSnapshot, options: WorldOptions): World {
  const world = new World(options);
  applySnapshot(world, snap);
  return world;
}
