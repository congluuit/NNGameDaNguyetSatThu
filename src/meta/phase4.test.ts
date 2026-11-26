import { afterEach, describe, expect, it } from "vitest";
import { CHAPTERS, ECONOMY } from "../data/chapters";
import { CHESTS, CHEST_LIST } from "../data/chests";
import type { ChestDef } from "../data/chests";
import { CODEX_ENEMIES } from "../data/codex";
import { DROP_TABLE, EQUIP_LIST, EQUIP_TUNING, RARITIES } from "../data/equipment";
import type { ItemInstance, Rarity } from "../data/equipment";
import { MEMORY_LIST } from "../data/memories";
import { STAGES } from "../data/stages";
import { emptyRunStats } from "../sim/run/runState";
import type { RunStats } from "../sim/run/runState";
import { encodeExport } from "./codec";
import {
  chapterMaxStars,
  chestCost,
  chestRates,
  createMeta,
  latestUnlockedStage,
  memoryProgress,
  unlockedMemories,
} from "./index";
import { rarityRank, salvageGold } from "./items";
import { bagCount, elitesCleared } from "./progress";
import { newSave, parseSave } from "./save";
import { memoryStorage } from "./index";
import { SAVE_VERSION } from "./types";
import type { MetaApi, SaveData } from "./types";

/*
 * Test phần Phase 4 của tầng meta: file lưu bản 2, mở khóa chapter, codex, mảnh ký ức, rương.
 * Kỳ vọng tính từ src/data để cân lại số không làm đỏ test.
 */

const SEED = 2024;
const EPIC = RARITIES.indexOf("epic");
const ALL_STAGES = CHAPTERS.flatMap((c) => c.stages);

function stats(p: Partial<RunStats> = {}): RunStats {
  return { ...emptyRunStats(), ...p };
}

function fullWin(stageId: string, extra: Partial<RunStats> = {}): RunStats {
  return stats({ kills: 80, roomsCleared: STAGES[stageId]!.rooms.length, ticks: 15000, ...extra });
}

const ALL3 = [true, true, true];

async function metaWith(edit: (d: SaveData) => void, seed = SEED): Promise<MetaApi> {
  const d = newSave(seed);
  edit(d);
  return createMeta(memoryStorage(JSON.stringify(d)), { seed, saveDelayMs: 5 });
}

/** Đánh dấu đã qua (1 lần, đủ sao) mọi stage đứng trước `stageId` theo thứ tự CHAPTERS. */
function clearBefore(d: SaveData, stageId: string): void {
  for (const id of ALL_STAGES) {
    if (id === stageId) return;
    d.stages[id] = { stars: STAGES[id]!.stars.map(() => true), clears: 1, bestTicks: 1000 };
  }
}

/** Bỏ các trường bản 2 để có một file lưu bản 1. */
function asV1(d: SaveData): Record<string, unknown> {
  const { codex: _c, chest: _ch, seen: _s, ...rest } = d;
  return { ...rest, version: 1 };
}

function item(uid: number, defId: string, rarity: Rarity = "common", level = 1): ItemInstance {
  return { uid, defId, rarity, level, subs: [] };
}

/** Thêm tạm một rương thử vào CHESTS (xóa sau mỗi test). */
const tempChests: string[] = [];
function addChest(c: Partial<ChestDef> & { id: string }): void {
  CHESTS[c.id] = { name: "", desc: "", cost: 1, cost10: 10, weights: [1, 0, 0, 0, 0], tenGuarantee: 2, pityEpic: 1000, ...c };
  tempChests.push(c.id);
}

afterEach(() => {
  for (const id of tempChests.splice(0)) delete CHESTS[id];
});

const CHEST = CHEST_LIST[0]!;

