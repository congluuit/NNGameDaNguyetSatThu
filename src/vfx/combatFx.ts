import type { HitEvent, HitShape, SwingEvent, TelegraphEvent } from "../sim/core/events";
import { CHEST_Y, GROUND_Y, clamp01, easeOut, rand, smooth } from "./core";
import type { FxCore } from "./core";
import { PALETTES } from "./palettes";
import type { PaletteName, Rgb } from "./palettes";
import { MASK } from "./ribbons";
import type { Ribbon } from "./ribbons";
import { PROP } from "./rampSprites";
import { CELL } from "./textures";

/*
 * Hiệu ứng chiến đấu chính: vệt chém (swing), tia trúng (hit), vạch cảnh báo (telegraph).
 */

const BIG_MOVES = new Set(["atk4", "eclipseFinisher", "whirl"]);
/** Nghiêng mặt phẳng vệt chém theo đòn cho đỡ đều tay (radian, quanh trục tới). */
const TILT: Record<string, number> = { atk1: 0.22, atk2: -0.24, atk3: 0.12, atk4: 0, crescent: 0.2 };
/** Đòn quét từ phải sang trái (lật u). */
const FLIP: Record<string, number> = { atk1: 0, atk2: 1, atk3: 0, atk4: 1, crescent: 0, eclipseFinisher: 0 };

const STEEL: Rgb = { r: 0.7, g: 0.9, b: 1.2 };
const DARK_BLOOD: Rgb = { r: 0.55, g: 0.02, b: 0.04 };
const CHUNK: Rgb = { r: 0.75, g: 0.06, b: 0.08 };
const TELE_RED: Rgb = { r: 0.95, g: 0.1, b: 0.06 };
/** Quái cầm khiên chặn phía trước (frontGuard). Đòn bị chặn đến với armored = true dù không còn giáp cứng. */
const SHIELD_ARCHETYPES = new Set(["shieldGuard", "elite3"]);
/** Quái nhảy vồ: nhát swing của chúng xảy ra ở điểm rơi. */
const LEAP_ARCHETYPES = new Set(["leaper"]);

const tmpPos = { x: 0, z: 0 };

function yawOf(dx: number, dz: number): number {
  return Math.atan2(dx, dz);
}

/** Đặt hình dạng HitShape lên một dải (cung, vòng, vệt thẳng). Trả về tâm lệch theo hướng (circle.forward). */
function applyShape(r: Ribbon, shape: HitShape, scale: number, innerFrac: number): number {
  switch (shape.kind) {
    case "arc": {
      const ang = Math.min(Math.PI * 2, (shape.angleDeg * Math.PI) / 180);
      r.shape = [0, ang * 1.08, shape.radius * innerFrac * scale, shape.radius * scale];
      return 0;
    }
    case "circle":
      r.shape = [0, Math.PI * 2, shape.radius * innerFrac * scale, shape.radius * scale];
      return shape.forward;
    case "rect":
      r.shape = [1, shape.length * scale, shape.width * scale, 0];
      return 0;
  }
}

