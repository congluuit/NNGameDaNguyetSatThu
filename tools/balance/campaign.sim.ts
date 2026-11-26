/*
 * Mô phỏng cân bằng toàn cục: đi cả chiến dịch 9 ải bằng sim thật và tầng meta thật.
 *
 * Mỗi ải, trước khi "người chơi" qua ải lần đầu, đo bằng bot với đúng trang bị và cây ấn đang có:
 *   - bot bất tử: thời gian qua ải và thời gian hạ boss (đo lượng máu quái so với sát thương người chơi);
 *   - bot đứng chịu đòn với các mức né (hệ số nhân vào sát thương nhận): 1 là không né gì, 0.5 là né được
 *     một nửa (người chơi trung bình), 0.3 là người chơi khá. Ghi tỉ lệ thắng và phòng trung bình tới được.
 * Sau đó ghi PLAYS lượt thắng vào meta (số quái hạ lấy từ lượt bất tử), tiêu hết tài nguyên như người chơi
 * chăm chỉ (mở rương, mặc đồ tốt nhất, nâng đồ, nâng ấn) rồi sang ải kế.
 *
 * Chạy: npx vitest run --config tools/balance/vitest.config.ts
 * Biến môi trường: BAL_SEEDS (số seed mỗi phép đo, mặc định 6), BAL_CAMPAIGNS (số chiến dịch, mặc định 2),
 * BAL_PLAYS (số lượt thắng mỗi ải trước khi sang ải kế, mặc định 3).
 * Kết quả in ra và ghi vào tools/balance/report.txt.
 */
import { writeFileSync } from "node:fs";
import { it } from "vitest";
import { CHAPTERS } from "../../src/data/chapters";
import { CHEST_LIST } from "../../src/data/chests";
import { EQUIPS, EQUIP_SLOTS } from "../../src/data/equipment";
import type { ItemInstance } from "../../src/data/equipment";
import { DEFAULT_HERO } from "../../src/data/heroes";
import { POWER_WEIGHTS } from "../../src/data/metaStats";
import type { MetaBonus } from "../../src/data/metaStats";
import { SIGIL_NODES } from "../../src/data/sigils";
import { STAGES } from "../../src/data/stages";
import type { StageConfig } from "../../src/data/stages";
import { createMeta, memoryStorage } from "../../src/meta/index";
import { itemPower, rarityRank } from "../../src/meta/items";
import { bagItems, equippedItem } from "../../src/meta/progress";
import type { MetaApi } from "../../src/meta/types";
import type { InputCommand } from "../../src/sim/core/input";
import { setupRun, worldOptionsForStage } from "../../src/sim/core/scenario";
import { World } from "../../src/sim/core/world";
import type { RunStats } from "../../src/sim/run/runState";
import { runBotCommand } from "../../src/sim/testkit";

const env = (k: string, d: number) => Number(process.env[k] ?? d);
const SEEDS = env("BAL_SEEDS", 6);
const CAMPAIGNS = env("BAL_CAMPAIGNS", 2);
const PLAYS = env("BAL_PLAYS", 3);
const DODGE = [1, 0.5, 0.3];
const ORDER = CHAPTERS.flatMap((c) => c.stages);
const CHEST = CHEST_LIST[0]!;
const HZ = 60;
const MAX_TICKS = HZ * 60 * 20;

interface RunOut {
  victory: boolean;
  room: number;
  seconds: number;
  bossSeconds: number;
  stats: RunStats;
}

function playRun(stage: StageConfig, seed: number, bonus: MetaBonus, god: boolean): RunOut {
  const w = new World(worldOptionsForStage(stage, seed));
  setupRun(w, stage, [{ playerId: 0, heroId: DEFAULT_HERO, bonus }]);
  w.cheats.godMode = god;
  const cmd: InputCommand = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, buttons: 0, choice: 0 };
  const cmds = new Map<number, InputCommand>([[0, cmd]]);
  let fightTicks = 0;
  let bossTicks = 0;
  for (let i = 0; i < MAX_TICKS; i++) {
    const s = w.run.state;
    if (s.phase === "victory" || s.phase === "defeat") break;
    if (s.phase === "fighting") {
      fightTicks++;
      if (s.roomKind === "boss") bossTicks++;
    }
    runBotCommand(w, cmd);
    w.step(cmds);
    w.drainEvents();
  }
  const s = w.run.state;
  return {
    victory: s.phase === "victory",
    room: s.roomIndex + (s.phase === "victory" ? 1 : 0),
    seconds: fightTicks / HZ,
    bossSeconds: bossTicks / HZ,
    stats: { ...s.stats, killsBy: { ...s.stats.killsBy } },
  };
}

// ---------------------------------------------------------------- người chơi chăm chỉ tiêu tài nguyên

function gearScore(x: ItemInstance): number {
  return rarityRank(x.rarity) * 100000 + itemPower(x);
}

function manageGear(m: MetaApi): void {
  for (const x of bagItems(m.data)) {
    const slot = EQUIPS[x.defId]?.slot;
    if (!slot) continue;
    const cur = equippedItem(m.data, slot);
    if (!cur || gearScore(x) > gearScore(cur)) m.equip(x.uid);
  }
  for (const x of bagItems(m.data)) m.salvageItem(x.uid);
}

