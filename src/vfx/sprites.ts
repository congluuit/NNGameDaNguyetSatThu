import { Constants } from "@babylonjs/core/Engines/constants";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import type { Scene } from "@babylonjs/core/scene";
import { SPRITE_FRAGMENT, SPRITE_VERTEX } from "./shaders";
import { ATLAS_GRID, cellUv } from "./textures";
import type { FxTextures } from "./textures";
import type { Rgb } from "./palettes";

/*
 * Lô hạt tự viết: mọi hạt của một lô nằm chung một lưới, một lần vẽ. CPU tính vị trí bốn góc mỗi khung.
 * Có giới hạn cứng số hạt, đầy thì ghi đè hạt sắp chết nhất, nên 30 quái trúng cùng lúc không làm
 * tăng số lần vẽ.
 */

/** billboard: quay mặt về camera. streak: kéo dài theo vận tốc. flat: nằm trên mặt đất, quay theo hướng. */
export type SpriteMode = "billboard" | "streak" | "flat";

export interface Particle {
  active: boolean;
  serial: number;
  mode: SpriteMode;
  cell: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Gia tốc rơi (m/s2, dương là rơi xuống) và cản (1/giây). */
  gravity: number;
  drag: number;
  age: number;
  life: number;
  size0: number;
  size1: number;
  /** Tỉ lệ dài trên rộng (streak: chiều dài = max(size, tốc độ * stretch)). */
  stretch: number;
  /** Góc xoay (billboard) hoặc hướng (flat, radian theo atan2(fx, fz)) và tốc độ quay. */
  rot: number;
  spin: number;
  r: number;
  g: number;
  b: number;
  a0: number;
  a1: number;
  /** Phần đầu đời để hiện dần (0..1). */
  fadeIn: number;
}

export interface EmitOptions {
  mode?: SpriteMode;
  cell: number;
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  gravity?: number;
  drag?: number;
  life: number;
  size0: number;
  size1?: number;
  stretch?: number;
  rot?: number;
  spin?: number;
  color: Rgb;
  alpha?: number;
  alphaEnd?: number;
  fadeIn?: number;
}

type CellUv = [number, number, number, number];
const CELL_UVS: CellUv[] = Array.from({ length: ATLAS_GRID * ATLAS_GRID }, (_, i) => cellUv(i));

function blankParticle(): Particle {
  return {
    active: false, serial: 0, mode: "billboard", cell: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
    gravity: 0, drag: 0, age: 0, life: 1, size0: 1, size1: 1, stretch: 0, rot: 0, spin: 0,
    r: 1, g: 1, b: 1, a0: 1, a1: 0, fadeIn: 0,
  };
}

export class SpriteBatch {
  private readonly mesh: Mesh;
  private readonly mat: ShaderMaterial;
  private readonly parts: Particle[] = [];
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly uv: Float32Array;
  private serial = 0;
  private cursor = 0;
  private readonly scene: Scene;
  /** Số hạt còn sống ở khung vừa tính. */
  liveCount = 0;

  constructor(scene: Scene, textures: FxTextures, name: string, capacity: number, alphaMode: boolean) {
    this.scene = scene;
    for (let i = 0; i < capacity; i++) this.parts.push(blankParticle());
    this.pos = new Float32Array(capacity * 12);
    this.col = new Float32Array(capacity * 16);
    this.uv = new Float32Array(capacity * 8);
    const indices = new Uint32Array(capacity * 6);
    for (let i = 0; i < capacity; i++) {
      const v = i * 4;
      indices.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
    }
    this.mesh = new Mesh(name, scene);
    this.mesh.setVerticesData(VertexBuffer.PositionKind, this.pos, true, 3);
    this.mesh.setVerticesData(VertexBuffer.ColorKind, this.col, true, 4);
    this.mesh.setVerticesData(VertexBuffer.UVKind, this.uv, true, 2);
    this.mesh.setIndices(indices);
    this.mesh.alwaysSelectAsActiveMesh = true;
    this.mesh.doNotSyncBoundingInfo = true;
    this.mesh.isPickable = false;
    this.mesh.alphaIndex = alphaMode ? 5 : 20;

    this.mat = new ShaderMaterial(
      name + "Mat",
      scene,
      { vertexSource: SPRITE_VERTEX, fragmentSource: SPRITE_FRAGMENT, spectorName: name },
      {
        attributes: ["position", "uv", "color"],
        uniforms: ["viewProjection"],
        samplers: ["atlas"],
        defines: alphaMode ? ["ALPHA_MODE"] : [],
        needAlphaBlending: true,
      },
    );
    this.mat.setTexture("atlas", textures.atlas);
    this.mat.backFaceCulling = false;
    this.mat.disableDepthWrite = true;
    this.mat.alphaMode = alphaMode ? Constants.ALPHA_COMBINE : Constants.ALPHA_ONEONE;
    this.mesh.material = this.mat;
  }

