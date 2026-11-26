// Đồ phụ dựng bằng code cho ngoại hình theo trang bị:
//   GearSash: hai dải đai vải buông sau hông (theo áo), mô phỏng dây verlet, bay ngược khi chạy.
//   GearCharm: bùa treo bên hông phải (theo phụ kiện), lắc như con lắc, phát sáng theo bậc.
//   BladeTrail: dải quét sáng theo lưỡi liềm (giữa lưỡi tới mũi lưỡi qua vài khung gần nhất), bậc 4 trở lên.
import { Constants } from "@babylonjs/core/Engines/constants";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { createToonMaterial } from "../materials/toon";
import type { OutlineManager } from "../outline/outline";

/** Hệ tọa độ thân lúc này (thế giới): điểm hông, hướng trước, phải, và vận tốc thân. */
export interface BodyFrame {
  hip: Vector3;
  fwd: Vector3;
  right: Vector3;
}

const GRAVITY = -9.8;
const UP = new Vector3(0, 1, 0);

// ---------------------------------------------------------------- đai vải

const SASH_POINTS = 8;
const SASH_TAILS = 2;

const SASH_TEX_W = 32;

/** Độ sáng theo bề ngang dải vải: hai mép tối (giả viền mực), một sọc sáng gần mép, giữa hơi tối. */
function sashShade(u: number): number {
  const edge = Math.min(u, 1 - u);
  return edge < 0.07 ? 0.1 : edge < 0.15 ? 1 : edge < 0.2 ? 0.55 : 0.85;
}

/** Mặt nạ phát sáng: chỉ sọc gần mép. */
function sashGlow(u: number): number {
  const edge = Math.min(u, 1 - u);
  return edge < 0.07 ? 0 : edge < 0.15 ? 1 : edge < 0.2 ? 0.25 : 0.05;
}

function stripeTexture(scene: Scene, shade: (u: number) => number): RawTexture {
  const data = new Uint8Array(SASH_TEX_W * 4);
  for (let x = 0; x < SASH_TEX_W; x++) {
    const v = Math.round(Math.min(1, shade((x + 0.5) / SASH_TEX_W)) * 255);
    data[x * 4] = data[x * 4 + 1] = data[x * 4 + 2] = v;
    data[x * 4 + 3] = 255;
  }
  const t = RawTexture.CreateRGBATexture(data, SASH_TEX_W, 1, scene, false, false, Texture.BILINEAR_SAMPLINGMODE);
  t.wrapU = Texture.CLAMP_ADDRESSMODE;
  return t;
}

export class GearSash {
  readonly mesh: Mesh;
  private readonly mat: StandardMaterial;
  private readonly tex: RawTexture;
  private readonly glowTex: RawTexture;
  private readonly cur = new Float32Array(SASH_TAILS * SASH_POINTS * 3);
  private readonly prev = new Float32Array(SASH_TAILS * SASH_POINTS * 3);
  private readonly positions = new Float32Array(SASH_TAILS * SASH_POINTS * 2 * 3);
  private readonly normals = new Float32Array(SASH_TAILS * SASH_POINTS * 2 * 3);
  private seg = 0.1;
  private width = 0.1;
  private started = false;
  private time = 0;

  constructor(scene: Scene, name: string) {
    this.tex = stripeTexture(scene, sashShade);
    this.glowTex = stripeTexture(scene, sashGlow);
    this.mat = createToonMaterial(scene, `${name}_mat`, this.tex);
    this.mat.emissiveTexture = this.glowTex;
    this.mat.backFaceCulling = false;
    this.mat.twoSidedLighting = true;
    this.mesh = new Mesh(name, scene);
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let t = 0; t < SASH_TAILS; t++) {
      for (let i = 0; i < SASH_POINTS; i++) {
        const v = i / (SASH_POINTS - 1);
        uvs.push(0, v, 1, v);
        if (i < SASH_POINTS - 1) {
          const a = (t * SASH_POINTS + i) * 2;
          indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
      }
    }
    const vd = new VertexData();
    vd.positions = this.positions;
    vd.normals = this.normals;
    vd.uvs = uvs;
    vd.indices = indices;
    vd.applyToMesh(this.mesh, true);
    this.mesh.material = this.mat;
    this.mesh.isPickable = false;
    this.mesh.alwaysSelectAsActiveMesh = true;
    this.mesh.doNotSyncBoundingInfo = true;
  }

