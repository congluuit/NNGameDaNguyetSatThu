import { describe, expect, it } from "vitest";
import { getEnemyStats } from "../../data/enemies";
import { COMBAT } from "../../data/moves";
import { secondsToTicks } from "../core/constants";
import type { EnemyEntity } from "../core/entity";
import { addEnemy, addPlayer, makeWorld, ofType, run } from "../testkit";

describe("đòn của quái", () => {
  it("luôn qua windup (có vạch báo), strike, recover; chỉ gây sát thương trong strike", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    const e = addEnemy(w, "swarm", 1.2, 0, -1, 0);
    const atk = getEnemyStats("swarm").attacks["bite"]!;
    const states: string[] = [];
    const ev = [];
    for (let i = 0; i < 90; i++) {
      w.step();
      ev.push(...w.drainEvents());
      if (states[states.length - 1] !== e.state) states.push(e.state);
    }
    expect(states.slice(0, 4)).toEqual(["windup", "strike", "recover", "chase"]);
    const tele = ofType(ev, "telegraph")[0]!;
    expect(tele).toMatchObject({ id: e.id, attackId: "bite", attached: true, ticks: secondsToTicks(atk.windup) });
    const swing = ofType(ev, "swing").find((s) => s.id === e.id)!;
    expect(swing.tick - tele.tick).toBe(secondsToTicks(atk.windup));
    const hit = ofType(ev, "hit").find((h) => h.targetId === p.id)!;
    expect(hit.tick).toBeGreaterThanOrEqual(swing.tick);
    expect(hit.tick).toBeLessThan(swing.tick + secondsToTicks(atk.strike));
    expect(p.hp).toBe(p.maxHp - atk.damage);
  });

  it("lướt qua đòn đang strike thì không mất máu", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    addEnemy(w, "swarm", 1.2, 0, -1, 0);
    const atk = getEnemyStats("swarm").attacks["bite"]!;
    const windup = secondsToTicks(atk.windup);
    for (let i = 1; i <= windup + 20; i++) {
      // Bấm lướt sát lúc đòn ra.
      w.step(new Map([[0, { moveX: 0, moveZ: 1, aimX: 0, aimZ: 0, buttons: i === windup - 1 ? 2 : 0 }]]));
    }
    expect(p.hp).toBe(p.maxHp);
  });

  it("attack token: chỉ vài con bầy đàn ra đòn cùng lúc, số còn lại đi vòng chờ lượt", () => {
    const w = makeWorld();
    w.cheats.godMode = true;
    addPlayer(w);
    const swarm: EnemyEntity[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      swarm.push(addEnemy(w, "swarm", Math.cos(a) * 3, Math.sin(a) * 3));
    }
    let maxAttacking = 0;
    let telegraphs = 0;
    let orbitSeen = false;
    for (let t = 0; t < 600; t++) {
      w.step();
      telegraphs += ofType(w.drainEvents(), "telegraph").length;
      let attacking = 0;
      for (const e of swarm) {
        if (e.state === "windup" || e.state === "strike" || e.state === "recover") attacking++;
        if (e.state === "chase" && !e.hasToken && Math.hypot(e.x, e.z) < 5 && Math.hypot(e.vx, e.vz) > 0.5) {
          orbitSeen = true;
        }
      }
      maxAttacking = Math.max(maxAttacking, attacking);
      expect(attacking).toBeLessThanOrEqual(COMBAT.attackTokens);
      expect(w.tokensInUse).toBeLessThanOrEqual(COMBAT.attackTokens);
    }
    expect(maxAttacking).toBe(COMBAT.attackTokens);
    expect(telegraphs).toBeGreaterThan(COMBAT.attackTokens);
    expect(orbitSeen).toBe(true);
  });

  it("xông thẳng: gồng có vạch báo rect dài rồi lao tới, trúng thì đẩy mạnh, thu đòn lâu", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    const c = addEnemy(w, "charger", 0, 6, 0, -1);
    const atk = getEnemyStats("charger").attacks["charge"]!;
    const ev = run(w, 120);
    const tele = ofType(ev, "telegraph")[0]!;
    expect(tele.shape.kind).toBe("rect");
    expect(tele.ticks).toBe(secondsToTicks(atk.windup));
    const hit = ofType(ev, "hit").find((h) => h.sourceId === c.id)!;
    expect(hit).toBeDefined();
    expect(hit.weight).toBe(2);
    expect(p.hp).toBe(p.maxHp - atk.damage);
    expect(["recover", "chase", "windup"]).toContain(c.state);
  });

  it("bắn xa: giữ khoảng cách, bắn đạn bolt chậm có vạch báo rect", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    const s = addEnemy(w, "shooter", 0, 3, 0, -1);
    run(w, 30);
    expect(Math.hypot(s.x - p.x, s.z - p.z)).toBeGreaterThan(3.2);
    const ev = run(w, 240);
    const tele = ofType(ev, "telegraph").find((t) => t.id === s.id)!;
    expect(tele.shape.kind).toBe("rect");
    const shots = ofType(ev, "spawn").filter((x) => x.kind === "projectile");
    expect(shots.length).toBeGreaterThan(0);
    expect(ofType(ev, "hit").some((h) => h.moveId === "bolt" && h.targetId === p.id)).toBe(true);
  });

  it("tinh anh có hai đòn: quét cung và đập đất hình tròn", () => {
    const w = makeWorld(3);
    w.cheats.godMode = true;
    addPlayer(w);
    addEnemy(w, "elite", 0, 2.5, 0, -1);
    const ev = run(w, 60 * 25);
    const kinds = new Set(ofType(ev, "telegraph").map((t) => `${t.attackId}:${t.shape.kind}`));
    expect(kinds).toEqual(new Set(["sweep:arc", "slam:circle"]));
  });
});
