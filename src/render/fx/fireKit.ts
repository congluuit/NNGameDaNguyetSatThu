// Bộ lửa và khói môi trường dùng chung cho cả trại lửa và sân chiến đấu: ba texture xám (flipbook ngọn
// lửa, dải lưỡi lửa lặp, khói lặp; do GPT image tạo, xử lý bằng tools/vfx/process_env_fire.py), một vật
// liệu lửa cộng màu và một vật liệu khói trộn alpha. Mọi lưới lửa (lửa trại, đuốc, lòng cổng) dùng chung
// vật liệu lửa; bảng màu, cường độ đặt riêng từng lưới trong onBind (instance dùng chung tham số với lưới gốc).
// Kit sống suốt đời Renderer, vào ra trại hay đổi phòng không tạo lại texture, vật liệu.
import { Constants } from "@babylonjs/core/Engines/constants";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import { FIRE_LAYER } from "./fireShaders";

/** Dải màu ba điểm (RGB tuyến tính, lõi được phép lớn hơn 1 để cộng màu chói). */
export interface FirePalette {
  edge: [number, number, number];
  mid: [number, number, number];
  core: [number, number, number];
}

/** Bảng màu lửa môi trường. Cùng texture, chỉ đổi màu. */
export const FIRE_PALETTES = {
  /** Lửa trại: mép đỏ thẫm, giữa cam, lõi trắng vàng. */
  camp: { edge: [0.42, 0.03, 0.0], mid: [1.2, 0.36, 0.05], core: [1.38, 1.06, 0.6] },
  /** Đuốc phòng thường: lửa ma bạc xanh. */
  silver: { edge: [0.03, 0.08, 0.28], mid: [0.32, 0.58, 1.1], core: [0.95, 1.1, 1.3] },
  /** Đuốc phòng tinh anh: đỏ cam. */
  ember: { edge: [0.4, 0.02, 0.0], mid: [1.25, 0.3, 0.06], core: [1.4, 0.95, 0.6] },
  /** Đuốc phòng boss và lòng cổng: đỏ máu. */
  blood: { edge: [0.32, 0.0, 0.02], mid: [1.2, 0.07, 0.06], core: [1.35, 0.62, 0.55] },
} satisfies Record<string, FirePalette>;

export type FirePaletteName = keyof typeof FIRE_PALETTES;

/** Thư mục ảnh VFX (cùng chỗ với src/vfx). */
const ASSET_DIR = `${import.meta.env.BASE_URL}assets/vfx/`;

interface FireParams {
  palette: FirePalette;
  /** x cường độ, y số khung mỗi giây của flipbook, z số ô mỗi cạnh, w độ khuếch. */
  a: [number, number, number, number];
}

interface SmokeParams {
  color: [number, number, number];
  warm: [number, number, number];
  /** x độ đậm, y tốc độ trôi, z độ ấm ở đáy, w hệ số lặp ngang. */
  a: [number, number, number, number];
}

/** Một tấm trong lưới lửa hoặc khói: x giữa, rộng, đáy, cao (mét), z dời về phía camera, loại lớp, hạt giống. */
export interface FxQuad {
  x: number;
  w: number;
  y: number;
  h: number;
  z?: number;
  layer: number;
  seed: number;
}

export class FireKit {
  readonly fireMat: ShaderMaterial;
  readonly smokeMat: ShaderMaterial;
  private readonly textures: Texture[];
  private readonly fireParams = new Map<AbstractMesh, FireParams>();
  private readonly smokeParams = new Map<AbstractMesh, SmokeParams>();
  private time = 0;

