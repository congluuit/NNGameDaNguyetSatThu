/**
 * MetaApi GIẢ chỉ dùng cho trang thử sandbox/camp-demo.html (không dùng ở game thật). Cài đủ phần trang bị và cây
 * Nguyệt Ấn theo công thức trong src/data, túi có sẵn đủ độ hiếm, tài nguyên dư để thử nâng cấp.
 * Phase 4: tiến trình chương (đã mở vài ải, chương 3 còn khóa), rương có bảo hiểm, codex quái, đồ, ký ức,
 * những thứ đã xem (tranh truyện, thoại). progress "fresh" là file lưu mới tinh (chưa xem prologue).
 * Kết quả lượt chơi chỉ là bản rút gọn đủ để thử tranh khép chương và mảnh ký ức ở màn kết quả.
 */
import { CHAPTERS, chapterOfStage } from "../../../../data/chapters";
import { CHESTS } from "../../../../data/chests";
import { EQUIPS, EQUIP_LIST, EQUIP_SLOTS, EQUIP_TUNING, RARITIES, RARITY, SUB_STATS, type EquipSlot, type ItemInstance, type Rarity } from "../../../../data/equipment";
import { MEMORY_LIST } from "../../../../data/memories";
import { addSheet, sheetPower, sheetToBonus, type StatSheet } from "../../../../data/metaStats";
import { SIGILS, SIGIL_NODES, sigilLevelCost } from "../../../../data/sigils";
import { STAGES } from "../../../../data/stages";
import type { ChestResult, MetaApi, MetaFail, MetaResult, RunLoot, SaveData, Settings, StageRecord } from "../../../../meta/types";

const OK: MetaResult = { ok: true };
const fail = (reason: MetaFail): { ok: false; reason: MetaFail } => ({ ok: false, reason });

/** mulberry32: ngẫu nhiên có hạt để trang thử luôn ra cùng một túi đồ. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function upgradeCostOf(item: ItemInstance, level = item.level): number {
  const r = RARITY[item.rarity];
  if (level >= r.maxLevel) return 0;
  const raw = EQUIP_TUNING.upgradeBase * Math.pow(level, EQUIP_TUNING.upgradeExp) * r.costMul;
  return Math.round(raw / 5) * 5;
}

export interface FakeMetaOptions {
  gold?: number;
  shard?: number;
  crystal?: number;
  /** Số món trong túi (ngoài đồ đang mặc). */
  bagItems?: number;
  /** Có khắc sẵn vài nút ấn không. */
  sigils?: boolean;
  seed?: number;
  /** "mid" (mặc định): đã qua chương 1 và ải 2-1, có codex, ký ức, đã xem vài tranh. "fresh": file lưu mới. */
  progress?: "fresh" | "mid";
  /** Số rương đã mở kể từ lần ra Sử thi gần nhất (thử bảo hiểm). */
  sinceEpic?: number;
}

const STAGE_ORDER = CHAPTERS.flatMap((c) => c.stages);

