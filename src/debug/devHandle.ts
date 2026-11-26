import type { Game } from "../game/game";
import { snapshotWorld } from "../sim/core/snapshot";

declare global {
  interface Window {
    /** Chỉ có ở bản dev. Dùng từ console hoặc trình duyệt tự động để soi trạng thái. */
    __nst?: {
      game: Game;
      snapshot: () => ReturnType<typeof snapshotWorld>;
      stats: () => { tick: number; entities: number; views: number; fps: number; seed: number };
    };
  }
}

export function exposeDevHandle(game: Game): void {
  window.__nst = {
    game,
    snapshot: () => snapshotWorld(game.world),
    stats: () => ({
      tick: game.world.tick,
      entities: game.world.entityCount,
      views: game.renderer.views.size,
      fps: Math.round(game.renderer.engine.getFps()),
      seed: game.seed,
    }),
  };
}
