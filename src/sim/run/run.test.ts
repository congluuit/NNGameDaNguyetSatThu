import { describe, expect, it } from "vitest";
import { ENEMIES } from "../../data/enemies";
import { getHeroStats } from "../../data/heroes";
import { computeMods, getReward, MEND_HEAL_PCT, REWARD_TUNING } from "../../data/rewards";
import { ROOM_TUNING, STAGE_1_1 } from "../../data/stages";
import { secondsToTicks } from "../core/constants";
import type { SimEvent } from "../core/events";
import type { InputCommand } from "../core/input";
import { worldOptionsForStage } from "../core/scenario";
import { SNAPSHOT_VERSION, restoreWorld, snapshotWorld } from "../core/snapshot";
import { hitPlayer } from "../combat/damage";
import { findNonFinite, frame, makeRunWorld, ofType, passRoom, run, runBotCommand } from "../testkit";
import type { World } from "../core/world";
import { MEND_ID, applyReward, rollRewardChoices } from "./rewardOffer";

const REWARD_DELAY = Math.max(1, secondsToTicks(ROOM_TUNING.rewardDelaySec));
const HAS_BOSS = "boss" in ENEMIES;

/** Chạy tới khi có sự kiện loại type (tối đa max tick). */
function runUntil(w: World, type: SimEvent["type"], max = 1200, f = frame()): SimEvent[] {
  const out: SimEvent[] = [];
  for (let i = 0; i < max; i++) {
    w.step(f);
    const ev = w.drainEvents();
    out.push(...ev);
    if (ev.some((e) => e.type === type)) return out;
  }
  throw new Error(`Không thấy sự kiện ${type} sau ${max} tick`);
}

