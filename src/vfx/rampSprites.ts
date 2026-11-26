import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Constants } from "@babylonjs/core/Engines/constants";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Vector2 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import type { Palette } from "./palettes";
import { RAMP_FRAGMENT, RAMP_VERTEX } from "./shaders";
import { VFX_ASSET_DIR } from "./textures";

/*
 * Lô hạt tô màu bằng dải ba điểm, có flipbook. Mỗi trang ảnh (ảnh xám 1024, lưới 4x4 ô 256 px do GPT image
 * vẽ, tools/vfx/process_hazard_fx.py xử lý) có tối đa hai lô: cộng màu và trộn alpha. Mỗi lô một lưới, một
 * vật liệu, một lần vẽ; lưới tắt khi không còn hạt. Mọi lô tạo sẵn lúc dựng FxCore (shader được làm ấm ngay),
 * phát hạt chỉ ghi số vào mảng có sẵn nên không tạo vật liệu hay lưới mới khi chơi.
 *
 * Màu: mỗi hạt mang bảng ba điểm riêng (cạnh, giữa, lõi) trong thuộc tính đỉnh, độ xám của ảnh chọn điểm
 * trên dải. Ngưỡng tan (dissolve) chạy theo đời hạt để vụ nổ, khói rã ra thay vì mờ đều.
 */

/** Trang ảnh và số ô mỗi cạnh. */
export const RAMP_PAGES = {
  /** Vụ nổ cuộn mây: 16 khung từ chớp lõi tới tan rã. */
  burst: "fx_burst.webp",
  /** Cụm khói, bụi mềm: 16 khung từ đặc tới tan. */
  smoke: "fx_smoke.webp",
  /** Cột nước dựng rồi đổ (đáy ở mép dưới ô). */
  splash: "fx_splash.webp",
  /** Cụm gai tinh thể trồi lên rồi vỡ (đáy ở mép dưới ô). */
  crystal: "fx_crystal.webp",
  /** Ô rời: vật thể, mảnh vụn, hình người, vết nứt. Xem PROP. */
  props: "fx_props.webp",
} as const;

export type RampPage = keyof typeof RAMP_PAGES;

/** Ô trong trang props. Vũ khí đã xoay sẵn mũi về bên phải ảnh (theo u). */
export const PROP = {
  shard: 0,
  harpoon: 1,
  knife: 2,
  pod: 3,
  rock: 4,
  pebbles: 5,
  goo: 6,
  drop: 7,
  assassin: 8,
  crack: 9,
  orb: 10,
  cut: 11,
} as const;

const GRID = 4;

/**
 * billboard: quay về camera. flat: nằm trên đất, rot là hướng. upright: quay về camera nhưng neo mép dưới ảnh
 * tại (x, y, z), dùng cho thứ mọc từ đất (cột nước, gai, bóng người). along: dọc theo vận tốc (vũ khí bay), mũi ảnh (bên phải) về phía trước.
 */
export type RampMode = "billboard" | "flat" | "upright" | "along";

export interface RampParticle {
  /** Chỗ trong lô (cố định). */
  readonly index: number;
  active: boolean;
  serial: number;
  mode: RampMode;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  drag: number;
  age: number;
  life: number;
  delay: number;
  size0: number;
  size1: number;
  /** Cao trên rộng (upright, billboard) hoặc ngang trên dài (along). */
  aspect: number;
  rot: number;
  spin: number;
  /** Bảng màu lúc phát (chỉ đọc: màu đã ghi vào lưới khi phát, đổi ở đây không có tác dụng). */
  readonly pal: Palette;
  a0: number;
  a1: number;
  fadeIn: number;
  /** Ô đầu, số khung, lặp theo fps (0 là chạy hết dải khung trong đời hạt), mũ đường cong khung. */
  frame0: number;
  frames: number;
  fps: number;
  fpow: number;
  /** Ngưỡng tan đầu và cuối đời. */
  dis0: number;
  dis1: number;
  /** Hướng dọc vệt cho mode along khi không có vận tốc. */
  dirX: number;
  dirZ: number;
}