describe("file lưu bản 2", () => {
  it("file mới có codex, rương, đã xem rỗng; đồ khởi đầu đã vào codex", () => {
    const d = newSave(SEED);
    expect(d.version).toBe(SAVE_VERSION);
    expect(d.codex.kills).toEqual({});
    expect(d.codex.memories).toEqual({});
    expect(d.chest).toEqual({ opened: 0, sinceEpic: 0 });
    expect(d.seen).toEqual({});
    for (const it of d.items) expect(d.codex.items[it.defId]).toBe(rarityRank(it.rarity));
  });

  it("nâng bản 1 lên bản 2 không mất gì, codex.items lấy từ đồ đang giữ", () => {
    const d = newSave(SEED);
    d.gold = 1234;
    d.crystal = 77;
    d.items.push(item(d.nextUid++, "clawWraps", "rare", 4), item(d.nextUid++, "clawWraps", "fine"), item(d.nextUid++, "moonShard", "epic"));
    d.sigils = { core: 2 };
    d.stages = { "1-1": { stars: [true, false, true], clears: 3, bestTicks: 9000 } };
    d.milestones = { "1:3": true };
    d.runs = 5;
    const v1 = asV1(d);
    const up = parseSave(JSON.stringify(v1))!;
    expect(up).not.toBeNull();
    expect(up.version).toBe(SAVE_VERSION);
    const { codex, chest, seen, version: _v, ...restUp } = up;
    const { version: _v1, ...restV1 } = v1;
    expect(restUp).toEqual(restV1);
    expect(chest).toEqual({ opened: 0, sinceEpic: 0 });
    expect(seen).toEqual({});
    expect(codex.kills).toEqual({});
    expect(codex.memories).toEqual({});
    expect(codex.items).toEqual({
      moonSickles: 0,
      shadeHood: 0,
      clawWraps: rarityRank("rare"),
      moonShard: rarityRank("epic"),
    });
  });

  it("chuỗi xuất bản 1 vẫn nhập được", async () => {
    const d = newSave(SEED);
    d.gold = 999;
    d.stages = { "1-1": { stars: [true, true, true], clears: 1, bestTicks: 5000 } };
    const s = encodeExport(JSON.stringify(asV1(d)));
    const m = await createMeta(memoryStorage(), { seed: 7, saveDelayMs: 5 });
    expect(m.importString(s)).toEqual({ ok: true });
    expect(m.data.version).toBe(SAVE_VERSION);
    expect(m.data.gold).toBe(999);
    expect(m.data.items).toEqual(d.items);
    expect(m.stageRecord("1-1")).toEqual(d.stages["1-1"]);
    expect(m.itemSeen("moonSickles")).toBe(0);
    expect(m.data.chest).toEqual({ opened: 0, sinceEpic: 0 });
    // Xuất lại bản 2 rồi nhập ra y hệt.
    const b = await createMeta(memoryStorage(), { seed: 8 });
    expect(b.importString(m.exportString())).toEqual({ ok: true });
    expect(b.data).toEqual(m.data);
  });

  it("sửa lành trường bản 2 sai kiểu", () => {
    const d = newSave(SEED) as unknown as Record<string, unknown>;
    d.codex = {
      kills: { swarm: -3, shooter: 5.7, charger: "nhiều", boss: 2 },
      items: { moonSickles: 99, khongCo: 1, bloodFangs: "x", inkGrips: -4 },
      memories: { "m1-e1": true, khongCo: true, "m1-e2": 1 },
    };
    d.chest = { opened: "x", sinceEpic: 3.5 };
    d.seen = { a: true, b: false, c: "yes" };
    const h = parseSave(JSON.stringify(d))!;
    expect(h.codex.kills).toEqual({ shooter: 5, boss: 2 });
    expect(h.codex.items).toEqual({ moonSickles: RARITIES.length - 1, inkGrips: 0, shadeHood: 0 });
    expect(h.codex.memories).toEqual({ "m1-e1": true });
    expect(h.chest).toEqual({ opened: 0, sinceEpic: 3 });
    expect(h.seen).toEqual({ a: true });

    for (const bad of [null, "x", [], 5]) {
      const e = newSave(SEED) as unknown as Record<string, unknown>;
      e.codex = bad;
      e.chest = bad;
      e.seen = bad;
      const r = parseSave(JSON.stringify(e))!;
      expect(r.codex.kills).toEqual({});
      expect(r.codex.items).toEqual(newSave(SEED).codex.items);
      expect(r.chest).toEqual({ opened: 0, sinceEpic: 0 });
      expect(r.seen).toEqual({});
    }
  });
});

