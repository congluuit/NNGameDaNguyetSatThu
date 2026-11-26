import { describe, expect, it } from "vitest";
import { CHAPTERS, ECONOMY } from "../data/chapters";
import { CHEST_LIST } from "../data/chests";
import { EQUIPS, EQUIP_SLOTS, RARITIES } from "../data/equipment";
import type { ItemInstance } from "../data/equipment";
import { POWER_WEIGHTS } from "../data/metaStats";
import { SIGIL_NODES } from "../data/sigils";
import { STAGES } from "../data/stages";
import type { StageConfig } from "../data/stages";
import { emptyRunStats } from "../sim/run/runState";
import { createMeta, memoryStorage } from "./index";
import { itemPower, rarityRank } from "./items";
import { bagItems, equippedItem, memoryProgress, sigilShardToMax } from "./progress";
import { newSave } from "./save";
import type { MetaApi } from "./types";

/*
 * Mô phỏng tiến trình để cân kinh tế: đi lần lượt cả 9 ải theo thứ tự CHAPTERS, mỗi ải
 * chơi 3 lượt thắng (lần 1 đạt 1 sao, lần 2 đạt 2 sao, lần 3 đủ 3 sao) rồi sang ải kế, xong thì cày ải cuối
 * thêm FARM lượt. Sau mỗi lượt: nhận quà mốc sao, tiêu hết tinh thể mở rương (mở mười khi đủ, còn lại mở một),
 * mặc món tốt nhất từng ô (độ hiếm trước, lực chiến sau), phân giải phần còn lại, tiêu hết vàng nâng đồ đang mặc
 * (lời nhất theo lực chiến trên vàng), tiêu hết mảnh ấn (nút rẻ nhất đang mở trước).
 * In bảng sau lượt cuối của mỗi ải và ghi progression.txt vào NST_OUT_DIR (mặc định thư mục tạm của hệ điều hành).
 *
 * Giả định số quái hạ mỗi lượt: tổng ngân sách các phòng chia 1.5 cộng quái cố định (tinh anh, boss).
 */

const ORDER = CHAPTERS.flatMap((c) => c.stages);
const PLAYS_PER_STAGE = 3;
const FARM = 13;
const TOTAL = ORDER.length * PLAYS_PER_STAGE + FARM;
const CHECKPOINTS = [...ORDER.map((_, i) => (i + 1) * PLAYS_PER_STAGE), TOTAL];
const CHEST = CHEST_LIST[0]!;

function estKills(stage: StageConfig): number {
  let budget = 0;
  let fixed = 0;
  for (const r of stage.rooms) {
    budget += r.budget;
    for (const f of r.fixed ?? []) fixed += f.count;
  }
  return Math.round(budget / 1.5) + fixed;
}

function gearScore(it: ItemInstance): number {
  return rarityRank(it.rarity) * 100000 + itemPower(it);
}

function manageGear(m: MetaApi): void {
  for (const it of bagItems(m.data)) {
    const slot = EQUIPS[it.defId]?.slot;
    if (!slot) continue;
    const cur = equippedItem(m.data, slot);
    if (!cur || gearScore(it) > gearScore(cur)) m.equip(it.uid);
  }
  for (const it of bagItems(m.data)) m.salvageItem(it.uid);
}

function spendGold(m: MetaApi): number {
  let spent = 0;
  for (;;) {
    let best: { uid: number; ratio: number; cost: number } | null = null;
    for (const slot of EQUIP_SLOTS) {
      const it = equippedItem(m.data, slot);
      if (!it) continue;
      const cost = m.upgradeCost(it.uid);
      if (cost <= 0 || cost > m.data.gold) continue;
      // Món chỉ có vàng (lực chiến 0) vẫn được nâng, nhưng xếp sau.
      const ratio = (itemPower(it, it.level + 1) - itemPower(it) + 0.01) / cost;
      if (!best || ratio > best.ratio) best = { uid: it.uid, ratio, cost };
    }
    if (!best) return spent;
    m.upgradeItem(best.uid);
    spent += best.cost;
  }
}