export function onSwing(fx: FxCore, e: SwingEvent): void {
  const ent = fx.entity(e.id);
  const pal = fx.paletteOf(e.id);
  const big = BIG_MOVES.has(e.moveId);
  const isFinisher = e.moveId === "eclipseFinisher";
  const isEnemy = ent?.kind === "enemy";
  const life = isFinisher ? 0.42 : big ? 0.26 : 0.19;
  const flip = ((FLIP[e.moveId] ?? 0) + e.hitIndex) % 2;
  const tilt = (TILT[e.moveId] ?? 0) * (flip ? -1 : 1);
  const yaw = yawOf(e.dirX, e.dirZ);
  const taper = e.shape.kind === "circle" || (e.shape.kind === "arc" && e.shape.angleDeg >= 330) ? 0 : 1;
  if (ent && ent.kind === "enemy" && (LEAP_ARCHETYPES.has(ent.archetype) || e.moveId.toLowerCase().includes("leap"))) {
    landingDust(fx, e.x, e.z, ent.archetype === "leaper" ? 1 : 1.5);
  }

  const main = fx.ribbons.acquire("add");
  const fwd = applyShape(main, e.shape, big ? 1.08 : 1.2, e.shape.kind === "circle" ? 0.45 : 0.32);
  main.palette = PALETTES[pal];
  main.c = [1.5, e.shape.kind === "rect" ? MASK.line : MASK.slash, 0, taper];
  main.b = [0, 1, flip, 0.55];
  main.mesh.rotation.set(0, yaw, tilt);
  const serial = main.serial;

  // Lớp quầng rộng mờ cho đòn lớn, và cho mọi đòn của vũ khí bậc ánh sáng cao nhất (src/data/gearLook.ts).
  let halo: Ribbon | null = null;
  let haloSerial = 0;
  if ((big || fx.weaponTier(e.id) >= 5) && e.shape.kind !== "rect") {
    halo = fx.ribbons.acquire("add");
    applyShape(halo, e.shape, 1.22, 0.15);
    halo.palette = PALETTES[pal];
    halo.c = [1, MASK.band, 0, taper];
    halo.b = [0, 1.1, flip, 0.8];
    halo.mesh.rotation.set(0, yaw, tilt);
    haloSerial = halo.serial;
  }

  // Vệt quét dưới đất cho đòn lớn: giúp nhìn rõ tầm đánh từ góc trên xuống.
  let ground: Ribbon | null = null;
  let groundSerial = 0;
  if (big) {
    ground = fx.ribbons.acquire("add");
    applyShape(ground, e.shape, 1.0, e.shape.kind === "circle" ? 0.62 : 0.0);
    ground.palette = PALETTES[pal];
    ground.c = [1, MASK.band, 0, taper];
    ground.b = [0, 1.2, flip, 0.4];
    ground.mesh.rotation.set(0, yaw, 0);
    groundSerial = ground.serial;
  }

  let t = 0;
  const intensity = isEnemy ? 0.85 : big ? 1.4 : 1.25;
  const place = (r: Ribbon, y: number): void => {
    let x = e.x;
    let z = e.z;
    if (fx.posOf(e.id, tmpPos)) {
      x = tmpPos.x;
      z = tmpPos.z;
    }
    r.mesh.position.set(x + e.dirX * fwd, y, z + e.dirZ * fwd);
  };

  fx.add((dt) => {
    t += dt;
    const k = clamp01(t / life);
    const head = easeOut(k / 0.5);
    const fade = 1 - smooth(0.6, 1, k);
    const dissolve = smooth(0.45, 1, k) * 0.85;
    if (fx.ribbons.isCurrent(main, serial)) {
      place(main, CHEST_Y);
      main.b[0] = head;
      // Vòng tròn đầy: đuôi trải đúng phần đã lộ, để mép đầu vòng không thành đường cắt thẳng.
      if (e.shape.kind === "circle") main.b[1] = Math.max(0.05, head);
      main.a = [fade, dissolve, k * 1.6, intensity];
    }
    if (halo && fx.ribbons.isCurrent(halo, haloSerial)) {
      place(halo, CHEST_Y - 0.05);
      halo.b[0] = head;
      if (e.shape.kind === "circle") halo.b[1] = Math.max(0.05, head);
      halo.a = [fade * 0.55, dissolve * 0.8, k * 2.2, intensity];
    }
    if (ground && fx.ribbons.isCurrent(ground, groundSerial)) {
      place(ground, GROUND_Y + 0.01);
      ground.b[0] = head;
      if (e.shape.kind === "circle") ground.b[1] = Math.max(0.05, head);
      ground.a = [fade * (e.shape.kind === "circle" ? 0.4 : 0.7), dissolve, k * 1.2, 0.9];
    }
    if (k >= 1) {
      if (fx.ribbons.isCurrent(main, serial)) fx.ribbons.release(main);
      if (halo && fx.ribbons.isCurrent(halo, haloSerial)) fx.ribbons.release(halo);
      if (ground && fx.ribbons.isCurrent(ground, groundSerial)) fx.ribbons.release(ground);
      return false;
    }
    return true;
  });

  // Tia lửa văng dọc mép vệt ở đòn lớn.
  if (big && !isEnemy && e.shape.kind !== "rect") {
    const n = isFinisher ? 26 : 12;
    const radius = e.shape.radius;
    const sweep = e.shape.kind === "arc" ? (e.shape.angleDeg * Math.PI) / 180 : Math.PI * 2;
    const cx = e.x + e.dirX * fwd;
    const cz = e.z + e.dirZ * fwd;
    const c = PALETTES[pal].mid;
    for (let i = 0; i < n; i++) {
      const a = yaw + (Math.random() - 0.5) * sweep;
      const dx = Math.sin(a);
      const dz = Math.cos(a);
      const sp = rand(5, 11);
      fx.glow.emit({
        mode: "streak", cell: CELL.streak, x: cx + dx * radius * 0.9, y: CHEST_Y, z: cz + dz * radius * 0.9,
        vx: dx * sp + dz * sp * 0.6 * (flip ? 1 : -1), vy: rand(0.5, 3), vz: dz * sp - dx * sp * 0.6 * (flip ? 1 : -1),
        drag: 5, gravity: 4, life: rand(0.18, 0.32), size0: 0.22, size1: 0.1, stretch: 0.06, color: c, alpha: 1,
      });
    }
  }

  if (isFinisher) {
    // Sóng chấn quét toàn màn.
    const ring = fx.ribbons.acquire("add");
    const rs = ring.serial;
    ring.palette = PALETTES[pal];
    ring.c = [3, MASK.band, 0, 0];
    ring.b = [1, 1, 0, 0.5];
    const reach = e.shape.kind === "rect" ? e.shape.length : e.shape.radius;
    let tr = 0;
    fx.add((dt) => {
      tr += dt;
      const k = clamp01(tr / 0.55);
      if (!fx.ribbons.isCurrent(ring, rs)) return false;
      const r = 0.5 + easeOut(k) * reach * 1.25;
      ring.shape = [0, Math.PI * 2, r * 0.82, r];
      ring.mesh.position.set(e.x, GROUND_Y + 0.02, e.z);
      ring.a = [1 - smooth(0.5, 1, k), smooth(0.3, 1, k) * 0.7, k, 1.4];
      if (k >= 1) {
        fx.ribbons.release(ring);
        return false;
      }
      return true;
    });
    if (fx.isLocalPlayer(e.id)) fx.ctx.view.addTrauma(0.7);
  }
}