export interface RampEmit {
  mode?: RampMode;
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  gravity?: number;
  drag?: number;
  life: number;
  /** Trễ trước khi hiện (giây). */
  delay?: number;
  size0: number;
  size1?: number;
  aspect?: number;
  rot?: number;
  spin?: number;
  pal: Palette;
  alpha?: number;
  alphaEnd?: number;
  fadeIn?: number;
  frame?: number;
  frames?: number;
  fps?: number;
  fpow?: number;
  dissolve?: number;
  dissolveEnd?: number;
  dirX?: number;
  dirZ?: number;
}

function blank(index: number): RampParticle {
  return {
    index, active: false, serial: 0, mode: "billboard", x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, gravity: 0, drag: 0,
    age: 0, life: 1, delay: 0, size0: 1, size1: 1, aspect: 1, rot: 0, spin: 0,
    pal: { edge: { r: 0, g: 0, b: 0 }, mid: { r: 1, g: 1, b: 1 }, core: { r: 1, g: 1, b: 1 } },
    a0: 1, a1: 0, fadeIn: 0, frame0: 0, frames: 1, fps: 0, fpow: 1, dis0: 0, dis1: 0, dirX: 0, dirZ: 1,
  };
}

export class RampBatch {
  readonly mesh: Mesh;
  readonly mat: ShaderMaterial;
  private readonly scene: Scene;
  private readonly parts: RampParticle[] = [];
  private readonly pos: Float32Array;
  private readonly uv: Float32Array;
  private readonly edge: Float32Array;
  private readonly mid: Float32Array;
  private readonly core: Float32Array;
  private readonly frame: Float32Array;
  private serial = 0;
  private cursor = 0;
  private dirty = false;
  /** Có hạt mới phát từ lần đẩy dữ liệu trước: màu (tĩnh theo đời hạt) cần đẩy lại. */
  private colorDirty = false;
  liveCount = 0;

  constructor(scene: Scene, name: string, tex: Texture, capacity: number, additive: boolean, solid: number, cut: number) {
    this.scene = scene;
    for (let i = 0; i < capacity; i++) this.parts.push(blank(i));
    this.pos = new Float32Array(capacity * 12);
    this.uv = new Float32Array(capacity * 8);
    this.edge = new Float32Array(capacity * 12);
    this.mid = new Float32Array(capacity * 12);
    this.core = new Float32Array(capacity * 12);
    this.frame = new Float32Array(capacity * 16);
    // Góc quad cố định: trên trái, trên phải, dưới phải, dưới trái (v tính từ trên xuống).
    for (let i = 0; i < capacity; i++) this.uv.set([0, 0, 1, 0, 1, 1, 0, 1], i * 8);
    const indices = new Uint32Array(capacity * 6);
    for (let i = 0; i < capacity; i++) {
      const v = i * 4;
      indices.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
    }
    const mesh = new Mesh(name, scene);
    mesh.setVerticesData(VertexBuffer.PositionKind, this.pos, true, 3);
    mesh.setVerticesData(VertexBuffer.UVKind, this.uv, false, 2);
    mesh.setVerticesData("aEdge", this.edge, true, 3);
    mesh.setVerticesData("aMid", this.mid, true, 3);
    mesh.setVerticesData("aCore", this.core, true, 3);
    mesh.setVerticesData("aFrame", this.frame, true, 4);
    mesh.setIndices(indices);
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.doNotSyncBoundingInfo = true;
    mesh.isPickable = false;
    // Trộn alpha vẽ trước (khói, nước), cộng màu vẽ sau cùng lớp với lô sáng cũ.
    mesh.alphaIndex = additive ? 18 : 6;
    mesh.setEnabled(false);
    this.mesh = mesh;

    const mat = new ShaderMaterial(
      name + "Mat",
      scene,
      { vertexSource: RAMP_VERTEX, fragmentSource: RAMP_FRAGMENT, spectorName: name },
      {
        attributes: ["position", "uv", "aEdge", "aMid", "aCore", "aFrame"],
        uniforms: ["viewProjection", "uGrid", "uSolid"],
        samplers: ["pageTex"],
        defines: additive ? [] : ["ALPHA_MODE"],
        needAlphaBlending: true,
      },
    );
    mat.setTexture("pageTex", tex);
    mat.setFloat("uGrid", GRID);
    mat.setVector2("uSolid", new Vector2(solid, cut));
    mat.backFaceCulling = false;
    mat.disableDepthWrite = true;
    mat.alphaMode = additive ? Constants.ALPHA_ONEONE : Constants.ALPHA_COMBINE;
    mesh.material = mat;
    this.mat = mat;
  }