describe("mở khóa giữa các chapter", () => {
  it("ải đầu chapter N mở khi đã thắng ải cuối chapter N - 1", async () => {
    expect(CHAPTERS.length).toBeGreaterThanOrEqual(3);
    for (let ci = 1; ci < CHAPTERS.length; ci++) {
      const prev = CHAPTERS[ci - 1]!;
      const first = CHAPTERS[ci]!.stages[0]!;
      const lastPrev = prev.stages[prev.stages.length - 1]!;
      const m = await metaWith((d) => clearBefore(d, lastPrev));
      expect(m.stageUnlocked(lastPrev)).toBe(true);
      expect(m.stageUnlocked(first)).toBe(false);
      m.applyRunResult(lastPrev, false, ALL3, stats({ roomsCleared: 3 }));
      expect(m.stageUnlocked(first)).toBe(false);
      m.applyRunResult(lastPrev, true, [true, false, false], fullWin(lastPrev));
      expect(m.stageUnlocked(first)).toBe(true);
      expect(m.stageUnlocked(CHAPTERS[ci]!.stages[1]!)).toBe(false);
      expect(latestUnlockedStage(m.data)?.id).toBe(first);
    }
  });

  it("đi hết 9 ải theo thứ tự: sao, mốc sao, ải mới nhất", async () => {
    const m = await createMeta(memoryStorage(), { seed: SEED, saveDelayMs: 5 });
    for (const id of ALL_STAGES) {
      expect(m.stageUnlocked(id)).toBe(true);
      expect(latestUnlockedStage(m.data)?.id).toBe(id);
      m.applyRunResult(id, true, ALL3, fullWin(id));
    }
    expect(latestUnlockedStage(m.data)?.id).toBe(ALL_STAGES[ALL_STAGES.length - 1]);
    for (const ch of CHAPTERS) {
      const max = ch.stages.reduce((a, id) => a + STAGES[id]!.stars.length, 0);
      expect(chapterMaxStars(ch.id)).toBe(max);
      expect(m.chapterStars(ch.id)).toBe(max);
      for (const ms of ch.milestones) {
        expect(m.claimMilestone(ch.id, ms.stars)).toEqual({ ok: true });
        expect(m.milestoneClaimed(ch.id, ms.stars)).toBe(true);
      }
    }
  });

  it("sao chapter tính riêng từng chapter", async () => {
    const m = await metaWith((d) => clearBefore(d, CHAPTERS[1]!.stages[0]!));
    const c2 = CHAPTERS[1]!;
    expect(m.chapterStars(c2.id)).toBe(0);
    m.applyRunResult(c2.stages[0]!, true, [true, false, true], fullWin(c2.stages[0]!));
    expect(m.chapterStars(c2.id)).toBe(2);
    expect(m.chapterStars(CHAPTERS[0]!.id)).toBe(chapterMaxStars(CHAPTERS[0]!.id));
    expect(m.chapterStars(CHAPTERS[2]!.id)).toBe(0);
    const ms = c2.milestones.find((x) => x.stars <= 2);
    if (ms) expect(m.claimMilestone(c2.id, ms.stars)).toEqual({ ok: true });
    const big = c2.milestones.find((x) => x.stars > 2)!;
    expect(m.claimMilestone(c2.id, big.stars)).toEqual({ ok: false, reason: "notReached" });
  });
});

