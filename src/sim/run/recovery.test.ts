import { describe, expect, it } from "vitest";
import { RECOVERY } from "../../data/recovery";
import { REWARD_TUNING } from "../../data/rewards";
import { STAGE_1_1 } from "../../data/stages";
import { SIM_HZ, secondsToTicks } from "../core/constants";
import type { PlayerEntity } from "../core/entity";
import { worldOptionsForStage } from "../core/scenario";
import { restoreWorld, snapshotWorld } from "../core/snapshot";
import type { World } from "../core/world";
import { hitEnemy, hitPlayer, hitSpec } from "../combat/damage";
import { addEnemy, addPlayer, frame, makeRunWorld, makeWorld, ofType, passRoom, run } from "../testkit";

/** Sân thử không có đợt quái: chỉ có người chơi (và quái tự thêm). */
function quietWorld(): { w: World; p: PlayerEntity } {
  const w = makeWorld(5);
  w.director.paused = true;
  const p = addPlayer(w);
  return { w, p };
}

/** Quái đánh người chơi damage máu (sân thử: hệ số phòng là 1). */
function hurt(w: World, p: PlayerEntity, damage: number): void {
  p.invulnTicks = 0;
  hitPlayer(w, 0, p.x, p.z - 1, p, damage, 0, 0, 1, "test");
}

/** Người chơi đánh trúng quái một đòn (weight 1 là đòn chủ động, 0 là vòng nguyên tố). */
function strike(w: World, p: PlayerEntity, weight: 0 | 1): void {
  const e = addEnemy(w, "dummy", p.x, p.z + 1.5);
  Object.assign(hitSpec, { moveId: "test", damage: 1, knockback: 0, stagger: 0, hitstop: 0, weight, gauge: 0, markBonus: 0, dirX: 0, dirZ: 0 });
  hitEnemy(w, p, p.id, p.x, p.z, e, hitSpec);
}

describe("hồi dần", () => {
  it("vừa mất máu thì chờ regenDelaySec, sau đó hồi regenPctPerSec máu tối đa mỗi giây", () => {
    const { w, p } = quietWorld();
    hurt(w, p, 60);
    p.rallyHp = 0;
    const start = p.hp;
    const delay = secondsToTicks(RECOVERY.regenDelaySec);
    run(w, delay - 1);
    expect(p.hp).toBe(start);

    const ev = run(w, 10 * SIM_HZ + 1);
    const gained = p.hp - start;
    const expected = p.maxHp * RECOVERY.regenPctPerSec * 10;
    expect(gained).toBeGreaterThanOrEqual(Math.floor(expected) - 1);
    expect(gained).toBeLessThanOrEqual(Math.ceil(expected));
    const heals = ofType(ev, "heal");
    expect(heals.length).toBeGreaterThan(0);
    for (const h of heals) expect(h.source).toBe("regen");
  });

  it("trúng đòn giữa chừng thì đếm lại từ đầu", () => {
    const { w, p } = quietWorld();
    hurt(w, p, 40);
    run(w, secondsToTicks(RECOVERY.regenDelaySec) - 10);
    hurt(w, p, 10);
    const hp = p.hp;
    run(w, secondsToTicks(RECOVERY.regenDelaySec) - 1);
    expect(p.hp).toBe(hp);
  });

  it("máu đầy thì không dồn phần lẻ, đã gục thì không hồi", () => {
    const { w, p } = quietWorld();
    run(w, 120);
    expect(p.hp).toBe(p.maxHp);
    expect(p.regenAcc).toBe(0);

    hurt(w, p, p.maxHp + 50);
    expect(p.action).toBe("dead");
    run(w, secondsToTicks(RECOVERY.regenDelaySec) + 5 * SIM_HZ);
    expect(p.hp).toBe(0);
    expect(p.rallyHp).toBe(0);
  });
});

