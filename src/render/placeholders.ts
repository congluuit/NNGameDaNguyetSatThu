// Hình tạm cho quái khi chưa có model: mỗi loại một dáng và một màu để nhận ra ngay trong trận.
//   swarm   cục thấp lè tè, xanh rêu, mắt vàng
//   shooter thân côn cao, xám tím, quả cầu tím phát sáng trên đỉnh
//   charger khối nêm rộng màu gỉ sét, hai sừng chĩa trước
//   elite   to cao, thép sẫm, mắt đỏ, giáp vai bạc (rơi mất khi vỡ giáp)
//   boss    thân gỗ to (Mộc Ma), tán rêu, hai tay rễ, mắt đỏ
//   dummy   cọc gỗ (bù nhìn và loại chưa biết)
// Dùng instance: mỗi bộ phận của mỗi loại chỉ tốn một lượt vẽ dù có 40 con.
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCapsule } from "@babylonjs/core/Meshes/Builders/capsuleBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import type { InstancedMesh } from "@babylonjs/core/Meshes/instancedMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { createToonMaterial } from "./materials/toon";
import type { OutlineManager } from "./outline/outline";

type PartRole = "body" | "accent" | "armor";

interface PartSpec {
  role: PartRole;
  build: (scene: Scene, name: string) => Mesh;
  color: Color3;
  glow?: boolean;
  /** Vẽ viền cho bộ phận này. */
  ink?: boolean;
}

interface ArchetypeSpec {
  /** Bán kính sim ứng với cỡ gốc của hình (để co giãn theo radius thật). */
  baseRadius: number;
  height: number;
  parts: PartSpec[];
}

function baked(m: Mesh, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rx = 0): Mesh {
  m.position.set(x, y, z);
  m.scaling.set(sx, sy, sz);
  m.rotation.x = rx;
  m.bakeCurrentTransformIntoVertices();
  return m;
}

const SPECS: Record<string, ArchetypeSpec> = {
  swarm: {
    baseRadius: 0.4,
    height: 0.8,
    parts: [
      { role: "body", ink: true, color: new Color3(0.2, 0.27, 0.2), build: (s, n) => baked(CreateSphere(n, { diameter: 0.9, segments: 12 }, s), 0, 0.36, 0, 1, 0.8, 1.15) },
      { role: "accent", glow: true, color: new Color3(1, 0.85, 0.3), build: (s, n) => baked(CreateBox(n, { width: 0.42, height: 0.07, depth: 0.08 }, s), 0, 0.46, 0.46) },
    ],
  },
  shooter: {
    baseRadius: 0.45,
    height: 1.7,
    parts: [
      { role: "body", ink: true, color: new Color3(0.29, 0.25, 0.37), build: (s, n) => baked(CreateCylinder(n, { diameterTop: 0.28, diameterBottom: 0.95, height: 1.45, tessellation: 10 }, s), 0, 0.72, 0) },
      { role: "accent", glow: true, color: new Color3(0.78, 0.35, 1), build: (s, n) => baked(CreateSphere(n, { diameter: 0.42, segments: 10 }, s), 0, 1.58, 0.05) },
    ],
  },
  charger: {
    baseRadius: 0.6,
    height: 1.1,
    parts: [
      { role: "body", ink: true, color: new Color3(0.42, 0.19, 0.11), build: (s, n) => baked(CreateBox(n, { width: 1.15, height: 0.85, depth: 1.35 }, s), 0, 0.5, -0.05, 1, 1, 1, -0.18) },
      {
        role: "accent",
        ink: true,
        color: new Color3(0.86, 0.82, 0.7),
        build: (s, n) => {
          const a = baked(CreateCylinder(n, { diameterTop: 0, diameterBottom: 0.2, height: 0.75, tessellation: 6 }, s), 0, 0, 0, 1, 1, 1, Math.PI / 2 - 0.25);
          a.position.set(0.36, 0.78, 0.6);
          a.bakeCurrentTransformIntoVertices();
          const b = baked(CreateCylinder(`${n}b`, { diameterTop: 0, diameterBottom: 0.2, height: 0.75, tessellation: 6 }, s), 0, 0, 0, 1, 1, 1, Math.PI / 2 - 0.25);
          b.position.set(-0.36, 0.78, 0.6);
          b.bakeCurrentTransformIntoVertices();
          return mergeTwo(a, b);
        },
      },
    ],
  },
  elite: {
    baseRadius: 0.8,
    height: 2.4,
    parts: [
      { role: "body", ink: true, color: new Color3(0.17, 0.19, 0.23), build: (s, n) => baked(CreateCapsule(n, { radius: 0.62, height: 2.4, tessellation: 14, subdivisions: 2 }, s), 0, 1.2, 0) },
      { role: "accent", glow: true, color: new Color3(1, 0.15, 0.1), build: (s, n) => baked(CreateBox(n, { width: 0.5, height: 0.08, depth: 0.1 }, s), 0, 2.02, 0.56) },
      {
        role: "armor",
        ink: true,
        color: new Color3(0.62, 0.64, 0.68),
        build: (s, n) => {
          const a = baked(CreateBox(n, { width: 0.55, height: 0.22, depth: 0.8 }, s), 0.62, 1.78, 0);
          const b = baked(CreateBox(`${n}b`, { width: 0.55, height: 0.22, depth: 0.8 }, s), -0.62, 1.78, 0);
          return mergeTwo(a, b);
        },
      },
    ],
  },
  boss: {
    baseRadius: 1.6,
    height: 4,
    parts: [
      {
        role: "body",
        ink: true,
        color: new Color3(0.2, 0.17, 0.12),
        build: (s, n) => {
          // Thân gỗ phình ở giữa, hai tay rễ chĩa xuống.
          const trunk = baked(CreateCylinder(n, { diameterTop: 1.6, diameterBottom: 2.6, height: 3.4, tessellation: 9 }, s), 0, 1.7, 0);
          const arm = (sx: number, name: string): Mesh => {
            const a = baked(CreateCylinder(name, { diameterTop: 0.25, diameterBottom: 0.6, height: 2.4, tessellation: 6 }, s), 0, 0, 0);
            a.rotation.z = sx * 0.55;
            a.position.set(sx * 1.45, 2.1, 0.2);
            a.bakeCurrentTransformIntoVertices();
            return a;
          };
          return mergeTwo(mergeTwo(trunk, arm(1, `${n}a`)), arm(-1, `${n}b`));
        },
      },
      { role: "accent", ink: true, color: new Color3(0.2, 0.3, 0.15), build: (s, n) => baked(CreateSphere(n, { diameter: 2.1, segments: 8 }, s), 0, 3.5, -0.1, 1, 0.55, 1) },
      { role: "accent", glow: true, color: new Color3(1, 0.2, 0.12), build: (s, n) => baked(CreateBox(n, { width: 0.9, height: 0.14, depth: 0.12 }, s), 0, 3.0, 0.85) },
    ],
  },
  dummy: {
    baseRadius: 0.6,
    height: 1.6,
    parts: [
      { role: "body", ink: true, color: new Color3(0.45, 0.33, 0.2), build: (s, n) => baked(CreateCylinder(n, { diameter: 0.7, height: 1.6, tessellation: 10 }, s), 0, 0.8, 0) },
      { role: "accent", ink: true, color: new Color3(0.35, 0.25, 0.15), build: (s, n) => baked(CreateBox(n, { width: 1.5, height: 0.16, depth: 0.16 }, s), 0, 1.25, 0) },
    ],
  },
};

