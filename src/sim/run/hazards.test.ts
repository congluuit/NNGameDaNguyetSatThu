import { describe, expect, it } from "vitest";
import { getTrait, STAGE_1_1 } from "../../data/stages";
import { secondsToTicks } from "../core/constants";
import { addEnemy, addPlayer, makeRunWorld, makeWorld, ofType, run } from "../testkit";
import { addHazard, clearHazards } from "./hazards";
import type { HazardSpawn } from "./hazards";

function spec(over: Partial<HazardSpawn> = {}): HazardSpawn {
  return {
    kind: "slam",
    hits: "heroes",
    sourceId: 0,
    x: 0,
    z: 0,
    radius: 1.5,
    delayTicks: 30,
    damage: 20,
    knockback: 4,
    hitstop: 0.06,
    stagger: 0,
    weight: 1,
    moveId: "slam",
    ...over,
  };
}

describe("bẫy", () => {
  it("báo trước rồi nổ đúng tick T + delayTicks, trúng người chơi trong vòng", () => {
    const w = makeWorld(1);
    const p = addPlayer(w, 0, 0);
    const t0 = w.tick;
    const id = addHazard(w, spec({ x: 1, z: 0 }));
    const warn = ofType(w.drainEvents(), "hazard");
    expect(warn).toEqual([expect.objectContaining({ hazardId: id, phase: "warn", ticks: 30, tick: t0, hits: "heroes" })]);
    expect(w.hazards).toHaveLength(1);

    let ev = run(w, 29);
    expect(ofType(ev, "hazard")).toHaveLength(0);
    expect(p.hp).toBe(p.maxHp);

    ev = run(w, 1);
    const strike = ofType(ev, "hazard");
    expect(strike).toEqual([expect.objectContaining({ hazardId: id, phase: "strike", ticks: 0, tick: t0 + 30 })]);
    const hits = ofType(ev, "hit");
    expect(hits).toEqual([expect.objectContaining({ targetId: p.id, moveId: "slam", sourceId: 0 })]);
    expect(p.hp).toBeLessThan(p.maxHp);
    expect(w.hazards).toHaveLength(0);
  });

  it("trượt khi người chơi ở ngoài bán kính, không đụng đội khác", () => {
    const w = makeWorld(2);
    const p = addPlayer(w, 0, 0);
    const e = addEnemy(w, "swarm", 0.5, 0);
    const hpE = e.hp;
    addHazard(w, spec({ x: 5, z: 0, radius: 1, delayTicks: 5 }));
    addHazard(w, spec({ x: 0, z: 0, radius: 1, delayTicks: 5, hits: "heroes" }));
    w.cheats.godMode = true;
    const ev = run(w, 5);
    expect(ofType(ev, "hazard").filter((h) => h.phase === "strike")).toHaveLength(2);
    // godMode chặn sát thương người chơi; quái đứng trong vòng của bẫy "heroes" không bị gì.
    expect(ofType(ev, "hit")).toHaveLength(0);
    expect(e.hp).toBe(hpE);
    expect(p.hp).toBe(p.maxHp);
  });

  it("bẫy đánh quái: trúng theo thứ tự id, tính người chơi nguồn để cộng combo", () => {
    const w = makeWorld(3);
    const p = addPlayer(w, -6, 0);
    const a = addEnemy(w, "swarm", 0.4, 0);
    const b = addEnemy(w, "swarm", -0.4, 0.3);
    const far = addEnemy(w, "swarm", 4, 0);
    addHazard(w, spec({ hits: "monsters", sourceId: p.id, radius: 1, delayTicks: 3, damage: 10, moveId: "afterimage", kind: "afterimage" }));
    const ev = run(w, 3);
    const hits = ofType(ev, "hit");
    expect(hits.map((h) => h.targetId)).toEqual([a.id, b.id]);
    expect(hits.every((h) => h.moveId === "afterimage" && h.sourceId === p.id)).toBe(true);
    expect(far.hp).toBe(far.maxHp);
    expect(p.combo).toBe(2);
  });

  it("bẫy đặt trong lúc chạy bước (run) cũng nổ đúng T + delay", () => {
    const w = makeRunWorld(5);
    w.director.paused = true;
    const trait = getTrait("blackRoots")!.hazard!;
    const iv = secondsToTicks(trait.intervalSec);
    const delay = secondsToTicks(trait.delaySec);
    const ev = run(w, iv + delay);
    const hz = ofType(ev, "hazard");
    expect(hz.map((h) => h.phase)).toEqual(["warn", "strike"]);
    expect(hz[0]!.kind).toBe("root");
    expect(hz[1]!.tick - hz[0]!.tick).toBe(delay);
    // Người chơi đứng yên nên trúng rễ.
    const p = w.getPlayerEntity(0)!;
    expect(ofType(ev, "hit")).toEqual([expect.objectContaining({ targetId: p.id, moveId: "root" })]);
    expect(w.run.state.stats.damageTaken).toBeGreaterThan(0);
  });

  it("clearHazards gỡ hết, không phát sự kiện", () => {
    const w = makeWorld(4);
    addHazard(w, spec());
    addHazard(w, spec());
    w.drainEvents();
    clearHazards(w);
    expect(w.hazards).toHaveLength(0);
    expect(run(w, 40)).toHaveLength(0);
  });

  it("id bẫy tăng dần", () => {
    const w = makeWorld(6);
    const a = addHazard(w, spec());
    const b = addHazard(w, spec());
    expect(b).toBe(a + 1);
    expect(w.nextHazardId).toBe(b + 1);
  });

  it("stage 1-1 có trait bẫy", () => {
    expect(STAGE_1_1.traits.some((t) => getTrait(t)?.hazard)).toBe(true);
  });
});
