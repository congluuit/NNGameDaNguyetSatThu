import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HEROES } from "../../data/heroes";
import { COMBAT, MOVES } from "../../data/moves";
import { REWARD_TUNING, defaultMods } from "../../data/rewards";
import type { PlayerMods } from "../../data/rewards";
import { secondsToTicks } from "../core/constants";
import type { PlayerEntity } from "../core/entity";
import type { SimEvent } from "../core/events";
import { Button } from "../core/input";
import type { InputCommand } from "../core/input";
import type { World } from "../core/world";
import { addEnemy, addPlayer, frame, makeWorld, ofType, run } from "../testkit";
import { maxDashCharges } from "./state";

/*
 * Test các phần thưởng phía người chơi: chỉ số đồng bộ mỗi tick và biến thể chiêu.
 * Mỗi test so với mặc định (defaultMods).
 */

const savedCrit = HEROES.daLiem.critChance;
beforeEach(() => {
  HEROES.daLiem.critChance = 0;
});
afterEach(() => {
  HEROES.daLiem.critChance = savedCrit;
});

function world(m: Partial<PlayerMods> = {}): { w: World; p: PlayerEntity } {
  const w = makeWorld();
  const p = addPlayer(w);
  p.mods = { ...defaultMods(), ...m };
  return { w, p };
}

function script(w: World, n: number, fn: (i: number) => Partial<InputCommand>): SimEvent[] {
  const out: SimEvent[] = [];
  for (let i = 1; i <= n; i++) {
    w.step(frame(fn(i)));
    out.push(...w.drainEvents());
  }
  return out;
}

describe("chỉ số đồng bộ mỗi tick", () => {
  it("maxHpAdd nâng máu tối đa và máu hiện tại, bỏ đi thì kẹp lại", () => {
    const { w, p } = world({ maxHpAdd: 25 });
    const base = HEROES.daLiem.maxHp;
    run(w, 1);
    expect(p.maxHp).toBe(base + 25);
    expect(p.hp).toBe(base + 25);
    run(w, 1);
    expect(p.hp).toBe(base + 25);
    p.mods = defaultMods();
    run(w, 1);
    expect(p.maxHp).toBe(base);
    expect(p.hp).toBe(base);
  });

  it("moveSpeedMul nhân tốc chạy của hero", () => {
    const a = world();
    run(a.w, 1, frame({ moveX: 1 }));
    expect(a.p.vx).toBe(HEROES.daLiem.moveSpeed);
    const b = world({ moveSpeedMul: 1.2 });
    run(b.w, 1, frame({ moveX: 1 }));
    expect(b.p.moveSpeed).toBeCloseTo(HEROES.daLiem.moveSpeed * 1.2, 10);
    expect(b.p.vx).toBeCloseTo(HEROES.daLiem.moveSpeed * 1.2, 10);
  });

  it("attackSpeedMul làm đòn đánh thường nhanh hơn, nhân dồn với Huyết Nguyệt", () => {
    const a = world({ attackSpeedMul: 1.25 });
    run(a.w, 1, frame({ aimZ: 1, buttons: Button.Attack }));
    expect(a.p.actionSpeed).toBe(1.25);
    const b = world({ attackSpeedMul: 1.25 });
    b.p.eclipseTicks = 600;
    run(b.w, 1, frame({ aimZ: 1, buttons: Button.Attack }));
    expect(b.p.actionSpeed).toBeCloseTo(COMBAT.eclipseAttackSpeed * 1.25, 10);

    const gap = (m: Partial<PlayerMods>): number => {
      const s = world(m);
      const starts = ofType(run(s.w, 60, frame({ aimZ: 1, buttons: Button.Attack })), "actionStart");
      return starts[1]!.tick - starts[0]!.tick;
    };
    expect(gap({ attackSpeedMul: 1.25 })).toBeLessThan(gap({}));
  });

  it("eclipseDurationAdd kéo dài Huyết Nguyệt Thực", () => {
    const len = (m: Partial<PlayerMods>): number => {
      const s = world(m);
      s.p.gauge = COMBAT.gaugeMax;
      run(s.w, 1, frame({ buttons: Button.Ultimate }));
      return s.p.eclipseTicks;
    };
    expect(len({})).toBe(secondsToTicks(COMBAT.eclipseDurationSec));
    expect(len({ eclipseDurationAdd: 2 })).toBe(secondsToTicks(COMBAT.eclipseDurationSec + 2));
  });
});