/** Màu tia trúng theo loại cú trúng. */
function hitColor(fx: FxCore, e: HitEvent): { pal: PaletteName; spark: Rgb } {
  if (e.armored) return { pal: "ice", spark: STEEL };
  if (e.crit) return { pal: "fire", spark: PALETTES.fire.mid };
  const pal = fx.paletteOf(e.sourceId);
  return { pal, spark: PALETTES[pal].mid };
}

/** Bụi chỗ rơi của cú nhảy vồ: bụi cuộn tỏa vòng, đá vụn nảy, vòng chấn đất. */
export function landingDust(fx: FxCore, x: number, z: number, scale: number): void {
  const R = fx.ramp.b;
  const n = 6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand(-0.3, 0.3);
    const sp = rand(1.5, 3) * scale;
    R.smoke.emit({
      x: x + Math.sin(a) * 0.4 * scale, y: 0.25, z: z + Math.cos(a) * 0.4 * scale, vx: Math.sin(a) * sp, vy: rand(0.2, 0.6), vz: Math.cos(a) * sp, drag: 3,
      life: rand(0.8, 1.1), size0: 1.0 * scale, size1: 2.0 * scale, rot: rand(0, 6), spin: rand(-0.8, 0.8), pal: PALETTES.bone, frame: 1, frames: 15, alpha: 0.85, alphaEnd: 0.4, dissolveEnd: 0.4,
    });
  }
  R.smoke.emit({ mode: "flat", x, y: GROUND_Y + 0.03, z, life: 0.9, size0: 1.2 * scale, size1: 3 * scale, rot: rand(0, 6), pal: PALETTES.bone, frame: 3, frames: 12, alpha: 0.7, alphaEnd: 0, dissolveEnd: 0.3 });
  for (let i = 0; i < 5; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rand(1.5, 3.5);
    R.props.emit({
      x, y: 0.15, z, vx: Math.sin(a) * sp, vy: rand(2.5, 4.5), vz: Math.cos(a) * sp, gravity: 18, life: rand(0.5, 0.75),
      size0: rand(0.18, 0.3) * scale, size1: 0.12, rot: rand(0, 6), spin: rand(-10, 10), pal: PALETTES.stone, frame: PROP.pebbles, alpha: 1, alphaEnd: 0.5,
    });
  }
  // Vòng chấn mảnh nở nhanh trên đất.
  fx.glow.emit({ mode: "flat", cell: CELL.shock, x, y: GROUND_Y + 0.02, z, life: 0.3, size0: 0.6, size1: 3.2 * scale, color: PALETTES.bone.mid, alpha: 0.6 });
  const me = fx.ctx.sim.getPlayerEntity(fx.ctx.localPlayer);
  if (me && Math.hypot(me.x - x, me.z - z) < 5) fx.ctx.view.addTrauma(0.15 * scale);
}