describe("mảnh ký ức", () => {
  /** Mảnh ký ức kỳ vọng mở khi chơi lần lượt các ải (theo luật trong src/data/memories.ts), viết lại độc lập. */
  function expectedMemories(have: Set<string>, stageId: string, victory: boolean, rooms: number): string[] {
    const st = STAGES[stageId]!;
    const out: string[] = [];
    const eliteRooms = st.rooms.slice(0, rooms).filter((r) => r.kind === "elite").length;
    const pool = MEMORY_LIST.filter((m) => m.chapter === st.chapter && m.source === "elite").map((m) => m.id);
    for (let i = 0; i < eliteRooms; i++) {
      const next = pool.find((id) => !have.has(id));
      if (!next) break;
      have.add(next);
      out.push(next);
    }
    if (victory) {
      const b = MEMORY_LIST.find((m) => m.source === "boss" && m.stage === stageId);
      if (b && !have.has(b.id)) {
        have.add(b.id);
        out.push(b.id);
      }
    }
    return out;
  }

  it("boss và tinh anh mở đúng thứ tự, không mở trùng", async () => {
    const m = await createMeta(memoryStorage(), { seed: SEED, saveDelayMs: 5 });
    const have = new Set<string>();
    const opened: string[] = [];
    // Mỗi ải chơi hai lần thắng rồi một lần thua giữa chừng.
    for (const id of ALL_STAGES) {
      const rooms = STAGES[id]!.rooms.length;
      for (const [victory, r] of [
        [true, rooms],
        [true, rooms],
        [false, Math.floor(rooms / 2)],
      ] as const) {
        const loot = m.applyRunResult(id, victory, ALL3, stats({ kills: 10, roomsCleared: r, ticks: 9000 }));
        expect(loot.memories).toEqual(expectedMemories(have, id, victory, r));
        for (const x of loot.memories) {
          expect(opened).not.toContain(x);
          expect(m.memoryUnlocked(x)).toBe(true);
          opened.push(x);
        }
      }
    }
    for (const mem of MEMORY_LIST) expect(m.memoryUnlocked(mem.id)).toBe(have.has(mem.id));
    expect(memoryProgress(m.data)).toEqual({ unlocked: have.size, total: MEMORY_LIST.length });
  });

  it("boss chỉ mở khi thắng đúng ải, tinh anh mở cả khi thua", async () => {
    const m = await createMeta(memoryStorage(), { seed: SEED, saveDelayMs: 5 });
    const st = STAGES["1-1"]!;
    const firstElite = st.rooms.findIndex((r) => r.kind === "elite");
    expect(firstElite).toBeGreaterThanOrEqual(0);
    const lose = m.applyRunResult("1-1", false, [], stats({ roomsCleared: firstElite + 1 }));
    const eliteMems = MEMORY_LIST.filter((x) => x.chapter === 1 && x.source === "elite");
    expect(lose.memories).toEqual([eliteMems[0]!.id]);
    expect(elitesCleared(st, firstElite)).toBe(0);
    expect(m.applyRunResult("1-1", false, [], stats({ roomsCleared: firstElite })).memories).toEqual([]);
    const boss = MEMORY_LIST.find((x) => x.source === "boss" && x.stage === "1-1")!;
    expect(m.memoryUnlocked(boss.id)).toBe(false);
    const win = m.applyRunResult("1-1", true, ALL3, fullWin("1-1"));
    expect(win.memories).toContain(boss.id);
    expect(m.applyRunResult("1-1", true, ALL3, fullWin("1-1")).memories).not.toContain(boss.id);
  });

  it("tiện ích ui: ký ức đã mở theo chapter", async () => {
    const m = await metaWith((d) => {
      d.codex.memories = { "m1-e2": true, "m1-b1": true, "m2-e1": true };
    });
    expect(unlockedMemories(m.data, 1).map((x) => x.id)).toEqual(
      MEMORY_LIST.filter((x) => x.chapter === 1 && (x.id === "m1-e2" || x.id === "m1-b1")).map((x) => x.id),
    );
    expect(unlockedMemories(m.data).length).toBe(3);
    expect(memoryProgress(m.data, 2)).toEqual({ unlocked: 1, total: MEMORY_LIST.filter((x) => x.chapter === 2).length });
  });
});

