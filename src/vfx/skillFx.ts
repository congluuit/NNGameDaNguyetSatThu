import type { EntityId } from "../sim/core/entity";
import type { ActionStartEvent, ArmorBreakEvent, BlinkEvent, DeathEvent, EclipseEvent, MarkEvent, SpawnEvent } from "../sim/core/events";
import { CHEST_Y, GROUND_Y, clamp01, easeOut, rand, smooth } from "./core";
import type { FxCore } from "./core";
import { PALETTES } from "./palettes";
import type { PaletteName, Rgb } from "./palettes";
import { PROP } from "./rampSprites";
import { MASK } from "./ribbons";
import type { Particle } from "./sprites";
import { CELL } from "./textures";

/*
 * Hiệu ứng skill và vòng đời: đạn, lướt, Truy Ảnh, đánh dấu, Loạn Vũ, Huyết Nguyệt Thực, vỡ giáp,
 * quái xuất hiện, quái chết.
 */

const SMOKE: Rgb = { r: 0.16, g: 0.13, b: 0.17 };
const tmp = { x: 0, z: 0 };

/** Người chơi bắt đầu hành động: lướt, Loạn Vũ, tụ lực trước sóng kiếm, nhát kết. */
export function onActionStart(fx: FxCore, e: ActionStartEvent): void {
  const ent = fx.entity(e.id);
  if (!ent || ent.kind !== "player") return;
  const seq = ent.actionSeq;
  const pal = fx.paletteOf(e.id);
  const sameAction = (): boolean => {
    const p = fx.entity(e.id);
    return !!p && p.kind === "player" && p.actionSeq === seq && p.moveId === e.moveId;
  };

  if (e.moveId === "dash") {
    const r = fx.ribbons.acquire("add");
    const rs = r.serial;
    r.palette = PALETTES[pal];
    r.c = [2, MASK.line, 0, 1];
    r.b = [1, 1, 0, 0.6];
    const sx = ent.x;
    const sz = ent.z;
    let t = 0;
    let ghost = 0;
    let end = -1;
    fx.add((dt) => {
      t += dt;
      if (!fx.ribbons.isCurrent(r, rs)) return false;
      const going = end < 0 && sameAction() && t < 0.6;
      if (going && fx.posOf(e.id, tmp)) {
        const dx = tmp.x - sx;
        const dz = tmp.z - sz;
        const len = Math.hypot(dx, dz);
        r.shape = [1, Math.max(0.01, len), 1.2, 0];
        r.mesh.position.set(sx, GROUND_Y + 0.01, sz);
        r.mesh.rotation.set(0, Math.atan2(dx, dz), 0);
        r.a = [0.8, 0, t * 2, 1];
        ghost -= dt;
        if (ghost <= 0) {
          ghost = 0.03;
          // Bóng mờ dọc đường lướt: cột sáng đứng, tan nhanh.
          fx.glow.emit({
            mode: "streak", cell: CELL.glow, x: tmp.x, y: 0.85, z: tmp.z, vy: 0.6, stretch: 3, life: 0.26,
            size0: 1.8, size1: 1.2, color: PALETTES[pal].mid, alpha: 0.8,
          });
          fx.glow.emit({ cell: CELL.glow, x: tmp.x, y: 0.9, z: tmp.z, life: 0.2, size0: 1.3, size1: 0.6, color: PALETTES[pal].mid, alpha: 0.45 });
        }
      } else if (end < 0) {
        end = t;
      }
      if (end >= 0) {
        const k = clamp01((t - end) / 0.22);
        r.a = [1 - k, k * 0.8, t * 2, 1];
        if (k >= 1) {
          fx.ribbons.release(r);
          return false;
        }
      }
      return true;
    });
    return;
  }

  if (e.moveId === "whirl") {
    startWhirl(fx, e.id, pal, sameAction);
    return;
  }

  if (e.moveId === "crescent" || e.moveId === "eclipseFinisher" || e.moveId === "eclipse") {
    const big = e.moveId !== "crescent";
    fx.glow.emit({ cell: CELL.glow, x: ent.x, y: CHEST_Y, z: ent.z, life: big ? 0.35 : 0.2, size0: big ? 2.5 : 1.2, size1: big ? 4 : 2, color: PALETTES[pal].mid, alpha: 0.8 });
    fx.glow.emit({ mode: "flat", cell: CELL.shock, x: ent.x, y: GROUND_Y, z: ent.z, life: 0.3, size0: big ? 5 : 2.4, size1: 0.6, color: PALETTES[pal].mid, alpha: 0.8 });
  }
}

