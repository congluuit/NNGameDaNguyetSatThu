// Ngoại hình theo trang bị của một nhân vật: áp HeroLook (src/data/gearLook.ts) lên vật liệu riêng của
// bản sao (lưỡi, thân), dựng đai vải, bùa treo hông, vệt sáng theo lưỡi, và tính vị trí hai lưỡi liềm
// trong thế giới mỗi khung cho vfx tỏa hạt. Đổi đồ (tham chiếu look đổi, nội dung khác) thì chớp sáng.
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3, type Vector4 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { RARITIES } from "../../data/equipment";
import {
  ARMOR_STYLE,
  CHARM_STYLE,
  HELM_STYLE,
  WEAPON_STYLE,
  hexRgb,
  lookKey,
  pieceGlow,
  type HeroLook,
  type WeaponStyle,
} from "../../data/gearLook";
import type { GearView } from "../../game/context";
import type { PlayerEntity } from "../../sim/core/entity";
import type { OutlineManager } from "../outline/outline";
import { BladeTrail, GearCharm, GearSash, type BodyFrame } from "./gearProps";
import type { HeroInstance } from "./heroAsset";
import { HERO_SURVEY } from "./rig";

const HAND_NODE = { l: "mixamorig:LeftHand", r: "mixamorig:RightHand" } as const;
const HIPS_NODE = "mixamorig:Hips";
/** Gốc lưỡi tính từ cổ tay dọc dây cung (mét), khớp HAND_RADIUS của script tách lưỡi. */
const BLADE_ROOT = 0.13;
const FLASH_SECONDS = 0.75;
/** Bậc vũ khí bật dải quét sáng theo lưỡi. */
export const TRAIL_TIER = 4;

/** Tham số trình bày của ngoại hình (không phải chỉ số chơi). */
export const GEAR_LOOK = {
  /** Mức nhuộm kim loại lưỡi: tối thiểu và phần cộng theo mức sáng. */
  tintBase: 0.35,
  tintPerGlow: 0.45,
  /** Cường độ ánh lưỡi: bậc 0 rất nhẹ, từ bậc 1 có nền rồi tăng theo mức sáng. */
  glowTier0: 0.7,
  glowBase: 0.12,
  glowScale: 0.95,
  /** Huyết Nguyệt Thực và lúc ra đòn làm lưỡi sáng thêm. */
  eclipseBoost: 0.35,
  attackBoost: 0.15,
  /** Đai vải: dài thêm theo độ hiếm (mét). */
  sashLength: 0.6,
  sashPerRarity: 0.13,
};

function setRgb(v: Vector4, hex: string): void {
  const c = hexRgb(hex);
  v.x = c.r;
  v.y = c.g;
  v.z = c.b;
}

const PIECE_KEY = (p: { id: string; rarity: string; level: number } | undefined): string => (p ? `${p.id}:${p.rarity}:${p.level}` : "");

/** Màu chớp khi đổi đồ: màu ánh sáng của món vừa đổi (ưu tiên vũ khí), không có thì trắng ánh trăng. */
function flashColor(prev: HeroLook, next: HeroLook): string {
  const changed = (s: keyof HeroLook): boolean => PIECE_KEY(prev[s]) !== PIECE_KEY(next[s]) && !!next[s];
  if (changed("weapon")) return WEAPON_STYLE[next.weapon!.id]?.glow ?? "#ffffff";
  if (changed("armor")) return ARMOR_STYLE[next.armor!.id]?.trim ?? "#ffffff";
  if (changed("helm")) return HELM_STYLE[next.helm!.id]?.glow ?? "#ffffff";
  if (changed("charm")) return CHARM_STYLE[next.charm!.id]?.glow ?? "#ffffff";
  return "#e8eeff";
}

function color(hex: string): Color3 {
  const c = hexRgb(hex);
  return new Color3(c.r, c.g, c.b);
}

/** Thỏa GearView (src/game/context.ts) cho vfx: kiểu vũ khí, bậc, vị trí lưỡi và bùa. */
export class HeroGear implements GearView {
  weapon: WeaponStyle | null = null;
  weaponTier = 0;
  weaponGlow = 0;
  /** [gốc lưỡi trái, mũi trái, gốc lưỡi phải, mũi phải] trong thế giới, khung vừa cập nhật. */
  readonly blades = new Float32Array(12);
  private readonly scene: Scene;
  private readonly inst: HeroInstance;
  private readonly facing: TransformNode;
  private readonly outline: OutlineManager;
  /** Gọi khi vũ khí đổi hoặc lên cấp sau lần áp đầu (HeroView cho nhân vật đứng thế thủ khoe lưỡi). */
  onWeaponChange: (() => void) | null = null;
  private lookRef: HeroLook | null = null;
  /** Look đã áp lần trước (để biết món nào vừa đổi, chọn màu chớp). */
  private lookRef0: HeroLook = {};
  private key = "";
  private weaponKey = "";
  private applied = false;
  private time = 0;
  private flash = 0;
  private bladeBase = 0;
  /** Thứ tự node cần tính lại ma trận (cha trước con) sau khi animator đặt tư thế. */
  private readonly chain: TransformNode[] = [];
  private readonly points: TransformNode[] = [];
  private readonly hips: TransformNode | null;
  private sash: GearSash | null = null;
  private charm: GearCharm | null = null;
  private trail: BladeTrail | null = null;
  private readonly trailSeg = new Float32Array(12);
  private readonly frame: BodyFrame = { hip: new Vector3(), fwd: new Vector3(0, 0, 1), right: new Vector3(1, 0, 0) };
  private readonly tmp = new Vector3();

