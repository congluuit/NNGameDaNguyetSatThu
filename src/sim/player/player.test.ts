import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HEROES } from "../../data/heroes";
import { COMBAT, MOVES } from "../../data/moves";
import { secondsToTicks } from "../core/constants";
import { Button } from "../core/input";
import type { InputCommand } from "../core/input";
import type { SimEvent } from "../core/events";
import type { World } from "../core/world";
import { hitPlayer } from "../combat/damage";
import { addEnemy, addPlayer, frame, makeWorld, ofType, run } from "../testkit";
import { isPlayerInvulnerable } from "./state";

/** Chạy n bước, lệnh mỗi bước do fn(chỉ số bước, bắt đầu từ 1) quyết định. */
function script(w: World, n: number, fn: (i: number) => Partial<InputCommand>): SimEvent[] {
  const out: SimEvent[] = [];
  for (let i = 1; i <= n; i++) {
    w.step(frame(fn(i)));
    out.push(...w.drainEvents());
  }
  return out;
}

const AIM_UP = { aimX: 0, aimZ: 1 };
const savedCrit = HEROES.daLiem.critChance;

beforeEach(() => {
  // Bỏ chí mạng để số sát thương trong test cố định.
  HEROES.daLiem.critChance = 0;
});
afterEach(() => {
  HEROES.daLiem.critChance = savedCrit;
});

