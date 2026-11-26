import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HEROES } from "../../data/heroes";
import { COMBAT } from "../../data/moves";
import { ORBS, REWARD_TUNING, defaultMods } from "../../data/rewards";
import type { PlayerMods } from "../../data/rewards";
import { secondsToTicks } from "../core/constants";
import type { EnemyEntity, PlayerEntity } from "../core/entity";
import type { InputCommand } from "../core/input";
import { emptyCommand } from "../core/input";
import type { World } from "../core/world";
import { addEnemy, addPlayer, botCommand, makeWorld, ofType, run } from "../testkit";
import { hitEnemy, hitPlayer, hitSpec } from "./damage";
import { applyPoison, applySlow, enemySpeedMul } from "./status";

/*
 * Test các hệ số phần thưởng phía sát thương (damage.ts), trạng thái xấu (status.ts), vòng nguyên tố (orbs.ts)
 * và thống kê lượt chơi. Mỗi test so với mặc định (defaultMods).
 */

const savedCrit = HEROES.daLiem.critChance;
beforeEach(() => {
  HEROES.daLiem.critChance = 0;
});
afterEach(() => {
  HEROES.daLiem.critChance = savedCrit;
});

function withMods(p: PlayerEntity, m: Partial<PlayerMods>): void {
  p.mods = { ...defaultMods(), ...m };
}

function spec(damage: number, gauge = 0): typeof hitSpec {
  Object.assign(hitSpec, {
    moveId: "test",
    damage,
    knockback: 0,
    stagger: 0,
    hitstop: 0,
    weight: 0,
    gauge,
    markBonus: 0,
    dirX: 0,
    dirZ: 0,
  });
  return hitSpec;
}

/** Người chơi ở gốc, bù nhìn ở (0, 5) nhìn về phía người chơi (không đâm lưng). */
function setup(m: Partial<PlayerMods> = {}): { w: World; p: PlayerEntity; e: EnemyEntity } {
  const w = makeWorld();
  const p = addPlayer(w);
  withMods(p, m);
  const e = addEnemy(w, "dummy", 0, 5, 0, -1);
  w.drainEvents();
  return { w, p, e };
}

function hitOnce(m: Partial<PlayerMods>, damage = 20): { dmg: number; w: World; p: PlayerEntity; e: EnemyEntity } {
  const s = setup(m);
  hitEnemy(s.w, s.p, s.p.id, s.p.x, s.p.z, s.e, spec(damage));
  const hit = ofType(s.w.drainEvents(), "hit")[0]!;
  return { dmg: hit.damage, ...s };
}