/** Vòng xoáy quanh người trong lúc Loạn Vũ. */
function startWhirl(fx: FxCore, id: EntityId, pal: PaletteName, still: () => boolean): void {
  const rings = [fx.ribbons.acquire("add"), fx.ribbons.acquire("add"), fx.ribbons.acquire("add")];
  const serials = rings.map((r) => r.serial);
  const conf = [
    { y: CHEST_Y, r0: 1.0, r1: 2.3, speed: 15, sweep: 1.5 * Math.PI, mask: MASK.slash, alpha: 1 },
    { y: CHEST_Y - 0.35, r0: 1.4, r1: 2.6, speed: 11, sweep: 1.2 * Math.PI, mask: MASK.band, alpha: 0.6 },
    { y: GROUND_Y + 0.01, r0: 1.6, r1: 2.6, speed: 9, sweep: 2 * Math.PI, mask: MASK.band, alpha: 0.5 },
  ];
  rings.forEach((r, i) => {
    const c = conf[i];
    if (!c) return;
    r.palette = PALETTES[pal];
    r.shape = [0, c.sweep, c.r0, c.r1];
    r.c = [2, c.mask, 0, c.sweep < Math.PI * 1.99 ? 1 : 0];
    r.b = [1, 1, 0, 0.6];
  });
  let t = 0;
  let end = -1;
  let spark = 0;
  fx.add((dt) => {
    t += dt;
    if (end < 0 && (!still() || t > 6)) end = t;
    const fade = end < 0 ? smooth(0, 0.08, t) : 1 - clamp01((t - end) / 0.18);
    const have = fx.posOf(id, tmp);
    rings.forEach((r, i) => {
      const c = conf[i];
      if (!c || !fx.ribbons.isCurrent(r, serials[i] ?? -1)) return;
      if (have) r.mesh.position.set(tmp.x, c.y, tmp.z);
      r.mesh.rotation.set(0, -t * c.speed, 0);
      r.a = [fade * c.alpha, end < 0 ? 0 : (1 - fade) * 0.7, t * 3, 1.2];
    });
    spark -= dt;
    if (have && end < 0 && spark <= 0) {
      spark = 0.03;
      const a = -t * 15 + rand(-0.4, 0.4);
      const rr = rand(1.6, 2.3);
      const sx = Math.sin(a);
      const sz = Math.cos(a);
      fx.glow.emit({
        mode: "streak", cell: CELL.streak, x: tmp.x + sx * rr, y: CHEST_Y + rand(-0.3, 0.3), z: tmp.z + sz * rr,
        vx: -sz * 9, vy: rand(0, 1.5), vz: sx * 9, drag: 4, life: 0.2, size0: 0.16, size1: 0.06, stretch: 0.05,
        color: PALETTES[pal].mid,
      });
    }
    if (end >= 0 && t - end >= 0.18) {
      rings.forEach((r, i) => {
        if (fx.ribbons.isCurrent(r, serials[i] ?? -1)) fx.ribbons.release(r);
      });
      return false;
    }
    return true;
  });
}

