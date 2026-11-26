// Đặt model thật của bộ đạo cụ theo bố cục phòng: mỗi món trong RoomLayout thành một hay vài bản thin
// instance (khóa trong public/assets/env/arena/<theme>.glb), co giãn khớp kích thước của bố cục. Phần lớn khóa
// là mẫu Meshy đã phóng về cỡ mét lúc dựng (cùng cỡ với khóa cũ cùng tên, nên tỉ lệ ở đây giữ được). Rễ bò của
// rừng vẫn sinh bằng ống trơn (roots.ts). Kết quả kèm các điểm sáng (lửa đuốc, đèn tinh thể), quầng sáng
// trên sàn và vũng nước để ArenaStage dựng tiếp.
// detail = false (mức chất lượng thấp): bỏ sỏi, đồ vụn, rong, một nửa đá và vật cao ngoài tường.
import { Matrix } from "@babylonjs/core/Maths/math.vector";
import type { ChapterTheme } from "../../data/chapters";
import type { MeshBatch, Rgb } from "./meshBatch";
import { trs } from "./meshBatch";
import type { Prop, RoomLayout } from "./roomLayout";
import { rootArcTube, rootsAround } from "./roots";
import { seeded } from "./textures";
import type { PartKind, PropInstances } from "./themeKit";

const GLOW_ONLY: readonly PartKind[] = ["glow", "texGlow"];

export interface Light {
  x: number;
  y: number;
  z: number;
  /** Có ngọn lửa (đuốc) hay chỉ quầng sáng (đèn tinh thể). */
  fire: boolean;
}

export interface Dressing {
  lights: Light[];
  floorGlows: { x: number; z: number; s: number }[];
  puddles: { x: number; z: number; rot: number; w: number; d: number }[];
}

const M = new Matrix();
const pick = <T>(rnd: () => number, arr: readonly T[]): T => arr[Math.floor(rnd() * arr.length) % arr.length]!;

/** Bộ chọn khóa model theo chủ đề cho từng vai trò. */
interface ThemeKeys {
  wallTall: readonly string[];
  wallLow: readonly string[];
  pillar: string;
  pillarRich: string;
  stump: readonly string[];
  rock: readonly string[];
  pebble: readonly string[];
  debris: readonly { key: string; s: number; lie?: boolean }[];
  torch: string | null;
}

const KEYS: Record<ChapterTheme, ThemeKeys> = {
  forest: {
    wallTall: ["wall_broken", "wall_broken", "wall"],
    wallLow: ["barrier_col"],
    pillar: "pillar",
    pillarRich: "pillar_deco",
    stump: ["stump"],
    rock: ["rock_a", "rock_c", "rock_tall"],
    pebble: ["pebble_a"],
    debris: [
      { key: "bush", s: 3.2 }, { key: "bush", s: 2.4 }, { key: "bush", s: 3.8 }, { key: "roots", s: 1 }, { key: "stump", s: 1.4 },
      { key: "bones", s: 1 }, { key: "bones", s: 1.4 }, { key: "rock_c", s: 0.8 },
    ],
    torch: "torch",
  },
  crystal: {
    // Vách hang dựng bằng rockRidge (dãy măng đá), không dùng hai danh sách này.
    wallTall: ["rock_tall"],
    wallLow: ["rock_c"],
    pillar: "rock_tall",
    pillarRich: "rock_tall_b",
    stump: ["spike_a", "spike_b"],
    rock: ["rock_a", "rock_c", "boulder"],
    pebble: ["pebble_a"],
    debris: [
      { key: "rock_c", s: 1.8 }, { key: "boulder", s: 1.3 }, { key: "shard_cluster", s: 0.7 }, { key: "rock_tall_b", s: 1.2 },
      { key: "bone_a", s: 1.2 }, { key: "lantern", s: 1.4 },
    ],
    torch: null,
  },
  sunken: {
    wallTall: ["wall", "wall", "wall_arched", "wall_broken"],
    wallLow: ["barrier_col"],
    pillar: "pillar",
    pillarRich: "pillar_deco",
    stump: ["statue_broken"],
    rock: ["rock_a", "rock_b", "rock_a"],
    pebble: ["pebble_a"],
    debris: [
      { key: "rock_a", s: 1.3 }, { key: "rock_b", s: 1.7 }, { key: "column", s: 1, lie: true }, { key: "seaweed", s: 3.2 },
      { key: "seaweed", s: 4.2 }, { key: "skull", s: 1.2 }, { key: "barrel", s: 1 },
    ],
    torch: "torch",
  },
};

