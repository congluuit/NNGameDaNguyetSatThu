import type { EntityId } from "../sim/core/entity";
import type { SpawnEvent } from "../sim/core/events";
import { CHEST_Y, rand } from "./core";
import type { FxCore } from "./core";
import { PALETTES } from "./palettes";
import type { PaletteName, Rgb } from "./palettes";
import { PROP } from "./rampSprites";
import type { RampBatch, RampMode, RampParticle } from "./rampSprites";
import type { Particle, SpriteBatch } from "./sprites";
import { CELL } from "./textures";

/*
 * Hình đạn: "crescent", "eclipseWave" là sóng trăng khuyết đỏ bạc có vệt đuôi, "finisherWave" và "crescentSide"
 * là sóng kiếm nhỏ hơn cùng kiểu, "thorn" là gai gỗ tối có vệt lục (boss), còn lại (kể cả loại lạ) vẽ như "bolt",
 * cầu năng lượng theo màu người bắn. Bám vị trí nội suy (render có node thì lấy từ render, không thì tự nội suy).
 * Phase 4: "shard" (mảnh tinh thể xoay), "harpoon" (lao), "knife" (dao phi của boss2), "tideOrb" (cầu nước của
 * boss3) là ảnh vẽ trong trang props tô dải màu, mỗi loại có vệt đuôi và tia trúng riêng.
 */

const tmp = { x: 0, z: 0 };
const WOOD_DARK = { r: 0.5, g: 0.32, b: 0.15 };

/** Đạn Phase 4 vẽ bằng ảnh: ô props, kiểu quay, cỡ (mét), bảng màu thân, lớp sáng cộng màu, tốc độ xoay, quầng. */
interface ArtProj {
  prop: number;
  mode: RampMode;
  size: number;
  pal: PaletteName;
  glowPal: PaletteName | null;
  glowAlpha: number;
  spin: number;
  halo: PaletteName;
  haloSize: number;
  haloAlpha: number;
}

const ART: Record<string, ArtProj> = {
  shard: { prop: PROP.shard, mode: "billboard", size: 0.95, pal: "crystal", glowPal: "crystal", glowAlpha: 0.45, spin: 14, halo: "crystal", haloSize: 1.2, haloAlpha: 0.45 },
  harpoon: { prop: PROP.harpoon, mode: "along", size: 2.8, pal: "steel", glowPal: "steel", glowAlpha: 0.55, spin: 0, halo: "steel", haloSize: 1.1, haloAlpha: 0.3 },
  knife: { prop: PROP.knife, mode: "along", size: 1.15, pal: "shade", glowPal: "shadeCut", glowAlpha: 0.35, spin: 0, halo: "shadeCut", haloSize: 1.0, haloAlpha: 0.4 },
  tideOrb: { prop: PROP.orb, mode: "billboard", size: 1.2, pal: "tide", glowPal: "tide", glowAlpha: 0.4, spin: 2.5, halo: "tide", haloSize: 2.2, haloAlpha: 0.55 },
};

interface ArtView {
  type: string;
  conf: ArtProj;
  body: RampParticle;
  bodySerial: number;
  glow: RampParticle | null;
  glowSerial: number;
  halo: Particle;
  haloSerial: number;
  trailTimer: number;
  vx: number;
  vz: number;
}

/** Sóng kiếm và hệ số cỡ so với Nguyệt Trảm. */
const WAVES: Record<string, number> = { crescent: 1, eclipseWave: 1, finisherWave: 0.82, crescentSide: 0.8 };

interface ProjectileView {
  core: Particle;
  coreSerial: number;
  halo: Particle;
  haloSerial: number;
  kind: "crescent" | "bolt" | "thorn";
  /** Lô chứa lõi (gai dùng lô trộn alpha để có màu tối). */
  coreBatch: SpriteBatch;
  pal: PaletteName;
  trailTimer: number;
  lastX: number;
  lastZ: number;
}

