import { describe, expect, it } from "vitest";
import { ENEMIES, getEnemyStats } from "../../data/enemies";
import type { BossSpecial, EnemyStats } from "../../data/enemies";
import { PROJECTILES } from "../../data/moves";
import { SPAWN_COST, STAGE_1_1 } from "../../data/stages";
import type { StageConfig } from "../../data/stages";
import { hitEnemy, hitSpec } from "../combat/damage";
import { secondsToTicks } from "../core/constants";
import type { EnemyEntity, ProjectileEntity } from "../core/entity";
import type { InputCommand } from "../core/input";
import type { SimEvent } from "../core/events";
import { snapshotWorld } from "../core/snapshot";
import type { World } from "../core/world";
import {
  addEnemy,
  addPlayer,
  botCommand,
  findNonFinite,
  frame,
  makeRunWorld,
  makeWorld,
  ofType,
  run,
  runBotCommand,
} from "../testkit";
import { setBossScriptStep } from "./boss";
import { setEnemyState } from "./enemyState";

/*
 * Phase 4: quái mới khai bằng dữ liệu (đạn xòe, bẫy theo đòn, nhảy vồ, tự hủy, dịch chuyển, khiên trước mặt,
 * nổ khi chết), boss tổng quát (boss2, boss3), killsBy.
 */

const NEW_NORMAL = [
  "spore", "crawler", "shardling", "leaper", "golem", "geomancer", "drowned", "harpooner", "shieldGuard", "bloater", "tidecaller",
];
const NEW_ELITE = ["elite2", "elite3"];
const NEW_BOSS = ["boss2", "boss3"];

function runUntil(w: World, cond: (ev: SimEvent[]) => boolean, max: number, f = frame()): SimEvent[] {
  const out: SimEvent[] = [];
  for (let i = 0; i < max; i++) {
    w.step(f);
    const ev = w.drainEvents();
    out.push(...ev);
    if (cond(ev)) break;
  }
  return out;
}

function atkOf(arch: string, id: string) {
  return getEnemyStats(arch).attacks[id]!;
}

function special<T extends BossSpecial["type"]>(arch: string, id: string, type: T): BossSpecial & { type: T } {
  const sp = atkOf(arch, id).special;
  if (!sp || sp.type !== type) throw new Error(`${arch}.${id} không có special ${type}`);
  return sp as BossSpecial & { type: T };
}

function projectilesOf(w: World, ev: SimEvent[], owner: number, type: string): { tick: number; pr: ProjectileEntity }[] {
  const out: { tick: number; pr: ProjectileEntity }[] = [];
  for (const e of ev) {
    if (e.type !== "spawn" || e.kind !== "projectile") continue;
    const pr = w.getEntity(e.id) as ProjectileEntity | undefined;
    if (pr && pr.ownerId === owner && pr.projType === type) out.push({ tick: e.tick, pr });
  }
  return out;
}

const dot = (a: ProjectileEntity, b: ProjectileEntity) => a.fx * b.fx + a.fz * b.fz;