class Dresser {
  private readonly inst: PropInstances;
  private readonly L: RoomLayout;
  private readonly K: ThemeKeys;
  private readonly roots: MeshBatch;
  private readonly detail: boolean;
  readonly out: Dressing = { lights: [], floorGlows: [], puddles: [] };
  /** Thành chìm: đồ ngoài tường lún xuống mặt nước. */
  private readonly sink: number;

  constructor(inst: PropInstances, L: RoomLayout, roots: MeshBatch, detail: boolean) {
    this.inst = inst;
    this.L = L;
    this.K = KEYS[L.theme];
    this.roots = roots;
    this.detail = detail;
    this.sink = L.theme === "sunken" ? -0.07 : 0;
  }

  /** Cỡ hộp bao của khóa (mét), [x, y, z]. */
  private size(key: string): [number, number, number] {
    const p = this.inst.part(key);
    if (!p) return [1, 1, 1];
    return [p.max.x - p.min.x || 1, p.max.y - p.min.y || 1, p.max.z - p.min.z || 1];
  }

  private put(key: string, x: number, y: number, z: number, ry: number, sx: number, sy: number, sz: number, tint?: Rgb, rx = 0, rz = 0): void {
    this.inst.add(key, trs(x, y, z, rx, ry, rz, sx, sy, sz, M), tint);
  }

  /** Chỉ phần tự phát sáng của khóa (cụm tinh thể cắm trên đỉnh cột, trên vách: phần đế đá bị che). */
  private putGlow(key: string, x: number, y: number, z: number, ry: number, sx: number, sy: number, sz: number, rx = 0): void {
    this.inst.add(key, trs(x, y, z, rx, ry, 0, sx, sy, sz, M), undefined, GLOW_ONLY);
  }

  /** Đặt khóa co đều để cao h (hoặc rộng w nếu h = 0). */
  private putFit(key: string, x: number, z: number, ry: number, h: number, tint?: Rgb, y = 0, stretch = 1): void {
    const s = this.size(key);
    const k = h / s[1];
    this.put(key, x, y, z, ry, k * stretch, k, k * stretch, tint);
  }

  private outside(x: number, z: number): boolean {
    return Math.max(Math.abs(x), Math.abs(z)) > this.L.wallLine - 0.2;
  }

  private shade(rnd: () => number, spread = 0.16): Rgb {
    const v = 1 - spread / 2 + rnd() * spread;
    return { r: v, g: v, b: v * (0.98 + rnd() * 0.04) };
  }

  run(): Dressing {
    for (const p of this.L.props) this.prop(p);
    this.gateDecor();
    return this.out;
  }

