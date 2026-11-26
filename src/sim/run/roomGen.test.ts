import { describe, expect, it } from "vitest";
import { SPAWN_COST, STAGE_1_1 } from "../../data/stages";
import type { RoomSpec } from "../../data/stages";
import { Rng } from "../core/rng";
import { generateRoomWaves, roomArena, roomSeed, spentBudget } from "./roomGen";

describe("sinh phòng", () => {
  it("cùng seed cho cùng danh sách đợt, khác seed thì khác", () => {
    for (const room of STAGE_1_1.rooms) {
      const a = generateRoomWaves(room, new Rng(42));
      const b = generateRoomWaves(room, new Rng(42));
      expect(b).toEqual(a);
    }
    const room = STAGE_1_1.rooms[7]!;
    const outs = new Set<string>();
    for (let s = 0; s < 8; s++) outs.add(JSON.stringify(generateRoomWaves(room, new Rng(s))));
    expect(outs.size).toBeGreaterThan(1);
  });

  it("tiêu đúng ngân sách, đúng pool, không vượt maxPerWave, mỗi đợt có quái", () => {
    for (let seed = 1; seed <= 40; seed++) {
      STAGE_1_1.rooms.forEach((room, ri) => {
        const waves = generateRoomWaves(room, new Rng(roomSeed(seed, ri)));
        expect(waves).toHaveLength(Math.max(1, room.waves));
        const spent = spentBudget(waves);
        expect(spent).toBeLessThanOrEqual(room.budget + 1e-6);
        // Phần dư nhỏ hơn giá con đắt nhất còn mua được (swarm chạm maxPerWave thì dư tới 2.5).
        if (room.budget > 0) expect(spent).toBeGreaterThan(room.budget - 2.5 - 1e-6);
        const fixedNames = new Set((room.fixed ?? []).map((f) => f.archetype));
        waves.forEach((w, wi) => {
          const total = w.groups.reduce((a, g) => a + g.count, 0);
          expect(total).toBeGreaterThan(0);
          const per: Record<string, number> = {};
          for (const g of w.groups) {
            expect(g.count).toBeGreaterThan(0);
            expect(g.packSize).toBeGreaterThan(0);
            if (fixedNames.has(g.archetype)) {
              expect(wi).toBe(waves.length - 1);
              expect(g.packSize).toBe(1);
              continue;
            }
            expect(room.pool[g.archetype]).toBeGreaterThan(0);
            const c = SPAWN_COST[g.archetype]!;
            expect(g.count).toBeLessThanOrEqual(c.packMax);
            per[g.archetype] = (per[g.archetype] ?? 0) + g.count;
          }
          for (const [t, n] of Object.entries(per)) expect(n).toBeLessThanOrEqual(SPAWN_COST[t]!.maxPerWave);
        });
        // Quái cố định đủ số lượng ở đợt cuối.
        for (const f of room.fixed ?? []) {
          const last = waves[waves.length - 1]!;
          const n = last.groups.filter((g) => g.archetype === f.archetype).reduce((a, g) => a + g.count, 0);
          expect(n).toBe(f.count);
        }
      });
    }
  });

  it("đợt sau nặng hơn đợt đầu", () => {
    const room = STAGE_1_1.rooms[7]!;
    let heavier = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const waves = generateRoomWaves(room, new Rng(seed));
      if (spentBudget([waves[waves.length - 1]!]) > spentBudget([waves[0]!])) heavier++;
    }
    expect(heavier).toBeGreaterThanOrEqual(18);
  });

  it("phòng boss ngân sách 0 chỉ có quái cố định", () => {
    const boss = STAGE_1_1.rooms[STAGE_1_1.rooms.length - 1]!;
    const waves = generateRoomWaves(boss, new Rng(7));
    expect(waves).toEqual([{ groups: [{ archetype: "boss", count: 1, packSize: 1 }] }]);
  });

  it("ngân sách nhỏ vẫn có ít nhất một con mỗi đợt, loại quá đắt bị bỏ", () => {
    const tiny: RoomSpec = { kind: "normal", halfSize: 12, waves: 3, budget: 2, pool: { charger: 1, swarm: 1 } };
    const waves = generateRoomWaves(tiny, new Rng(3));
    for (const w of waves) {
      expect(w.groups.length).toBeGreaterThan(0);
      for (const g of w.groups) expect(g.archetype).toBe("swarm");
    }
  });

  it("ArenaConfig của phòng lấy cỡ phòng và tham số ROOM_TUNING", () => {
    const room = STAGE_1_1.rooms[2]!;
    const waves = generateRoomWaves(room, new Rng(1));
    const a = roomArena(room, waves);
    expect(a.halfSize).toBe(room.halfSize);
    expect(a.gridCellSize).toBe(2);
    expect(a.waves).toBe(waves);
    expect(a.enemyCount).toBe(0);
  });
});
