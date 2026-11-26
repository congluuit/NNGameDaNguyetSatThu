import { describe, expect, it } from "vitest";
import { STAGE_1_1 } from "../data/stages";
import { SimEventBus } from "../sim/core/events";
import type { SimEvent } from "../sim/core/events";
import { emptyCommand } from "../sim/core/input";
import type { InputCommand, PlayerId } from "../sim/core/input";
import { worldOptionsForStage } from "../sim/core/scenario";
import { snapshotWorld } from "../sim/core/snapshot";
import { World } from "../sim/core/world";
import { makeRunWorld, runBotCommand } from "../sim/testkit";
import { ClientSync } from "./clientSync";
import { applyDelta, cloneSnapshot, diffSnapshot, same } from "./delta";
import { HostSync, SNAP_EVERY_TICKS } from "./hostSync";
import { packCommand } from "./protocol";
import type { HostMsg, SnapMsg } from "./protocol";

/** Bỏ các trường chỉ dùng nội suy để so world của khách với snapshot của host. */
function strip(w: World): unknown {
  return JSON.parse(JSON.stringify(snapshotWorld(w)));
}

describe("delta snapshot", () => {
  it("same so sánh sâu", () => {
    expect(same({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toBe(true);
    expect(same({ a: [1, { b: 2 }] }, { a: [1, { b: 3 }] })).toBe(false);
    expect(same({ a: 1 }, { a: 1, b: undefined })).toBe(false);
    expect(same([1, 2], [1, 2, 3])).toBe(false);
    expect(same(null, {})).toBe(false);
  });

  it("áp chuỗi delta cho ra đúng snapshot cuối, delta nhỏ hơn snapshot nhiều", () => {
    const w = makeRunWorld(21, STAGE_1_1, 2);
    const cmd = emptyCommand();
    const frame = new Map<PlayerId, InputCommand>();
    let prev = snapshotWorld(w);
    const base = cloneSnapshot(prev);
    let fullBytes = 0;
    let deltaBytes = 0;
    for (let i = 0; i < 900; i++) {
      frame.set(0, runBotCommand(w, cmd));
      w.step(frame);
      w.drainEvents();
      if (i % SNAP_EVERY_TICKS !== 0) continue;
      const next = snapshotWorld(w);
      const d = JSON.parse(JSON.stringify(diffSnapshot(prev, next)));
      applyDelta(base, d);
      // JSON không giữ -0 (khách không chạy sim nên không ảnh hưởng), so sau khi qua JSON.
      expect(base).toEqual(JSON.parse(JSON.stringify(next)));
      fullBytes += JSON.stringify(next).length;
      deltaBytes += JSON.stringify(d).length;
      prev = next;
    }
    expect(deltaBytes).toBeLessThan(fullBytes / 3);
  });
});

/** Host chạy world thật, khách nạp snapshot qua JSON. Trả về các mảng để kiểm. */
function setup(players: number) {
  const host = makeRunWorld(31, STAGE_1_1, players);
  const hostEvents: SimEvent[] = host.drainEvents();
  const sync = new HostSync();
  const clients: Array<{ world: World; bus: SimEventBus; sync: ClientSync; got: SimEvent[]; bytes: number[] }> = [];
  for (let pid = 1; pid < players; pid++) {
    const world = new World(worldOptionsForStage(STAGE_1_1, 999));
    const bus = new SimEventBus();
    const c = { world, bus, sync: new ClientSync(world, bus), got: [] as SimEvent[], bytes: [] as number[] };
    bus.onAny((e: SimEvent) => c.got.push(e));
    clients.push(c);
    sync.addPeer(pid, (msg: HostMsg) => {
      const text = JSON.stringify(msg);
      c.bytes.push(text.length);
      const m = JSON.parse(text) as HostMsg;
      if (m.t === "snap") c.sync.apply(m as SnapMsg);
    });
  }
  sync.beginStream();
  sync.queueEvents(hostEvents);
  return { host, hostEvents, sync, clients };
}

describe("đồng bộ host và khách", () => {
  it("khách nạp đúng trạng thái host ở mỗi lần gửi, nhận đủ sự kiện theo thứ tự", () => {
    const { host, hostEvents, sync, clients } = setup(2);
    const c = clients[0]!;
    const got: SimEvent[] = [];
    for (const type of ["spawn", "despawn", "hit", "roomEnter", "runStart", "wave", "death", "swing"] as const) {
      c.bus.on(type, (e) => got.push(e));
    }
    const frame = new Map<PlayerId, InputCommand>();
    const botCmd = emptyCommand();
    let sent = 0;
    // Khách đi vòng tròn và bấm đánh, lệnh đi qua dạng nén.
    for (let i = 0; i < 1200; i++) {
      const angle = i * 0.02;
      const cc: InputCommand = { moveX: Math.cos(angle), moveZ: Math.sin(angle), aimX: 0, aimZ: 1, buttons: i % 20 < 10 ? 1 : 0, choice: 1 };
      sync.pushCommands(1, [packCommand(cc)]);
      frame.set(0, runBotCommand(host, botCmd));
      sync.fillCommands(frame);
      host.step(frame);
      const ev = host.drainEvents();
      hostEvents.push(...ev);
      sync.queueEvents(ev);
      sync.flush(host);
      if (c.sync.tick === host.tick) {
        sent++;
        expect(strip(c.world)).toEqual(strip(host));
      }
    }
    expect(sent).toBeGreaterThanOrEqual(1200 / SNAP_EVERY_TICKS - 1);
    const pick = (list: SimEvent[]) =>
      list.filter((e) => ["spawn", "despawn", "hit", "roomEnter", "runStart", "wave", "death", "swing"].includes(e.type));
    // Sự kiện tới sau tick cuối cùng đã gửi thì chưa tới khách.
    const sentUpTo = c.sync.tick;
    const expected = pick(hostEvents).filter((e) => e.tick <= sentUpTo);
    // spawn giả chỉ phát cho thực thể chưa có spawn: ở đây host gửi spawn đầy đủ nên không có spawn giả.
    expect(got).toEqual(expected);
    // Người chơi 1 có di chuyển thật (lệnh khách tới được sim).
    const p1 = host.getPlayerEntity(1)!;
    expect(Math.abs(p1.x) + Math.abs(p1.z)).toBeGreaterThan(0.5);
    // Băng thông trung bình mỗi gói dưới 12 KB.
    const avg = c.bytes.reduce((a, b) => a + b, 0) / c.bytes.length;
    expect(avg).toBeLessThan(12000);
  });

  it("hàng lệnh: thiếu thì lặp lệnh trước (bỏ choice), thừa thì gộp nút", () => {
    const sync = new HostSync();
    sync.addPeer(1, () => {});
    const frame = new Map<PlayerId, InputCommand>();
    sync.pushCommands(1, [packCommand({ moveX: 1, moveZ: 0, aimX: 0, aimZ: 0, buttons: 2, choice: 3 })]);
    sync.fillCommands(frame);
    expect(frame.get(1)).toMatchObject({ moveX: 1, buttons: 2, choice: 3 });
    sync.fillCommands(frame);
    expect(frame.get(1)).toMatchObject({ moveX: 1, buttons: 2, choice: 0 });
    const many = Array.from({ length: 10 }, (_, i) => packCommand({ moveX: 0, moveZ: i / 10, aimX: 0, aimZ: 0, buttons: i === 0 ? 4 : 0, choice: 0 }));
    sync.pushCommands(1, many);
    sync.fillCommands(frame);
    // Lệnh có nút Skill1 (bit 4) bị gộp vào lệnh sau chứ không mất.
    expect((frame.get(1)!.buttons & 4) !== 0).toBe(true);
    expect(sync.stats(1)!.merged).toBeGreaterThan(0);
  });

  it("khách vào giữa chừng (không có spawn) vẫn được phát spawn giả cho mọi thực thể", () => {
    const host = makeRunWorld(41, STAGE_1_1, 2);
    host.drainEvents();
    for (let i = 0; i < 300; i++) {
      host.step(new Map());
      host.drainEvents();
    }
    const world = new World(worldOptionsForStage(STAGE_1_1, 1));
    const bus = new SimEventBus();
    const spawns: number[] = [];
    bus.on("spawn", (e) => spawns.push(e.id));
    const cs = new ClientSync(world, bus);
    cs.apply(JSON.parse(JSON.stringify({ t: "snap", tick: host.tick, full: snapshotWorld(host), ev: [] })));
    const ids = Array.from(host.entities(), (e) => e.id);
    expect(spawns.sort((a, b) => a - b)).toEqual(ids);
    expect(cs.apply({ t: "snap", tick: 1, ev: [] })).toBe(false);
  });
});