describe("lướt", () => {
  it("dashChargesAdd thêm lần lướt tích được", () => {
    const count = (m: Partial<PlayerMods>): number => {
      const s = world(m);
      expect(maxDashCharges(s.p)).toBe(COMBAT.dashCharges + (m.dashChargesAdd ?? 0));
      const gap = secondsToTicks(MOVES.dash.cancelFrom) + 1;
      const ev = script(s.w, gap * 4, (i) => ({ moveX: 1, buttons: i % gap === 1 ? Button.Dash : 0 }));
      return ofType(ev, "actionStart").filter((e) => e.moveId === "dash").length;
    };
    expect(count({})).toBe(2);
    expect(count({ dashChargesAdd: 1 })).toBe(3);
  });

  it("dashRechargeMul rút ngắn thời gian hồi lướt", () => {
    const a = world();
    run(a.w, 1, frame({ moveX: 1, buttons: Button.Dash }));
    expect(a.p.dashRechargeTicks).toBe(secondsToTicks(COMBAT.dashRechargeSec));
    const b = world({ dashRechargeMul: 0.8 });
    run(b.w, 1, frame({ moveX: 1, buttons: Button.Dash }));
    expect(b.p.dashRechargeTicks).toBe(secondsToTicks(COMBAT.dashRechargeSec * 0.8));
  });

  it("giết quái bị đánh dấu hồi lướt tới mức tối đa mới, cheat cũng nạp đủ", () => {
    const { w, p } = world({ dashChargesAdd: 1 });
    const e = addEnemy(w, "swarm", 0, 1.4);
    e.hp = 1;
    e.markTicks = 100;
    p.dashCharges = 2;
    p.dashRechargeTicks = 1000;
    run(w, 20, frame({ aimZ: 1, buttons: Button.Attack }));
    expect(p.dashCharges).toBe(3);

    const c = world({ dashChargesAdd: 2 });
    c.w.cheats.noCooldown = true;
    run(c.w, 1);
    expect(c.p.dashCharges).toBe(COMBAT.dashCharges + 2);
  });

  it("dashBlastDamage đặt phân thân nổ ở điểm xuất phát, nổ trúng quái sau độ trễ", () => {
    const blast = (m: Partial<PlayerMods>): SimEvent[] => {
      const s = world(m);
      addEnemy(s.w, "dummy", 0, -1.5, 0, 1);
      return run(s.w, 40, frame({ moveX: 1, buttons: Button.Dash }));
    };
    expect(ofType(blast({}), "hazard")).toHaveLength(0);

    const ev = blast({ dashBlastDamage: 30 });
    const warn = ofType(ev, "hazard").filter((h) => h.phase === "warn");
    expect(warn).toEqual([
      expect.objectContaining({
        kind: "afterimage",
        hits: "monsters",
        x: 0,
        z: 0,
        radius: REWARD_TUNING.dashBlastRadius,
        ticks: secondsToTicks(REWARD_TUNING.dashBlastDelaySec),
      }),
    ]);
    const hits = ofType(ev, "hit").filter((h) => h.moveId === "afterimage");
    expect(hits).toHaveLength(1);
    expect(hits[0]!.damage).toBe(30);
    expect(hits[0]!.tick - warn[0]!.tick).toBe(secondsToTicks(REWARD_TUNING.dashBlastDelaySec));
  });
});

describe("Nguyệt Trảm tách sóng", () => {
  /** Quái giữa ở (7, 0), hai quái bên lệch đúng một góc tỏa, cùng khoảng cách 7. */
  function cast(m: Partial<PlayerMods>): { ev: SimEvent[]; ids: number[] } {
    const s = world(m);
    const rad = (REWARD_TUNING.crescentSpreadDeg * Math.PI) / 180;
    const mid = addEnemy(s.w, "dummy", 7, 0);
    const left = addEnemy(s.w, "dummy", 7 * Math.cos(rad), 7 * Math.sin(rad));
    const right = addEnemy(s.w, "dummy", 7 * Math.cos(rad), -7 * Math.sin(rad));
    s.w.drainEvents();
    const ev = script(s.w, 60, (i) => ({ aimX: 1, buttons: i === 1 ? Button.Skill1 : 0 }));
    return { ev, ids: [mid.id, left.id, right.id] };
  }

  it("mặc định một sóng", () => {
    const { ev, ids } = cast({});
    expect(ofType(ev, "spawn").filter((s) => s.kind === "projectile")).toHaveLength(1);
    const hits = ofType(ev, "hit");
    expect(hits.map((h) => [h.targetId, h.moveId, h.damage])).toEqual([[ids[0], "crescent", 30]]);
  });

  it("crescentCount 3: hai sóng bên tỏa quạt, sát thương nhân crescentSideDamage", () => {
    const { ev, ids } = cast({ crescentCount: 3, crescentSideDamage: 0.5 });
    expect(ofType(ev, "spawn").filter((s) => s.kind === "projectile")).toHaveLength(3);
    const hits = ofType(ev, "hit");
    expect(hits.filter((h) => h.moveId === "crescent").map((h) => [h.targetId, h.damage])).toEqual([[ids[0], 30]]);
    const side = hits.filter((h) => h.moveId === "crescentSide");
    expect(side.map((h) => h.targetId).sort()).toEqual([ids[1], ids[2]].sort());
    expect(side.every((h) => h.damage === 15)).toBe(true);
  });

  it("crescentCount 5 phóng năm sóng", () => {
    const { ev } = cast({ crescentCount: 5, crescentSideDamage: 0.8 });
    expect(ofType(ev, "spawn").filter((s) => s.kind === "projectile")).toHaveLength(5);
  });
});