function spendAll(m: MetaApi): void {
  for (const ch of CHAPTERS) for (const ms of ch.milestones) m.claimMilestone(ch.id, ms.stars);
  manageGear(m);
  for (;;) {
    const count = m.data.crystal >= m.chestCost(CHEST.id, 10) ? 10 : m.data.crystal >= m.chestCost(CHEST.id, 1) ? 1 : 0;
    if (count === 0 || !m.openChest(CHEST.id, count).ok) break;
    manageGear(m);
  }
  for (;;) {
    let best: { uid: number; ratio: number } | null = null;
    for (const slot of EQUIP_SLOTS) {
      const x = equippedItem(m.data, slot);
      if (!x) continue;
      const cost = m.upgradeCost(x.uid);
      if (cost <= 0 || cost > m.data.gold) continue;
      const ratio = (itemPower(x, x.level + 1) - itemPower(x) + 0.01) / cost;
      if (!best || ratio > best.ratio) best = { uid: x.uid, ratio };
    }
    if (!best) break;
    m.upgradeItem(best.uid);
  }
  for (;;) {
    let best: { id: string; cost: number; gain: number } | null = null;
    for (const n of SIGIL_NODES) {
      if (!m.sigilUnlocked(n.id)) continue;
      const cost = m.sigilCost(n.id);
      if (cost <= 0 || cost > m.data.shard) continue;
      const gain = n.perLevel * POWER_WEIGHTS[n.stat];
      if (!best || cost < best.cost || (cost === best.cost && gain > best.gain)) best = { id: n.id, cost, gain };
    }
    if (!best) break;
    m.upgradeSigil(best.id);
  }
}

// ---------------------------------------------------------------- chiến dịch

interface Row {
  stage: string;
  runs: number;
  power: number;
  dmg: number;
  hp: number;
  taken: number;
  godSec: number;
  bossSec: number;
  win: number[];
  room: number[];
}

async function campaign(seed0: number): Promise<Row[]> {
  const m = await createMeta(memoryStorage(), { seed: seed0, saveDelayMs: 1e9 });
  const rows: Row[] = [];
  let runs = 0;
  for (const id of ORDER) {
    const stage = STAGES[id]!;
    const bonus = m.bonus();
    const gods: RunOut[] = [];
    for (let i = 0; i < Math.max(2, Math.ceil(SEEDS / 2)); i++) gods.push(playRun(stage, seed0 * 1000 + i, bonus, true));
    const win: number[] = [];
    const room: number[] = [];
    for (const f of DODGE) {
      const b = { ...bonus, damageTakenMul: bonus.damageTakenMul * f };
      let wins = 0;
      let rooms = 0;
      for (let i = 0; i < SEEDS; i++) {
        const r = playRun(stage, seed0 * 1000 + 100 + i, b, false);
        if (r.victory) wins++;
        rooms += r.room;
      }
      win.push(wins / SEEDS);
      room.push(rooms / SEEDS);
    }
    const avg = (f: (r: RunOut) => number) => gods.reduce((a, r) => a + f(r), 0) / gods.length;
    rows.push({
      stage: id,
      runs,
      power: m.power(),
      dmg: bonus.damageMul,
      hp: bonus.maxHpAdd,
      taken: bonus.damageTakenMul,
      godSec: avg((r) => r.seconds),
      bossSec: avg((r) => r.bossSeconds),
      win,
      room,
    });
    const ref = gods[0]!;
    for (let k = 1; k <= PLAYS; k++) {
      m.applyRunResult(id, true, [true, k >= 2, k >= 3], ref.stats);
      runs++;
      spendAll(m);
    }
  }
  return rows;
}

function fmt(n: number, d = 2): string {
  return n.toFixed(d);
}

it("chiến dịch 9 ải", async () => {
  const all: Row[][] = [];
  for (let c = 0; c < CAMPAIGNS; c++) all.push(await campaign(c + 1));
  const lines: string[] = [];
  lines.push(`Cân bằng: ${CAMPAIGNS} chiến dịch, ${SEEDS} seed mỗi phép đo, ${PLAYS} lượt thắng mỗi ải. Mức né: ${DODGE.join(", ")}`);
  lines.push("ải | lượt | lực chiến | sát thương x | máu + | nhận x | qua ải (s) | boss (s) | thắng theo mức né | phòng tới được");
  for (let i = 0; i < ORDER.length; i++) {
    const rs = all.map((a) => a[i]!);
    const mean = (f: (r: Row) => number) => rs.reduce((a, r) => a + f(r), 0) / rs.length;
    lines.push(
      [
        ORDER[i],
        fmt(mean((r) => r.runs), 0),
        fmt(mean((r) => r.power), 0),
        fmt(mean((r) => r.dmg)),
        fmt(mean((r) => r.hp), 0),
        fmt(mean((r) => r.taken)),
        fmt(mean((r) => r.godSec), 0),
        fmt(mean((r) => r.bossSec), 0),
        DODGE.map((_, k) => fmt(mean((r) => r.win[k]!) * 100, 0) + "%").join(" / "),
        DODGE.map((_, k) => fmt(mean((r) => r.room[k]!), 1)).join(" / "),
      ].join(" | "),
    );
  }
  const text = lines.join("\n");
  console.log(text);
  writeFileSync(new URL("./report.txt", import.meta.url), text + "\n");
});