describe("dữ liệu quái Phase 4", () => {
  it("đủ khóa archetype, khóa đòn của boss và tinh anh, đạn và giá ngân sách", () => {
    for (const id of [...NEW_NORMAL, ...NEW_ELITE, ...NEW_BOSS]) expect(id in ENEMIES, id).toBe(true);
    for (const id of NEW_NORMAL) expect(SPAWN_COST[id], id).toBeDefined();
    for (const id of ["shard", "harpoon", "knife", "tideOrb"]) expect(PROJECTILES[id], id).toBeDefined();
    const keys = (a: string) => Object.keys(getEnemyStats(a).attacks).sort();
    expect(keys("boss2")).toEqual(["dashStrike", "knifeFan", "roar", "shadowRain", "shadowStep", "slash", "summon"]);
    expect(keys("boss3")).toEqual(["bellRing", "charge", "quakeRain", "roar", "summon", "sweep", "tideLine"]);
    expect(keys("elite2")).toEqual(["leapSlam", "shardFan", "sweep"]);
    expect(keys("elite3")).toEqual(["sweep", "thrust", "tideSlam"]);
    // Mọi khóa đạn, khóa quái được gọi ra đều có thật.
    for (const [arch, s] of Object.entries(ENEMIES as Record<string, EnemyStats>)) {
      for (const [id, a] of Object.entries(s.attacks)) {
        if (a.projectile) expect(PROJECTILES[a.projectile], `${arch}.${id}`).toBeDefined();
        const sp = a.special;
        if (sp && (sp.type === "ring" || sp.type === "fan")) expect(PROJECTILES[sp.projectile]).toBeDefined();
        if (sp && sp.type === "summon") {
          expect(() => getEnemyStats(sp.archetype)).not.toThrow();
          expect(() => getEnemyStats(sp.extraArchetype2)).not.toThrow();
        }
      }
      if (s.boss) {
        for (const k of [...s.boss.script1, ...s.boss.script2, ...s.boss.autoPick, s.boss.roarAttack]) {
          if (k !== "auto") expect(s.attacks[k], `${arch} kịch bản ${k}`).toBeDefined();
        }
      }
    }
  });
});