  constructor(scene: Scene) {
    const tex = (file: string, wrap: boolean): Texture => {
      const t = new Texture(`${ASSET_DIR}${file}`, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE);
      t.wrapU = t.wrapV = wrap ? Texture.WRAP_ADDRESSMODE : Texture.CLAMP_ADDRESSMODE;
      return t;
    };
    const flip = tex("env_flame_flipbook.png", false);
    const strip = tex("env_flame_strip.png", true);
    const smoke = tex("env_smoke.png", true);
    this.textures = [flip, strip, smoke];

    this.fireMat = new ShaderMaterial("envFireMat", scene, { vertex: "nstEnvFire", fragment: "nstEnvFire" }, {
      attributes: ["position", "uv", "uv2"],
      uniforms: ["world", "view", "viewProjection", "time", "fLayers", "cEdge", "cMid", "cCore", "fA"],
      samplers: ["flipTex", "stripTex", "noiseTex"],
      needAlphaBlending: true,
    });
    this.fireMat.setTexture("flipTex", flip);
    this.fireMat.setTexture("stripTex", strip);
    this.fireMat.setTexture("noiseTex", smoke);
    this.fireMat.alphaMode = Constants.ALPHA_ADD;

    this.smokeMat = new ShaderMaterial("envSmokeMat", scene, { vertex: "nstEnvSmoke", fragment: "nstEnvSmoke" }, {
      attributes: ["position", "uv", "uv2"],
      uniforms: ["world", "view", "viewProjection", "time", "fLayers", "sColor", "sWarm", "sA"],
      samplers: ["smokeTex"],
      needAlphaBlending: true,
    });
    this.smokeMat.setTexture("smokeTex", smoke);
    this.smokeMat.alphaMode = Constants.ALPHA_COMBINE;

    for (const m of [this.fireMat, this.smokeMat]) {
      m.backFaceCulling = false;
      m.disableDepthWrite = true;
      m.setFloat("fLayers", 1);
    }
    this.fireMat.onBindObservable.add((mesh) => {
      const p = this.fireParams.get(mesh);
      const e = this.fireMat.getEffect();
      if (!p || !e) return;
      e.setFloat3("cEdge", p.palette.edge[0], p.palette.edge[1], p.palette.edge[2]);
      e.setFloat3("cMid", p.palette.mid[0], p.palette.mid[1], p.palette.mid[2]);
      e.setFloat3("cCore", p.palette.core[0], p.palette.core[1], p.palette.core[2]);
      e.setFloat4("fA", p.a[0], p.a[1], p.a[2], p.a[3]);
    });
    this.smokeMat.onBindObservable.add((mesh) => {
      const p = this.smokeParams.get(mesh);
      const e = this.smokeMat.getEffect();
      if (!p || !e) return;
      e.setFloat3("sColor", p.color[0], p.color[1], p.color[2]);
      e.setFloat3("sWarm", p.warm[0], p.warm[1], p.warm[2]);
      e.setFloat4("sA", p.a[0], p.a[1], p.a[2], p.a[3]);
    });
  }

  /** Dựng lưới lửa từ các tấm, gắn vật liệu lửa và tham số riêng. Hủy lưới thì tham số tự bỏ. */
  createFire(name: string, scene: Scene, quads: readonly FxQuad[], palette: FirePaletteName | FirePalette, fps = 11): Mesh {
    const mesh = buildQuads(name, scene, quads);
    mesh.material = this.fireMat;
    const pal = typeof palette === "string" ? FIRE_PALETTES[palette] : palette;
    this.fireParams.set(mesh, { palette: pal, a: [1, fps, 4, 1] });
    mesh.onDisposeObservable.addOnce(() => this.fireParams.delete(mesh));
    return mesh;
  }

  /** Dựng lưới khói (cột khói hoặc tấm sương), vật liệu khói trộn alpha. */
  createSmoke(name: string, scene: Scene, quads: readonly FxQuad[], color: [number, number, number], warm: [number, number, number], opacity: number, drift: number, repeat = 1): Mesh {
    const mesh = buildQuads(name, scene, quads);
    mesh.material = this.smokeMat;
    this.smokeParams.set(mesh, { color, warm, a: [opacity, drift, 1, repeat] });
    mesh.onDisposeObservable.addOnce(() => this.smokeParams.delete(mesh));
    return mesh;
  }

