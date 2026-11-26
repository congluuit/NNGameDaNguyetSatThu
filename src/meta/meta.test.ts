import { afterEach, describe, expect, it, vi } from "vitest";
import { ECONOMY, getChapter } from "../data/chapters";
import { EQUIPS, EQUIP_TUNING, RARITY, SUB_STATS } from "../data/equipment";
import type { ItemInstance, Rarity } from "../data/equipment";
import { POWER_WEIGHTS, STAT_KEYS } from "../data/metaStats";
import { SIGILS, sigilLevelCost } from "../data/sigils";
import { STAGES } from "../data/stages";
import { Rng } from "../sim/core/rng";
import { emptyRunStats } from "../sim/run/runState";
import type { RunStats } from "../sim/run/runState";
import { createMeta, lastGrantedItem, memoryStorage } from "./index";
import { bagCount } from "./progress";
import { rarityRank, rollSubs, upgradeCostAt } from "./items";
import { newSave } from "./save";
import { SAVE_VERSION } from "./types";
import type { MetaApi, SaveData, SaveStorage } from "./types";

/*
 * Test tầng meta bằng kho lưu trong bộ nhớ. Seed cố định để rơi đồ tất định.
 */

const SEED = 12345;

function stats(p: Partial<RunStats> = {}): RunStats {
  return { ...emptyRunStats(), ...p };
}

const WIN: RunStats = stats({ kills: 100, roomsCleared: 10, ticks: 20000 });
const ALL3 = [true, true, true];

function item(uid: number, defId: string, rarity: Rarity = "common", level = 1): ItemInstance {
  return { uid, defId, rarity, level, subs: [] };
}

async function fresh(seed = SEED): Promise<MetaApi> {
  return createMeta(memoryStorage(), { seed, saveDelayMs: 5 });
}

/** Tạo meta từ file lưu mới đã chỉnh. */
async function metaWith(edit: (d: SaveData) => void): Promise<MetaApi> {
  const d = newSave(SEED);
  edit(d);
  return createMeta(memoryStorage(JSON.stringify(d)), { seed: SEED, saveDelayMs: 5 });
}

/*
 * Kỳ vọng tính từ hằng số trong src/data (viết lại độc lập theo đặc tả), để cân lại số không làm đỏ test.
 */
const T = EQUIP_TUNING;
const E = ECONOMY;

/** Giá nâng cấp từ cấp `level` lên cấp kế. */
function expectedCost(rarity: Rarity, level: number): number {
  return Math.max(5, Math.round((T.upgradeBase * Math.pow(level, T.upgradeExp) * RARITY[rarity].costMul) / 5) * 5);
}

/** Vàng phân giải món ở cấp `level`. */
function expectedSalvage(rarity: Rarity, level: number): number {
  let spent = 0;
  for (let l = 1; l < level; l++) spent += expectedCost(rarity, l);
  return Math.round(T.salvageBase * RARITY[rarity].costMul + T.salvageRefund * spent);
}

/** Số phòng tinh anh trong `rooms` phòng đầu của stage. */
function elites(stageId: string, rooms: number): number {
  return STAGES[stageId]!.rooms.slice(0, rooms).filter((r) => r.kind === "elite").length;
}

function tierOf(stageId: string): number {
  return 1 + STAGES[stageId]!.dropTier * E.tierBonus;
}

/** Vàng một lượt (chưa nhân goldMul). */
function expectedGold(stageId: string, victory: boolean, s: RunStats, goldMul = 1): number {
  const raw = s.kills * E.goldPerKill + s.roomsCleared * E.goldPerRoom + (victory ? E.goldVictory : 0);
  return Math.round(raw * tierOf(stageId) * goldMul);
}

/** Mảnh ấn một lượt, cộng thưởng sao mới. */
function expectedShard(stageId: string, victory: boolean, s: RunStats, newStars = 0): number {
  const raw = elites(stageId, s.roomsCleared) * E.shardPerElite + (victory ? E.shardVictory : 0);
  return Math.round(raw * tierOf(stageId)) + newStars * E.shardPerNewStar;
}