describe("đòn khai bằng dữ liệu", () => {
  it("đạn xòe: shardling bắn 3 mảnh chia đều trong cung 30 độ quanh hướng nhìn", () => {
    const w = makeWorld();
    w.cheats.godMode = true;
    addPlayer(w);
    const e = addEnemy(w, "shardling", 0, 8, 0, -1);
    const ev = runUntil(w, (x) => projectilesOf(w, x, e.id, "shard").length > 0, 120);
    const shots = projectilesOf(w, ev, e.id, "shard");
    expect(shots.length).toBe(3);
    expect(new Set(shots.map((s) => s.tick)).size).toBe(1);
    const tele = ofType(ev, "telegraph").find((t) => t.id === e.id)!;
    expect(shots[0]!.tick - tele.tick).toBe(secondsToTicks(atkOf("shardling", "shot").windup));
    const [a, b, c] = shots.map((s) => s.pr) as [ProjectileEntity, ProjectileEntity, ProjectileEntity];
    // Viên giữa theo hướng nhìn, hai viên ngoài lệch 15 độ hai bên, đối xứng.
    expect(b.fx * e.fx + b.fz * e.fz).toBeCloseTo(1, 9);
    expect(dot(a, b)).toBeCloseTo(Math.cos(Math.PI / 12), 9);
    expect(dot(c, b)).toBeCloseTo(Math.cos(Math.PI / 12), 9);
    expect(dot(a, c)).toBeCloseTo(Math.cos(Math.PI / 6), 9);
  });

  it("bẫy tại chỗ và tự hủy: spore gồng, nổ vòng spore, chết không tính là bị giết", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    const e = addEnemy(w, "spore", 0, 1.5, 0, -1);
    const burst = atkOf("spore", "burst");
    const ev = runUntil(w, (x) => ofType(x, "despawn").some((d) => d.id === e.id), 200);
    const tele = ofType(ev, "telegraph").find((t) => t.id === e.id)!;
    expect(tele).toMatchObject({ attackId: "burst", shape: { kind: "circle", radius: 2.6 }, attached: true });
    const warn = ofType(ev, "hazard").find((h) => h.phase === "warn")!;
    expect(warn).toMatchObject({ kind: "spore", radius: 2.6, hits: "heroes" });
    expect(warn.tick - tele.tick).toBe(secondsToTicks(burst.windup));
    const death = ofType(ev, "death").find((d) => d.id === e.id)!;
    expect(death.killerId).toBeNull();
    expect(death.tick - warn.tick).toBe(secondsToTicks(burst.strike));
    expect(ofType(ev, "despawn").find((d) => d.id === e.id)?.reason).toBe("killed");
    // Vụ nổ trúng người đứng gần.
    run(w, 10);
    expect(p.hp).toBe(p.maxHp - burst.hazard!.damage);
    expect(w.run.state.stats.kills).toBe(0);
    expect(w.run.state.stats.killsBy).toEqual({});
  });

  it("bẫy tại mục tiêu, nhiều bẫy: geomancer chốt chỗ người chơi lúc hết track, các bẫy sau lệch ngẫu nhiên", () => {
    const w = makeWorld(3);
    w.cheats.godMode = true;
    const p = addPlayer(w);
    const e = addEnemy(w, "geomancer", 0, 8, 0, -1);
    const spikes = atkOf("geomancer", "spikes");
    const h = spikes.hazard!;
    const first = run(w, 1);
    expect(ofType(first, "telegraph")[0]).toMatchObject({ id: e.id, attackId: "spikes" });
    // Đứng yên tới lúc chốt, sau đó chạy ngang.
    run(w, secondsToTicks(spikes.windup * spikes.track));
    const ev = runUntil(w, (x) => ofType(x, "hazard").length > 0, 120, frame({ moveX: 1 }));
    const warns = ofType(ev, "hazard").filter((x) => x.phase === "warn");
    expect(warns.length).toBe(h.count);
    expect(warns[0]!.x).toBeCloseTo(0, 9);
    expect(warns[0]!.z).toBeCloseTo(0, 9);
    expect(p.x).toBeGreaterThan(1);
    for (const x of warns.slice(1)) {
      const d = Math.hypot(x.x - warns[0]!.x, x.z - warns[0]!.z);
      expect(d).toBeGreaterThanOrEqual(h.offsetMin! - 1e-9);
      expect(d).toBeLessThanOrEqual(h.offsetMax! + 1e-9);
    }
    expect(warns.every((x) => x.kind === "crystal" && x.ticks === secondsToTicks(h.delay))).toBe(true);
  });

  it("hàng bẫy: tidecaller đặt 4 cột nước từ thân chạy về phía mục tiêu, nổ lệch nhau", () => {
    const w = makeWorld();
    w.cheats.godMode = true;
    addPlayer(w);
    const e = addEnemy(w, "tidecaller", 0, 9, 0, -1);
    const h = atkOf("tidecaller", "tide").hazard!;
    const ev = runUntil(w, (x) => ofType(x, "hazard").length > 0, 200);
    const warns = ofType(ev, "hazard").filter((x) => x.phase === "warn");
    expect(warns.length).toBe(4);
    warns.forEach((x, i) => {
      expect(x.kind).toBe("tide");
      expect(x.x).toBeCloseTo(e.x, 6);
      expect(x.z).toBeCloseTo(e.z - h.line!.step * (i + 1), 6);
      expect(x.ticks).toBe(secondsToTicks(h.delay + i * h.line!.stepDelay));
    });
    // Sóng chạy: nổ lần lượt từ gần quái ra xa.
    const strikes = ofType(run(w, 120), "hazard").filter((x) => x.phase === "strike");
    expect(strikes.map((x) => x.hazardId)).toEqual(warns.map((x) => x.hazardId));
    expect(strikes[0]!.tick).toBeLessThan(strikes[3]!.tick);
  });

  it("nhảy vồ: vạch báo đặt tại điểm rơi, bay tới đó rồi gây sát thương lúc chạm đất", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    const e = addEnemy(w, "leaper", 0, 6, 0, -1);
    const pounce = atkOf("leaper", "pounce");
    const ev = runUntil(w, (x) => ofType(x, "hit").some((h) => h.sourceId === e.id), 200);
    const tele = ofType(ev, "telegraph").find((t) => t.id === e.id)!;
    expect(tele).toMatchObject({ attackId: "pounce", x: 0, z: 0, attached: false });
    expect(tele.ticks).toBe(secondsToTicks(pounce.windup) + secondsToTicks(pounce.strike));
    const swing = ofType(ev, "swing").find((s) => s.id === e.id)!;
    expect(swing.tick - tele.tick).toBe(tele.ticks);
    expect(Math.hypot(swing.x, swing.z)).toBeLessThan(1.5);
    const hit = ofType(ev, "hit").find((h) => h.sourceId === e.id)!;
    expect(hit).toMatchObject({ targetId: p.id, moveId: "pounce", tick: swing.tick, weight: 2 });
  });

  it("nhảy vồ: rời vòng báo trong lúc gồng thì không trúng", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    const e = addEnemy(w, "leaper", 0, 6, 0, -1);
    run(w, 1);
    const ev = run(w, 100, frame({ moveX: 1 }));
    expect(ofType(ev, "swing").some((s) => s.id === e.id)).toBe(true);
    expect(ofType(ev, "hit").some((h) => h.sourceId === e.id)).toBe(false);
    expect(p.hp).toBe(p.maxHp);
  });

  it("dịch chuyển: boss2 shadowStep hiện ra sau lưng mục tiêu rồi mới phát vạch báo", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    p.fx = p.prevFx = 0;
    p.fz = p.prevFz = 1;
    const b = addEnemy(w, "boss2", 0, 10, 0, -1);
    setBossScriptStep(b, getEnemyStats("boss2").boss!.script1.indexOf("shadowStep"));
    const ev = run(w, 1);
    const blink = ofType(ev, "blink")[0]!;
    expect(blink).toMatchObject({ id: b.id, fromX: 0, fromZ: 10, toX: 0 });
    expect(blink.toZ).toBeCloseTo(-2.2, 9);
    const tele = ofType(ev, "telegraph")[0]!;
    expect(tele).toMatchObject({ attackId: "shadowStep", x: 0 });
    expect(tele.z).toBeCloseTo(-2.2, 9);
    expect(b.fz).toBeCloseTo(1, 9);
    const after = runUntil(w, (x) => ofType(x, "hit").length > 0, 120);
    expect(ofType(after, "hit")[0]).toMatchObject({ sourceId: b.id, targetId: p.id, moveId: "shadowStep" });
  });

  it("lặp chuỗi: boss2 giai đoạn 2 lao 3 lần liên tiếp, mỗi lần có vạch báo riêng", () => {
    const w = makeWorld();
    w.cheats.godMode = true;
    addPlayer(w);
    const b = addEnemy(w, "boss2", 0, 8, 0, -1);
    b.bossPhase = 2;
    setBossScriptStep(b, getEnemyStats("boss2").boss!.script2.indexOf("dashStrike"));
    const ev = run(w, 60 * 5);
    const teles = ofType(ev, "telegraph").filter((t) => t.id === b.id).map((t) => t.attackId);
    expect(teles.slice(0, 4)).toEqual(["dashStrike", "dashStrike", "dashStrike", "knifeFan"]);
    const swings = ofType(ev, "swing").filter((s) => s.id === b.id && s.moveId === "dashStrike");
    expect(swings.length).toBe(3);
  });

  it("quạt dao: boss2 giai đoạn 1 phi 5 dao một loạt, giai đoạn 2 phi 7 dao hai loạt", () => {
    const fan = special("boss2", "knifeFan", "fan");
    for (const phase of [1, 2]) {
      const w = makeWorld();
      w.cheats.godMode = true;
      addPlayer(w);
      const b = addEnemy(w, "boss2", 0, 8, 0, -1);
      b.bossPhase = phase;
      setBossScriptStep(b, getEnemyStats("boss2").boss![phase === 2 ? "script2" : "script1"].indexOf("knifeFan"));
      // Giai đoạn 2 kịch bản có dashStrike trước knifeFan nên đặt thẳng khe knifeFan.
      const ev = run(w, 90);
      const knives = projectilesOf(w, ev, b.id, "knife");
      const n = phase === 2 ? fan.count2 : fan.count1;
      const volleys = phase === 2 ? fan.volleys2 : fan.volleys1;
      expect(knives.length).toBe(n * volleys);
      const ticks = [...new Set(knives.map((k) => k.tick))];
      expect(ticks.length).toBe(volleys);
      if (volleys === 2) expect(ticks[1]! - ticks[0]!).toBe(secondsToTicks(atkOf("boss2", "knifeFan").strike));
      // Viên ngoài cùng hai bên lệch nửa cung xòe.
      const first = knives.filter((k) => k.tick === ticks[0]).map((k) => k.pr);
      expect(dot(first[0]!, first[n - 1]!)).toBeCloseTo(Math.cos((fan.spreadDeg * Math.PI) / 180), 9);
    }
  });
});