  private prop(p: Prop): void {
    const rnd = seeded(p.seed);
    const t = this.L.theme;
    const lowDetail = !this.detail;
    switch (p.kind) {
      case "wall":
        return this.wall(p, rnd);
      case "pillar":
        return this.pillar(p, rnd);
      case "stump": {
        const key = pick(rnd, this.K.stump);
        const s = this.size(key);
        const k = t === "forest" ? 1.45 / s[0] : t === "crystal" ? 1.5 / s[0] : 1.1 / s[0];
        this.put(key, p.x, 0, p.z, p.rot + rnd() * 6.28, k, p.h / s[1], k, this.shade(rnd));
        return;
      }
      case "tree": {
        if (lowDetail && (p.seed & 1)) return;
        // Cây cổ thụ khô xoắn (mẫu Meshy), chân cây có rễ lớn hoặc bụi gai.
        this.putFit(pick(rnd, ["tree_a", "tree_a", "tree_b"]), p.x, p.z, p.rot, p.h, this.shade(rnd, 0.25), -0.1);
        if (this.detail && rnd() < 0.25) this.putFit("roots", p.x, p.z, rnd() * 6, 0.5 + rnd() * 0.3, this.shade(rnd, 0.25), -0.05);
        else if (this.detail && rnd() < 0.5) this.put("bush", p.x + (rnd() - 0.5) * 2, -0.05, p.z + (rnd() - 0.5) * 2, rnd() * 6, 3, 2.4, 3, this.shade(rnd, 0.3));
        if (rnd() < 0.5) rootsAround(this.roots, p.x, p.z, 0.25, 0.9, 0.22, p.seed);
        return;
      }
      case "crystal": {
        if (lowDetail && (p.seed & 1)) return;
        const key = pick(rnd, ["shard_big", "shard_cluster"]);
        const s = this.size(key);
        const k = p.h / s[1];
        this.put(key, p.x, -0.1, p.z, p.rot, k, k, k, this.shade(rnd, 0.2), (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.3);
        if (rnd() < 0.5) this.out.floorGlows.push({ x: p.x, z: p.z, s: 2 + p.h });
        return;
      }
      case "stalagmite": {
        if (lowDetail && (p.seed & 1)) return;
        const key = pick(rnd, ["rock_tall", "rock_tall_b", "spike_a"]);
        const s = this.size(key);
        const k = p.w / s[0];
        this.put(key, p.x, -0.05, p.z, p.rot, k, p.h / s[1], k, this.shade(rnd, 0.2));
        return;
      }
      case "statue": {
        if (lowDetail && (p.seed & 1)) return;
        const key = pick(rnd, ["statue_head", "statue_column", "statue_column", "statue_broken"]);
        this.putFit(key, p.x, p.z, p.rot, p.h, this.shade(rnd, 0.2), this.sink, key === "statue_head" ? 1 : 1.6);
        return;
      }
      case "ruinArch": {
        if (lowDetail && (p.seed & 1)) return;
        const key = rnd() < 0.6 ? "arch" : "wall_arched";
        const s = this.size(key);
        const k = p.h / s[1];
        this.put(key, p.x, this.sink, p.z, p.rot, k, k, k, this.shade(rnd, 0.2));
        return;
      }
      case "rootArc":
        rootArcTube(this.roots, p);
        return;
      case "rootColumn":
        return this.bossColumn(p, rnd);
      case "rootKnot":
        return this.bossKnot(p, rnd);
      case "rock": {
        if (lowDetail && (p.seed & 1)) return;
        const key = p.w > 1.6 && rnd() < 0.4 ? this.K.rock[2]! : pick(rnd, this.K.rock.slice(0, 2));
        const s = this.size(key);
        const k = p.w / Math.max(s[0], s[2]);
        const ky = key === "rubble" ? k : Math.min(k * 1.2, Math.max(k * 0.6, (p.h * 1.6) / s[1]));
        this.put(key, p.x, this.outside(p.x, p.z) ? this.sink : 0, p.z, p.rot, k, ky, k, this.shade(rnd, 0.2));
        return;
      }
      case "pebble": {
        if (lowDetail) return;
        const key = pick(rnd, this.K.pebble);
        const s = this.size(key);
        const k = p.w / s[0];
        this.put(key, p.x, -0.02, p.z, p.rot, k, Math.max(0.3, p.h / s[1]), k, this.shade(rnd, 0.25));
        return;
      }
      case "seaweed": {
        if (lowDetail) return;
        const s = this.size("seaweed_low");
        const k = p.h / s[1];
        this.put("seaweed_low", p.x, 0, p.z, p.rot, k * 1.3, k, k * 1.3, this.shade(rnd, 0.3));
        return;
      }
      case "debris": {
        if (lowDetail) return;
        const d = pick(rnd, this.K.debris);
        const lie = d.lie ? Math.PI / 2 : 0;
        const y = (this.outside(p.x, p.z) ? this.sink : 0) + (d.lie ? 0.15 : 0);
        this.put(d.key, p.x, y, p.z, p.rot, d.s, d.s, d.s, this.shade(rnd), lie);
        return;
      }
      case "glowCluster":
        return this.glowCluster(p, rnd);
      case "puddle":
        this.out.puddles.push({ x: p.x, z: p.z, rot: p.rot, w: p.w, d: p.d });
        return;
      case "bell": {
        this.putFit("bell", p.x, p.z, p.rot, p.h, this.shade(rnd, 0.1), this.sink);
        return;
      }
      case "menhir":
        return this.menhir(p, rnd);
      case "landmark":
        return this.landmark(p, rnd);
      case "lowHero":
        return this.lowHero(p, rnd);
      default:
        return;
    }
  }

  private wall(p: Prop, rnd: () => number): void {
    const alongX = p.w >= p.d;
    const len = alongX ? p.w : p.d;
    const thick = alongX ? p.d : p.w;
    const tall = p.h >= 1.7;
    if (this.L.theme === "crystal") return this.rockRidge(p, rnd, alongX, len);
    const key = pick(rnd, tall ? this.K.wallTall : this.K.wallLow);
    const s = this.size(key);
    // Mặt quay vào sân: hướng ngược với vị trí (tường +Z nhìn về -Z...).
    const inward = alongX ? (p.z > 0 ? Math.PI : 0) : p.x > 0 ? -Math.PI / 2 : Math.PI / 2;
    let ry = inward + p.rot;
    if (rnd() < 0.5 && key !== "wall_arched") ry += Math.PI;
    this.put(key, p.x, 0, p.z, ry, (len * 1.01) / s[0], p.h / s[1], thick / s[2], this.shade(rnd, 0.12));
  }

  /** Vách hang: một dãy măng đá, tảng đá chồng lệch nhau dọc đoạn tường, đôi chỗ mọc tinh thể. */
  private rockRidge(p: Prop, rnd: () => number, alongX: boolean, len: number): void {
    const n = Math.max(2, Math.round(len / 1.15));
    const out = Math.sign(alongX ? p.z : p.x);
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n - 0.5;
      const back = rnd() * 0.6;
      const x = alongX ? p.x + u * len + (rnd() - 0.5) * 0.3 : p.x + out * back;
      const z = alongX ? p.z + out * back : p.z + u * len + (rnd() - 0.5) * 0.3;
      const h = p.h * (0.65 + rnd() * 0.5);
      // Vách hang là tường bao: giữ khối đá thấp đa giác cũ (rẻ), đạo cụ mẫu Meshy đặt ngoài vách.
      const key = h > 1.4 ? pick(rnd, ["ridge_tall", "ridge_tall_b", "ridge_tall"]) : pick(rnd, ["ridge_low", "ridge_boulder", "ridge_tall_b"]);
      const s = this.size(key);
      const w = 1.3 + rnd() * 0.7;
      this.put(key, x, -0.08, z, rnd() * 6.28, w / s[0], h / s[1], (w * 0.9) / s[2], this.shade(rnd, 0.22), (rnd() - 0.5) * 0.12, (rnd() - 0.5) * 0.12);
    }
    if (this.detail && rnd() < 0.25) {
      const u = rnd() - 0.5;
      const x = alongX ? p.x + u * len : p.x + out * 0.9;
      const z = alongX ? p.z + out * 0.9 : p.z + u * len;
      const k = 0.9 + rnd() * 0.7;
      this.putGlow("shard", x, -0.25, z, rnd() * 6, k, k * (0.9 + rnd() * 0.5), k, (rnd() - 0.5) * 0.4);
    }
  }