/** Quản lý hình đạn: bám vị trí nội suy, có vệt đuôi, tắt khi despawn. */
export class ProjectileFx {
  private readonly fx: FxCore;
  private readonly views = new Map<EntityId, ProjectileView>();
  private readonly arts = new Map<EntityId, ArtView>();

  constructor(fx: FxCore) {
    this.fx = fx;
  }

  onSpawn(e: SpawnEvent): void {
    if (e.kind !== "projectile") return;
    const ent = this.fx.entity(e.id);
    const projType = ent && ent.kind === "projectile" ? ent.projType : "bolt";
    const art = ART[projType];
    if (art) {
      this.spawnArt(e, projType, art);
      return;
    }
    const waveScale = WAVES[projType];
    const crescent = waveScale !== undefined;
    const thorn = projType === "thorn";
    const pal: PaletteName = crescent ? (projType === "eclipseWave" ? "bloodMoon" : "blood") : thorn ? "wood" : this.fx.paletteOf(e.id);
    const radius = ent ? ent.radius : 0.5;
    const glow = this.fx.glow;
    let core: Particle;
    let halo: Particle;
    let coreBatch: SpriteBatch = glow;
    if (crescent) {
      const size = Math.max(2.2, radius * 2.8) * waveScale;
      halo = glow.emit({ mode: "flat", cell: CELL.crescent, x: e.x, y: CHEST_Y, z: e.z, life: 1e6, size0: size * 1.25, color: PALETTES[pal].mid, alpha: 0.85, alphaEnd: 0.85 });
      core = glow.emit({ mode: "flat", cell: CELL.crescent, x: e.x, y: CHEST_Y + 0.02, z: e.z, life: 1e6, size0: size * 0.95, color: PALETTES.moon.core, alpha: 0.9, alphaEnd: 0.9 });
    } else if (thorn) {
      // Gai: vệt tối trộn alpha kéo theo hướng bay, quầng lục mờ phía sau.
      const size = Math.max(0.7, radius * 2.2);
      const l = Math.hypot(ent?.vx ?? 0, ent?.vz ?? 0) || 1;
      coreBatch = this.fx.dust;
      core = coreBatch.emit({
        mode: "streak", cell: CELL.streak, x: e.x, y: CHEST_Y, z: e.z, vx: ((ent?.vx ?? 0) / l) * 0.01, vz: ((ent?.vz ?? 1) / l) * 0.01,
        stretch: 130 * size, life: 1e6, size0: size, color: WOOD_DARK, alpha: 1, alphaEnd: 1,
      });
      halo = glow.emit({ cell: CELL.glow, x: e.x, y: CHEST_Y, z: e.z, life: 1e6, size0: size * 1.0, color: PALETTES.wood.mid, alpha: 0.3, alphaEnd: 0.3 });
    } else {
      const size = Math.max(0.6, radius * 2.4);
      halo = glow.emit({ cell: CELL.glow, x: e.x, y: CHEST_Y, z: e.z, life: 1e6, size0: size * 2, color: PALETTES[pal].mid, alpha: 0.8, alphaEnd: 0.8 });
      core = glow.emit({ cell: CELL.ember, x: e.x, y: CHEST_Y, z: e.z, life: 1e6, size0: size, color: PALETTES[pal].core, alpha: 1, alphaEnd: 1 });
    }
    this.views.set(e.id, {
      core, coreSerial: core.serial, halo, haloSerial: halo.serial, kind: crescent ? "crescent" : thorn ? "thorn" : "bolt", pal,
      coreBatch, trailTimer: 0, lastX: e.x, lastZ: e.z,
    });
  }