describe("đánh thường", () => {
  it("giữ nút đánh ra chuỗi 4 đòn rồi quay lại atk1", () => {
    const w = makeWorld();
    addPlayer(w);
    const ev = run(w, 200, frame({ ...AIM_UP, buttons: Button.Attack }));
    const ids = ofType(ev, "actionStart").map((e) => e.moveId);
    expect(ids.slice(0, 6)).toEqual(["atk1", "atk2", "atk3", "atk4", "atk1", "atk2"]);
    // Không có quái thì đòn kế bắt đầu đúng lúc được hủy của đòn trước.
    const starts = ofType(ev, "actionStart").map((e) => e.tick);
    expect(starts[1]! - starts[0]!).toBe(secondsToTicks(MOVES.atk1.cancelFrom));
  });

  it("ngừng đánh quá lâu thì chuỗi về atk1, nối kịp thì sang atk2", () => {
    const w = makeWorld();
    addPlayer(w);
    const atk1 = secondsToTicks(MOVES.atk1.duration);
    const reset = secondsToTicks(COMBAT.chainResetSec);
    const soon = atk1 + Math.floor(reset / 2);
    let ev = script(w, soon + 2, (i) => ({ ...AIM_UP, buttons: i === 1 || i === soon ? Button.Attack : 0 }));
    expect(ofType(ev, "actionStart").map((e) => e.moveId)).toEqual(["atk1", "atk2"]);

    const w2 = makeWorld();
    addPlayer(w2);
    const late = atk1 + reset + 5;
    ev = script(w2, late + 2, (i) => ({ ...AIM_UP, buttons: i === 1 || i === late ? Button.Attack : 0 }));
    expect(ofType(ev, "actionStart").map((e) => e.moveId)).toEqual(["atk1", "atk1"]);
  });

  it("bộ đệm input: bấm sớm trong khoảng đệm vẫn ăn, bấm quá sớm thì mất", () => {
    const cancel = secondsToTicks(MOVES.atk1.cancelFrom);
    const buf = secondsToTicks(COMBAT.inputBufferSec);
    // Đòn 1 bắt đầu ở bước 1, được hủy ở bước cancel + 1. Bấm ở bước cancel + 1 - (buf - 1).
    const pressAt = cancel + 1 - (buf - 1);
    const w = makeWorld();
    addPlayer(w);
    let ev = script(w, 60, (i) => ({ ...AIM_UP, buttons: i === 1 || i === pressAt ? Button.Attack : 0 }));
    let starts = ofType(ev, "actionStart");
    expect(starts.map((e) => e.moveId)).toEqual(["atk1", "atk2"]);
    expect(starts[1]!.tick).toBe(cancel + 1);

    const w2 = makeWorld();
    addPlayer(w2);
    ev = script(w2, 60, (i) => ({ ...AIM_UP, buttons: i === 1 || i === pressAt - 1 ? Button.Attack : 0 }));
    starts = ofType(ev, "actionStart");
    expect(starts.map((e) => e.moveId)).toEqual(["atk1"]);
  });

  it("đòn đánh không hủy được trước cancelFrom, lướt thì hủy ngay", () => {
    const w = makeWorld();
    addPlayer(w);
    const ev = script(w, 20, (i) => ({
      ...AIM_UP,
      moveX: 1,
      buttons: i === 1 ? Button.Attack : i === 4 ? Button.Dash : 0,
    }));
    const starts = ofType(ev, "actionStart");
    expect(starts.map((e) => [e.moveId, e.tick])).toEqual([["atk1", 1], ["dash", 4]]);
  });

  it("tự xoay về quái gần nhất trong góc, bỏ qua quái sau lưng", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    addEnemy(w, "dummy", 2, 2);
    addEnemy(w, "dummy", 0, -1.5);
    run(w, 1, frame({ ...AIM_UP, buttons: Button.Attack }));
    expect(p.fx).toBeCloseTo(Math.SQRT1_2, 5);
    expect(p.fz).toBeCloseTo(Math.SQRT1_2, 5);
  });

  it("không tự ngắm (cảm ứng): trong góc không có quái thì quay về quái gần nhất ở mọi hướng", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    // Nhân vật đang nhìn về +Z, quái đứng sau lưng và lệch trái.
    addEnemy(w, "dummy", -2, -2);
    run(w, 1, frame({ buttons: Button.Attack }));
    expect(p.fx).toBeCloseTo(-Math.SQRT1_2, 5);
    expect(p.fz).toBeCloseTo(-Math.SQRT1_2, 5);
  });

  it("không tự ngắm: ưu tiên quái phía đang đẩy cần, quái xa hơn autoAimAnyRange thì giữ hướng", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    addEnemy(w, "dummy", 3, 0);
    addEnemy(w, "dummy", -1.5, 0);
    run(w, 1, frame({ moveX: 1, moveZ: 0, buttons: Button.Attack }));
    expect(p.fx).toBeCloseTo(1, 5);

    const w2 = makeWorld();
    const p2 = addPlayer(w2);
    addEnemy(w2, "dummy", 0, -(COMBAT.autoAimAnyRange + 3));
    run(w2, 1, frame({ buttons: Button.Attack }));
    expect(p2.fz).toBeCloseTo(1, 5);
  });

  it("đâm lưng cộng sát thương, đánh trước mặt thì không", () => {
    const back = makeWorld();
    addPlayer(back);
    addEnemy(back, "dummy", 0, 1.5, 0, 1);
    let hits = ofType(run(back, 30, frame({ ...AIM_UP, buttons: Button.Attack })), "hit");
    expect(hits[0]!.backstab).toBe(true);
    expect(hits[0]!.damage).toBe(Math.round(MOVES.atk1.hits[0]!.damage * (1 + COMBAT.backstabBonus)));

    const front = makeWorld();
    addPlayer(front);
    addEnemy(front, "dummy", 0, 1.5, 0, -1);
    hits = ofType(run(front, 30, frame({ ...AIM_UP, buttons: Button.Attack })), "hit");
    expect(hits[0]!.backstab).toBe(false);
    expect(hits[0]!.damage).toBe(MOVES.atk1.hits[0]!.damage);
  });

  it("người đánh chỉ khựng một lần mỗi cửa sổ dù trúng nhiều quái", () => {
    const endTick = (dummies: number): { end: number; hits: number } => {
      const w = makeWorld();
      const p = addPlayer(w);
      for (let i = 0; i < dummies; i++) addEnemy(w, "dummy", (i - (dummies - 1) / 2) * 1.3, 1.6);
      let end = -1;
      let hits = 0;
      for (let t = 1; t <= 60 && end < 0; t++) {
        w.step(frame({ ...AIM_UP, buttons: t === 1 ? Button.Attack : 0 }));
        hits += ofType(w.drainEvents(), "hit").length;
        if (p.action === "none") end = t;
      }
      return { end, hits };
    };
    const none = endTick(0);
    const one = endTick(1);
    const three = endTick(3);
    expect(one.hits).toBe(1);
    expect(three.hits).toBe(3);
    const stop = secondsToTicks(MOVES.atk1.hits[0]!.hitstop);
    expect(one.end - none.end).toBe(stop);
    expect(three.end - none.end).toBe(stop);
  });

  it("combo đếm đòn trúng và rớt sau comboDropSec", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    addEnemy(w, "dummy", 0, 1.5);
    const ev = script(w, 21, (i) => ({ ...AIM_UP, buttons: i === 1 ? Button.Attack : 0 }));
    const hitTick = ofType(ev, "hit")[0]!.tick;
    expect(p.combo).toBe(1);
    const drop = secondsToTicks(COMBAT.comboDropSec);
    const more = run(w, hitTick + drop - w.tick - 1);
    expect(p.combo).toBe(1);
    expect(ofType(more, "combo").some((c) => c.dropped)).toBe(false);
    const last = run(w, 2);
    expect(p.combo).toBe(0);
    expect(ofType(last, "combo")[0]).toMatchObject({ dropped: true, count: 0 });
  });
});

