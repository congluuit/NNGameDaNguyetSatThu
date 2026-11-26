import { describe, expect, it } from "vitest";
import { SANDBOX_ARENA } from "../../data/arenas";
import { DEFAULT_HERO, getHeroStats } from "../../data/heroes";
import { circlesOverlap, separateCircles } from "./collision";
import { SIM_DT } from "./constants";
import type { SimEvent } from "./events";
import { SimEventBus } from "./events";
import { FixedStepClock } from "./fixedStep";
import { Button, sanitizeCommand } from "./input";
import { Rng } from "./rng";
import { worldOptionsFor } from "./scenario";
import { SpatialGrid } from "./spatialGrid";
import { World } from "./world";

const opts = worldOptionsFor(SANDBOX_ARENA, 1);

describe("FixedStepClock", () => {
  it("cộng dồn thời gian và trả số bước đúng", () => {
    const c = new FixedStepClock(1 / 60, 5);
    expect(c.advance(1 / 120)).toBe(0);
    expect(c.alpha).toBeCloseTo(0.5, 5);
    expect(c.advance(1 / 120)).toBe(1);
    expect(c.advance(3 / 60 + 1e-9)).toBe(3);
  });

  it("giới hạn số bước bù mỗi khung và ghi lại thời gian bỏ", () => {
    const c = new FixedStepClock(1 / 60, 5, 0.25);
    expect(c.advance(0.2)).toBe(5);
    expect(c.alpha).toBeLessThan(1);
    expect(c.droppedSeconds).toBeGreaterThan(0);
    expect(c.advance(10)).toBe(5);
  });

  it("bỏ qua giá trị âm và NaN", () => {
    const c = new FixedStepClock();
    expect(c.advance(-1)).toBe(0);
    expect(c.advance(Number.NaN)).toBe(0);
  });
});

describe("Rng", () => {
  it("cùng seed cùng chuỗi, khôi phục trạng thái được", () => {
    const a = new Rng(42);
    const b = new Rng(42);
    for (let i = 0; i < 100; i++) expect(a.nextU32()).toBe(b.nextU32());
    const saved = a.getState();
    const x = a.next();
    a.setState(saved);
    expect(a.next()).toBe(x);
  });

  it("next nằm trong [0, 1) và int trong khoảng", () => {
    const r = new Rng(7);
    for (let i = 0; i < 1000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      const n = r.int(3, 6);
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThan(6);
    }
  });
});

describe("sanitizeCommand", () => {
  it("kẹp move, chuẩn hóa aim, bỏ NaN và bit lạ", () => {
    const c = sanitizeCommand({ moveX: 3, moveZ: 4, aimX: 0, aimZ: -5, buttons: 0xffff });
    expect(Math.hypot(c.moveX, c.moveZ)).toBeCloseTo(1, 6);
    expect(c.aimZ).toBeCloseTo(-1, 6);
    expect(c.buttons).toBe(0b111111);
    const n = sanitizeCommand({ moveX: Number.NaN, moveZ: 0.5, aimX: Infinity, aimZ: 0, buttons: 0 });
    expect(n.moveX).toBe(0);
    expect(n.moveZ).toBe(0.5);
    expect(n.aimX).toBe(0);
  });
});

describe("va chạm và lưới không gian", () => {
  it("tách hai hình tròn theo khối lượng", () => {
    const a = { x: 0, z: 0, radius: 1, mass: 1 };
    const b = { x: 1, z: 0, radius: 1, mass: 3 };
    expect(circlesOverlap(a, b)).toBe(true);
    separateCircles(a, b);
    expect(b.x - a.x).toBeCloseTo(2, 6);
    expect(-a.x).toBeCloseTo(0.75, 6);
    expect(circlesOverlap(a, b)).toBe(false);
  });

  it("trùng tâm vẫn tách được", () => {
    const a = { x: 2, z: 2, radius: 0.5, mass: 1 };
    const b = { x: 2, z: 2, radius: 0.5, mass: 1 };
    separateCircles(a, b);
    expect(b.x - a.x).toBeCloseTo(1, 6);
  });

  it("lưới trả đủ ứng viên kể cả thực thể to nằm ở ô xa", () => {
    const g = new SpatialGrid(2);
    g.insert(1, 0.5, 0.5, 0.3);
    g.insert(2, 9, 9, 0.3);
    g.insert(3, 5, 0, 3.5);
    const out: number[] = [];
    g.queryCircle(0, 0, 1, out);
    expect(out).toContain(1);
    expect(out).toContain(3);
    expect(out).not.toContain(2);
  });
});

