// Gộp các lưới của một model nhân vật thành một lưới da duy nhất (mỗi vật liệu là một submesh):
//   - lưới da dùng chung bộ xương: chép thẳng;
//   - lưới cứng gắn dưới node xương (mũ, vũ khí, khiên): đổi đỉnh sang không gian bind của xương đó với
//     trọng số 1, để đi theo xương như cũ mà không cần node riêng.
// Model kiểu KayKit tách tay, chân, đầu, áo, vũ khí thành 10 đến 12 lưới; 40 con quái thì thành hơn
// 400 lượt vẽ, gộp lại còn một đến hai lượt mỗi con.
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { Skeleton } from "@babylonjs/core/Bones/skeleton";
import type { Material } from "@babylonjs/core/Materials/material";
import { MultiMaterial } from "@babylonjs/core/Materials/multiMaterial";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { SubMesh } from "@babylonjs/core/Meshes/subMesh";
import type { Node } from "@babylonjs/core/node";
import type { Scene } from "@babylonjs/core/scene";

interface Piece {
  source: Mesh;
  positions: ArrayLike<number>;
  normals: ArrayLike<number>;
  uvs: ArrayLike<number> | null;
  mi: ArrayLike<number>;
  mw: ArrayLike<number>;
  mie: ArrayLike<number> | null;
  mwe: ArrayLike<number> | null;
  indices: ArrayLike<number>;
  material: Material | null;
}

function sameLocal(a: Mesh, b: Mesh): boolean {
  if (a.parent !== b.parent) return false;
  const ma = a.computeWorldMatrix(true).m;
  const mb = b.computeWorldMatrix(true).m;
  for (let i = 0; i < 16; i++) if (Math.abs(ma[i]! - mb[i]!) > 1e-5) return false;
  return true;
}

function isPlainMesh(m: AbstractMesh): m is Mesh {
  return m instanceof Mesh && m.getTotalVertices() > 0 && !m.morphTargetManager && m.getChildren().length === 0;
}

function skinnedPiece(m: Mesh, extra: boolean): Piece | null {
  const positions = m.getVerticesData(VertexBuffer.PositionKind);
  const mi = m.getVerticesData(VertexBuffer.MatricesIndicesKind);
  const mw = m.getVerticesData(VertexBuffer.MatricesWeightsKind);
  if (!positions || !mi || !mw) return null;
  const n = positions.length / 3;
  const zeros = extra ? new Float32Array(n * 4) : null;
  return {
    source: m,
    positions,
    normals: m.getVerticesData(VertexBuffer.NormalKind) ?? new Float32Array(n * 3),
    uvs: m.getVerticesData(VertexBuffer.UVKind),
    mi,
    mw,
    mie: extra ? (m.getVerticesData(VertexBuffer.MatricesIndicesExtraKind) ?? zeros) : null,
    mwe: extra ? (m.getVerticesData(VertexBuffer.MatricesWeightsExtraKind) ?? zeros) : null,
    indices: m.getIndices() ?? Array.from({ length: n }, (_, i) => i),
    material: m.material,
  };
}