/** Đòn bị khiên chặn: cung sáng vàng đồng phía trước khiên, tia lửa kim loại bắn ngược về người đánh. */
function onGuard(fx: FxCore, e: HitEvent): void {
  const y = CHEST_Y - 0.1;
  let dx = e.dirX;
  let dz = e.dirZ;
  const dl = Math.hypot(dx, dz);
  if (dl < 1e-3) {
    const s = fx.entity(e.sourceId);
    dx = s ? s.x - e.x : 0;
    dz = s ? s.z - e.z : -1;
  } else {
    // Hướng đẩy là từ người đánh tới mục tiêu: khiên quay về phía ngược lại.
    dx = -dx;
    dz = -dz;
  }
  const l = Math.hypot(dx, dz) || 1;
  dx /= l;
  dz /= l;
  const yaw = Math.atan2(dx, dz);
  const arc = fx.ribbons.acquire("add");
  const as = arc.serial;
  arc.palette = PALETTES.guard;
  arc.shape = [0, Math.PI * 0.75, 0.75, 1.05];
  arc.c = [2, MASK.band, 0, 1];
  arc.b = [1, 1, 0, 0.5];
  arc.mesh.position.set(e.x, CHEST_Y, e.z);
  arc.mesh.rotation.set(0, yaw, 0);
  let t = 0;
  fx.add((dt) => {
    t += dt;
    if (!fx.ribbons.isCurrent(arc, as)) return false;
    const k = clamp01(t / 0.2);
    arc.a = [1 - smooth(0.3, 1, k), smooth(0.2, 1, k) * 0.6, t * 3, 1.5];
    arc.shape[2] = 0.75 + k * 0.25;
    arc.shape[3] = 1.05 + k * 0.3;
    if (k >= 1) {
      fx.ribbons.release(arc);
      return false;
    }
    return true;
  });
  const fxp = e.x + dx * 0.9;
  const fzp = e.z + dz * 0.9;
  const p = fx.towardCamera(fxp, y, fzp, 0.4);
  fx.glow.emit({ cell: CELL.spark, x: p.x, y: p.y, z: p.z, life: 0.12, size0: 1.2, size1: 2.0, rot: rand(0, 6), color: PALETTES.guard.core, alpha: 1 });
  fx.glow.emit({ cell: CELL.glow, x: p.x, y: p.y, z: p.z, life: 0.1, size0: 1.0, size1: 1.6, color: PALETTES.guard.mid, alpha: 0.9 });
  const n = e.weight === 2 ? 14 : e.weight === 1 ? 10 : 7;
  for (let i = 0; i < n; i++) {
    const a = yaw + (Math.random() - 0.5) * 2.0;
    const sp = rand(7, 14);
    fx.glow.emit({
      mode: "streak", cell: CELL.streak, x: p.x, y: p.y, z: p.z, vx: Math.sin(a) * sp, vy: rand(1, 5), vz: Math.cos(a) * sp,
      drag: 2, gravity: 18, life: rand(0.2, 0.38), size0: 0.13, size1: 0.05, stretch: 0.03, color: i % 3 ? PALETTES.guard.mid : PALETTES.guard.core, alpha: 1,
    });
  }
  if (fx.isLocalPlayer(e.sourceId)) fx.ctx.view.addTrauma(0.12);
}

