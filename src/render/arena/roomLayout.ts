// Bố cục trang trí một phòng dạng dữ liệu thuần (không Babylon), để test được và để builder dựng lưới.
// Quy tắc: mọi thứ nằm ngoài vùng chơi (hình vuông nửa cạnh H) trừ vật thấp sát mép (rễ bò, sỏi, rong:
// dưới 0.35 m, chỉ lấn vào trong 1 m) và vũng nước phẳng trên sàn. Phía gần camera (-Z) chỉ có vật thấp
// để không che nhân vật. Tường hai bên cao dần về phía +Z (xa camera), thấp ở đầu gần camera.
// Ba chủ đề theo chapter dùng chung khung (tường, cột, cổng), khác nhau ở độ cao tường, chỗ sụp và đồ
// trang trí ngoài tường. Mỗi phòng có vài món điểm nhấn sát tường chỗ camera chiến đấu luôn thấy: món cao hai
// bên sân (landmark), món thấp ở dải ngoài tường phía gần camera (lowHero). Ba chủ đề:
//   forest  Rừng Rễ Đen: tàn tích thấp lẫn trong rừng chết, rễ đen bò qua chỗ tường sụp, nấm phát sáng.
//   crystal Hang Tinh Thể: vách đá cao, măng đá và cụm tinh thể lớn ngoài vách, tinh thể nhỏ phát sáng.
//   sunken  Thành Chìm: tường thành cao có vòm, tượng và cột đổ ngoài tường, vũng nước, rong, chuông.
import type { ChapterTheme } from "../../data/chapters";
import type { RoomKind } from "../../data/stages";
import { seeded } from "./textures";

export type PropKind =
  | "wall"
  | "pillar"
  | "stump"
  | "tree"
  | "rootArc"
  | "rootColumn"
  | "rootKnot"
  | "rock"
  | "pebble"
  | "mushrooms"
  | "menhir"
  | "glowCluster"
  | "crystal"
  | "stalagmite"
  | "statue"
  | "ruinArch"
  | "bell"
  | "debris"
  | "puddle"
  | "seaweed"
  | "landmark"
  | "lowHero";

/** Vật thấp được phép nằm sát mép trong sân (không cản đường, không che vạch báo đòn). */
export const EDGE_LOW_KINDS: readonly PropKind[] = ["pebble", "seaweed"];

/** Một món trang trí. w, d là bề ngang theo X, Z (trước khi xoay), h là chiều cao. */
export interface Prop {
  kind: PropKind;
  x: number;
  z: number;
  rot: number;
  w: number;
  d: number;
  h: number;
  /** Hạt giống riêng cho chi tiết (chọn model, cành, đoạn rễ). */
  seed: number;
  /** Rễ bò: điểm cuối (đầu kia của vòm rễ). */
  x2?: number;
  z2?: number;
}

/** Đuốc gắn mặt trong của cột cao: (x, z) là điểm trên mặt cột, (nx, nz) hướng vào sân, y độ cao gắn. */
export interface TorchMount {
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  /** Đỉnh cột (cho chủ đề không có đuốc: đèn tinh thể đặt trên đỉnh). */
  top: number;
  /** Tâm cột. */
  px: number;
  pz: number;
}

export interface RoomLayout {
  halfSize: number;
  kind: RoomKind;
  theme: ChapterTheme;
  /** Tâm tường (đường giữa của dải tường bao). */
  wallLine: number;
  props: Prop[];
  torches: TorchMount[];
  /** Có cổng ra ở mép +Z (x = 0) hay không. */
  hasGate: boolean;
}

/** Nửa bề rộng khoảng hở trên tường +Z dành cho cổng. */
export const GATE_HALF_GAP = 2.2;
/** Vật cao hơn mức này không được đặt ở phía gần camera (z < -H). */
export const NEAR_SIDE_MAX_H = 1.6;
const WALL_D = 0.8;
const PILLAR_H = 3.87;