  /** Màu vải, màu viền sáng và cường độ, chiều dài (mét). */
  configure(color: Color3, trim: Color3, glow: number, length: number): void {
    this.mat.diffuseColor.copyFrom(color);
    // Texture phát sáng cộng vào emissiveColor: tô màu viền vào texture, cường độ qua level.
    const data = new Uint8Array(SASH_TEX_W * 4);
    for (let x = 0; x < SASH_TEX_W; x++) {
      const m = sashGlow((x + 0.5) / SASH_TEX_W);
      data[x * 4] = Math.round(trim.r * m * 255);
      data[x * 4 + 1] = Math.round(trim.g * m * 255);
      data[x * 4 + 2] = Math.round(trim.b * m * 255);
      data[x * 4 + 3] = 255;
    }
    this.glowTex.update(data);
    this.glowTex.level = glow;
    this.mat.emissiveColor.set(0, 0, 0);
    this.seg = length / (SASH_POINTS - 1);
    this.width = 0.075 + length * 0.03;
    this.started = false;
  }

  setEnabled(on: boolean): void {
    this.mesh.setEnabled(on);
    if (!on) this.started = false;
  }

  private anchor(f: BodyFrame, tail: number, out: Vector3): Vector3 {
    const side = tail === 0 ? -1 : 1;
    return out.copyFrom(f.hip).addInPlace(f.fwd.scale(-0.17)).addInPlace(f.right.scale(side * 0.075)).addInPlace(UP.scale(0.04));
  }

  update(dt: number, f: BodyFrame): void {
    if (!this.mesh.isEnabled()) return;
    const h = Math.min(dt, 1 / 30);
    this.time += dt;
    const a = new Vector3();
    const p = this.cur;
    const q = this.prev;
    if (!this.started) {
      // Buông thẳng xuống sau lưng.
      for (let t = 0; t < SASH_TAILS; t++) {
        this.anchor(f, t, a);
        for (let i = 0; i < SASH_POINTS; i++) {
          const k = (t * SASH_POINTS + i) * 3;
          p[k] = q[k] = a.x - f.fwd.x * i * this.seg * 0.3;
          p[k + 1] = q[k + 1] = a.y - i * this.seg;
          p[k + 2] = q[k + 2] = a.z - f.fwd.z * i * this.seg * 0.3;
        }
      }
      this.started = true;
    }
    // Gió nhẹ để đai không đứng im ở trại lửa.
    const wind = Math.sin(this.time * 1.7) * 0.6 + Math.sin(this.time * 2.9 + 1.3) * 0.35;
    const damp = 0.93;
    for (let t = 0; t < SASH_TAILS; t++) {
      for (let i = 1; i < SASH_POINTS; i++) {
        const k = (t * SASH_POINTS + i) * 3;
        const vx = (p[k]! - q[k]!) * damp;
        const vy = (p[k + 1]! - q[k + 1]!) * damp;
        const vz = (p[k + 2]! - q[k + 2]!) * damp;
        q[k] = p[k]!;
        q[k + 1] = p[k + 1]!;
        q[k + 2] = p[k + 2]!;
        const flutter = wind * (i / SASH_POINTS) * h * h;
        p[k] = p[k]! + vx + (f.right.x * flutter - f.fwd.x * flutter * 0.6);
        p[k + 1] = p[k + 1]! + vy + GRAVITY * 0.55 * h * h;
        p[k + 2] = p[k + 2]! + vz + (f.right.z * flutter - f.fwd.z * flutter * 0.6);
      }
    }
    for (let iter = 0; iter < 3; iter++) {
      for (let t = 0; t < SASH_TAILS; t++) {
        this.anchor(f, t, a);
        const k0 = t * SASH_POINTS * 3;
        p[k0] = a.x;
        p[k0 + 1] = a.y;
        p[k0 + 2] = a.z;
        for (let i = 1; i < SASH_POINTS; i++) {
          const k = k0 + i * 3;
          const j = k - 3;
          let dx = p[k]! - p[j]!;
          const dy = p[k + 1]! - p[j + 1]!;
          let dz = p[k + 2]! - p[j + 2]!;
          const d = Math.hypot(dx, dy, dz) || 1e-6;
          const s = this.seg / d;
          p[k] = p[j]! + dx * s;
          p[k + 1] = p[j + 1]! + dy * s;
          p[k + 2] = p[j + 2]! + dz * s;
          // Không cắm vào thân: giữ phía sau mặt phẳng hông, không xuống dưới đất.
          dx = p[k]! - f.hip.x;
          dz = p[k + 2]! - f.hip.z;
          const back = -(dx * f.fwd.x + dz * f.fwd.z);
          if (back < 0.14) {
            const push = 0.14 - back;
            p[k] = p[k]! - f.fwd.x * push;
            p[k + 2] = p[k + 2]! - f.fwd.z * push;
          }
          if (p[k + 1]! < 0.04) p[k + 1] = 0.04;
        }
      }
    }
    this.writeMesh(f);
  }

