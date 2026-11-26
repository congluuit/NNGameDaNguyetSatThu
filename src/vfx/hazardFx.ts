import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix } from "@babylonjs/core/Maths/math.vector";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import "@babylonjs/core/Meshes/instancedMesh";
import type { InstancedMesh } from "@babylonjs/core/Meshes/instancedMesh";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import type { HazardEvent } from "../sim/core/events";
import { CHEST_Y, GROUND_Y, clamp01, easeOut, rand, smooth } from "./core";
import type { FxCore } from "./core";
import { PALETTES } from "./palettes";
import type { PaletteName, Rgb } from "./palettes";
import { KIND_TRAUMA, WARN_COLORS, strikeKind, warnExtra, warnPulse } from "./hazardKinds";
import type { WarnExtra } from "./hazardKinds";
import { MASK } from "./ribbons";
import type { Ribbon } from "./ribbons";
import type { Particle } from "./sprites";
import { CELL } from "./textures";

/*
 * Bẫy trên mặt đất (sự kiện hazard). Phase "warn": vòng báo đầy dần (dùng chung shader vạch cảnh báo của quái).
 * Phase "strike": hình theo kind (rễ, đập đất, gai, phân thân nổ). Rễ và gai là lưới nón nhọn dùng instance từ pool.
 * Sáu loại Phase 4 (spore, crystal, tide, bloat, shadow, quake) nằm ở hazardKinds.ts, vẽ bằng ảnh tô dải màu.
 */

const TELE_RED: Rgb = { r: 0.95, g: 0.1, b: 0.06 };
const TELE_CRIMSON: Rgb = { r: 0.75, g: 0.05, b: 0.12 };
const SILVER: Rgb = { r: 0.85, g: 0.85, b: 0.95 };
const EARTH: Rgb = { r: 0.24, g: 0.18, b: 0.13 };
const SOOT: Rgb = { r: 0.06, g: 0.04, b: 0.05 };

interface WarnView {
  ribbon: Ribbon;
  serial: number;
  /** Bóng người mờ (phân thân), có thể không có. */
  ghost: Array<{ p: Particle; s: number }>;
  rim: { p: Particle; s: number } | null;
  /** Phần thêm của loại bẫy Phase 4 (túi bào tử, vết nứt...). */
  extra: WarnExtra | null;
  t: number;
  dur: number;
  flash: number;
}

interface Spike {
  m: InstancedMesh;
  t: number;
  delay: number;
  height: number;
}

/** Pool nón nhọn dùng chung một lưới, một vật liệu. Tạo lần đầu dùng. */
class SpikePool {
  private readonly src: Mesh;
  private readonly mat: StandardMaterial;
  private readonly free: InstancedMesh[] = [];
  private readonly live: Spike[] = [];
  private n = 0;

  constructor(scene: Scene, name: string, diffuse: Color3, emissive: Color3, width: number) {
    const src = CreateCylinder(name, { height: 1, diameterTop: 0, diameterBottom: width, tessellation: 6 }, scene);
    // Đáy nón ở gốc tọa độ để phóng theo trục Y là mọc từ mặt đất lên.
    src.bakeTransformIntoVertices(Matrix.Translation(0, 0.5, 0));
    src.isPickable = false;
    src.setEnabled(false);
    const mat = new StandardMaterial(name + "Mat", scene);
    mat.diffuseColor = diffuse;
    mat.emissiveColor = emissive;
    mat.specularColor = Color3.Black();
    src.material = mat;
    this.src = src;
    this.mat = mat;
  }

  spawn(x: number, z: number, yaw: number, tilt: number, height: number, delay: number): void {
    const m = this.free.pop() ?? this.src.createInstance(`${this.src.name}_${this.n++}`);
    m.isPickable = false;
    m.position.set(x, -0.02, z);
    m.rotation.set(tilt, yaw, 0);
    m.scaling.set(0.01, 0.01, 0.01);
    m.setEnabled(true);
    this.live.push({ m, t: 0, delay, height });
  }

