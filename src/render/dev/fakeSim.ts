// Sim giả cho các trang thử của render: giữ danh sách thực thể, không có luật chơi. Không dùng trong game.
import type { SimView } from "../../game/context";
import type { EnemyEntity, Entity, EntityBase, EntityId, PlayerEntity } from "../../sim/core/entity";
import type { PlayerId } from "../../sim/core/input";
import { createRunState, type RunState } from "../../sim/run/runState";

export class FakeSim implements SimView {
  tick = 0;
  arenaHalfSize = 13;
  readonly run: { state: RunState } = { state: createRunState() };
  private readonly map = new Map<EntityId, Entity>();
  private nextId = 1;

  getEntity(id: EntityId): Entity | undefined {
    return this.map.get(id);
  }
  entities(): Iterable<Entity> {
    return this.map.values();
  }
  getPlayerEntity(playerId: PlayerId): PlayerEntity | undefined {
    for (const e of this.map.values()) if (e.kind === "player" && e.playerId === playerId) return e;
    return undefined;
  }
  remove(id: EntityId): void {
    this.map.delete(id);
  }
  private base(x: number, z: number): Omit<EntityBase, "kind"> {
    return { id: this.nextId++, team: "heroes", x, z, vx: 0, vz: 0, fx: 0, fz: 1, radius: 0.45, prevX: x, prevZ: z, prevFx: 0, prevFz: 1 };
  }
  addPlayer(x: number, z: number): PlayerEntity {
    const p = {
      ...this.base(x, z), kind: "player", playerId: 0, heroId: "hero", hp: 100, maxHp: 100, mass: 1, moveSpeed: 6,
      buttons: 0, prevButtons: 0, aimX: 0, aimZ: 1, action: "none", moveId: "", actionTick: 0, actionSeq: 0,
      dashCharges: 2, dashRechargeTicks: 0, cooldowns: [0, 0, 0], gauge: 0, eclipseTicks: 0, combo: 0, comboTicks: 0,
      invulnTicks: 0, hitstopTicks: 0, actionSpeed: 1, orbAngle: 0,
    } as unknown as PlayerEntity;
    this.map.set(p.id, p);
    return p;
  }
  addEnemy(x: number, z: number, archetype: string, radius: number): EnemyEntity {
    const e = {
      ...this.base(x, z), kind: "enemy", team: "monsters", archetype, radius, hp: 50, maxHp: 50, mass: 1, moveSpeed: 3,
      state: "idle", stateTick: 0, stateSeq: 0, attackId: "", markTicks: 0, armor: 0, maxArmor: 0, hitstopTicks: 0,
      fx: 0, fz: -1, prevFx: 0, prevFz: -1, slowTicks: 0, slowAmount: 0, poisonTicks: 0, bossPhase: archetype === "boss" ? 1 : 0,
    } as unknown as EnemyEntity;
    this.map.set(e.id, e);
    return e;
  }
}