  private pillar(p: Prop, rnd: () => number): void {
    const rich = this.L.kind !== "normal";
    const key = rich ? this.K.pillarRich : this.K.pillar;
    const s = this.size(key);
    const k = p.w / Math.max(s[0], s[2]);
    if (this.L.theme === "crystal") {
      // Măng đá cao làm cột, cụm tinh thể lớn trên đỉnh làm đèn.
      this.put(key, p.x, -0.05, p.z, rnd() * 6, k * 1.15, p.h / s[1], k * 1.15, this.shade(rnd, 0.15));
      const top = p.h * 0.92;
      this.putGlow("shard", p.x, top - 0.3, p.z, rnd() * 6, 1.1, 1.0, 1.1);
      this.out.lights.push({ x: p.x, y: top + 0.6, z: p.z, fire: false });
      return;
    }
    this.put(key, p.x, 0, p.z, (Math.floor(rnd() * 4) * Math.PI) / 2, (p.w / s[0]) * 0.95, p.h / s[1], (p.w / s[2]) * 0.95, this.shade(rnd, 0.1));
  }

  /** Đuốc gắn mặt trong của cột cao (hoặc đèn tinh thể đã đặt cùng cột) và cờ đỏ của phòng tinh anh. */
  private gateDecor(): void {
    const torch = this.K.torch;
    let i = 0;
    for (const t of this.L.torches) {
      const ry = Math.atan2(t.nx, t.nz);
      if (torch) {
        this.put(torch, t.x, t.y, t.z, ry, 1.15, 1.15, 1.15);
        // Đầu đuốc của model: cao 0.68, nhô ra 0.42 (nhân tỉ lệ).
        this.out.lights.push({ x: t.x + t.nx * 0.5, y: t.y + 0.72, z: t.z + t.nz * 0.5, fire: true });
      }
      if (this.L.kind === "elite" && torch && i++ % 2 === 0) {
        const side = { x: -t.nz, z: t.nx };
        this.put("banner", t.x + side.x * 0.01, -0.05, t.z + side.z * 0.01, ry, 0.75, 0.6, 1);
      }
    }
  }

