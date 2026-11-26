// Bộ đạo cụ trại lửa đã chuẩn hóa (public/assets/env/camp/camp_kit.glb, dựng bằng tools/env/camp):
// mỗi món là một lưới màu đỉnh không vật liệu, đơn vị mét, gốc ở chân. Món có phần tự phát sáng có thêm
// lưới "<id>@warm" (ngọn nến, kính đèn) hoặc "<id>@cold" (mũ nấm).
// Món lấy từ mẫu Meshy giữ texture vẽ: lưới "<id>@tex<k>" có UV trỏ vào atlas camp_atlas<k>.webp (cùng
// thư mục), không có màu đỉnh.
// Nạp một lần rồi giữ dạng mảng số thuần (không phải đối tượng Babylon) trong bộ nhớ đệm của module, nên
// vào ra trại nhiều lần không nạp lại và không để sót gì trong scene.
// KitBatch chép các món qua ma trận đặt chỗ vào một lưới tĩnh duy nhất (mỗi lớp một lượt vẽ).
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import { freezeStatic } from "../arena/meshBatch";

export const CAMP_KIT_URL = "assets/env/camp/camp_kit.glb";

/** Đường dẫn atlas texture thứ k của các món Meshy. */
export function campAtlasUrl(k: number): string {
  return `assets/env/camp/camp_atlas${k}.webp`;
}

export type KitLayer = "solid" | "warm" | "cold";

/** Hình học một lớp của một món, đã ở hệ tọa độ Babylon, mặt trước đúng chiều mặc định. */
export interface PieceGeom {
  pos: Float32Array;
  nrm: Float32Array;
  /** RGBA 0..1. */
  col: Float32Array;
  /** UV trong atlas (món Meshy), null với món màu đỉnh. */
  uv: Float32Array | null;
  idx: Uint32Array;
  /** Hộp bao (mét). */
  min: Vector3;
  max: Vector3;
}

export class CampKit {
  private readonly pieces = new Map<string, PieceGeom>();
  private readonly tex = new Map<string, { geom: PieceGeom; atlas: number }>();

  constructor(entries: Iterable<[string, PieceGeom]>) {
    for (const [k, v] of entries) {
      this.pieces.set(k, v);
      const m = /^(.+)@tex(\d+)$/.exec(k);
      if (m) this.tex.set(m[1]!, { geom: v, atlas: Number(m[2]) });
    }
  }

  /** Bản có texture (mẫu Meshy) của một món và atlas của nó, nếu có. */
  textured(id: string): { geom: PieceGeom; atlas: number } | undefined {
    return this.tex.get(id);
  }

  /** Số atlas mà các món có texture dùng tới. */
  get atlasCount(): number {
    let n = 0;
    for (const t of this.tex.values()) n = Math.max(n, t.atlas + 1);
    return n;
  }

  get(id: string, layer: KitLayer = "solid"): PieceGeom | undefined {
    return this.pieces.get(layer === "solid" ? id : `${id}@${layer}`);
  }

  has(id: string): boolean {
    return this.pieces.has(id) || this.tex.has(id);
  }

  get size(): number {
    return this.pieces.size;
  }
}

const cache = new Map<string, Promise<CampKit>>();

/** Nạp bộ đạo cụ (một lần cho mỗi url). Lỗi thì promise bị từ chối, lần sau thử lại. */
export function loadCampKit(scene: Scene, url = CAMP_KIT_URL): Promise<CampKit> {
  let p = cache.get(url);
  if (!p) {
    p = readKit(scene, url);
    cache.set(url, p);
    p.catch(() => cache.delete(url));
  }
  return p;
}

async function readKit(scene: Scene, url: string): Promise<CampKit> {
  const container = await LoadAssetContainerAsync(url, scene);
  const out: [string, PieceGeom][] = [];
  try {
    for (const m of container.meshes) {
      const g = extract(m);
      if (g) out.push([m.name, g]);
    }
  } finally {
    container.dispose();
  }
  return new CampKit(out);
}

const V = new Vector3();
const N = new Vector3();