interface ThemeShape {
  /** Độ dài một đoạn tường (min, thêm ngẫu nhiên). */
  segMin: number;
  segRand: number;
  /** Tường cao (phía xa) và tường thấp (đổ nát). */
  tallMin: number;
  tallRand: number;
  lowMin: number;
  lowRand: number;
  /** Tỉ lệ đoạn tường thấp đổ nát, tỉ lệ chỗ sụp hẳn (nhân với mức hoang phế). */
  lowShare: number;
  gapShare: number;
  /** Số vật cao ngoài tường (cây, tinh thể lớn, tượng) trên mỗi mét nửa cạnh. */
  fillers: number;
}

const SHAPES: Record<ChapterTheme, ThemeShape> = {
  forest: { segMin: 2.4, segRand: 1.2, tallMin: 1.9, tallRand: 0.9, lowMin: 0.9, lowRand: 0.5, lowShare: 0.45, gapShare: 0.35, fillers: 0.65 },
  crystal: { segMin: 2.0, segRand: 1.4, tallMin: 2.4, tallRand: 1.6, lowMin: 1.1, lowRand: 0.6, lowShare: 0.25, gapShare: 0.12, fillers: 0.45 },
  sunken: { segMin: 3.6, segRand: 0.4, tallMin: 2.6, tallRand: 0.8, lowMin: 1.0, lowRand: 0.4, lowShare: 0.3, gapShare: 0.2, fillers: 0.4 },
};

function hashSeed(variant: number, H: number, kind: RoomKind, theme: ChapterTheme): number {
  const k = kind === "boss" ? 3 : kind === "elite" ? 2 : 1;
  const t = theme === "crystal" ? 7 : theme === "sunken" ? 13 : 0;
  return ((variant | 0) * 2654435761 + Math.round(H * 10) * 40503 + k * 97 + t * 7121) >>> 0;
}

