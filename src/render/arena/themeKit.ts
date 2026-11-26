// Bộ đạo cụ môi trường của một chủ đề chapter: nạp public/assets/env/arena/<theme>.glb (do
// tools/env/arena/build-arena-kits.cjs tạo), rút hình học từng khóa ra VertexData rồi bỏ container.
// Mỗi khóa là một lưới nguồn dùng thin instance: cả phòng chỉ tốn một lượt vẽ cho mỗi loại đạo cụ có
// mặt. Khóa có thể có bốn phần, mỗi phần một loại vật liệu dùng chung cho cả bộ:
//   solid     lưới màu đỉnh (món CC0 cũ còn giữ: tường bao, đuốc, cờ), vật liệu màu đỉnh + vân đá.
//   glow      phần phát sáng của món cũ, shader dải màu nhấp nháy.
//   tex       món mẫu Meshy, UV trỏ vào atlas <theme>_atlas<k>.webp, vật liệu chia bậc giữ texture vẽ.
//   texGlow   phần tự phát sáng của món Meshy (tinh thể, mũ nấm), shader dải màu đọc độ sáng từ atlas.
import "@babylonjs/core/Meshes/thinInstanceMesh";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import type { Material } from "@babylonjs/core/Materials/material";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import type { ChapterTheme } from "../../data/chapters";
import { MeshBatch, type Rgb } from "./meshBatch";

/** Hình học một khóa đạo cụ (đã đưa về không gian Babylon, gốc ở pivot hoặc giữa đáy). */
export interface KitPart {
  key: string;
  solid: VertexData | null;
  glow: VertexData | null;
  /** Món Meshy: phần có texture và phần tự phát sáng, cùng atlas. */
  tex: VertexData | null;
  texGlow: VertexData | null;
  atlas: number;
  /** Hộp bao (mét) của cả phần thường lẫn phần sáng. */
  min: Vector3;
  max: Vector3;
  /** Điểm xoay gốc trong file (cánh cổng), không có thì là (0, 0, 0). */
  pivot: Vector3;
  tris: number;
}

/** Thư mục bộ đạo cụ phòng đấu. */
export const KIT_DIR = `${import.meta.env.BASE_URL}assets/env/arena/`;

export class ThemeKit {
  readonly theme: ChapterTheme;
  private readonly parts = new Map<string, KitPart>();
  /** Thời gian tải và rút hình học (ms), để đo. */
  loadMs = 0;
  /** Atlas texture của các món Meshy (chỉ số theo k trong tên lưới). */
  readonly atlases: Texture[] = [];

  private constructor(theme: ChapterTheme) {
    this.theme = theme;
  }

  /** Nạp bộ của chủ đề. Lỗi mạng hay file hỏng thì ném lỗi (arena giữ phòng trống, chỉ có sàn). */
  static async load(scene: Scene, theme: ChapterTheme): Promise<ThemeKit> {
    const t0 = performance.now();
    const kit = new ThemeKit(theme);
    const c = await LoadAssetContainerAsync(`${KIT_DIR}${theme}.glb`, scene);
    let atlasCount = 0;
    try {
      for (const m of c.meshes) {
        if (!(m instanceof Mesh) || m.getTotalVertices() === 0) continue;
        const name = m.name;
        const tm = /^(.+)@(tex|glow)(\d+)$/.exec(name);
        const isGlow = name.endsWith("__glow");
        const key = tm ? tm[1]! : isGlow ? name.slice(0, -6) : name;
        m.computeWorldMatrix(true);
        const world = m.getWorldMatrix().clone();
        const pivot = m.getAbsolutePosition().clone();
        const vd = bakeVertexData(m, world, pivot);
        if (tm) orientByNormals(vd);
        let part = kit.parts.get(key);
        if (!part) {
          part = { key, solid: null, glow: null, tex: null, texGlow: null, atlas: 0, min: new Vector3(Infinity, Infinity, Infinity), max: new Vector3(-Infinity, -Infinity, -Infinity), pivot, tris: 0 };
          kit.parts.set(key, part);
        }
        if (tm) {
          part.atlas = Number(tm[3]);
          atlasCount = Math.max(atlasCount, part.atlas + 1);
          if (tm[2] === "glow") part.texGlow = vd;
          else part.tex = vd;
        } else if (isGlow) part.glow = vd;
        else part.solid = vd;
        part.tris += vd.indices!.length / 3;
        const P = vd.positions!;
        for (let i = 0; i < P.length; i += 3) {
          part.min.minimizeInPlaceFromFloats(P[i]!, P[i + 1]!, P[i + 2]!);
          part.max.maximizeInPlaceFromFloats(P[i]!, P[i + 1]!, P[i + 2]!);
        }
      }
    } finally {
      c.dispose();
    }
    // Atlas của món Meshy: chờ nạp xong để phòng dựng ra đã có texture (đo cả thời gian này).
    await Promise.all(
      Array.from({ length: atlasCount }, (_, k) => {
        return new Promise<void>((resolve) => {
          const t = new Texture(`${KIT_DIR}${theme}_atlas${k}.webp`, scene, false, false, Texture.TRILINEAR_SAMPLINGMODE, () => resolve(), (msg) => {
            console.error(`[arena] Không nạp được atlas ${theme} ${k}`, msg);
            resolve();
          });
          t.anisotropicFilteringLevel = 4;
          kit.atlases[k] = t;
        });
      }),
    );
    kit.loadMs = performance.now() - t0;
    return kit;
  }

