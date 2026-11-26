/*
 * Phép tính thuần đọc file lưu: cây Nguyệt Ấn, mở ải, sao của chapter, bảng chỉ số tổng.
 * Các hàm ở đây không sửa SaveData.
 */
import { CHAPTERS } from "../data/chapters";
import type { ChapterDef } from "../data/chapters";
import { CODEX_ENEMIES } from "../data/codex";
import { EQUIPS, EQUIP_LIST, EQUIP_SLOTS, EQUIP_TUNING } from "../data/equipment";
import type { EquipSlot, ItemInstance } from "../data/equipment";
import { MEMORY_LIST } from "../data/memories";
import type { MemoryDef } from "../data/memories";
import { addSheet } from "../data/metaStats";
import type { StatSheet } from "../data/metaStats";
import { SIGILS, SIGIL_NODES, sigilLevelCost } from "../data/sigils";
import { STAGES } from "../data/stages";
import type { StageConfig } from "../data/stages";
import { itemSheet } from "./items";
import type { SaveData } from "./types";

type Data = Readonly<SaveData>;

// ---- trang bị ----

export function findItem(d: Data, uid: number): ItemInstance | undefined {
  return d.items.find((i) => i.uid === uid);
}

export function isEquipped(d: Data, uid: number): boolean {
  for (const s of EQUIP_SLOTS) if (d.equipped[s] === uid) return true;
  return false;
}

/** Món đang mặc ở một ô. */
export function equippedItem(d: Data, slot: EquipSlot): ItemInstance | undefined {
  const uid = d.equipped[slot];
  return uid === null ? undefined : findItem(d, uid);
}

/** Đồ trong túi (không tính đồ đang mặc). */
export function bagItems(d: Data): ItemInstance[] {
  return d.items.filter((i) => !isEquipped(d, i.uid));
}

export function bagCount(d: Data): number {
  return bagItems(d).length;
}

export function bagFull(d: Data): boolean {
  return bagCount(d) >= EQUIP_TUNING.bagSize;
}

/**
 * Món vừa được thêm gần nhất (uid lớn nhất từng cấp phát), ví dụ quà của claimMilestone hay món rơi cuối
 * của applyRunResult. undefined nếu món đó không còn trong túi (đã phân giải, tự phân giải vì túi đầy).
 * Gọi ngay sau thao tác cần biết, vì lần cấp phát sau sẽ thay nó.
 */
export function lastGrantedItem(meta: { readonly data: Data }): ItemInstance | undefined {
  return findItem(meta.data, meta.data.nextUid - 1);
}

// ---- cây Nguyệt Ấn ----

export function sigilLevel(d: Data, id: string): number {
  return d.sigils[id] ?? 0;
}

export function sigilUnlocked(d: Data, id: string): boolean {
  const node = SIGILS[id];
  if (!node) return false;
  return node.requires.every((r) => sigilLevel(d, r) >= 1);
}

export function sigilCost(d: Data, id: string): number {
  const node = SIGILS[id];
  if (!node) return 0;
  const lv = sigilLevel(d, id);
  return lv >= node.maxLevel ? 0 : sigilLevelCost(node, lv + 1);
}

/** Tổng mảnh ấn để đưa toàn bộ cây lên tối đa từ trạng thái hiện tại. */
export function sigilShardToMax(d: Data): number {
  let sum = 0;
  for (const n of SIGIL_NODES) {
    for (let l = sigilLevel(d, n.id) + 1; l <= n.maxLevel; l++) sum += sigilLevelCost(n, l);
  }
  return sum;
}

export function sigilSheet(d: Data): StatSheet {
  const sheet: StatSheet = {};
  for (const n of SIGIL_NODES) {
    const lv = sigilLevel(d, n.id);
    if (lv > 0) sheet[n.stat] = (sheet[n.stat] ?? 0) + n.perLevel * lv;
  }
  return sheet;
}

/** Chỉ số cộng dồn từ đồ đang mặc. */
export function gearSheet(d: Data): StatSheet {
  const sheet: StatSheet = {};
  for (const s of EQUIP_SLOTS) {
    const it = equippedItem(d, s);
    if (it && EQUIPS[it.defId]) addSheet(sheet, itemSheet(it));
  }
  return sheet;
}

export function totalSheet(d: Data): StatSheet {
  return addSheet(gearSheet(d), sigilSheet(d));
}

// ---- chapter và ải ----

/** Chapter chứa stage và vị trí của stage trong chapter. */
export function locateStage(stageId: string): { chapter: ChapterDef; index: number; chapterIndex: number } | undefined {
  for (let ci = 0; ci < CHAPTERS.length; ci++) {
    const ch = CHAPTERS[ci];
    if (!ch) continue;
    const idx = ch.stages.indexOf(stageId);
    if (idx >= 0) return { chapter: ch, index: idx, chapterIndex: ci };
  }
  return undefined;
}

function cleared(d: Data, stageId: string | undefined): boolean {
  return stageId !== undefined && (d.stages[stageId]?.clears ?? 0) > 0;
}