describe("codex", () => {
  it("cộng số quái hạ theo loại, thiếu killsBy thì bỏ qua", async () => {
    const m = await createMeta(memoryStorage(), { seed: SEED, saveDelayMs: 5 });
    const a = CODEX_ENEMIES[0]!.id;
    const b = CODEX_ENEMIES[1]!.id;
    expect(m.enemyKills(a)).toBe(0);
    m.applyRunResult("1-1", false, [], stats({ killsBy: { [a]: 12, [b]: 3, rac: -2 } }));
    m.applyRunResult("1-1", true, ALL3, fullWin("1-1", { killsBy: { [a]: 5 } }));
    const legacy = { ...stats({ roomsCleared: 2 }) } as Partial<RunStats>;
    delete legacy.killsBy;
    m.applyRunResult("1-1", false, [], legacy as RunStats);
    expect(m.enemyKills(a)).toBe(17);
    expect(m.enemyKills(b)).toBe(3);
    expect(m.enemyKills("rac")).toBe(0);
    expect(m.enemyKills("toString")).toBe(0);
    // Stage lạ không cộng.
    m.applyRunResult("khongCo", true, ALL3, stats({ killsBy: { [a]: 100 } }));
    expect(m.enemyKills(a)).toBe(17);
  });

  it("itemSeen giữ bậc cao nhất, -1 nếu chưa có, cập nhật cả đồ rơi", async () => {
    const m = await createMeta(memoryStorage(), { seed: SEED, saveDelayMs: 5 });
    expect(m.itemSeen("moonSickles")).toBe(0);
    expect(m.itemSeen("khongCo")).toBe(-1);
    const unseen = EQUIP_LIST.find((e) => m.itemSeen(e.id) < 0);
    expect(unseen).toBeDefined();
    const loot = m.applyRunResult("1-1", true, ALL3, fullWin("1-1"));
    for (const it of loot.items) expect(m.itemSeen(it.defId)).toBeGreaterThanOrEqual(rarityRank(it.rarity));
    // Mất món thì codex vẫn nhớ.
    for (const it of loot.items) m.salvageItem(it.uid);
    for (const it of loot.items) expect(m.itemSeen(it.defId)).toBeGreaterThanOrEqual(rarityRank(it.rarity));
  });

  it("seen và markSeen: đổi thì gọi onChange và lưu", async () => {
    const st = memoryStorage();
    const m = await createMeta(st, { seed: SEED, saveDelayMs: 5 });
    let n = 0;
    m.onChange(() => n++);
    expect(m.seen("p1")).toBe(false);
    expect(m.seen("toString")).toBe(false);
    m.markSeen("p1");
    expect(m.seen("p1")).toBe(true);
    expect(n).toBe(1);
    m.markSeen("p1");
    expect(n).toBe(1);
    m.markSeen("talk:npc1");
    expect(n).toBe(2);
    await m.flush();
    const b = await createMeta(st, { seed: 1 });
    expect(b.seen("p1")).toBe(true);
    expect(b.seen("talk:npc1")).toBe(true);
  });
});

describe("tinh thể và bậc rơi", () => {
  it("tinh thể mỗi lượt nhân hệ số bậc rơi, cộng sao mới", async () => {
    for (const id of ALL_STAGES) {
      const m = await metaWith((d) => clearBefore(d, id));
      const s = fullWin(id);
      const st = STAGES[id]!;
      const tm = 1 + st.dropTier * ECONOMY.tierBonus;
      const raw = elitesCleared(st, st.rooms.length) * ECONOMY.crystalPerElite + ECONOMY.crystalVictory;
      const loot = m.applyRunResult(id, true, [true, false, false], s);
      expect(loot.crystal).toBe(Math.round(raw * tm) + ECONOMY.crystalPerNewStar);
      const lose = m.applyRunResult(id, false, [], stats({ roomsCleared: 0 }));
      expect(lose.crystal).toBe(0);
    }
  });

  it("bậc rơi vượt bảng kẹp về dòng cuối", async () => {
    const base = STAGES["1-1"]!;
    STAGES["x-big"] = { ...base, id: "x-big", dropTier: DROP_TABLE.length + 5 };
    try {
      const lastRow = DROP_TABLE[DROP_TABLE.length - 1]!;
      const minRank = lastRow.findIndex((w) => w > 0);
      const fr = ECONOMY.firstClearRarity;
      for (let seed = 1; seed <= 20; seed++) {
        const m = await createMeta(memoryStorage(), { seed, saveDelayMs: 5 });
        const loot = m.applyRunResult("x-big", true, ALL3, fullWin("x-big"));
        expect(loot.items.length).toBe(ECONOMY.itemsOnVictory);
        expect(rarityRank(loot.items[0]!.rarity)).toBeGreaterThanOrEqual(rarityRank(fr[fr.length - 1]!));
        for (const it of loot.items) expect(rarityRank(it.rarity)).toBeGreaterThanOrEqual(minRank);
      }
    } finally {
      delete STAGES["x-big"];
    }
  });
});