function extract(m: AbstractMesh): PieceGeom | null {
  if (!(m instanceof Mesh) || m.getTotalVertices() === 0) return null;
  const P = m.getVerticesData(VertexBuffer.PositionKind);
  const Nn = m.getVerticesData(VertexBuffer.NormalKind);
  const C = m.getVerticesData(VertexBuffer.ColorKind);
  const T = m.getVerticesData(VertexBuffer.UVKind);
  const I = m.getIndices();
  if (!P || !Nn || !I) return null;
  const n = P.length / 3;
  const w = m.computeWorldMatrix(true);
  const pos = new Float32Array(n * 3);
  const nrm = new Float32Array(n * 3);
  const col = new Float32Array(n * 4);
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  const stride = C && C.length >= n * 4 ? 4 : 3;
  for (let i = 0; i < n; i++) {
    Vector3.TransformCoordinatesFromFloatsToRef(P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!, w, V);
    Vector3.TransformNormalFromFloatsToRef(Nn[i * 3]!, Nn[i * 3 + 1]!, Nn[i * 3 + 2]!, w, N);
    N.normalize();
    pos.set([V.x, V.y, V.z], i * 3);
    nrm.set([N.x, N.y, N.z], i * 3);
    min.minimizeInPlace(V);
    max.maximizeInPlace(V);
    if (C) col.set([C[i * stride]!, C[i * stride + 1]!, C[i * stride + 2]!, 1], i * 4);
    else col.set([1, 1, 1, 1], i * 4);
  }
  // Mặt trước của Babylon (lưới tự dựng, ma trận đơn vị): tích có hướng (b - a) x (c - a) ngược pháp tuyến.
  // Đổi chiều tam giác nào không thỏa, khỏi phụ thuộc chiều quấn và phép lật trục của file gốc.
  const idx = new Uint32Array(I.length);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t]!, b = I[t + 1]!, c = I[t + 2]!;
    const ux = pos[b * 3]! - pos[a * 3]!, uy = pos[b * 3 + 1]! - pos[a * 3 + 1]!, uz = pos[b * 3 + 2]! - pos[a * 3 + 2]!;
    const vx = pos[c * 3]! - pos[a * 3]!, vy = pos[c * 3 + 1]! - pos[a * 3 + 1]!, vz = pos[c * 3 + 2]! - pos[a * 3 + 2]!;
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    const nx = nrm[a * 3]! + nrm[b * 3]! + nrm[c * 3]!, ny = nrm[a * 3 + 1]! + nrm[b * 3 + 1]! + nrm[c * 3 + 1]!, nz = nrm[a * 3 + 2]! + nrm[b * 3 + 2]! + nrm[c * 3 + 2]!;
    const front = cx * nx + cy * ny + cz * nz < 0;
    idx[t] = a;
    idx[t + 1] = front ? b : c;
    idx[t + 2] = front ? c : b;
  }
  return { pos, nrm, col, uv: T ? Float32Array.from(T).slice(0, n * 2) : null, idx, min, max };
}

/** Màu nhân thêm cho một lần đặt món (tối, ấm, lạnh tùy chỗ). */
export interface Tint {
  r: number;
  g: number;
  b: number;
}

const WHITE: Tint = { r: 1, g: 1, b: 1 };

/** Gom nhiều lần đặt món vào một lưới tĩnh, giữ màu đỉnh gốc nhân màu tint (và UV nếu món có texture). */
export class KitBatch {
  private readonly pos: number[] = [];
  private readonly nrm: number[] = [];
  private readonly col: number[] = [];
  private readonly uv: number[] = [];
  private readonly idx: number[] = [];
  private readonly p = new Vector3();
  private readonly n = new Vector3();
  private readonly nm = new Matrix();

  get vertexCount(): number {
    return this.pos.length / 3;
  }

  get triangleCount(): number {
    return this.idx.length / 3;
  }

  add(g: PieceGeom, m: Matrix, tint: Tint = WHITE): void {
    const base = this.pos.length / 3;
    m.invertToRef(this.nm);
    this.nm.transposeToRef(this.nm);
    const P = g.pos, Nn = g.nrm, C = g.col;
    for (let i = 0; i < P.length / 3; i++) {
      Vector3.TransformCoordinatesFromFloatsToRef(P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!, m, this.p);
      Vector3.TransformNormalFromFloatsToRef(Nn[i * 3]!, Nn[i * 3 + 1]!, Nn[i * 3 + 2]!, this.nm, this.n);
      this.n.normalize();
      this.pos.push(this.p.x, this.p.y, this.p.z);
      this.nrm.push(this.n.x, this.n.y, this.n.z);
      this.col.push(C[i * 4]! * tint.r, C[i * 4 + 1]! * tint.g, C[i * 4 + 2]! * tint.b, 1);
    }
    if (g.uv) for (let i = 0; i < g.uv.length; i++) this.uv.push(g.uv[i]!);
    const flip = m.determinant() < 0;
    const I = g.idx;
    for (let t = 0; t < I.length; t += 3) {
      if (flip) this.idx.push(base + I[t]!, base + I[t + 2]!, base + I[t + 1]!);
      else this.idx.push(base + I[t]!, base + I[t + 1]!, base + I[t + 2]!);
    }
  }

  build(name: string, scene: Scene): Mesh | null {
    if (this.idx.length === 0) return null;
    const vd = new VertexData();
    vd.positions = this.pos;
    vd.normals = this.nrm;
    vd.colors = this.col;
    if (this.uv.length === (this.pos.length / 3) * 2) vd.uvs = this.uv;
    vd.indices = this.idx;
    const mesh = new Mesh(name, scene);
    vd.applyToMesh(mesh, false);
    freezeStatic(mesh);
    return mesh;
  }
}