describe("khiên trước mặt và nổ khi chết", () => {
  function strike(w: World, t: EnemyEntity, ox: number, oz: number, dmg = 100) {
    hitSpec.moveId = "test";
    hitSpec.damage = dmg;
    hitSpec.knockback = 5;
    hitSpec.stagger = 0;
    hitSpec.hitstop = 0;
    hitSpec.weight = 1;
    hitSpec.gauge = 0;
    hitSpec.markBonus = 0;
    hitSpec.dirX = 0;
    hitSpec.dirZ = 0;
    hitEnemy(w, undefined, 0, ox, oz, t, hitSpec);
    return ofType(w.drainEvents(), "hit").find((h) => h.targetId === t.id)!;
  }

  it("shieldGuard: đòn trước mặt ăn 20% và báo armored, đòn sau lưng ăn đủ, đang choáng thì khiên vô dụng", () => {
    const w = makeWorld();
    const g = addEnemy(w, "shieldGuard", 0, 0, 0, -1);
    w.drainEvents();
    const front = strike(w, g, 0, -3);
    expect(front).toMatchObject({ damage: 20, armored: true, backstab: false, dirX: 0, dirZ: 0 });
    expect(g.hp).toBe(g.maxHp - 20);
    // Chéo 60 độ vẫn trong cung 140 độ.
    expect(strike(w, g, 3 * Math.sin(Math.PI / 3), -3 * Math.cos(Math.PI / 3)).armored).toBe(true);
    g.hp = g.maxHp;
    const back = strike(w, g, 0, 3);
    expect(back.armored).toBe(false);
    expect(back.backstab).toBe(true);
    expect(back.damage).toBeGreaterThan(100);
    g.hp = g.maxHp;
    setEnemyState(g, "stagger");
    g.stateDuration = 60;
    const stunned = strike(w, g, 0, -3);
    expect(stunned).toMatchObject({ damage: 100, armored: false });
  });

  it("elite3: còn giáp thì khiên giảm trước rồi giáp đỡ, vỡ giáp thì khiên hết tác dụng", () => {
    const w = makeWorld();
    const c = addEnemy(w, "elite3", 0, 0, 0, -1);
    w.drainEvents();
    const guarded = strike(w, c, 0, -3);
    expect(guarded).toMatchObject({ damage: 40, armored: true });
    c.armor = 0;
    c.armorRegenTicks = 600;
    const broken = strike(w, c, 0, -3);
    expect(broken).toMatchObject({ damage: 100, armored: false });
  });

  it("bloater bị giết thì đặt bẫy nổ nhỏ tại chỗ, killsBy cộng và snapshot mang theo", () => {
    const w = makeWorld();
    const p = addPlayer(w, 5, 3.5);
    const e = addEnemy(w, "bloater", 5, 5, 0, -1);
    w.drainEvents();
    strike(w, e, 5, 3, 10_000);
    const burst = getEnemyStats("bloater").deathBurst!;
    const ev = w.drainEvents();
    void ev;
    expect(w.hazards.length).toBe(1);
    expect(w.hazards[0]).toMatchObject({ kind: "bloat", radius: burst.radius, x: 5, z: 5, hits: "heroes" });
    expect(w.run.state.stats.killsBy).toEqual({ bloater: 1 });
    const evs = run(w, secondsToTicks(burst.delay) + 1);
    expect(ofType(evs, "hit").find((h) => h.targetId === p.id)?.moveId).toBe("deathBurst");
    const snap = snapshotWorld(w);
    expect(snap.run.stats.killsBy).toEqual({ bloater: 1 });
    expect(snap.run.stats.killsBy).not.toBe(w.run.state.stats.killsBy);
  });

  it("bloater tự nổ thì không nổ lần hai và không tính killsBy", () => {
    const w = makeWorld();
    w.cheats.godMode = true;
    addPlayer(w);
    const e = addEnemy(w, "bloater", 0, 2, 0, -1);
    const ev = runUntil(w, (x) => ofType(x, "despawn").some((d) => d.id === e.id), 300);
    const warns = ofType(ev, "hazard").filter((h) => h.phase === "warn");
    expect(warns.length).toBe(1);
    expect(warns[0]!.radius).toBe(atkOf("bloater", "burst").hazard!.radius);
    expect(w.run.state.stats.killsBy).toEqual({});
  });
});