function spendShard(m: MetaApi): number {
  let spent = 0;
  for (;;) {
    let best: { id: string; cost: number; gain: number } | null = null;
    for (const n of SIGIL_NODES) {
      if (!m.sigilUnlocked(n.id)) continue;
      const cost = m.sigilCost(n.id);
      if (cost <= 0 || cost > m.data.shard) continue;
      const gain = n.perLevel * POWER_WEIGHTS[n.stat];
      if (!best || cost < best.cost || (cost === best.cost && gain > best.gain)) best = { id: n.id, cost, gain };
    }
    if (!best) return spent;
    m.upgradeSigil(best.id);
    spent += best.cost;
  }
}

/** Tiêu hết tinh thể mở rương: mở mười khi đủ, phần lẻ mở một. Trả số rương đã mở. */
function spendCrystal(m: MetaApi): number {
  let n = 0;
  for (;;) {
    const c10 = m.chestCost(CHEST.id, 10);
    const c1 = m.chestCost(CHEST.id, 1);
    const count = m.data.crystal >= c10 ? 10 : m.data.crystal >= c1 ? 1 : 0;
    if (count === 0) return n;
    const r = m.openChest(CHEST.id, count);
    if (!r.ok) return n;
    n += count;
    manageGear(m);
  }
}

interface Snapshot {
  runs: number;
  stage: string;
  power: number;
  damageMul: number;
  maxHpAdd: number;
  damageTakenMul: number;
  gear: string;
  rarities: number[];
  sigilLevels: number;
  goldEarned: number;
  goldLeft: number;
  crystalEarned: number;
  chests: number;
  shardEarned: number;
  memories: number;
}

interface SimResult {
  snaps: Snapshot[];
  goldPerRun: Record<string, number>;
  crystalPerRun: Record<string, number>;
}

async function simulate(seed: number): Promise<SimResult> {
  const m = await createMeta(memoryStorage(), { seed, saveDelayMs: 1e9 });
  const plays: Record<string, number> = {};
  const goldPerRun: Record<string, number> = {};
  const crystalPerRun: Record<string, number> = {};
  let goldEarned = 0;
  let shardEarned = 0;
  let crystalEarned = 0;
  let chests = 0;
  const snaps: Snapshot[] = [];
  for (let run = 1; run <= TOTAL; run++) {
    const id = ORDER[Math.min(ORDER.length - 1, Math.floor((run - 1) / PLAYS_PER_STAGE))]!;
    const stage = STAGES[id]!;
    expect(m.stageUnlocked(id)).toBe(true);
    const k = (plays[id] = (plays[id] ?? 0) + 1);
    const stars = [true, k >= 2, k >= 3];
    const g0 = m.data.gold;
    const s0 = m.data.shard;
    const c0 = m.data.crystal;
    const loot = m.applyRunResult(id, true, stars, {
      ...emptyRunStats(),
      kills: estKills(stage),
      roomsCleared: stage.rooms.length,
      ticks: 9000,
    });
    goldPerRun[id] ??= loot.gold;
    if (k === PLAYS_PER_STAGE) crystalPerRun[id] = loot.crystal - loot.newStars.length * ECONOMY.crystalPerNewStar;
    for (const ch of CHAPTERS) for (const ms of ch.milestones) m.claimMilestone(ch.id, ms.stars);
    crystalEarned += m.data.crystal - c0;
    manageGear(m);
    chests += spendCrystal(m);
    goldEarned += m.data.gold - g0;
    shardEarned += m.data.shard - s0;
    spendGold(m);
    spendShard(m);
    if (CHECKPOINTS.includes(run)) {
      const b = m.bonus();
      const rarities = RARITIES.map(() => 0);
      for (const s of EQUIP_SLOTS) {
        const it = equippedItem(m.data, s);
        if (it) rarities[rarityRank(it.rarity)]!++;
      }
      snaps.push({
        runs: run,
        stage: id,
        power: m.power(),
        damageMul: b.damageMul,
        maxHpAdd: b.maxHpAdd,
        damageTakenMul: b.damageTakenMul,
        gear: EQUIP_SLOTS.map((s) => {
          const it = equippedItem(m.data, s);
          return it ? `${it.rarity[0]}${it.level}` : "-";
        }).join(" "),
        rarities,
        sigilLevels: Object.values(m.data.sigils).reduce((a, x) => a + x, 0),
        goldEarned,
        goldLeft: m.data.gold,
        crystalEarned,
        chests,
        shardEarned,
        memories: memoryProgress(m.data).unlocked,
      });
    }
  }
  return { snaps, goldPerRun, crystalPerRun };
}

