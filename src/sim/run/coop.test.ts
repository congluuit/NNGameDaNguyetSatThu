import { describe, expect, it } from "vitest";
import { COOP } from "../../data/coop";
import { hitPlayer } from "../combat/damage";
import { restoreWorld, snapshotWorld } from "../core/snapshot";
import { worldOptionsForStage } from "../core/scenario";
import { STAGE_1_1 } from "../../data/stages";
import type { World } from "../core/world";
import { makeRunWorld, ofType, run } from "../testkit";
import { reviveFullTicks } from "./revive";

/** Hạ gục người chơi pid bằng một đòn lớn. */
function down(w: World, pid: number): void {
  const p = w.getPlayerEntity(pid)!;
  p.invulnTicks = 0;
  hitPlayer(w, 0, p.x, p.z + 1, p, 99999, 0, 0, 2, "test");
  expect(p.action).toBe("dead");
}

/** Đặt người chơi pid tại (x, z). */
function place(w: World, pid: number, x: number, z: number): void {
  const p = w.getPlayerEntity(pid)!;
  p.x = p.prevX = x;
  p.z = p.prevZ = z;
}

describe("co-op: hồi sinh đồng đội", () => {
  it("đứng cạnh đủ reviveSec thì đồng đội đứng dậy với reviveHpPct máu, phát revive", () => {
    const w = makeRunWorld(3, STAGE_1_1, 2);
    w.drainEvents();
    w.director.paused = true;
    down(w, 1);
    place(w, 0, 0, 0);
    place(w, 1, 1, 0);
    const full = reviveFullTicks();
    let ev = run(w, full - 1);
    expect(ofType(ev, "revive")).toHaveLength(0);
    expect(w.getPlayerEntity(1)!.reviveTicks).toBe(full - 1);
    ev = run(w, 1);
    const r = ofType(ev, "revive");
    expect(r).toHaveLength(1);
    const p1 = w.getPlayerEntity(1)!;
    expect(r[0]).toMatchObject({ id: p1.id, playerId: 1, byId: w.getPlayerEntity(0)!.id });
    expect(p1.action).toBe("none");
    expect(p1.hp).toBe(Math.round(p1.maxHp * COOP.reviveHpPct));
    expect(p1.reviveTicks).toBe(0);
    expect(p1.invulnTicks).toBeGreaterThan(0);
  });

  it("đứng xa thì không nạp, rời đi thì tiến độ tụt", () => {
    const w = makeRunWorld(4, STAGE_1_1, 2);
    w.drainEvents();
    w.director.paused = true;
    down(w, 1);
    place(w, 0, 0, 0);
    place(w, 1, COOP.reviveRadius + 1, 0);
    run(w, 30);
    expect(w.getPlayerEntity(1)!.reviveTicks).toBe(0);
    place(w, 1, 1, 0);
    run(w, 40);
    expect(w.getPlayerEntity(1)!.reviveTicks).toBe(40);
    place(w, 1, COOP.reviveRadius + 1, 0);
    run(w, 20);
    expect(w.getPlayerEntity(1)!.reviveTicks).toBeCloseTo(40 - 20 * COOP.reviveDecayRate);
    expect(w.getPlayerEntity(1)!.action).toBe("dead");
  });

  it("ba người: hai người đứng cạnh thì nạp nhanh gấp đôi", () => {
    const w = makeRunWorld(5, STAGE_1_1, 3);
    w.drainEvents();
    w.director.paused = true;
    down(w, 2);
    place(w, 0, -0.8, 0);
    place(w, 1, 0.8, 0);
    place(w, 2, 0, 0);
    run(w, 10);
    expect(w.getPlayerEntity(2)!.reviveTicks).toBe(20);
  });

  it("lượt một người không có hồi sinh, gục là thua", () => {
    const w = makeRunWorld(6, STAGE_1_1, 1);
    w.drainEvents();
    down(w, 0);
    const ev = run(w, 2);
    expect(ofType(ev, "runEnd")[0]).toMatchObject({ victory: false });
  });

  it("gục cả hai thì thua, gục một thì chưa", () => {
    const w = makeRunWorld(7, STAGE_1_1, 2);
    w.drainEvents();
    place(w, 0, -5, 0);
    place(w, 1, 5, 0);
    down(w, 0);
    let ev = run(w, 5);
    expect(ofType(ev, "runEnd")).toHaveLength(0);
    down(w, 1);
    ev = run(w, 2);
    expect(ofType(ev, "runEnd")[0]).toMatchObject({ victory: false });
  });

  it("dọn xong phòng thì người gục tự đứng dậy trước khi chào phần thưởng", () => {
    const w = makeRunWorld(8, STAGE_1_1, 2);
    w.drainEvents();
    place(w, 0, -5, 0);
    place(w, 1, 5, 0);
    down(w, 1);
    w.run.skipRoom();
    const ev = run(w, 1);
    const r = ofType(ev, "revive");
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ playerId: 1, byId: 0 });
    const types = ev.map((e) => e.type);
    expect(types.indexOf("roomClear")).toBeLessThan(types.indexOf("revive"));
    expect(w.getPlayerEntity(1)!.action).toBe("none");
  });

  it("quái trâu hơn theo số người chơi", () => {
    const solo = makeRunWorld(9, STAGE_1_1, 1);
    const duo = makeRunWorld(9, STAGE_1_1, 2);
    const quad = makeRunWorld(9, STAGE_1_1, 4);
    const base = solo.run.state.enemyHpMul;
    expect(duo.run.state.enemyHpMul).toBeCloseTo(base * (1 + COOP.enemyHpPerExtraPlayer));
    expect(quad.run.state.enemyHpMul).toBeCloseTo(base * (1 + 3 * COOP.enemyHpPerExtraPlayer));
    expect(duo.run.state.enemyDamageMul).toBeCloseTo(solo.run.state.enemyDamageMul * (1 + COOP.enemyDamagePerExtraPlayer));
  });

  it("removePlayer hủy thực thể và bỏ khỏi run, lượt vẫn chạy tiếp", () => {
    const w = makeRunWorld(10, STAGE_1_1, 2);
    w.drainEvents();
    const id1 = w.getPlayerEntity(1)!.id;
    w.run.removePlayer(1);
    const ev = w.drainEvents();
    expect(ofType(ev, "despawn")).toEqual([expect.objectContaining({ id: id1, reason: "removed" })]);
    expect(w.getPlayerEntity(1)).toBeUndefined();
    expect(w.run.state.players[1]).toBeUndefined();
    down(w, 0);
    expect(ofType(run(w, 2), "runEnd")[0]).toMatchObject({ victory: false });
  });

  it("snapshot giữ tiến độ hồi sinh, chạy tiếp như nhau", () => {
    const w = makeRunWorld(11, STAGE_1_1, 2);
    w.drainEvents();
    down(w, 1);
    place(w, 0, 0, 0);
    place(w, 1, 1, 0);
    run(w, 50);
    const copy = restoreWorld(snapshotWorld(w), worldOptionsForStage(STAGE_1_1, 11));
    expect(copy.getPlayerEntity(1)!.reviveTicks).toBe(50);
    const a = run(w, reviveFullTicks());
    const b = run(copy, reviveFullTicks());
    expect(ofType(b, "revive")).toEqual(ofType(a, "revive"));
    expect(snapshotWorld(copy)).toEqual(snapshotWorld(w));
  });
});