/** Mọi swing của quái có vạch báo cùng khóa đòn đúng windup trước đó (không áp cho nhảy vồ, swing lúc chạm đất). */
function expectTelegraphs(ev: SimEvent[], id: number, arch: string): void {
  const teles = ofType(ev, "telegraph").filter((t) => t.id === id);
  for (const s of ofType(ev, "swing").filter((x) => x.id === id)) {
    const a = atkOf(arch, s.moveId);
    if (a.leap) continue;
    const t = teles.find((x) => x.attackId === s.moveId && x.tick === s.tick - secondsToTicks(a.windup));
    expect(t, `${arch}: vạch báo cho ${s.moveId} tại tick ${s.tick}`).toBeDefined();
  }
}

describe("boss mới chạy đủ kịch bản và chuyển giai đoạn", () => {
  for (const arch of NEW_BOSS) {
    it(`${arch}: đủ đòn hai giai đoạn, gầm chuyển giai đoạn, mọi đòn có vạch báo`, () => {
      const tune = getEnemyStats(arch).boss!;
      const w = makeWorld(4);
      w.cheats.godMode = true;
      addPlayer(w);
      const b = addEnemy(w, arch, 0, 6, 0, -1);
      const ev1 = run(w, 60 * 45);
      expect(b.bossPhase).toBe(1);
      expectTelegraphs(ev1, b.id, arch);
      const used1 = new Set(ofType(ev1, "swing").filter((s) => s.id === b.id).map((s) => s.moveId));
      for (const k of tune.script1) if (k !== "auto") expect(used1, `${arch} giai đoạn 1 thiếu ${k}`).toContain(k);
      expect(used1).toContain(tune.autoPick[0]);

      // Chuyển giai đoạn.
      for (const e of Array.from(w.entities())) if (e.kind === "enemy" && e.id !== b.id) w.despawn(e.id);
      b.hp = Math.floor(b.maxHp * tune.phase2HpRatio);
      const evp = run(w, 1);
      expect(ofType(evp, "bossPhase")).toEqual([{ type: "bossPhase", tick: w.tick, id: b.id, phase: 2 }]);
      expect(b.attackId).toBe(tune.roarAttack);
      expect(b.armor).toBe(b.maxArmor);
      expect(ofType(evp, "hazard")[0]).toMatchObject({ kind: tune.roarBlast.kind, radius: tune.roarBlast.radius });

      const ev2 = run(w, 60 * 50);
      expectTelegraphs([...evp, ...ev2], b.id, arch);
      const used2 = new Set(ofType(ev2, "swing").filter((s) => s.id === b.id).map((s) => s.moveId));
      for (const k of tune.script2) if (k !== "auto") expect(used2, `${arch} giai đoạn 2 thiếu ${k}`).toContain(k);
      expect(ofType(ev2, "bossPhase").length).toBe(0);
      for (const e of w.entities()) {
        const bad = findNonFinite(e);
        if (bad) throw new Error(`${arch}: ${e.id} có ${bad} không hữu hạn`);
      }
    }, 30_000);
  }

  it("boss3: hàng 6 cột nước, giai đoạn 2 rung chuông hai vòng 14 cầu lệch nửa bước", () => {
    const w = makeWorld();
    w.cheats.godMode = true;
    addPlayer(w);
    const b = addEnemy(w, "boss3", 0, 10, 0, -1);
    const tune = getEnemyStats("boss3").boss!;
    setBossScriptStep(b, tune.script1.indexOf("tideLine"));
    const ev = runUntil(w, (x) => ofType(x, "hazard").length > 0, 200);
    const warns = ofType(ev, "hazard").filter((h) => h.phase === "warn");
    expect(warns.length).toBe(6);
    expect(warns.every((h) => h.kind === "tide")).toBe(true);
    for (let i = 1; i < 6; i++) {
      expect(Math.hypot(warns[i]!.x - warns[i - 1]!.x, warns[i]!.z - warns[i - 1]!.z)).toBeCloseTo(2.2, 6);
    }

    const w2 = makeWorld();
    w2.cheats.godMode = true;
    addPlayer(w2);
    const b2 = addEnemy(w2, "boss3", 0, 8, 0, -1);
    b2.bossPhase = 2;
    setBossScriptStep(b2, tune.script2.indexOf("bellRing"));
    const ev2 = run(w2, 120);
    const orbs = projectilesOf(w2, ev2, b2.id, "tideOrb");
    const ring = special("boss3", "bellRing", "ring");
    expect(orbs.length).toBe(ring.count2 * 2);
    const ticks = [...new Set(orbs.map((o) => o.tick))];
    expect(ticks.length).toBe(2);
    const v1 = orbs.filter((o) => o.tick === ticks[0]).map((o) => o.pr);
    const v2 = orbs.filter((o) => o.tick === ticks[1]).map((o) => o.pr);
    expect(dot(v1[0]!, v2[0]!)).toBeCloseTo(Math.cos(Math.PI / ring.count2), 6);
  });

  it("boss3: khiên trước mặt, phải đánh sau lưng", () => {
    const w = makeWorld();
    const b = addEnemy(w, "boss3", 0, 0, 0, -1);
    b.armor = 0;
    b.armorRegenTicks = 0;
    b.maxArmor = 0;
    hitSpec.moveId = "test";
    hitSpec.damage = 100;
    hitSpec.knockback = 0;
    hitSpec.stagger = 0;
    hitSpec.hitstop = 0;
    hitSpec.weight = 1;
    hitSpec.gauge = 0;
    hitSpec.markBonus = 0;
    hitSpec.dirX = 0;
    hitSpec.dirZ = 0;
    w.drainEvents();
    hitEnemy(w, undefined, 0, 0, -4, b, hitSpec);
    expect(ofType(w.drainEvents(), "hit")[0]).toMatchObject({ damage: 35, armored: true });
  });
});

