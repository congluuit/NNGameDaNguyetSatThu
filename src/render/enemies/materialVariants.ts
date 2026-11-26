// Bản biến thể của vật liệu quái để nhuộm trạng thái mà không tạo vật liệu mới mỗi con mỗi khung:
// mỗi tổ hợp (vật liệu gốc, nhuộm của model, trạng thái xấu, cuồng nộ của boss) chỉ tạo một lần, dùng
// chung cho mọi con cùng loại. Đổi trạng thái chỉ là gán lại mesh.material, không thêm lượt vẽ.
import type { Material } from "@babylonjs/core/Materials/material";
import { MultiMaterial } from "@babylonjs/core/Materials/multiMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Scene } from "@babylonjs/core/scene";
import { ToonPlugin } from "../materials/toon";

export type StatusTint = "none" | "ice" | "poison";

export interface VariantSpec {
  /** Nhuộm cố định của model (model thế chỗ), null là không. */
  tint: Color3 | null;
  status: StatusTint;
  /** Boss giai đoạn 2: thân phát sáng đỏ. */
  rage: boolean;
}

/** Nhân màu gốc và cộng phát sáng cho từng trạng thái. */
const STATUS_LOOK: Record<Exclude<StatusTint, "none">, { mul: Color3; add: Color3 }> = {
  ice: { mul: new Color3(0.55, 0.8, 1.2), add: new Color3(0.07, 0.16, 0.28) },
  poison: { mul: new Color3(0.55, 1, 0.42), add: new Color3(0.08, 0.22, 0.03) },
};
const RAGE_ADD = new Color3(0.32, 0.03, 0.02);
const RAGE_EYES = new Color3(1, 0.22, 0.12);

export function variantKey(v: VariantSpec): string {
  return `${v.tint ? v.tint.toHexString() : "-"}|${v.status}|${v.rage ? 1 : 0}`;
}

export const PLAIN_VARIANT: VariantSpec = { tint: null, status: "none", rage: false };

export class MaterialVariants {
  private readonly scene: Scene;
  private readonly cache = new Map<Material, Map<string, Material>>();
  private n = 0;

  constructor(scene: Scene) {
    this.scene = scene;
  }

  /** Vật liệu cho lưới có vật liệu gốc src theo spec. Spec trơn thì trả lại chính src. */
  get(src: Material | null, spec: VariantSpec): Material | null {
    if (!src) return null;
    const key = variantKey(spec);
    if (key === "-|none|0") return src;
    let byKey = this.cache.get(src);
    if (!byKey) this.cache.set(src, (byKey = new Map()));
    let m = byKey.get(key);
    if (!m) {
      m = this.make(src, spec);
      byKey.set(key, m);
    }
    return m;
  }

  private make(src: Material, spec: VariantSpec): Material {
    if (src instanceof MultiMaterial) {
      const multi = new MultiMaterial(`${src.name}_v${this.n++}`, this.scene);
      multi.subMaterials = src.subMaterials.map((sm) => this.get(sm, spec));
      return multi;
    }
    if (!(src instanceof StandardMaterial)) return src;
    const m = new StandardMaterial(`${src.name}_v${this.n++}`, this.scene);
    m.diffuseTexture = src.diffuseTexture;
    m.emissiveTexture = src.emissiveTexture;
    m.bumpTexture = src.bumpTexture;
    m.invertNormalMapX = src.invertNormalMapX;
    m.invertNormalMapY = src.invertNormalMapY;
    m.backFaceCulling = src.backFaceCulling;
    m.specularColor = src.specularColor.clone();
    m.specularPower = src.specularPower;
    m.disableLighting = src.disableLighting;
    m.diffuseColor = src.diffuseColor.clone();
    m.emissiveColor = src.emissiveColor.clone();
    m.alpha = src.alpha;
    if (src.disableLighting) {
      // Mắt phát sáng: cuồng nộ thì đỏ rực, trạng thái xấu giữ nguyên.
      if (spec.rage) m.emissiveColor = RAGE_EYES.clone();
    } else {
      new ToonPlugin(m);
      if (spec.tint) m.diffuseColor.multiplyToRef(spec.tint, m.diffuseColor);
      if (spec.status !== "none") {
        const s = STATUS_LOOK[spec.status];
        m.diffuseColor.multiplyToRef(s.mul, m.diffuseColor);
        m.emissiveColor.addInPlace(s.add);
      }
      if (spec.rage) m.emissiveColor.addInPlace(RAGE_ADD);
    }
    m.freeze();
    return m;
  }
}
