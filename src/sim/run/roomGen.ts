import type { ArenaConfig, WaveConfig, WaveGroup } from "../../data/arenas";
import { ROOM_TUNING, SPAWN_COST } from "../../data/stages";
import type { RoomSpec } from "../../data/stages";
import type { Rng } from "../core/rng";

/*
 * Sinh đợt quái của một phòng từ RoomSpec (ngân sách, pool loại quái, quái cố định).
 * Hàm thuần: cùng spec, cùng trạng thái RNG thì cùng kết quả.
 *
 * Run dùng một RNG riêng gieo từ roomVariant và chỉ số phòng (roomSeed) thay vì world.rng trực tiếp,
 * để khôi phục snapshot thì dựng lại được đúng danh sách đợt mà không phải lưu nó vào RunState.
 */

const EPS = 1e-9;

/** Seed của RNG sinh đợt quái cho phòng index có roomVariant cho trước. */
export function roomSeed(variant: number, index: number): number {
  return (Math.imul(variant + 1, 0x9e3779b1) ^ Math.imul(index + 1, 0x85ebca6b)) | 0;
}

/**
 * Chia ngân sách cho các đợt theo trọng số 1 + i * waveRamp, rồi tiêu ngân sách từng đợt bằng cách rút loại
 * quái theo trọng số pool. Loại quá đắt so với phần còn lại hoặc đã đủ maxPerWave thì bị loại khỏi lượt rút,
 * nên phần dư cuối cùng tự dồn cho loại rẻ nhất (swarm). Phần lẻ không tiêu hết chuyển sang đợt sau.
 * Mỗi đợt ít nhất một con. Quái cố định (tinh anh, boss) đứng đầu đợt cuối, mỗi con một bầy.
 */
export function generateRoomWaves(spec: RoomSpec, rng: Rng): WaveConfig[] {
  const n = Math.max(1, Math.floor(spec.waves));
  const ramp = ROOM_TUNING.waveRamp;
  let weightSum = 0;
  for (let i = 0; i < n; i++) weightSum += 1 + i * ramp;

  // Loại quái hợp lệ theo thứ tự khai báo của pool (thứ tự khóa chuỗi trong JS là cố định).
  const types: string[] = [];
  for (const t of Object.keys(spec.pool)) {
    if ((spec.pool[t] ?? 0) > 0 && SPAWN_COST[t]) types.push(t);
  }
  const cheapest = cheapestType(types);
  const fixed = spec.fixed ?? [];
  const budget = Math.max(0, spec.budget);

  const waves: WaveConfig[] = [];
  let carry = 0;
  for (let i = 0; i < n; i++) {
    let left = (budget * (1 + i * ramp)) / weightSum + carry;
    const groups: WaveGroup[] = [];
    const counts: Record<string, number> = {};
    const isLast = i === n - 1;

    if (isLast) {
      for (const f of fixed) {
        const count = Math.max(0, Math.floor(f.count));
        if (count > 0) groups.push({ archetype: f.archetype, count, packSize: 1 });
      }
    }

    if (budget > 0) {
      for (;;) {
        let total = 0;
        for (const t of types) if (fits(t, left, counts)) total += spec.pool[t] ?? 0;
        if (total <= 0) break;
        let r = rng.next() * total;
        let pick = "";
        for (const t of types) {
          if (!fits(t, left, counts)) continue;
          pick = t;
          r -= spec.pool[t] ?? 0;
          if (r < 0) break;
        }
        const c = SPAWN_COST[pick]!;
        const pack = rng.int(c.packMin, c.packMax + 1);
        const room = c.maxPerWave - (counts[pick] ?? 0);
        const afford = Math.floor(left / c.cost + EPS);
        const k = Math.max(1, Math.min(pack, room, afford));
        groups.push({ archetype: pick, count: k, packSize: k });
        counts[pick] = (counts[pick] ?? 0) + k;
        left -= k * c.cost;
      }

      // Mỗi đợt ít nhất một con (đợt cuối đã có quái cố định thì thôi).
      if (groups.length === 0 && cheapest !== "") {
        groups.push({ archetype: cheapest, count: 1, packSize: 1 });
        left -= SPAWN_COST[cheapest]!.cost;
      }
    }

    carry = Math.max(0, left);
    waves.push({ groups });
  }
  return waves;
}

function fits(t: string, left: number, counts: Record<string, number>): boolean {
  const c = SPAWN_COST[t]!;
  return c.cost <= left + EPS && (counts[t] ?? 0) < c.maxPerWave;
}

function cheapestType(types: readonly string[]): string {
  let best = "";
  let bestCost = Infinity;
  for (const t of types) {
    const cost = SPAWN_COST[t]!.cost;
    if (cost < bestCost) {
      bestCost = cost;
      best = t;
    }
  }
  return best;
}

/** ArenaConfig cho director của một phòng. Các trường của sân thử Phase 0 để giá trị trung tính. */
export function roomArena(spec: RoomSpec, waves: WaveConfig[]): ArenaConfig {
  return {
    halfSize: spec.halfSize,
    gridCellSize: 2,
    waves,
    spawnRingMin: ROOM_TUNING.spawnRingMin,
    spawnRingMax: ROOM_TUNING.spawnRingMax,
    packSpread: ROOM_TUNING.packSpread,
    firstWaveDelaySec: ROOM_TUNING.firstWaveDelaySec,
    waveRestSec: ROOM_TUNING.waveRestSec,
    enemyCount: 0,
    enemyArchetype: "dummy",
    spawnSafeRadius: 4,
  };
}

/** Tổng ngân sách đã tiêu của một danh sách đợt (bỏ qua loại không có giá, tức quái cố định). */
export function spentBudget(waves: readonly WaveConfig[]): number {
  let s = 0;
  for (const w of waves) {
    for (const g of w.groups) {
      const c = SPAWN_COST[g.archetype];
      if (c) s += c.cost * g.count;
    }
  }
  return s;
}