/** Lưới cứng con của node xương: đổi đỉnh về không gian bind, gán toàn bộ cho xương đó. */
function rigidPiece(m: Mesh, boneIndex: number, boneNode: Node, skeleton: Skeleton, extra: boolean): Piece | null {
  const positions = m.getVerticesData(VertexBuffer.PositionKind);
  if (!positions) return null;
  const n = positions.length / 3;
  const boneWorld = (boneNode as unknown as { computeWorldMatrix(force: boolean): Matrix }).computeWorldMatrix(true);
  const local = m.computeWorldMatrix(true).multiply(Matrix.Invert(boneWorld));
  const bind = Matrix.Invert(skeleton.bones[boneIndex]!.getAbsoluteInverseBindMatrix());
  const toSkin = local.multiply(bind);
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const srcN = m.getVerticesData(VertexBuffer.NormalKind);
  const v = new Vector3();
  for (let i = 0; i < n; i++) {
    v.set(positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!);
    Vector3.TransformCoordinatesToRef(v, toSkin, v);
    pos.set([v.x, v.y, v.z], i * 3);
    if (srcN) {
      v.set(srcN[i * 3]!, srcN[i * 3 + 1]!, srcN[i * 3 + 2]!);
      Vector3.TransformNormalToRef(v, toSkin, v);
      v.normalize();
      nor.set([v.x, v.y, v.z], i * 3);
    }
  }
  const mi = new Float32Array(n * 4);
  const mw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    mi[i * 4] = boneIndex;
    mw[i * 4] = 1;
  }
  // Lưới cứng có thể bị lật hướng (định thức âm): đảo thứ tự đỉnh để mặt trước giữ nguyên.
  let indices: ArrayLike<number> = m.getIndices() ?? Array.from({ length: n }, (_, i) => i);
  if (toSkin.determinant() < 0) {
    const flipped = Array.from(indices);
    for (let i = 0; i < flipped.length; i += 3) [flipped[i + 1], flipped[i + 2]] = [flipped[i + 2]!, flipped[i + 1]!];
    indices = flipped;
  }
  return {
    source: m,
    positions: pos,
    normals: nor,
    uvs: m.getVerticesData(VertexBuffer.UVKind),
    mi,
    mw,
    mie: extra ? new Float32Array(n * 4) : null,
    mwe: extra ? new Float32Array(n * 4) : null,
    indices,
    material: m.material,
  };
}

export function mergeSkinnedMeshes(container: AssetContainer, scene: Scene): void {
  for (const skeleton of container.skeletons) {
    const skinned = container.meshes.filter((m): m is Mesh => m.skeleton === skeleton && isPlainMesh(m));
    if (skinned.length === 0) continue;
    const first = skinned[0]!;
    if (!skinned.every((m) => sameLocal(first, m))) continue;
    const extra = skinned.some((m) => m.numBoneInfluencers > 4);
    const pieces: Piece[] = [];
    for (const m of skinned) {
      const p = skinnedPiece(m, extra);
      if (p) pieces.push(p);
    }
    // Lưới cứng gắn dưới node xương của bộ xương này.
    const boneOfNode = new Map<Node, number>();
    skeleton.bones.forEach((b, i) => {
      const node = b.getTransformNode();
      if (node) boneOfNode.set(node, i);
    });
    for (const m of container.meshes) {
      if (m.skeleton || !isPlainMesh(m)) continue;
      let anc: Node | null = m.parent;
      while (anc && !boneOfNode.has(anc)) anc = anc.parent;
      if (!anc) continue;
      const p = rigidPiece(m, boneOfNode.get(anc)!, anc, skeleton, extra);
      if (p) pieces.push(p);
    }
    if (pieces.length < 2) continue;
    try {
      build(container, scene, skeleton, first, pieces, extra);
    } catch (err) {
      console.warn("[render] Không gộp được lưới quái, giữ nguyên.", err);
    }
  }
}

