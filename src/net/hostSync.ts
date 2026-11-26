import type { SimEvent } from "../sim/core/events";
import { emptyCommand } from "../sim/core/input";
import type { InputCommand, PlayerId } from "../sim/core/input";
import { snapshotWorld } from "../sim/core/snapshot";
import type { WorldSnapshot } from "../sim/core/snapshot";
import type { World } from "../sim/core/world";
import { diffSnapshot } from "./delta";
import { unpackCommand } from "./protocol";
import type { HostMsg, WireCommand } from "./protocol";

/** Gửi snapshot sau mỗi chừng này bước sim (60 Hz / 2 = 30 lần mỗi giây). */
export const SNAP_EVERY_TICKS = 2;

/** Hàng lệnh của một khách dài quá số này thì gộp bớt lệnh cũ (khách chạy nhanh hơn host). */
const MAX_QUEUE = 6;

/** Đường gửi đang nghẽn quá số byte này thì hoãn snapshot (sự kiện vẫn được giữ lại, gửi kèm lần sau). */
const MAX_BUFFERED = 512 * 1024;

interface Peer {
  send: (msg: HostMsg) => void;
  buffered: () => number;
  queue: InputCommand[];
  last: InputCommand;
  /** Đang nhận luồng snapshot của lượt chơi. */
  streaming: boolean;
  /** Snapshot gửi lần trước (gốc của delta), null là lần tới gửi đầy đủ. */
  base: WorldSnapshot | null;
  events: SimEvent[];
  /** Số tick bị lặp lệnh vì hàng trống, số lệnh bị gộp vì hàng dài (để đo). */
  starved: number;
  merged: number;
}

/**
 * Phần đồng bộ của host: nhận lệnh của từng khách vào hàng, mỗi bước sim lấy đúng một lệnh (thiếu thì lặp lệnh
 * trước, thừa thì gộp), gom sự kiện sim và gửi snapshot nén delta cho khách đang chơi chung.
 * Không biết gì về WebRTC hay DOM, chỉ cần hàm send.
 */
export class HostSync {
  private readonly peers = new Map<PlayerId, Peer>();
  private lastSentTick = -Infinity;
  /** Tổng số byte snapshot đã gửi (đo băng thông). */
  bytesSent = 0;

  addPeer(playerId: PlayerId, send: (msg: HostMsg) => void, buffered: () => number = () => 0): void {
    this.peers.set(playerId, {
      send,
      buffered,
      queue: [],
      last: emptyCommand(),
      streaming: false,
      base: null,
      events: [],
      starved: 0,
      merged: 0,
    });
  }

  removePeer(playerId: PlayerId): void {
    this.peers.delete(playerId);
  }

  hasPeer(playerId: PlayerId): boolean {
    return this.peers.has(playerId);
  }

  /** Khách gửi lệnh của các bước liên tiếp. */
  pushCommands(playerId: PlayerId, cmds: unknown): void {
    const p = this.peers.get(playerId);
    if (!p || !Array.isArray(cmds)) return;
    for (const w of cmds.slice(0, 64)) {
      const c = unpackCommand(w as WireCommand, emptyCommand());
      if (c) p.queue.push(c);
    }
  }

  /** Trước mỗi bước sim: đặt lệnh của mọi khách vào frame. */
  fillCommands(frame: Map<PlayerId, InputCommand>): void {
    for (const [pid, p] of this.peers) {
      const q = p.queue;
      while (q.length > MAX_QUEUE) {
        // Gộp lệnh cũ nhất vào lệnh kế: giữ mọi lần bấm nút và lựa chọn phần thưởng, bỏ hướng cũ.
        const a = q.shift()!;
        const b = q[0]!;
        b.buttons |= a.buttons;
        if (!b.choice) b.choice = a.choice ?? 0;
        p.merged++;
      }
      let cmd = q.shift();
      if (!cmd) {
        p.starved++;
        cmd = { ...p.last, choice: 0 };
      }
      p.last = cmd;
      frame.set(pid, cmd);
    }
  }

  /** Bắt đầu luồng snapshot cho mọi khách (đầu lượt chơi): lần gửi tới là snapshot đầy đủ. */
  beginStream(): void {
    for (const p of this.peers.values()) {
      p.streaming = true;
      p.base = null;
      p.events = [];
      p.queue.length = 0;
      p.last = emptyCommand();
    }
    this.lastSentTick = -Infinity;
  }

  /** Dừng luồng (về trại). */
  stopStream(): void {
    for (const p of this.peers.values()) {
      p.streaming = false;
      p.base = null;
      p.events = [];
      p.queue.length = 0;
    }
  }

  get streaming(): boolean {
    for (const p of this.peers.values()) if (p.streaming) return true;
    return false;
  }

  /** Gom sự kiện sim vừa phát (sau mỗi bước, và các sự kiện dựng sân ngoài bước). */
  queueEvents(events: readonly SimEvent[]): void {
    if (events.length === 0) return;
    for (const p of this.peers.values()) if (p.streaming) for (const e of events) p.events.push(e);
  }

  /** Sau các bước của một khung: gửi snapshot nếu tới hạn (force: gửi ngay, dùng khi vừa dựng sân). */
  flush(world: World, force = false): void {
    if (!this.streaming) return;
    if (!force && world.tick - this.lastSentTick < SNAP_EVERY_TICKS) return;
    this.lastSentTick = world.tick;
    let snap: WorldSnapshot | null = null;
    for (const p of this.peers.values()) {
      if (!p.streaming) continue;
      if (p.base && p.buffered() > MAX_BUFFERED) continue;
      snap ??= snapshotWorld(world);
      const msg: HostMsg = p.base
        ? { t: "snap", tick: snap.tick, delta: diffSnapshot(p.base, snap), ev: p.events }
        : { t: "snap", tick: snap.tick, full: snap, ev: p.events };
      p.base = snap;
      p.events = [];
      p.send(msg);
    }
  }

  /** Số đo của một khách (bảng debug). */
  stats(playerId: PlayerId): { queue: number; starved: number; merged: number } | null {
    const p = this.peers.get(playerId);
    return p ? { queue: p.queue.length, starved: p.starved, merged: p.merged } : null;
  }
}
