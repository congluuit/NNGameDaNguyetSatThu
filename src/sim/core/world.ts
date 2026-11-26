import type { ArenaConfig } from "../../data/arenas";
import { getEnemyStats } from "../../data/enemies";
import { getHeroStats } from "../../data/heroes";
import { defaultMods } from "../../data/rewards";
import { COMBAT } from "../../data/moves";
import { updateOrbs } from "../combat/orbs";
import { updateProjectile } from "../combat/projectiles";
import { updateEnemyStatus } from "../combat/status";
import { Director } from "../director/director";
import { advanceEnemy, updateEnemyCombat, updateEnemyPre } from "../enemy/enemySystem";
import { advancePlayer, updatePlayerCombat, updatePlayerPre } from "../player/playerSystem";
import { updateHazards } from "../run/hazards";
import type { Hazard } from "../run/hazards";
import { updateRecovery } from "../run/recovery";
import { RunDirector } from "../run/run";
import { separateCircles } from "./collision";
import { SIM_DT } from "./constants";
import type {
  BodyEntity,
  EnemyEntity,
  Entity,
  EntityId,
  PlayerEntity,
  ProjectileEntity,
  Team,
} from "./entity";
import { isBody } from "./entity";
import type { DespawnReason, SimEvent } from "./events";
import type { InputCommand, PlayerId } from "./input";
import { Rng } from "./rng";
import { SpatialGrid } from "./spatialGrid";

export interface WorldOptions {
  seed: number;
  /** Nửa cạnh sân vuông. Thân bị kẹp trong sân, đạn ra ngoài thì biến mất. */
  arenaHalfSize: number;
  gridCellSize: number;
  /** Cấu hình sân cho director (đợt quái). Không có thì director đứng yên. */
  arena?: ArenaConfig;
}

export interface ProjectileSpawn {
  ownerId: EntityId;
  team: Team;
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  ttlTicks: number;
  /** Khóa trong PROJECTILES. Bỏ trống thì đạn không gây sát thương (chỉ bay). */
  projType?: string;
}

/** Công cụ thử. Bảng debug sửa trực tiếp các cờ này. */
export interface Cheats {
  /** Người chơi không mất máu, không bị khựng. */
  godMode: boolean;
  /** Skill và lướt không tốn hồi chiêu. */
  noCooldown: boolean;
  /** Thanh Huyết Nguyệt luôn đầy. */
  infiniteGauge: boolean;
}

/** Lệnh của các người chơi cho một bước. Thiếu lệnh thì coi như đứng yên. */
export type CommandFrame = ReadonlyMap<PlayerId, InputCommand>;

const NO_COMMANDS: CommandFrame = new Map();

/**
 * Trạng thái mô phỏng. Thuần TypeScript, không biết đến Babylon hay DOM.
 * Thực thể lưu theo thứ tự id tăng dần (Map giữ thứ tự chèn), mọi vòng lặp
 * đi theo thứ tự đó nên kết quả xác định.
 *
 * Thứ tự một bước:
 *   1. Người chơi: đọc lệnh, máy trạng thái hành động, đặt vận tốc.
 *   2. Quái: AI, máy trạng thái đòn, đặt vận tốc.
 *   3. Di chuyển (bỏ qua thực thể đang dừng hình), đẩy thân, kẹp trong sân.
 *   4. Chiến đấu: cửa sổ trúng của người chơi, đòn của quái, đạn.
 *   5. Tăng tick hành động, trạng thái (hoặc giảm dừng hình).
 *   6. Bẫy (hazards), director (đợt quái), run (chuỗi phòng, phần thưởng).
 */
export class World {
  readonly rng: Rng;
  /** Nửa cạnh sân hiện tại. Lượt chơi đổi số này mỗi khi vào phòng mới. */
  arenaHalfSize: number;
  /** Lượt chơi (chuỗi phòng, phần thưởng). state.phase = "idle" khi chạy sân thử. */
  readonly run: RunDirector;
  /** Bẫy đang chờ nổ (src/sim/run/hazards.ts). Object thuần, có trong snapshot. */
  hazards: Hazard[] = [];
  /** Id kế tiếp cho bẫy. */
  nextHazardId = 1;
  readonly cheats: Cheats = { godMode: false, noCooldown: false, infiniteGauge: false };
  readonly director: Director;
  /** Số attack token đang bị giữ, tính lại đầu mỗi bước. */
  tokensInUse = 0;
  private _tick = 0;
  private nextId = 1;
  private readonly entityMap = new Map<EntityId, Entity>();
  private readonly playerIndex = new Map<PlayerId, EntityId>();
  private pendingEvents: SimEvent[] = [];
  private readonly grid: SpatialGrid;
  private gridDirty = true;
  private readonly scratchIds: EntityId[] = [];
  private readonly stepList: Entity[] = [];