  /** Phát một hạt. Trả về hạt (giữ lại để dời theo thực thể, kiểm bằng serial). */
  emit(o: EmitOptions): Particle {
    const p = this.takeSlot();
    p.active = true;
    p.serial = ++this.serial;
    p.mode = o.mode ?? "billboard";
    p.cell = o.cell;
    p.x = o.x;
    p.y = o.y;
    p.z = o.z;
    p.vx = o.vx ?? 0;
    p.vy = o.vy ?? 0;
    p.vz = o.vz ?? 0;
    p.gravity = o.gravity ?? 0;
    p.drag = o.drag ?? 0;
    p.age = 0;
    p.life = Math.max(0.01, o.life);
    p.size0 = o.size0;
    p.size1 = o.size1 ?? o.size0;
    p.stretch = o.stretch ?? 0;
    p.rot = o.rot ?? 0;
    p.spin = o.spin ?? 0;
    p.r = o.color.r;
    p.g = o.color.g;
    p.b = o.color.b;
    p.a0 = o.alpha ?? 1;
    p.a1 = o.alphaEnd ?? 0;
    p.fadeIn = o.fadeIn ?? 0;
    return p;
  }

  /** Hạt còn là hạt đã phát với serial này. */
  alive(p: Particle, serial: number): boolean {
    return p.active && p.serial === serial;
  }

  kill(p: Particle): void {
    p.active = false;
  }

  clear(): void {
    for (const p of this.parts) p.active = false;
  }

  /** Tắt các hạt có đời ngắn (<= maxLife giây), giữ hạt bám lâu dài (cầu nguyên tố, đạn, trăng). */
  clearTransient(maxLife: number): void {
    for (const p of this.parts) if (p.life <= maxLife) p.active = false;
  }