  /** Đổi bảng màu của một lưới lửa (đuốc đổi theo loại phòng). */
  setPalette(mesh: AbstractMesh, palette: FirePaletteName | FirePalette): void {
    const p = this.fireParams.get(mesh);
    if (p) p.palette = typeof palette === "string" ? FIRE_PALETTES[palette] : palette;
  }

  /** Cường độ tức thời (nhịp lửa, hiện dần). */
  setIntensity(mesh: AbstractMesh, k: number): void {
    const p = this.fireParams.get(mesh);
    if (p) p.a[0] = k;
  }

  /** Độ đậm của lưới khói. */
  setSmokeOpacity(mesh: AbstractMesh, k: number): void {
    const p = this.smokeParams.get(mesh);
    if (p) p.a[0] = k;
  }

  /** Đủ lớp (true) hay chỉ lõi flipbook (false, mức low). */
  setFullLayers(on: boolean): void {
    this.fireMat.setFloat("fLayers", on ? 1 : 0);
  }

  update(dt: number): void {
    // Giữ thời gian trong khoảng nhỏ để số thực trong shader không mất độ chính xác sau nhiều giờ.
    this.time = (this.time + dt) % 3600;
    this.fireMat.setFloat("time", this.time);
    this.smokeMat.setFloat("time", this.time);
  }

  dispose(): void {
    this.fireMat.dispose();
    this.smokeMat.dispose();
    for (const t of this.textures) t.dispose();
    this.fireParams.clear();
    this.smokeParams.clear();
  }
}

/** Gộp các tấm thành một lưới (một lượt vẽ). Đỉnh: position (x, y, z cục bộ), uv, uv2 = (lớp, hạt giống). */
function buildQuads(name: string, scene: Scene, quads: readonly FxQuad[]): Mesh {
  const pos: number[] = [], uv: number[] = [], uv2: number[] = [], idx: number[] = [];
  for (const q of quads) {
    const b = pos.length / 3;
    const x0 = q.x - q.w / 2, x1 = q.x + q.w / 2, y0 = q.y, y1 = q.y + q.h, z = q.z ?? 0;
    pos.push(x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    for (let i = 0; i < 4; i++) uv2.push(q.layer, q.seed);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const vd = new VertexData();
  vd.positions = pos;
  vd.uvs = uv;
  vd.uvs2 = uv2;
  vd.indices = idx;
  const m = new Mesh(name, scene);
  vd.applyToMesh(m, false);
  m.isPickable = false;
  // Tấm quay theo camera trong shader, hộp bao gốc không đúng: luôn vẽ.
  m.alwaysSelectAsActiveMesh = true;
  return m;
}

/** Lửa trại: lõi flipbook lớn, hai ngọn flipbook phụ lệch hai bên, quầng lưỡi lửa cuộn phía sau. */
export const CAMP_FIRE_QUADS: readonly FxQuad[] = [
  { x: 0, w: 2.1, y: 0.02, h: 2.3, z: -0.05, layer: FIRE_LAYER.tongues, seed: 0.13 },
  { x: 0, w: 1.75, y: 0.02, h: 1.9, z: 0.04, layer: FIRE_LAYER.flipbook, seed: 0.0 },
  { x: -0.26, w: 1.05, y: 0.02, h: 1.15, z: 0.08, layer: FIRE_LAYER.flipbook, seed: 0.41 },
  { x: 0.28, w: 0.95, y: 0.02, h: 1.05, z: 0.1, layer: FIRE_LAYER.flipbook, seed: 0.77 },
];

/** Lửa đuốc trên đỉnh cột (cỡ gốc, instance phóng theo cột): một lõi flipbook và một lớp lưỡi lửa. */
export const TORCH_FIRE_QUADS: readonly FxQuad[] = [
  { x: 0, w: 1.3, y: 0, h: 1.75, z: -0.04, layer: FIRE_LAYER.tongues, seed: 0.29 },
  { x: 0, w: 1.25, y: 0, h: 1.45, z: 0.04, layer: FIRE_LAYER.flipbook, seed: 0.0 },
];
