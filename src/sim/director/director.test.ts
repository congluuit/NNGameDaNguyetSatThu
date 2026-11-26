import { describe, expect, it } from "vitest";
import { TRIAL_ARENA } from "../../data/arenas";
import { DEFAULT_HERO } from "../../data/heroes";
import { secondsToTicks } from "../core/constants";
import type { SimEvent } from "../core/events";
import type { InputCommand } from "../core/input";
import { restartTrial, setupTrial } from "../core/scenario";
import { botCommand, findNonFinite, makeWorld, ofType } from "../testkit";

const PLAYERS = [{ playerId: 0, heroId: DEFAULT_HERO }];

describe("director và sân thử", () => {
  it("bot bật godMode dọn hết các đợt tới arenaClear, không có NaN", () => {
    const w = makeWorld(2024);
    w.cheats.godMode = true;
    w.cheats.noCooldown = true;
    setupTrial(w, TRIAL_ARENA, PLAYERS);
    const cmd: InputCommand = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, buttons: 0 };
    const frame = new Map([[0, cmd]]);
    const waves: SimEvent[] = [];
    let cleared = false;
    let maxEnemies = 0;
    let kills = 0;
    for (let t = 0; t < 60 * 600 && !cleared; t++) {
      botCommand(w, cmd);
      w.step(frame);
      for (const e of w.drainEvents()) {
        if (e.type === "wave") waves.push(e);
        if (e.type === "arenaClear") cleared = true;
        if (e.type === "death") kills++;
      }
      let enemies = 0;
      for (const e of w.entities()) {
        if (e.kind === "enemy") enemies++;
        const bad = findNonFinite(e);
        if (bad) throw new Error(`NaN ở trường ${bad} của thực thể ${e.id} tick ${w.tick}`);
      }
      maxEnemies = Math.max(maxEnemies, enemies);
    }
    expect(cleared).toBe(true);
    const total = TRIAL_ARENA.waves.length;
    expect(waves.map((e) => (e.type === "wave" ? e.index : -1))).toEqual([...Array(total).keys()]);
    const spawned = TRIAL_ARENA.waves.reduce((s, wv) => s + wv.groups.reduce((a, g) => a + g.count, 0), 0);
    expect(kills).toBe(spawned);
    expect(maxEnemies).toBeGreaterThanOrEqual(30);
    expect(w.director.phase).toBe("clear");
  });

  it("nghỉ giữa hai đợt rồi mới sang đợt kế", () => {
    const w = makeWorld(5);
    setupTrial(w, TRIAL_ARENA, PLAYERS);
    const first = secondsToTicks(TRIAL_ARENA.firstWaveDelaySec);
    for (let i = 0; i < first; i++) w.step();
    let ev = w.drainEvents();
    expect(ofType(ev, "wave")).toEqual([expect.objectContaining({ index: 0, total: TRIAL_ARENA.waves.length })]);
    // Xóa sạch quái đợt 0 bằng tay: director phải chờ waveRestSec rồi mới sang đợt 1.
    for (const e of Array.from(w.entities())) if (e.kind === "enemy") w.despawn(e.id, "removed");
    w.step();
    expect(w.director.phase).toBe("rest");
    const rest = secondsToTicks(TRIAL_ARENA.waveRestSec);
    for (let i = 0; i < rest - 1; i++) w.step();
    ev = w.drainEvents();
    expect(ofType(ev, "wave")).toHaveLength(0);
    w.step();
    expect(ofType(w.drainEvents(), "wave")).toEqual([expect.objectContaining({ index: 1 })]);
  });

  it("quái sinh ở rìa sân quanh người chơi, trong sân", () => {
    const w = makeWorld(9);
    setupTrial(w, TRIAL_ARENA, PLAYERS);
    w.director.skipWave();
    const lim = TRIAL_ARENA.halfSize;
    let n = 0;
    for (const e of w.entities()) {
      if (e.kind !== "enemy") continue;
      n++;
      expect(Math.abs(e.x)).toBeLessThan(lim);
      expect(Math.abs(e.z)).toBeLessThan(lim);
      expect(Math.hypot(e.x, e.z)).toBeGreaterThan(TRIAL_ARENA.spawnRingMin - TRIAL_ARENA.packSpread - 0.01);
      expect(e.wave).toBe(0);
      expect(e.state).toBe("spawn");
    }
    expect(n).toBe(TRIAL_ARENA.waves[0]!.groups[0]!.count);
  });

  it("paused thì đứng yên, skipWave bỏ đợt hiện tại", () => {
    const w = makeWorld(7);
    setupTrial(w, TRIAL_ARENA, PLAYERS);
    w.director.paused = true;
    for (let i = 0; i < 300; i++) w.step();
    expect(w.director.waveIndex).toBe(-1);
    w.director.paused = false;
    w.director.skipWave();
    expect(w.director.waveIndex).toBe(0);
    w.director.skipWave();
    expect(w.director.waveIndex).toBe(1);
    const ev = w.drainEvents();
    expect(ofType(ev, "despawn").filter((d) => d.reason === "removed")).toHaveLength(
      TRIAL_ARENA.waves[0]!.groups.reduce((a, g) => a + g.count, 0),
    );
    for (const e of w.entities()) if (e.kind === "enemy") expect(e.wave).toBe(1);
    expect(w.director.waveTotal).toBe(TRIAL_ARENA.waves.length);
  });

  it("restartTrial hủy mọi thứ có phát sự kiện, dựng lại người chơi và director", () => {
    const w = makeWorld(11);
    setupTrial(w, TRIAL_ARENA, PLAYERS);
    for (let i = 0; i < 200; i++) w.step();
    const before = Array.from(w.entities()).map((e) => e.id);
    w.drainEvents();
    restartTrial(w, TRIAL_ARENA, PLAYERS);
    const ev = w.drainEvents();
    expect(ofType(ev, "despawn").map((d) => d.id).sort((a, b) => a - b)).toEqual(before.sort((a, b) => a - b));
    expect(ofType(ev, "spawn")).toHaveLength(1);
    expect(w.entityCount).toBe(1);
    expect(w.getPlayerEntity(0)?.hp).toBe(w.getPlayerEntity(0)?.maxHp);
    expect(w.director.waveIndex).toBe(-1);
    expect(w.director.phase).toBe("rest");
  });
});