describe("lượt chơi: bắt đầu và một phòng", () => {
  it("start sinh người chơi, phát runStart rồi roomEnter phòng 0, người chơi ở mép -Z", () => {
    const w = makeRunWorld(11);
    const ev = w.drainEvents();
    const types = ev.map((e) => e.type);
    expect(types.indexOf("runStart")).toBeLessThan(types.indexOf("roomEnter"));
    expect(ofType(ev, "runStart")[0]).toMatchObject({ stageId: "1-1", roomTotal: 10, traits: STAGE_1_1.traits });
    const room0 = STAGE_1_1.rooms[0]!;
    expect(ofType(ev, "roomEnter")[0]).toMatchObject({ index: 0, total: 10, kind: "normal", halfSize: room0.halfSize });
    const s = w.run.state;
    expect(s.phase).toBe("fighting");
    expect(s.players[0]).toEqual({ rewards: {}, order: [], offer: null });
    expect(w.arenaHalfSize).toBe(room0.halfSize);
    const p = w.getPlayerEntity(0)!;
    expect(p.z).toBeCloseTo(-room0.halfSize + ROOM_TUNING.entryInset);
    expect(p.fz).toBe(1);
    // Hệ số phòng 0: tích trait, chưa tăng theo phòng.
    expect(s.enemySpeedMul).toBeCloseTo(1.12);
    expect(s.gaugeGainMul).toBeCloseTo(1.3);
    expect(s.enemyHpMul).toBeCloseTo(1);
  });

  it("dọn phòng, hồi máu, chào phần thưởng, chọn, mở cửa, bước vào cửa sang phòng kế", () => {
    const w = makeRunWorld(12);
    w.drainEvents();
    const p = w.getPlayerEntity(0)!;
    // Đợt đầu ra rồi mới dọn, để có quái thật.
    let ev = runUntil(w, "wave");
    expect(ofType(ev, "wave")[0]).toMatchObject({ index: 0, total: 2 });
    p.hp = 50;
    w.run.skipRoom();
    ev = run(w, 1);
    expect(ofType(ev, "roomClear")).toEqual([expect.objectContaining({ index: 0, kind: "normal" })]);
    expect(ofType(ev, "arenaClear")).toHaveLength(0);
    const heal = Math.round(REWARD_TUNING.healOnRoomClearPct * p.maxHp);
    expect(ofType(ev, "heal")).toEqual([expect.objectContaining({ id: p.id, amount: heal })]);
    expect(w.run.state.phase).toBe("reward");
    expect(w.run.state.stats.roomsCleared).toBe(1);

    ev = run(w, REWARD_DELAY - 1);
    expect(ofType(ev, "rewardOffer")).toHaveLength(0);
    ev = run(w, 1);
    const offer = ofType(ev, "rewardOffer");
    expect(offer).toHaveLength(1);
    expect(offer[0]!.rare).toBe(false);
    const choices = offer[0]!.choices;
    expect(new Set(choices.map((c) => c.rewardId)).size).toBe(3);
    for (const c of choices) expect(c.level).toBe(1);
    expect(w.run.state.players[0]!.offer).toEqual(choices);

    // Chưa chọn thì cửa chưa mở.
    ev = run(w, 30);
    expect(ofType(ev, "doorOpen")).toHaveLength(0);

    ev = run(w, 1, frame({ choice: 2 }));
    const picked = ofType(ev, "rewardPicked");
    expect(picked).toEqual([expect.objectContaining({ playerId: 0, entityId: p.id, rewardId: choices[1]!.rewardId, level: 1 })]);
    const rp = w.run.state.players[0]!;
    expect(rp.offer).toBeNull();
    expect(rp.rewards[choices[1]!.rewardId]).toBe(1);
    expect(rp.order).toEqual([choices[1]!.rewardId]);
    expect(p.mods).toEqual(computeMods(rp.rewards));
    const door = ofType(ev, "doorOpen");
    const half0 = STAGE_1_1.rooms[0]!.halfSize;
    expect(door).toEqual([expect.objectContaining({ x: 0, z: half0 - ROOM_TUNING.doorInset })]);
    expect(w.run.state.phase).toBe("door");
    // Thời gian chọn phần thưởng không tính vào stats.ticks.
    const ticksAtDoor = w.run.state.stats.ticks;

    ev = run(w, 60);
    expect(ofType(ev, "roomEnter")).toHaveLength(0);
    expect(w.run.state.stats.ticks).toBe(ticksAtDoor);

    p.x = 0.5;
    p.z = half0 - ROOM_TUNING.doorInset - 1;
    ev = run(w, 1);
    const enter = ofType(ev, "roomEnter");
    const room1 = STAGE_1_1.rooms[1]!;
    expect(enter).toEqual([expect.objectContaining({ index: 1, halfSize: room1.halfSize, kind: "normal" })]);
    expect(w.arenaHalfSize).toBe(room1.halfSize);
    expect(p.z).toBeCloseTo(-room1.halfSize + ROOM_TUNING.entryInset);
    expect(p.prevZ).toBe(p.z);
    expect(p.x).toBe(0);
    expect(p.prevX).toBe(0);
    expect(p.fx).toBe(0);
    expect(p.fz).toBe(1);
    expect(p.vx).toBe(0);
    expect(p.kbX).toBe(0);
    expect(w.run.state.enemyHpMul).toBeCloseTo(1 + STAGE_1_1.hpGrowthPerRoom);
    expect(w.run.state.enemyDamageMul).toBeCloseTo(1 + STAGE_1_1.damageGrowthPerRoom);
    expect(w.run.state.phase).toBe("fighting");
  });

  it("phòng tinh anh chào rare: lựa chọn lên 2 cấp (tối đa maxLevel)", () => {
    const w = makeRunWorld(13);
    for (let i = 0; i < 4; i++) passRoom(w);
    expect(w.run.state.roomIndex).toBe(4);
    expect(w.run.state.roomKind).toBe("elite");
    const before = { ...w.run.state.players[0]!.rewards };
    w.run.skipRoom();
    const ev = runUntil(w, "rewardOffer");
    const offer = ofType(ev, "rewardOffer")[0]!;
    expect(offer.rare).toBe(true);
    for (const c of offer.choices) {
      const def = getReward(c.rewardId)!;
      expect(c.level).toBe(Math.min((before[c.rewardId] ?? 0) + 2, def.maxLevel));
    }
  });

  it("bot đi qua phòng đầu bằng runBotCommand mà không cần công cụ thử", () => {
    const w = makeRunWorld(14);
    w.cheats.godMode = true;
    w.drainEvents();
    const cmd: InputCommand = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, buttons: 0 };
    const f = new Map([[0, cmd]]);
    let entered = 0;
    for (let t = 0; t < 60 * 120 && entered < 1; t++) {
      runBotCommand(w, cmd);
      w.step(f);
      for (const e of w.drainEvents()) if (e.type === "roomEnter") entered++;
    }
    expect(w.run.state.roomIndex).toBe(1);
  });
});