  private glowCluster(p: Prop, rnd: () => number): void {
    const t = this.L.theme;
    const n = 1 + Math.floor(rnd() * 2);
    if (!this.detail && (p.seed & 1)) return;
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2;
      const r = rnd() * p.w * 0.45;
      const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
      const big = i === 0 ? 1 : 0.5 + rnd() * 0.5;
      if (t === "forest") {
        const key = pick(rnd, ["mushroom_a", "mushroom_a", "mushroom_c"]);
        const k = (p.h / 0.25) * big * 1.35;
        this.put(key, x, 0, z, rnd() * 6, k, k, k, this.shade(rnd, 0.3), (rnd() - 0.5) * 0.3);
      } else if (t === "crystal") {
        // Phía gần camera giữ thấp để không che nhân vật ở mép sân.
        const k = (0.6 + 0.7 * big) * (z < -this.L.halfSize ? 0.55 : 1);
        this.put("shard", x, -0.05, z, rnd() * 6, k, k * (0.8 + rnd() * 0.5), k, this.shade(rnd, 0.3), (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5);
      } else {
        const k = 2.6 + 1.6 * big;
        this.put("lily", x, this.sink + 0.2, z, rnd() * 6, k, k, k, this.shade(rnd, 0.3));
      }
    }
    this.out.floorGlows.push({ x: p.x, z: p.z, s: 1.6 + p.w });
  }

  /** Món lớn điểm nhấn hai bên sân: cây cổ thụ có rễ và nấm sáng, cụm tinh thể lớn, chuông hoặc tượng kỵ sĩ. */
  private landmark(p: Prop, rnd: () => number): void {
    const t = this.L.theme;
    if (t === "forest") {
      this.putFit("tree_a", p.x, p.z, p.rot, p.h, this.shade(rnd, 0.1), -0.15, 1.0);
      this.putFit("roots", p.x, p.z, p.rot + 1.3, 0.9, this.shade(rnd, 0.1), -0.08, 1.4);
      const a = p.rot + Math.PI * (0.6 + rnd() * 0.8);
      this.put("mushroom_a", p.x + Math.cos(a) * 1.6, 0, p.z + Math.sin(a) * 1.6, rnd() * 6, 4, 4, 4);
      this.out.floorGlows.push({ x: p.x + Math.cos(a) * 1.6, z: p.z + Math.sin(a) * 1.6, s: 3.2 });
      return;
    }
    if (t === "crystal") {
      this.putFit("shard_big", p.x, p.z, p.rot, p.h * 0.62, undefined, -0.15);
      this.putFit("rock_tall_b", p.x + 1.4, p.z - 0.8, rnd() * 6, p.h * 0.45, this.shade(rnd, 0.15), -0.05, 1.6);
      this.out.floorGlows.push({ x: p.x, z: p.z, s: 6 });
      return;
    }
    if (p.seed % 2 === 0) this.putFit("bell", p.x, p.z, p.rot, Math.min(4.6, p.h * 0.8), this.shade(rnd, 0.1), this.sink);
    else this.putFit("statue_column", p.x, p.z, p.rot, p.h * 0.75, this.shade(rnd, 0.1), this.sink);
    this.put("rock_a", p.x + 1.2, this.sink, p.z - 1, rnd() * 6, 1.4, 1.2, 1.4, this.shade(rnd, 0.15));
    this.out.floorGlows.push({ x: p.x, z: p.z, s: 4 });
  }