  emit(o: RampEmit): RampParticle {
    const p = this.takeSlot();
    p.active = true;
    p.serial = ++this.serial;
    p.mode = o.mode ?? "billboard";
    p.x = o.x;
    p.y = o.y;
    p.z = o.z;
    p.vx = o.vx ?? 0;
    p.vy = o.vy ?? 0;
    p.vz = o.vz ?? 0;
    p.gravity = o.gravity ?? 0;
    p.drag = o.drag ?? 0;
    p.age = 0;
    p.delay = o.delay ?? 0;
    p.life = Math.max(0.01, o.life);
    p.size0 = o.size0;
    p.size1 = o.size1 ?? o.size0;
    p.aspect = o.aspect ?? 1;
    p.rot = o.rot ?? 0;
    p.spin = o.spin ?? 0;
    (p as { pal: Palette }).pal = o.pal;
    p.a0 = o.alpha ?? 1;
    p.a1 = o.alphaEnd ?? 0;
    p.fadeIn = o.fadeIn ?? 0;
    p.frame0 = o.frame ?? 0;
    p.frames = Math.max(1, o.frames ?? 1);
    p.fps = o.fps ?? 0;
    p.fpow = o.fpow ?? 1;
    p.dis0 = o.dissolve ?? 0;
    p.dis1 = o.dissolveEnd ?? p.dis0;
    p.dirX = o.dirX ?? 0;
    p.dirZ = o.dirZ ?? 1;
    // Bảng màu cố định suốt đời hạt: ghi một lần lúc phát, không ghi lại mỗi khung.
    const e = o.pal.edge, m = o.pal.mid, c = o.pal.core;
    for (let v = 0; v < 4; v++) {
      const k = p.index * 12 + v * 3;
      this.edge[k] = e.r; this.edge[k + 1] = e.g; this.edge[k + 2] = e.b;
      this.mid[k] = m.r; this.mid[k + 1] = m.g; this.mid[k + 2] = m.b;
      this.core[k] = c.r; this.core[k + 1] = c.g; this.core[k + 2] = c.b;
    }
    this.colorDirty = true;
    return p;
  }

  alive(p: RampParticle, serial: number): boolean {
    return p.active && p.serial === serial;
  }

  kill(p: RampParticle): void {
    p.active = false;
  }

  clear(): void {
    for (const p of this.parts) p.active = false;
  }

  clearTransient(maxLife: number): void {
    for (const p of this.parts) if (p.life <= maxLife) p.active = false;
  }