/** Tinh thể một lượt, cộng thưởng sao mới. */
function expectedCrystal(stageId: string, victory: boolean, s: RunStats, newStars = 0): number {
  const raw = elites(stageId, s.roomsCleared) * E.crystalPerElite + (victory ? E.crystalVictory : 0);
  return Math.round(raw * tierOf(stageId)) + newStars * E.crystalPerNewStar;
}

/** Chỉ số chính của món thường cấp L. */
function mainAt(defId: string, level = 1): number {
  const m = EQUIPS[defId]!.main;
  return (m.base + m.perLevel * (level - 1)) * RARITY.common.statMul;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("tạo, nạp, sửa lành", () => {
  it("file lưu mới có tài nguyên và bộ đồ khởi đầu đã mặc", async () => {
    const m = await fresh();
    expect(m.data.gold).toBe(ECONOMY.startGold);
    expect(m.data.shard).toBe(ECONOMY.startShard);
    expect(m.data.crystal).toBe(0);
    expect(m.data.items.map((i) => i.defId)).toEqual(["moonSickles", "shadeHood"]);
    expect(m.data.equipped.weapon).toBe(1);
    expect(m.data.equipped.helm).toBe(2);
    expect(m.data.equipped.armor).toBeNull();
    expect(m.data.settings).toEqual({ sfxVolume: 0.8, musicVolume: 0.6, quality: "mid", lang: "vi", vibration: true, showStats: true, fpsCap: 0 });
    expect(m.data.nextUid).toBe(3);
  });

  it("lưu rồi nạp lại ra y hệt", async () => {
    const st = memoryStorage();
    const a = await createMeta(st, { seed: SEED, saveDelayMs: 5 });
    a.applyRunResult("1-1", true, ALL3, WIN);
    a.upgradeItem(1);
    a.upgradeSigil("core");
    a.setSetting("lang", "en");
    await a.flush();
    const b = await createMeta(st, { seed: 999 });
    expect(b.data).toEqual(a.data);
  });

  it("chuỗi rác, JSON không phải file lưu, đọc lỗi thì tạo file mới", async () => {
    for (const text of ["không phải json", "null", "[]", "{}", '{"version":"1"}', ""]) {
      const m = await createMeta(memoryStorage(text), { seed: SEED });
      expect(m.data).toEqual(newSave(SEED));
    }
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const broken: SaveStorage = { load: () => Promise.reject(new Error("io")), save: async () => {}, clear: async () => {} };
    const m = await createMeta(broken, { seed: SEED });
    expect(m.data).toEqual(newSave(SEED));
  });

  it("file lạ được sửa lành, phần hỏng bị loại", async () => {
    const raw = {
      version: 1,
      gold: "nhiều",
      shard: -5,
      crystal: 12.7,
      items: [
        { uid: 1, defId: "moonSickles", rarity: "common", level: 3, subs: [] },
        { uid: 1, defId: "shadeHood", rarity: "common", level: 1, subs: [] },
        { uid: 2, defId: "khongCo", rarity: "common", level: 1, subs: [] },
        { uid: 3, defId: "shadeHood", rarity: "mythic", level: 1, subs: [] },
        {
          uid: 4,
          defId: "clawWraps",
          rarity: "rare",
          level: 999,
          subs: [
            { stat: "hp", value: 5 },
            { stat: "hp", value: 6 },
            { stat: "bogus", value: 1 },
            { stat: "dmgPct", value: "x" },
            { stat: "critDmgPct", value: 3 },
            { stat: "drPct", value: 1 },
          ],
        },
        "rác",
      ],
      equipped: { weapon: 1, helm: 2, gloves: 4, armor: 1, boots: "x" },
      sigils: { core: 99, khongCo: 3, atk1: -1 },
      stages: { "1-1": { stars: [true], clears: 2 }, "9-9": { stars: [], clears: 1 } },
      milestones: { "1:3": true, "1:4": true, x: true, "1:6": false },
      settings: { sfxVolume: 5, quality: "ultra", lang: "en" },
      nextUid: 1,
      lootSeed: "x",
    };
    const m = await createMeta(memoryStorage(JSON.stringify(raw)), { seed: SEED });
    const d = m.data;
    expect(d.gold).toBe(0);
    expect(d.shard).toBe(0);
    expect(d.crystal).toBe(12);
    expect(d.items.map((i) => i.uid)).toEqual([1, 4]);
    const claw = m.getItem(4);
    expect(claw?.level).toBe(RARITY.rare.maxLevel);
    expect(claw?.subs).toEqual([
      { stat: "hp", value: 5 },
      { stat: "critDmgPct", value: 3 },
    ]);
    expect(d.equipped).toEqual({ weapon: 1, helm: null, armor: null, gloves: 4, boots: null, charm: null });
    expect(d.sigils).toEqual({ core: SIGILS.core!.maxLevel });
    expect(d.stages).toEqual({ "1-1": { stars: [true, false, false], clears: 2, bestTicks: 0 } });
    expect(d.milestones).toEqual({ "1:3": true });
    expect(d.settings).toEqual({ sfxVolume: 1, musicVolume: 0.6, quality: "mid", lang: "en", vibration: true, showStats: true, fpsCap: 0 });
    expect(d.nextUid).toBe(5);
    expect(Number.isInteger(d.lootSeed)).toBe(true);
    // Vẫn dùng bình thường sau khi sửa.
    expect(m.applyRunResult("1-1", true, ALL3, WIN).items.map((i) => i.uid)).toEqual([5, 6]);
  });

  it("file của bản mới hơn vẫn giữ được trường đọc hiểu", async () => {
    const m = await createMeta(memoryStorage(JSON.stringify({ version: 99, gold: 50 })), { seed: SEED });
    expect(m.data.version).toBe(SAVE_VERSION);
    expect(m.data.gold).toBe(50);
    expect(m.data.items).toEqual([]);
  });
});

describe("trang bị", () => {
  it("mặc và tháo đồ", async () => {
    const m = await metaWith((d) => d.items.push(item(3, "bloodFangs", "fine")));
    expect(m.isEquipped(1)).toBe(true);
    expect(m.equip(3)).toEqual({ ok: true });
    expect(m.data.equipped.weapon).toBe(3);
    expect(m.isEquipped(1)).toBe(false);
    expect(m.equip(999)).toEqual({ ok: false, reason: "notFound" });
    expect(m.unequip("weapon")).toEqual({ ok: true });
    expect(m.data.equipped.weapon).toBeNull();
    expect(m.unequip("weapon")).toEqual({ ok: false, reason: "notFound" });
  });

  it("nâng cấp trừ vàng đúng công thức, hết vàng thì từ chối", async () => {
    const c1 = expectedCost("common", 1);
    const c2 = expectedCost("common", 2);
    const c3 = expectedCost("common", 3);
    // Đủ vàng cho đúng hai lần nâng, thiếu cho lần thứ ba.
    const m = await metaWith((d) => {
      d.gold = c1 + c2 + c3 - 1;
    });
    const g0 = m.data.gold;
    expect(m.upgradeCost(1)).toBe(c1);
    expect(m.upgradeItem(1)).toEqual({ ok: true });
    expect(m.data.gold).toBe(g0 - c1);
    expect(m.getItem(1)?.level).toBe(2);
    expect(m.upgradeCost(1)).toBe(c2);
    m.upgradeItem(1);
    expect(m.data.gold).toBe(g0 - c1 - c2);
    expect(m.upgradeCost(1)).toBe(c3);
    expect(m.upgradeItem(1)).toEqual({ ok: false, reason: "notEnoughGold" });
    expect(m.data.gold).toBe(c3 - 1);
    expect(m.upgradeItem(77)).toEqual({ ok: false, reason: "notFound" });
    for (const r of Object.keys(RARITY) as Rarity[]) {
      for (let l = 1; l < RARITY[r].maxLevel; l++) expect(upgradeCostAt(r, l)).toBe(expectedCost(r, l));
    }
  });

  it("dừng ở cấp tối đa", async () => {
    const max = RARITY.common.maxLevel;
    const m = await metaWith((d) => {
      d.gold = expectedCost("common", max - 1) + 100;
      d.items.push(item(3, "clawWraps", "common", max - 1));
    });
    expect(m.upgradeItem(3)).toEqual({ ok: true });
    expect(m.getItem(3)?.level).toBe(max);
    expect(m.upgradeCost(3)).toBe(0);
    const gold = m.data.gold;
    expect(m.upgradeItem(3)).toEqual({ ok: false, reason: "maxLevel" });
    expect(m.data.gold).toBe(gold);
  });

  it("phân giải trả vàng theo công thức, đồ đang mặc thì không", async () => {
    const m = await metaWith((d) => d.items.push(item(3, "clawWraps", "rare", 3)));
    const v = expectedSalvage("rare", 3);
    expect(v).toBeGreaterThan(Math.round(T.salvageBase * RARITY.rare.costMul));
    expect(m.salvageValue(3)).toBe(v);
    expect(m.salvageValue(1)).toBe(expectedSalvage("common", 1));
    expect(m.salvageItem(1)).toEqual({ ok: false, reason: "equipped" });
    const g0 = m.data.gold;
    expect(m.salvageItem(3)).toEqual({ ok: true });
    expect(m.data.gold).toBe(g0 + v);
    expect(m.getItem(3)).toBeUndefined();
    expect(m.salvageItem(3)).toEqual({ ok: false, reason: "notFound" });
  });

  it("chỉ số phụ không trùng nhau, không trùng chỉ số chính, đúng khoảng", () => {
    const rng = new Rng(7);
    for (let k = 0; k < 200; k++) {
      for (const def of Object.values(EQUIPS)) {
        const subs = rollSubs(rng, def, "legend");
        expect(subs.length).toBe(RARITY.legend.subCount);
        const keys = subs.map((s) => s.stat);
        expect(new Set(keys).size).toBe(keys.length);
        expect(keys).not.toContain(def.main.stat);
        if (def.second) expect(keys).not.toContain(def.second.stat);
        for (const s of subs) {
          const base = (SUB_STATS.find((x) => x.stat === s.stat)?.value ?? 0) * RARITY.legend.statMul;
          expect(s.value).toBeGreaterThanOrEqual(Math.floor(base * 0.8 * 100) / 100);
          expect(s.value).toBeLessThanOrEqual(Math.ceil(base * 1.2 * 100) / 100);
          expect(STAT_KEYS).toContain(s.stat);
        }
      }
    }
  });
});

describe("cây Nguyệt Ấn", () => {
  it("khóa, mở, giá và trần cấp", async () => {
    const core = SIGILS.core!;
    const atk1 = SIGILS.atk1!;
    const c1 = sigilLevelCost(core, 1);
    // Đủ mảnh cho cấp 1 của core, thiếu một mảnh cho cấp 1 của atk1.
    const m = await metaWith((d) => {
      d.shard = c1 + sigilLevelCost(atk1, 1) - 1;
    });
    expect(m.sigilUnlocked("core")).toBe(true);
    expect(m.sigilUnlocked("atk1")).toBe(false);
    expect(m.upgradeSigil("atk1")).toEqual({ ok: false, reason: "locked" });
    expect(m.sigilCost("core")).toBe(c1);
    const s0 = m.data.shard;
    expect(m.upgradeSigil("core")).toEqual({ ok: true });
    expect(m.data.shard).toBe(s0 - c1);
    expect(m.sigilLevel("core")).toBe(1);
    expect(m.sigilCost("core")).toBe(core.costBase + core.costStep);
    expect(m.sigilUnlocked("atk1")).toBe(true);
    expect(m.upgradeSigil("atk1")).toEqual({ ok: false, reason: "notEnoughShard" });
    expect(m.upgradeSigil("khongCo")).toEqual({ ok: false, reason: "notFound" });
    expect(m.sigilUnlocked("khongCo")).toBe(false);
  });

  it("nút nhiều yêu cầu cần đủ các nút trước, nút đầy cấp thì dừng", async () => {
    const m = await metaWith((d) => {
      d.shard = 100000;
      d.sigils = { core: SIGILS.core!.maxLevel, atk1: 1, atk2: 1 };
    });
    expect(SIGILS.atk4!.requires).toEqual(["atk2", "atk3"]);
    expect(m.sigilUnlocked("atk4")).toBe(false);
    expect(m.sigilCost("core")).toBe(0);
    expect(m.upgradeSigil("core")).toEqual({ ok: false, reason: "maxLevel" });
    m.upgradeSigil("atk3");
    expect(m.sigilUnlocked("atk4")).toBe(true);
    expect(m.sigilCost("atk4")).toBe(sigilLevelCost(SIGILS.atk4!, 1));
  });

  it("bonus phản ánh đồ và ấn", async () => {
    // Bộ khởi đầu: Song Liêm (dmgPct) và Mũ Trùm (hp), đều thường, không chỉ số phụ.
    const m = await fresh();
    const dmg = mainAt("moonSickles");
    const hp = mainAt("shadeHood");
    expect(m.sheet()).toEqual({ dmgPct: dmg, hp });
    expect(m.bonus().damageMul).toBeCloseTo(1 + dmg / 100);
    expect(m.bonus().maxHpAdd).toBe(Math.round(hp));
    expect(m.power()).toBe(Math.round(hp * POWER_WEIGHTS.hp + dmg * POWER_WEIGHTS.dmgPct));
    m.upgradeSigil("core");
    const core = SIGILS.core!.perLevel;
    expect(m.bonus().damageMul).toBeCloseTo(1 + (dmg + core) / 100);
    m.upgradeItem(1);
    expect(m.bonus().damageMul).toBeCloseTo(1 + (mainAt("moonSickles", 2) + core) / 100);
    expect(m.itemSheet(m.getItem(1)!, 5).dmgPct).toBeCloseTo(mainAt("moonSickles", 5));
    m.unequip("helm");
    expect(m.bonus().maxHpAdd).toBe(0);
  });
});

describe("ải và kết quả lượt chơi", () => {
  it("mở ải theo thứ tự", async () => {
    const m = await fresh();
    expect(m.stageUnlocked("1-1")).toBe(true);
    expect(m.stageUnlocked("1-2")).toBe(false);
    expect(m.stageUnlocked("khongCo")).toBe(false);
    m.applyRunResult("1-1", false, [false, false, false], stats({ roomsCleared: 9 }));
    expect(m.stageUnlocked("1-2")).toBe(false);
    m.applyRunResult("1-1", true, [true, false, false], WIN);
    expect(m.stageUnlocked("1-2")).toBe(true);
    expect(m.stageUnlocked("1-3")).toBe(false);
  });

  it("thắng lần đầu: vàng, mảnh ấn, tinh thể, sao, đồ", async () => {
    const m = await fresh();
    const loot = m.applyRunResult("1-1", true, ALL3, WIN);
    expect(elites("1-1", 10)).toBe(2);
    expect(loot.gold).toBe(expectedGold("1-1", true, WIN));
    expect(loot.shard).toBe(expectedShard("1-1", true, WIN, 3));
    expect(loot.crystal).toBe(expectedCrystal("1-1", true, WIN, 3));
    expect(m.data.crystal).toBe(loot.crystal);
    expect(loot.newStars).toEqual([0, 1, 2]);
    expect(loot.firstClear).toBe(true);
    expect(loot.items.length).toBe(E.itemsOnVictory);
    expect(rarityRank(loot.items[0]!.rarity)).toBeGreaterThanOrEqual(rarityRank(E.firstClearRarity[0]!));
    expect(m.data.gold).toBe(E.startGold + loot.gold);
    expect(m.data.shard).toBe(E.startShard + loot.shard);
    expect(m.data.runs).toBe(1);
    expect(m.stageRecord("1-1")).toEqual({ stars: ALL3, clears: 1, bestTicks: 20000 });
    for (const it of loot.items) expect(m.getItem(it.uid)).toEqual(it);

    const again = m.applyRunResult("1-1", true, ALL3, stats({ kills: 100, roomsCleared: 10, ticks: 30000 }));
    expect(again.newStars).toEqual([]);
    expect(again.shard).toBe(expectedShard("1-1", true, WIN));
    expect(again.crystal).toBe(expectedCrystal("1-1", true, WIN));
    expect(again.firstClear).toBe(false);
    expect(m.stageRecord("1-1")?.bestTicks).toBe(20000);
    m.applyRunResult("1-1", true, ALL3, stats({ kills: 1, roomsCleared: 10, ticks: 15000 }));
    expect(m.stageRecord("1-1")).toEqual({ stars: ALL3, clears: 3, bestTicks: 15000 });
  });

  it("sao chỉ thưởng một lần kể cả khi đạt dần", async () => {
    const m = await fresh();
    expect(m.applyRunResult("1-1", true, [true, false, false], WIN).newStars).toEqual([0]);
    expect(m.applyRunResult("1-1", true, [true, false, true], WIN).newStars).toEqual([2]);
    expect(m.applyRunResult("1-1", true, ALL3, WIN).newStars).toEqual([1]);
    expect(m.applyRunResult("1-1", true, ALL3, WIN).newStars).toEqual([]);
    expect(m.data.crystal).toBe(4 * expectedCrystal("1-1", true, WIN) + 3 * E.crystalPerNewStar);
    expect(m.chapterStars(1)).toBe(3);
  });

  it("bậc rơi và goldMul nhân vào thưởng", async () => {
    const m = await metaWith((d) => {
      d.items.push(item(3, "debtCoin"));
      d.equipped.charm = 3;
    });
    const gm = 1 + mainAt("debtCoin") / 100;
    expect(m.bonus().goldMul).toBeCloseTo(gm);
    expect(m.applyRunResult("1-1", true, ALL3, WIN).gold).toBe(expectedGold("1-1", true, WIN, gm));
    const s2 = stats({ roomsCleared: 10 });
    expect(STAGES["1-2"]!.dropTier).toBeGreaterThan(0);
    const l2 = m.applyRunResult("1-2", true, [false, false, false], s2);
    expect(l2.gold).toBe(expectedGold("1-2", true, s2, gm));
    expect(l2.shard).toBe(expectedShard("1-2", true, s2));
  });

  it("thua: không sao, không tính lần qua, đồ chỉ rơi khi qua đủ phòng", async () => {
    const m = await fresh();
    const sa = stats({ kills: 50, roomsCleared: Math.max(E.itemRoomsOnDefeat, 6) });
    const a = m.applyRunResult("1-1", false, ALL3, sa);
    expect(a.gold).toBe(expectedGold("1-1", false, sa));
    expect(a.shard).toBe(expectedShard("1-1", false, sa));
    expect(a.newStars).toEqual([]);
    expect(a.items.length).toBe(1);
    expect(m.stageRecord("1-1")).toEqual({ stars: [false, false, false], clears: 0, bestTicks: 0 });
    const sb = stats({ kills: 10, roomsCleared: E.itemRoomsOnDefeat - 1 });
    const b = m.applyRunResult("1-1", false, [], sb);
    expect(b.items.length).toBe(0);
    expect(b.shard).toBe(expectedShard("1-1", false, sb));
    expect(m.data.runs).toBe(2);
  });

  it("rơi đồ tất định theo lootSeed", async () => {
    const d = newSave(4242);
    const text = JSON.stringify(d);
    const a = await createMeta(memoryStorage(text));
    const b = await createMeta(memoryStorage(text));
    const la = a.applyRunResult("1-2", true, ALL3, WIN);
    const lb = b.applyRunResult("1-2", true, ALL3, WIN);
    expect(la).toEqual(lb);
    expect(a.data).toEqual(b.data);
    expect(a.data.lootSeed).not.toBe(d.lootSeed);
    const c = await createMeta(memoryStorage(JSON.stringify(newSave(4243))));
    expect(c.applyRunResult("1-2", true, ALL3, WIN).items).not.toEqual(la.items);
  });

  it("lần đầu qua ải có món tối thiểu theo bậc rơi", async () => {
    for (let seed = 1; seed <= 40; seed++) {
      const m = await fresh(seed);
      const l1 = m.applyRunResult("1-1", true, ALL3, WIN);
      expect(rarityRank(l1.items[0]!.rarity)).toBeGreaterThanOrEqual(rarityRank(ECONOMY.firstClearRarity[0]!));
      const l3 = m.applyRunResult("1-3", true, ALL3, WIN);
      expect(rarityRank(l3.items[0]!.rarity)).toBeGreaterThanOrEqual(rarityRank(ECONOMY.firstClearRarity[2]!));
    }
  });

  it("túi đầy thì món mới tự phân giải", async () => {
    const m = await metaWith((d) => {
      for (let i = 0; i < EQUIP_TUNING.bagSize; i++) d.items.push(item(d.nextUid++, "rootBark"));
    });
    expect(bagCount(m.data)).toBe(EQUIP_TUNING.bagSize);
    const loot = m.applyRunResult("1-1", true, ALL3, WIN);
    expect(loot.items).toEqual([]);
    expect(loot.salvaged.length).toBe(E.itemsOnVictory);
    let sg = 0;
    for (const s of loot.salvaged) {
      expect(s.gold).toBe(expectedSalvage(s.item.rarity, 1));
      expect(m.getItem(s.item.uid)).toBeUndefined();
      sg += s.gold;
    }
    expect(m.data.gold).toBe(E.startGold + loot.gold + sg);
    // Món cuối bị phân giải nên không còn trong túi.
    expect(lastGrantedItem(m)).toBeUndefined();
    expect(bagCount(m.data)).toBe(EQUIP_TUNING.bagSize);
  });

  it("stage lạ chỉ tăng số lượt", async () => {
    const m = await fresh();
    const loot = m.applyRunResult("khongCo", true, ALL3, WIN);
    expect(loot.gold).toBe(0);
    expect(m.data.runs).toBe(1);
    expect(m.data.stages).toEqual({});
  });
});

describe("quà mốc sao", () => {
  it("đủ sao thì nhận một lần, kèm món đồ", async () => {
    // Mốc đầu của chapter 1 phải đạt được bằng 3 sao của stage đầu.
    const [ms, ms2] = getChapter(1)!.milestones;
    expect(ms!.stars).toBeLessThanOrEqual(3);
    expect(ms2!.stars).toBeGreaterThan(3);
    const m = await fresh();
    expect(m.claimMilestone(1, ms!.stars)).toEqual({ ok: false, reason: "notReached" });
    m.applyRunResult("1-1", true, ALL3, WIN);
    const before = { gold: m.data.gold, crystal: m.data.crystal, shard: m.data.shard, n: m.data.items.length };
    const lastDrop = lastGrantedItem(m);
    expect(lastDrop?.uid).toBe(m.data.nextUid - 1);
    expect(m.milestoneClaimed(1, ms!.stars)).toBe(false);
    expect(m.claimMilestone(1, ms!.stars)).toEqual({ ok: true });
    expect(m.milestoneClaimed(1, ms!.stars)).toBe(true);
    expect(m.data.gold).toBe(before.gold + ms!.gold);
    expect(m.data.crystal).toBe(before.crystal + ms!.crystal);
    expect(m.data.shard).toBe(before.shard + ms!.shard);
    expect(m.data.items.length).toBe(before.n + (ms!.item ? 1 : 0));
    if (ms!.item) {
      const gift = lastGrantedItem(m);
      expect(gift?.rarity).toBe(ms!.item);
      expect(gift).toEqual(m.data.items[m.data.items.length - 1]);
      expect(gift?.uid).not.toBe(lastDrop?.uid);
    }
    expect(m.claimMilestone(1, ms!.stars)).toEqual({ ok: false, reason: "alreadyClaimed" });
    expect(m.claimMilestone(1, ms2!.stars)).toEqual({ ok: false, reason: "notReached" });
    expect(m.claimMilestone(1, 999)).toEqual({ ok: false, reason: "notFound" });
    expect(m.claimMilestone(999, ms!.stars)).toEqual({ ok: false, reason: "notFound" });
  });
});

describe("cài đặt, onChange, ghi xuống kho", () => {
  it("onChange chỉ gọi khi có thay đổi thật, hủy đăng ký được", async () => {
    const m = await fresh();
    let n = 0;
    const off = m.onChange(() => n++);
    m.equip(1);
    expect(n).toBe(0);
    m.upgradeSigil("core");
    expect(n).toBe(1);
    m.upgradeSigil("atk2");
    expect(n).toBe(1);
    m.setSetting("sfxVolume", 0.8);
    expect(n).toBe(1);
    m.setSetting("sfxVolume", 3);
    expect(m.data.settings.sfxVolume).toBe(1);
    expect(n).toBe(2);
    off();
    m.setSetting("quality", "high");
    expect(n).toBe(2);
  });

  it("tự ghi có gom nhịp, flush ghi ngay", async () => {
    const st = memoryStorage();
    const spy = vi.spyOn(st, "save");
    const m = await createMeta(st, { seed: SEED, saveDelayMs: 20 });
    m.upgradeItem(1);
    m.upgradeSigil("core");
    m.setSetting("vibration", false);
    expect(spy).not.toHaveBeenCalled();
    await new Promise((r) => setTimeout(r, 60));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(JSON.parse((await st.load())!)).toEqual(m.data);
    m.setSetting("lang", "en");
    await m.flush();
    expect(spy).toHaveBeenCalledTimes(2);
    expect(JSON.parse((await st.load())!).settings.lang).toBe("en");
  });

  it("lỗi ghi không làm hỏng game", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const st: SaveStorage = { load: async () => null, save: () => Promise.reject(new Error("đầy")), clear: async () => {} };
    const m = await createMeta(st, { seed: SEED });
    m.upgradeItem(1);
    await expect(m.flush()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });

  it("resetAll tạo file mới", async () => {
    const m = await fresh();
    m.applyRunResult("1-1", true, ALL3, WIN);
    let n = 0;
    m.onChange(() => n++);
    m.resetAll();
    expect(n).toBe(1);
    expect(m.data).toEqual(newSave(SEED));
  });
});

describe("xuất và nhập", () => {
  it("xuất rồi nhập ra y hệt", async () => {
    const a = await fresh();
    a.applyRunResult("1-1", true, ALL3, WIN);
    a.applyRunResult("1-2", true, [true, false, true], WIN);
    a.upgradeSigil("core");
    a.setSetting("lang", "en");
    const s = a.exportString();
    expect(s.startsWith("NST1.")).toBe(true);
    expect(/^[A-Za-z0-9+/=.]+$/.test(s)).toBe(true);
    const b = await fresh(777);
    let n = 0;
    b.onChange(() => n++);
    expect(b.importString(`  ${s}\n`)).toEqual({ ok: true });
    expect(n).toBe(1);
    expect(b.data).toEqual(a.data);
  });

  it("chuỗi rác bị từ chối và không đổi gì", async () => {
    const m = await fresh();
    m.applyRunResult("1-1", true, ALL3, WIN);
    const before = JSON.stringify(m.data);
    const b64 = (t: string): string => btoa(t);
    for (const bad of ["", "abc", "NST1.", "NST1.!!!", "NST2." + b64('{"version":1}'), "NST1." + b64("{}"), "NST1." + b64("[1,2]"), "NST1." + b64("{bad json")]) {
      expect(m.importString(bad)).toEqual({ ok: false, reason: "badData" });
    }
    expect(JSON.stringify(m.data)).toBe(before);
  });
});