/** Truy Ảnh: vệt nối hai điểm, khói ở điểm đi, chớp ở điểm đến. */
export function onBlink(fx: FxCore, e: BlinkEvent): void {
  const ent = fx.entity(e.id);
  if (ent && ent.kind === "enemy") {
    enemyBlink(fx, e);
    return;
  }
  const pal = fx.paletteOf(e.id) === "bloodMoon" ? "bloodMoon" : "blood";
  const dx = e.toX - e.fromX;
  const dz = e.toZ - e.fromZ;
  const len = Math.hypot(dx, dz);
  const r = fx.ribbons.acquire("add");
  const rs = r.serial;
  r.palette = PALETTES[pal];
  r.shape = [1, Math.max(0.05, len), 0.7, 0];
  r.c = [Math.max(1, len / 2), MASK.line, 0, 1];
  r.b = [1, 1, 0, 0.7];
  r.mesh.position.set(e.fromX, CHEST_Y, e.fromZ);
  r.mesh.rotation.set(0, Math.atan2(dx, dz), 0);
  let t = 0;
  fx.add((dt) => {
    t += dt;
    if (!fx.ribbons.isCurrent(r, rs)) return false;
    const k = clamp01(t / 0.28);
    r.b[0] = easeOut(k / 0.25);
    r.a = [1 - smooth(0.5, 1, k), smooth(0.2, 1, k) * 0.8, t * 4, 1.3];
    if (k >= 1) {
      fx.ribbons.release(r);
      return false;
    }
    return true;
  });
  for (let i = 0; i < 4; i++) {
    fx.dust.emit({
      cell: CELL.smoke, x: e.fromX + rand(-0.3, 0.3), y: 0.6 + rand(0, 0.6), z: e.fromZ + rand(-0.3, 0.3), vy: rand(0.4, 1),
      life: rand(0.4, 0.6), size0: 1, size1: 1.8, rot: rand(0, 6), color: SMOKE, alpha: 0.6,
    });
  }
  fx.glow.emit({ cell: CELL.glow, x: e.toX, y: CHEST_Y, z: e.toZ, life: 0.18, size0: 1.6, size1: 2.6, color: PALETTES[pal].core, alpha: 0.9 });
  fx.glow.emit({ cell: CELL.spark, x: e.toX, y: CHEST_Y, z: e.toZ, life: 0.16, size0: 1.4, size1: 2.4, rot: rand(0, 6), color: PALETTES[pal].mid });
  fx.glow.emit({ mode: "flat", cell: CELL.shock, x: e.toX, y: GROUND_Y, z: e.toZ, life: 0.25, size0: 0.6, size1: 3, color: PALETTES[pal].mid, alpha: 0.9 });
}

/**
 * Quái dịch chuyển (boss2 Ảnh Sát Vô Danh, shadowStep): bóng người tím đen viền đỏ đứng lại chỗ cũ rồi tan,
 * dải bóng nối hai điểm, khói tím ở cả hai đầu.
 */
function enemyBlink(fx: FxCore, e: BlinkEvent): void {
  const R = fx.ramp.b;
  const dx = e.toX - e.fromX;
  const dz = e.toZ - e.fromZ;
  const len = Math.hypot(dx, dz);
  R.props.emit({
    mode: "upright", x: e.fromX, y: 0, z: e.fromZ, life: 0.7, size0: 2.3, size1: 2.5, pal: PALETTES.shade, frame: PROP.assassin,
    alpha: 0.85, alphaEnd: 0, dissolve: 0.02, dissolveEnd: 0.8,
  });
  R.propsAdd.emit({
    mode: "upright", x: e.fromX, y: 0, z: e.fromZ, life: 0.35, size0: 2.3, size1: 2.6, pal: PALETTES.shadeCut, frame: PROP.assassin, alpha: 0.5, alphaEnd: 0, dissolveEnd: 0.6,
  });
  // Hai bóng mờ dọc đường đi.
  for (let i = 1; i <= 2; i++) {
    const k = i / 3;
    R.props.emit({
      mode: "upright", x: e.fromX + dx * k, y: 0, z: e.fromZ + dz * k, life: 0.35, size0: 2.3, pal: PALETTES.shade, frame: PROP.assassin,
      alpha: 0.4, alphaEnd: 0, dissolve: 0.1, dissolveEnd: 0.8,
    });
  }
  const r = fx.ribbons.acquire("add");
  const rs = r.serial;
  r.palette = PALETTES.shadeCut;
  r.shape = [1, Math.max(0.05, len), 0.9, 0];
  r.c = [Math.max(1, len / 2), MASK.line, 0, 1];
  r.b = [1, 1, 0, 0.7];
  r.mesh.position.set(e.fromX, CHEST_Y, e.fromZ);
  r.mesh.rotation.set(0, Math.atan2(dx, dz), 0);
  let t = 0;
  fx.add((dt) => {
    t += dt;
    if (!fx.ribbons.isCurrent(r, rs)) return false;
    const k = clamp01(t / 0.3);
    r.b[0] = easeOut(k / 0.2);
    r.a = [1 - smooth(0.4, 1, k), smooth(0.2, 1, k) * 0.8, t * 4, 1.1];
    if (k >= 1) {
      fx.ribbons.release(r);
      return false;
    }
    return true;
  });
  for (const [x, z] of [[e.fromX, e.fromZ], [e.toX, e.toZ]] as Array<[number, number]>) {
    for (let i = 0; i < 3; i++) {
      R.smoke.emit({
        x: x + rand(-0.4, 0.4), y: rand(0.3, 1.1), z: z + rand(-0.4, 0.4), vy: rand(0.3, 0.8), life: rand(0.6, 0.8), size0: 0.8, size1: 1.6,
        rot: rand(0, 6), pal: PALETTES.shade, frame: 2, frames: 13, alpha: 0.7, alphaEnd: 0.2, dissolveEnd: 0.4,
      });
    }
  }
  fx.glow.emit({ cell: CELL.glow, x: e.toX, y: CHEST_Y, z: e.toZ, life: 0.16, size0: 1.4, size1: 2.4, color: PALETTES.shadeCut.mid, alpha: 0.8 });
  fx.glow.emit({ mode: "flat", cell: CELL.shock, x: e.toX, y: GROUND_Y, z: e.toZ, life: 0.25, size0: 0.6, size1: 2.6, color: PALETTES.shadeCut.mid, alpha: 0.7 });
}