  update(dt: number): void {
    const cam = this.scene.activeCamera;
    if (!cam) return;
    const view = cam.getViewMatrix().m;
    const rx = view[0] as number, ry = view[4] as number, rz = view[8] as number;
    const ux = view[1] as number, uy = view[5] as number, uz = view[9] as number;
    const fx = view[2] as number, fy = view[6] as number, fz = view[10] as number;
    // Trục ngang của camera chiếu xuống mặt đất, cho tấm đứng.
    let hx = rx, hz = rz;
    const hl = Math.hypot(hx, hz) || 1;
    hx /= hl;
    hz /= hl;
    const pos = this.pos;
    let live = 0;
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i] as RampParticle;
      const o3 = i * 12;
      if (p.active) {
        if (p.delay > 0) p.delay -= dt;
        else {
          p.age += dt;
          if (p.age >= p.life) p.active = false;
        }
      }
      if (!p.active || p.delay > 0) {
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
      if (p.y < 0.04 && p.gravity > 0) {
        p.y = 0.04;
        p.vy = -p.vy * 0.25;
        p.vx *= 0.5;
        p.vz *= 0.5;
        p.spin *= 0.5;
      }
      p.rot += p.spin * dt;
      const t = p.age / p.life;
      const ease = 1 - (1 - t) * (1 - t);
      const size = p.size0 + (p.size1 - p.size0) * ease;
      let alpha = p.a0 + (p.a1 - p.a0) * t;
      if (p.fadeIn > 0 && t < p.fadeIn) alpha *= t / p.fadeIn;
      const w = size * 0.5;
      const h = w * p.aspect;
      // Tâm quad (cx, cy, cz) và hai nửa trục: A theo u (sang phải ảnh), B theo v (xuống dưới ảnh).
      let cx = p.x, cy = p.y, cz = p.z;
      let ax: number, ay: number, az: number, bx: number, by: number, bz: number;
      if (p.mode === "flat") {
        const s = Math.sin(p.rot), c = Math.cos(p.rot);
        ax = c * w; ay = 0; az = -s * w;
        bx = -s * h; by = 0; bz = -c * h;
      } else if (p.mode === "upright") {
        // Tấm quay hẳn về camera nhưng neo đáy ở (x, y, z): cột nước, gai tinh thể không bị bẹp khi camera nhìn chéo xuống.
        ax = hx * w; ay = 0; az = hz * w;
        bx = -ux * h; by = -uy * h; bz = -uz * h;
        cx = p.x + ux * h;
        cy = p.y + uy * h;
        cz = p.z + uz * h;
      } else if (p.mode === "along") {
        let dx = p.vx, dy = p.vy, dz = p.vz;
        if (Math.hypot(dx, dy, dz) < 1e-4) {
          dx = p.dirX; dy = 0; dz = p.dirZ;
        }
        const dot = dx * fx + dy * fy + dz * fz;
        dx -= fx * dot; dy -= fy * dot; dz -= fz * dot;
        const l = Math.hypot(dx, dy, dz) || 1;
        dx /= l; dy /= l; dz /= l;
        ax = dx * w; ay = dy * w; az = dz * w;
        const nx = fy * dz - fz * dy, ny = fz * dx - fx * dz, nz = fx * dy - fy * dx;
        bx = nx * h; by = ny * h; bz = nz * h;
      } else {
        const s = Math.sin(p.rot), c = Math.cos(p.rot);
        ax = (rx * c + ux * s) * w; ay = (ry * c + uy * s) * w; az = (rz * c + uz * s) * w;
        bx = (rx * s - ux * c) * h; by = (ry * s - uy * c) * h; bz = (rz * s - uz * c) * h;
        // Tấm lớn (vụ nổ, cụm khói) đặt thấp sẽ cắm xuống đất và bị cắt thành đường thẳng: nâng tâm cho góc thấp nhất chạm đất.
        const low = cy - Math.abs(ay) - Math.abs(by);
        if (low < 0.02 && p.gravity === 0) cy += 0.02 - low;
      }
      pos[o3] = cx - ax - bx; pos[o3 + 1] = cy - ay - by; pos[o3 + 2] = cz - az - bz;
      pos[o3 + 3] = cx + ax - bx; pos[o3 + 4] = cy + ay - by; pos[o3 + 5] = cz + az - bz;
      pos[o3 + 6] = cx + ax + bx; pos[o3 + 7] = cy + ay + by; pos[o3 + 8] = cz + az + bz;
      pos[o3 + 9] = cx - ax + bx; pos[o3 + 10] = cy - ay + by; pos[o3 + 11] = cz - az + bz;

      // Khung flipbook: hai khung kề nhau và hệ số trộn.
      let f0 = p.frame0, f1 = p.frame0, fb = 0;
      if (p.frames > 1) {
        let f: number;
        if (p.fps > 0) {
          f = (p.age * p.fps) % p.frames;
          const i0 = Math.floor(f);
          f0 = p.frame0 + i0;
          f1 = p.frame0 + ((i0 + 1) % p.frames);
          fb = f - i0;
        } else {
          f = Math.pow(t, p.fpow) * (p.frames - 1);
          const i0 = Math.min(p.frames - 1, Math.floor(f));
          f0 = p.frame0 + i0;
          f1 = p.frame0 + Math.min(p.frames - 1, i0 + 1);
          fb = f - i0;
        }
      }
      const dis = p.dis0 + (p.dis1 - p.dis0) * t;
      const o4 = i * 16;
      // Khung 2 và hệ số trộn gộp một số: phần nguyên là khung, phần lẻ là trộn.
      const f1b = f1 + Math.min(fb, 0.999);
      for (let v = 0; v < 4; v++) {
        const o = o4 + v * 4;
        this.frame[o] = f0; this.frame[o + 1] = f1b; this.frame[o + 2] = dis; this.frame[o + 3] = alpha;
      }
    }
    this.liveCount = live;
    this.mesh.setEnabled(live > 0);
    if (live > 0 || this.dirty) {
      const mesh = this.mesh;
      mesh.updateVerticesData(VertexBuffer.PositionKind, pos, false, false);
      mesh.updateVerticesData("aFrame", this.frame, false, false);
      if (this.colorDirty) {
        mesh.updateVerticesData("aEdge", this.edge, false, false);
        mesh.updateVerticesData("aMid", this.mid, false, false);
        mesh.updateVerticesData("aCore", this.core, false, false);
        this.colorDirty = false;
      }
    }
    this.dirty = live > 0;
  }

  dispose(): void {
    this.mesh.dispose(false, false);
    this.mat.dispose(true, false);
    this.parts.length = 0;
  }

  private takeSlot(): RampParticle {
    const n = this.parts.length;
    for (let k = 0; k < n; k++) {
      const i = (this.cursor + k) % n;
      const p = this.parts[i] as RampParticle;
      if (!p.active) {
        this.cursor = (i + 1) % n;
        return p;
      }
    }
    let best = this.parts[0] as RampParticle;
    let bestLeft = Infinity;
    for (const p of this.parts) {
      const left = p.life - p.age + p.delay;
      if (left < bestLeft) {
        bestLeft = left;
        best = p;
      }
    }
    return best;
  }
}

