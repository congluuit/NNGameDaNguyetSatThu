import { Constants } from "@babylonjs/core/Engines/constants";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Scene } from "@babylonjs/core/scene";
import { PALETTES } from "./palettes";
import type { Palette, PaletteName } from "./palettes";
import { RIBBON_FRAGMENT, RIBBON_VERTEX, TELEGRAPH_FRAGMENT } from "./shaders";
import type { FxTextures } from "./textures";

/** add: cộng màu (vệt chém, vòng sáng). alpha: trộn thường (vòng tối). tele: vạch cảnh báo. */
export type RibbonKind = "add" | "alpha" | "tele";

/** Kiểu mặt nạ của dải cộng màu, khớp uC.y trong shader. */
export const MASK = { slash: 0, band: 1, line: 2, disc: 3 } as const;

/**
 * Một dải đang dùng. Hình dạng và tham số shader nằm ở đây, game đổi trực tiếp mỗi khung.
 * Vị trí, hướng đặt qua mesh.position, mesh.rotation.
 */
export interface Ribbon {
  readonly kind: RibbonKind;
  readonly mesh: Mesh;
  /** mode (0 cung, 1 chữ nhật), góc quét hoặc dài, bán kính trong hoặc rộng, bán kính ngoài. */
  shape: [number, number, number, number];
  palette: Palette;
  /** alpha, ngưỡng tan, cuộn UV, cường độ. */
  a: [number, number, number, number];
  /** đầu vệt, đuôi, lật, nhiễu. */
  b: [number, number, number, number];
  /** lặp nhiễu, mặt nạ, trộn alpha. */
  c: [number, number, number, number];
  /** Riêng vạch cảnh báo: màu, (tô, chớp, đậm, trục), viền. */
  teleColor: { r: number; g: number; b: number };
  teleA: [number, number, number, number];
  teleE: [number, number, number, number];
  /** Thứ tự cấp phát, để lấy lại cái cũ nhất khi hết chỗ. */
  serial: number;
  inUse: boolean;
}

const CAPS: Record<RibbonKind, number> = { add: 56, alpha: 24, tele: 48 };
const SEGMENTS = 48;
const ROWS = 4;

/** Lưới chuẩn: lưới uv (u dọc dải, v ngang dải). Hình thật dựng trong vertex shader. */
function buildBaseGeometry(mesh: Mesh): void {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let j = 0; j <= ROWS; j++) {
    for (let i = 0; i <= SEGMENTS; i++) {
      positions.push(i / SEGMENTS, 0, j / ROWS);
      uvs.push(i / SEGMENTS, j / ROWS);
    }
  }
  const row = SEGMENTS + 1;
  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < SEGMENTS; i++) {
      const a = j * row + i;
      indices.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
    }
  }
  const vd = new VertexData();
  vd.positions = positions;
  vd.uvs = uvs;
  vd.indices = indices;
  vd.applyToMesh(mesh, false);
}

export class RibbonSystem {
  private readonly base: Mesh;
  private readonly mats: Record<RibbonKind, ShaderMaterial>;
  private readonly pools: Record<RibbonKind, Ribbon[]> = { add: [], alpha: [], tele: [] };
  private readonly byMesh = new Map<AbstractMesh, Ribbon>();
  private serial = 0;

  constructor(scene: Scene, textures: FxTextures) {
    this.base = new Mesh("fxRibbonBase", scene);
    buildBaseGeometry(this.base);
    this.base.setEnabled(false);
    this.base.isPickable = false;

    const ribbonUniforms = ["world", "viewProjection", "uShape", "cEdge", "cMid", "cCore", "uA", "uB", "uC"];
    const make = (name: string, fragment: string, uniforms: string[], samplers: string[], alphaMode: number): ShaderMaterial => {
      const mat = new ShaderMaterial(
        name,
        scene,
        { vertexSource: RIBBON_VERTEX, fragmentSource: fragment, spectorName: name },
        { attributes: ["position", "uv"], uniforms, samplers, needAlphaBlending: true },
      );
      mat.backFaceCulling = false;
      mat.disableDepthWrite = true;
      mat.alphaMode = alphaMode;
      return mat;
    };
    this.mats = {
      add: make("fxRibbonAdd", RIBBON_FRAGMENT, ribbonUniforms, ["maskTex", "noiseTex"], Constants.ALPHA_ONEONE),
      alpha: make("fxRibbonAlpha", RIBBON_FRAGMENT, ribbonUniforms, ["maskTex", "noiseTex"], Constants.ALPHA_COMBINE),
      tele: make("fxTelegraph", TELEGRAPH_FRAGMENT, ["world", "viewProjection", "uShape", "tColor", "tA", "tE"], [], Constants.ALPHA_COMBINE),
    };
    for (const k of ["add", "alpha"] as const) {
      this.mats[k].setTexture("maskTex", textures.slash);
      this.mats[k].setTexture("noiseTex", textures.streakNoise);
    }
    for (const kind of ["add", "alpha", "tele"] as const) {
      const mat = this.mats[kind];
      mat.onBindObservable.add((mesh) => {
        const r = this.byMesh.get(mesh);
        const effect = mat.getEffect();
        if (!r || !effect) return;
        const s = r.shape;
        effect.setFloat4("uShape", s[0], s[1], s[2], s[3]);
        if (kind === "tele") {
          effect.setColor3("tColor", r.teleColor);
          effect.setFloat4("tA", r.teleA[0], r.teleA[1], r.teleA[2], r.teleA[3]);
          effect.setFloat4("tE", r.teleE[0], r.teleE[1], r.teleE[2], r.teleE[3]);
        } else {
          effect.setColor3("cEdge", r.palette.edge);
          effect.setColor3("cMid", r.palette.mid);
          effect.setColor3("cCore", r.palette.core);
          effect.setFloat4("uA", r.a[0], r.a[1], r.a[2], r.a[3]);
          effect.setFloat4("uB", r.b[0], r.b[1], r.b[2], r.b[3]);
          effect.setFloat4("uC", r.c[0], r.c[1], r.c[2], r.c[3]);
        }
      });
    }
  }