  private spawnArt(e: SpawnEvent, type: string, c: ArtProj): void {
    const fx = this.fx;
    const ent = fx.entity(e.id);
    const vx = ent?.vx ?? 0;
    const vz = ent?.vz ?? 1;
    const l = Math.hypot(vx, vz) || 1;
    const size = type === "tideOrb" ? Math.max(c.size, (ent?.radius ?? 0.4) * 2.6) : c.size;
    const base = {
      mode: c.mode, x: e.x, y: CHEST_Y, z: e.z, life: 1e6, size0: size, frame: c.prop, rot: rand(0, 6), spin: c.spin * (Math.random() < 0.5 ? -1 : 1),
      dirX: vx / l, dirZ: vz / l, alpha: 1, alphaEnd: 1,
    };
    const R = fx.ramp.b;
    const body = R.props.emit({ ...base, pal: PALETTES[c.pal] });
    const glow = c.glowPal ? R.propsAdd.emit({ ...base, pal: PALETTES[c.glowPal], alpha: c.glowAlpha, alphaEnd: c.glowAlpha }) : null;
    if (glow) glow.rot = body.rot;
    const halo = fx.glow.emit({
      cell: CELL.glow, x: e.x, y: CHEST_Y, z: e.z, life: 1e6, size0: c.haloSize, color: PALETTES[c.halo].mid, alpha: c.haloAlpha, alphaEnd: c.haloAlpha,
    });
    this.arts.set(e.id, {
      type, conf: c, body, bodySerial: body.serial, glow, glowSerial: glow?.serial ?? 0, halo, haloSerial: halo.serial, trailTimer: 0, vx: vx / l, vz: vz / l,
    });
  }

  private despawnArt(id: EntityId, v: ArtView): void {
    this.arts.delete(id);
    const fx = this.fx;
    const R = fx.ramp.b;
    const x = v.body.x;
    const z = v.body.z;
    if (R.props.alive(v.body, v.bodySerial)) R.props.kill(v.body);
    if (v.glow && R.propsAdd.alive(v.glow, v.glowSerial)) R.propsAdd.kill(v.glow);
    if (fx.glow.alive(v.halo, v.haloSerial)) fx.glow.kill(v.halo);
    artImpact(fx, v.type, x, z, v.vx, v.vz);
  }

