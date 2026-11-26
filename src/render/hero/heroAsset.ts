// Nạp model nhân vật chính một lần, dựng clip tự soạn, nướng mọi clip cần dùng thành mảng số, thay vật
// liệu PBR bằng vật liệu chia bậc. Mỗi người chơi sau đó là một bản sao (instantiateModelsToScene).
import "@babylonjs/core/Animations/animatable";
import type { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import type { Material } from "@babylonjs/core/Materials/material";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Node } from "@babylonjs/core/node";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Scene } from "@babylonjs/core/scene";
import { ClipLibrary, bakeGroup } from "../anim/bakedClip";
import { createToonMaterial, disposeReplaced, toonFromGltf } from "../materials/toon";
import { GearBladePlugin, GearBodyPlugin } from "./gearShaders";
import { HERO_CLIPS, HERO_MESHY_KEEP, buildHeroClips } from "./heroClips";

export const HERO_MODEL_URL = "assets/hero/hero_fixed.glb";

/**
 * Model chia ba primitive (tools/model/split_hero_parts.py), Babylon đặt tên "<tên lưới>_primitiveN":
 * 0 là thân, 1 là hai lưỡi liềm, 2 là vầng trăng đỏ sau lưng (giữ vật liệu gốc dùng chung, không nhuộm).
 */
function isBladeMesh(name: string): boolean {
  return name.endsWith("_primitive1");
}

function isMoonMesh(name: string): boolean {
  return name.endsWith("_primitive2");
}

/** Vật liệu riêng của một bản sao, để mỗi người chơi có màu lưỡi, áo, ánh sáng theo đồ của mình. */
export interface HeroGearMaterials {
  body: GearBodyPlugin;
  /** null nếu model không có lưới lưỡi riêng (model cũ chưa tách). */
  blade: GearBladePlugin | null;
  bladeMeshes: Mesh[];
}

export interface HeroInstance {
  root: TransformNode;
  meshes: Mesh[];
  gear: HeroGearMaterials;
  /** Tra node xương theo tên trong bản sao này. */
  findNode(name: string): TransformNode | undefined;
  dispose(): void;
}

export class HeroTemplate {
  readonly clips: ClipLibrary;
  private readonly container: AssetContainer;
  /** Vật liệu chia bậc dùng chung của model, làm mẫu cho vật liệu riêng từng bản sao. */
  private readonly baseToon: StandardMaterial | null;
  private count = 0;

  private constructor(container: AssetContainer, clips: ClipLibrary, baseToon: StandardMaterial | null) {
    this.container = container;
    this.clips = clips;
    this.baseToon = baseToon;
  }

  static async load(scene: Scene, url = HERO_MODEL_URL): Promise<HeroTemplate> {
    const container = await LoadAssetContainerAsync(url, scene);
    // Thay vật liệu trước khi nhân bản để mọi bản sao dùng chung một vật liệu chia bậc.
    const replaced = new Map<Material, StandardMaterial>();
    for (const m of container.meshes) {
      const old = m.material;
      if (!old) continue;
      let toon = replaced.get(old);
      if (!toon) {
        toon = toonFromGltf(scene, old);
        replaced.set(old, toon);
      }
      m.material = toon;
    }

    // Bản sao tạm để dựng clip tự soạn (cần bộ xương thật trong scene và clip Meshy để mượn chân).
    const probe = container.instantiateModelsToScene((n) => n, false);
    const clips = new ClipLibrary();
    try {
      const skeleton = probe.skeletons[0];
      const meshy: AnimationGroup[] = probe.animationGroups;
      for (const g of meshy) g.stop();
      if (skeleton) {
        const built = buildHeroClips(scene, skeleton, HERO_CLIPS, meshy);
        for (const g of built.groups) {
          clips.add(bakeGroup(g));
          g.dispose();
        }
      }
      for (const name of HERO_MESHY_KEEP) {
        const g = meshy.find((x) => x.name === name);
        if (g) clips.add(bakeGroup(g));
      }
    } finally {
      probe.dispose();
    }
    // Clip gốc trong container không dùng nữa: bỏ để các bản sao không phải nhân bản chúng.
    for (const g of container.animationGroups.slice()) g.dispose();
    container.animationGroups.length = 0;
    let baseToon: StandardMaterial | null = null;
    for (const [old, toon] of replaced) {
      disposeReplaced(old, toon);
      toon.freeze();
      baseToon ??= toon;
    }
    return new HeroTemplate(container, clips, baseToon);
  }

  /** Vật liệu chia bậc mới chép từ vật liệu mẫu (texture dùng chung, không nạp lại). */
  private cloneToon(scene: Scene, name: string): StandardMaterial {
    const src = this.baseToon;
    const m = createToonMaterial(scene, name, src?.diffuseTexture ?? null, src?.diffuseColor);
    if (src) {
      m.bumpTexture = src.bumpTexture;
      m.invertNormalMapX = src.invertNormalMapX;
      m.invertNormalMapY = src.invertNormalMapY;
      m.backFaceCulling = src.backFaceCulling;
    }
    return m;
  }

  instantiate(): HeroInstance {
    const id = this.count++;
    const inst = this.container.instantiateModelsToScene((n) => n, false);
    const top = inst.rootNodes[0] as TransformNode;
    const byName = new Map<string, TransformNode>();
    const meshes: Mesh[] = [];
    const visit = (n: Node): void => {
      if (!byName.has(n.name)) byName.set(n.name, n as TransformNode);
      const mesh = n as AbstractMesh;
      if (typeof mesh.getTotalVertices === "function" && mesh.getTotalVertices() > 0) {
        mesh.alwaysSelectAsActiveMesh = true;
        mesh.isPickable = false;
        meshes.push(mesh as Mesh);
      }
    };
    for (const r of inst.rootNodes) {
      visit(r);
      for (const d of r.getDescendants(false)) visit(d);
    }
    top.name = `hero_${id}`;
    const scene = top.getScene();
    const bodyMat = this.cloneToon(scene, `hero_${id}_body`);
    const body = new GearBodyPlugin(bodyMat);
    const bladeMeshes = meshes.filter((m) => isBladeMesh(m.name));
    let blade: GearBladePlugin | null = null;
    let bladeMat: StandardMaterial | null = null;
    if (bladeMeshes.length > 0) {
      bladeMat = this.cloneToon(scene, `hero_${id}_blade`);
      blade = new GearBladePlugin(bladeMat);
    }
    for (const m of meshes) {
      if (isMoonMesh(m.name)) continue;
      m.material = isBladeMesh(m.name) && bladeMat ? bladeMat : bodyMat;
    }
    return {
      root: top,
      meshes,
      gear: { body, blade, bladeMeshes },
      findNode: (name) => byName.get(name),
      dispose: () => {
        inst.dispose();
        bodyMat.dispose(false, false);
        bladeMat?.dispose(false, false);
      },
    };
  }
}