  /** Lấy một dải từ pool (hết chỗ thì lấy lại dải cũ nhất). Dải trả về đã reset tham số và bật hiển thị. */
  acquire(kind: RibbonKind): Ribbon {
    const pool = this.pools[kind];
    let r = pool.find((x) => !x.inUse);
    if (!r) {
      if (pool.length < CAPS[kind]) {
        r = this.create(kind, pool.length);
        pool.push(r);
      } else {
        r = pool[0] as Ribbon;
        for (const x of pool) if (x.serial < r.serial) r = x;
      }
    }
    r.inUse = true;
    r.serial = ++this.serial;
    r.shape = [0, Math.PI, 0, 1];
    r.palette = PALETTES.blood;
    r.a = [1, 0, 0, 1];
    r.b = [1, 1, 0, 0];
    r.c = [1, MASK.slash, kind === "alpha" ? 1 : 0, 0];
    r.teleA = [0, 0, 1, 0];
    r.teleE = [1, 0, 0, 0];
    r.mesh.position.set(0, 0, 0);
    r.mesh.rotation.set(0, 0, 0);
    r.mesh.scaling.set(1, 1, 1);
    r.mesh.setEnabled(true);
    return r;
  }

  /** Dải còn được dùng (chưa bị lấy lại cho việc khác). */
  isCurrent(r: Ribbon, serial: number): boolean {
    return r.inUse && r.serial === serial;
  }

  release(r: Ribbon): void {
    r.inUse = false;
    r.mesh.setEnabled(false);
  }

  setPalette(r: Ribbon, name: PaletteName): void {
    r.palette = PALETTES[name];
  }

  /** Biên dịch sẵn ba shader dải trên lưới gốc. */
  warm(): void {
    for (const k of ["add", "alpha", "tele"] as const) this.mats[k].forceCompilation(this.base);
  }

  releaseAll(): void {
    for (const k of ["add", "alpha", "tele"] as const) for (const r of this.pools[k]) this.release(r);
  }

  dispose(): void {
    for (const k of ["add", "alpha", "tele"] as const) {
      for (const r of this.pools[k]) r.mesh.dispose(false, false);
      this.pools[k].length = 0;
      this.mats[k].dispose(true, false);
    }
    this.byMesh.clear();
    this.base.dispose();
  }

  private create(kind: RibbonKind, index: number): Ribbon {
    const mesh = this.base.clone(`fxRibbon_${kind}_${index}`, null, true, false);
    mesh.material = this.mats[kind];
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.isPickable = false;
    mesh.doNotSyncBoundingInfo = true;
    mesh.setEnabled(false);
    // Hiệu ứng mặt đất vẽ trước vệt chém trên không.
    mesh.alphaIndex = kind === "add" ? 10 : 0;
    const r: Ribbon = {
      kind,
      mesh,
      shape: [0, Math.PI, 0, 1],
      palette: PALETTES.blood,
      a: [1, 0, 0, 1],
      b: [1, 1, 0, 0],
      c: [1, 0, 0, 0],
      teleColor: { r: 0.9, g: 0.08, b: 0.06 },
      teleA: [0, 0, 1, 0],
      teleE: [1, 0, 0, 0],
      serial: 0,
      inUse: false,
    };
    this.byMesh.set(mesh, r);
    return r;
  }
}