export function createFakeMeta(opts: FakeMetaOptions = {}): MetaApi {
  const rand = rng(opts.seed ?? 7);
  const mid = opts.progress !== "fresh";
  const settings: Settings = { sfxVolume: 0.8, musicVolume: 0.6, quality: "mid", lang: "vi", vibration: true, showStats: true, fpsCap: 0 };
  const data: SaveData = {
    version: 2,
    gold: opts.gold ?? 250000,
    crystal: opts.crystal ?? (mid ? 320 : 40),
    shard: opts.shard ?? 600,
    items: [],
    equipped: { weapon: null, helm: null, armor: null, gloves: null, boots: null, charm: null },
    sigils: {},
    stages: {},
    milestones: {},
    settings,
    nextUid: 1,
    lootSeed: 1,
    runs: mid ? 9 : 0,
    codex: { kills: {}, items: {}, memories: {} },
    chest: { opened: mid ? 14 : 0, sinceEpic: opts.sinceEpic ?? (mid ? 22 : 0) },
    seen: {},
  };

  const seeItem = (it: ItemInstance): void => {
    const r = RARITIES.indexOf(it.rarity);
    data.codex.items[it.defId] = Math.max(data.codex.items[it.defId] ?? -1, r);
  };
  const newItem = (defId: string, rarity: Rarity, level: number): ItemInstance => {
    const r = RARITY[rarity];
    const pool = SUB_STATS.slice();
    const subs: ItemInstance["subs"] = [];
    for (let i = 0; i < r.subCount && pool.length > 0; i++) {
      const idx = Math.floor(rand() * pool.length);
      const s = pool.splice(idx, 1)[0]!;
      const roll = EQUIP_TUNING.subRoll[0] + rand() * (EQUIP_TUNING.subRoll[1] - EQUIP_TUNING.subRoll[0]);
      subs.push({ stat: s.stat, value: Math.round(s.value * r.statMul * roll * 100) / 100 });
    }
    return { uid: data.nextUid++, defId, rarity, level: Math.min(level, r.maxLevel), subs };
  };
  const makeItem = (defId: string, rarity: Rarity, level: number): ItemInstance => {
    const it = newItem(defId, rarity, level);
    data.items.push(it);
    seeItem(it);
    return it;
  };

  // Đồ đang mặc: bốn ô có đồ, hai ô trống (thử ô trống và so sánh với ô trống).
  data.equipped.weapon = makeItem("moonSickles", "rare", 8).uid;
  data.equipped.helm = makeItem("shadeHood", "fine", 5).uid;
  data.equipped.armor = makeItem("nightMail", "epic", 12).uid;
  data.equipped.charm = makeItem("moonShard", "legend", 3).uid;
  const n = opts.bagItems ?? 34;
  // Chừa vài loại đồ chưa từng có để thử ô mờ trong Codex.
  const pool = EQUIP_LIST.slice(0, Math.max(1, EQUIP_LIST.length - 4));
  for (let i = 0; i < n; i++) {
    const def = pool[Math.floor(rand() * pool.length)]!;
    const rarity = RARITIES[Math.min(4, Math.floor(rand() * rand() * 6))]!;
    makeItem(def.id, rarity, 1 + Math.floor(rand() * 9));
  }
  if (opts.sigils !== false) {
    Object.assign(data.sigils, { core: 3, atk1: 4, atk2: 1, def1: 8, def2: 2, vit1: 2, spc1: 1 });
  }

  if (mid) {
    const rec = (stars: boolean[], clears: number, sec: number): StageRecord => ({ stars, clears, bestTicks: sec * 60 });
    Object.assign(data.stages, {
      "1-1": rec([true, true, true], 4, 402),
      "1-2": rec([true, false, true], 2, 471),
      "1-3": rec([true, false, false], 1, 530),
      "2-1": rec([true, false, false], 1, 538),
    });
    data.milestones["1:3"] = true;
    Object.assign(data.codex.kills, { swarm: 412, shooter: 96, charger: 18, elite: 6, boss: 3, crawler: 25, shardling: 41, golem: 3, elite2: 1 });
    for (const id of ["m1-e1", "m1-e2", "m1-b1", "m1-e3", "m1-b2", "m1-b3", "m2-e1"]) data.codex.memories[id] = true;
    for (const id of ["prologue", "ch1Intro", "ch1Outro", "ch2Intro"]) data.seen[id] = true;
  }

  const listeners = new Set<() => void>();
  const changed = (): void => {
    for (const fn of Array.from(listeners)) fn();
  };
  const getItem = (uid: number): ItemInstance | undefined => data.items.find((i) => i.uid === uid);
  const isEquipped = (uid: number): boolean => EQUIP_SLOTS.some((s) => data.equipped[s] === uid);
  const itemSheet = (item: ItemInstance, level = item.level): StatSheet => {
    const def = EQUIPS[item.defId];
    const s: StatSheet = {};
    if (!def) return s;
    const mul = RARITY[item.rarity].statMul;
    for (const m of [def.main, def.second]) {
      if (m) s[m.stat] = (s[m.stat] ?? 0) + (m.base + m.perLevel * (level - 1)) * mul;
    }
    for (const sub of item.subs) s[sub.stat] = (s[sub.stat] ?? 0) + sub.value;
    return s;
  };
  const sigilLevel = (id: string): number => data.sigils[id] ?? 0;
  const sigilUnlocked = (id: string): boolean => (SIGILS[id]?.requires ?? []).every((r) => sigilLevel(r) > 0);
  const sheet = (): StatSheet => {
    const s: StatSheet = {};
    for (const slot of EQUIP_SLOTS) {
      const uid = data.equipped[slot];
      const it = uid === null ? undefined : getItem(uid);
      if (it) addSheet(s, itemSheet(it));
    }
    for (const nd of SIGIL_NODES) {
      const lv = sigilLevel(nd.id);
      if (lv > 0) s[nd.stat] = (s[nd.stat] ?? 0) + lv * nd.perLevel;
    }
    return s;
  };
  const salvageGold = (it: ItemInstance): number => {
    let spent = 0;
    for (let l = 1; l < it.level; l++) spent += upgradeCostOf(it, l);
    return Math.round(EQUIP_TUNING.salvageBase * RARITY[it.rarity].costMul + spent * EQUIP_TUNING.salvageRefund);
  };
  const salvageValue = (uid: number): number => {
    const it = getItem(uid);
    return it ? salvageGold(it) : 0;
  };
  const bagCount = (): number => data.items.filter((i) => !isEquipped(i.uid)).length;

  const stageRecord = (id: string): StageRecord | undefined => data.stages[id];
  const stageUnlocked = (id: string): boolean => {
    const i = STAGE_ORDER.indexOf(id);
    if (i < 0) return false;
    if (i === 0) return true;
    return (data.stages[STAGE_ORDER[i - 1]!]?.clears ?? 0) > 0;
  };
  const chapterStars = (chapterId: number): number => {
    const ch = CHAPTERS.find((c) => c.id === chapterId);
    if (!ch) return 0;
    let n = 0;
    for (const id of ch.stages) n += (data.stages[id]?.stars ?? []).filter(Boolean).length;
    return n;
  };
  const chestCost = (chestId: string, count: number): number => {
    const c = CHESTS[chestId];
    if (!c) return 0;
    return count === 10 ? c.cost10 : c.cost * Math.max(1, count);
  };
  const pickRarity = (weights: number[]): number => {
    const sum = weights.reduce((a, w) => a + Math.max(0, w), 0);
    let x = rand() * sum;
    for (let i = 0; i < weights.length; i++) {
      x -= Math.max(0, weights[i] ?? 0);
      if (x < 0) return i;
    }
    return 0;
  };

  const api: MetaApi = {
    get data() {
      return data;
    },
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    sheet,
    bonus: () => sheetToBonus(sheet()),
    power: () => sheetPower(sheet()),
    itemSheet,
    getItem,
    isEquipped,
    equip(uid) {
      const it = getItem(uid);
      const slot: EquipSlot | undefined = it ? EQUIPS[it.defId]?.slot : undefined;
      if (!it || !slot) return fail("notFound");
      data.equipped[slot] = uid;
      changed();
      return OK;
    },
    unequip(slot) {
      if (data.equipped[slot] === null) return fail("notFound");
      data.equipped[slot] = null;
      changed();
      return OK;
    },
    upgradeCost: (uid) => {
      const it = getItem(uid);
      return it ? upgradeCostOf(it) : 0;
    },
    upgradeItem(uid) {
      const it = getItem(uid);
      if (!it) return fail("notFound");
      const cost = upgradeCostOf(it);
      if (cost <= 0) return fail("maxLevel");
      if (data.gold < cost) return fail("notEnoughGold");
      data.gold -= cost;
      it.level++;
      changed();
      return OK;
    },
    salvageValue,
    salvageItem(uid) {
      const idx = data.items.findIndex((i) => i.uid === uid);
      if (idx < 0) return fail("notFound");
      if (isEquipped(uid)) return fail("equipped");
      data.gold += salvageValue(uid);
      data.items.splice(idx, 1);
      changed();
      return OK;
    },
    sigilLevel,
    sigilUnlocked,
    sigilCost(id) {
      const nd = SIGILS[id];
      if (!nd) return 0;
      const lv = sigilLevel(id);
      return lv >= nd.maxLevel ? 0 : sigilLevelCost(nd, lv + 1);
    },
    upgradeSigil(id) {
      const nd = SIGILS[id];
      if (!nd) return fail("notFound");
      if (!sigilUnlocked(id)) return fail("locked");
      const lv = sigilLevel(id);
      if (lv >= nd.maxLevel) return fail("maxLevel");
      const cost = sigilLevelCost(nd, lv + 1);
      if (data.shard < cost) return fail("notEnoughShard");
      data.shard -= cost;
      data.sigils[id] = lv + 1;
      changed();
      return OK;
    },
    stageUnlocked,
    stageRecord,
    chapterStars,
    milestoneClaimed: (chapterId, stars) => data.milestones[`${chapterId}:${stars}`] === true,
    claimMilestone(chapterId, stars) {
      const ch = CHAPTERS.find((c) => c.id === chapterId);
      const m = ch?.milestones.find((x) => x.stars === stars);
      if (!ch || !m) return fail("notFound");
      if (data.milestones[`${chapterId}:${stars}`]) return fail("alreadyClaimed");
      if (chapterStars(chapterId) < stars) return fail("notReached");
      data.milestones[`${chapterId}:${stars}`] = true;
      data.gold += m.gold;
      data.crystal += m.crystal;
      data.shard += m.shard;
      changed();
      return OK;
    },
    /** Bản rút gọn: thắng thì ghi sao và số lần qua, cộng tinh thể, mở mảnh ký ức boss của ải. */
    applyRunResult(stageId, victory, stars): RunLoot {
      const loot: RunLoot = { gold: 0, shard: 0, crystal: 0, items: [], salvaged: [], newStars: [], firstClear: false, memories: [] };
      if (!STAGES[stageId]) return loot;
      const rec = data.stages[stageId] ?? { stars: [false, false, false], clears: 0, bestTicks: 0 };
      if (victory) {
        loot.firstClear = rec.clears === 0;
        rec.clears++;
        stars.forEach((s, i) => {
          if (s && !rec.stars[i]) {
            rec.stars[i] = true;
            loot.newStars.push(i);
          }
        });
        loot.gold = 420;
        loot.crystal = 6 + loot.newStars.length * 10;
        const boss = MEMORY_LIST.find((m) => m.source === "boss" && m.stage === stageId);
        if (boss && !data.codex.memories[boss.id]) {
          data.codex.memories[boss.id] = true;
          loot.memories.push(boss.id);
        }
      }
      const elite = MEMORY_LIST.find((m) => m.source === "elite" && m.chapter === (chapterOfStage(stageId)?.id ?? 0) && !data.codex.memories[m.id]);
      if (elite) {
        data.codex.memories[elite.id] = true;
        loot.memories.push(elite.id);
      }
      data.stages[stageId] = rec;
      data.gold += loot.gold;
      data.crystal += loot.crystal;
      data.runs++;
      changed();
      return loot;
    },
    chestCost,
    openChest(chestId, count): ChestResult {
      const c = CHESTS[chestId];
      if (!c) return fail("notFound");
      const n = count === 10 ? 10 : 1;
      const cost = chestCost(chestId, n);
      if (data.crystal < cost) return fail("notEnoughCrystal");
      data.crystal -= cost;
      const items: ItemInstance[] = [];
      const salvaged: { item: ItemInstance; gold: number }[] = [];
      let hitGuarantee = false;
      for (let i = 0; i < n; i++) {
        let r = pickRarity(c.weights);
        if (data.chest.sinceEpic + 1 >= c.pityEpic) r = Math.max(r, 3);
        if (n === 10 && i === 9 && !hitGuarantee) r = Math.max(r, c.tenGuarantee);
        if (r >= c.tenGuarantee) hitGuarantee = true;
        data.chest.sinceEpic = r >= 3 ? 0 : data.chest.sinceEpic + 1;
        data.chest.opened++;
        const def = EQUIP_LIST[Math.floor(rand() * EQUIP_LIST.length)]!;
        const it = newItem(def.id, RARITIES[r] ?? "common", 1);
        seeItem(it);
        if (bagCount() >= EQUIP_TUNING.bagSize) {
          const gold = salvageGold(it);
          data.gold += gold;
          salvaged.push({ item: it, gold });
        } else {
          data.items.push(it);
          items.push(it);
        }
      }
      changed();
      return { ok: true, items, salvaged };
    },
    enemyKills: (a) => data.codex.kills[a] ?? 0,
    itemSeen: (id) => data.codex.items[id] ?? -1,
    memoryUnlocked: (id) => data.codex.memories[id] === true,
    seen: (id) => data.seen[id] === true,
    markSeen(id) {
      if (data.seen[id]) return;
      data.seen[id] = true;
      changed();
    },
    setSetting(key, value) {
      settings[key] = value;
      changed();
    },
    exportString: () => JSON.stringify(data),
    importString: () => fail("badData"),
    resetAll() {
      /* trang thử không cần */
    },
    flush: async () => {},
  };
  return api;
}
