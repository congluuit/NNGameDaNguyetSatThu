// Viền mực kiểu lưới lật mặt: vẽ lại lưới, chỉ mặt sau, phồng ra theo pháp tuyến đã làm mượt (gộp các
// đỉnh trùng vị trí) để chỗ pháp tuyến cứng của model không bị nứt viền. Hỗ trợ xương và instance.
import "@babylonjs/core/Shaders/ShadersInclude/bonesDeclaration";
import "@babylonjs/core/Shaders/ShadersInclude/bonesVertex";
import "@babylonjs/core/Shaders/ShadersInclude/instancesDeclaration";
import "@babylonjs/core/Shaders/ShadersInclude/instancesVertex";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";

ShaderStore.ShadersStore["nstInkHullVertexShader"] = `precision highp float;
attribute vec3 position;
attribute vec3 normal;
#include<bonesDeclaration>
#include<instancesDeclaration>
uniform mat4 view;
uniform mat4 projection;
uniform float inkWidth;
uniform float inkPush;
void main(void) {
#include<instancesVertex>
#include<bonesVertex>
  vec4 wp = finalWorld * vec4(position, 1.0);
  vec3 wn = normalize(mat3(finalWorld) * normal);
  wp.xyz += wn * inkWidth;
  // Đẩy viền ra xa camera một chút: chỉ lộ ở rìa bóng, không đâm xuyên qua lớp áo mỏng phía trước.
  vec4 vp = view * wp;
  vp.z += inkPush;
  gl_Position = projection * vp;
}`;

ShaderStore.ShadersStore["nstInkHullFragmentShader"] = `precision highp float;
uniform vec4 inkColor;
void main(void) {
  gl_FragColor = inkColor;
}`;

/** Độ đẩy viền ra sau theo hướng nhìn, mét. */
export const INK_PUSH = 0.08;

/** Vật liệu viền: màu và độ dày (mét, tính sau khi đặt vào thế giới). */
export function createInkHullMaterial(scene: Scene, name: string, color: Color4, width: number): ShaderMaterial {
  const m = new ShaderMaterial(
    name,
    scene,
    { vertex: "nstInkHull", fragment: "nstInkHull" },
    {
      attributes: ["position", "normal"],
      uniforms: ["world", "view", "projection", "inkWidth", "inkColor", "inkPush"],
    },
  );
  m.setColor4("inkColor", color);
  m.setFloat("inkWidth", width);
  m.setFloat("inkPush", INK_PUSH);
  // Lưới viền đã đảo chiều tam giác (xem buildHullTemplate), nên cắt mặt sau như thường là chỉ còn
  // mặt sau thật của lưới gốc phồng ra: phần lộ ra quanh rìa chính là viền.
  m.backFaceCulling = true;
  return m;
}

/** Đổi màu, độ dày của vật liệu viền đã tạo. */
export function setInkHullParams(m: ShaderMaterial, color: Color4, width: number): void {
  m.setColor4("inkColor", color);
  m.setFloat("inkWidth", width);
}

/** Pháp tuyến làm mượt: cộng pháp tuyến của mọi đỉnh trùng vị trí (sai số 0,1 mm). */
function smoothNormals(positions: ArrayLike<number>, normals: ArrayLike<number>): Float32Array {
  const n = positions.length / 3;
  const groups = new Map<string, number[]>();
  const q = 1e4;
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(positions[i * 3]! * q)},${Math.round(positions[i * 3 + 1]! * q)},${Math.round(positions[i * 3 + 2]! * q)}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = []));
    g.push(i);
  }
  const out = new Float32Array(n * 3);
  for (const g of groups.values()) {
    let x = 0, y = 0, z = 0;
    for (const i of g) {
      x += normals[i * 3]!;
      y += normals[i * 3 + 1]!;
      z += normals[i * 3 + 2]!;
    }
    const len = Math.hypot(x, y, z);
    if (len < 1e-6) {
      // Pháp tuyến triệt tiêu nhau (mảnh mỏng hai mặt): giữ pháp tuyến riêng của từng đỉnh.
      for (const i of g) out.set([normals[i * 3]!, normals[i * 3 + 1]!, normals[i * 3 + 2]!], i * 3);
      continue;
    }
    for (const i of g) out.set([x / len, y / len, z / len], i * 3);
  }
  return out;
}

const SKIN_KINDS = [
  VertexBuffer.MatricesIndicesKind,
  VertexBuffer.MatricesWeightsKind,
  VertexBuffer.MatricesIndicesExtraKind,
  VertexBuffer.MatricesWeightsExtraKind,
];

/**
 * Dựng lưới viền mẫu (đã tắt) từ một lưới nguồn: chép vị trí, chỉ số, trọng số xương, thay pháp tuyến
 * bằng bản làm mượt. Các bản viền thật được clone từ mẫu này nên dùng chung hình học.
 */
export function buildHullTemplate(src: Mesh, scene: Scene): Mesh | null {
  const positions = src.getVerticesData(VertexBuffer.PositionKind);
  const indices = src.getIndices();
  if (!positions || !indices) return null;
  let normals = src.getVerticesData(VertexBuffer.NormalKind);
  if (!normals) {
    const computed: number[] = [];
    VertexData.ComputeNormals(positions, indices, computed);
    normals = computed;
  }
  const vd = new VertexData();
  vd.positions = Float32Array.from(positions);
  // Đảo chiều tam giác thay cho cắt mặt trước, để vẫn đúng khi model bị lật trục (glTF đổi tay).
  const flipped = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i += 3) {
    flipped[i] = indices[i]!;
    flipped[i + 1] = indices[i + 2]!;
    flipped[i + 2] = indices[i + 1]!;
  }
  vd.indices = flipped;
  vd.normals = smoothNormals(positions, normals);
  const hull = new Mesh(`${src.name}_inkTpl`, scene);
  vd.applyToMesh(hull, false);
  for (const kind of SKIN_KINDS) {
    const data = src.getVerticesData(kind);
    if (data) hull.setVerticesData(kind, Float32Array.from(data), false, 4);
  }
  hull.isPickable = false;
  hull.setEnabled(false);
  return hull;
}