async function writeReport(text: string): Promise<void> {
  try {
    const spec = "node:fs";
    const fs = (await import(/* @vite-ignore */ spec)) as {
      mkdirSync(p: string, o: { recursive: boolean }): void;
      writeFileSync(p: string, d: string): void;
    };
    const os = (await import(/* @vite-ignore */ "node:" + "os")) as { tmpdir(): string };
    const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
    const dir = env.NST_OUT_DIR ?? `${os.tmpdir()}/nanosatthu-meta`;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(`${dir}/progression.txt`, text);
  } catch {
    // Không ghi được thì chỉ in ra.
  }
}

describe("mô phỏng tiến trình kinh tế", () => {
  it(`đi hết ${ORDER.length} ải rồi cày ải cuối, tiêu tinh thể vào rương`, async () => {
    const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
    const all = await Promise.all(seeds.map((s) => simulate(s)));
    const n = all.length;
    const lines: string[] = [];
    lines.push(`Ước lượng quái hạ mỗi lượt: ${ORDER.map((id) => `${id}=${estKills(STAGES[id]!)}`).join(", ")}`);
    lines.push(`Vàng lượt đầu mỗi ải (seed 1, đã nhân goldMul lúc đó): ${JSON.stringify(all[0]!.goldPerRun)}`);
    lines.push(`Tinh thể một lượt thắng không sao mới (lượt cày): ${JSON.stringify(all[0]!.crystalPerRun)}`);
    lines.push(`Rương ${CHEST.id}: ${CHEST.cost} một, ${CHEST.cost10} mười, bảo hiểm Sử thi sau ${CHEST.pityEpic}`);
    lines.push(`Cả cây ấn: ${sigilShardToMax({ ...newSave(1), sigils: {} })} mảnh`);
    lines.push("");
    lines.push(`Trung bình ${n} seed. Mốc là lượt cuối (3 sao) của mỗi ải, dòng cuối sau ${FARM} lượt cày ải cuối.`);
    lines.push(
      "lượt | ải | quái hp x / dmg x | lực chiến (min..max) | hệ số sát thương | máu cộng | nhận sát thương | vàng kiếm | vàng dư | tinh thể kiếm | rương mở | mảnh kiếm | cấp ấn | đồ c/f/r/e/l | ký ức",
    );
    for (let i = 0; i < CHECKPOINTS.length; i++) {
      const row = all.map((r) => r.snaps[i]!);
      const avg = (f: (s: Snapshot) => number): number => row.reduce((a, s) => a + f(s), 0) / row.length;
      const p = row.map((s) => s.power);
      const st = STAGES[row[0]!.stage]!;
      lines.push(
        [
          CHECKPOINTS[i],
          row[0]!.stage,
          `${st.baseHpMul.toFixed(2)} / ${st.baseDamageMul.toFixed(2)}`,
          `${Math.round(avg((s) => s.power))} (${Math.min(...p)}..${Math.max(...p)})`,
          avg((s) => s.damageMul).toFixed(3),
          Math.round(avg((s) => s.maxHpAdd)),
          avg((s) => s.damageTakenMul).toFixed(3),
          Math.round(avg((s) => s.goldEarned)),
          Math.round(avg((s) => s.goldLeft)),
          Math.round(avg((s) => s.crystalEarned)),
          avg((s) => s.chests).toFixed(1),
          Math.round(avg((s) => s.shardEarned)),
          avg((s) => s.sigilLevels).toFixed(1),
          RARITIES.map((_, k) => avg((s) => s.rarities[k] ?? 0).toFixed(1)).join("/"),
          avg((s) => s.memories).toFixed(1),
        ].join(" | "),
      );
    }
    lines.push("");
    lines.push("Bộ đồ seed 1 (chữ đầu độ hiếm và cấp; vũ khí, mũ, áo, tay, chân, phụ kiện):");
    for (const s of all[0]!.snaps) lines.push(`${s.runs} ${s.stage}: ${s.gear}`);
    const text = lines.join("\n");
    console.log(text);
    await writeReport(text);

    // Kiểm tra mềm: lực chiến không giảm, có mở rương.
    for (const r of all) {
      for (let i = 1; i < r.snaps.length; i++) expect.soft(r.snaps[i]!.power).toBeGreaterThanOrEqual(r.snaps[i - 1]!.power);
      expect.soft(r.snaps[r.snaps.length - 1]!.chests).toBeGreaterThan(0);
    }
  });
});
