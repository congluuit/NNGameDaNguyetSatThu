import { describe, expect, it } from "vitest";
import { getEnemyStats } from "../../data/enemies";
import { COMBAT } from "../../data/moves";
import { secondsToTicks } from "../core/constants";
import { Button } from "../core/input";
import { addEnemy, addPlayer, frame, makeWorld, ofType, run } from "../testkit";
import { hitEnemy, hitSpec } from "./damage";
import { spawnTypedProjectile } from "./projectiles";
import { shapeHitsCircle } from "./shapes";

describe("vùng trúng", () => {
  it("cung tròn: trong góc trúng, sau lưng trượt, chạm mép cạnh vẫn trúng", () => {
    const arc = { kind: "arc", radius: 2, angleDeg: 90 } as const;
    expect(shapeHitsCircle(arc, 0, 0, 0, 1, 0, 1.5, 0.3)).toBe(true);
    expect(shapeHitsCircle(arc, 0, 0, 0, 1, 0, -1.5, 0.3)).toBe(false);
    expect(shapeHitsCircle(arc, 0, 0, 0, 1, 0, 2.4, 0.3)).toBe(false);
    // Tâm ở 60 độ lệch (ngoài góc 45), nhưng thân to chạm cạnh.
    expect(shapeHitsCircle(arc, 0, 0, 0, 1, 1.3, 0.75, 0.6)).toBe(true);
    expect(shapeHitsCircle(arc, 0, 0, 0, 1, 1.3, 0.75, 0.1)).toBe(false);
  });

  it("hình tròn đặt lệch phía trước và hình chữ nhật", () => {
    const circle = { kind: "circle", radius: 1, forward: 2 } as const;
    expect(shapeHitsCircle(circle, 0, 0, 1, 0, 2.5, 0, 0.1)).toBe(true);
    expect(shapeHitsCircle(circle, 0, 0, 1, 0, -0.5, 0, 0.1)).toBe(false);
    const rect = { kind: "rect", length: 5, width: 1 } as const;
    expect(shapeHitsCircle(rect, 0, 0, 0, 1, 0.3, 4, 0.2)).toBe(true);
    expect(shapeHitsCircle(rect, 0, 0, 0, 1, 1.2, 4, 0.2)).toBe(false);
    expect(shapeHitsCircle(rect, 0, 0, 0, 1, 0, 5.5, 0.2)).toBe(false);
  });
});

function spec(damage: number): typeof hitSpec {
  Object.assign(hitSpec, {
    moveId: "test",
    damage,
    knockback: 6,
    stagger: 0.3,
    hitstop: 0.05,
    weight: 1,
    gauge: 0,
    markBonus: 0,
    dirX: 0,
    dirZ: 0,
  });
  return hitSpec;
}

describe("giáp cứng của tinh anh", () => {
  it("còn giáp: không choáng, không đẩy, máu mất một phần; vỡ giáp thì choáng dài rồi giáp hồi lại", () => {
    const w = makeWorld();
    w.cheats.godMode = true;
    addPlayer(w);
    const e = addEnemy(w, "elite", 0, 5, 0, -1);
    const stats = getEnemyStats("elite");
    const ev = () => w.drainEvents();
    ev();
    expect(e.armor).toBe(stats.armor);

    hitEnemy(w, undefined, 0, 0, 0, e, spec(30));
    let out = ev();
    let hit = ofType(out, "hit")[0]!;
    expect(hit.armored).toBe(true);
    expect(e.hp).toBe(stats.maxHp - Math.round(30 * COMBAT.armorHpRatio));
    expect(e.armor).toBe(stats.armor - 30);
    expect(e.kbX).toBe(0);
    expect(e.kbZ).toBe(0);
    expect(e.state).not.toBe("stagger");

    for (let i = 0; i < 3; i++) hitEnemy(w, undefined, 0, 0, 0, e, spec(30));
    out = ev();
    expect(ofType(out, "armorBreak")).toEqual([expect.objectContaining({ id: e.id })]);
    expect(e.armor).toBe(0);
    expect(e.state).toBe("stagger");
    expect(e.stateDuration).toBe(secondsToTicks(stats.armorBreakStaggerSec));

    const hpBefore = e.hp;
    hitEnemy(w, undefined, 0, 0, 0, e, spec(30));
    hit = ofType(ev(), "hit")[0]!;
    expect(hit.armored).toBe(false);
    expect(e.hp).toBe(hpBefore - 30);
    expect(e.kbZ).toBeGreaterThan(0);

    run(w, secondsToTicks(stats.armorRegenSec) + 2);
    expect(e.armor).toBe(stats.armor);
  });
});

describe("quái chết và pha sinh ra", () => {
  it("quái chết phát hit (killed), death, despawn killed trong cùng tick", () => {
    const w = makeWorld();
    addPlayer(w);
    const e = addEnemy(w, "swarm", 0, 1.4, 0, -1);
    e.hp = 1;
    const ev = run(w, 20, frame({ aimZ: 1, buttons: Button.Attack }));
    const mine = ev.filter(
      (x) => (x.type === "hit" && x.targetId === e.id) || ((x.type === "death" || x.type === "despawn") && x.id === e.id),
    );
    expect(mine.map((x) => x.type)).toEqual(["hit", "death", "despawn"]);
    expect(new Set(mine.map((x) => x.tick)).size).toBe(1);
    expect(mine[0]).toMatchObject({ killed: true });
    expect(mine[2]).toMatchObject({ reason: "killed" });
    expect(w.getEntity(e.id)).toBeUndefined();
  });

  it("quái mới sinh không nhận sát thương, không ra đòn trong pha spawn", () => {
    const w = makeWorld();
    const p = addPlayer(w);
    const e = w.spawnEnemy("swarm", 0, 1.3);
    const ev = run(w, 20, frame({ aimZ: 1, buttons: Button.Attack }));
    expect(ofType(ev, "hit").filter((h) => h.targetId === e.id)).toHaveLength(0);
    expect(ofType(ev, "telegraph")).toHaveLength(0);
    expect(e.state).toBe("spawn");
    expect(p.hp).toBe(p.maxHp);
    run(w, secondsToTicks(COMBAT.enemySpawnSec));
    expect(e.state).not.toBe("spawn");
  });
});

describe("đạn", () => {
  it("đạn không xuyên biến mất ở mục tiêu đầu, đạn xuyên trúng mỗi mục tiêu một lần", () => {
    const w = makeWorld();
    const p = addPlayer(w, 0, -10);
    const a = addEnemy(w, "dummy", 0, 0);
    const b = addEnemy(w, "dummy", 0, 3);
    // Đạn của quái (bolt) bắn vào người chơi.
    const bolt = spawnTypedProjectile(w, a.id, "monsters", "bolt", 0, -8, 0, -1)!;
    // Sóng kiếm của người chơi xuyên hai quái.
    spawnTypedProjectile(w, p.id, "heroes", "crescent", 0, -2, 0, 1);
    const ev = run(w, 60);
    const hits = ofType(ev, "hit");
    expect(hits.filter((h) => h.moveId === "bolt").map((h) => h.targetId)).toEqual([p.id]);
    expect(hits.filter((h) => h.moveId === "crescent").map((h) => h.targetId)).toEqual([a.id, b.id]);
    expect(w.getEntity(bolt.id)).toBeUndefined();
    expect(ofType(ev, "despawn").find((d) => d.id === bolt.id)?.reason).toBe("removed");
  });
});