describe("lướt", () => {
  it("lướt khoảng 5 m, xuyên quái, bất tử và đánh dấu quái đi qua", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    const d = addEnemy(w, "dummy", 2.5, 0);
    const ev: SimEvent[] = [];
    let invulnSeen = false;
    for (let i = 1; i <= 30; i++) {
      w.step(frame({ moveX: 1, buttons: i === 1 ? Button.Dash : 0 }));
      ev.push(...w.drainEvents());
      if (i <= 10) invulnSeen = invulnSeen || isPlayerInvulnerable(p);
      if (i === 5) expect(hitPlayer(w, d.id, d.x, d.z, p, 10, 0, 0, 0, "test")).toBe(false);
    }
    expect(invulnSeen).toBe(true);
    expect(p.hp).toBe(p.maxHp);
    const marks = ofType(ev, "mark");
    expect(marks).toHaveLength(1);
    expect(marks[0]!.targetId).toBe(d.id);
    expect(d.markTicks).toBeGreaterThan(0);
    expect(p.x).toBeGreaterThan(2.5 + d.radius);
    expect(isPlayerInvulnerable(p)).toBe(false);
  });

  it("quãng lướt đứng yên đúng 5 m", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    p.fx = 1;
    p.fz = 0;
    run(w, 1, frame({ buttons: Button.Dash }));
    run(w, 30);
    expect(p.x).toBeCloseTo(MOVES.dash.lunge!.distance, 5);
  });

  it("hai lần tích, hết thì không lướt được, hồi dần theo thời gian", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    const gap = secondsToTicks(MOVES.dash.cancelFrom) + 1;
    const ev = script(w, gap * 3, (i) => ({ moveX: 1, buttons: i % gap === 1 ? Button.Dash : 0 }));
    expect(ofType(ev, "actionStart").filter((e) => e.moveId === "dash")).toHaveLength(2);
    expect(p.dashCharges).toBe(0);
    run(w, secondsToTicks(COMBAT.dashRechargeSec) + 2);
    expect(p.dashCharges).toBe(1);
    run(w, secondsToTicks(COMBAT.dashRechargeSec) + 2);
    expect(p.dashCharges).toBe(2);
  });

  it("giết quái bị đánh dấu thì hồi một lần lướt", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    const e = addEnemy(w, "swarm", 0, 1.4);
    e.hp = 1;
    e.markTicks = 100;
    p.dashCharges = 0;
    p.dashRechargeTicks = 1000;
    const ev = run(w, 20, frame({ ...AIM_UP, buttons: Button.Attack }));
    expect(ofType(ev, "death")).toHaveLength(1);
    expect(p.dashCharges).toBe(1);
  });
});