describe("phần thưởng chỉ số lên sát thương", () => {
  it("damageMul nhân sát thương người chơi gây ra", () => {
    expect(hitOnce({}).dmg).toBe(20);
    expect(hitOnce({ damageMul: 1.5 }).dmg).toBe(30);
  });

  it("critChanceAdd và critMultAdd cộng vào chỉ số chí mạng của hero", () => {
    const base = hitOnce({});
    expect(base.dmg).toBe(20);
    const crit = hitOnce({ critChanceAdd: 1 });
    expect(Math.round(20 * HEROES.daLiem.critMultiplier)).toBe(crit.dmg);
    const big = hitOnce({ critChanceAdd: 1, critMultAdd: 0.4 });
    expect(big.dmg).toBe(Math.round(20 * (HEROES.daLiem.critMultiplier + 0.4)));
  });

  it("markDamageAdd: quái bị đánh dấu nhận thêm sát thương, quái thường thì không", () => {
    const mark = (m: Partial<PlayerMods>, marked: boolean): number => {
      const s = setup(m);
      if (marked) s.e.markTicks = 100;
      hitEnemy(s.w, s.p, s.p.id, 0, 0, s.e, spec(20));
      return ofType(s.w.drainEvents(), "hit")[0]!.damage;
    };
    expect(mark({}, true)).toBe(20);
    expect(mark({ markDamageAdd: 0.5 }, true)).toBe(30);
    expect(mark({ markDamageAdd: 0.5 }, false)).toBe(20);
  });

  it("backstabBonusAdd cộng vào thưởng đâm lưng", () => {
    const back = (m: Partial<PlayerMods>): number => {
      const w = makeWorld();
      const p = addPlayer(w);
      withMods(p, m);
      const e = addEnemy(w, "dummy", 0, 5, 0, 1);
      hitEnemy(w, p, p.id, 0, 0, e, spec(20));
      return ofType(w.drainEvents(), "hit")[0]!.damage;
    };
    expect(back({})).toBe(Math.round(20 * (1 + COMBAT.backstabBonus)));
    expect(back({ backstabBonusAdd: 0.2 })).toBe(Math.round(20 * (1 + COMBAT.backstabBonus + 0.2)));
  });

  it("gaugeGainMul nhân lượng nạp thanh, nhân thêm hệ số trait của phòng", () => {
    const gain = (m: Partial<PlayerMods>, trait = 1): number => {
      const s = setup(m);
      s.w.run.state.gaugeGainMul = trait;
      hitEnemy(s.w, s.p, s.p.id, 0, 0, s.e, spec(1, 2));
      return s.p.gauge;
    };
    expect(gain({})).toBe(2);
    expect(gain({ gaugeGainMul: 1.5 })).toBe(3);
    expect(gain({ gaugeGainMul: 1.5 }, 2)).toBe(6);
  });

  it("damageTakenMul và enemyDamageMul nhân sát thương người chơi nhận, tối thiểu 1", () => {
    const take = (m: Partial<PlayerMods>, dmg: number, room = 1): number => {
      const w = makeWorld();
      const p = addPlayer(w);
      withMods(p, m);
      w.run.state.enemyDamageMul = room;
      hitPlayer(w, 99, 3, 0, p, dmg, 0, 0, 0, "test");
      return p.maxHp - p.hp;
    };
    expect(take({}, 10)).toBe(10);
    expect(take({ damageTakenMul: 0.5 }, 10)).toBe(5);
    expect(take({ damageTakenMul: 0.5 }, 10, 2)).toBe(10);
    expect(take({ damageTakenMul: 0.1 }, 1)).toBe(1);
    expect(take({}, 0)).toBe(0);
  });

  it("healOnKill: giết quái thì hồi máu, không vượt máu tối đa, phát heal", () => {
    const kill = (m: Partial<PlayerMods>, hp: number): { hp: number; heals: number[] } => {
      const s = setup(m);
      s.p.hp = hp;
      s.e.hp = 1;
      hitEnemy(s.w, s.p, s.p.id, 0, 0, s.e, spec(20));
      return { hp: s.p.hp, heals: ofType(s.w.drainEvents(), "heal").map((h) => h.amount) };
    };
    expect(kill({}, 100)).toEqual({ hp: 100, heals: [] });
    expect(kill({ healOnKill: 3 }, 100)).toEqual({ hp: 103, heals: [3] });
    const max = HEROES.daLiem.maxHp;
    expect(kill({ healOnKill: 3 }, max - 1)).toEqual({ hp: max, heals: [1] });
    expect(kill({ healOnKill: 3 }, max)).toEqual({ hp: max, heals: [] });
  });
});

describe("thống kê lượt chơi", () => {
  it("cộng damageDealt, kills, damageTaken, maxCombo", () => {
    const s = setup();
    const st = s.w.run.state.stats;
    hitEnemy(s.w, s.p, s.p.id, 0, 0, s.e, spec(20));
    hitEnemy(s.w, s.p, s.p.id, 0, 0, s.e, spec(15));
    expect(st.damageDealt).toBe(35);
    expect(st.maxCombo).toBe(2);
    s.e.hp = 1;
    hitEnemy(s.w, s.p, s.p.id, 0, 0, s.e, spec(20));
    expect(st.kills).toBe(1);
    expect(st.maxCombo).toBe(3);
    s.p.combo = 0;
    s.p.hp = 4;
    hitPlayer(s.w, 99, 3, 0, s.p, 10, 0, 0, 0, "test");
    expect(st.damageTaken).toBe(4);
    expect(st.maxCombo).toBe(3);
  });
});