  constructor(scene: Scene, inst: HeroInstance, facing: TransformNode, outline: OutlineManager) {
    this.scene = scene;
    this.inst = inst;
    this.facing = facing;
    this.outline = outline;
    const id = inst.root.name;
    for (const s of ["l", "r"] as const) {
      const hand = inst.findNode(HAND_NODE[s]);
      const tip = HERO_SURVEY.bladeTip[s];
      const len = Math.hypot(tip[0], tip[1], tip[2]);
      const local: [number, number, number][] = [
        [(tip[0] * BLADE_ROOT) / len, (tip[1] * BLADE_ROOT) / len, (tip[2] * BLADE_ROOT) / len],
        [tip[0], tip[1], tip[2]],
        [...HERO_SURVEY.bladeMid[s]] as [number, number, number],
      ];
      for (const [k, p] of local.entries()) {
        const n = new TransformNode(`${id}_gear_${s}${k}`, scene);
        n.parent = hand ?? inst.root;
        n.position.set(p[0], p[1], p[2]);
        this.points.push(n);
      }
    }
    this.hips = inst.findNode(HIPS_NODE) ?? null;
    const seen = new Set<TransformNode>();
    for (const leaf of [...this.points, ...(this.hips ? [this.hips] : [])]) {
      const up: TransformNode[] = [];
      for (let n: TransformNode | null = leaf; n; n = n.parent as TransformNode | null) up.push(n);
      for (let i = up.length - 1; i >= 0; i--) {
        const n = up[i]!;
        if (!seen.has(n)) {
          seen.add(n);
          this.chain.push(n);
        }
      }
    }
  }

  /** Nhận look của thực thể mỗi khung. Chỉ áp lại khi nội dung đổi. */
  setLook(look: HeroLook): void {
    if (look === this.lookRef) return;
    this.lookRef = look;
    const key = lookKey(look);
    if (key === this.key && this.applied) return;
    const w = look.weapon;
    const wk = w ? `${w.id}:${w.rarity}:${w.level}` : "";
    if (this.applied) {
      this.flash = 1;
      setRgb(this.inst.gear.body.flash, flashColor(this.lookRef0, look));
      if (wk !== this.weaponKey && w) this.onWeaponChange?.();
    }
    this.lookRef0 = look;
    this.weaponKey = wk;
    this.key = key;
    this.apply(look);
    this.applied = true;
  }