describe("skill", () => {
  it("Nguyệt Trảm phóng sóng xuyên quái và vào hồi chiêu", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    const a = addEnemy(w, "dummy", 3, 0);
    const b = addEnemy(w, "dummy", 6, 0);
    const ev = script(w, 60, (i) => ({ aimX: 1, buttons: i === 1 || i === 40 ? Button.Skill1 : 0 }));
    expect(ofType(ev, "actionStart").map((e) => e.moveId)).toEqual(["crescent"]);
    const hits = ofType(ev, "hit").filter((h) => h.moveId === "crescent");
    expect(hits.map((h) => h.targetId)).toEqual([a.id, b.id]);
    expect(p.cooldowns[0]).toBeGreaterThan(0);
  });

  it("Truy Ảnh không có mục tiêu thì không ra chiêu, không tốn hồi chiêu", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    const ev = run(w, 5, frame({ buttons: Button.Skill2 }));
    expect(ofType(ev, "actionStart")).toHaveLength(0);
    expect(p.cooldowns[1]).toBe(0);
  });

  it("Truy Ảnh nối 3 mục tiêu, ưu tiên quái bị đánh dấu, đâm lưng và thưởng đánh dấu", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    addEnemy(w, "dummy", 2, 0);
    const m1 = addEnemy(w, "dummy", -4, 3);
    const m2 = addEnemy(w, "dummy", 5, 5);
    addEnemy(w, "dummy", 0, -3);
    m1.markTicks = 600;
    m2.markTicks = 600;
    const ev = run(w, 90, frame({ buttons: Button.Skill2 }));
    const blinks = ofType(ev, "blink");
    expect(blinks).toHaveLength(3);
    expect(ofType(ev, "actionStart").map((e) => e.moveId)).toEqual(["pursuit", "pursuit", "pursuit"]);
    const hits = ofType(ev, "hit");
    expect(hits[0]!.targetId).toBe(m1.id);
    expect(hits[1]!.targetId).toBe(m2.id);
    const base = MOVES.pursuit.hits[0]!.damage;
    const bonus = MOVES.pursuit.params!["markBonus"]!;
    expect(hits[0]).toMatchObject({ marked: true, backstab: true });
    expect(hits[0]!.damage).toBe(Math.round(base * (1 + COMBAT.backstabBonus) * (1 + bonus)));
    expect(p.cooldowns[1]).toBeGreaterThan(0);
  });

  it("Loạn Vũ trúng nhiều nhịp, hút quái vào, có hồi chiêu", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    const near = addEnemy(w, "dummy", 1.6, 0);
    const far = addEnemy(w, "dummy", -4, 0);
    const ev = run(w, secondsToTicks(MOVES.whirl.duration) + 20, frame({ buttons: Button.Skill3 }));
    const hitsNear = ofType(ev, "hit").filter((h) => h.targetId === near.id);
    expect(hitsNear.length).toBe(MOVES.whirl.hits.length);
    expect(far.x).toBeGreaterThan(-4);
    expect(p.cooldowns[2]).toBeGreaterThan(0);
  });

  it("Huyết Nguyệt Thực: cần đầy thanh, đòn nhanh hơn, có sóng kiếm, hết giờ tự ra nhát kết", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    addEnemy(w, "dummy", 0, 1.5);
    let ev = run(w, 3, frame({ buttons: Button.Ultimate }));
    expect(ofType(ev, "eclipse")).toHaveLength(0);

    p.gauge = COMBAT.gaugeMax;
    run(w, 1);
    ev = run(w, 1, frame({ buttons: Button.Ultimate }));
    expect(ofType(ev, "eclipse")).toEqual([expect.objectContaining({ active: true })]);
    expect(p.gauge).toBe(0);
    ev = run(w, 120, frame({ ...AIM_UP, buttons: Button.Attack }));
    const attacks = ofType(ev, "actionStart").filter((e) => e.slot === "attack");
    expect(attacks.length).toBeGreaterThan(2);
    const waves = ofType(ev, "spawn").filter((s) => s.kind === "projectile");
    expect(waves.length).toBeGreaterThan(0);
    expect(ofType(ev, "hit").some((h) => h.moveId === "eclipseWave")).toBe(true);

    ev = run(w, secondsToTicks(COMBAT.eclipseDurationSec), frame({ ...AIM_UP, buttons: Button.Attack }));
    expect(ofType(ev, "eclipse")).toEqual([expect.objectContaining({ active: false })]);
    expect(ofType(ev, "actionStart").some((e) => e.moveId === "eclipseFinisher")).toBe(true);
    expect(p.eclipseTicks).toBe(0);
  });

  it("đòn đánh thường chạy nhanh hơn khi bật Huyết Nguyệt", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    p.eclipseTicks = 600;
    run(w, 1, frame({ ...AIM_UP, buttons: Button.Attack }));
    expect(p.actionSpeed).toBe(COMBAT.eclipseAttackSpeed);
  });
});