  private writeMesh(f: BodyFrame): void {
    const p = this.cur;
    const pos = this.positions;
    const nrm = this.normals;
    const dir = new Vector3();
    const wv = new Vector3();
    const n = new Vector3();
    for (let t = 0; t < SASH_TAILS; t++) {
      for (let i = 0; i < SASH_POINTS; i++) {
        const k = (t * SASH_POINTS + i) * 3;
        const kn = i < SASH_POINTS - 1 ? k + 3 : k;
        const kp = i < SASH_POINTS - 1 ? k : k - 3;
        dir.set(p[kn]! - p[kp]!, p[kn + 1]! - p[kp + 1]!, p[kn + 2]! - p[kp + 2]!).normalize();
        // Bề ngang dải theo trục phải của thân, bỏ phần dọc theo dải; thuôn dần về đuôi.
        wv.copyFrom(f.right).subtractInPlace(dir.scale(Vector3.Dot(f.right, dir)));
        if (wv.lengthSquared() < 1e-6) wv.copyFrom(f.fwd);
        wv.normalize().scaleInPlace(this.width * (1 - (i / SASH_POINTS) * 0.45) * 0.5);
        Vector3.CrossToRef(wv, dir, n);
        n.normalize();
        const o = (t * SASH_POINTS + i) * 6;
        pos[o] = p[k]! - wv.x;
        pos[o + 1] = p[k + 1]! - wv.y;
        pos[o + 2] = p[k + 2]! - wv.z;
        pos[o + 3] = p[k]! + wv.x;
        pos[o + 4] = p[k + 1]! + wv.y;
        pos[o + 5] = p[k + 2]! + wv.z;
        for (let c = 0; c < 2; c++) {
          nrm[o + c * 3] = n.x;
          nrm[o + c * 3 + 1] = n.y;
          nrm[o + c * 3 + 2] = n.z;
        }
      }
    }
    this.mesh.updateVerticesData(VertexBuffer.PositionKind, pos, false, false);
    this.mesh.updateVerticesData(VertexBuffer.NormalKind, nrm, false, false);
  }

  dispose(): void {
    this.mesh.dispose(false, false);
    this.mat.dispose(false, false);
    this.tex.dispose();
    this.glowTex.dispose();
  }
}

// ---------------------------------------------------------------- bùa treo hông

export type CharmShape = "crescent" | "coin" | "bell";