describe("rương", () => {
  it("giá theo số lần mở, rương lạ hay số lạ bị từ chối", async () => {
    expect(chestCost(CHEST.id, 1)).toBe(CHEST.cost);
    expect(chestCost(CHEST.id, 10)).toBe(CHEST.cost10);
    expect(chestCost(CHEST.id, 3)).toBe(0);
    expect(chestCost("khongCo", 1)).toBe(0);
    const m = await metaWith((d) => {
      d.crystal = 100000;
    });
    expect(m.chestCost(CHEST.id, 10)).toBe(CHEST.cost10);
    expect(m.openChest("khongCo", 1)).toEqual({ ok: false, reason: "notFound" });
    expect(m.openChest(CHEST.id, 3)).toEqual({ ok: false, reason: "badData" });
    expect(m.openChest(CHEST.id, 0)).toEqual({ ok: false, reason: "badData" });
    expect(m.data.crystal).toBe(100000);
  });

  it("thiếu tinh thể thì không đổi gì", async () => {
    const m = await metaWith((d) => {
      d.crystal = CHEST.cost - 1;
    });
    let n = 0;
    m.onChange(() => n++);
    const before = JSON.stringify(m.data);
    expect(m.openChest(CHEST.id, 1)).toEqual({ ok: false, reason: "notEnoughCrystal" });
    expect(m.openChest(CHEST.id, 10)).toEqual({ ok: false, reason: "notEnoughCrystal" });
    expect(JSON.stringify(m.data)).toBe(before);
    expect(n).toBe(0);
  });

  it("mở một và mở mười: trừ tinh thể, thêm đồ, cập nhật đếm và codex", async () => {
    const m = await metaWith((d) => {
      d.crystal = CHEST.cost + CHEST.cost10;
    });
    let n = 0;
    m.onChange(() => n++);
    const n0 = m.data.items.length;
    const r1 = m.openChest(CHEST.id, 1);
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    expect(r1.items.length).toBe(1);
    expect(m.data.crystal).toBe(CHEST.cost10);
    expect(m.data.chest.opened).toBe(1);
    const r10 = m.openChest(CHEST.id, 10);
    if (!r10.ok) throw new Error("mở mười lỗi");
    expect(r10.items.length).toBe(10);
    expect(r10.salvaged).toEqual([]);
    expect(m.data.crystal).toBe(0);
    expect(m.data.chest.opened).toBe(11);
    expect(m.data.items.length).toBe(n0 + 11);
    expect(n).toBe(2);
    const ids = new Set(EQUIP_LIST.map((e) => e.id));
    for (const it of [...r1.items, ...r10.items]) {
      expect(ids.has(it.defId)).toBe(true);
      expect(it.level).toBe(1);
      expect(m.getItem(it.uid)).toEqual(it);
      expect(m.itemSeen(it.defId)).toBeGreaterThanOrEqual(rarityRank(it.rarity));
      // Rương không ra bậc có trọng số 0.
      expect(CHEST.weights[rarityRank(it.rarity)] ?? 0).toBeGreaterThan(0);
    }
  });

  it("mở mười luôn có ít nhất một món đạt bậc bảo đảm", async () => {
    for (let seed = 1; seed <= 60; seed++) {
      const m = await metaWith((d) => {
        d.crystal = CHEST.cost10;
      }, seed);
      const r = m.openChest(CHEST.id, 10);
      if (!r.ok) throw new Error("lỗi");
      expect(Math.max(...r.items.map((i) => rarityRank(i.rarity)))).toBeGreaterThanOrEqual(CHEST.tenGuarantee);
    }
  });

  it("mở mười: không món nào đạt thì món cuối nâng lên đúng bậc bảo đảm", async () => {
    addChest({ id: "tLow", weights: [1, 0, 0, 0, 0], tenGuarantee: 2 });
    const m = await metaWith((d) => {
      d.crystal = 100;
    });
    const r = m.openChest("tLow", 10);
    if (!r.ok) throw new Error("lỗi");
    expect(r.items.slice(0, 9).every((i) => i.rarity === "common")).toBe(true);
    expect(r.items[9]!.rarity).toBe(RARITIES[2]);
    // Mở một không có bảo đảm.
    const r1 = m.openChest("tLow", 1);
    if (!r1.ok) throw new Error("lỗi");
    expect(r1.items[0]!.rarity).toBe("common");
  });

  it("bảo hiểm Sử thi: đạt pityEpic thì món kế từ Sử thi trở lên, rồi đặt lại", async () => {
    for (let seed = 1; seed <= 30; seed++) {
      const m = await metaWith((d) => {
        d.crystal = CHEST.cost * 2;
        d.chest.sinceEpic = CHEST.pityEpic;
      }, seed);
      const r = m.openChest(CHEST.id, 1);
      if (!r.ok) throw new Error("lỗi");
      expect(rarityRank(r.items[0]!.rarity)).toBeGreaterThanOrEqual(EPIC);
      expect(m.data.chest.sinceEpic).toBe(0);
    }
    // Trọng số Sử thi trở lên đều 0 thì ra đúng Sử thi.
    addChest({ id: "tNoEpic", weights: [1, 1, 1, 0, 0], pityEpic: 3 });
    const m = await metaWith((d) => {
      d.crystal = 100;
      d.chest.sinceEpic = 3;
    });
    const r = m.openChest("tNoEpic", 1);
    if (!r.ok) throw new Error("lỗi");
    expect(r.items[0]!.rarity).toBe("epic");
    // Bậc dưới không đặt lại mà cộng dồn.
    const r2 = m.openChest("tNoEpic", 1);
    if (!r2.ok) throw new Error("lỗi");
    expect(rarityRank(r2.items[0]!.rarity)).toBeLessThan(EPIC);
    expect(m.data.chest.sinceEpic).toBe(1);
  });

  it("chuỗi dài không bao giờ quá pityEpic rương liền không có Sử thi", async () => {
    addChest({ id: "tPity", weights: [0, 90, 10, 0.5, 0], pityEpic: 12, tenGuarantee: 0 });
    const m = await metaWith((d) => {
      d.crystal = 1000;
    });
    let miss = 0;
    let epics = 0;
    for (let k = 0; k < 40; k++) {
      const r = m.openChest("tPity", 10);
      if (!r.ok) throw new Error("lỗi");
      // Túi đầy giữa chừng thì món vào salvaged: gộp lại theo thứ tự rút (uid tăng dần).
      const all = [...r.items, ...r.salvaged.map((x) => x.item)].sort((x, y) => x.uid - y.uid);
      expect(all.length).toBe(10);
      for (const it of all) {
        if (rarityRank(it.rarity) >= EPIC) {
          epics++;
          miss = 0;
        } else miss++;
        expect(miss).toBeLessThanOrEqual(12);
      }
      expect(m.data.chest.sinceEpic).toBe(miss);
    }
    expect(epics).toBeGreaterThanOrEqual(Math.floor(400 / 13));
  });

  it("túi đầy thì món mới tự phân giải và nằm trong salvaged", async () => {
    const m = await metaWith((d) => {
      d.crystal = CHEST.cost10;
      for (let i = 0; i < EQUIP_TUNING.bagSize; i++) d.items.push(item(d.nextUid++, "rootBark"));
    });
    const g0 = m.data.gold;
    const r = m.openChest(CHEST.id, 10);
    if (!r.ok) throw new Error("lỗi");
    expect(r.items).toEqual([]);
    expect(r.salvaged.length).toBe(10);
    let sum = 0;
    for (const s of r.salvaged) {
      expect(s.gold).toBe(salvageGold(s.item));
      expect(m.getItem(s.item.uid)).toBeUndefined();
      expect(m.itemSeen(s.item.defId)).toBeGreaterThanOrEqual(rarityRank(s.item.rarity));
      sum += s.gold;
    }
    expect(m.data.gold).toBe(g0 + sum);
    expect(bagCount(m.data)).toBe(EQUIP_TUNING.bagSize);
    expect(m.data.chest.opened).toBe(10);
  });

  it("tất định theo lootSeed", async () => {
    const d = newSave(777);
    d.crystal = 5000;
    const text = JSON.stringify(d);
    const a = await createMeta(memoryStorage(text));
    const b = await createMeta(memoryStorage(text));
    for (const c of [1, 10, 1, 10]) expect(a.openChest(CHEST.id, c)).toEqual(b.openChest(CHEST.id, c));
    expect(a.data).toEqual(b.data);
    expect(a.data.lootSeed).not.toBe(d.lootSeed);
    const e = newSave(778);
    e.crystal = 5000;
    const c = await createMeta(memoryStorage(JSON.stringify(e)));
    expect(c.openChest(CHEST.id, 10)).not.toEqual(a.openChest(CHEST.id, 10));
  });

  it("tỉ lệ hiển thị tính từ weights", () => {
    for (const c of CHEST_LIST) {
      const rates = chestRates(c.id);
      expect(rates.map((r) => r.rarity)).toEqual(RARITIES);
      const total = c.weights.reduce((a, w) => a + Math.max(0, w), 0);
      rates.forEach((r, i) => expect(r.rate).toBeCloseTo((c.weights[i] ?? 0) / total));
      expect(rates.reduce((a, r) => a + r.rate, 0)).toBeCloseTo(1);
    }
    expect(chestRates("khongCo").every((r) => r.rate === 0)).toBe(true);
  });
});