describe("người chơi trúng đòn", () => {
  it("mất máu, khựng ngắn, bất tử sau đó, hết máu thì chết mà không biến mất", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    const e = addEnemy(w, "dummy", 3, 0);
    expect(hitPlayer(w, e.id, e.x, e.z, p, 10, 4, 0, 1, "test")).toBe(true);
    expect(p.hp).toBe(p.maxHp - 10);
    expect(p.action).toBe("hurt");
    expect(hitPlayer(w, e.id, e.x, e.z, p, 10, 4, 0, 1, "test")).toBe(false);
    run(w, secondsToTicks(COMBAT.hurtInvulnSec) + 1);
    expect(p.action).toBe("none");
    p.hp = 5;
    const ok = hitPlayer(w, e.id, e.x, e.z, p, 10, 4, 0, 1, "test");
    expect(ok).toBe(true);
    expect(p.action).toBe("dead");
    const ev = run(w, 30, frame({ moveX: 1, buttons: Button.Attack }));
    expect(ofType(ev, "actionStart")).toHaveLength(0);
    expect(w.getEntity(p.id)).toBe(p);
    expect(p.vx).toBe(0);
  });

  it("godMode thì không mất máu", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    w.cheats.godMode = true;
    expect(hitPlayer(w, 99, 1, 0, p, 50, 4, 0, 1, "test")).toBe(false);
    expect(p.hp).toBe(p.maxHp);
  });
});

describe("hủy đòn cho thao tác liền mạch", () => {
  it("bấm chiêu giữa đòn đánh thường thì ra chiêu ngay, không đợi cancelFrom", () => {
    const w = makeWorld();
    addPlayer(w);
    const ev = script(w, 12, (i) => ({ ...AIM_UP, buttons: i <= 3 ? Button.Attack : i === 4 ? Button.Skill1 : 0 }));
    const starts = ofType(ev, "actionStart").map((e) => [e.moveId, e.tick]);
    expect(starts).toEqual([["atk1", 1], ["crescent", 4]]);
  });

  it("đẩy cần sau mốc hủy thì bỏ phần thu đòn để chạy, trước mốc thì vẫn trong đòn", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    const cancel = secondsToTicks(MOVES.atk1.cancelFrom);
    script(w, 1, () => ({ ...AIM_UP, buttons: Button.Attack }));
    script(w, cancel - 2, () => ({ moveX: 1 }));
    expect(p.action).toBe("attack");
    script(w, 3, () => ({ moveX: 1 }));
    expect(p.action).toBe("none");
    expect(p.vx).toBeCloseTo(p.moveSpeed, 5);
  });

  it("giữ nút đánh và đẩy cần thì chuỗi chém vẫn nối, nhân vật vẫn nhích theo cần", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    const ev = script(w, 60, () => ({ moveX: 1, buttons: Button.Attack }));
    expect(ofType(ev, "actionStart").map((e) => e.moveId).slice(0, 3)).toEqual(["atk1", "atk2", "atk3"]);
    expect(p.x).toBeGreaterThan(0.5);
  });

  it("Loạn Vũ: giữ nút đánh không cắt ngang, skill khác cắt được từ vòng thứ hai, lướt cắt ngay", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    script(w, 1, () => ({ ...AIM_UP, buttons: Button.Skill3 }));
    script(w, secondsToTicks(1), () => ({ ...AIM_UP, buttons: Button.Attack }));
    expect(p.moveId).toBe("whirl");
    const ev = script(w, 3, (i) => ({ ...AIM_UP, buttons: i === 2 ? Button.Skill1 : 0 }));
    expect(ofType(ev, "actionStart").map((e) => e.moveId)).toEqual(["crescent"]);

    const w2 = makeWorld();
    const p2 = addPlayer(w2);
    script(w2, 1, () => ({ ...AIM_UP, buttons: Button.Skill3 }));
    const ev2 = script(w2, 3, (i) => ({ ...AIM_UP, buttons: i === 2 ? Button.Dash : 0 }));
    expect(ofType(ev2, "actionStart").map((e) => e.moveId)).toEqual(["dash"]);
    expect(p2.action).toBe("dash");
  });

  it("đang khựng vì trúng đòn: bấm lướt sớm được giữ trong bộ đệm, hết hurtDashCancelSec thì lướt thoát", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    const e = addEnemy(w, "dummy", 3, 0);
    hitPlayer(w, e.id, e.x, e.z, p, 10, 4, 0, 1, "test");
    expect(p.action).toBe("hurt");
    const t0 = w.tick;
    const ev = script(w, 20, (i) => ({ moveX: -1, buttons: i === 1 ? Button.Dash : 0 }));
    const dash = ofType(ev, "actionStart").find((s) => s.moveId === "dash");
    expect(dash).toBeDefined();
    expect(dash!.tick - t0).toBeGreaterThanOrEqual(secondsToTicks(COMBAT.hurtDashCancelSec));
    expect(dash!.tick - t0).toBeLessThan(secondsToTicks(COMBAT.hurtSec));
  });
});