/**
 * Cấu hình lô: trang, cộng màu hay không, sức chứa, độ đặc và mức cắt (đổi xám thành độ che, chỉ lô alpha).
 */
const BATCHES = {
  burstAdd: { page: "burst", add: true, cap: 64, solid: 1, cut: 0 },
  smoke: { page: "smoke", add: false, cap: 160, solid: 1.5, cut: 0 },
  smokeAdd: { page: "smoke", add: true, cap: 64, solid: 1, cut: 0 },
  splash: { page: "splash", add: false, cap: 48, solid: 2.4, cut: 0.06 },
  splashAdd: { page: "splash", add: true, cap: 32, solid: 1, cut: 0 },
  crystal: { page: "crystal", add: false, cap: 48, solid: 3.5, cut: 0.32 },
  crystalAdd: { page: "crystal", add: true, cap: 48, solid: 1, cut: 0 },
  props: { page: "props", add: false, cap: 220, solid: 5, cut: 0.03 },
  propsAdd: { page: "props", add: true, cap: 96, solid: 1, cut: 0 },
} as const satisfies Record<string, { page: RampPage; add: boolean; cap: number; solid: number; cut: number }>;

export type RampBatchName = keyof typeof BATCHES;

/** Mọi trang ảnh và mọi lô tô dải màu, sống suốt đời FxCore. */
export class RampSystem {
  readonly b: Record<RampBatchName, RampBatch>;
  private readonly textures: Texture[] = [];

  constructor(scene: Scene) {
    const tex = {} as Record<RampPage, Texture>;
    for (const page of Object.keys(RAMP_PAGES) as RampPage[]) {
      // invertY = false: v = 0 là mép trên ảnh, khớp cách đánh số ô từ trên xuống.
      const t = new Texture(VFX_ASSET_DIR + RAMP_PAGES[page], scene, false, false, Texture.TRILINEAR_SAMPLINGMODE);
      t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
      tex[page] = t;
      this.textures.push(t);
    }
    const b = {} as Record<RampBatchName, RampBatch>;
    for (const [name, c] of Object.entries(BATCHES) as Array<[RampBatchName, (typeof BATCHES)[RampBatchName]]>) {
      b[name] = new RampBatch(scene, "fxRamp_" + name, tex[c.page], c.cap, c.add, c.solid, c.cut);
    }
    this.b = b;
  }

  /** Biên dịch sẵn mọi shader (gọi lúc màn tải còn che). */
  warm(): void {
    for (const batch of Object.values(this.b)) batch.mat.forceCompilation(batch.mesh);
  }

  update(dt: number): void {
    for (const batch of Object.values(this.b)) batch.update(dt);
  }

  clearTransient(maxLife: number): void {
    for (const batch of Object.values(this.b)) batch.clearTransient(maxLife);
  }

  /** Tổng số hạt đang sống (để đo). */
  get liveCount(): number {
    let n = 0;
    for (const batch of Object.values(this.b)) n += batch.liveCount;
    return n;
  }

  dispose(): void {
    for (const batch of Object.values(this.b)) batch.dispose();
    for (const t of this.textures) t.dispose();
    this.textures.length = 0;
  }
}