  /** Giải phóng atlas (đổi chủ đề). Hình học là mảng số thuần, tự thu gom. */
  dispose(): void {
    for (const t of this.atlases) t.dispose();
    this.atlases.length = 0;
  }

  part(key: string): KitPart | undefined {
    return this.parts.get(key);
  }

  has(key: string): boolean {
    return this.parts.has(key);
  }

  get keys(): string[] {
    return [...this.parts.keys()];
  }
}

/**
 * Mẫu Meshy có lưới quấn ngược chiều ở một số mẫu (mặt sau bị coi là mặt trước, khối trông rỗng như vỏ). Đổi
 * chiều từng tam giác cho khớp pháp tuyến đỉnh: mặt trước của Babylon (lưới tự dựng, ma trận đơn vị) có tích
 * có hướng (b - a) x (c - a) ngược pháp tuyến, như campKit.ts.
 */
function orientByNormals(vd: VertexData): void {
  const P = vd.positions!, N = vd.normals!, I = vd.indices!;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t]!, b = I[t + 1]!, c = I[t + 2]!;
    const ux = P[b * 3]! - P[a * 3]!, uy = P[b * 3 + 1]! - P[a * 3 + 1]!, uz = P[b * 3 + 2]! - P[a * 3 + 2]!;
    const vx = P[c * 3]! - P[a * 3]!, vy = P[c * 3 + 1]! - P[a * 3 + 1]!, vz = P[c * 3 + 2]! - P[a * 3 + 2]!;
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    const nx = N[a * 3]! + N[b * 3]! + N[c * 3]!, ny = N[a * 3 + 1]! + N[b * 3 + 1]! + N[c * 3 + 1]!, nz = N[a * 3 + 2]! + N[b * 3 + 2]! + N[c * 3 + 2]!;
    if (cx * nx + cy * ny + cz * nz > 0) {
      I[t + 1] = c;
      I[t + 2] = b;
    }
  }
}

/** Chép hình học của lưới qua ma trận thế giới (bỏ phần dời của pivot), đảo chiều tam giác nếu lật gương. */
function bakeVertexData(m: Mesh, world: Matrix, pivot: Vector3): VertexData {
  const pos = m.getVerticesData(VertexBuffer.PositionKind)!;
  const nrm = m.getVerticesData(VertexBuffer.NormalKind);
  const uv = m.getVerticesData(VertexBuffer.UVKind);
  const col = m.getVerticesData(VertexBuffer.ColorKind);
  const idx = m.getIndices()!;
  const n = pos.length / 3;
  const P = new Float32Array(n * 3);
  const N = new Float32Array(n * 3);
  const C = new Float32Array(n * 4);
  const nm = new Matrix();
  world.invertToRef(nm);
  nm.transposeToRef(nm);
  const v = new Vector3();
  const cStride = col ? col.length / n : 0;
  for (let i = 0; i < n; i++) {
    Vector3.TransformCoordinatesFromFloatsToRef(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!, world, v);
    P[i * 3] = v.x - pivot.x;
    P[i * 3 + 1] = v.y - pivot.y;
    P[i * 3 + 2] = v.z - pivot.z;
    if (nrm) {
      Vector3.TransformNormalFromFloatsToRef(nrm[i * 3]!, nrm[i * 3 + 1]!, nrm[i * 3 + 2]!, nm, v);
      v.normalize();
      N[i * 3] = v.x;
      N[i * 3 + 1] = v.y;
      N[i * 3 + 2] = v.z;
    }
    C[i * 4] = col ? col[i * cStride]! : 1;
    C[i * 4 + 1] = col ? col[i * cStride + 1]! : 1;
    C[i * 4 + 2] = col ? col[i * cStride + 2]! : 1;
    C[i * 4 + 3] = 1;
  }
  const I = new Uint32Array(idx.length);
  const flip = world.determinant() < 0;
  for (let i = 0; i < idx.length; i += 3) {
    I[i] = idx[i]!;
    I[i + 1] = flip ? idx[i + 2]! : idx[i + 1]!;
    I[i + 2] = flip ? idx[i + 1]! : idx[i + 2]!;
  }
  const vd = new VertexData();
  vd.positions = P;
  vd.normals = N;
  vd.colors = C;
  vd.uvs = uv ? new Float32Array(uv) : new Float32Array(n * 2);
  vd.indices = I;
  return vd;
}