  /** Món thấp điểm nhấn ở dải ngoài tường phía gần camera (luôn trong khung hình lúc vào phòng). */
  private lowHero(p: Prop, rnd: () => number): void {
    const t = this.L.theme;
    const pickN = p.seed % 3;
    if (t === "forest") {
      if (pickN === 0) this.put("statue", p.x, -0.05, p.z, p.rot, 1.1, 1.1, 1.1, this.shade(rnd, 0.1));
      else {
        this.putFit("roots", p.x, p.z, p.rot, 1.0, this.shade(rnd, 0.1), -0.05, 1.3);
        this.put(pickN === 1 ? "mushroom_c" : "bones", p.x + 0.8, 0, p.z - 0.3, rnd() * 6, pickN === 1 ? 4.5 : 1.4, pickN === 1 ? 4.5 : 1.4, pickN === 1 ? 4.5 : 1.4, this.shade(rnd, 0.1));
      }
      if (pickN === 1) this.out.floorGlows.push({ x: p.x + 0.8, z: p.z - 0.3, s: 2.6 });
      return;
    }
    if (t === "crystal") {
      if (pickN === 0) {
        this.put("minecart", p.x, 0, p.z, p.rot, 1.05, 1.05, 1.05, this.shade(rnd, 0.1));
        this.put("lantern", p.x + 1.1, 0, p.z + 0.2, rnd() * 6, 1.6, 1.6, 1.6);
      } else this.putFit("shard_cluster", p.x, p.z, p.rot, 1.35, undefined, -0.05);
      this.out.floorGlows.push({ x: p.x, z: p.z, s: 3.4 });
      return;
    }
    if (pickN === 0) this.put("boat", p.x, this.sink, p.z, p.rot, 0.9, 0.9, 0.9, this.shade(rnd, 0.1));
    else if (pickN === 1) {
      this.put("chest", p.x, this.sink, p.z, p.rot, 1.1, 1.1, 1.1, this.shade(rnd, 0.1));
      this.put("barrel", p.x + 1.2, this.sink, p.z + 0.3, rnd() * 6, 1.1, 1.1, 1.1, this.shade(rnd, 0.1));
    } else this.put("column", p.x, this.sink + 0.45, p.z, p.rot, 1.1, 1.3, 1.1, this.shade(rnd, 0.1), Math.PI / 2);
    this.out.floorGlows.push({ x: p.x, z: p.z, s: 3 });
  }

  private menhir(p: Prop, rnd: () => number): void {
    const t = this.L.theme;
    if (t === "crystal") {
      // Vòng đá dựng của phòng tinh anh: măng đá cao, xen một cụm tinh thể nhỏ.
      const key = p.seed % 3 === 0 ? "shard" : pick(rnd, ["rock_tall_b", "spike_a"]);
      const s = this.size(key);
      const k = p.h / s[1];
      this.put(key, p.x, -0.1, p.z, p.rot, k * 0.9, k, k * 0.9, key === "shard" ? undefined : this.shade(rnd, 0.15), (rnd() - 0.5) * 0.2);
      if (key === "shard" && p.h > 1.6) this.out.floorGlows.push({ x: p.x, z: p.z, s: 2.6 });
      return;
    }
    const key = t === "forest" ? "rock_tall" : (p.seed % 4 === 0 ? "statue_column" : "statue_broken");
    const s = this.size(key);
    const kx = (p.w * (t === "forest" ? 1.4 : 1.6)) / s[0];
    const tilt = (rnd() - 0.5) * 0.12;
    this.put(key, p.x, t === "sunken" ? this.sink : -0.05, p.z, p.rot, kx, p.h / s[1], kx, this.shade(rnd, 0.15), tilt, tilt * 0.6);
  }

