// Nạp model quái theo public/assets/enemies/manifest.json. Thiếu manifest, thiếu file hay lỗi nạp thì
// loại quái đó dùng hình tạm. Mỗi model được chuẩn bị một lần: gộp các lưới da chung bộ xương thành một
// lưới (ít lượt vẽ), thay vật liệu bằng vật liệu chia bậc, chỉ giữ các clip có trong manifest.
import "@babylonjs/core/Animations/animatable";
import type { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import type { Material } from "@babylonjs/core/Materials/material";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Node } from "@babylonjs/core/node";
import type { Scene } from "@babylonjs/core/scene";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { disposeReplaced, toonFromGltf } from "../materials/toon";
import { attackClipKey, strikeSeconds, type AttackClipPhase, type EnemyClipKey } from "./enemyClips";
import { MaterialVariants } from "./materialVariants";
import { mergeSkinnedMeshes } from "./mergeSkinned";

export const ENEMY_BASE_URL = "assets/enemies/";

export type { AttackClipPhase, EnemyClipKey } from "./enemyClips";

/**
 * Clip riêng cho một đòn (khóa attackId trong src/data/enemies.ts). Pha nào thiếu thì dùng clip của
 * pha khác trong cùng đòn, rồi mới rơi về clip theo trạng thái chung (clips.windup, clips.strike...).
 * Cùng một tên clip cho windup và strike nghĩa là một clip liền: phần trước strikeAt kéo giãn cho vừa
 * thời gian gồng, phần sau trải đều trên ra đòn và thu đòn.
 */
export type AttackClips = Partial<Record<AttackClipPhase, string>> & {
  /** Thời điểm (giây, tốc độ gốc) trong clip strike mà đòn chạm. Thiếu thì dùng strikeAt của mục. */
  strikeAt?: number;
};

export interface ArchetypeManifest {
  file: string;
  scale?: number;
  yawOffsetDeg?: number;
  height?: number;
  clips?: Partial<Record<EnemyClipKey, string>>;
  /** Thời điểm (giây, tốc độ gốc) trong clip strike mà vũ khí chạm mục tiêu. */
  strikeAt?: number;
  /**
   * "fraction": strikeAt (của mục và của từng đòn) là tỉ lệ trong clip strike, render đổi ra giây theo
   * độ dài clip. Thiếu là giây (các mục cũ).
   */
  strikeAtUnit?: "fraction";
  /** Tùy chọn: clip theo từng đòn, khóa là attackId. */
  attackClips?: Record<string, AttackClips>;
  /** Tùy chọn: nhuộm theo chapter. mul nhân vào màu gốc, emissive cộng phát sáng (RGB 0..1). */
  tone?: EnemyTone;
  /** Tùy chọn: dời model lên (mét, đã tính scale) khi đáy model lệch khỏi mặt đất. */
  yOffset?: number;
}

export interface EnemyTone {
  mul?: number[];
  emissive?: number[];
}

/** Mọi cặp (khóa, tên clip) mà một mục manifest yêu cầu. */
export function wantedClips(info: ArchetypeManifest): [string, string][] {
  const out: [string, string][] = [];
  for (const [k, name] of Object.entries(info.clips ?? {})) if (typeof name === "string" && name) out.push([k, name]);
  const atk = info.attackClips;
  if (atk && typeof atk === "object") {
    for (const [id, ac] of Object.entries(atk)) {
      if (!ac || typeof ac !== "object") continue;
      for (const phase of ["windup", "strike", "recover"] as const) {
        const name = ac[phase];
        if (typeof name === "string" && name) out.push([attackClipKey(id, phase), name]);
      }
    }
  }
  return out;
}

export interface EnemyManifest {
  version: number;
  archetypes: Record<string, ArchetypeManifest>;
}

export interface EnemyInstance {
  root: TransformNode;
  meshes: Mesh[];
  /** Khóa là EnemyClipKey hoặc attackClipKey(...). */
  clips: Map<string, AnimationGroup>;
  dispose(): void;
}