  update(dt: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const s = this.live[i] as Spike;
      s.t += dt;
      const t = s.t - s.delay;
      // Trồi nhanh, đứng một chút, rụt xuống.
      const up = t <= 0 ? 0 : t < 0.09 ? easeOut(t / 0.09) : t < 0.4 ? 1 : 1 - smooth(0.4, 0.62, t);
      const k = Math.max(0.01, up);
      s.m.scaling.set(0.55 + 0.45 * k, k * s.height, 0.55 + 0.45 * k);
      if (t >= 0.62) {
        s.m.setEnabled(false);
        this.free.push(s.m);
        this.live.splice(i, 1);
      }
    }
  }

  clear(): void {
    for (const s of this.live) {
      s.m.setEnabled(false);
      this.free.push(s.m);
    }
    this.live.length = 0;
  }

  dispose(): void {
    this.clear();
    for (const m of this.free) m.dispose();
    this.free.length = 0;
    this.src.dispose();
    this.mat.dispose();
  }
}

export class HazardFx {
  private readonly fx: FxCore;
  private readonly warns = new Map<number, WarnView>();
  private roots: SpikePool | null = null;
  private thorns: SpikePool | null = null;

  constructor(fx: FxCore) {
    this.fx = fx;
  }

  onHazard(e: HazardEvent): void {
    if (e.phase === "warn") this.warn(e);
    else this.strike(e);
  }

  private warn(e: HazardEvent): void {
    this.endWarn(e.hazardId, false);
    const fx = this.fx;
    const ally = e.hits === "monsters";
    const r = fx.ribbons.acquire("tele");
    r.shape = [0, Math.PI * 2, 0, e.radius];
    r.teleE = [1, 0, 0, 0];
    r.teleA = [0, 0, 0, 0];
    r.teleColor = ally ? TELE_CRIMSON : WARN_COLORS[e.kind] ?? TELE_RED;
    r.mesh.position.set(e.x, GROUND_Y, e.z);
    const ghost: WarnView["ghost"] = [];
    let rim: WarnView["rim"] = null;
    if (ally) {
      // Viền bạc và bóng người mờ đứng tại chỗ: thân là vệt sáng dọc, đầu là đốm sáng.
      const ring = fx.glow.emit({ mode: "flat", cell: CELL.ring, x: e.x, y: GROUND_Y + 0.02, z: e.z, life: 1e5, size0: e.radius * 2.15, color: SILVER, alpha: 0, alphaEnd: 0 });
      rim = { p: ring, s: ring.serial };
      if (e.kind === "afterimage") {
        const body = fx.glow.emit({
          mode: "streak", cell: CELL.glow, x: e.x, y: 0.85, z: e.z, vy: 0.01, stretch: 85, life: 1e5,
          size0: 1.9, color: PALETTES.moon.mid, alpha: 0, alphaEnd: 0,
        });
        const head = fx.glow.emit({ cell: CELL.glow, x: e.x, y: 1.72, z: e.z, life: 1e5, size0: 0.75, color: PALETTES.moon.mid, alpha: 0, alphaEnd: 0 });
        const blood = fx.glow.emit({ cell: CELL.glow, x: e.x, y: 1.0, z: e.z, life: 1e5, size0: 1.6, color: PALETTES.blood.mid, alpha: 0, alphaEnd: 0 });
        for (const p of [body, head, blood]) ghost.push({ p, s: p.serial });
      }
    }
    const extra = warnExtra(fx, e);
    this.warns.set(e.hazardId, { ribbon: r, serial: r.serial, ghost, rim, extra, t: 0, dur: Math.max(0.05, e.ticks / 60), flash: -1 });
  }

  /** Kết thúc vòng báo: flash = true thì chớp rồi tắt, không thì tắt ngay. */
  private endWarn(id: number, flash: boolean): void {
    const w = this.warns.get(id);
    if (!w) return;
    if (flash && this.fx.ribbons.isCurrent(w.ribbon, w.serial)) {
      w.flash = 0;
      this.dropGhost(w);
      return;
    }
    this.releaseWarn(w);
    this.warns.delete(id);
  }