  update(dt: number): void {
    const cam = this.scene.activeCamera;
    if (!cam) return;
    const view = cam.getViewMatrix().m;
    // Hàng của ma trận nhìn: trục phải, trục lên, trục tới của camera trong thế giới.
    const rx = view[0] as number, ry = view[4] as number, rz = view[8] as number;
    const ux = view[1] as number, uy = view[5] as number, uz = view[9] as number;
    const fx = view[2] as number, fy = view[6] as number, fz = view[10] as number;
    const pos = this.pos;
    const col = this.col;
    const uvs = this.uv;
    let live = 0;
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i] as Particle;
      const o3 = i * 12;
      if (p.active) {
        p.age += dt;
        if (p.age >= p.life) p.active = false;
      }
      if (!p.active) {
        pos.fill(0, o3, o3 + 12);
        continue;
      }
      live++;
      const k = Math.exp(-p.drag * dt);
      p.vx *= k;
      p.vz *= k;
      p.vy = p.vy * k - p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.02 && p.gravity > 0) {
        p.y = 0.02;
        p.vy = -p.vy * 0.3;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
      p.rot += p.spin * dt;
      const t = p.age / p.life;
      const ease = 1 - (1 - t) * (1 - t);
      const size = p.size0 + (p.size1 - p.size0) * ease;
      let alpha = p.a0 + (p.a1 - p.a0) * t;
      if (p.fadeIn > 0 && t < p.fadeIn) alpha *= t / p.fadeIn;
      const h = size * 0.5;
      // Hai trục nửa cạnh của quad: A theo u (ngang ảnh), B theo v (dọc ảnh, từ trên xuống).
      let ax: number, ay: number, az: number, bx: number, by: number, bz: number;
      if (p.mode === "flat") {
        const s = Math.sin(p.rot), c = Math.cos(p.rot);
        // Hướng tới (s, c) trên XZ. Đỉnh ảnh hướng về phía trước.
        ax = c * h; ay = 0; az = -s * h;
        bx = -s * h; by = 0; bz = -c * h;
      } else if (p.mode === "streak") {
        const dot = p.vx * fx + p.vy * fy + p.vz * fz;
        let dx = p.vx - fx * dot, dy = p.vy - fy * dot, dz = p.vz - fz * dot;
        const len = Math.hypot(dx, dy, dz);
        if (len < 1e-4) {
          dx = rx; dy = ry; dz = rz;
        } else {
          dx /= len; dy /= len; dz /= len;
        }
        const half = Math.max(h, (Math.hypot(p.vx, p.vy, p.vz) * p.stretch) * 0.5);
        ax = dx * half; ay = dy * half; az = dz * half;
        // Pháp tuyến ngang = tới x hướng.
        const nx = fy * dz - fz * dy, ny = fz * dx - fx * dz, nz = fx * dy - fy * dx;
        const w = h * 0.35;
        bx = nx * w; by = ny * w; bz = nz * w;
      } else {
        const s = Math.sin(p.rot), c = Math.cos(p.rot);
        ax = (rx * c + ux * s) * h; ay = (ry * c + uy * s) * h; az = (rz * c + uz * s) * h;
        bx = (rx * s - ux * c) * h; by = (ry * s - uy * c) * h; bz = (rz * s - uz * c) * h;
      }
      // Góc: (-A -B) trên trái, (+A -B) trên phải, (+A +B) dưới phải, (-A +B) dưới trái.
      pos[o3] = p.x - ax - bx; pos[o3 + 1] = p.y - ay - by; pos[o3 + 2] = p.z - az - bz;
      pos[o3 + 3] = p.x + ax - bx; pos[o3 + 4] = p.y + ay - by; pos[o3 + 5] = p.z + az - bz;
      pos[o3 + 6] = p.x + ax + bx; pos[o3 + 7] = p.y + ay + by; pos[o3 + 8] = p.z + az + bz;
      pos[o3 + 9] = p.x - ax + bx; pos[o3 + 10] = p.y - ay + by; pos[o3 + 11] = p.z - az + bz;
      const o4 = i * 16;
      for (let v = 0; v < 4; v++) {
        col[o4 + v * 4] = p.r;
        col[o4 + v * 4 + 1] = p.g;
        col[o4 + v * 4 + 2] = p.b;
        col[o4 + v * 4 + 3] = alpha;
      }
      const [u0, v0, u1, v1] = CELL_UVS[p.cell] ?? CELL_UVS[0] as CellUv;
      const o2 = i * 8;
      uvs[o2] = u0; uvs[o2 + 1] = v0;
      uvs[o2 + 2] = u1; uvs[o2 + 3] = v0;
      uvs[o2 + 4] = u1; uvs[o2 + 5] = v1;
      uvs[o2 + 6] = u0; uvs[o2 + 7] = v1;
    }
    this.liveCount = live;
    this.mesh.setEnabled(live > 0);
    if (live > 0 || this.dirty) {
      this.mesh.updateVerticesData(VertexBuffer.PositionKind, pos, false, false);
      this.mesh.updateVerticesData(VertexBuffer.ColorKind, col, false, false);
      this.mesh.updateVerticesData(VertexBuffer.UVKind, uvs, false, false);
    }
    this.dirty = live > 0;
  }

  /** Biên dịch sẵn shader. */
  warm(): void {
    this.mat.forceCompilation(this.mesh);
  }

  dispose(): void {
    this.mesh.dispose(false, false);
    this.mat.dispose(true, false);
    this.parts.length = 0;
  }

  private dirty = false;

  private takeSlot(): Particle {
    const n = this.parts.length;
    for (let k = 0; k < n; k++) {
      const i = (this.cursor + k) % n;
      const p = this.parts[i] as Particle;
      if (!p.active) {
        this.cursor = (i + 1) % n;
        return p;
      }
    }
    // Đầy: ghi đè hạt sắp tàn nhất.
    let best = this.parts[0] as Particle;
    let bestLeft = Infinity;
    for (const p of this.parts) {
      const left = p.life - p.age;
      if (left < bestLeft) {
        bestLeft = left;
        best = p;
      }
    }
    return best;
  }
}