  constructor(options: WorldOptions) {
    this.rng = new Rng(options.seed);
    this.arenaHalfSize = options.arenaHalfSize;
    this.grid = new SpatialGrid(options.gridCellSize);
    this.director = new Director(this, options.arena ?? null);
    this.run = new RunDirector(this);
  }

  /** Số bước đã chạy xong. Sự kiện phát ra trong bước thứ n mang tick = n. */
  get tick(): number {
    return this._tick;
  }

  get entityCount(): number {
    return this.entityMap.size;
  }

  entities(): IterableIterator<Entity> {
    return this.entityMap.values();
  }

  getEntity(id: EntityId): Entity | undefined {
    return this.entityMap.get(id);
  }

  getPlayerEntity(playerId: PlayerId): PlayerEntity | undefined {
    const id = this.playerIndex.get(playerId);
    const e = id === undefined ? undefined : this.entityMap.get(id);
    return e && e.kind === "player" ? e : undefined;
  }

  /** Thực thể còn sống trong world (chưa bị despawn). */
  isLive(e: Entity): boolean {
    return this.entityMap.get(e.id) === e;
  }

  /** Người chơi còn sống gần (x, z) nhất. Hòa thì lấy id nhỏ hơn. */
  nearestAlivePlayer(x: number, z: number): PlayerEntity | undefined {
    let best: PlayerEntity | undefined;
    let bestD2 = Infinity;
    for (const id of this.playerIndex.values()) {
      const p = this.entityMap.get(id);
      if (!p || p.kind !== "player" || p.action === "dead") continue;
      const dx = p.x - x;
      const dz = p.z - z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = p;
      }
    }
    return best;
  }

  // ---------------------------------------------------------------- tạo, hủy

  spawnPlayer(playerId: PlayerId, heroId: string, x: number, z: number): PlayerEntity {
    if (this.playerIndex.has(playerId)) throw new Error(`Người chơi ${playerId} đã có thực thể`);
    const s = getHeroStats(heroId);
    const e: PlayerEntity = {
      ...this.baseFields(x, z, s.radius),
      kind: "player",
      team: "heroes",
      playerId,
      heroId,
      look: {},
      hp: s.maxHp,
      maxHp: s.maxHp,
      mass: s.mass,
      moveSpeed: s.moveSpeed,
      buttons: 0,
      prevButtons: 0,
      aimX: 0,
      aimZ: 1,
      action: "none",
      moveId: "",
      actionTick: 0,
      actionSeq: 0,
      dashCharges: COMBAT.dashCharges,
      dashRechargeTicks: 0,
      cooldowns: [0, 0, 0],
      gauge: 0,
      eclipseTicks: 0,
      combo: 0,
      comboTicks: 0,
      invulnTicks: 0,
      hitstopTicks: 0,
      actionSpeed: 1,
      chainNext: "atk1",
      chainTicks: 0,
      bufferButton: 0,
      bufferTicks: 0,
      lungeDist: 0,
      hitWindow: -1,
      hitWindowStopped: false,
      hitIds: [],
      projFired: false,
      pursuitLeft: 0,
      pursuitVisited: [],
      kbX: 0,
      kbZ: 0,
      mods: defaultMods(),
      orbAngle: 0,
      reviveTicks: 0,
      rallyHp: 0,
      rallyHoldTicks: 0,
      regenDelayTicks: 0,
      regenAcc: 0,
      calmLeft: 0,
    };
    this.addEntity(e);
    this.playerIndex.set(playerId, e.id);
    return e;
  }

  /** Sinh quái. wave là đợt sinh ra nó (-1 là sinh tay, director không đếm). */
  spawnEnemy(archetype: string, x: number, z: number, wave = -1): EnemyEntity {
    const s = getEnemyStats(archetype);
    // Máu nhân hệ số của phòng hiện tại (độ khó tăng dần, traits). Sân thử thì hệ số là 1.
    const hp = Math.max(1, Math.round(s.maxHp * this.run.state.enemyHpMul));
    const e: EnemyEntity = {
      ...this.baseFields(x, z, s.radius),
      kind: "enemy",
      team: "monsters",
      archetype,
      hp,
      maxHp: hp,
      mass: s.mass,
      moveSpeed: s.moveSpeed,
      state: "spawn",
      stateTick: 0,
      stateSeq: 0,
      attackId: "",
      markTicks: 0,
      armor: s.armor,
      maxArmor: s.armor,
      hitstopTicks: 0,
      wave,
      targetId: 0,
      stateDuration: 0,
      attackCd: 0,
      hasToken: false,
      tokenTicks: 0,
      armorRegenTicks: 0,
      orbitSign: 1,
      hitIds: [],
      kbX: 0,
      kbZ: 0,
      slowTicks: 0,
      slowAmount: 0,
      poisonTicks: 0,
      poisonDps: 0,
      poisonSourceId: 0,
      poisonAcc: 0,
      orbCdTicks: 0,
      bossPhase: 0,
      aiCounter: 0,
      lockX: 0,
      lockZ: 0,
      lockOn: false,
      chainLeft: 0,
    };
    e.orbitSign = e.id % 2 === 0 ? 1 : -1;
    // Quái mới sinh nhìn về phía tâm sân, hoặc về -Z nếu đứng ngay tâm.
    const l = Math.sqrt(x * x + z * z);
    if (l > 1e-6) {
      e.fx = e.prevFx = -x / l;
      e.fz = e.prevFz = -z / l;
    } else {
      e.fz = e.prevFz = -1;
    }
    this.addEntity(e);
    return e;
  }

  spawnProjectile(p: ProjectileSpawn): ProjectileEntity {
    const e: ProjectileEntity = {
      ...this.baseFields(p.x, p.z, p.radius),
      kind: "projectile",
      team: p.team,
      ownerId: p.ownerId,
      vx: p.vx,
      vz: p.vz,
      ttl: p.ttlTicks,
      projType: p.projType ?? "",
      hitIds: [],
    };
    const speed2 = p.vx * p.vx + p.vz * p.vz;
    if (speed2 > 1e-12) {
      const inv = 1 / Math.sqrt(speed2);
      e.fx = e.prevFx = p.vx * inv;
      e.fz = e.prevFz = p.vz * inv;
    }
    this.addEntity(e);
    return e;
  }

  despawn(id: EntityId, reason: DespawnReason = "removed"): boolean {
    const e = this.entityMap.get(id);
    if (!e) return false;
    this.entityMap.delete(id);
    if (e.kind === "player") this.playerIndex.delete(e.playerId);
    this.gridDirty = true;
    this.emit({ type: "despawn", tick: this._tick, id, reason });
    return true;
  }

  // ---------------------------------------------------------------- bước sim

  /** Chạy đúng một bước cố định với lệnh của các người chơi. */
  step(commands: CommandFrame = NO_COMMANDS): void {
    this._tick++;
    // Duyệt trên bản sao (mảng dùng lại) vì trong bước có thể sinh, hủy thực thể.
    const list = this.stepList;
    list.length = 0;
    let tokens = 0;
    for (const e of this.entityMap.values()) {
      list.push(e);
      e.prevX = e.x;
      e.prevZ = e.z;
      e.prevFx = e.fx;
      e.prevFz = e.fz;
      if (e.kind === "enemy" && e.hasToken) tokens++;
    }
    this.tokensInUse = tokens;

    for (const e of list) {
      if (e.kind === "player") updatePlayerPre(this, e, commands.get(e.playerId));
    }
    for (const e of list) {
      if (e.kind !== "enemy" || !this.isLive(e)) continue;
      updateEnemyStatus(this, e);
      if (this.isLive(e)) updateEnemyPre(this, e);
    }

    this.integrate(list);
    this.rebuildGrid();
    this.resolveBodies();
    this.clampBodies(list);
    this.gridDirty = true;

    for (const e of list) {
      if (!this.isLive(e)) continue;
      if (e.kind === "player") updatePlayerCombat(this, e);
      else if (e.kind === "enemy") updateEnemyCombat(this, e);
    }
    for (const e of list) {
      if (e.kind === "projectile" && this.isLive(e)) updateProjectile(this, e);
    }
    for (const e of list) {
      if (e.kind === "player" && this.isLive(e) && e.action !== "dead") updateOrbs(this, e);
    }
    updateHazards(this);
    for (const e of list) {
      if (!this.isLive(e)) continue;
      if (e.kind === "player") advancePlayer(e);
      else if (e.kind === "enemy") advanceEnemy(e);
    }
    for (const e of list) {
      if (e.kind === "player" && this.isLive(e)) updateRecovery(this, e);
    }

    this.director.update();
    this.run.update(commands);
    this.gridDirty = true;
    list.length = 0;
  }

  /** Lấy và xóa các sự kiện đã phát từ lần lấy trước. */
  drainEvents(): SimEvent[] {
    const out = this.pendingEvents;
    this.pendingEvents = [];
    return out;
  }

  /** Phát một sự kiện (dùng bởi các hệ trong sim). */
  emit(event: SimEvent): void {
    this.pendingEvents.push(event);
  }

  /** Id các thực thể có thể nằm trong hình tròn (pha thô, người gọi tự lọc khoảng cách). */
  queryNear(x: number, z: number, radius: number, out: EntityId[] = []): EntityId[] {
    if (this.gridDirty) this.rebuildGrid();
    return this.grid.queryCircle(x, z, radius, out);
  }

  /** Kẹp một điểm vào trong sân, chừa lề margin. Ghi vào out. */
  clampToArena(x: number, z: number, margin: number, out: { x: number; z: number }): void {
    const lim = this.arenaHalfSize - margin;
    out.x = x < -lim ? -lim : x > lim ? lim : x;
    out.z = z < -lim ? -lim : z > lim ? lim : z;
  }

  /**
   * Thay toàn bộ trạng thái thực thể, dùng khi khôi phục snapshot. Không phát sự kiện spawn,
   * bên hiển thị tự dựng lại từ danh sách thực thể nếu cần. Director, cheats nạp riêng.
   */
  replaceState(tick: number, nextId: number, rngState: number, entities: readonly Entity[]): void {
    this._tick = tick;
    this.nextId = nextId;
    this.rng.setState(rngState);
    this.entityMap.clear();
    this.playerIndex.clear();
    this.pendingEvents = [];
    for (const e of entities) {
      this.entityMap.set(e.id, e);
      if (e.kind === "player") this.playerIndex.set(e.playerId, e.id);
    }
    this.gridDirty = true;
  }

  /** Giá trị id kế tiếp, cho snapshot. */
  peekNextId(): number {
    return this.nextId;
  }

  // ---------------------------------------------------------------- nội bộ

  private baseFields(x: number, z: number, radius: number) {
    return {
      id: this.nextId++,
      x,
      z,
      vx: 0,
      vz: 0,
      fx: 0,
      fz: 1,
      radius,
      prevX: x,
      prevZ: z,
      prevFx: 0,
      prevFz: 1,
    };
  }

  private addEntity(e: Entity): void {
    this.entityMap.set(e.id, e);
    this.gridDirty = true;
    this.emit({ type: "spawn", tick: this._tick, id: e.id, kind: e.kind, x: e.x, z: e.z });
  }

  /** Cộng vận tốc (và vận tốc đẩy lùi) vào vị trí. Thực thể đang dừng hình đứng yên. */
  private integrate(list: readonly Entity[]): void {
    const dt = SIM_DT;
    const friction = COMBAT.knockbackFriction * dt;
    for (const e of list) {
      if (!this.isLive(e)) continue;
      if (e.kind === "projectile") {
        e.x += e.vx * dt;
        e.z += e.vz * dt;
        continue;
      }
      if (e.hitstopTicks > 0) continue;
      e.x += (e.vx + e.kbX) * dt;
      e.z += (e.vz + e.kbZ) * dt;
      decayKnockback(e, friction);
    }
  }

  private rebuildGrid(): void {
    this.grid.clear();
    for (const e of this.entityMap.values()) this.grid.insert(e.id, e.x, e.z, e.radius);
    this.gridDirty = false;
  }

  /**
   * Một lượt đẩy các thân chồng lấn. Mỗi cặp xử lý một lần (id nhỏ hơn đứng trước).
   * Người chơi đang lướt đi xuyên quái nên bỏ qua cặp đó.
   */
  private resolveBodies(): void {
    const near = this.scratchIds;
    for (const a of this.entityMap.values()) {
      if (!isBody(a)) continue;
      this.grid.queryCircle(a.x, a.z, a.radius, near);
      for (const id of near) {
        if (id <= a.id) continue;
        const b = this.entityMap.get(id);
        if (!b || !isBody(b)) continue;
        if (passesThrough(a, b)) continue;
        separateCircles(a, b);
      }
    }
  }

  private clampBodies(list: readonly Entity[]): void {
    const h = this.arenaHalfSize;
    for (const e of list) {
      if (e.kind === "projectile" || !this.isLive(e)) continue;
      const lim = h - e.radius;
      if (e.x < -lim) e.x = -lim;
      else if (e.x > lim) e.x = lim;
      if (e.z < -lim) e.z = -lim;
      else if (e.z > lim) e.z = lim;
    }
  }
}

function decayKnockback(e: BodyEntity, friction: number): void {
  if (e.kbX === 0 && e.kbZ === 0) return;
  const sp = Math.sqrt(e.kbX * e.kbX + e.kbZ * e.kbZ);
  if (sp <= friction) {
    e.kbX = 0;
    e.kbZ = 0;
    return;
  }
  const k = (sp - friction) / sp;
  e.kbX *= k;
  e.kbZ *= k;
}

function passesThrough(a: BodyEntity, b: BodyEntity): boolean {
  if (a.kind === "player" && a.action === "dash" && b.kind === "enemy") return true;
  if (b.kind === "player" && b.action === "dash" && a.kind === "enemy") return true;
  return false;
}