export function stageUnlocked(d: Data, stageId: string): boolean {
  if (!STAGES[stageId]) return false;
  const loc = locateStage(stageId);
  if (!loc) return false;
  if (loc.index > 0) return cleared(d, loc.chapter.stages[loc.index - 1]);
  if (loc.chapterIndex === 0) return true;
  const prev = CHAPTERS[loc.chapterIndex - 1];
  return !!prev && cleared(d, prev.stages[prev.stages.length - 1]);
}

export function chapterStars(d: Data, chapterId: number): number {
  const ch = CHAPTERS.find((c) => c.id === chapterId);
  if (!ch) return 0;
  let n = 0;
  for (const id of ch.stages) for (const s of d.stages[id]?.stars ?? []) if (s) n++;
  return n;
}

/** Số sao tối đa của một chapter (tổng điều kiện sao các stage). */
export function chapterMaxStars(chapterId: number): number {
  const ch = CHAPTERS.find((c) => c.id === chapterId);
  if (!ch) return 0;
  let n = 0;
  for (const id of ch.stages) n += STAGES[id]?.stars.length ?? 0;
  return n;
}

export function milestoneKey(chapterId: number, stars: number): string {
  return `${chapterId}:${stars}`;
}

/** Stage cao nhất đang mở (để màn chọn ải chọn sẵn). */
export function latestUnlockedStage(d: Data): StageConfig | undefined {
  let last: StageConfig | undefined;
  for (const ch of CHAPTERS) {
    for (const id of ch.stages) {
      const st = STAGES[id];
      if (st && stageUnlocked(d, id)) last = st;
    }
  }
  return last;
}

/** Số phòng tinh anh đã qua: phòng kind "elite" có chỉ số nhỏ hơn roomsCleared. */
export function elitesCleared(stage: StageConfig, roomsCleared: number): number {
  let n = 0;
  stage.rooms.forEach((r, i) => {
    if (r.kind === "elite" && i < roomsCleared) n++;
  });
  return n;
}

// ---- mảnh ký ức ----

/** Các mảnh ký ức của một chapter, theo thứ tự đọc trong Codex. */
export function memoriesOfChapter(chapterId: number): MemoryDef[] {
  return MEMORY_LIST.filter((m) => m.chapter === chapterId);
}

/** Mảnh ký ức boss của stage (mở khi thắng stage đó). */
export function bossMemoryOf(stageId: string): MemoryDef | undefined {
  return MEMORY_LIST.find((m) => m.source === "boss" && m.stage === stageId);
}

/** Mảnh tinh anh kế tiếp chưa mở của chapter, undefined nếu đã mở hết. */
export function nextEliteMemory(d: Data, chapterId: number): MemoryDef | undefined {
  return MEMORY_LIST.find((m) => m.chapter === chapterId && m.source === "elite" && d.codex.memories[m.id] !== true);
}

export function memoryUnlocked(d: Data, id: string): boolean {
  return d.codex.memories[id] === true;
}

/** Mảnh ký ức đã mở, theo thứ tự đọc. Cho chapterId thì chỉ lấy chapter đó. */
export function unlockedMemories(d: Data, chapterId?: number): MemoryDef[] {
  return MEMORY_LIST.filter((m) => (chapterId === undefined || m.chapter === chapterId) && memoryUnlocked(d, m.id));
}

/** Số mảnh đã mở trên tổng (cho chapterId thì chỉ tính chapter đó). */
export function memoryProgress(d: Data, chapterId?: number): { unlocked: number; total: number } {
  const all = chapterId === undefined ? MEMORY_LIST : memoriesOfChapter(chapterId);
  return { unlocked: all.filter((m) => memoryUnlocked(d, m.id)).length, total: all.length };
}

// ---- codex ----

/** Số quái loại này đã hạ, 0 là chưa gặp. */
export function enemyKills(d: Data, archetype: string): number {
  return Object.hasOwn(d.codex.kills, archetype) ? (d.codex.kills[archetype] ?? 0) : 0;
}

/** Bậc độ hiếm cao nhất từng cầm của loại đồ, -1 là chưa có. */
export function itemSeen(d: Data, defId: string): number {
  return Object.hasOwn(d.codex.items, defId) ? (d.codex.items[defId] ?? -1) : -1;
}

/** Số loại quái trong CODEX_ENEMIES đã gặp trên tổng (cho chapterId thì chỉ chapter đó). */
export function enemyProgress(d: Data, chapterId?: number): { seen: number; total: number } {
  const all = CODEX_ENEMIES.filter((e) => chapterId === undefined || e.chapter === chapterId);
  return { seen: all.filter((e) => enemyKills(d, e.id) > 0).length, total: all.length };
}

/** Số loại trang bị đã từng cầm trên tổng EQUIP_LIST. */
export function itemProgress(d: Data): { seen: number; total: number } {
  return { seen: EQUIP_LIST.filter((e) => itemSeen(d, e.id) >= 0).length, total: EQUIP_LIST.length };
}
