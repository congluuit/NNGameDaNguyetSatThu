// Ba mức đổ bóng, đổi được lúc chạy:
//   "high": bóng thật theo dáng nhân vật và quái (shadow map từ đèn hướng), đẹp nhưng nặng hơn.
//   "disc": đĩa tối tròn dưới chân, rất nhẹ, hợp điện thoại tầm trung.
//   "off":  không bóng.
import type { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import "@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Markers } from "./markers";

export type ShadowMode = "high" | "disc" | "off";

export const DEFAULT_SHADOW: ShadowMode = "disc";
const STORAGE_KEY = "nst.shadow";
/** Cỡ shadow map. 2048 đủ nét cho sân 36 m, điện thoại yếu thì nên dùng mức "disc". */
const MAP_SIZE = 2048;

export function parseShadowMode(v: string | null | undefined): ShadowMode | null {
  return v === "high" || v === "disc" || v === "off" ? v : null;
}

/** Mức bóng người chơi đã chọn lần trước (nếu có). */
export function storedShadowMode(): ShadowMode | null {
  try {
    return parseShadowMode(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

export class ShadowManager {
  private readonly sun: DirectionalLight;
  private readonly receivers: Mesh[];
  private readonly markers: Markers;
  private readonly casters = new Set<AbstractMesh>();
  private generator: ShadowGenerator | null = null;
  private mode: ShadowMode = "off";

  constructor(sun: DirectionalLight, receivers: Mesh[], markers: Markers, initial: ShadowMode, extent: number) {
    this.sun = sun;
    this.receivers = receivers;
    this.markers = markers;
    // Đèn hướng cần một vị trí để dựng khung chiếu bóng: lùi ngược hướng chiếu, cao trên sân.
    sun.position.copyFrom(sun.direction).normalize().scaleInPlace(-45);
    // Khung chiếu cố định phủ cả sân. Không để Babylon tự đo theo hộp bao của lưới đổ bóng, vì hộp bao
    // của lưới có xương không đi theo animation nên khung tự đo bị hụt.
    sun.autoUpdateExtends = false;
    sun.autoCalcShadowZBounds = false;
    this.setExtent(extent);
    this.markers.setShadowDiscs(false);
    this.setMode(initial, false);
  }

  /**
   * Đổi nửa cạnh khung chiếu bóng (mét), gọi khi sân đổi cỡ. Khung phủ cả sân, quanh gốc tọa độ.
   */
  setExtent(extent: number): void {
    const sun = this.sun;
    sun.orthoLeft = -extent;
    sun.orthoRight = extent;
    sun.orthoBottom = -extent;
    sun.orthoTop = extent;
    // Khoảng sâu lấy đối xứng quanh đèn: đo thực tế thì Babylon đặt gốc khung chiếu lệch so với
    // position của đèn hướng, lấy một phía dương thì mặt sàn rơi ra ngoài khung.
    const depth = 45 + extent * 2;
    sun.shadowMinZ = -depth;
    sun.shadowMaxZ = depth;
    sun.forceProjectionMatrixCompute();
  }

  getMode(): ShadowMode {
    return this.mode;
  }

  setMode(mode: ShadowMode, remember = true): void {
    if (remember) {
      try {
        localStorage.setItem(STORAGE_KEY, mode);
      } catch {
        // Không lưu được (chế độ riêng tư) thì thôi.
      }
    }
    if (mode === this.mode) return;
    this.mode = mode;
    this.markers.setShadowDiscs(mode === "disc");
    if (mode === "high") this.enableMap();
    else this.disableMap();
  }

  /** Đăng ký lưới đổ bóng (thân nhân vật, quái). Lưới bị hủy thì Babylon tự gỡ khỏi shadow map. */
  addCaster(mesh: AbstractMesh): void {
    this.casters.add(mesh);
    this.generator?.addShadowCaster(mesh, false);
  }

  /** Thêm mặt nhận bóng (mặt đất trại lửa). Bật nhận bóng ngay nếu đang ở mức "high". */
  addReceiver(mesh: Mesh): void {
    if (!this.receivers.includes(mesh)) this.receivers.push(mesh);
    if (this.generator) this.setReceiver(mesh, true);
  }

  removeReceiver(mesh: Mesh): void {
    const i = this.receivers.indexOf(mesh);
    if (i >= 0) this.receivers.splice(i, 1);
  }

  dispose(): void {
    this.disableMap();
    this.casters.clear();
  }

  private enableMap(): void {
    if (this.generator) return;
    const g = new ShadowGenerator(MAP_SIZE, this.sun);
    g.usePercentageCloserFiltering = true;
    g.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
    g.bias = 0.0004;
    g.normalBias = 0.02;
    // 0 là bóng đen đặc, 1 là không thấy. Để hơi trong cho hợp nền tối.
    g.darkness = 0.18;
    for (const m of this.casters) {
      if (m.isDisposed()) this.casters.delete(m);
      else g.addShadowCaster(m, false);
    }
    this.generator = g;
    this.setReceivers(true);
  }

  private disableMap(): void {
    if (!this.generator) return;
    this.setReceivers(false);
    this.generator.dispose();
    this.generator = null;
  }

  private setReceivers(on: boolean): void {
    for (const r of this.receivers) this.setReceiver(r, on);
  }

  private setReceiver(r: Mesh, on: boolean): void {
    r.receiveShadows = on;
    const mat = r.material;
    if (!mat) return;
    // Vật liệu sàn có thể đang đóng băng, phải mở ra để biên dịch lại shader có phần nhận bóng.
    if (mat.isFrozen) mat.unfreeze();
    mat.markAsDirty(1 | 2 | 16);
  }
}