  onDespawn(id: EntityId): void {
    const art = this.arts.get(id);
    if (art) {
      this.despawnArt(id, art);
      return;
    }
    const v = this.views.get(id);
    if (!v) return;
    this.views.delete(id);
    const glow = this.fx.glow;
    const x = v.core.x;
    const z = v.core.z;
    if (v.coreBatch.alive(v.core, v.coreSerial)) v.coreBatch.kill(v.core);
    if (glow.alive(v.halo, v.haloSerial)) glow.kill(v.halo);
    const c = PALETTES[v.pal].mid;
    glow.emit({ cell: CELL.glow, x, y: CHEST_Y, z, life: 0.15, size0: 1, size1: 1.8, color: c, alpha: 0.8 });
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = rand(3, 7);
      glow.emit({
        mode: "streak", cell: CELL.streak, x, y: CHEST_Y, z, vx: Math.sin(a) * sp, vy: rand(0, 2), vz: Math.cos(a) * sp,
        drag: 6, gravity: 5, life: rand(0.12, 0.22), size0: 0.14, size1: 0.05, stretch: 0.05, color: c,
      });
    }
  }

  update(dt: number): void {
    this.updateArt(dt);
    const glow = this.fx.glow;
    for (const [id, v] of this.views) {
      const ent = this.fx.entity(id);
      if (!this.fx.posOf(id, tmp) || !ent) {
        this.onDespawn(id);
        continue;
      }
      const yaw = Math.atan2(ent.vx || ent.fx, ent.vz || ent.fz);
      if (v.coreBatch.alive(v.core, v.coreSerial)) {
        v.core.x = tmp.x;
        v.core.z = tmp.z;
        if (v.core.mode === "flat") v.core.rot = yaw;
        else if (v.core.mode === "streak") {
          v.core.vx = Math.sin(yaw) * 0.01;
          v.core.vz = Math.cos(yaw) * 0.01;
        }
      }
      if (glow.alive(v.halo, v.haloSerial)) {
        // Quầng của gai lùi về sau một chút cho giống vệt.
        const back = v.kind === "thorn" ? 0.35 : 0;
        v.halo.x = tmp.x - Math.sin(yaw) * back;
        v.halo.z = tmp.z - Math.cos(yaw) * back;
        if (v.halo.mode === "flat") v.halo.rot = yaw;
      }
      v.trailTimer -= dt;
      if (v.trailTimer <= 0) {
        v.trailTimer = 0.022;
        if (v.kind === "crescent") {
          glow.emit({
            mode: "flat", cell: CELL.crescent, x: (tmp.x + v.lastX) * 0.5, y: CHEST_Y - 0.02, z: (tmp.z + v.lastZ) * 0.5,
            rot: yaw, life: 0.2, size0: v.halo.size0 * 0.95, size1: v.halo.size0 * 0.75, color: PALETTES[v.pal].mid, alpha: 0.45,
          });
          if (Math.random() < 0.6) {
            glow.emit({
              cell: CELL.ember, x: tmp.x + rand(-0.6, 0.6), y: CHEST_Y + rand(-0.2, 0.3), z: tmp.z + rand(-0.6, 0.6),
              vy: rand(0.3, 1.2), life: rand(0.25, 0.45), size0: 0.18, size1: 0.04, color: PALETTES.moon.mid, alpha: 0.9,
            });
          }
        } else if (v.kind === "thorn") {
          glow.emit({
            cell: CELL.glow, x: tmp.x, y: CHEST_Y, z: tmp.z, life: 0.25, size0: 0.4, size1: 0.06,
            color: PALETTES.wood.mid, alpha: 0.45,
          });
        } else {
          glow.emit({
            cell: CELL.glow, x: tmp.x, y: CHEST_Y, z: tmp.z, life: 0.22, size0: v.core.size0 * 1.2, size1: 0.1,
            color: PALETTES[v.pal].mid, alpha: 0.5,
          });
        }
        v.lastX = tmp.x;
        v.lastZ = tmp.z;
      }
    }
  }

  private updateArt(dt: number): void {
    const fx = this.fx;
    const R = fx.ramp.b;
    for (const [id, v] of this.arts) {
      const ent = fx.entity(id);
      if (!fx.posOf(id, tmp) || !ent) {
        this.despawnArt(id, v);
        continue;
      }
      const sp = Math.hypot(ent.vx, ent.vz);
      if (sp > 1e-3) {
        v.vx = ent.vx / sp;
        v.vz = ent.vz / sp;
      }
      const parts: Array<[RampParticle | null, number, RampBatch]> = [[v.body, v.bodySerial, R.props], [v.glow, v.glowSerial, R.propsAdd]];
      for (const [p, s, b] of parts) {
        if (!p || !b.alive(p, s)) continue;
        p.x = tmp.x;
        p.z = tmp.z;
        p.dirX = v.vx;
        p.dirZ = v.vz;
      }
      if (v.glow && R.propsAdd.alive(v.glow, v.glowSerial)) v.glow.rot = v.body.rot;
      // Quầng hơi lùi về sau cho vũ khí dài, giữa tâm cho cầu.
      const back = v.conf.mode === "along" ? v.conf.size * 0.25 : 0;
      if (fx.glow.alive(v.halo, v.haloSerial)) {
        v.halo.x = tmp.x - v.vx * back;
        v.halo.z = tmp.z - v.vz * back;
      }
      v.trailTimer -= dt;
      if (v.trailTimer > 0) continue;
      v.trailTimer = 0.022;
      artTrail(fx, v.type, tmp.x, tmp.z, v.vx, v.vz, v.conf.size);
    }
  }

  clear(): void {
    for (const id of [...this.views.keys()]) this.onDespawn(id);
    for (const id of [...this.arts.keys()]) this.onDespawn(id);
  }
}

const SILVER_TRAIL: Rgb = { r: 0.7, g: 0.74, b: 0.8 };