describe("phần thưởng", () => {
  it("nhặt cập nhật mods (object mới) và máu tối đa, hp cộng phần tăng thêm", () => {
    const w = makeRunWorld(21);
    const p = w.getPlayerEntity(0)!;
    const base = getHeroStats(p.heroId).maxHp;
    const oldMods = p.mods;
    p.hp = base - 10;
    w.run.grantReward(0, "vitality");
    expect(p.mods).not.toBe(oldMods);
    expect(p.mods.maxHpAdd).toBe(25);
    expect(p.maxHp).toBe(base + 25);
    expect(p.hp).toBe(base + 15);
    w.run.grantReward(0, "vitality");
    w.run.grantReward(0, "vitality");
    w.run.grantReward(0, "vitality");
    expect(w.run.state.players[0]!.rewards.vitality).toBe(3);
    expect(p.maxHp).toBe(base + 80);
    w.run.grantReward(0, "edge");
    expect(p.mods.damageMul).toBeCloseTo(1.1);
    expect(w.run.state.players[0]!.order).toEqual(["vitality", "edge"]);
    const picked = ofType(w.drainEvents(), "rewardPicked");
    expect(picked.map((e) => `${e.rewardId}:${e.level}`)).toEqual(["vitality:1", "vitality:2", "vitality:3", "edge:1"]);
  });

  it("vòng nguyên tố: mods.orbs là mảng mới mỗi lần nhặt", () => {
    const w = makeRunWorld(22);
    const p = w.getPlayerEntity(0)!;
    w.run.grantReward(0, "orb_fire");
    const orbs1 = p.mods.orbs;
    w.run.grantReward(0, "orb_ice");
    expect(p.mods.orbs).not.toBe(orbs1);
    expect(p.mods.orbs.map((o) => o.element)).toEqual(["fire", "ice"]);
  });

  it("mend hồi máu theo MEND_HEAL_PCT, không ghi vào bảng cấp", () => {
    const w = makeRunWorld(23);
    const p = w.getPlayerEntity(0)!;
    p.hp = 10;
    w.drainEvents();
    applyReward(w, p, w.run.state.players[0]!, MEND_ID, 1);
    const ev = w.drainEvents();
    expect(ofType(ev, "heal")).toEqual([expect.objectContaining({ amount: Math.round(MEND_HEAL_PCT * p.maxHp) })]);
    expect(ofType(ev, "rewardPicked")).toEqual([expect.objectContaining({ rewardId: MEND_ID, level: 1 })]);
    expect(w.run.state.players[0]!.rewards[MEND_ID]).toBeUndefined();
  });

  it("thiếu ứng viên thì bù bằng mend; không chào phần thưởng đã tối đa", () => {
    const w = makeRunWorld(24);
    const rp = { rewards: {} as Record<string, number>, order: [] as string[], offer: null };
    const all = rollRewardChoices(w.rng, rp, false, 200);
    const real = all.filter((c) => c.rewardId !== MEND_ID);
    expect(new Set(real.map((c) => c.rewardId)).size).toBe(real.length);
    for (const c of real) {
      rp.rewards[c.rewardId] = getReward(c.rewardId)!.maxLevel;
      expect(getReward(c.rewardId)!.instant).toBeFalsy();
    }
    expect(rollRewardChoices(w.rng, rp, true)).toEqual([
      { rewardId: MEND_ID, level: 1 },
      { rewardId: MEND_ID, level: 1 },
      { rewardId: MEND_ID, level: 1 },
    ]);
  });
});