/** Bốn loại phần của một khóa, mỗi loại một vật liệu (tex, texGlow thêm một vật liệu cho mỗi atlas). */
export type PartKind = "solid" | "glow" | "tex" | "texGlow";
const PART_KINDS: readonly PartKind[] = ["solid", "glow", "tex", "texGlow"];

/** Vật liệu dùng chung của một bộ: màu đỉnh, phát sáng, và theo từng atlas cho món Meshy. */
export interface KitMaterials {
  solid: Material;
  glow: Material;
  tex: Material[];
  texGlow: Material[];
}

interface Slot {
  mesh: Mesh;
  vd: VertexData;
  /** Khóa vật liệu (gộp đồ lẻ theo khóa này). */
  matKey: string;
  material: Material;
  mats: number[];
  cols: number[];
}

/**
 * Khóa có ít bản hơn mức này trong phòng thì gộp chung vào một lưới tĩnh (mỗi vật liệu một lưới) thay vì
 * tốn một lượt vẽ riêng: đá, cột lặp nhiều vẫn dùng thin instance, đồ lẻ (chuông, tượng, cờ) gộp.
 */
const MERGE_MAX = 12;

const WHITE: Rgb = { r: 1, g: 1, b: 1 };

/**
 * Các lưới nguồn dùng thin instance của một bộ. begin() xóa danh sách, add() thêm một bản đặt, commit() đẩy
 * buffer lên GPU (lưới không có bản nào thì tắt). Lưới nguồn tạo một lần, dùng lại cho mọi phòng.
 */
export class PropInstances {
  private readonly scene: Scene;
  private readonly kit: ThemeKit;
  private readonly mats: KitMaterials;
  private readonly slots = new Map<string, Slot>();
  private readonly tmp = new Matrix();
  /** Lưới gộp đồ lẻ của phòng hiện tại (mỗi vật liệu một lưới). */
  private merged: Mesh[] = [];

  constructor(scene: Scene, kit: ThemeKit, mats: KitMaterials) {
    this.scene = scene;
    this.kit = kit;
    this.mats = mats;
  }

  get theme(): ChapterTheme {
    return this.kit.theme;
  }

  part(key: string): KitPart | undefined {
    return this.kit.part(key);
  }

  /** Vật liệu của một phần của khóa. */
  materialOf(part: KitPart, kind: PartKind): Material {
    if (kind === "tex") return this.mats.tex[part.atlas] ?? this.mats.solid;
    if (kind === "texGlow") return this.mats.texGlow[part.atlas] ?? this.mats.glow;
    return kind === "glow" ? this.mats.glow : this.mats.solid;
  }

  /** Các phần có hình của khóa, kèm vật liệu (cánh cổng, song chắn dựng lưới riêng từ đây). */
  pieces(key: string): { kind: PartKind; vd: VertexData; material: Material }[] {
    const part = this.kit.part(key);
    if (!part) return [];
    const out: { kind: PartKind; vd: VertexData; material: Material }[] = [];
    for (const kind of PART_KINDS) {
      const vd = part[kind];
      if (vd) out.push({ kind, vd, material: this.materialOf(part, kind) });
    }
    return out;
  }

  begin(): void {
    for (const s of this.slots.values()) {
      s.mats.length = 0;
      s.cols.length = 0;
    }
  }