describe("World", () => {
  it("id tăng dần và phát spawn, despawn", () => {
    const w = new World(opts);
    const p = w.spawnPlayer(0, DEFAULT_HERO, 0, 0);
    const e = w.spawnEnemy("dummy", 5, 5);
    expect(e.id).toBe(p.id + 1);
    w.despawn(e.id);
    const events = w.drainEvents();
    expect(events.map((x) => x.type)).toEqual(["spawn", "spawn", "despawn"]);
    expect(w.drainEvents()).toEqual([]);
    expect(w.getEntity(e.id)).toBeUndefined();
  });

  it("người chơi đi theo lệnh với tốc độ trong data", () => {
    const w = new World(opts);
    const p = w.spawnPlayer(0, DEFAULT_HERO, 0, 0);
    const cmds = new Map([[0, { moveX: 1, moveZ: 0, aimX: 0, aimZ: 0, buttons: 0 }]]);
    for (let i = 0; i < 60; i++) w.step(cmds);
    expect(p.x).toBeCloseTo(getHeroStats(DEFAULT_HERO).moveSpeed, 4);
    expect(p.fx).toBe(1);
    expect(p.prevX).toBeCloseTo(p.x - p.moveSpeed * SIM_DT, 6);
  });

  it("quay theo hướng ngắm khi bấm đánh, nhớ nút bước trước", () => {
    const w = new World(opts);
    const p = w.spawnPlayer(0, DEFAULT_HERO, 0, 0);
    w.step(new Map([[0, { moveX: 1, moveZ: 0, aimX: 0, aimZ: -1, buttons: Button.Attack }]]));
    expect(p.fz).toBe(-1);
    expect(p.buttons).toBe(Button.Attack);
    w.step(new Map([[0, { moveX: 1, moveZ: 0, aimX: 0, aimZ: -1, buttons: 0 }]]));
    expect(p.prevButtons).toBe(Button.Attack);
    // Đang ra đòn thì giữ hướng đòn, đòn xong mới quay theo hướng chạy.
    expect(p.action).toBe("attack");
    expect(p.fz).toBe(-1);
    for (let i = 0; i < 60; i++) w.step(new Map([[0, { moveX: 1, moveZ: 0, aimX: 0, aimZ: -1, buttons: 0 }]]));
    expect(p.action).toBe("none");
    expect(p.fx).toBe(1);
  });

  it("thân không đi xuyên quái và không ra khỏi sân", () => {
    const w = new World(opts);
    const p = w.spawnPlayer(0, DEFAULT_HERO, 0, 0);
    const e = w.spawnEnemy("dummy", 3, 0);
    const right = new Map([[0, { moveX: 1, moveZ: 0, aimX: 0, aimZ: 0, buttons: 0 }]]);
    for (let i = 0; i < 30; i++) w.step(right);
    const dist = Math.hypot(e.x - p.x, e.z - p.z);
    expect(dist).toBeGreaterThanOrEqual(p.radius + e.radius - 1e-6);
    for (let i = 0; i < 600; i++) w.step(right);
    expect(p.x).toBeLessThanOrEqual(SANDBOX_ARENA.halfSize - p.radius + 1e-9);
  });

  it("đạn hết ttl thì biến mất với lý do expired", () => {
    const w = new World(opts);
    const pr = w.spawnProjectile({
      ownerId: 0, team: "heroes", x: 0, z: 0, vx: 1, vz: 0, radius: 0.2, ttlTicks: 3,
    });
    w.drainEvents();
    w.step();
    w.step();
    expect(w.getEntity(pr.id)).toBeDefined();
    w.step();
    expect(w.getEntity(pr.id)).toBeUndefined();
    expect(w.drainEvents()).toEqual([{ type: "despawn", tick: 3, id: pr.id, reason: "expired" }]);
  });
});

describe("SimEventBus", () => {
  it("gửi đúng loại và hủy đăng ký được", () => {
    const bus = new SimEventBus();
    const spawns: number[] = [];
    const all: SimEvent["type"][] = [];
    const off = bus.on("spawn", (e) => spawns.push(e.id));
    bus.onAny((e) => all.push(e.type));
    bus.dispatch([
      { type: "spawn", tick: 0, id: 1, kind: "enemy", x: 0, z: 0 },
      { type: "despawn", tick: 0, id: 1, reason: "removed" },
    ]);
    off();
    bus.dispatch([{ type: "spawn", tick: 1, id: 2, kind: "enemy", x: 0, z: 0 }]);
    expect(spawns).toEqual([1]);
    expect(all).toEqual(["spawn", "despawn", "spawn"]);
  });
});