  private dropGhost(w: WarnView): void {
    const glow = this.fx.glow;
    for (const g of w.ghost) if (glow.alive(g.p, g.s)) glow.kill(g.p);
    if (w.rim && glow.alive(w.rim.p, w.rim.s)) glow.kill(w.rim.p);
    w.ghost.length = 0;
    w.rim = null;
    w.extra?.drop();
    w.extra = null;
  }

  private releaseWarn(w: WarnView): void {
    if (this.fx.ribbons.isCurrent(w.ribbon, w.serial)) this.fx.ribbons.release(w.ribbon);
    this.dropGhost(w);
  }

  update(dt: number): void {
    const glow = this.fx.glow;
    for (const [id, w] of this.warns) {
      w.t += dt;
      const r = w.ribbon;
      if (!this.fx.ribbons.isCurrent(r, w.serial)) {
        this.dropGhost(w);
        this.warns.delete(id);
        continue;
      }
      if (w.flash >= 0) {
        w.flash += dt;
        const k = clamp01(w.flash / 0.14);
        r.teleA[0] = 1;
        r.teleA[1] = 1 - k;
        r.teleA[2] = 1 - k * k;
        if (k >= 1) {
          this.releaseWarn(w);
          this.warns.delete(id);
        }
        continue;
      }
      // Không thấy strike (bẫy bị gỡ không kèm sự kiện): tự tắt sau một nhịp.
      if (w.t > w.dur + 1) {
        this.releaseWarn(w);
        this.warns.delete(id);
        continue;
      }
      const k = clamp01(w.t / w.dur);
      r.teleA[0] = k;
      r.teleA[1] = 0;
      r.teleA[2] = smooth(0, 0.1, w.t) * (w.extra ? warnPulse(k, w.t) : 1);
      w.extra?.update(k, w.t, dt);
      const flick = 0.85 + Math.sin(w.t * 26) * 0.15;
      for (let i = 0; i < w.ghost.length; i++) {
        const g = w.ghost[i];
        if (!g || !glow.alive(g.p, g.s)) continue;
        const a = (i === 2 ? 0.35 * k : 0.45) * smooth(0, 0.12, w.t) * flick;
        g.p.a0 = g.p.a1 = a;
      }
      if (w.rim && glow.alive(w.rim.p, w.rim.s)) w.rim.p.a0 = w.rim.p.a1 = (0.3 + 0.4 * k) * smooth(0, 0.1, w.t);
    }
    this.roots?.update(dt);
    this.thorns?.update(dt);
  }

  private strike(e: HazardEvent): void {
    this.endWarn(e.hazardId, true);
    switch (e.kind) {
      case "root":
        this.spikes(e, false);
        break;
      case "thorn":
        this.spikes(e, true);
        break;
      case "slam":
        this.slam(e);
        break;
      case "afterimage":
        this.afterimage(e);
        break;
      default:
        if (strikeKind(this.fx, e)) break;
        shockRing(this.fx, e.x, e.z, e.radius * 1.2, e.hits === "monsters" ? "moon" : "blood", 0.4, 1.2);
        dirt(this.fx, e.x, e.z, e.radius, 6);
        break;
    }
    const me = this.fx.ctx.sim.getPlayerEntity(this.fx.ctx.localPlayer);
    if (me && Math.hypot(me.x - e.x, me.z - e.z) < e.radius + 3) {
      const amount = e.kind === "slam" ? 0.45 : e.kind === "afterimage" ? 0.15 : KIND_TRAUMA[e.kind] ?? 0.3;
      this.fx.ctx.view.addTrauma(amount);
    }
  }

  private pool(thorn: boolean): SpikePool {
    const scene = this.fx.ctx.view.scene;
    if (thorn) {
      this.thorns ??= new SpikePool(scene, "fxThorn", new Color3(0.28, 0.17, 0.08), new Color3(0.05, 0.1, 0.02), 0.26);
      return this.thorns;
    }
    this.roots ??= new SpikePool(scene, "fxRoot", new Color3(0.05, 0.035, 0.04), new Color3(0.07, 0.0, 0.015), 0.4);
    return this.roots;
  }