describe("trạng thái xấu", () => {
  it("applySlow giữ mức mạnh hơn, thời gian dài hơn, hết giờ thì tốc độ về như cũ", () => {
    const s = setup();
    expect(enemySpeedMul(s.w, s.e)).toBe(1);
    applySlow(s.w, s.e, 0.5, 60);
    applySlow(s.w, s.e, 0.3, 120);
    expect(s.e.slowAmount).toBe(0.5);
    expect(s.e.slowTicks).toBe(120);
    expect(ofType(s.w.drainEvents(), "status").map((x) => x.kind)).toEqual(["slow", "slow"]);
    s.w.run.state.enemySpeedMul = 1.2;
    expect(enemySpeedMul(s.w, s.e)).toBeCloseTo(0.6, 10);
    run(s.w, 120);
    expect(s.e.slowTicks).toBe(0);
    expect(enemySpeedMul(s.w, s.e)).toBe(1.2);
  });

  it("độc rút máu đều, 30 tick phát một hit poison, không cộng combo, không dừng hình", () => {
    const s = setup();
    applyPoison(s.w, s.e, 12, 180, s.p.id);
    const ev = run(s.w, 200);
    const hits = ofType(ev, "hit").filter((h) => h.moveId === "poison");
    expect(hits.map((h) => h.damage)).toEqual([6, 6, 6, 6, 6, 6]);
    expect(hits[0]).toMatchObject({ sourceId: s.p.id, weight: 0, dirX: 0, dirZ: 0, killed: false });
    expect(s.e.hp).toBe(200 - 36);
    expect(s.e.hitstopTicks).toBe(0);
    expect(s.p.combo).toBe(0);
    expect(s.e.poisonTicks).toBe(0);
    expect(s.w.run.state.stats.damageDealt).toBe(36);
  });

  it("độc giết quái: hit killed, death, despawn killed, công giết cho người gây độc", () => {
    const s = setup({ healOnKill: 2 });
    s.p.hp = 100;
    s.e.hp = 5;
    applyPoison(s.w, s.e, 12, 180, s.p.id);
    const ev = run(s.w, 60);
    const mine = ev.filter(
      (x) => (x.type === "hit" && x.targetId === s.e.id) || ((x.type === "death" || x.type === "despawn") && x.id === s.e.id),
    );
    expect(mine.map((x) => x.type)).toEqual(["hit", "death", "despawn"]);
    expect(mine[0]).toMatchObject({ moveId: "poison", killed: true, damage: 5 });
    expect(mine[1]).toMatchObject({ killerId: s.p.id });
    expect(mine[2]).toMatchObject({ reason: "killed" });
    expect(s.w.getEntity(s.e.id)).toBeUndefined();
    expect(s.p.hp).toBe(102);
    expect(ofType(ev, "heal")).toEqual([expect.objectContaining({ id: s.p.id, amount: 2 })]);
    expect(s.w.run.state.stats.kills).toBe(1);
  });
});

describe("vòng nguyên tố", () => {
  /** Người chơi ở gốc, quái đứng đúng chỗ cầu đầu tiên đi qua ở tick 1 (góc gần 0, tức +Z). */
  function orbWorld(m: Partial<PlayerMods>): { w: World; p: PlayerEntity; e: EnemyEntity } {
    const w = makeWorld();
    const p = addPlayer(w);
    withMods(p, m);
    const e = addEnemy(w, "dummy", 0, REWARD_TUNING.orbOrbitRadius);
    w.drainEvents();
    return { w, p, e };
  }

  it("không có cầu thì không có gì xảy ra, góc quay đứng yên", () => {
    const s = orbWorld({});
    const ev = run(s.w, 60);
    expect(ofType(ev, "hit")).toHaveLength(0);
    expect(s.p.orbAngle).toBe(0);
  });

  it("cầu lửa chạm quái gây sát thương, chờ orbRehitSec, quay vòng sau thì chạm lại", () => {
    const s = orbWorld({ orbs: [{ element: "fire", level: 2 }] });
    let ev = run(s.w, 1);
    const hits = ofType(ev, "hit");
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ moveId: "orb_fire", damage: ORBS.fire[1]!.damage, targetId: s.e.id, sourceId: s.p.id });
    expect(s.e.orbCdTicks).toBe(secondsToTicks(REWARD_TUNING.orbRehitSec));
    ev = run(s.w, 100);
    expect(ofType(ev, "hit")).toHaveLength(0);
    // Một vòng mất 360 / orbSpeedDeg giây.
    ev = run(s.w, secondsToTicks(360 / REWARD_TUNING.orbSpeedDeg));
    expect(ofType(ev, "hit").filter((h) => h.moveId === "orb_fire")).toHaveLength(1);
    expect(s.p.combo).toBeGreaterThan(0);
  });

  it("góc quay luôn trong [0, 2π) và cầu thứ i lệch 2π / n", () => {
    const s = orbWorld({ orbs: [{ element: "fire", level: 1 }, { element: "ice", level: 1 }] });
    const e2 = addEnemy(s.w, "dummy", 0, -REWARD_TUNING.orbOrbitRadius);
    const ev = run(s.w, 1);
    const ids = ofType(ev, "hit").map((h) => [h.targetId, h.moveId]);
    expect(ids).toEqual([[s.e.id, "orb_fire"], [e2.id, "orb_ice"]]);
    for (let i = 0; i < 400; i++) {
      run(s.w, 1);
      expect(s.p.orbAngle).toBeGreaterThanOrEqual(0);
      expect(s.p.orbAngle).toBeLessThan(2 * Math.PI);
    }
  });

  it("sát thương cầu nhân damageMul", () => {
    const s = orbWorld({ damageMul: 2, orbs: [{ element: "fire", level: 1 }] });
    expect(ofType(run(s.w, 1), "hit")[0]!.damage).toBe(ORBS.fire[0]!.damage * 2);
  });

  it("cầu băng làm chậm quái", () => {
    const s = orbWorld({ orbs: [{ element: "ice", level: 1 }] });
    const ev = run(s.w, 1);
    expect(ofType(ev, "status")).toEqual([expect.objectContaining({ targetId: s.e.id, kind: "slow" })]);
    expect(s.e.slowAmount).toBe(0.3);
    expect(s.e.slowTicks).toBe(secondsToTicks(2));
    expect(enemySpeedMul(s.w, s.e)).toBeCloseTo(0.7, 10);
  });

  it("cầu độc gây độc, quái mất máu theo thời gian", () => {
    const s = orbWorld({ orbs: [{ element: "poison", level: 3 }] });
    const ev = run(s.w, 1);
    expect(ofType(ev, "status")).toEqual([expect.objectContaining({ kind: "poison", ticks: secondsToTicks(3) })]);
    expect(s.e.poisonDps).toBe(12);
    expect(s.e.poisonSourceId).toBe(s.p.id);
    const hp = s.e.hp;
    run(s.w, 60);
    expect(hp - s.e.hp).toBe(12);
  });

  it("cầu bóng tối đánh dấu quái", () => {
    const s = orbWorld({ orbs: [{ element: "shadow", level: 1 }] });
    const ev = run(s.w, 1);
    expect(ofType(ev, "mark")).toEqual([expect.objectContaining({ targetId: s.e.id, sourceId: s.p.id })]);
    expect(s.e.markTicks).toBe(secondsToTicks(COMBAT.markDurationSec));
  });

  it("cầu sét nhảy sang quái gần nhất chưa trúng, tối đa chains lần, sát thương nhân chainDamageMul", () => {
    const s = orbWorld({ orbs: [{ element: "lightning", level: 2 }] });
    const b = addEnemy(s.w, "dummy", 1.5, 4);
    const c = addEnemy(s.w, "dummy", 3, 5.5);
    const d = addEnemy(s.w, "dummy", 0, 12);
    const ev = run(s.w, 1);
    const hits = ofType(ev, "hit");
    expect(hits.map((h) => [h.targetId, h.moveId, h.damage])).toEqual([
      [s.e.id, "orb_lightning", 13],
      [b.id, "orb_lightning", Math.round(13 * REWARD_TUNING.chainDamageMul)],
      [c.id, "orb_lightning", Math.round(13 * REWARD_TUNING.chainDamageMul)],
    ]);
    const chains = ofType(ev, "chain");
    expect(chains).toHaveLength(2);
    expect(chains[0]).toMatchObject({ fromX: s.e.x, fromZ: s.e.z, toX: b.x, toZ: b.z });
    expect(chains[1]).toMatchObject({ fromX: b.x, fromZ: b.z, toX: c.x, toZ: c.z });
    expect(hits.some((h) => h.targetId === d.id)).toBe(false);
  });

  it("quái trong pha sinh ra không bị cầu chạm", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    withMods(p, { orbs: [{ element: "fire", level: 1 }] });
    w.spawnEnemy("dummy", 0, REWARD_TUNING.orbOrbitRadius);
    expect(ofType(run(w, 5), "hit")).toHaveLength(0);
  });
});