/** Vệt đuôi của đạn ảnh vẽ, gọi mỗi 22 ms. (dx, dz) là hướng bay đơn vị. */
function artTrail(fx: FxCore, type: string, x: number, z: number, dx: number, dz: number, size: number): void {
  const R = fx.ramp.b;
  switch (type) {
    case "shard":
      fx.glow.emit({ cell: CELL.glow, x, y: CHEST_Y, z, life: 0.28, size0: 0.55, size1: 0.08, color: PALETTES.crystal.mid, alpha: 0.6 });
      if (Math.random() < 0.35) {
        R.props.emit({
          x: x + rand(-0.2, 0.2), y: CHEST_Y + rand(-0.15, 0.15), z: z + rand(-0.2, 0.2), vy: rand(-0.5, 0.5), gravity: 4, life: 0.35,
          size0: 0.22, size1: 0.08, rot: rand(0, 6), spin: rand(-12, 12), pal: PALETTES.crystal, frame: PROP.shard, alpha: 0.9,
        });
      }
      break;
    case "harpoon":
      // Vệt bạc dài thẳng sau đuôi lao (lao bay nhanh nên vệt kéo dài theo hướng).
      fx.glow.emit({
        mode: "streak", cell: CELL.streak, x: x - dx * size * 0.55, y: CHEST_Y, z: z - dz * size * 0.55, vx: dx * 0.01, vz: dz * 0.01,
        stretch: 140, life: 0.2, size0: 0.5, size1: 0.12, color: SILVER_TRAIL, alpha: 0.75,
      });
      if (Math.random() < 0.3) {
        fx.dust.emit({
          cell: CELL.smoke, x: x - dx * size * 0.5, y: CHEST_Y, z: z - dz * size * 0.5, life: 0.4, size0: 0.25, size1: 0.6, rot: rand(0, 6),
          color: PALETTES.steel.mid, alpha: 0.25,
        });
      }
      break;
    case "knife":
      fx.glow.emit({
        mode: "streak", cell: CELL.streak, x: x - dx * 0.3, y: CHEST_Y, z: z - dz * 0.3, vx: dx * 0.01, vz: dz * 0.01,
        stretch: 70, life: 0.18, size0: 0.22, size1: 0.06, color: PALETTES.shadeCut.mid, alpha: 0.7,
      });
      R.smoke.emit({
        x: x - dx * 0.35, y: CHEST_Y, z: z - dz * 0.35, vy: 0.2, life: 0.45, size0: 0.35, size1: 0.7, rot: rand(0, 6),
        pal: PALETTES.shade, frame: 4, frames: 10, alpha: 0.45,
      });
      break;
    case "tideOrb":
      fx.glow.emit({ cell: CELL.glow, x, y: CHEST_Y, z, life: 0.35, size0: size * 1.1, size1: 0.2, color: PALETTES.tide.mid, alpha: 0.4 });
      if (Math.random() < 0.5) {
        R.props.emit({
          x: x + rand(-0.4, 0.4), y: CHEST_Y + rand(-0.3, 0.2), z: z + rand(-0.4, 0.4), vy: rand(0, 1), gravity: 10, life: 0.45,
          size0: 0.2, size1: 0.1, pal: PALETTES.tide, frame: PROP.drop, alpha: 0.9,
        });
      }
      if (Math.random() < 0.25) {
        fx.glow.emit({ mode: "flat", cell: CELL.ring, x, y: 0.05, z, life: 0.5, size0: 0.3, size1: size * 1.6, color: PALETTES.tide.mid, alpha: 0.4 });
      }
      break;
  }
}

