// Nền của cảnh trại lửa dựng tại chỗ: mặt đất tròn tô màu đỉnh, vòm trời phía sau ửng đỏ quanh trăng, các
// tấm sương cuộn, vật liệu không chịu đèn dùng chung.
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3, type Color4 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import { freezeStatic } from "../arena/meshBatch";
import type { FireKit, FxQuad } from "../fx/fireKit";
import { SMOKE_LAYER } from "../fx/fireShaders";
import { FIRE_POS } from "./campProps";

/** Vầng trăng: tâm (mét) và cỡ tấm. Đặt xa sau rặng cây, phía trên giữa màn hình hơi lệch phải. */
export const MOON = { x: 34, y: 10.5, z: 80, size: 15 };
/** Mép sương: mỗi tấm sương là (z, x giữa, rộng, cao, độ lệch u). */
const MIST_CARDS: [number, number, number, number, number][] = [
  [7.5, 0, 30, 2.6, 0],
  [11, -3, 40, 3.4, 0.37],
  [16, 4, 52, 4.2, 0.71],
  [23, 0, 70, 5.5, 0.15],
];

export function unlit(scene: Scene, name: string): StandardMaterial {
  const m = new StandardMaterial(name, scene);
  m.disableLighting = true;
  m.diffuseColor = Color3.Black();
  m.specularColor = Color3.Black();
  m.emissiveColor = Color3.White();
  return m;
}

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Mặt đất tròn chia vòng (dày ở giữa, thưa ra xa), tô màu đỉnh tối dần ra rìa, gợn nhẹ ở xa. */
export function buildGround(scene: Scene): Mesh {
  const radii: number[] = [0];
  for (let r = 0.45; r < 6; r += 0.45) radii.push(r);
  for (let r = 6; r < 80; r *= 1.22) radii.push(r);
  const seg = 72;
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const cx = 0.4, cz = 1.4;
  for (let i = 0; i < radii.length; i++) {
    const r = radii[i]!;
    const ring = i === 0 ? 1 : seg;
    for (let k = 0; k < ring; k++) {
      const a = (k / seg) * Math.PI * 2;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      const hill = r > 14 ? (Math.sin(a * 5 + 1.3) * 0.5 + Math.sin(a * 11 + r * 0.2) * 0.3) * smooth(14, 40, r) * 0.6 : 0;
      pos.push(x, hill, z);
      nrm.push(0, 1, 0);
      uv.push(x / 4, z / 4);
      const fire = Math.hypot(x - FIRE_POS.x, z - FIRE_POS.z);
      let k0 = 1 - 0.62 * smooth(4, 15, Math.hypot(x, z - 1.5));
      // Đất quanh lửa bị giẫm, sáng hơn chút; sát lửa sạm tro.
      k0 *= 1 + 0.12 * (1 - smooth(1.2, 3.2, fire)) - 0.25 * (1 - smooth(0.6, 1.1, fire));
      col.push(k0, k0, k0, 1);
    }
  }
  // Nối tâm với vòng 1, rồi các vòng với nhau. Mặt trước của Babylon (hệ tay trái) là ngược chiều kim
  // đồng hồ khi nhìn từ trên xuống với X sang phải, Z lên trên.
  for (let k = 0; k < seg; k++) idx.push(0, 1 + k, 1 + ((k + 1) % seg));
  for (let i = 1; i < radii.length - 1; i++) {
    const a0 = 1 + (i - 1) * seg, b0 = a0 + seg;
    for (let k = 0; k < seg; k++) {
      const k1 = (k + 1) % seg;
      idx.push(a0 + k, b0 + k, a0 + k1, a0 + k1, b0 + k, b0 + k1);
    }
  }
  const vd = new VertexData();
  vd.positions = pos;
  vd.normals = nrm;
  vd.uvs = uv;
  vd.colors = col;
  vd.indices = idx;
  const m = new Mesh("campGround", scene);
  vd.applyToMesh(m, false);
  freezeStatic(m);
  return m;
}

/** Vòm trời phía sau: cung trụ lớn, màu đỉnh từ màu sương ở chân trời lên xanh đen, ửng đỏ quanh trăng. */
export function buildBackdrop(scene: Scene, clear: Color4): Mesh {
  const R = 95, seg = 28, rows = 6;
  const pos: number[] = [], col: number[] = [], idx: number[] = [], nrm: number[] = [];
  const moonA = Math.atan2(MOON.z, MOON.x);
  for (let j = 0; j <= rows; j++) {
    const v = j / rows;
    const y = -4 + v * v * 70;
    for (let i = 0; i <= seg; i++) {
      const a = Math.PI * (0.02 + 0.96 * (i / seg));
      pos.push(Math.cos(a) * R, y, Math.sin(a) * R - 4);
      nrm.push(0, 0, -1);
      const up = smooth(0.05, 0.75, v);
      const glow = Math.exp(-((a - moonA) ** 2) / 0.05) * Math.exp(-((y - MOON.y) ** 2) / 300) * 0.06;
      col.push(clear.r * (1 - up * 0.55) + glow, clear.g * (1 - up * 0.6) + glow * 0.15, clear.b * (1 - up * 0.45) + glow * 0.2, 1);
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < seg; i++) {
      const p = j * (seg + 1) + i;
      idx.push(p, p + seg + 1, p + 1, p + 1, p + seg + 1, p + seg + 2);
    }
  }
  const vd = new VertexData();
  vd.positions = pos;
  vd.normals = nrm;
  vd.colors = col;
  vd.indices = idx;
  const m = new Mesh("campSky", scene);
  vd.applyToMesh(m, false);
  freezeStatic(m);
  return m;
}

/** Tấm sương: texture khói GPT cuộn ngang hai lớp ngược chiều (vật liệu khói của FireKit). */
export function buildMist(scene: Scene, kit: FireKit): Mesh {
  const quads: FxQuad[] = MIST_CARDS.map(([z, x, w, h, seed]) => ({ x, w, y: -0.4, h: h + 0.4, z, layer: SMOKE_LAYER.card, seed }));
  const m = kit.createSmoke("campMist", scene, quads, [0.3, 0.34, 0.44], [0, 0, 0], 0.5, 0.012, 2.4);
  // Tấm cố định: ma trận đứng yên, chỉ texture trôi.
  m.freezeWorldMatrix();
  return m;
}