/** Đòn trúng khiên (không phải giáp cứng): mục tiêu là quái hết giáp, loại khiên hoặc vốn không có giáp. */
function isGuardHit(fx: FxCore, e: HitEvent): boolean {
  if (!e.armored) return false;
  const t = fx.entity(e.targetId);
  if (!t || t.kind !== "enemy" || t.armor > 0) return false;
  return t.maxArmor === 0 || SHIELD_ARCHETYPES.has(t.archetype);
}

export function onHit(fx: FxCore, e: HitEvent): void {
  if (isGuardHit(fx, e)) {
    fx.hitsThisFrame++;
    onGuard(fx, e);
    return;
  }
  fx.hitsThisFrame++;
  const detail = fx.hitsThisFrame <= 10 ? 1 : fx.hitsThisFrame <= 24 ? 0.4 : 0.15;
  const target = fx.entity(e.targetId);
  const targetIsPlayer = target?.kind === "player";
  const { pal, spark } = hitColor(fx, e);
  const w = e.weight;
  const scale = (w === 0 ? 1 : w === 1 ? 1.3 : 1.7) * (e.crit ? 1.45 : 1);
  // Dời điểm trúng về phía camera để chớp sáng không bị thân mục tiêu che.
  const hp = fx.towardCamera(e.x, CHEST_Y - 0.1, e.z, 0.75);
  const hx = hp.x;
  const y = hp.y;
  const hz = hp.z;
  let dx = e.dirX;
  let dz = e.dirZ;
  const dl = Math.hypot(dx, dz);
  const hasDir = dl > 1e-3;
  if (hasDir) {
    dx /= dl;
    dz /= dl;
  }

  // Chớp sáng và sao tia ở điểm trúng.
  fx.glow.emit({
    cell: CELL.glow, x: hx, y, z: hz, life: 0.12, size0: 1.1 * scale, size1: 1.6 * scale,
    color: e.armored ? STEEL : PALETTES[pal].core, alpha: 0.9,
  });
  fx.glow.emit({
    cell: CELL.spark, x: hx, y, z: hz, life: e.crit ? 0.2 : 0.13, size0: 1.0 * scale, size1: 1.9 * scale,
    rot: rand(0, Math.PI * 2), color: spark, alpha: 1,
  });

  if (e.armored) {
    fx.glow.emit({ cell: CELL.ring, x: hx, y, z: hz, life: 0.14, size0: 0.5, size1: 1.8, color: STEEL, alpha: 1 });
    fx.glow.emit({ cell: CELL.spark, x: hx, y, z: hz, life: 0.1, size0: 1.6, size1: 2.2, rot: rand(0, 6), color: { r: 1.3, g: 1.4, b: 1.6 }, alpha: 1 });
  }

  // Nhát chém cắt ngang mục tiêu (kiểu vạch sáng vuông góc với hướng đòn).
  if (hasDir && !e.armored) {
    const px = -dz;
    const pz = dx;
    fx.glow.emit({
      mode: "streak", cell: CELL.streak, x: hx, y, z: hz, vx: px * 0.5, vz: pz * 0.5,
      life: 0.14, size0: 0.35 * scale, size1: 0.2 * scale, stretch: 3.2 * scale, color: spark, alpha: 1,
    });
  }

  // Tia văng theo hướng đòn.
  const n = Math.round((w === 0 ? 4 : w === 1 ? 7 : 11) * (e.crit ? 1.5 : 1) * (e.armored ? 1.4 : 1) * detail);
  for (let i = 0; i < n; i++) {
    let a: number;
    if (hasDir) a = Math.atan2(dx, dz) + (Math.random() - 0.5) * (e.armored ? 2.2 : 1.4);
    else a = Math.random() * Math.PI * 2;
    const sp = e.armored ? rand(8, 16) : rand(5, 12) * (0.8 + w * 0.2);
    fx.glow.emit({
      mode: "streak", cell: CELL.streak, x: hx, y, z: hz,
      vx: Math.sin(a) * sp, vy: rand(0.5, 4), vz: Math.cos(a) * sp,
      drag: e.armored ? 2.5 : 5, gravity: e.armored ? 14 : 7, life: rand(0.14, 0.3),
      size0: 0.16 * scale, size1: 0.06, stretch: e.armored ? 0.035 : 0.05, color: spark, alpha: 1,
    });
  }

  // Máu bắn (trộn alpha) với đòn vừa và nặng trúng thịt.
  if (!e.armored && w >= 1 && detail >= 0.4) {
    const drops = w === 2 ? 6 : 3;
    for (let i = 0; i < drops; i++) {
      const a = hasDir ? Math.atan2(dx, dz) + (Math.random() - 0.5) * 1.2 : Math.random() * Math.PI * 2;
      const sp = rand(2, 6);
      fx.dust.emit({
        cell: CELL.ember, x: hx, y, z: hz, vx: Math.sin(a) * sp, vy: rand(1, 3.5), vz: Math.cos(a) * sp,
        gravity: 14, drag: 1.5, life: rand(0.35, 0.6), size0: rand(0.2, 0.32), size1: 0.12, color: DARK_BLOOD, alpha: 0.95, alphaEnd: 0.6,
      });
    }
  }

  // Đánh lén: hai vạch đỏ thẫm bắt chéo và vòng tối dưới chân.
  if (e.backstab) {
    for (const s of [1, -1]) {
      fx.glow.emit({
        mode: "streak", cell: CELL.streak, x: hx, y: y + 0.1, z: hz, vx: s * 0.35, vy: 0.35,
        life: 0.22, size0: 0.4, size1: 0.25, stretch: 4.5, color: PALETTES.bloodMoon.mid, alpha: 1,
      });
    }
    fx.glow.emit({
      mode: "flat", cell: CELL.shock, x: e.x, y: GROUND_Y, z: e.z, life: 0.3, size0: 0.8, size1: 2.6,
      color: PALETTES.blood.mid, alpha: 0.9,
    });
  }

  // Chí mạng: vòng chấn cam.
  if (e.crit && detail >= 0.4) {
    fx.glow.emit({ cell: CELL.shock, x: hx, y, z: hz, life: 0.22, size0: 0.6, size1: 2.8, color: PALETTES.fire.mid, alpha: 0.9 });
  }

  // Giết: nổ vụn.
  if (e.killed) {
    const chunks = Math.max(3, Math.round(9 * detail));
    for (let i = 0; i < chunks; i++) {
      const a = Math.random() * Math.PI * 2;
      const bias = hasDir ? 3 : 0;
      const sp = rand(2, 7);
      fx.dust.emit({
        cell: CELL.shard, x: hx, y, z: hz, vx: Math.sin(a) * sp + dx * bias, vy: rand(2, 6), vz: Math.cos(a) * sp + dz * bias,
        gravity: 16, drag: 1, life: rand(0.5, 0.9), size0: rand(0.6, 0.95), size1: 0.4, rot: rand(0, 6), spin: rand(-12, 12),
        color: i % 3 === 0 ? PALETTES.shadow.mid : CHUNK, alpha: 1, alphaEnd: 0.3,
      });
    }
    for (let i = 0; i < Math.round(10 * detail); i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = rand(3, 9);
      fx.glow.emit({
        cell: CELL.ember, x: hx, y, z: hz, vx: Math.sin(a) * sp + dx * 2, vy: rand(1, 5), vz: Math.cos(a) * sp + dz * 2,
        gravity: 10, drag: 2, life: rand(0.3, 0.55), size0: rand(0.15, 0.28), size1: 0.04, color: PALETTES[pal].mid, alpha: 1,
      });
    }
    if (detail >= 1) fx.glow.emit({ cell: CELL.shock, x: hx, y, z: hz, life: 0.25, size0: 0.5, size1: 3.2, color: PALETTES[pal].mid, alpha: 0.9 });
    fx.glow.emit({ cell: CELL.glow, x: hx, y, z: hz, life: 0.2, size0: 1.6 * scale, size1: 2.6 * scale, color: PALETTES[pal].mid, alpha: 0.8 });
  }

  // Người chơi trúng đòn: chớp đỏ lớn hơn.
  if (targetIsPlayer) {
    fx.glow.emit({ cell: CELL.shock, x: hx, y, z: hz, life: 0.25, size0: 0.8, size1: 2.6, color: PALETTES.blood.mid, alpha: 0.9 });
  }

  // Rung camera: chỉ đòn liên quan tới người chơi tại máy này.
  if (fx.isLocalPlayer(e.targetId)) {
    fx.ctx.view.addTrauma(0.4);
  } else if (fx.isLocalPlayer(e.sourceId) || isLocalProjectile(fx, e.sourceId)) {
    const base = w === 0 ? 0.08 : w === 1 ? 0.18 : 0.35;
    fx.ctx.view.addTrauma((base + (e.crit ? 0.06 : 0)) * (detail < 1 ? 0.5 : 1));
  }
}