describe("kết thúc lượt chơi", () => {
  it("thua khi mọi người chơi gục: runEnd victory false, sao toàn false, sau đó đứng yên", () => {
    const w = makeRunWorld(31);
    run(w, 5);
    const p = w.getPlayerEntity(0)!;
    hitPlayer(w, 0, p.x + 1, p.z, p, 99999, 0, 0, 2, "test");
    const ev = run(w, 1);
    const end = ofType(ev, "runEnd");
    expect(end).toEqual([expect.objectContaining({ victory: false, stars: [false, false, false] })]);
    expect(w.run.state.phase).toBe("defeat");
    expect(w.run.state.result).toEqual({ victory: false, stars: [false, false, false] });
    const ticks = w.run.state.stats.ticks;
    const later = run(w, 200);
    expect(ofType(later, "runEnd")).toHaveLength(0);
    expect(ofType(later, "roomClear")).toHaveLength(0);
    expect(w.run.state.stats.ticks).toBe(ticks);
  });

  it("thắng khi boss chết: xóa quái còn lại, roomClear rồi runEnd có sao", () => {
    const w = makeRunWorld(32);
    w.cheats.godMode = true;
    for (let i = 0; i < STAGE_1_1.rooms.length - 1; i++) passRoom(w);
    const s = w.run.state;
    expect(s.roomIndex).toBe(STAGE_1_1.rooms.length - 1);
    expect(s.roomKind).toBe("boss");
    expect(s.traitTimer).toBe(0);
    // Không phụ thuộc chỉ số boss thật: dừng director, dựng một con "boss" giả bằng tinh anh.
    w.director.paused = true;
    const boss = w.spawnEnemy("elite", 0, 5, 0);
    const minion = w.spawnEnemy("swarm", 3, 5, 0);
    s.bossId = boss.id;
    run(w, 10);
    expect(ofType(run(w, 400), "hazard")).toHaveLength(0);
    w.despawn(boss.id, "killed");
    w.drainEvents();
    const ev = run(w, 1);
    const clear = ofType(ev, "roomClear");
    expect(clear).toEqual([expect.objectContaining({ index: 9, kind: "boss" })]);
    expect(ofType(ev, "despawn")).toEqual([expect.objectContaining({ id: minion.id, reason: "removed" })]);
    const end = ofType(ev, "runEnd");
    expect(end).toHaveLength(1);
    expect(end[0]!.victory).toBe(true);
    expect(end[0]!.stars).toEqual([true, true, true]);
    expect(end[0]!.stats.roomsCleared).toBe(10);
    const types = ev.map((e) => e.type);
    expect(types.indexOf("roomClear")).toBeLessThan(types.indexOf("runEnd"));
    expect(s.phase).toBe("victory");
    expect(s.bossId).toBe(0);
    expect(ofType(ev, "rewardOffer")).toHaveLength(0);
    expect(ofType(run(w, 100), "runEnd")).toHaveLength(0);
  });

  it("sao thời gian và sát thương nhận theo stats", () => {
    const w = makeRunWorld(33);
    for (let i = 0; i < STAGE_1_1.rooms.length - 1; i++) passRoom(w);
    w.director.paused = true;
    w.run.state.stats.ticks = 601 * 60;
    w.run.state.stats.damageTaken = 500;
    w.run.skipRoom();
    const end = ofType(run(w, 1), "runEnd")[0]!;
    expect(end.stars).toEqual([true, false, false]);
  });
});

