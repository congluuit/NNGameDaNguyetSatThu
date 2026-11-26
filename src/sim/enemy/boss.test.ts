import { describe, expect, it } from "vitest";
import { getEnemyStats } from "../../data/enemies";
import type { BossSpecial } from "../../data/enemies";
import type { InputCommand } from "../core/input";
import { secondsToTicks } from "../core/constants";
import type { EnemyEntity, ProjectileEntity } from "../core/entity";
import type { SimEvent } from "../core/events";
import { snapshotWorld } from "../core/snapshot";
import type { World } from "../core/world";
import { addEnemy, addPlayer, botCommand, findNonFinite, frame, makeWorld, ofType, run } from "../testkit";
import { countMinions, setBossScriptStep } from "./boss";

const BOSS = getEnemyStats("boss");
const TUNE = BOSS.boss!;
const atk = (id: string) => BOSS.attacks[id]!;
/*
 * Phase 4: số liệu đòn đặc biệt chuyển từ khối boss (TUNE.slamRain, TUNE.summon, TUNE.thornRing) sang trường
 * special của từng đòn. Test chỉ đổi chỗ đọc số, kỳ vọng giữ nguyên.
 */
function special<T extends BossSpecial["type"]>(id: string, type: T): BossSpecial & { type: T } {
  const sp = atk(id).special;
  if (!sp || sp.type !== type) throw new Error(`Đòn ${id} không có special ${type}`);
  return sp as BossSpecial & { type: T };
}
const RAIN = special("slamRain", "hazardRain");
const SUMMON = special("summon", "summon");
const THORN = special("thornRing", "ring");

/** Chạy từng bước tới khi cond đúng (tối đa max bước), trả về mọi sự kiện. */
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

/**
 * Chạy tới lúc bước kế tiếp boss sẽ chọn đòn: đang tự do và nghỉ còn tối đa 1 tick
 * (cùng tick nghỉ về 0 là boss chọn đòn luôn, nên không bao giờ thấy chase với nghỉ bằng 0).
 */
function waitForPick(w: World, b: EnemyEntity): void {
  runUntil(w, () => b.state === "chase" && b.attackCd <= 1 && b.hitstopTicks === 0, 60 * 30);
  expect(b.state === "chase" && b.attackCd <= 1).toBe(true);
}

/** Đặt khe kịch bản ngay trước lượt chọn đòn, chạy một bước, trả về đòn boss vừa chọn. */
function nextPick(w: World, b: EnemyEntity, step: number): string | undefined {
  waitForPick(w, b);
  setBossScriptStep(b, step);
  const ev = run(w, 1);
  return ofType(ev, "telegraph").find((t) => t.id === b.id)?.attackId;
}

/** Xóa mọi quái không phải boss. */
function clearMinions(w: World): void {
  for (const e of Array.from(w.entities())) {
    if (e.kind === "enemy" && e.archetype !== "boss") w.despawn(e.id);
  }
}

function swingOf(ev: SimEvent[], id: number, moveId: string) {
  return ofType(ev, "swing").filter((s) => s.id === id && s.moveId === moveId);
}