describe("tính tất định", () => {
  function playRun(seed: number): string {
    const w = makeWorld(seed);
    const p = addPlayer(w);
    withMods(p, {
      damageMul: 1.2,
      critChanceAdd: 0.3,
      healOnKill: 2,
      crescentCount: 5,
      crescentSideDamage: 0.8,
      dashBlastDamage: 30,
      dashChargesAdd: 1,
      pursuitTargetsAdd: 2,
      whirlRadiusMul: 1.3,
      markDamageAdd: 0.3,
      finisherWaveMul: 1,
      orbs: [
        { element: "fire", level: 2 },
        { element: "ice", level: 2 },
        { element: "lightning", level: 3 },
        { element: "poison", level: 2 },
        { element: "shadow", level: 1 },
      ],
    });
    w.cheats.godMode = true;
    HEROES.daLiem.critChance = savedCrit;
    for (let i = 0; i < 14; i++) {
      const x = ((i * 7) % 11) - 5;
      const z = ((i * 5) % 9) - 4 + (i % 2 === 0 ? 3 : -3);
      addEnemy(w, i % 5 === 4 ? "elite" : "swarm", x, z);
    }
    const cmd: InputCommand = emptyCommand();
    const log: unknown[] = [];
    for (let i = 0; i < 900; i++) {
      botCommand(w, cmd);
      w.step(new Map([[0, cmd]]));
      log.push(...w.drainEvents());
    }
    log.push(w.run.state.stats, p.orbAngle);
    return JSON.stringify(log);
  }

  it("cùng seed, cùng phần thưởng thì cùng chuỗi sự kiện", () => {
    const a = playRun(7);
    const b = playRun(7);
    expect(a).toBe(b);
    expect(a).toContain("orb_lightning");
    expect(a).toContain("crescentSide");
    expect(a).toContain("afterimage");
  });
});