function mergeTwo(a: Mesh, b: Mesh): Mesh {
  // Gộp hai lưới không xương cùng vật liệu; dùng hàm của Babylon (đã chép đỉnh theo ma trận thế giới).
  const merged = Mesh.MergeMeshes([a, b], true, true);
  return merged ?? a;
}

interface PartSource {
  role: PartRole;
  mesh: Mesh;
  hull: Mesh | null;
}

export interface PlaceholderParts {
  height: number;
  /** Hệ số co giãn theo bán kính sim. */
  scale: number;
  instances: { role: PartRole; inst: InstancedMesh; hull: InstancedMesh | null }[];
}

export class PlaceholderKit {
  private readonly scene: Scene;
  private readonly outline: OutlineManager;
  private readonly sources = new Map<string, PartSource[]>();
  private readonly mats: StandardMaterial[] = [];
  private n = 0;

  constructor(scene: Scene, outline: OutlineManager) {
    this.scene = scene;
    this.outline = outline;
  }

  static heightOf(archetype: string): number {
    return (SPECS[archetype] ?? SPECS.dummy!).height;
  }

  /** Tạo bộ phận của một con quái hình tạm, gắn vào parent. */
  create(archetype: string, radius: number, parent: TransformNode): PlaceholderParts {
    const key = SPECS[archetype] ? archetype : "dummy";
    const spec = SPECS[key]!;
    const sources = this.sourcesFor(key, spec);
    const scale = radius > 0 ? radius / spec.baseRadius : 1;
    const id = this.n++;
    const instances = sources.map((src) => {
      const inst = src.mesh.createInstance(`${src.mesh.name}_${id}`);
      inst.parent = parent;
      inst.scaling.setAll(scale);
      inst.isPickable = false;
      inst.instancedBuffers.color = new Color4(1, 1, 1, 1);
      let hull: InstancedMesh | null = null;
      if (src.hull) {
        hull = src.hull.createInstance(`${src.hull.name}_${id}`);
        hull.parent = inst;
        hull.isPickable = false;
      }
      this.outline.addInstance(hull, inst);
      return { role: src.role, inst, hull };
    });
    return { height: spec.height * scale, scale, instances };
  }

  private sourcesFor(key: string, spec: ArchetypeSpec): PartSource[] {
    let list = this.sources.get(key);
    if (list) return list;
    list = spec.parts.map((p, i) => {
      const mesh = p.build(this.scene, `ph_${key}_${i}`);
      const mat = createToonMaterial(this.scene, `ph_${key}_${i}_mat`, null, p.color);
      if (p.glow) {
        mat.emissiveColor = p.color.scale(0.9);
        mat.disableLighting = true;
      }
      mat.freeze();
      this.mats.push(mat);
      mesh.material = mat;
      mesh.isPickable = false;
      mesh.registerInstancedBuffer("color", 4);
      mesh.instancedBuffers.color = new Color4(1, 1, 1, 1);
      // Lưới gốc nằm sâu dưới sàn, chỉ để mang instance.
      mesh.position.y = -500;
      mesh.isVisible = false;
      mesh.alwaysSelectAsActiveMesh = true;
      const hull = p.ink ? this.outline.hullSourceFor(mesh) : null;
      if (hull) {
        hull.position.y = -500;
        hull.isVisible = false;
        hull.alwaysSelectAsActiveMesh = true;
      }
      return { role: p.role, mesh, hull };
    });
    this.sources.set(key, list);
    return list;
  }

  dispose(): void {
    for (const list of this.sources.values())
      for (const s of list) {
        s.hull?.dispose();
        s.mesh.dispose();
      }
    this.sources.clear();
    for (const m of this.mats) m.dispose();
  }
}