export class EnemyTemplate {
  readonly archetype: string;
  readonly info: ArchetypeManifest;
  readonly height: number;
  private readonly container: AssetContainer;
  /** Tên clip trong file ứng với từng khóa. */
  private readonly clipNames: Map<string, string>;
  private count = 0;

  constructor(archetype: string, info: ArchetypeManifest, container: AssetContainer, clipNames: Map<string, string>) {
    this.archetype = archetype;
    this.info = info;
    this.container = container;
    this.clipNames = clipNames;
    this.height = info.height ?? 1.4;
  }

  /** strikeAt của một đòn, giây (riêng của đòn nếu có, không thì của cả mục). */
  strikeAtFor(attackId: string): number | undefined {
    const ac = this.info.attackClips?.[attackId];
    const own = ac?.strikeAt;
    if (typeof own === "number" && own >= 0) {
      return strikeSeconds(own, this.info.strikeAtUnit, this.clipSeconds(ac?.strike ?? ac?.windup));
    }
    const v = this.info.strikeAt;
    if (typeof v !== "number") return undefined;
    return strikeSeconds(v, this.info.strikeAtUnit, this.clipSeconds(this.info.clips?.strike));
  }

  /** Độ dài clip theo tên (tốc độ gốc), undefined nếu không có. */
  private clipSeconds(name: string | undefined): number | undefined {
    if (!name) return undefined;
    const g = this.container.animationGroups.find((x) => x.name === name);
    if (!g) return undefined;
    const fps = g.targetedAnimations[0]?.animation.framePerSecond ?? 60;
    return (g.to - g.from) / fps;
  }

  instantiate(): EnemyInstance {
    const id = this.count++;
    const inst = this.container.instantiateModelsToScene((n) => `${n}_${this.archetype}${id}`, false);
    const root = new TransformNode(`enemyModel_${this.archetype}${id}`, this.container.scene);
    const s = this.info.scale ?? 1;
    root.scaling.setAll(s);
    root.rotation.y = ((this.info.yawOffsetDeg ?? 0) * Math.PI) / 180;
    if (typeof this.info.yOffset === "number") root.position.y = this.info.yOffset;
    const meshes: Mesh[] = [];
    const visit = (n: Node): void => {
      const mesh = n as AbstractMesh;
      if (typeof mesh.getTotalVertices === "function" && mesh.getTotalVertices() > 0) {
        mesh.isPickable = false;
        if (mesh.skeleton) mesh.alwaysSelectAsActiveMesh = true;
        meshes.push(mesh as Mesh);
      }
    };
    for (const r of inst.rootNodes) {
      r.parent = root;
      visit(r);
      for (const d of r.getDescendants(false)) visit(d);
    }
    // Group nhân bản giữ đúng thứ tự của container, nên tra theo vị trí thay vì theo tên đã đổi.
    const clips = new Map<string, AnimationGroup>();
    const source = this.container.animationGroups;
    for (const [key, name] of this.clipNames) {
      const i = source.findIndex((g) => g.name === name);
      const g = i >= 0 ? inst.animationGroups[i] : undefined;
      if (g) clips.set(key, g);
    }
    for (const g of inst.animationGroups) g.stop();
    return {
      root,
      meshes,
      clips,
      dispose: () => {
        inst.dispose();
        root.dispose(false, false);
      },
    };
  }
}

/** Nạp manifest và mọi model trong đó. Không bao giờ ném lỗi: thiếu gì thì bỏ qua loại đó. */
/** Cách hiển thị thêm cho một bản model (phóng to, nhuộm màu). */
export interface ModelLook {
  /** Nhân thêm vào scale của manifest. */
  scale: number;
  /** Nhân vào màu gốc của vật liệu, null là giữ nguyên. */
  tint: Color3 | null;
  /** Chiều cao hiển thị, mét. */
  height: number;
}

export interface ResolvedModel {
  template: EnemyTemplate;
  look: ModelLook;
}