  private spikes(e: HazardEvent, thorn: boolean): void {
    const fx = this.fx;
    const pool = this.pool(thorn);
    const n = thorn ? 9 : 7;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(-0.35, 0.35);
      const d = i === 0 ? rand(0, 0.25) : rand(0.3, 0.85) * e.radius;
      const h = (thorn ? rand(0.8, 1.3) : rand(1.1, 1.8)) * (i === 0 ? 1.25 : 1);
      pool.spawn(e.x + Math.sin(a) * d, e.z + Math.cos(a) * d, a, (d / Math.max(0.1, e.radius)) * 0.45, h, rand(0, 0.07));
    }
    // Vết đất nứt tối dưới chân và đất văng.
    fx.dust.emit({ mode: "flat", cell: CELL.shock, x: e.x, y: GROUND_Y + 0.01, z: e.z, life: 0.8, size0: e.radius * 1.6, size1: e.radius * 2.3, color: SOOT, alpha: 0.85, alphaEnd: 0 });
    dirt(fx, e.x, e.z, e.radius, 7);
    const pal: PaletteName = thorn ? "wood" : "blood";
    fx.glow.emit({ mode: "flat", cell: CELL.ring, x: e.x, y: GROUND_Y + 0.02, z: e.z, life: 0.3, size0: e.radius * 1.4, size1: e.radius * 2.3, color: PALETTES[pal].mid, alpha: 0.8 });
    if (thorn) {
      for (let i = 0; i < 6; i++) {
        fx.glow.emit({
          cell: CELL.ember, x: e.x + rand(-1, 1) * e.radius * 0.7, y: rand(0.2, 1), z: e.z + rand(-1, 1) * e.radius * 0.7,
          vy: rand(0.8, 1.8), life: rand(0.4, 0.7), size0: 0.18, size1: 0.04, color: PALETTES.wood.mid, alpha: 1,
        });
      }
    }
  }

  private slam(e: HazardEvent): void {
    const fx = this.fx;
    shockRing(fx, e.x, e.z, e.radius * 1.35, "bone", 0.45, 1.1);
    fx.glow.emit({ mode: "flat", cell: CELL.shock, x: e.x, y: GROUND_Y + 0.02, z: e.z, life: 0.3, size0: e.radius, size1: e.radius * 2.6, color: PALETTES.fire.mid, alpha: 0.8 });
    fx.glow.emit({ cell: CELL.glow, x: e.x, y: 0.5, z: e.z, life: 0.16, size0: e.radius * 1.2, size1: e.radius * 1.8, color: PALETTES.fire.core, alpha: 0.6 });
    fx.dust.emit({ mode: "flat", cell: CELL.shock, x: e.x, y: GROUND_Y + 0.01, z: e.z, life: 1.0, size0: e.radius * 1.5, size1: e.radius * 2, color: SOOT, alpha: 0.8, alphaEnd: 0 });
    dirt(fx, e.x, e.z, e.radius, 12);
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = rand(3, 7);
      fx.dust.emit({
        cell: CELL.shard, x: e.x, y: 0.3, z: e.z, vx: Math.sin(a) * sp, vy: rand(3, 7), vz: Math.cos(a) * sp, gravity: 18, drag: 0.8,
        life: rand(0.5, 0.8), size0: rand(0.35, 0.55), size1: 0.25, rot: rand(0, 6), spin: rand(-12, 12), color: EARTH, alpha: 1, alphaEnd: 0.3,
      });
    }
  }

  /** Phân thân nổ: trăng khuyết bạc đỏ tỏa ra quanh tâm, vòng chấn bạc. */
  private afterimage(e: HazardEvent): void {
    const fx = this.fx;
    const n = 5;
    const base = rand(0, Math.PI * 2);
    for (let i = 0; i < n; i++) {
      const a = base + (i / n) * Math.PI * 2;
      const sp = e.radius * 2.2;
      fx.glow.emit({
        mode: "flat", cell: CELL.crescent, x: e.x, y: CHEST_Y - 0.2, z: e.z, vx: Math.sin(a) * sp, vz: Math.cos(a) * sp, drag: 5,
        rot: a, spin: 3, life: 0.32, size0: 1.0, size1: e.radius * 1.3, color: i % 2 ? PALETTES.moon.core : PALETTES.bloodMoon.mid, alpha: 1,
      });
    }
    shockRing(fx, e.x, e.z, e.radius * 1.15, "moon", 0.35, 1.4);
    fx.glow.emit({ cell: CELL.glow, x: e.x, y: CHEST_Y, z: e.z, life: 0.18, size0: 1.6, size1: e.radius * 1.6, color: PALETTES.bloodMoon.mid, alpha: 0.9 });
    fx.glow.emit({ cell: CELL.spark, x: e.x, y: CHEST_Y, z: e.z, life: 0.16, size0: 1.6, size1: 3, rot: rand(0, 6), color: SILVER, alpha: 1 });
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = rand(5, 10);
      fx.glow.emit({
        mode: "streak", cell: CELL.streak, x: e.x, y: CHEST_Y, z: e.z, vx: Math.sin(a) * sp, vy: rand(0, 2), vz: Math.cos(a) * sp,
        drag: 5, gravity: 3, life: rand(0.16, 0.28), size0: 0.18, size1: 0.06, stretch: 0.05, color: i % 2 ? SILVER : PALETTES.blood.mid, alpha: 1,
      });
    }
  }

  /** Qua phòng: tắt mọi vòng báo và nón đang chạy. */
  clearRoom(): void {
    for (const w of this.warns.values()) this.releaseWarn(w);
    this.warns.clear();
    this.roots?.clear();
    this.thorns?.clear();
  }

  dispose(): void {
    this.clearRoom();
    this.roots?.dispose();
    this.thorns?.dispose();
    this.roots = this.thorns = null;
  }
}