describe("Truy Ảnh, Loạn Vũ, Liêm Phong", () => {
  function pursuit(m: Partial<PlayerMods>): SimEvent[] {
    const s = world(m);
    for (const [x, z] of [[2, 0], [-4, 3], [5, 5], [0, -3], [-3, -5]] as const) addEnemy(s.w, "dummy", x, z);
    return run(s.w, 150, frame({ buttons: Button.Skill2 }));
  }

  it("pursuitTargetsAdd nối thêm mục tiêu", () => {
    expect(ofType(pursuit({}), "blink")).toHaveLength(3);
    expect(ofType(pursuit({ pursuitTargetsAdd: 2 }), "blink")).toHaveLength(5);
  });

  it("pursuitDamageMul nhân sát thương Truy Ảnh", () => {
    const base = MOVES.pursuit.hits[0]!.damage * (1 + COMBAT.backstabBonus);
    expect(ofType(pursuit({}), "hit")[0]!.damage).toBe(Math.round(base));
    expect(ofType(pursuit({ pursuitDamageMul: 1.5 }), "hit")[0]!.damage).toBe(Math.round(base * 1.5));
  });

  function whirl(m: Partial<PlayerMods>): { ev: SimEvent[]; farX: number } {
    const s = world(m);
    addEnemy(s.w, "dummy", 1.6, 0);
    const far = addEnemy(s.w, "dummy", -6, 0);
    const ev = run(s.w, secondsToTicks(MOVES.whirl.duration) + 10, frame({ buttons: Button.Skill3 }));
    return { ev, farX: far.x };
  }

  it("whirlRadiusMul: vệt chém rộng hơn trong sự kiện swing, hút xa hơn, không sửa MOVES", () => {
    const radius = MOVES.whirl.hits[0]!.shape;
    const a = whirl({});
    const sa = ofType(a.ev, "swing")[0]!;
    expect(sa.shape).toEqual(radius);
    expect(a.farX).toBe(-6);
    const b = whirl({ whirlRadiusMul: 1.45 });
    const sb = ofType(b.ev, "swing")[0]!;
    expect(sb.shape).toMatchObject({ kind: "circle", radius: 2.6 * 1.45 });
    expect(b.farX).toBeGreaterThan(-6);
    expect(MOVES.whirl.hits[0]!.shape).toMatchObject({ radius: 2.6 });
  });

  it("whirlDamageMul nhân sát thương Loạn Vũ", () => {
    const dmg = (m: Partial<PlayerMods>): number[] =>
      ofType(whirl(m).ev, "hit").filter((h) => h.moveId === "whirl").map((h) => h.damage);
    const base = MOVES.whirl.hits[0]!.damage;
    expect(dmg({})[0]).toBe(base);
    expect(dmg({ whirlDamageMul: 2 })[0]).toBe(base * 2);
  });

  it("finisherWaveMul: đòn thứ tư phóng sóng kiếm, sát thương nhân hệ số", () => {
    const waves = (m: Partial<PlayerMods>): number[] => {
      const s = world(m);
      addEnemy(s.w, "dummy", 0, 9);
      const ev = run(s.w, 120, frame({ aimZ: 1, buttons: Button.Attack }));
      return ofType(ev, "hit").filter((h) => h.moveId === "finisherWave").map((h) => h.damage);
    };
    expect(waves({})).toEqual([]);
    expect(waves({ finisherWaveMul: 1 })).toEqual([20]);
    expect(waves({ finisherWaveMul: 0.6 })).toEqual([12]);
  });
});