/** Ấn đỏ nháy dưới chân mục tiêu vừa bị đánh dấu. Ký hiệu lâu dài do render lo. */
export function onMark(fx: FxCore, e: MarkEvent): void {
  const p = fx.glow.emit({ mode: "flat", cell: CELL.sigil, x: 0, y: GROUND_Y + 0.01, z: 0, life: 0.75, size0: 3.2, size1: 1.6, color: PALETTES.blood.mid, alpha: 1.2, alphaEnd: 0 });
  const serial = p.serial;
  const head = fx.glow.emit({ cell: CELL.glow, x: 0, y: 2.0, z: 0, life: 0.3, size0: 1.6, size1: 0.6, color: PALETTES.bloodMoon.mid, alpha: 0.9 });
  const hs = head.serial;
  const follow = (): boolean => {
    if (!fx.posOf(e.targetId, tmp)) return false;
    if (fx.glow.alive(p, serial)) {
      p.x = tmp.x;
      p.z = tmp.z;
    }
    if (fx.glow.alive(head, hs)) {
      head.x = tmp.x;
      head.z = tmp.z;
    }
    return fx.glow.alive(p, serial);
  };
  follow();
  fx.add(follow);
}

/** Bật, tắt Huyết Nguyệt Thực: trăng đỏ sau lưng, hào quang, nền tối ngả đỏ. */
export class EclipseFx {
  private readonly fx: FxCore;
  private readonly overlay: HTMLDivElement;
  private activeId: EntityId | null = null;
  private level = 0;
  private moon: Particle | null = null;
  private moonSerial = 0;
  private rays: Particle | null = null;
  private raysSerial = 0;
  private aura: Particle | null = null;
  private auraSerial = 0;
  private emberTimer = 0;
  private time = 0;

  constructor(fx: FxCore) {
    this.fx = fx;
    const div = document.createElement("div");
    div.style.cssText =
      "position:absolute;inset:0;pointer-events:none;opacity:0;" +
      "background:radial-gradient(ellipse at 50% 55%, rgba(70,0,8,0.05) 25%, rgba(45,0,6,0.5) 70%, rgba(20,0,4,0.78) 100%);";
    fx.ctx.uiRoot.insertBefore(div, fx.ctx.uiRoot.firstChild);
    this.overlay = div;
  }