/** Lưới trăng khuyết dẹt, hai mặt (trục dọc là Y, treo từ đỉnh). */
function crescentMesh(name: string, scene: Scene, size: number): Mesh {
  const pos: number[] = [];
  const idx: number[] = [];
  const nrm: number[] = [];
  const n = 14;
  const R = size * 0.5;
  for (let i = 0; i <= n; i++) {
    const a = Math.PI * 0.12 + (i / n) * Math.PI * 1.76;
    const ox = Math.sin(a) * R;
    const oy = Math.cos(a) * R;
    // Mép trong lệch tâm: dày ở giữa, nhọn ở hai đầu.
    const ix = Math.sin(a) * R * 0.72 + R * 0.34;
    const iy = Math.cos(a) * R * 0.72;
    pos.push(ox, oy - R, 0, ix, iy - R, 0);
    nrm.push(0, 0, 1, 0, 0, 1);
    if (i < n) {
      const b = i * 2;
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }
  const m = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = pos;
  vd.indices = idx;
  vd.normals = nrm;
  vd.applyToMesh(m, false);
  return m;
}

function charmMesh(shape: CharmShape, name: string, scene: Scene, size: number): Mesh {
  if (shape === "crescent") return crescentMesh(name, scene, size);
  if (shape === "coin") {
    const m = CreateCylinder(name, { diameter: size, height: size * 0.16, tessellation: 14 }, scene);
    m.rotation.x = Math.PI / 2;
    m.position.y = -size * 0.5;
    m.bakeCurrentTransformIntoVertices();
    return m;
  }
  // Mảnh chuông vỡ: một phần thân chuông hình nón cụt.
  const m = CreateCylinder(name, { diameterTop: size * 0.42, diameterBottom: size, height: size * 0.85, tessellation: 12, arc: 0.62, enclose: true }, scene);
  m.position.y = -size * 0.45;
  m.bakeCurrentTransformIntoVertices();
  return m;
}

export class GearCharm {
  readonly pivot: TransformNode;
  private readonly string: Mesh;
  private body: Mesh | null = null;
  private readonly mat: StandardMaterial;
  private readonly stringMat: StandardMaterial;
  private readonly scene: Scene;
  private readonly outline: OutlineManager;
  private readonly name: string;
  private shape: CharmShape | null = null;
  private readonly bob = new Vector3();
  private readonly bobPrev = new Vector3();
  private started = false;
  private readonly len = 0.17;
  private spin = 0;
  private glowColor = new Color3();
  private glow = 0;
  private time = 0;

  constructor(scene: Scene, name: string, outline: OutlineManager) {
    this.scene = scene;
    this.name = name;
    this.outline = outline;
    this.pivot = new TransformNode(`${name}_pivot`, scene);
    this.pivot.rotationQuaternion = Quaternion.Identity();
    this.mat = createToonMaterial(scene, `${name}_mat`, null);
    this.stringMat = createToonMaterial(scene, `${name}_strMat`, null, new Color3(0.08, 0.06, 0.06));
    this.string = CreateCylinder(`${name}_str`, { diameter: 0.012, height: 1, tessellation: 5 }, scene);
    this.string.material = this.stringMat;
    this.string.parent = this.pivot;
    this.string.position.y = -this.len / 2;
    this.string.scaling.y = this.len;
    this.string.isPickable = false;
  }

  configure(shape: CharmShape, color: Color3, glowColor: Color3, glow: number): void {
    if (shape !== this.shape) {
      if (this.body) {
        this.outline.releaseTemplate(this.body);
        this.body.dispose(false, false);
      }
      const size = shape === "coin" ? 0.13 : 0.15;
      const m = charmMesh(shape, `${this.name}_${shape}`, this.scene, size);
      m.material = this.mat;
      m.parent = this.pivot;
      m.position.y = -this.len;
      m.isPickable = false;
      m.alwaysSelectAsActiveMesh = true;
      this.mat.backFaceCulling = shape !== "crescent";
      this.outline.addMesh(m);
      this.body = m;
      this.shape = shape;
    }
    this.mat.diffuseColor.copyFrom(color);
    this.glowColor.copyFrom(glowColor);
    this.glow = glow;
  }

  setEnabled(on: boolean): void {
    this.pivot.setEnabled(on);
    if (!on) this.started = false;
  }

  /** Vị trí quả bùa (thế giới) ở khung vừa cập nhật, cho vfx tỏa hạt. */
  get bobPosition(): Vector3 {
    return this.bob;
  }

  update(dt: number, f: BodyFrame): void {
    if (!this.pivot.isEnabled()) return;
    const h = Math.min(dt, 1 / 30);
    this.time += dt;
    const anchor = f.hip.add(f.right.scale(0.2)).addInPlace(f.fwd.scale(0.03)).addInPlace(UP.scale(0.02));
    if (!this.started) {
      this.bob.copyFrom(anchor).addInPlace(UP.scale(-this.len));
      this.bobPrev.copyFrom(this.bob);
      this.started = true;
    }
    const vx = (this.bob.x - this.bobPrev.x) * 0.96;
    const vy = (this.bob.y - this.bobPrev.y) * 0.96;
    const vz = (this.bob.z - this.bobPrev.z) * 0.96;
    this.bobPrev.copyFrom(this.bob);
    this.bob.x += vx;
    this.bob.y += vy + GRAVITY * h * h;
    this.bob.z += vz;
    const d = this.bob.subtract(anchor);
    const l = d.length() || 1e-6;
    // Không văng vào đùi: giữ quả bùa ra ngoài hông một chút.
    this.bob.copyFrom(anchor).addInPlace(d.scaleInPlace(this.len / l));
    const out = Vector3.Dot(this.bob.subtract(f.hip), f.right);
    if (out < 0.17) this.bob.addInPlace(f.right.scale(0.17 - out));

    this.pivot.position.copyFrom(anchor);
    const dir = this.bob.subtract(anchor).normalize();
    const q = this.pivot.rotationQuaternion!;
    Quaternion.FromUnitVectorsToRef(new Vector3(0, -1, 0), dir, q);
    this.spin += dt * 0.9;
    q.multiplyInPlace(Quaternion.RotationAxis(UP, Math.sin(this.spin) * 0.9));
    const pulse = 0.75 + 0.25 * Math.sin(this.time * 3.2);
    this.mat.emissiveColor.copyFrom(this.glowColor).scaleInPlace(this.glow * pulse);
  }

  dispose(): void {
    if (this.body) {
      this.outline.releaseTemplate(this.body);
      this.body.dispose(false, false);
    }
    this.string.dispose(false, false);
    this.pivot.dispose(false, false);
    this.mat.dispose(false, false);
    this.stringMat.dispose(false, false);
  }
}

// ---------------------------------------------------------------- vệt sáng theo lưỡi

/** Số mẫu (khung) giữ lại và số đoạn chia nhỏ giữa hai mẫu (nội suy Catmull-Rom cho dải cong mượt). */
const TRAIL_SAMPLES = 8;
const TRAIL_SUB = 4;
const TRAIL_VERTS = (TRAIL_SAMPLES - 1) * TRAIL_SUB + 1;

const TRAIL_VERTEX = `precision highp float;
attribute vec3 position;
attribute vec2 uv;
uniform mat4 viewProjection;
varying vec2 vUV;
void main(void) {
  vUV = uv;
  gl_Position = viewProjection * vec4(position, 1.0);
}`;

const TRAIL_FRAGMENT = `precision highp float;
varying vec2 vUV;
uniform vec3 cGlow;
uniform vec3 cCore;
uniform float uAlpha;
void main(void) {
  float age = vUV.x;
  float fade = pow(1.0 - age, 2.2);
  float across = vUV.y;
  // Sáng dần về phía mũi lưỡi, mép ngoài có viền lõi sáng.
  float edge = smoothstep(0.0, 0.5, across) * (0.25 + 0.75 * across);
  float rim = smoothstep(0.82, 1.0, across);
  vec3 c = mix(cGlow, cCore, rim * (1.0 - age * 0.7));
  gl_FragColor = vec4(c * fade * (edge + rim * 0.6) * uAlpha, 1.0);
}`;

function catmull(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

/** Dải quét sáng theo hai lưỡi: mỗi lưỡi giữ TRAIL_SAMPLES cặp (giữa lưỡi, mũi lưỡi) gần nhất. */
export class BladeTrail {
  readonly mesh: Mesh;
  private readonly mat: ShaderMaterial;
  private readonly hist = new Float32Array(TRAIL_SAMPLES * 12);
  private readonly positions = new Float32Array(2 * TRAIL_VERTS * 2 * 3);
  private filled = 0;
  alpha = 0;

  constructor(scene: Scene, name: string) {
    this.mat = new ShaderMaterial(
      `${name}_mat`,
      scene,
      { vertexSource: TRAIL_VERTEX, fragmentSource: TRAIL_FRAGMENT },
      { attributes: ["position", "uv"], uniforms: ["viewProjection", "cGlow", "cCore", "uAlpha"], needAlphaBlending: true },
    );
    this.mat.backFaceCulling = false;
    this.mat.disableDepthWrite = true;
    this.mat.alphaMode = Constants.ALPHA_ONEONE;
    this.mesh = new Mesh(name, scene);
    const uvs: number[] = [];
    const idx: number[] = [];
    for (let b = 0; b < 2; b++) {
      for (let i = 0; i < TRAIL_VERTS; i++) {
        const age = i / (TRAIL_VERTS - 1);
        uvs.push(age, 0, age, 1);
        if (i < TRAIL_VERTS - 1) {
          const a = (b * TRAIL_VERTS + i) * 2;
          idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
    }
    const vd = new VertexData();
    vd.positions = this.positions;
    vd.uvs = uvs;
    vd.indices = idx;
    vd.applyToMesh(this.mesh, true);
    this.mesh.material = this.mat;
    this.mesh.isPickable = false;
    this.mesh.alwaysSelectAsActiveMesh = true;
    this.mesh.doNotSyncBoundingInfo = true;
    this.mesh.alphaIndex = 12;
  }

  setColors(glow: Color3, core: Color3): void {
    this.mat.setColor3("cGlow", glow);
    this.mat.setColor3("cCore", core);
  }

  reset(): void {
    this.filled = 0;
  }

  /** seg: [lMid, lTip, rMid, rTip] (12 số, thế giới). */
  push(seg: Float32Array): void {
    const h = this.hist;
    h.copyWithin(12, 0, (TRAIL_SAMPLES - 1) * 12);
    h.set(seg.subarray(0, 12), 0);
    if (this.filled === 0) {
      // Lần đầu: lấp đầy lịch sử bằng mẫu hiện tại (dải co về một đoạn, không thấy).
      for (let i = 1; i < TRAIL_SAMPLES; i++) h.set(seg.subarray(0, 12), i * 12);
    }
    this.filled = Math.min(TRAIL_SAMPLES, this.filled + 1);
    const pos = this.positions;
    const last = TRAIL_SAMPLES - 1;
    for (let b = 0; b < 2; b++) {
      for (let v = 0; v < TRAIL_VERTS; v++) {
        const i = Math.min(last - 1, Math.floor(v / TRAIL_SUB));
        const t = v / TRAIL_SUB - i;
        const i0 = Math.max(0, i - 1);
        const i2 = Math.min(last, i + 1);
        const i3 = Math.min(last, i + 2);
        const o = (b * TRAIL_VERTS + v) * 6;
        for (let c = 0; c < 6; c++) {
          const k = b * 6 + c;
          pos[o + c] = catmull(h[i0 * 12 + k]!, h[i * 12 + k]!, h[i2 * 12 + k]!, h[i3 * 12 + k]!, t);
        }
      }
    }
    this.mesh.updateVerticesData(VertexBuffer.PositionKind, pos, false, false);
    this.mat.setFloat("uAlpha", this.alpha);
  }

  setEnabled(on: boolean): void {
    this.mesh.setEnabled(on);
    if (!on) this.filled = 0;
  }

  dispose(): void {
    this.mesh.dispose(false, false);
    this.mat.dispose(true, false);
  }
}
