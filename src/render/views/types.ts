import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Entity } from "../../sim/core/entity";

/** Phần hiển thị của một thực thể. EntityViews đặt vị trí, hướng của root; view lo phần còn lại. */
export interface EntityView {
  readonly root: TransformNode;
  /** Gọi mỗi khung khi thực thể còn trong sim. alpha là hệ số nội suy, dt là giây thật. */
  update(e: Entity, alpha: number, dt: number): void;
  /** Chớp trắng khi trúng đòn. */
  flash(): void;
  /** Thực thể đã bị hủy vì chết: bắt đầu diễn xác (clip chết hoặc tan biến). */
  beginCorpse(): void;
  /** Cập nhật xác, trả false khi đã diễn xong (lúc đó EntityViews gọi dispose). */
  updateCorpse(dt: number): boolean;
  dispose(): void;
}

/** Thời gian giữ xác quái, giây. */
export const CORPSE_SECONDS = 0.85;

/** Thời gian chớp trắng, giây. */
export const FLASH_SECONDS = 0.08;