function isLocalProjectile(fx: FxCore, id: number): boolean {
  const e = fx.entity(id);
  return !!e && e.kind === "projectile" && fx.isLocalPlayer(e.ownerId);
}

const facing = { x: 0, z: 1 };

export function onTelegraph(fx: FxCore, e: TelegraphEvent): void {
  const r = fx.ribbons.acquire("tele");
  const serial = r.serial;
  const shape = e.shape;
  let fwd = 0;
  switch (shape.kind) {
    case "arc": {
      const ang = Math.min(Math.PI * 2, (shape.angleDeg * Math.PI) / 180);
      r.shape = [0, ang, 0, shape.radius];
      r.teleE = [1, ang < Math.PI * 1.99 ? 1 : 0, 0, 0];
      r.teleA = [0, 0, 1, 0];
      break;
    }
    case "circle":
      r.shape = [0, Math.PI * 2, 0, shape.radius];
      r.teleE = [1, 0, 0, 0];
      r.teleA = [0, 0, 1, 0];
      fwd = shape.forward;
      break;
    case "rect":
      r.shape = [1, shape.length, shape.width, 0];
      r.teleE = [0, 0, 1, 1];
      r.teleA = [0, 0, 1, 1];
      break;
  }
  r.teleColor = TELE_RED;
  const dur = Math.max(0.05, e.ticks / 60);
  let x = e.x;
  let z = e.z;
  let dirX = e.dirX;
  let dirZ = e.dirZ;
  let t = 0;
  let flash = -1;
  const place = (): void => {
    r.mesh.position.set(x + dirX * fwd, GROUND_Y, z + dirZ * fwd);
    r.mesh.rotation.set(0, yawOf(dirX, dirZ), 0);
  };
  place();
  fx.add((dt) => {
    if (!fx.ribbons.isCurrent(r, serial)) return false;
    t += dt;
    const ent = fx.entity(e.id);
    if (flash < 0) {
      if (!ent || (ent.kind === "enemy" && ent.state !== "windup")) {
        // Đòn đã ra thì chớp, bị ngắt (choáng, chết) thì tắt ngay.
        if (ent && ent.kind === "enemy" && ent.state === "strike") flash = 0;
        else {
          fx.ribbons.release(r);
          return false;
        }
      } else if (t >= dur + 0.25) {
        flash = 0;
      }
    }
    if (e.attached && ent && flash < 0) {
      if (fx.posOf(e.id, tmpPos)) {
        x = tmpPos.x;
        z = tmpPos.z;
      }
      fx.facingOf(ent, facing);
      dirX = facing.x;
      dirZ = facing.z;
    }
    place();
    if (flash >= 0) {
      flash += dt;
      const k = clamp01(flash / 0.12);
      r.teleA[0] = 1;
      r.teleA[1] = 1 - k;
      r.teleA[2] = 1 - k * k;
      if (k >= 1) {
        fx.ribbons.release(r);
        return false;
      }
    } else {
      r.teleA[0] = clamp01(t / dur);
      r.teleA[1] = 0;
      r.teleA[2] = smooth(0, 0.08, t);
    }
    return true;
  });
}