describe("snapshot của lượt chơi", () => {
  /** Chạy bot n tick, trả về JSON các sự kiện. */
  function botRun(w: World, n: number): string {
    const cmd: InputCommand = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, buttons: 0 };
    const f = new Map([[0, cmd]]);
    const events: unknown[] = [];
    for (let i = 0; i < n; i++) {
      runBotCommand(w, cmd);
      w.step(f);
      events.push(...w.drainEvents());
    }
    return JSON.stringify(events);
  }

  function makeBotWorld(seed: number): World {
    const w = makeRunWorld(seed);
    w.cheats.godMode = true;
    w.run.grantReward(0, "orb_fire");
    w.run.grantReward(0, "afterimage");
    w.drainEvents();
    return w;
  }

  it("chụp ở nhiều thời điểm (đang đánh, chọn thưởng, qua cửa) rồi khôi phục chạy tiếp ra y hệt", () => {
    const TOTAL = 3600;
    const full = makeBotWorld(777);
    const fullEvents: string[] = [];
    const marks = [500, 1400, 2300];
    let done = 0;
    for (const m of marks) {
      fullEvents.push(botRun(full, m - done));
      done = m;
    }
    fullEvents.push(botRun(full, TOTAL - done));
    const fullSnap = JSON.stringify(snapshotWorld(full));
    // Lượt chơi có tiến triển: đã qua ít nhất một phòng.
    expect(full.run.state.stats.roomsCleared).toBeGreaterThanOrEqual(1);

    for (let k = 0; k < marks.length; k++) {
      const half = makeBotWorld(777);
      botRun(half, marks[k]!);
      const snap = structuredClone(snapshotWorld(half));
      expect(snap.version).toBe(SNAPSHOT_VERSION);
      const resumed = restoreWorld(JSON.parse(JSON.stringify(snap)), worldOptionsForStage(STAGE_1_1, 0));
      expect(resumed.arenaHalfSize).toBe(half.arenaHalfSize);
      expect(resumed.run.state).toEqual(half.run.state);
      expect(resumed.hazards).toEqual(half.hazards);
      expect(resumed.director.arenaConfig).toEqual(half.director.arenaConfig);
      const tail = botRun(resumed, TOTAL - marks[k]!);
      expect(tail).toBe(fullEvents.slice(k + 1).reduce((a, b) => joinJsonArrays(a, b)));
      expect(JSON.stringify(snapshotWorld(resumed))).toBe(fullSnap);
    }
  });

  it("snapshot chép sâu mods, run và hazards", () => {
    const w = makeBotWorld(5);
    botRun(w, 400);
    const s = snapshotWorld(w);
    const live = w.getPlayerEntity(0)!;
    const sp = s.entities.find((e) => e.kind === "player")!;
    expect("mods" in sp).toBe(true);
    if (!("mods" in sp)) return;
    expect(sp.mods).toEqual(live.mods);
    expect(sp.mods).not.toBe(live.mods);
    expect(sp.mods.orbs).not.toBe(live.mods.orbs);
    expect(s.run).toEqual(w.run.state);
    expect(s.run).not.toBe(w.run.state);
    expect(s.run.stats).not.toBe(w.run.state.stats);
    expect(s.nextHazardId).toBe(w.nextHazardId);
    expect(s.arenaHalfSize).toBe(w.arenaHalfSize);
    expect(structuredClone(s)).toEqual(s);
  });
});

/** Nối hai chuỗi JSON mảng thành một chuỗi JSON mảng. */
function joinJsonArrays(a: string, b: string): string {
  if (a === "[]") return b;
  if (b === "[]") return a;
  return `${a.slice(0, -1)},${b.slice(1)}`;
}

describe("bot chạy trọn lượt", () => {
  it("godMode: qua đủ 10 phòng tới victory, không kẹt, không NaN, không arenaClear", () => {
    const w = makeRunWorld(2025);
    w.cheats.godMode = true;
    w.cheats.noCooldown = true;
    w.drainEvents();
    const cmd: InputCommand = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, buttons: 0 };
    const f = new Map([[0, cmd]]);
    const entered: number[] = [0];
    let arenaClear = 0;
    let offers = 0;
    let picks = 0;
    let roomStart = 0;
    for (let t = 0; t < 60 * 60 * 20; t++) {
      const s = w.run.state;
      if (s.phase === "victory" || s.phase === "defeat") break;
      if (s.phase === "fighting" && s.roomKind === "boss" && !HAS_BOSS) w.run.skipRoom();
      runBotCommand(w, cmd);
      w.step(f);
      for (const e of w.drainEvents()) {
        if (e.type === "roomEnter") {
          entered.push(e.index);
          roomStart = w.tick;
        }
        if (e.type === "arenaClear") arenaClear++;
        if (e.type === "rewardOffer") offers++;
        if (e.type === "rewardPicked") picks++;
      }
      if (w.tick - roomStart > 60 * 240) throw new Error(`Kẹt ở phòng ${s.roomIndex}, pha ${s.phase}`);
      for (const e of w.entities()) {
        const bad = findNonFinite(e);
        if (bad) throw new Error(`NaN ở trường ${bad} của thực thể ${e.id} tick ${w.tick}`);
      }
    }
    const s = w.run.state;
    expect(s.phase).toBe("victory");
    expect(entered).toEqual([...Array(10).keys()]);
    expect(s.stats.roomsCleared).toBe(10);
    expect(s.stats.kills).toBeGreaterThan(50);
    expect(arenaClear).toBe(0);
    expect(offers).toBe(9);
    expect(picks).toBe(9);
    expect(s.players[0]!.order.length).toBeGreaterThan(0);
  }, 120_000);
});