  /**
   * Đặt một bản của khóa key theo ma trận m, nhân màu tint. Khóa không có trong bộ thì bỏ qua. kinds giới hạn
   * các phần được đặt (chỉ phần sáng của cụm tinh thể trên đỉnh cột, đỡ tam giác phần đế đá bị che).
   */
  add(key: string, m: Matrix, tint: Rgb = WHITE, kinds: readonly PartKind[] = PART_KINDS): boolean {
    const part = this.kit.part(key);
    if (!part) return false;
    for (const kind of kinds) {
      const vd = part[kind];
      if (!vd) continue;
      const s = this.slot(key, kind, part, vd);
      const base = s.mats.length;
      s.mats.length += 16;
      m.copyToArray(s.mats, base);
      s.cols.push(tint.r, tint.g, tint.b, 1);
    }
    return true;
  }

  commit(): void {
    this.disposeMerged();
    const batches = new Map<string, { batch: MeshBatch; material: Material }>();
    const m = new Matrix();
    const c = { r: 1, g: 1, b: 1 };
    for (const s of this.slots.values()) {
      const n = s.cols.length / 4;
      if (n === 0 || n <= MERGE_MAX) {
        s.mesh.setEnabled(false);
        if (n === 0) continue;
        let b = batches.get(s.matKey);
        if (!b) batches.set(s.matKey, (b = { batch: new MeshBatch(), material: s.material }));
        for (let i = 0; i < n; i++) {
          Matrix.FromArrayToRef(s.mats, i * 16, m);
          c.r = s.cols[i * 4]!;
          c.g = s.cols[i * 4 + 1]!;
          c.b = s.cols[i * 4 + 2]!;
          b.batch.add(s.vd, m, c);
        }
        continue;
      }
      s.mesh.thinInstanceSetBuffer("matrix", new Float32Array(s.mats), 16, true);
      s.mesh.thinInstanceSetBuffer("color", new Float32Array(s.cols), 4, true);
      s.mesh.setEnabled(true);
    }
    for (const [k, b] of batches) {
      const mesh = b.batch.build(`kit_${this.kit.theme}_merged_${k}`, this.scene);
      if (!mesh) continue;
      mesh.material = b.material;
      mesh.alwaysSelectAsActiveMesh = true;
      this.merged.push(mesh);
    }
  }

  private disposeMerged(): void {
    for (const m of this.merged) m.dispose();
    this.merged = [];
  }

  /** Số lưới đang bật (mỗi lưới một lượt vẽ) và tổng tam giác đang vẽ. */
  stats(): { meshes: number; instances: number; tris: number } {
    let meshes = 0, instances = 0, tris = 0;
    for (const s of this.slots.values()) {
      const n = s.cols.length / 4;
      instances += n;
      if (!n || !s.mesh.isEnabled()) continue;
      meshes++;
      tris += (s.mesh.getTotalIndices() / 3) * n;
    }
    for (const m of this.merged) {
      meshes++;
      tris += m.getTotalIndices() / 3;
    }
    return { meshes, instances, tris };
  }

  /** Tắt mọi lưới (về trại, đổi chủ đề). */
  hide(): void {
    for (const s of this.slots.values()) s.mesh.setEnabled(false);
    this.disposeMerged();
  }

  dispose(): void {
    this.disposeMerged();
    for (const s of this.slots.values()) s.mesh.dispose();
    this.slots.clear();
  }

  /** Ma trận tạm cho người gọi (tránh cấp phát). */
  get scratch(): Matrix {
    return this.tmp;
  }

  private slot(key: string, kind: PartKind, part: KitPart, vd: VertexData): Slot {
    const name = `${key}#${kind}`;
    let s = this.slots.get(name);
    if (s) return s;
    const material = this.materialOf(part, kind);
    const mesh = new Mesh(`kit_${this.kit.theme}_${name}`, this.scene);
    vd.applyToMesh(mesh, false);
    mesh.material = material;
    mesh.isPickable = false;
    // Thin instance phủ cả phòng: luôn vẽ, khỏi tính lại hộp bao mỗi lần đổi phòng.
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.doNotSyncBoundingInfo = true;
    mesh.freezeWorldMatrix();
    mesh.setEnabled(false);
    const matKey = kind === "tex" || kind === "texGlow" ? `${kind}${part.atlas}` : kind;
    s = { mesh, vd, matKey, material, mats: [], cols: [] };
    this.slots.set(name, s);
    return s;
  }
}
