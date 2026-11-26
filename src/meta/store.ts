/*
 * Cài MetaApi: giữ file lưu trong bộ nhớ, mọi thay đổi đi qua đây, báo onChange và tự ghi xuống kho
 * (gom nhịp, mặc định 400 ms). Lỗi ghi chỉ cảnh báo, không làm hỏng game.
 */
import { getChapter } from "../data/chapters";
import { EQUIPS, RARITY } from "../data/equipment";
import type { EquipSlot, ItemInstance } from "../data/equipment";
import { sheetPower, sheetToBonus } from "../data/metaStats";
import type { MetaBonus, StatSheet } from "../data/metaStats";
import { SIGILS } from "../data/sigils";
import { Rng } from "../sim/core/rng";
import type { RunStats } from "../sim/run/runState";
import { chestCost, openChest } from "./chest";
import { decodeExport, encodeExport } from "./codec";
import { itemSheet, salvageGold, upgradeCostAt } from "./items";
import { applyRun, grantItem } from "./loot";
import * as P from "./progress";
import { freshSeed, newSave, parseSave } from "./save";
import type { ChestResult, MetaApi, MetaResult,RunLoot, SaveData, SaveStorage, Settings, StageRecord } from "./types";

export interface MetaOptions {
  /** Gom nhịp ghi xuống kho, mili giây. Mặc định 400. */
  saveDelayMs?: number;
  /** Seed cho file lưu mới (test cần tất định). Mặc định lấy từ đồng hồ. */
  seed?: number;
}

const OK: MetaResult = { ok: true };
const fail = (reason: Exclude<MetaResult, { ok: true }>["reason"]): MetaResult => ({ ok: false, reason });

function warn(msg: string, err: unknown): void {
  try {
    console.warn(`[meta] ${msg}`, err);
  } catch {
    // không có console thì thôi
  }
}

export class MetaStore implements MetaApi {
  private d: SaveData;
  private readonly storage: SaveStorage;
  private readonly listeners = new Set<() => void>();
  private readonly delay: number;
  private readonly seed: number | undefined;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private writing: Promise<void> = Promise.resolve();

  constructor(data: SaveData, storage: SaveStorage, opts: MetaOptions = {}) {
    this.d = data;
    this.storage = storage;
    this.delay = opts.saveDelayMs ?? 400;
    this.seed = opts.seed;
  }

  get data(): Readonly<SaveData> {
    return this.d;
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  /** Báo thay đổi và hẹn ghi xuống kho. */
  private changed(): void {
    for (const fn of [...this.listeners]) {
      try {
        fn();
      } catch (e) {
        warn("onChange lỗi", e);
      }
    }
    this.scheduleSave();
  }

  private scheduleSave(): void {
    if (this.timer !== null) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, this.delay);
  }

  flush(): Promise<void> {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    let text: string;
    try {
      text = JSON.stringify(this.d);
    } catch (e) {
      warn("không tuần tự hóa được file lưu", e);
      return this.writing;
    }
    // Ghi nối đuôi để lần ghi sau không bị lần ghi trước đè.
    this.writing = this.writing.then(async () => {
      try {
        await this.storage.save(text);
      } catch (e) {
        warn("ghi file lưu lỗi", e);
      }
    });
    return this.writing;
  }

  // ---- chỉ số ----

  sheet(): StatSheet {
    return P.totalSheet(this.d);
  }

  bonus(): MetaBonus {
    return sheetToBonus(this.sheet());
  }

  power(): number {
    return sheetPower(this.sheet());
  }

  itemSheet(item: ItemInstance, level?: number): StatSheet {
    return itemSheet(item, level ?? item.level);
  }

  // ---- trang bị ----

  getItem(uid: number): ItemInstance | undefined {
    return P.findItem(this.d, uid);
  }

  isEquipped(uid: number): boolean {
    return P.isEquipped(this.d, uid);
  }

  equip(uid: number): MetaResult {
    const it = P.findItem(this.d, uid);
    const def = it ? EQUIPS[it.defId] : undefined;
    if (!it || !def) return fail("notFound");
    if (this.d.equipped[def.slot] === uid) return OK;
    this.d.equipped[def.slot] = uid;
    this.changed();
    return OK;
  }

  unequip(slot: EquipSlot): MetaResult {
    if (!Object.hasOwn(this.d.equipped, slot) || this.d.equipped[slot] === null) return fail("notFound");
    this.d.equipped[slot] = null;
    this.changed();
    return OK;
  }

  upgradeCost(uid: number): number {
    const it = P.findItem(this.d, uid);
    return it ? upgradeCostAt(it.rarity, it.level) : 0;
  }

  upgradeItem(uid: number): MetaResult {
    const it = P.findItem(this.d, uid);
    if (!it) return fail("notFound");
    if (it.level >= RARITY[it.rarity].maxLevel) return fail("maxLevel");
    const cost = upgradeCostAt(it.rarity, it.level);
    if (this.d.gold < cost) return fail("notEnoughGold");
    this.d.gold -= cost;
    it.level++;
    this.changed();
    return OK;
  }

