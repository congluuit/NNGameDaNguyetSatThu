// Thế giới giả cho trang thử VFX (sandbox/fxdemo.html): scene Babylon tối giản, sim giả thỏa SimView,
// view giả thỏa ViewApi (có rung camera). Không dùng trong game.
// Thực thể giả chỉ điền các trường vfx, audio đọc; trường riêng của sim để trống.
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Engine } from "@babylonjs/core/Engines/engine";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Viewport } from "@babylonjs/core/Maths/math.viewport";
import { CreateCapsule } from "@babylonjs/core/Meshes/Builders/capsuleBuilder";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import { CreateLineSystem } from "@babylonjs/core/Meshes/Builders/linesBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Scene } from "@babylonjs/core/scene";
import type { SimView, ViewApi } from "../game/context";
import type { Entity, EntityBase, EntityId, EnemyEntity, PlayerEntity, ProjectileEntity } from "../sim/core/entity";
import type { PlayerId } from "../sim/core/input";
import { createRunState } from "../sim/run/runState";
import { REWARD_TUNING, defaultMods } from "../data/rewards";

export class DemoSim implements SimView {
  tick = 0;
  arenaHalfSize = 10;
  readonly run = { state: createRunState() };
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
    return {
      id: this.nextId++, team: "heroes", x, z, vx: 0, vz: 0, fx: 0, fz: 1, radius: 0.45,
      prevX: x, prevZ: z, prevFx: 0, prevFz: 1,
    };
  }

  addPlayer(x: number, z: number): PlayerEntity {
    const p = {
      ...this.base(x, z), kind: "player", playerId: 0, heroId: "hero", hp: 100, maxHp: 100, mass: 1, moveSpeed: 6,
      buttons: 0, prevButtons: 0, aimX: 0, aimZ: 1, action: "none", moveId: "", actionTick: 0, actionSeq: 0,
      dashCharges: 2, dashRechargeTicks: 0, cooldowns: [0, 0, 0], gauge: 0, eclipseTicks: 0, combo: 0, comboTicks: 0,
      invulnTicks: 0, hitstopTicks: 0, mods: defaultMods(), orbAngle: 0,
    } as PlayerEntity;
    this.map.set(p.id, p);
    return p;
  }

  addEnemy(x: number, z: number, archetype: string): EnemyEntity {
    const e = {
      ...this.base(x, z), kind: "enemy", team: "monsters", archetype, hp: 50, maxHp: 50, mass: 1, moveSpeed: 3,
      state: "idle", stateTick: 0, stateSeq: 0, attackId: "", markTicks: 0, armor: archetype === "elite" ? 30 : 0,
      maxArmor: archetype === "elite" ? 30 : 0, hitstopTicks: 0, fx: 0, fz: -1, prevFx: 0, prevFz: -1,
    } as EnemyEntity;
    this.map.set(e.id, e);
    return e;
  }

  addProjectile(x: number, z: number, ownerId: EntityId, projType: string, vx: number, vz: number): ProjectileEntity {
    const l = Math.hypot(vx, vz) || 1;
    const p = {
      ...this.base(x, z), kind: "projectile", ownerId, ttl: 120, projType, vx, vz, fx: vx / l, fz: vz / l,
      prevFx: vx / l, prevFz: vz / l, radius: projType === "bolt" ? 0.25 : 0.8,
    } as ProjectileEntity;
    this.map.set(p.id, p);
    return p;
  }

  /** Một bước sim giả: lưu prev, dời theo vận tốc, quay vòng nguyên tố. */
  step(dt: number): void {
    this.tick++;
    const orbStep = (REWARD_TUNING.orbSpeedDeg * Math.PI) / 180 * dt;
    for (const e of this.map.values()) {
      if (e.kind === "player" && e.mods.orbs.length > 0) e.orbAngle += orbStep;
      e.prevX = e.x;
      e.prevZ = e.z;
      e.prevFx = e.fx;
      e.prevFz = e.fz;
      e.x += e.vx * dt;
      e.z += e.vz * dt;
    }
  }
}

/** Scene, camera nghiêng giống game, hình tạm cho thực thể, rung camera. */
export class DemoView implements ViewApi {
  readonly engine: Engine;
  readonly scene: Scene;
  readonly camera: ArcRotateCamera;
  private readonly sim: DemoSim;
  private readonly meshes = new Map<EntityId, Mesh>();
  private readonly mats: Record<string, StandardMaterial>;
  private trauma = 0;
  private time = 0;
  readonly focus = new Vector3(0, 0, 1.2);