  onEclipse(e: EclipseEvent): void {
    if (e.active) {
      this.activeId = e.id;
      if (!this.moon || !this.fx.glow.alive(this.moon, this.moonSerial)) {
        this.moon = this.fx.glow.emit({ cell: CELL.moon, x: 0, y: 4, z: 0, life: 1e6, size0: 8, color: PALETTES.bloodMoon.mid, alpha: 0, alphaEnd: 0 });
        this.moonSerial = this.moon.serial;
        this.rays = this.fx.glow.emit({ cell: CELL.rays, x: 0, y: 4, z: 0, life: 1e6, size0: 15, spin: 0.15, color: PALETTES.blood.mid, alpha: 0, alphaEnd: 0 });
        this.raysSerial = this.rays.serial;
        this.aura = this.fx.glow.emit({ mode: "flat", cell: CELL.shock, x: 0, y: GROUND_Y, z: 0, life: 1e6, size0: 3.2, color: PALETTES.bloodMoon.mid, alpha: 0, alphaEnd: 0 });
        this.auraSerial = this.aura.serial;
      }
      if (this.fx.posOf(e.id, tmp)) {
        for (let i = 0; i < 3; i++) {
          this.fx.glow.emit({ mode: "flat", cell: CELL.shock, x: tmp.x, y: GROUND_Y, z: tmp.z, life: 0.5 + i * 0.15, size0: 0.5, size1: 9 + i * 3, color: PALETTES.bloodMoon.mid, alpha: 1 });
        }
      }
    } else if (e.id === this.activeId) {
      this.activeId = null;
    }
  }

  update(dt: number): void {
    this.time += dt;
    const ent = this.activeId !== null ? this.fx.entity(this.activeId) : undefined;
    const on = !!ent && ent.kind === "player" && ent.eclipseTicks > 0;
    if (!on && this.activeId !== null && !ent) this.activeId = null;
    const target = on ? 1 : 0;
    this.level += (target - this.level) * (1 - Math.exp(-dt * (on ? 4 : 3)));
    if (Math.abs(this.level - target) < 0.002) this.level = target;
    this.overlay.style.opacity = this.level.toFixed(3);
    const glow = this.fx.glow;
    const have = this.activeId !== null && this.fx.posOf(this.activeId, tmp);
    const pulse = 0.85 + Math.sin(this.time * 5) * 0.15;
    if (this.moon && glow.alive(this.moon, this.moonSerial)) {
      if (have) {
        // Sau lưng hero: lùi xa về +Z (lên màn hình) và nâng cao, quái đứng gần sẽ che trăng.
        this.moon.x = tmp.x;
        this.moon.z = tmp.z + 7;
        this.moon.y = 2.8;
      }
      this.moon.a0 = this.moon.a1 = this.level * 0.6;
    }
    if (this.rays && glow.alive(this.rays, this.raysSerial)) {
      this.rays.x = this.moon?.x ?? 0;
      this.rays.y = (this.moon?.y ?? 4) - 0.05;
      this.rays.z = (this.moon?.z ?? 0) + 0.05;
      this.rays.a0 = this.rays.a1 = this.level * 0.35;
    }
    if (this.aura && glow.alive(this.aura, this.auraSerial)) {
      if (have) {
        this.aura.x = tmp.x;
        this.aura.z = tmp.z;
      }
      this.aura.size0 = this.aura.size1 = 3 * pulse;
      this.aura.a0 = this.aura.a1 = this.level * 0.7 * pulse;
    }
    if (on && have) {
      this.emberTimer -= dt;
      if (this.emberTimer <= 0) {
        this.emberTimer = 0.05;
        const a = Math.random() * Math.PI * 2;
        const rr = rand(0.3, 1.2);
        glow.emit({
          cell: CELL.ember, x: tmp.x + Math.sin(a) * rr, y: rand(0.1, 1.2), z: tmp.z + Math.cos(a) * rr, vy: rand(1, 2.2),
          life: rand(0.5, 0.9), size0: rand(0.12, 0.22), size1: 0.03, color: PALETTES.bloodMoon.mid, alpha: 1,
        });
      }
    }
    if (this.level === 0 && !on) this.dropSprites();
  }

  private dropSprites(): void {
    const glow = this.fx.glow;
    if (this.moon && glow.alive(this.moon, this.moonSerial)) glow.kill(this.moon);
    if (this.rays && glow.alive(this.rays, this.raysSerial)) glow.kill(this.rays);
    if (this.aura && glow.alive(this.aura, this.auraSerial)) glow.kill(this.aura);
    this.moon = this.rays = this.aura = null;
  }

  dispose(): void {
    this.dropSprites();
    this.overlay.remove();
  }
}