  salvageValue(uid: number): number {
    const it = P.findItem(this.d, uid);
    return it ? salvageGold(it) : 0;
  }

  salvageItem(uid: number): MetaResult {
    const idx = this.d.items.findIndex((i) => i.uid === uid);
    const it = this.d.items[idx];
    if (!it) return fail("notFound");
    if (P.isEquipped(this.d, uid)) return fail("equipped");
    this.d.gold += salvageGold(it);
    this.d.items.splice(idx, 1);
    this.changed();
    return OK;
  }

  // ---- cây Nguyệt Ấn ----

  sigilLevel(id: string): number {
    return P.sigilLevel(this.d, id);
  }

  sigilUnlocked(id: string): boolean {
    return P.sigilUnlocked(this.d, id);
  }

  sigilCost(id: string): number {
    return P.sigilCost(this.d, id);
  }

  upgradeSigil(id: string): MetaResult {
    const node = SIGILS[id];
    if (!node) return fail("notFound");
    if (!P.sigilUnlocked(this.d, id)) return fail("locked");
    const lv = P.sigilLevel(this.d, id);
    if (lv >= node.maxLevel) return fail("maxLevel");
    const cost = P.sigilCost(this.d, id);
    if (this.d.shard < cost) return fail("notEnoughShard");
    this.d.shard -= cost;
    this.d.sigils[id] = lv + 1;
    this.changed();
    return OK;
  }

  // ---- chapter ----

  stageUnlocked(stageId: string): boolean {
    return P.stageUnlocked(this.d, stageId);
  }

  stageRecord(stageId: string): StageRecord | undefined {
    return this.d.stages[stageId];
  }

  chapterStars(chapterId: number): number {
    return P.chapterStars(this.d, chapterId);
  }

  milestoneClaimed(chapterId: number, stars: number): boolean {
    return this.d.milestones[P.milestoneKey(chapterId, stars)] === true;
  }

  claimMilestone(chapterId: number, stars: number): MetaResult {
    const ms = getChapter(chapterId)?.milestones.find((m) => m.stars === stars);
    if (!ms) return fail("notFound");
    if (this.milestoneClaimed(chapterId, stars)) return fail("alreadyClaimed");
    if (P.chapterStars(this.d, chapterId) < stars) return fail("notReached");
    this.d.gold += ms.gold;
    this.d.crystal += ms.crystal;
    this.d.shard += ms.shard;
    if (ms.item) {
      // Quà mốc sao luôn vào túi, kể cả túi đầy (không tự phân giải món được tặng).
      const rng = new Rng(this.d.lootSeed);
      grantItem(this.d, rng, ms.item, false);
      this.d.lootSeed = rng.getState();
    }
    this.d.milestones[P.milestoneKey(chapterId, stars)] = true;
    this.changed();
    return OK;
  }

  applyRunResult(stageId: string, victory: boolean, stars: readonly boolean[], stats: RunStats): RunLoot {
    const loot = applyRun(this.d, stageId, victory, stars, stats, this.bonus().goldMul);
    this.changed();
    return loot;
  }

  // ---- rương trang bị ----

  chestCost(chestId: string, count: number): number {
    return chestCost(chestId, count);
  }

  openChest(chestId: string, count: number): ChestResult {
    const res = openChest(this.d, chestId, count);
    if (res.ok) this.changed();
    return res;
  }

  // ---- codex và truyện ----

  enemyKills(archetype: string): number {
    return P.enemyKills(this.d, archetype);
  }

  itemSeen(defId: string): number {
    return P.itemSeen(this.d, defId);
  }

  memoryUnlocked(id: string): boolean {
    return P.memoryUnlocked(this.d, id);
  }

  seen(id: string): boolean {
    return Object.hasOwn(this.d.seen, id) && this.d.seen[id] === true;
  }

  markSeen(id: string): void {
    if (typeof id !== "string" || id.length === 0 || this.seen(id)) return;
    this.d.seen[id] = true;
    this.changed();
  }

  // ---- cài đặt, file lưu ----

  setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
    let v: Settings[K] = value;
    if (key === "sfxVolume" || key === "musicVolume") {
      const n = typeof value === "number" && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : null;
      if (n === null) return;
      v = n as Settings[K];
    }
    if (this.d.settings[key] === v) return;
    this.d.settings[key] = v;
    this.changed();
  }

  exportString(): string {
    return encodeExport(JSON.stringify(this.d));
  }

  importString(text: string): MetaResult {
    const json = decodeExport(text);
    const data = json === null ? null : parseSave(json);
    if (!data) return fail("badData");
    this.d = data;
    this.changed();
    return OK;
  }

  resetAll(): void {
    this.d = newSave(this.seed ?? freshSeed());
    this.changed();
  }
}