  constructor(canvas: HTMLCanvasElement, sim: DemoSim) {
    this.sim = sim;
    this.engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true }, true);
    this.scene = new Scene(this.engine);
    this.scene.clearColor = new Color4(0.043, 0.051, 0.078, 1);
    const pitch = (52 * Math.PI) / 180;
    this.camera = new ArcRotateCamera("cam", -Math.PI / 2, Math.PI / 2 - pitch, 17, this.focus.clone(), this.scene);
    this.camera.fov = 0.75;
    this.camera.minZ = 0.5;
    this.camera.attachControl(canvas, true);
    this.camera.wheelPrecision = 30;
    const hemi = new HemisphericLight("hemi", new Vector3(0.2, 1, -0.3), this.scene);
    hemi.intensity = 0.55;
    hemi.groundColor = new Color3(0.12, 0.08, 0.1);
    const sun = new DirectionalLight("sun", new Vector3(-0.45, -1, 0.35), this.scene);
    sun.intensity = 0.9;
    const ground = CreateGround("floor", { width: 40, height: 40 }, this.scene);
    const gm = new StandardMaterial("floorMat", this.scene);
    gm.diffuseColor = new Color3(0.13, 0.12, 0.14);
    gm.specularColor = Color3.Black();
    ground.material = gm;
    const lines: Vector3[][] = [];
    for (let v = -20; v <= 20; v += 2) {
      lines.push([new Vector3(v, 0.01, -20), new Vector3(v, 0.01, 20)]);
      lines.push([new Vector3(-20, 0.01, v), new Vector3(20, 0.01, v)]);
    }
    const grid = CreateLineSystem("grid", { lines }, this.scene);
    grid.color = new Color3(0.24, 0.22, 0.27);
    const mat = (name: string, c: Color3): StandardMaterial => {
      const m = new StandardMaterial(name, this.scene);
      m.diffuseColor = c;
      m.specularColor = Color3.Black();
      return m;
    };
    this.mats = {
      player: mat("mPlayer", new Color3(0.55, 0.12, 0.15)),
      swarm: mat("mSwarm", new Color3(0.35, 0.3, 0.38)),
      shooter: mat("mShooter", new Color3(0.2, 0.4, 0.42)),
      charger: mat("mCharger", new Color3(0.45, 0.32, 0.22)),
      elite: mat("mElite", new Color3(0.3, 0.22, 0.4)),
      boss: mat("mBoss", new Color3(0.3, 0.22, 0.12)),
    };
    window.addEventListener("resize", () => this.engine.resize());
  }

  /** Đồng bộ hình tạm với sim giả (đạn không có hình, để thử đường tự nội suy của vfx). */
  sync(dt: number): void {
    for (const e of this.sim.entities()) {
      if (e.kind === "projectile") continue;
      let m = this.meshes.get(e.id);
      if (!m) {
        const big = e.kind === "enemy" && (e.archetype === "elite" || e.archetype === "boss");
        const h = e.kind === "player" ? 1.7 : big ? (e.kind === "enemy" && e.archetype === "boss" ? 3 : 2.2) : 1.4;
        m = CreateCapsule("ent" + e.id, { height: h, radius: big ? 0.6 : 0.4 }, this.scene);
        m.position.y = h / 2;
        m.material = e.kind === "player" ? (this.mats.player as StandardMaterial) : (this.mats[e.kind === "enemy" ? e.archetype : "swarm"] ?? null);
        this.meshes.set(e.id, m);
      }
      m.position.x = e.x;
      m.position.z = e.z;
    }
    for (const [id, m] of this.meshes) {
      if (!this.sim.getEntity(id)) {
        m.dispose();
        this.meshes.delete(id);
      }
    }
    this.time += dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    const s = this.trauma * this.trauma * 0.6;
    this.camera.target.set(
      this.focus.x + Math.sin(this.time * 61) * s,
      this.focus.y + Math.sin(this.time * 47 + 1) * s * 0.5,
      this.focus.z + Math.sin(this.time * 53 + 2) * s,
    );
  }

  getDisplayPosition(id: EntityId): { x: number; z: number } | null {
    const m = this.meshes.get(id);
    return m ? { x: m.position.x, z: m.position.z } : null;
  }

  worldToScreen(x: number, y: number, z: number, out: { x: number; y: number }): boolean {
    const w = this.engine.getRenderWidth();
    const h = this.engine.getRenderHeight();
    const p = Vector3.Project(new Vector3(x, y, z), Matrix.IdentityReadOnly, this.scene.getTransformMatrix(), new Viewport(0, 0, w, h));
    out.x = p.x / this.engine.getHardwareScalingLevel();
    out.y = p.y / this.engine.getHardwareScalingLevel();
    return p.z >= 0 && p.z <= 1;
  }

  addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  get traumaLevel(): number {
    return this.trauma;
  }
}