/** Loại quái chưa có model riêng thì mượn model loại khác. Boss Mộc Ma: thân bán kính 1.6, cao chừng 4 m. */
const STAND_INS: Record<string, { base: string; height: number; tint: Color3 }> = {
  boss: { base: "elite", height: 4, tint: new Color3(0.5, 0.56, 0.36) },
};

export class EnemyAssets {
  private readonly scene: Scene;
  private readonly templates = new Map<string, EnemyTemplate>();
  readonly ready: Promise<void>;
  /** Bản nhuộm vật liệu dùng chung (trạng thái xấu, cuồng nộ, model thế chỗ). */
  readonly variants: MaterialVariants;

  private manifest: EnemyManifest | null = null;
  private readonly baseUrl: string;
  private readonly pending = new Map<string, Promise<void>>();

  /**
   * lazy = false (mặc định, trang thử): nạp mọi model trong manifest, `ready` xong khi đã nạp hết.
   * lazy = true (game): `ready` chỉ chờ manifest, model nạp khi gọi ensure (theo chapter hoặc khi quái xuất hiện).
   */
  constructor(scene: Scene, baseUrl = ENEMY_BASE_URL, lazy = false) {
    this.scene = scene;
    this.baseUrl = baseUrl;
    this.variants = new MaterialVariants(scene);
    this.manifestReady = this.load(baseUrl);
    this.ready = this.manifestReady.then(() => (lazy ? undefined : this.ensure(Object.keys(this.manifest?.archetypes ?? {}))));
  }

  /** Nạp model của các loại quái này nếu chưa có. Xong (kể cả lỗi) thì resolve. Gọi lặp lại không nạp lại. */
  async ensure(archetypes: Iterable<string>): Promise<void> {
    await this.manifestReady;
    const jobs: Promise<void>[] = [];
    for (const arch of archetypes) {
      const info = this.manifest?.archetypes[arch];
      if (!info || this.templates.has(arch)) continue;
      let job = this.pending.get(arch);
      if (!job) {
        job = this.prepare(arch, info, this.baseUrl)
          .then((t) => {
            if (t) this.templates.set(arch, t);
          })
          .catch((err: unknown) => console.warn(`[render] Không nạp được model quái "${arch}", dùng hình tạm.`, err));
        this.pending.set(arch, job);
      }
      jobs.push(job);
    }
    await Promise.all(jobs);
  }

  /** Loại quái này có model trong manifest nhưng chưa nạp. */
  missing(archetype: string): boolean {
    return !!this.manifest?.archetypes[archetype] && !this.templates.has(archetype);
  }

  private manifestReady: Promise<void> = Promise.resolve();

  get(archetype: string): EnemyTemplate | undefined {
    return this.templates.get(archetype);
  }

  /**
   * Model cho một loại quái: của chính nó nếu có, không thì model thế chỗ (boss dùng elite phóng to,
   * nhuộm gỗ tối xanh rêu). Undefined thì dùng hình tạm.
   */
  resolve(archetype: string): ResolvedModel | undefined {
    const own = this.templates.get(archetype);
    if (own) return { template: own, look: { scale: 1, tint: null, height: own.height } };
    const stand = STAND_INS[archetype];
    const base = stand ? this.templates.get(stand.base) : undefined;
    if (!stand || !base) return undefined;
    return { template: base, look: { scale: stand.height / base.height, tint: stand.tint, height: stand.height } };
  }

  private async load(baseUrl: string): Promise<void> {
    let manifest: EnemyManifest;
    try {
      const res = await fetch(`${baseUrl}manifest.json`, { cache: "no-cache" });
      if (!res.ok) return;
      // Máy chủ dev trả index.html cho đường dẫn không có, nên kiểm tra là JSON thật.
      manifest = (await res.json()) as EnemyManifest;
    } catch {
      return;
    }
    if (!manifest || typeof manifest.archetypes !== "object") return;
    this.manifest = manifest;
  }