/** Tia trúng khi đạn ảnh vẽ chạm (hoặc hết đời). */
function artImpact(fx: FxCore, type: string, x: number, z: number, dx: number, dz: number): void {
  const R = fx.ramp.b;
  const sparks = (n: number, color: Rgb, spread: number, speed: number): void => {
    const yaw = Math.atan2(-dx, -dz);
    for (let i = 0; i < n; i++) {
      const a = yaw + (Math.random() - 0.5) * spread;
      const sp = rand(speed * 0.5, speed);
      fx.glow.emit({
        mode: "streak", cell: CELL.streak, x, y: CHEST_Y, z, vx: Math.sin(a) * sp, vy: rand(0, 3), vz: Math.cos(a) * sp,
        drag: 5, gravity: 8, life: rand(0.12, 0.24), size0: 0.15, size1: 0.05, stretch: 0.05, color, alpha: 1,
      });
    }
  };
  switch (type) {
    case "shard": {
      fx.glow.emit({ cell: CELL.spark, x, y: CHEST_Y, z, life: 0.14, size0: 0.9, size1: 1.6, rot: rand(0, 6), color: PALETTES.crystal.mid });
      fx.glow.emit({ cell: CELL.glow, x, y: CHEST_Y, z, life: 0.16, size0: 0.8, size1: 1.5, color: PALETTES.crystal.core, alpha: 0.7 });
      for (let i = 0; i < 6; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = rand(2, 5);
        R.props.emit({
          x, y: CHEST_Y, z, vx: Math.sin(a) * sp, vy: rand(1, 4), vz: Math.cos(a) * sp, gravity: 14, life: rand(0.4, 0.6),
          size0: rand(0.2, 0.32), size1: 0.12, rot: rand(0, 6), spin: rand(-15, 15), pal: PALETTES.crystal, frame: PROP.shard, alpha: 1, alphaEnd: 0.3,
        });
      }
      sparks(6, PALETTES.crystal.mid, 2.4, 8);
      break;
    }
    case "harpoon":
      fx.glow.emit({ cell: CELL.spark, x, y: CHEST_Y, z, life: 0.12, size0: 1.0, size1: 1.8, rot: rand(0, 6), color: { r: 1.2, g: 1.2, b: 1.25 } });
      sparks(9, { r: 1.1, g: 1.0, b: 0.85 }, 2.0, 12);
      fx.dust.emit({ cell: CELL.smoke, x, y: CHEST_Y - 0.2, z, vy: 0.4, life: 0.5, size0: 0.5, size1: 1.2, rot: rand(0, 6), color: PALETTES.steel.mid, alpha: 0.4 });
      break;
    case "knife":
      R.propsAdd.emit({ x, y: CHEST_Y, z, life: 0.2, size0: 1.2, size1: 1.5, rot: rand(-0.6, 0.6), pal: PALETTES.shadeCut, frame: PROP.cut, alpha: 1.2, dissolveEnd: 0.6 });
      fx.glow.emit({ cell: CELL.glow, x, y: CHEST_Y, z, life: 0.14, size0: 0.7, size1: 1.3, color: PALETTES.shadeCut.mid, alpha: 0.8 });
      sparks(7, PALETTES.blood.mid, 2.2, 9);
      break;
    case "tideOrb":
      R.splash.emit({ mode: "upright", x, y: -0.05, z, life: 0.8, size0: 1.6, aspect: 1.1, frames: 16, pal: PALETTES.tide, alpha: 0.95, alphaEnd: 0.5, dissolveEnd: 0.3 });
      R.splashAdd.emit({ mode: "upright", x, y: -0.05, z, life: 0.8, size0: 1.6, aspect: 1.1, frames: 16, pal: PALETTES.tide, alpha: 0.3, alphaEnd: 0 });
      fx.glow.emit({ mode: "flat", cell: CELL.ring, x, y: 0.05, z, life: 0.5, size0: 0.4, size1: 2.6, color: PALETTES.tide.mid, alpha: 0.8 });
      for (let i = 0; i < 8; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = rand(1.5, 3.5);
        R.props.emit({
          x, y: CHEST_Y, z, vx: Math.sin(a) * sp, vy: rand(2, 4), vz: Math.cos(a) * sp, gravity: 12, life: rand(0.4, 0.6),
          size0: rand(0.16, 0.26), size1: 0.12, pal: PALETTES.tide, frame: PROP.drop, alpha: 1, alphaEnd: 0.4,
        });
      }
      break;
  }
}