describe("Huyết Ảnh", () => {
  it("mất máu thì một phần thành vệt ảnh, đòn chủ động trúng quái lấy lại rallyPerHitPct, vòng nguyên tố thì không", () => {
    const { w, p } = quietWorld();
    hurt(w, p, 40);
    expect(p.rallyHp).toBeCloseTo(40 * RECOVERY.rallyRatio);
    const hp = p.hp;
    const rally = p.rallyHp;

    strike(w, p, 0);
    expect(p.hp).toBe(hp);

    w.drainEvents();
    strike(w, p, 1);
    const per = Math.max(1, Math.round(p.maxHp * RECOVERY.rallyPerHitPct));
    expect(p.hp).toBe(hp + per);
    expect(p.rallyHp).toBeCloseTo(rally - per);
    expect(ofType(w.drainEvents(), "heal")).toEqual([expect.objectContaining({ id: p.id, amount: per, source: "rally" })]);

    // Đánh tiếp tới khi hết vệt: lấy lại đúng phần ảnh, không hơn.
    for (let i = 0; i < 100; i++) strike(w, p, 1);
    expect(p.rallyHp).toBe(0);
    expect(p.hp).toBe(hp + Math.ceil(rally));
  });

  it("vệt giữ rallyHoldSec rồi tụt rallyDecayPctPerSec máu tối đa mỗi giây", () => {
    const { w, p } = quietWorld();
    hurt(w, p, 120);
    const rally = p.rallyHp;
    run(w, secondsToTicks(RECOVERY.rallyHoldSec));
    expect(p.rallyHp).toBeCloseTo(rally);
    run(w, SIM_HZ);
    expect(p.rallyHp).toBeCloseTo(rally - p.maxHp * RECOVERY.rallyDecayPctPerSec, 4);
    run(w, 10 * SIM_HZ);
    expect(p.rallyHp).toBe(0);
  });

  it("hp + rallyHp không vượt máu tối đa khi được hồi từ nguồn khác", () => {
    const { w, p } = quietWorld();
    hurt(w, p, 40);
    p.hp = p.maxHp - 5;
    run(w, 1);
    expect(p.hp + p.rallyHp).toBeLessThanOrEqual(p.maxHp);
  });
});

describe("nghỉ chân sau khi dọn phòng", () => {
  it("phòng sạch thì hồi thêm tới calmCapPct trong lúc chọn phần thưởng, chờ lâu cũng không hơn", () => {
    const w = makeRunWorld(21);
    w.drainEvents();
    const p = w.getPlayerEntity(0)!;
    p.hp = 40;
    w.run.skipRoom();
    run(w, 1);
    expect(w.run.state.phase).toBe("reward");
    const afterClear = 40 + Math.round(REWARD_TUNING.healOnRoomClearPct * p.maxHp);
    expect(p.hp).toBe(afterClear);

    // Không chọn phần thưởng, đứng 30 giây: chỉ được đúng phần nghỉ chân.
    run(w, 30 * SIM_HZ);
    expect(w.run.state.phase).toBe("reward");
    const cap = p.maxHp * RECOVERY.calmCapPct;
    expect(p.hp - afterClear).toBeGreaterThanOrEqual(Math.floor(cap) - 1);
    expect(p.hp - afterClear).toBeLessThanOrEqual(Math.ceil(cap));
    // Đầy trần trong vài giây (calmCapPct / calmPctPerSec), không bắt người chơi đứng chờ lâu.
    expect(RECOVERY.calmCapPct / RECOVERY.calmPctPerSec).toBeLessThan(5);
  });

  it("phòng ngay trước boss nghỉ chân lâu hơn", () => {
    const w = makeRunWorld(22);
    w.drainEvents();
    const bossAt = STAGE_1_1.rooms.findIndex((r) => r.kind === "boss");
    while (w.run.state.roomIndex < bossAt - 1) passRoom(w);
    const p = w.getPlayerEntity(0)!;
    p.hp = 20;
    p.rallyHp = 0;
    w.run.skipRoom();
    run(w, 1);
    const afterClear = p.hp;
    run(w, 30 * SIM_HZ);
    const cap = p.maxHp * RECOVERY.calmCapBeforeBossPct;
    expect(p.hp - afterClear).toBeGreaterThanOrEqual(Math.floor(cap) - 1);
    expect(p.hp - afterClear).toBeLessThanOrEqual(Math.ceil(cap));
  });

  it("trạng thái hồi máu đi theo snapshot", () => {
    const w = makeRunWorld(23);
    const p = w.getPlayerEntity(0)!;
    hurt(w, p, 40);
    run(w, 30, frame());
    const copy = restoreWorld(snapshotWorld(w), worldOptionsForStage(STAGE_1_1, 23));
    const q = copy.getPlayerEntity(0)!;
    expect(q.rallyHp).toBe(p.rallyHp);
    expect(q.rallyHoldTicks).toBe(p.rallyHoldTicks);
    expect(q.regenDelayTicks).toBe(p.regenDelayTicks);
  });
});