  private async prepare(arch: string, info: ArchetypeManifest, baseUrl: string): Promise<EnemyTemplate | null> {
    if (!info || typeof info.file !== "string") return null;
    const container = await LoadAssetContainerAsync(baseUrl + info.file, this.scene);
    // Chỉ giữ clip được dùng, để mỗi bản sao không phải nhân bản cả trăm clip.
    const pairs = wantedClips(info);
    const wanted = new Set(pairs.map(([, n]) => n));
    for (const g of container.animationGroups.slice()) {
      if (!wanted.has(g.name)) {
        g.dispose();
        container.animationGroups.splice(container.animationGroups.indexOf(g), 1);
      }
    }
    const clipNames = new Map<string, string>();
    for (const [k, name] of pairs) {
      if (container.animationGroups.some((g) => g.name === name)) clipNames.set(k, name);
      else console.warn(`[render] Model quái "${arch}" không có clip "${name}" (khóa ${k}).`);
    }
    mergeSkinnedMeshes(container, this.scene);
    const replaced = new Map<Material, Material>();
    for (const m of container.meshes) {
      const old = m.material;
      if (!old) continue;
      const subs = (old as unknown as { subMaterials?: (Material | null)[] }).subMaterials;
      if (subs) {
        subs.forEach((sm, i) => {
          if (!sm) return;
          let t = replaced.get(sm);
          if (!t) replaced.set(sm, (t = dungeonTone(toonFromGltf(this.scene, sm), arch, info.tone)));
          subs[i] = t;
        });
        continue;
      }
      let toon = replaced.get(old);
      if (!toon) replaced.set(old, (toon = dungeonTone(toonFromGltf(this.scene, old), arch, info.tone)));
      m.material = toon;
    }
    for (const [old, toon] of replaced) {
      disposeReplaced(old, toon);
      toon.freeze();
    }
    return new EnemyTemplate(arch, info, container, clipNames);
  }
}

/** Màu mắt phát sáng của quái: xanh ngọc nhạt, hợp tông hầm ngục thay cho vàng tươi của model gốc. */
export const ENEMY_EYE_GLOW = new Color3(0.45, 1, 0.85);

function color3(v: number[] | undefined, fallback: Color3): Color3 {
  if (!Array.isArray(v) || v.length < 3 || !v.every((x) => typeof x === "number" && Number.isFinite(x))) return fallback;
  return new Color3(v[0]!, v[1]!, v[2]!);
}

/**
 * Hạ màu model chibi tươi về tông hầm ngục: tối và ngả lạnh, mắt (vật liệu "Glow") thành ánh xanh ngọc
 * tự phát sáng không chịu bóng. Mục manifest có tone (quái Phase 4) thì nhuộm theo tông chapter đó:
 * chapter 2 ngả xanh ngọc lạnh, chapter 3 ngả xanh rêu và xám nước.
 */
function dungeonTone(m: StandardMaterial, archetype: string, tone?: EnemyTone): StandardMaterial {
  if (archetype === "boss") {
    // Vỏ gỗ của Mộc Ma vốn tối: làm sáng texture lên và cho tự phát một phần nhỏ ánh rêu, đủ nổi trên nền
    // phòng boss đỏ thẫm mà vẫn giữ được mảng sáng tối chia bậc (tự phát quá nhiều thì thân bệt màu).
    m.diffuseColor = m.diffuseColor.multiply(new Color3(1.75, 1.85, 1.55));
    m.emissiveTexture = m.diffuseTexture;
    m.emissiveColor = new Color3(0.3, 0.33, 0.27);
    return m;
  }
  if (tone && typeof tone === "object") {
    m.diffuseColor = m.diffuseColor.multiply(color3(tone.mul, new Color3(0.66, 0.64, 0.7)));
    m.emissiveColor = m.emissiveColor.add(color3(tone.emissive, Color3.Black()));
    return m;
  }
  if (/glow|eye/i.test(m.name)) {
    m.disableLighting = true;
    m.emissiveColor = ENEMY_EYE_GLOW;
    m.diffuseTexture = null;
    return m;
  }
  m.diffuseColor = m.diffuseColor.multiply(new Color3(0.66, 0.64, 0.7));
  return m;
}