describe("lượt chơi Phase 4", () => {
  const BOSS2_STAGE: StageConfig = {
    ...STAGE_1_1,
    id: "test-boss2",
    traits: [],
    rooms: [{ kind: "boss", halfSize: 18, waves: 1, budget: 0, pool: {}, fixed: [{ archetype: "boss2", count: 1 }] }],
  };

  it("phòng boss dùng boss2: nhận boss theo ai, bot hạ được, runEnd mang killsBy", () => {
    const w = makeRunWorld(77, BOSS2_STAGE);
    w.cheats.godMode = true;
    w.cheats.noCooldown = true;
    w.drainEvents();
    const cmd: InputCommand = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, buttons: 0 };
    const f = new Map([[0, cmd]]);
    let bossSeen = 0;
    let end: SimEvent | undefined;
    for (let t = 0; t < 60 * 60 * 6 && !end; t++) {
      runBotCommand(w, cmd);
      w.step(f);
      const s = w.run.state;
      if (s.bossId !== 0 && bossSeen === 0) {
        bossSeen = s.bossId;
        const b = w.getEntity(s.bossId) as EnemyEntity;
        expect(b.archetype).toBe("boss2");
        expect(b.z).toBeCloseTo(18 * getEnemyStats("boss2").boss!.spawnZRatio, 9);
      }
      end = w.drainEvents().find((e) => e.type === "runEnd");
    }
    expect(bossSeen).not.toBe(0);
    expect(end).toMatchObject({ type: "runEnd", victory: true });
    if (end?.type !== "runEnd") return;
    expect(end.stats.killsBy.boss2).toBe(1);
    expect(end.stats.killsBy).not.toBe(w.run.state.stats.killsBy);
    expect(w.run.state.phase).toBe("victory");
  }, 120_000);

  it("phòng thường đủ loại quái mới: tất định theo seed, không NaN, đòn nào trúng người chơi cũng có vạch báo trước", () => {
    const play = (seed: number) => {
      const w = makeWorld(seed);
      w.cheats.godMode = false;
      const p = addPlayer(w, 0, -6);
      const spots: [string, number, number][] = [
        ["spore", -8, 6], ["crawler", -6, 8], ["crawler", -5, 8], ["shardling", 0, 12], ["leaper", 6, 6],
        ["golem", 8, 2], ["geomancer", -10, -2], ["drowned", 4, 9], ["harpooner", 10, 10], ["shieldGuard", -3, 4],
        ["bloater", 3, 3], ["tidecaller", -12, 10], ["elite2", 12, -6], ["elite3", -12, -8],
      ];
      for (const [a, x, z] of spots) addEnemy(w, a, x, z, 0, -1);
      const cmd: InputCommand = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, buttons: 0 };
      const f = new Map([[0, cmd]]);
      const log: string[] = [];
      const all: SimEvent[] = [];
      for (let t = 0; t < 60 * 40; t++) {
        // Giữ người chơi sống để thấy đủ đòn, vẫn nhận sự kiện hit thật.
        if (p.hp < p.maxHp * 0.5) p.hp = p.maxHp;
        botCommand(w, cmd);
        w.step(f);
        for (const e of w.drainEvents()) {
          log.push(JSON.stringify(e));
          all.push(e);
        }
        for (const e of w.entities()) {
          const bad = findNonFinite(e);
          if (bad) throw new Error(`tick ${w.tick}: thực thể ${e.id} có ${bad} không hữu hạn`);
        }
      }
      return { log, all, snap: JSON.stringify(snapshotWorld(w)), w, p };
    };
    const a = play(21);
    const b = play(21);
    expect(a.log).toEqual(b.log);
    expect(a.snap).toBe(b.snap);
    expect(play(22).log).not.toEqual(a.log);

    // Đòn quái trúng người chơi: nguồn phải có vạch báo trước đó (bẫy nổ khi chết dùng chính vòng báo của bẫy).
    const firstTele = new Map<number, number>();
    for (const e of a.all) if (e.type === "telegraph" && !firstTele.has(e.id)) firstTele.set(e.id, e.tick);
    const hits = ofType(a.all, "hit").filter((h) => h.targetId === a.p.id);
    expect(hits.length).toBeGreaterThan(5);
    for (const h of hits) {
      if (h.moveId === "deathBurst") continue;
      const t = firstTele.get(h.sourceId);
      expect(t, `hit ${h.moveId} từ ${h.sourceId} tick ${h.tick}`).toBeDefined();
      expect(t!).toBeLessThan(h.tick);
    }
    const used = new Set(ofType(a.all, "telegraph").map((t) => t.attackId));
    for (const k of ["burst", "bite", "shot", "pounce", "spikes", "throw", "tide"]) expect(used, k).toContain(k);
    expect(a.w.run.state.stats.killsBy).toBeDefined();
  }, 60_000);
});