/** Sinh bố cục phòng. Cùng (halfSize, variant, kind, theme) luôn cho cùng kết quả. */
export function layoutRoom(halfSize: number, variant: number, kind: RoomKind, theme: ChapterTheme = "forest"): RoomLayout {
  const H = halfSize;
  const S = SHAPES[theme];
  const rnd = seeded(hashSeed(variant, H, kind, theme));
  const off = H + 0.15 + WALL_D / 2;
  const hasGate = kind !== "boss";
  const props: Prop[] = [];
  const torches: TorchMount[] = [];
  const seed = (): number => Math.floor(rnd() * 1e9);
  const add = (p: Omit<Prop, "seed">): void => {
    props.push({ ...p, seed: seed() });
  };

  // Mức hoang phế của phòng: càng cao thì tường càng nhiều chỗ sụp, rễ càng dày.
  const ruin = 0.15 + rnd() * 0.6;
  const density = 0.6 + rnd() * 0.8;
  const rootDensity = (kind === "boss" ? 1.8 : 1) * (0.7 + ruin);

  // ---- Tường bao: từng đoạn, phía -Z thấp, hai bên cao dần về phía +Z. Đoạn sụp để trống (rễ, đá lấp).
  const gaps: { x: number; z: number; ax: "x" | "z"; sign: number }[] = [];
  const sides: { axis: "x" | "z"; sign: number }[] = [
    { axis: "z", sign: 1 },
    { axis: "z", sign: -1 },
    { axis: "x", sign: 1 },
    { axis: "x", sign: -1 },
  ];
  for (const side of sides) {
    for (let t = -H - 0.8; t < H + 0.8; ) {
      const len = S.segMin + rnd() * S.segRand;
      const along = t + len / 2;
      t += len;
      const [x, z] = side.axis === "z" ? [along, side.sign * off] : [side.sign * off, along];
      if (hasGate && side.axis === "z" && side.sign > 0 && Math.abs(along) < GATE_HALF_GAP + len / 2 - 0.2) continue;
      const roll = rnd();
      if (roll < ruin * S.gapShare) {
        gaps.push({ x, z, ax: side.axis, sign: side.sign });
        continue;
      }
      const low = roll < ruin * S.gapShare + S.lowShare * (0.6 + ruin * 0.6);
      let h = low ? S.lowMin + rnd() * S.lowRand : S.tallMin + rnd() * S.tallRand;
      // Phía gần camera: chỉ tường thấp. Hai bên: cao dần từ đầu gần tới đầu xa.
      if (z < -H + 0.5) h = Math.min(h, 0.6 + rnd() * 0.5);
      else if (side.axis === "x") h = Math.max(0.7, h * (0.45 + 0.55 * Math.min(1, Math.max(0, (z + H) / (1.4 * H)))));
      const [w, d] = side.axis === "z" ? [len - 0.04, WALL_D] : [WALL_D, len - 0.04];
      add({ kind: "wall", x, z, rot: (rnd() - 0.5) * 0.04, w, d, h });
    }
  }

  // ---- Cột: bốn góc và giữa các cạnh; cột cao mang đuốc ở mặt trong, phía gần camera chỉ còn gốc cột gãy.
  const P = off + 0.1;
  const pillarAt = (x: number, z: number, tall: boolean): void => {
    if (tall) {
      add({ kind: "pillar", x, z, rot: 0, w: 1.6, d: 1.6, h: PILLAR_H });
      // Hướng vào sân: theo trục có độ lớn lớn hơn (cột góc nhìn chéo vào giữa).
      let nx = -Math.sign(x) * (Math.abs(x) >= Math.abs(z) - 0.01 ? 1 : 0);
      let nz = -Math.sign(z) * (Math.abs(z) >= Math.abs(x) - 0.01 ? 1 : 0);
      const l = Math.hypot(nx, nz) || 1;
      nx /= l;
      nz /= l;
      const r = 0.8;
      torches.push({ x: x + nx * r, y: 2.35, z: z + nz * r, nx, nz, top: PILLAR_H, px: x, pz: z });
    } else {
      add({ kind: "stump", x, z, rot: rnd() * 0.3, w: 1.6, d: 1.6, h: 1.05 + rnd() * 0.5 });
    }
  };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) pillarAt(sx * P, sz * P, sz > 0);
  for (const t of [-H / 2, 0, H / 2]) {
    if (!(hasGate && t === 0)) pillarAt(t, P, true);
    pillarAt(t, -P, false);
    pillarAt(P, t, true);
    pillarAt(-P, t, true);
  }

  // Điểm ngẫu nhiên trong dải ngoài tường, cách tường từ a đến b mét. side: 0 là +Z, 1 là -Z, 2 là +X, 3 là -X.
  const band = (side: number, a: number, b: number, extend = 3): { x: number; z: number } => {
    const t = (rnd() * 2 - 1) * (off + extend);
    const dist = off + a + rnd() * (b - a);
    if (side === 0) return { x: t, z: dist };
    if (side === 1) return { x: t, z: -dist };
    if (side === 2) return { x: dist, z: t };
    return { x: -dist, z: t };
  };
  const nearGate = (x: number, z: number, r: number): boolean => hasGate && z > H && Math.abs(x) < GATE_HALF_GAP + 0.6 + r && z < off + 3;

  // ---- Vật cao ngoài tường (không lấn sang phía gần camera).
  const fillerCount = Math.round((4 + H * 0.45) * density * S.fillers * (kind === "boss" ? 0.4 : 1));
  for (let i = 0; i < fillerCount; i++) {
    // Sát tường hơn (camera chiến đấu chỉ thấy vài mét ngoài mép sân), hai bên nhiều hơn phía xa.
    const p = band(rnd() < 0.3 ? 0 : rnd() < 0.5 ? 2 : 3, 1.3, 5.5, 4);
    if (p.z < -H + 1) continue;
    if (nearGate(p.x, p.z, 1.5)) continue;
    const r = rnd();
    if (theme === "forest") {
      add({ kind: "tree", x: p.x, z: p.z, rot: rnd() * Math.PI * 2, w: 1.6, d: 1.6, h: 4 + rnd() * 3.5 });
    } else if (theme === "crystal") {
      if (r < 0.5) add({ kind: "crystal", x: p.x, z: p.z, rot: rnd() * Math.PI * 2, w: 2.2, d: 2.2, h: 1.6 + rnd() * 2.2 });
      else add({ kind: "stalagmite", x: p.x, z: p.z, rot: rnd() * Math.PI * 2, w: 1.6, d: 1.6, h: 2.8 + rnd() * 3.5 });
    } else {
      if (r < 0.45) add({ kind: "statue", x: p.x, z: p.z, rot: rnd() * Math.PI * 2, w: 1.6, d: 1.6, h: 2.2 + rnd() * 2.6 });
      else add({ kind: "ruinArch", x: p.x, z: p.z, rot: Math.atan2(p.x, p.z) + (rnd() - 0.5) * 0.6, w: 3.6, d: 1, h: 3.4 + rnd() * 1.2 });
    }
  }

  // ---- Chỗ tường sụp: rễ bò vào (forest), đá và sỏi tràn vào (crystal), rong và gạch vụn (sunken).
  const rootArc = (ox: number, oz: number, ix: number, iz: number, h: number, w: number): void => {
    add({ kind: "rootArc", x: ox, z: oz, x2: ix, z2: iz, rot: 0, w, d: w, h });
  };
  for (const g of gaps) {
    const n = theme === "forest" ? 1 + Math.floor(rnd() * 2.5) : 1 + Math.floor(rnd() * 1.4);
    for (let k = 0; k < n; k++) {
      const j = (rnd() - 0.5) * 1.6;
      const outD = off + 1.5 + rnd() * 2;
      const inD = H - 0.2 - rnd() * 0.7;
      const [ox, oz, ix, iz] =
        g.ax === "z"
          ? [g.x + j, g.sign * outD, g.x + j * 0.6 + (rnd() - 0.5), g.sign * inD]
          : [g.sign * outD, g.z + j, g.sign * inD, g.z + j * 0.6 + (rnd() - 0.5)];
      if (theme === "forest") {
        rootArc(ox, oz, ix, iz, g.sign < 0 && g.ax === "z" ? 0.5 : 0.7 + rnd() * 0.6, 0.22 + rnd() * 0.2);
      } else {
        const s = 0.5 + rnd() * 0.6;
        add({ kind: "rock", x: ox, z: oz, rot: rnd() * 6, w: s * 2, d: s * 2, h: s * 0.6 });
        const ps = 0.12 + rnd() * 0.16;
        add({ kind: theme === "sunken" ? "seaweed" : "pebble", x: ix, z: iz, rot: rnd() * 6, w: ps * 2.4, d: ps * 2, h: theme === "sunken" ? 0.3 : ps * 0.7 });
      }
    }
  }
  if (theme === "forest") {
    const outerRoots = Math.round((6 + H * 0.5) * rootDensity);
    for (let i = 0; i < outerRoots; i++) {
      const side = Math.floor(rnd() * 4);
      const a = band(side, 0.8, 7, 4);
      const ang = rnd() * Math.PI * 2;
      const len = 1.8 + rnd() * 3;
      const bx = a.x + Math.cos(ang) * len;
      const bz = a.z + Math.sin(ang) * len;
      // Giữ cả hai đầu ngoài tường.
      if (Math.max(Math.abs(bx), Math.abs(bz)) < off + 0.6) continue;
      if (nearGate(a.x, a.z, 0.5) || nearGate(bx, bz, 0.5)) continue;
      rootArc(a.x, a.z, bx, bz, side === 1 ? 0.35 + rnd() * 0.35 : 0.4 + rnd() * 0.9, 0.18 + rnd() * 0.22);
    }
  }

  // ---- Đá vỡ ngoài tường và sỏi (hoặc rong) sát chân tường phía trong.
  // Đá mẫu Meshy to và chi tiết hơn khối cũ: ít viên hơn để giữ ngân sách tam giác của phòng.
  const rockCount = Math.round(5 + rnd() * 4);
  for (let i = 0; i < rockCount; i++) {
    const a = rnd() * Math.PI * 2;
    const r = H + 2 + rnd() * 6;
    const x = Math.max(-H - 11, Math.min(H + 11, Math.cos(a) * r));
    const z = Math.max(-H - 11, Math.min(H + 11, Math.sin(a) * r));
    if (Math.max(Math.abs(x), Math.abs(z)) < off + 0.9) continue;
    if (nearGate(x, z, 0.6)) continue;
    const s = 0.25 + rnd() * rnd() * 1.3;
    add({ kind: "rock", x, z, rot: rnd() * 6, w: s * 2, d: s * 2, h: s * 0.6 });
  }
  const pebbleCount = Math.round(6 + rnd() * 6);
  for (let i = 0; i < pebbleCount; i++) {
    const side = Math.floor(rnd() * 4);
    const t = (rnd() * 2 - 1) * (H - 1);
    const d = H - 0.1 + rnd() * 0.3;
    const [x, z] = side === 0 ? [t, d] : side === 1 ? [t, -d] : side === 2 ? [d, t] : [-d, t];
    if (hasGate && side === 0 && Math.abs(x) < GATE_HALF_GAP) continue;
    const s = 0.12 + rnd() * 0.18;
    const weed = theme === "sunken" && rnd() < 0.45;
    add({ kind: weed ? "seaweed" : "pebble", x, z, rot: rnd() * 6, w: s * 2.6, d: s * 2, h: weed ? 0.25 + rnd() * 0.08 : s * 0.7 });
  }

  // ---- Đồ vụn ngoài tường: xương, sọ, gạch đổ, khiên gãy (chọn model theo chủ đề).
  const debrisCount = theme === "forest" ? 3 + Math.floor(rnd() * 3) : 3 + Math.floor(rnd() * 2);
  for (let i = 0; i < debrisCount; i++) {
    const p = band(Math.floor(rnd() * 4), 0.6, 4, 2);
    if (nearGate(p.x, p.z, 0.6)) continue;
    add({ kind: "debris", x: p.x, z: p.z, rot: rnd() * Math.PI * 2, w: 1, d: 1, h: 0.4 });
  }

  // ---- Dải ngoài tường phía gần camera luôn nằm trong khung hình lúc vào phòng: rải dày đồ thấp hơn.
  const nearCount = Math.round(H * (kind === "boss" ? 0.3 : 0.6));
  for (let i = 0; i < nearCount; i++) {
    const p = band(1, 0.5, 3.5, 2);
    add({ kind: "debris", x: p.x, z: p.z, rot: rnd() * Math.PI * 2, w: 1, d: 1, h: 0.4 });
  }

  // ---- Điểm nhấn: vài món lớn có hình rõ, đặt sát tường chỗ camera chiến đấu luôn thấy. Hai bên sân (nửa gần
  // camera tới giữa) là món cao (cây cổ thụ, cụm tinh thể lớn, tượng kỵ sĩ, chuông); dải gần camera là món thấp
  // dưới NEAR_SIDE_MAX_H (tượng đổ, rễ lớn, xe goòng, xác thuyền, rương thùng).
  const sideHeroes = kind === "boss" ? 1 : 2;
  for (let i = 0; i < sideHeroes; i++) {
    const sx = (i === 0 ? 1 : -1) * (rnd() < 0.5 ? 1 : -1);
    const z = -H * 0.75 + rnd() * H * 0.7;
    const x = sx * (off + 2.1 + rnd() * 0.6);
    add({ kind: "landmark", x, z, rot: Math.atan2(-x, -z) + (rnd() - 0.5) * 0.8, w: 3, d: 3, h: 5 + rnd() * 2.5 });
  }
  const lowHeroes = 2 + Math.floor(rnd() * 2);
  for (let i = 0; i < lowHeroes; i++) {
    const x = ((i + 0.5) / lowHeroes - 0.5) * 2 * (H - 2) + (rnd() - 0.5) * 3;
    const z = -(off + 1.7 + rnd() * 1.6);
    add({ kind: "lowHero", x, z, rot: (rnd() - 0.5) * 1.2, w: 2.4, d: 2.4, h: 0.9 + rnd() * 0.5 });
  }

  // ---- Cụm phát sáng yếu (nấm, tinh thể nhỏ, hoa súng ma): sát chân tường phía ngoài và trong các góc.
  const clusterCount = (theme === "forest" ? 4 : 3) + Math.floor(rnd() * 3);
  for (let i = 0; i < clusterCount; i++) {
    const p = band(Math.floor(rnd() * 4), 0.7, 3.5, 2);
    if (nearGate(p.x, p.z, 0.5)) continue;
    const s = 0.7 + rnd() * 0.7;
    add({ kind: "glowCluster", x: p.x, z: p.z, rot: rnd() * 6, w: s * 1.6, d: s * 1.6, h: 0.55 * s });
  }

  // ---- Vũng nước phẳng trên sàn sát tường (thành chìm nhiều, hang tinh thể vài vũng nhỏ).
  const puddleCount = theme === "sunken" ? 4 + Math.floor(rnd() * 4) : theme === "crystal" ? 1 + Math.floor(rnd() * 3) : 0;
  for (let i = 0; i < puddleCount; i++) {
    const side = Math.floor(rnd() * 4);
    const s = 1.4 + rnd() * 1.8;
    const t = (rnd() * 2 - 1) * (H - s);
    const d = H - s * 0.45 - rnd() * 0.6;
    const [x, z] = side === 0 ? [t, d] : side === 1 ? [t, -d] : side === 2 ? [d, t] : [-d, t];
    if (hasGate && side === 0 && Math.abs(x) < GATE_HALF_GAP + s * 0.5) continue;
    add({ kind: "puddle", x, z, rot: rnd() * Math.PI, w: s * (1 + rnd() * 0.6), d: s, h: 0 });
  }

  // ---- Chuông treo trong vòm sau tường +Z (thành chìm).
  if (theme === "sunken" && kind !== "boss") {
    const sx = (rnd() < 0.5 ? -1 : 1) * (GATE_HALF_GAP + 3 + rnd() * (H * 0.5));
    add({ kind: "bell", x: sx, z: off + 2.2 + rnd() * 1.5, rot: (rnd() - 0.5) * 0.3, w: 3.6, d: 1.2, h: 3.6 });
  }

  // ---- Điểm nhấn phòng tinh anh: vòng đá dựng quanh sân, phía gần camera là đá thấp.
  if (kind === "elite") {
    const R = off + 2.1;
    const n = Math.max(9, Math.round((R * 8) / 19));
    for (let i = 0; i < n; i++) {
      const u = (i / n) * 4;
      const side = Math.floor(u);
      const t = (u - side) * 2 - 1;
      const [x, z] = side === 0 ? [t * R, R] : side === 1 ? [R, -t * R] : side === 2 ? [-t * R, -R] : [-R, t * R];
      if (nearGate(x, z, 0.8)) continue;
      const near = z < -H + 1;
      const h = near ? 0.8 + rnd() * 0.5 : 2.2 + rnd() * 1.4;
      add({ kind: "menhir", x, z, rot: Math.atan2(-x, -z) + (rnd() - 0.5) * 0.3, w: 0.9, d: 0.6, h });
    }
  }

  // ---- Điểm nhấn phòng boss: cột khổng lồ quanh sân và khối lớn sau tường +Z.
  if (kind === "boss") {
    const C = off + 2.4;
    const cols: [number, number, number][] = [
      [-C, C, 8.5], [C, C, 8.5], [-C - 1, H * 0.3, 6], [C + 1, H * 0.3, 6], [-6, C + 0.6, 9.5], [6, C + 0.6, 9.5],
      [-C, -C, 1.3], [C, -C, 1.3],
    ];
    for (const [x, z, h] of cols) add({ kind: "rootColumn", x, z, rot: rnd() * 6, w: 2.4, d: 2.4, h: h * (0.9 + rnd() * 0.2) });
    add({ kind: "rootKnot", x: 0, z: off + 3.2, rot: 0, w: 6, d: 3, h: 3.4 });
  }

  return { halfSize: H, kind, theme, wallLine: off, props, torches, hasGate };
}