function build(container: AssetContainer, scene: Scene, skeleton: Skeleton, first: Mesh, pieces: Piece[], extra: boolean): void {
  const total = pieces.reduce((s, p) => s + p.positions.length / 3, 0);
  // Mảnh không có UV (mắt phát sáng, vật liệu không texture) được điền UV 0.
  const hasUv = pieces.some((p) => p.uvs);
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const uv = hasUv ? new Float32Array(total * 2) : null;
  const mi = new Float32Array(total * 4);
  const mw = new Float32Array(total * 4);
  const mie = extra ? new Float32Array(total * 4) : null;
  const mwe = extra ? new Float32Array(total * 4) : null;
  // Sắp mảnh theo vật liệu để mỗi vật liệu là một dải chỉ số liền.
  const mats = [...new Set(pieces.map((p) => p.material))];
  pieces.sort((a, b) => mats.indexOf(a.material) - mats.indexOf(b.material));
  const indices: number[] = [];
  const ranges: { mat: number; start: number; count: number; vStart: number; vEnd: number }[] = [];
  let vb = 0;
  for (const p of pieces) {
    const n = p.positions.length / 3;
    pos.set(p.positions, vb * 3);
    nor.set(p.normals, vb * 3);
    if (uv && p.uvs) uv.set(p.uvs, vb * 2);
    mi.set(p.mi, vb * 4);
    mw.set(p.mw, vb * 4);
    if (mie && p.mie) mie.set(p.mie, vb * 4);
    if (mwe && p.mwe) mwe.set(p.mwe, vb * 4);
    const start = indices.length;
    for (let i = 0; i < p.indices.length; i++) indices.push(p.indices[i]! + vb);
    const mat = mats.indexOf(p.material);
    const last = ranges[ranges.length - 1];
    if (last && last.mat === mat) {
      last.count += p.indices.length;
      last.vEnd = vb + n;
    } else ranges.push({ mat, start, count: p.indices.length, vStart: vb, vEnd: vb + n });
    vb += n;
  }

  const merged = new Mesh(`${first.name}_merged`, scene);
  merged.setVerticesData(VertexBuffer.PositionKind, pos, false, 3);
  merged.setVerticesData(VertexBuffer.NormalKind, nor, false, 3);
  if (uv) merged.setVerticesData(VertexBuffer.UVKind, uv, false, 2);
  merged.setVerticesData(VertexBuffer.MatricesIndicesKind, mi, false, 4);
  merged.setVerticesData(VertexBuffer.MatricesWeightsKind, mw, false, 4);
  if (mie && mwe) {
    merged.setVerticesData(VertexBuffer.MatricesIndicesExtraKind, mie, false, 4);
    merged.setVerticesData(VertexBuffer.MatricesWeightsExtraKind, mwe, false, 4);
  }
  merged.setIndices(total > 65535 ? new Uint32Array(indices) : new Uint16Array(indices), total);
  merged.parent = first.parent;
  merged.position.copyFrom(first.position);
  merged.rotationQuaternion = first.rotationQuaternion ? first.rotationQuaternion.clone() : null;
  merged.rotation.copyFrom(first.rotation);
  merged.scaling.copyFrom(first.scaling);
  // Lưới glTF quấn tam giác ngược chiều mặc định của Babylon: giữ đúng chiều mặt của lưới gốc.
  merged.sideOrientation = first.sideOrientation;
  merged.skeleton = skeleton;
  merged.numBoneInfluencers = extra ? 8 : 4;
  merged.releaseSubMeshes();
  if (mats.length <= 1) {
    new SubMesh(0, 0, total, 0, indices.length, merged);
    merged.material = mats[0] ?? null;
  } else {
    const multi = new MultiMaterial(`${first.name}_multi`, scene);
    multi.subMaterials = mats;
    for (const r of ranges) new SubMesh(r.mat, r.vStart, r.vEnd - r.vStart, r.start, r.count, merged);
    merged.material = multi;
    scene.removeMultiMaterial(multi);
    container.multiMaterials.push(multi);
  }

  // Lưới mới được tạo trong scene: chuyển vào container như các thứ đã nạp.
  scene.removeMesh(merged);
  container.meshes.push(merged);
  if (merged.geometry) {
    scene.removeGeometry(merged.geometry);
    container.geometries.push(merged.geometry);
  }
  for (const p of pieces) {
    const m = p.source;
    const geom = m.geometry;
    container.meshes.splice(container.meshes.indexOf(m), 1);
    m.dispose(true, false);
    if (geom && geom.meshes.length === 0) {
      const gi = container.geometries.indexOf(geom);
      if (gi >= 0) container.geometries.splice(gi, 1);
    }
  }
}