  private apply(look: HeroLook): void {
    const g = this.inst.gear;
    const id = this.inst.root.name;

    // Vũ khí: nhuộm lưỡi, ánh sáng, mạch sáng, vệt quét.
    const w = look.weapon;
    const ws = w ? (WEAPON_STYLE[w.id] ?? null) : null;
    const wg = pieceGlow(w);
    this.weapon = ws;
    this.weaponGlow = wg.glow;
    this.weaponTier = ws ? wg.tier : 0;
    if (g.blade) {
      const b = g.blade;
      if (ws) {
        setRgb(b.tint, ws.tint);
        b.tint.w = GEAR_LOOK.tintBase + GEAR_LOOK.tintPerGlow * wg.glow;
        setRgb(b.glow, ws.glow);
        this.bladeBase = wg.tier === 0 ? wg.glow * GEAR_LOOK.glowTier0 : GEAR_LOOK.glowBase + wg.glow * GEAR_LOOK.glowScale;
        setRgb(b.core, ws.core);
        b.core.w = wg.tier >= 2 ? 1 : 0;
      } else {
        b.tint.w = 0;
        this.bladeBase = 0;
        b.core.w = 0;
      }
      b.glow.w = this.bladeBase;
    }
    if (ws && this.weaponTier >= TRAIL_TIER) {
      this.trail ??= new BladeTrail(this.scene, `${id}_trail`);
      this.trail.setColors(color(ws.glow), color(ws.core));
      this.trail.alpha = this.weaponTier >= 5 ? 1.1 : 0.65;
      this.trail.setEnabled(true);
      this.trail.reset();
    } else {
      this.trail?.setEnabled(false);
    }

    // Áo: nhuộm vải đỏ, viền sáng, đai vải sau hông.
    const a = look.armor;
    const as = a ? ARMOR_STYLE[a.id] : undefined;
    const ag = pieceGlow(a);
    const body = g.body;
    if (a && as) {
      setRgb(body.dye, as.dye);
      body.dye.w = 0.92;
      setRgb(body.trim, as.trim);
      body.trim.w = ag.tier >= 2 ? 0.05 + ag.glow * 0.32 : 0;
      this.sash ??= new GearSash(this.scene, `${id}_sash`);
      const len = GEAR_LOOK.sashLength + RARITIES.indexOf(a.rarity) * GEAR_LOOK.sashPerRarity;
      this.sash.configure(color(as.dye), color(as.trim), ag.tier >= 1 ? 0.08 + ag.glow * 0.55 : 0, len);
      this.sash.setEnabled(true);
    } else {
      body.dye.w = 0;
      body.trim.w = 0;
      this.sash?.setEnabled(false);
    }

    // Mũ: màu tóc, ánh tóc.
    const h = look.helm;
    const hs = h ? HELM_STYLE[h.id] : undefined;
    const hg = pieceGlow(h);
    if (hs) {
      setRgb(body.hair, hs.hair);
      body.hair.w = 0.88;
      setRgb(body.hairGlow, hs.glow);
      body.hairGlow.w = hg.tier >= 2 ? hg.glow * 0.45 : 0;
    } else {
      body.hair.w = 0;
      body.hairGlow.w = 0;
    }

    // Phụ kiện: bùa treo hông.
    const c = look.charm;
    const cs = c ? CHARM_STYLE[c.id] : undefined;
    const cg = pieceGlow(c);
    if (cs) {
      this.charm ??= new GearCharm(this.scene, `${id}_charm`, this.outline);
      this.charm.configure(cs.shape, color(cs.color), color(cs.glow), cg.tier >= 1 ? 0.2 + cg.glow * 0.9 : 0.06);
      this.charm.setEnabled(true);
    } else {
      this.charm?.setEnabled(false);
    }
  }

  /** Gọi sau khi animator đặt tư thế, trước khi vẽ. */
  update(dt: number, e: PlayerEntity): void {
    this.setLook(e.look);
    this.time += dt;
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt / FLASH_SECONDS);
    const fl = this.flash * this.flash;
    const g = this.inst.gear;
    if (g.blade) {
      g.blade.anim.x = this.time;
      g.blade.anim.w = fl * 1.6;
      let boost = 0;
      if (this.weapon) {
        if (e.eclipseTicks > 0) boost += GEAR_LOOK.eclipseBoost;
        if (e.action === "attack" || e.action === "skill") boost += GEAR_LOOK.attackBoost;
      }
      g.blade.glow.w = this.bladeBase + boost * (0.4 + this.weaponGlow);
    }
    g.body.anim.x = this.time;
    g.body.anim.w = fl;

    for (const n of this.chain) n.computeWorldMatrix(true);
    for (let i = 0; i < 2; i++) {
      const root = this.points[i * 3]!.getAbsolutePosition();
      const tip = this.points[i * 3 + 1]!.getAbsolutePosition();
      const mid = this.points[i * 3 + 2]!.getAbsolutePosition();
      const o = i * 6;
      this.blades[o] = root.x;
      this.blades[o + 1] = root.y;
      this.blades[o + 2] = root.z;
      this.blades[o + 3] = tip.x;
      this.blades[o + 4] = tip.y;
      this.blades[o + 5] = tip.z;
      this.trailSeg[o] = mid.x;
      this.trailSeg[o + 1] = mid.y;
      this.trailSeg[o + 2] = mid.z;
      this.trailSeg[o + 3] = tip.x;
      this.trailSeg[o + 4] = tip.y;
      this.trailSeg[o + 5] = tip.z;
    }
    if (this.trail?.mesh.isEnabled()) this.trail.push(this.trailSeg);

    if (this.sash || this.charm) {
      const f = this.frame;
      const yaw = this.facing.rotation.y;
      f.fwd.set(Math.sin(yaw), 0, Math.cos(yaw));
      f.right.set(Math.cos(yaw), 0, -Math.sin(yaw));
      if (this.hips) f.hip.copyFrom(this.hips.getAbsolutePosition());
      else f.hip.copyFrom(this.facing.position).addInPlace(this.tmp.set(0, 1, 0));
      this.sash?.update(dt, f);
      this.charm?.update(dt, f);
    }
  }

  /** Vị trí quả bùa (thế giới) hoặc null nếu không đeo. */
  charmPosition(): Vector3 | null {
    return this.charm && this.charm.pivot.isEnabled() ? this.charm.bobPosition : null;
  }

  dispose(): void {
    for (const n of this.points) n.dispose();
    this.points.length = 0;
    this.chain.length = 0;
    this.sash?.dispose();
    this.charm?.dispose();
    this.trail?.dispose();
  }
}
