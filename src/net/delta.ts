import type { EntitySnapshot, WorldSnapshot } from "../sim/core/snapshot";
import type { RunState } from "../sim/run/runState";

/*
 * Nén snapshot thành chênh lệch so với snapshot trước, cho đường truyền tin cậy và đúng thứ tự (mỗi delta luôn
 * áp lên đúng snapshot liền trước nó). Không lược bớt số thực: JSON giữ nguyên giá trị double nên máy khách nhận
 * lại đúng từng bit trạng thái của host.
 *
 * Thực thể: thêm (đầy đủ), xóa (id), sửa (chỉ các trường đổi). Trạng thái run: chỉ các khóa cấp một đổi.
 * Director, bẫy: gửi nguyên khi đổi (nhỏ).
 */

export interface SnapshotDelta {
  tick: number;
  nextId: number;
  rngState: number;
  add?: EntitySnapshot[];
  /** [id, các trường đổi]. */
  upd?: Array<[number, Record<string, unknown>]>;
  del?: number[];
  director?: WorldSnapshot["director"];
  cheats?: WorldSnapshot["cheats"];
  run?: Partial<RunState>;
  hazards?: WorldSnapshot["hazards"];
  nextHazardId?: number;
  arenaHalfSize?: number;
}

/** So sánh sâu giá trị thuần (số, chuỗi, bool, null, mảng, object). */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") {
    // NaN không có trong snapshot (sim kiểm số hữu hạn), nên không cần xử lý riêng.
    return false;
  }
  const aa = Array.isArray(a);
  if (aa !== Array.isArray(b)) return false;
  if (aa) {
    const x = a as unknown[];
    const y = b as unknown[];
    if (x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) if (!same(x[i], y[i])) return false;
    return true;
  }
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  let n = 0;
  for (const k in x) {
    n++;
    if (!(k in y) || !same(x[k], y[k])) return false;
  }
  for (const _k in y) n--;
  return n === 0;
}

function copy<T>(v: T): T {
  if (Array.isArray(v)) return v.map(copy) as T;
  if (v !== null && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const k in v) out[k] = copy((v as Record<string, unknown>)[k]);
    return out as T;
  }
  return v;
}

/** Chép sâu một snapshot (để giữ làm gốc delta mà không dùng chung tham chiếu). */
export function cloneSnapshot(s: WorldSnapshot): WorldSnapshot {
  return copy(s);
}

/** Chênh lệch từ prev sang next. Kết quả không dùng chung tham chiếu với next. */
export function diffSnapshot(prev: WorldSnapshot, next: WorldSnapshot): SnapshotDelta {
  const d: SnapshotDelta = { tick: next.tick, nextId: next.nextId, rngState: next.rngState };
  const old = new Map<number, EntitySnapshot>();
  for (const e of prev.entities) old.set(e.id, e);
  const add: EntitySnapshot[] = [];
  const upd: Array<[number, Record<string, unknown>]> = [];
  for (const e of next.entities) {
    const o = old.get(e.id);
    if (!o) {
      add.push(copy(e));
      continue;
    }
    old.delete(e.id);
    // Đổi loại thực thể (không xảy ra vì id không dùng lại) thì coi như thêm mới.
    if (o.kind !== e.kind) {
      add.push(copy(e));
      continue;
    }
    let f: Record<string, unknown> | null = null;
    const ne = e as unknown as Record<string, unknown>;
    const oe = o as unknown as Record<string, unknown>;
    for (const k in ne) {
      if (same(ne[k], oe[k])) continue;
      f ??= {};
      f[k] = copy(ne[k]);
    }
    if (f) upd.push([e.id, f]);
  }
  if (add.length) d.add = add;
  if (upd.length) d.upd = upd;
  if (old.size) d.del = Array.from(old.keys());

  if (!same(prev.director, next.director)) d.director = copy(next.director);
  if (!same(prev.cheats, next.cheats)) d.cheats = { ...next.cheats };
  if (!same(prev.hazards, next.hazards)) d.hazards = copy(next.hazards);
  if (prev.nextHazardId !== next.nextHazardId) d.nextHazardId = next.nextHazardId;
  if (prev.arenaHalfSize !== next.arenaHalfSize) d.arenaHalfSize = next.arenaHalfSize;

  const pr = prev.run as unknown as Record<string, unknown>;
  const nr = next.run as unknown as Record<string, unknown>;
  let run: Record<string, unknown> | null = null;
  for (const k in nr) {
    if (same(nr[k], pr[k])) continue;
    run ??= {};
    run[k] = copy(nr[k]);
  }
  if (run) d.run = run as Partial<RunState>;
  return d;
}

/** Áp delta lên snapshot gốc (sửa trực tiếp base, trả lại base). */
export function applyDelta(base: WorldSnapshot, d: SnapshotDelta): WorldSnapshot {
  base.tick = d.tick;
  base.nextId = d.nextId;
  base.rngState = d.rngState;
  if (d.del || d.upd) {
    const dead = new Set(d.del ?? []);
    const patch = new Map(d.upd ?? []);
    const list: EntitySnapshot[] = [];
    for (const e of base.entities) {
      if (dead.has(e.id)) continue;
      const f = patch.get(e.id);
      list.push(f ? ({ ...e, ...copy(f) } as EntitySnapshot) : e);
    }
    base.entities = list;
  }
  if (d.add) {
    for (const e of d.add) base.entities.push(copy(e));
    // Id luôn tăng nên thường đã đúng thứ tự; sắp lại cho chắc (sim duyệt theo thứ tự id).
    base.entities.sort((a, b) => a.id - b.id);
  }
  if (d.director) base.director = copy(d.director);
  if (d.cheats) base.cheats = { ...d.cheats };
  if (d.hazards) base.hazards = copy(d.hazards);
  if (d.nextHazardId !== undefined) base.nextHazardId = d.nextHazardId;
  if (d.arenaHalfSize !== undefined) base.arenaHalfSize = d.arenaHalfSize;
  if (d.run) base.run = { ...base.run, ...copy(d.run) };
  return base;
}
