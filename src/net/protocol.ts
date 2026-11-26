import type { HeroLook } from "../data/gearLook";
import type { MetaBonus } from "../data/metaStats";
import type { SimEvent } from "../sim/core/events";
import type { InputCommand, PlayerId } from "../sim/core/input";
import { SNAPSHOT_VERSION } from "../sim/core/snapshot";
import type { WorldSnapshot } from "../sim/core/snapshot";
import type { SnapshotDelta } from "./delta";

/*
 * Tin nhắn giữa host và khách, gửi dạng JSON trên DataChannel tin cậy, đúng thứ tự.
 * Đổi cấu trúc tin thì tăng PROTOCOL_VERSION: hai máy khác phiên bản sẽ bị từ chối ngay lúc chào.
 */

/** v2: hello, ready, profile kèm look (đồ đang mặc để vẽ nhân vật của khách). */
export const PROTOCOL_VERSION = 2;

/** Phiên bản gộp: giao thức và snapshot, để hai bản game khác nhau không vào chung phòng. */
export const WIRE_VERSION = PROTOCOL_VERSION * 1000 + SNAPSHOT_VERSION;

/** Thành viên phòng như host gửi đi. */
export interface WireMember {
  playerId: PlayerId;
  name: string;
  power: number;
  pingMs: number;
}

/**
 * Lệnh nén: [moveX, moveZ, aimX, aimZ, buttons, choice]. Số thực làm tròn 3 chữ số (cần ảo không cần hơn),
 * vì sim luôn làm sạch lệnh nên làm tròn không phá gì.
 */
export type WireCommand = [number, number, number, number, number, number];

// ---------------------------------------------------------------- khách gửi host

export interface HelloMsg {
  t: "hello";
  v: number;
  name: string;
  power: number;
  bonus: MetaBonus | null;
  /** Đồ đang mặc (chỉ để trình bày). Host làm sạch bằng sanitizeLook. */
  look?: HeroLook;
}

/** Lệnh của các bước sim liên tiếp (mỗi bước một lệnh, theo thứ tự). */
export interface CmdsMsg {
  t: "cmds";
  c: WireCommand[];
}

/** Đã nạp xong asset của ải, kèm thưởng ngoài trận mới nhất. */
export interface ReadyMsg {
  t: "ready";
  stageId: string;
  bonus: MetaBonus | null;
  /** Đồ đang mặc (chỉ để trình bày). Host làm sạch bằng sanitizeLook. */
  look?: HeroLook;
  power: number;
}

export interface ProfileMsg {
  t: "profile";
  name: string;
  power: number;
  bonus: MetaBonus | null;
  /** Đồ đang mặc (chỉ để trình bày). Host làm sạch bằng sanitizeLook. */
  look?: HeroLook;
}

export interface PongMsg {
  t: "pong";
  at: number;
}

export interface LeaveMsg {
  t: "leave";
}

export type ClientMsg = HelloMsg | CmdsMsg | ReadyMsg | ProfileMsg | PongMsg | LeaveMsg;

// ---------------------------------------------------------------- host gửi khách

export interface WelcomeMsg {
  t: "welcome";
  v: number;
  playerId: PlayerId;
}

/** Từ chối vào phòng. reason là khóa i18n (coop.err.*). */
export interface RejectMsg {
  t: "reject";
  reason: string;
}

export interface LobbyMsg {
  t: "lobby";
  members: WireMember[];
  /** Host đang trong lượt chơi (khách mới vào sẽ bị từ chối, khách cũ biết để hiện trạng thái). */
  inRun: boolean;
}

/** Host bấm xuất chinh: nạp asset của ải rồi trả ready. */
export interface PrepareMsg {
  t: "prepare";
  stageId: string;
}

/** Bắt đầu lượt chơi: khách dọn world, vào màn run, chờ snapshot đầy đủ. */
export interface BeginMsg {
  t: "begin";
  stageId: string;
}

/**
 * Trạng thái world sau bước tick, kèm các sự kiện phát ra từ lần gửi trước. full là snapshot đầy đủ
 * (lần đầu của một lượt), delta là chênh lệch so với snapshot gửi lần trước cho chính khách này.
 */
export interface SnapMsg {
  t: "snap";
  tick: number;
  full?: WorldSnapshot;
  delta?: SnapshotDelta;
  ev: SimEvent[];
}

/** Về trại lửa (host bỏ lượt chơi hoặc về sau màn kết quả). */
export interface CampMsg {
  t: "camp";
}

export interface PingMsg {
  t: "ping";
  at: number;
}

export interface KickMsg {
  t: "kick";
}

export type HostMsg = WelcomeMsg | RejectMsg | LobbyMsg | PrepareMsg | BeginMsg | SnapMsg | CampMsg | PingMsg | KickMsg;

// ---------------------------------------------------------------- tiện ích

function r3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

export function packCommand(c: InputCommand): WireCommand {
  return [r3(c.moveX), r3(c.moveZ), r3(c.aimX), r3(c.aimZ), c.buttons | 0, (c.choice ?? 0) | 0];
}

export function unpackCommand(w: unknown, out: InputCommand): InputCommand | null {
  if (!Array.isArray(w) || w.length < 6) return null;
  const n = (i: number): number => {
    const v = w[i];
    return typeof v === "number" && Number.isFinite(v) ? v : 0;
  };
  out.moveX = n(0);
  out.moveZ = n(1);
  out.aimX = n(2);
  out.aimZ = n(3);
  out.buttons = n(4) | 0;
  out.choice = n(5) | 0;
  return out;
}

/** Đọc tin JSON, trả null nếu hỏng hoặc không có trường t. Không kiểm sâu, bên nhận tự kiểm trường cần dùng. */
export function parseMsg<T extends { t: string }>(data: string): T | null {
  try {
    const m = JSON.parse(data) as unknown;
    if (m && typeof m === "object" && typeof (m as { t?: unknown }).t === "string") return m as T;
  } catch {
    // Tin hỏng thì bỏ.
  }
  return null;
}

/** Cắt tên người chơi: bỏ ký tự điều khiển, tối đa 16 ký tự, rỗng thì dùng fallback. */
export function cleanName(name: unknown, fallback: string): string {
  if (typeof name !== "string") return fallback;
  // eslint-disable-next-line no-control-regex
  const s = name.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 16);
  return s.length > 0 ? s : fallback;
}
