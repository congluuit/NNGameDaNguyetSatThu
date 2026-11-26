import { describe, expect, it } from "vitest";
import type { HeroLook } from "../data/gearLook";
import { DEFAULT_HERO } from "../data/heroes";
import { STAGE_1_1 } from "../data/stages";
import { setupRun, worldOptionsForStage } from "../sim/core/scenario";
import { restoreWorld, snapshotWorld } from "../sim/core/snapshot";
import { World } from "../sim/core/world";
import { applyDelta, cloneSnapshot, diffSnapshot } from "./delta";

/** Ngoại hình theo trang bị đi từ chỗ dựng lượt chơi tới máy khách co-op qua snapshot và delta. */
describe("ngoại hình theo trang bị qua lượt chơi và mạng", () => {
  const hostLook: HeroLook = { weapon: { id: "bloodFangs", rarity: "legend", level: 30 }, charm: { id: "moonShard", rarity: "rare", level: 4 } };
  const guestLook: HeroLook = { armor: { id: "tideCoat", rarity: "epic", level: 9 } };

  function makeWorld(): World {
    const w = new World(worldOptionsForStage(STAGE_1_1, 7));
    setupRun(w, STAGE_1_1, [
      { playerId: 0, heroId: DEFAULT_HERO, look: hostLook },
      { playerId: 1, heroId: DEFAULT_HERO, look: guestLook },
    ]);
    return w;
  }

  it("mỗi người chơi mang đúng đồ của mình, bản chép riêng", () => {
    const w = makeWorld();
    expect(w.getPlayerEntity(0)!.look).toEqual(hostLook);
    expect(w.getPlayerEntity(1)!.look).toEqual(guestLook);
    expect(w.getPlayerEntity(0)!.look).not.toBe(hostLook);
  });

  it("snapshot khôi phục được, delta không gửi lại khi đồ không đổi", () => {
    const w = makeWorld();
    const a = snapshotWorld(w);
    const restored = restoreWorld(JSON.parse(JSON.stringify(a)), worldOptionsForStage(STAGE_1_1, 7));
    expect(restored.getPlayerEntity(1)!.look).toEqual(guestLook);
    w.step(new Map());
    const b = snapshotWorld(w);
    const d = diffSnapshot(cloneSnapshot(a), b);
    for (const [, fields] of d.upd ?? []) expect(fields).not.toHaveProperty("look");
    const applied = applyDelta(cloneSnapshot(a), d);
    expect(applied.entities.find((e) => e.kind === "player" && e.playerId === 0)).toMatchObject({ look: hostLook });
  });

  it("đổi đồ (ở trại) đi theo delta", () => {
    const w = makeWorld();
    const a = snapshotWorld(w);
    const p = w.getPlayerEntity(0)!;
    p.look = { ...p.look, helm: { id: "boneMask", rarity: "fine", level: 2 } };
    const d = diffSnapshot(cloneSnapshot(a), snapshotWorld(w));
    const upd = (d.upd ?? []).find(([id]) => id === p.id);
    expect(upd?.[1]).toHaveProperty("look");
    expect(applyDelta(cloneSnapshot(a), d).entities.find((e) => e.id === p.id)).toMatchObject({ look: p.look });
  });
});
