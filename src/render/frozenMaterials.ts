// Vật liệu đã đóng băng (freeze) không tự biên dịch lại khi số đèn trong scene đổi. Thêm hoặc bỏ đèn lửa
// trại thì mở băng mọi vật liệu đang đóng, đánh dấu cần dựng lại phần đèn, vài khung sau đóng băng lại.
import { Material } from "@babylonjs/core/Materials/material";
import type { Scene } from "@babylonjs/core/scene";

export class FrozenMaterialRefresher {
  private readonly scene: Scene;
  private pending: Material[] = [];
  private framesLeft = 0;

  constructor(scene: Scene) {
    this.scene = scene;
  }

  /** Gọi ngay sau khi thêm hoặc hủy đèn. */
  refresh(): void {
    for (const m of this.scene.materials) {
      if (!m.isFrozen) continue;
      m.unfreeze();
      m.markAsDirty(Material.LightDirtyFlag);
      if (!this.pending.includes(m)) this.pending.push(m);
    }
    this.framesLeft = 4;
  }

  /** Gọi mỗi khung sau khi vẽ. */
  tick(): void {
    if (this.framesLeft <= 0 || --this.framesLeft > 0) return;
    for (const m of this.pending) if (this.scene.materials.includes(m)) m.freeze();
    this.pending = [];
  }
}