describe("boss Mộc Ma", () => {
  it("mọi đòn đều có vạch báo trước đúng thời gian windup", () => {
    const w = makeWorld(2);
    w.cheats.godMode = true;
    addPlayer(w);
    const b = addEnemy(w, "boss", 0, 3, 0, -1);
    const ev = run(w, 60 * 30);
    const swings = ofType(ev, "swing").filter((s) => s.id === b.id);
    const teles = ofType(ev, "telegraph").filter((t) => t.id === b.id);
    expect(swings.length).toBeGreaterThan(5);
    for (const s of swings) {
      const t = teles.find((x) => x.attackId === s.moveId && x.tick === s.tick - secondsToTicks(atk(s.moveId).windup));
      expect(t, `vạch báo cho ${s.moveId} tại tick ${s.tick}`).toBeDefined();
    }
    const used = new Set(swings.map((s) => s.moveId));
    for (const id of ["sweep", "slamRain", "summon", "rootLine"]) expect(used).toContain(id);
    // Mưa đập đất phát vạch báo của từng bẫy (hazard warn) ngay lúc vào strike.
    const rain = swingOf(ev, b.id, "slamRain")[0]!;
    const warns = ofType(ev, "hazard").filter((h) => h.phase === "warn" && h.tick === rain.tick);
    expect(warns.length).toBe(RAIN.delays1.length);
    expect(warns.map((h) => h.ticks)).toEqual(RAIN.delays1.map((d) => secondsToTicks(d)));
    expect(warns.every((h) => h.kind === "slam" && h.hits === "heroes" && h.radius === RAIN.radius)).toBe(true);
  });

  it("sweep trúng người đứng gần", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    const b = addEnemy(w, "boss", 0, 3, 0, -1);
    const ev = runUntil(w, (e) => ofType(e, "hit").some((h) => h.sourceId === b.id), 120);
    const tele = ofType(ev, "telegraph")[0]!;
    expect(tele).toMatchObject({ id: b.id, attackId: "sweep", attached: true });
    const hit = ofType(ev, "hit").find((h) => h.sourceId === b.id)!;
    expect(hit).toMatchObject({ targetId: p.id, moveId: "sweep", weight: 2, damage: atk("sweep").damage });
    expect(hit.tick - tele.tick).toBe(secondsToTicks(atk("sweep").windup));
  });

  it("sweep trượt người đã lùi ra trong lúc gồng", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    const b = addEnemy(w, "boss", 0, 3, 0, -1);
    const first = run(w, 1);
    expect(ofType(first, "telegraph")[0]?.attackId).toBe("sweep");
    const back = frame({ moveZ: -1 });
    const ev = run(w, secondsToTicks(atk("sweep").windup + atk("sweep").strike) + 2, back);
    expect(swingOf(ev, b.id, "sweep").length).toBe(1);
    expect(ofType(ev, "hit").some((h) => h.targetId === p.id)).toBe(false);
    expect(p.hp).toBe(p.maxHp);
  });

  it("chuyển giai đoạn đúng một lần ở 50% máu: phát bossPhase, cắt đòn, giáp đầy, gầm và đẩy lùi", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    w.cheats.godMode = true;
    const b = addEnemy(w, "boss", 0, 3, 0, -1);
    run(w, 30);
    expect(b.bossPhase).toBe(1);
    // Trên mốc một chút thì chưa chuyển.
    b.hp = Math.floor(b.maxHp * TUNE.phase2HpRatio) + 1;
    expect(ofType(run(w, 5), "bossPhase").length).toBe(0);

    b.hp = Math.floor(b.maxHp * TUNE.phase2HpRatio);
    b.armor = 0;
    w.cheats.godMode = false;
    const ev = run(w, 1);
    expect(ofType(ev, "bossPhase")).toEqual([{ type: "bossPhase", tick: w.tick, id: b.id, phase: 2 }]);
    expect(b.bossPhase).toBe(2);
    expect(b.state).toBe("windup");
    expect(b.attackId).toBe(TUNE.roarAttack);
    expect(b.armor).toBe(b.maxArmor);
    expect(ofType(ev, "telegraph").find((t) => t.id === b.id)?.attackId).toBe("roar");
    const warn = ofType(ev, "hazard").find((h) => h.phase === "warn")!;
    expect(warn).toMatchObject({ radius: TUNE.roarBlast.radius, ticks: secondsToTicks(TUNE.roarBlast.delay), hits: "heroes" });

    // Gầm đi qua đủ ba pha, tổng chừng 1.4 giây, vụ nổ đẩy người chơi ra.
    const roar = atk("roar");
    const roarTicks = secondsToTicks(roar.windup) + secondsToTicks(roar.strike) + secondsToTicks(roar.recover);
    const states: string[] = [];
    const ev2: SimEvent[] = [];
    for (let i = 0; i < roarTicks + 1; i++) {
      w.step();
      ev2.push(...w.drainEvents());
      if (states[states.length - 1] !== b.state) states.push(b.state);
    }
    expect(states.slice(0, 3)).toEqual(["windup", "strike", "recover"]);
    expect(b.attackId === "roar").toBe(false);
    const blast = ofType(ev2, "hit").find((h) => h.moveId === "roar");
    expect(blast?.targetId).toBe(p.id);

    // Máu tụt tiếp không chuyển lần nữa.
    w.cheats.godMode = true;
    b.hp = Math.floor(b.maxHp * 0.1);
    expect(ofType(run(w, 60 * 8), "bossPhase").length).toBe(0);
    expect(b.bossPhase).toBe(2);
  });

  it("giai đoạn 2: chạy nhanh hơn, bắn vòng gai hai loạt lệch nửa bước và xông thẳng", () => {
    const w = makeWorld();
    w.cheats.godMode = true;
    addPlayer(w);
    const b = addEnemy(w, "boss", 0, 5, 0, -1);
    b.bossPhase = 2;
    const thorns: { tick: number; pr: ProjectileEntity }[] = [];
    let chargeTele = null as SimEvent | null;
    let maxStrikeSpeed = 0;
    for (let i = 0; i < 60 * 12; i++) {
      w.step();
      for (const e of w.drainEvents()) {
        if (e.type === "spawn" && e.kind === "projectile") {
          const pr = w.getEntity(e.id) as ProjectileEntity;
          if (pr.projType === THORN.projectile && pr.ownerId === b.id) thorns.push({ tick: e.tick, pr });
        }
        if (e.type === "telegraph" && e.attackId === "charge") chargeTele = e;
      }
      if (b.attackId === "charge" && b.state === "strike") maxStrikeSpeed = Math.max(maxStrikeSpeed, Math.hypot(b.vx, b.vz));
      if (b.state === "chase") expect(b.moveSpeed).toBeCloseTo(BOSS.moveSpeed * TUNE.phase2.speedMul, 9);
    }
    const n = THORN.count1;
    expect(thorns.length).toBeGreaterThanOrEqual(2 * n);
    const t0 = thorns[0]!.tick;
    const v1 = thorns.filter((t) => t.tick === t0);
    const v2 = thorns.filter((t) => t.tick === t0 + secondsToTicks(atk("thornRing").strike));
    expect(v1.length).toBe(n);
    expect(v2.length).toBe(n);
    // Tỏa đều: tổng các hướng gần 0. Loạt hai lệch nửa bước góc so với loạt một.
    const sum = v1.reduce((a, t) => [a[0]! + t.pr.fx, a[1]! + t.pr.fz], [0, 0]);
    expect(Math.hypot(sum[0]!, sum[1]!)).toBeLessThan(1e-9);
    const a = v1[0]!.pr;
    const c = v2[0]!.pr;
    const half = Math.cos(Math.PI / n);
    expect(a.fx * c.fx + a.fz * c.fz).toBeCloseTo(half, 6);

    expect(chargeTele).toMatchObject({ type: "telegraph", shape: { kind: "rect", length: 11, width: 3.2 } });
    expect(maxStrikeSpeed).toBeCloseTo(atk("charge").lungeSpeed, 6);
  });

  it("gọi quái tôn trọng giới hạn 8 và thời gian nghỉ riêng", () => {
    const w = makeWorld(5);
    w.cheats.godMode = true;
    addPlayer(w);
    const b = addEnemy(w, "boss", 0, 3, 0, -1);
    const summonStep = TUNE.script1.indexOf("summon");
    expect(summonStep).toBeGreaterThanOrEqual(0);

    // Không có quái nào: gọi đủ 4 con quanh boss.
    setBossScriptStep(b, summonStep);
    let ev = runUntil(w, (e) => swingOf(e, b.id, "summon").length > 0, 120);
    const spawned = ofType(ev, "spawn").filter((s) => s.kind === "enemy" && s.id !== b.id);
    expect(spawned.length).toBe(SUMMON.count);
    for (const s of spawned) {
      const d = Math.hypot(s.x - b.x, s.z - b.z);
      expect(d).toBeGreaterThanOrEqual(SUMMON.distMin - 1e-9);
      expect(d).toBeLessThanOrEqual(SUMMON.distMax + 1e-9);
      expect((w.getEntity(s.id) as EnemyEntity).archetype).toBe(SUMMON.archetype);
    }

    // Còn trong thời gian nghỉ: khe gọi quái rơi về đòn khác.
    clearMinions(w);
    const fallback = nextPick(w, b, summonStep);
    expect(fallback).toBeDefined();
    expect(fallback).not.toBe("summon");

    // Hết nghỉ, có sẵn 6 con: chỉ gọi thêm cho đủ 8. Kịch bản có thể tự vòng lại khe gọi quái trong lúc
    // chờ (tùy cooldown từng đòn), nên dọn sạch quái ngay trước khi đặt 6 con.
    run(w, secondsToTicks(SUMMON.cooldown));
    waitForPick(w, b);
    clearMinions(w);
    for (let i = 0; i < 6; i++) addEnemy(w, "swarm", -15 + i * 6, -15);
    expect(nextPick(w, b, summonStep)).toBe("summon");
    let maxMinions = 0;
    let summons = 0;
    for (let i = 0; i < 60 * 20; i++) {
      w.step();
      summons += swingOf(w.drainEvents(), b.id, "summon").length;
      maxMinions = Math.max(maxMinions, countMinions(w));
    }
    expect(summons).toBe(1);
    expect(maxMinions).toBe(SUMMON.cap);
  });

  it("đã có 8 quái thường thì không gọi thêm", () => {
    const w = makeWorld(6);
    w.cheats.godMode = true;
    addPlayer(w);
    const b = addEnemy(w, "boss", 0, 3, 0, -1);
    for (let i = 0; i < 8; i++) addEnemy(w, "swarm", -15 + i * 4, -15);
    setBossScriptStep(b, TUNE.script1.indexOf("summon"));
    const ev = run(w, 60 * 20);
    expect(swingOf(ev, b.id, "summon").length).toBe(0);
    expect(countMinions(w)).toBe(8);
  });

  it("tất định theo seed, không có số NaN, cả trận qua được giai đoạn 2", () => {
    const play = (seed: number) => {
      const w = makeWorld(seed);
      w.cheats.godMode = true;
      addPlayer(w, 0, -8);
      const b = addEnemy(w, "boss", 0, 9, 0, -1);
      b.hp = Math.round(b.maxHp * 0.6);
      const cmd: InputCommand = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, buttons: 0 };
      const f = new Map([[0, cmd]]);
      const log: string[] = [];
      for (let t = 0; t < 60 * 60; t++) {
        botCommand(w, cmd);
        w.step(f);
        for (const e of w.drainEvents()) log.push(JSON.stringify(e));
        for (const e of w.entities()) {
          const bad = findNonFinite(e);
          if (bad) throw new Error(`tick ${w.tick}: thực thể ${e.id} có ${bad} không hữu hạn`);
        }
      }
      return { log, snap: JSON.stringify(snapshotWorld(w)), phase: b.bossPhase, w };
    };
    const a = play(11);
    const b = play(11);
    expect(a.log).toEqual(b.log);
    expect(a.snap).toBe(b.snap);
    expect(a.log.some((l) => l.includes('"type":"bossPhase"'))).toBe(true);
    const used = new Set(a.log.filter((l) => l.includes('"type":"telegraph"')).map((l) => JSON.parse(l).attackId as string));
    for (const id of ["thornRing", "charge"]) expect(used).toContain(id);
    const c = play(12);
    expect(c.log).not.toEqual(a.log);
  });
});