/** Vỡ giáp: mảnh văng, vòng chấn trắng xanh. */
export function onArmorBreak(fx: FxCore, e: ArmorBreakEvent): void {
  if (!fx.posOf(e.id, tmp)) return;
  const x = tmp.x;
  const z = tmp.z;
  fx.glow.emit({ cell: CELL.glow, x, y: CHEST_Y, z, life: 0.2, size0: 2.2, size1: 3.4, color: PALETTES.ice.core, alpha: 1 });
  fx.glow.emit({ cell: CELL.shock, x, y: CHEST_Y, z, life: 0.3, size0: 0.8, size1: 4, color: PALETTES.ice.mid, alpha: 1 });
  fx.glow.emit({ cell: CELL.spark, x, y: CHEST_Y, z, life: 0.22, size0: 2, size1: 3.2, rot: rand(0, 6), color: PALETTES.ice.mid });
  for (let i = 0; i < 16; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rand(3, 9);
    fx.dust.emit({
      cell: CELL.shard, x, y: CHEST_Y, z, vx: Math.sin(a) * sp, vy: rand(2, 7), vz: Math.cos(a) * sp, gravity: 18, drag: 0.8,
      life: rand(0.6, 1.0), size0: rand(0.5, 0.8), size1: 0.35, rot: rand(0, 6), spin: rand(-14, 14),
      color: i % 2 ? PALETTES.bone.mid : PALETTES.ice.mid, alpha: 1, alphaEnd: 0.4,
    });
  }
  const me = fx.ctx.sim.getPlayerEntity(fx.ctx.localPlayer);
  if (me && Math.hypot(me.x - x, me.z - z) < 8) fx.ctx.view.addTrauma(0.25);
}

/** Quái xuất hiện: vòng tối loang dưới đất và khói bốc. */
export function onEnemySpawn(fx: FxCore, e: SpawnEvent): void {
  if (e.kind !== "enemy") return;
  const r = fx.ribbons.acquire("alpha");
  const rs = r.serial;
  r.palette = PALETTES.shadow;
  r.c = [2, MASK.disc, 1, 0];
  r.b = [1, 1, 0, 0.5];
  r.mesh.position.set(e.x, GROUND_Y, e.z);
  let t = 0;
  fx.add((dt) => {
    t += dt;
    if (!fx.ribbons.isCurrent(r, rs)) return false;
    const k = clamp01(t / 0.8);
    const rad = 0.3 + easeOut(k / 0.4) * 1.3;
    r.shape = [0, Math.PI * 2, 0, rad];
    r.mesh.rotation.y = t * 2;
    r.a = [1 - smooth(0.6, 1, k), 0, t, 1];
    if (k >= 1) {
      fx.ribbons.release(r);
      return false;
    }
    return true;
  });
  fx.glow.emit({ mode: "flat", cell: CELL.ring, x: e.x, y: GROUND_Y + 0.01, z: e.z, life: 0.6, size0: 0.4, size1: 3.2, color: PALETTES.shadow.mid, alpha: 0.6 });
  for (let i = 0; i < 3; i++) {
    fx.dust.emit({
      cell: CELL.smoke, x: e.x + rand(-0.4, 0.4), y: 0.3, z: e.z + rand(-0.4, 0.4), vy: rand(0.6, 1.4),
      life: rand(0.6, 0.9), size0: 0.9, size1: 1.8, rot: rand(0, 6), color: SMOKE, alpha: 0.7,
    });
  }
}

/** Quái chết: khói tan. Nổ vụn đã làm ở hit killed. */
export function onDeath(fx: FxCore, e: DeathEvent): void {
  // Sim đã xóa quái trong cùng tick nên thường không còn đọc được thực thể, lấy vị trí xác từ render.
  const ent = fx.entity(e.id);
  if (ent && ent.kind === "player") return;
  if (!fx.posOf(e.id, tmp)) return;
  for (let i = 0; i < 5; i++) {
    fx.dust.emit({
      cell: CELL.smoke, x: tmp.x + rand(-0.5, 0.5), y: rand(0.2, 0.9), z: tmp.z + rand(-0.5, 0.5),
      vx: rand(-0.4, 0.4), vy: rand(0.5, 1.3), vz: rand(-0.4, 0.4), drag: 1, life: rand(0.7, 1.1),
      size0: rand(0.8, 1.2), size1: rand(1.8, 2.6), rot: rand(0, 6), spin: rand(-1, 1), color: SMOKE, alpha: 0.75, fadeIn: 0.1,
    });
  }
}