  private bossColumn(p: Prop, rnd: () => number): void {
    const t = this.L.theme;
    if (t === "forest") {
      // Cột thấp phía gần camera là gốc cây cụt, cột cao là cây cổ thụ khô.
      if (p.h < 4) this.putFit("stump", p.x, p.z, p.rot, p.h * 0.6, { r: 1.05, g: 0.95, b: 0.95 }, -0.05, 1.3);
      else this.putFit("tree_a", p.x, p.z, p.rot, p.h, { r: 1.1, g: 0.95, b: 0.95 }, -0.2, 1.2);
      rootsAround(this.roots, p.x, p.z, p.w * 0.3, Math.min(2.4, p.h * 0.4), 0.5, p.seed);
      return;
    }
    if (t === "crystal") {
      const s = this.size("rock_tall");
      this.put("rock_tall", p.x, -0.1, p.z, p.rot, p.w / s[0], p.h / s[1], p.w / s[2], this.shade(rnd, 0.1));
      if (p.h > 7) {
        const k = Math.min(2.2, p.h * 0.32);
        this.put("shard_big", p.x + (rnd() - 0.5), p.h * (0.3 + rnd() * 0.3), p.z + (rnd() - 0.5), rnd() * 6, k, k, k, undefined, (rnd() - 0.5) * 1.2, (rnd() - 0.5) * 1.2);
        this.out.floorGlows.push({ x: p.x, z: p.z, s: 4 });
      }
      return;
    }
    const broken = p.h < 7 || rnd() < 0.4;
    const key = broken ? "statue_broken" : "pillar_deco";
    const s = this.size(key);
    const k = (p.w * (broken ? 1.3 : 1)) / Math.max(s[0], s[2]);
    this.put(key, p.x, this.sink, p.z, p.rot, k, p.h / s[1], k, this.shade(rnd, 0.1));
  }

  private bossKnot(p: Prop, rnd: () => number): void {
    const t = this.L.theme;
    if (t === "forest") {
      // Tượng vua đổ giữa đống xương, hai cây cổ thụ, hai cột đá cổ canh hai bên.
      this.put("statue", p.x, -0.05, p.z + 0.6, Math.PI, 1.6, 1.6, 1.6, this.shade(rnd, 0.1));
      for (const sx of [-1, 1]) {
        this.putFit("tree_a", p.x + sx * (p.w * 0.7), p.z + 1.2, rnd() * 6, 7 + rnd() * 2, { r: 1.05, g: 0.95, b: 0.95 }, -0.2, 1.1);
        this.putFit("pillar_deco", p.x + sx * (p.w * 0.38), p.z - 1.1, sx > 0 ? -0.3 : 0.3, 3.2);
        this.put("bones", p.x + sx * 1.6, -0.02, p.z - 0.6, rnd() * 6, 1.6, 1.6, 1.6, this.shade(rnd, 0.1));
      }
      return;
    }
    if (t === "crystal") {
      this.put("shard_big", p.x, -0.2, p.z + 0.6, 0, 2.6, 2.6, 2.6);
      this.put("shard_cluster", p.x - 2.2, -0.2, p.z + 0.2, 1.3, 2, 2.2, 2, undefined, 0, 0.3);
      this.put("shard_cluster", p.x + 2.4, -0.2, p.z + 0.3, 2.1, 1.8, 2, 1.8, undefined, 0, -0.3);
      this.put("boulder", p.x - p.w * 0.6, -0.3, p.z + 0.2, rnd() * 6, 3.2, 2.4, 3);
      this.put("boulder", p.x + p.w * 0.6, -0.3, p.z + 0.4, rnd() * 6, 2.8, 2.2, 2.6);
      this.out.floorGlows.push({ x: p.x, z: p.z - 1, s: 9 });
      return;
    }
    this.putFit("bell", p.x, p.z + 0.6, Math.PI, 7, undefined, this.sink);
    this.put("rubble_large", p.x + p.w * 0.8, this.sink, p.z - 0.2, 0.4, 0.8, 0.8, 0.8, this.shade(rnd, 0.1));
  }
}

/** Đặt đạo cụ của phòng vào inst (đã begin) và lô rễ. Gọi inst.commit() sau đó. */
export function dressRoom(inst: PropInstances, layout: RoomLayout, roots: MeshBatch, detail: boolean): Dressing {
  return new Dresser(inst, layout, roots, detail).run();
}