/** Vòng sóng chấn trên mặt đất (dải cộng màu) nở từ tâm tới reach trong life giây. */
export function shockRing(fx: FxCore, x: number, z: number, reach: number, pal: PaletteName, life: number, intensity: number): void {
  const ring = fx.ribbons.acquire("add");
  const rs = ring.serial;
  ring.palette = PALETTES[pal];
  ring.c = [3, MASK.band, 0, 0];
  ring.b = [1, 1, 0, 0.5];
  let t = 0;
  fx.add((dt) => {
    t += dt;
    if (!fx.ribbons.isCurrent(ring, rs)) return false;
    const k = clamp01(t / life);
    const r = 0.3 + easeOut(k) * reach;
    ring.shape = [0, Math.PI * 2, r * 0.8, r];
    ring.mesh.position.set(x, GROUND_Y + 0.02, z);
    ring.a = [1 - smooth(0.5, 1, k), smooth(0.3, 1, k) * 0.7, k, intensity];
    if (k >= 1) {
      fx.ribbons.release(ring);
      return false;
    }
    return true;
  });
}

/** Bụi đất tỏa ra quanh tâm (trộn alpha). */
export function dirt(fx: FxCore, x: number, z: number, radius: number, n: number): void {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand(-0.3, 0.3);
    const d = rand(0.2, 0.8) * radius;
    const sp = rand(1, 2.6);
    fx.dust.emit({
      cell: CELL.smoke, x: x + Math.sin(a) * d, y: rand(0.15, 0.5), z: z + Math.cos(a) * d,
      vx: Math.sin(a) * sp, vy: rand(0.4, 1.2), vz: Math.cos(a) * sp, drag: 2.2, life: rand(0.6, 1.0),
      size0: rand(0.8, 1.2), size1: rand(1.8, 2.6), rot: rand(0, 6), spin: rand(-1, 1), color: EARTH, alpha: 0.7, fadeIn: 0.08,
    });
  }
}
