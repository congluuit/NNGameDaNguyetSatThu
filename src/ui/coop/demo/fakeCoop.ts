/**
 * CoopApi giả cho trang thử co-op (sandbox/coop-demo.html). Giả lập luồng chủ phòng và khách bằng hẹn giờ,
 * không có mạng: mã mời dạng "NST1.O..." và mã trả lời "NST1.A...", nhầm loại thì ném coop.err.wrongCode,
 * không bắt đầu bằng "NST" thì coop.err.badCode. Ping đổi ngẫu nhiên mỗi 1,5 giây.
 * ctl dùng cho trang thử: dựng sẵn phòng, đổi trạng thái, phát thông báo.
 */
import type { PlayerId } from "../../../sim/core/input";
import type { CoopApi, CoopRole, CoopState, CoopStatus, GuestAnswer, HostInvite, LobbyMember, PeerLink } from "../../../net/types";
import { MAX_PLAYERS } from "../../../net/types";

const NAMES = ["Hàn Nguyệt", "Lam Ảnh", "Kim Sương", "Tử Dạ"];

export interface FakeCoopOptions {
  /** Khách: thời gian chờ chủ phòng quét mã trả lời, ms (0 là không bao giờ, để chụp màn chờ). */
  hostScanMs?: number;
  /** Chủ phòng: thời gian từ lúc xác nhận mã trả lời tới lúc khách vào, ms. */
  acceptMs?: number;
}

export interface FakeCoopCtl {
  /** Dựng sẵn phòng: chủ phòng (local 0) hoặc khách (local 1), tổng n người. */
  room(role: "host" | "client", n: number): void;
  setStatus(status: CoopStatus): void;
  notice(key: string, params?: Record<string, string | number>): void;
  /** Mã mời giả hợp lệ (để dán vào ô Vào phòng). */
  sampleInvite(): string;
}

function randomCode(kind: "O" | "A"): string {
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  let s = `NST1.${kind}`;
  for (let i = 0; i < 128; i++) s += abc[Math.floor(Math.random() * abc.length)];
  return s;
}

function fakeLink(): PeerLink {
  return {
    send() {},
    onMessage: () => () => {},
    onClose: () => () => {},
    close() {},
    open: true,
    bufferedAmount: 0,
  };
}

const err = (key: string): Error => new Error(key);

export function createFakeCoop(opts: FakeCoopOptions = {}): { api: CoopApi; ctl: FakeCoopCtl } {
  let role: CoopRole = "solo";
  let status: CoopStatus = "idle";
  let localPlayer: PlayerId = 0;
  let members: LobbyMember[] = [];
  let name = "";
  const changeFns = new Set<() => void>();
  const noticeFns = new Set<(key: string, params?: Record<string, string | number>) => void>();

  const state = (): CoopState => ({ role, status, localPlayer, members: members.slice() });
  const changed = (): void => {
    for (const fn of Array.from(changeFns)) fn();
  };
  const notice = (key: string, params?: Record<string, string | number>): void => {
    for (const fn of Array.from(noticeFns)) fn(key, params);
  };
  const me = (pid: PlayerId): LobbyMember => ({ playerId: pid, name, power: 12840, local: true, pingMs: -1 });
  const other = (pid: PlayerId): LobbyMember => ({
    playerId: pid,
    name: NAMES[pid] ?? `P${pid}`,
    power: 9000 + pid * 2350,
    local: false,
    pingMs: 18 + pid * 9,
  });

  function toSolo(): void {
    role = "solo";
    status = "idle";
    localPlayer = 0;
    members = [];
    changed();
  }

  // Ping đổi đều đều như mạng thật.
  window.setInterval(() => {
    if (members.length < 2) return;
    for (const m of members) if (!m.local) m.pingMs = Math.round(14 + Math.random() * 40 + (m.playerId === 3 ? 110 : 0));
    changed();
  }, 1500);

  const api: CoopApi = {
    get state() {
      return state();
    },
    onChange(fn) {
      changeFns.add(fn);
      return () => changeFns.delete(fn);
    },
    onNotice(fn) {
      noticeFns.add(fn);
      return () => noticeFns.delete(fn);
    },
    get name() {
      return name;
    },
    setName(n) {
      name = n.slice(0, 16);
      const m = members.find((x) => x.local);
      if (m) {
        m.name = name;
        changed();
      }
    },
    createInvite(): Promise<HostInvite> {
      if (role === "client") return Promise.reject(err("coop.err.unavailable"));
      if (members.length >= MAX_PLAYERS) return Promise.reject(err("coop.err.full"));
      if (role === "solo") {
        role = "host";
        status = "lobby";
        localPlayer = 0;
        members = [me(0)];
        changed();
      }
      const code = randomCode("O");
      let cancelled = false;
      let pending: ((e: Error) => void) | null = null;
      const invite: HostInvite = {
        code,
        accept(answerCode) {
          if (cancelled) return Promise.reject(err("coop.err.cancelled"));
          if (pending) return Promise.reject(err("coop.err.busy"));
          const c = answerCode.trim();
          if (!c.startsWith("NST")) return Promise.reject(err("coop.err.badCode"));
          if (!c.startsWith("NST1.A")) return Promise.reject(err("coop.err.wrongCode"));
          return new Promise<PeerLink>((resolve, reject) => {
            pending = reject;
            window.setTimeout(() => {
              if (cancelled) return;
              pending = null;
              if (members.length >= MAX_PLAYERS) {
                reject(err("coop.err.full"));
                return;
              }
              let pid = 1;
              while (members.some((m) => m.playerId === pid)) pid++;
              members.push(other(pid));
              members.sort((a, b) => a.playerId - b.playerId);
              changed();
              notice("coop.notice.joined", { name: NAMES[pid] ?? "" });
              resolve(fakeLink());
            }, opts.acceptMs ?? 1200);
          });
        },
        cancel() {
          if (cancelled) return;
          cancelled = true;
          pending?.(err("coop.err.cancelled"));
          pending = null;
        },
      };
      return new Promise((resolve) => window.setTimeout(() => resolve(invite), 500));
    },
    join(offerCode): Promise<GuestAnswer> {
      const c = offerCode.trim();
      if (role !== "solo") return Promise.reject(err("coop.err.unavailable"));
      if (!c.startsWith("NST")) return Promise.reject(err("coop.err.badCode"));
      if (!c.startsWith("NST1.O")) return Promise.reject(err("coop.err.wrongCode"));
      return new Promise((resolve) => {
        window.setTimeout(() => {
          let cancelled = false;
          let fail: ((e: Error) => void) | null = null;
          const link = new Promise<PeerLink>((ok, bad) => {
            fail = bad;
            const ms = opts.hostScanMs ?? 4000;
            if (ms <= 0) return;
            window.setTimeout(() => {
              if (cancelled) return;
              role = "client";
              status = "lobby";
              localPlayer = 1;
              members = [other(0), me(1)];
              changed();
              ok(fakeLink());
            }, ms);
          });
          link.catch(() => {});
          resolve({
            code: randomCode("A"),
            link,
            cancel() {
              if (cancelled) return;
              cancelled = true;
              fail?.(err("coop.err.cancelled"));
            },
          });
        }, 600);
      });
    },
    leave() {
      if (role === "solo") return;
      toSolo();
    },
    kick(pid) {
      const m = members.find((x) => x.playerId === pid);
      if (!m || role !== "host") return;
      members = members.filter((x) => x.playerId !== pid);
      changed();
      notice("coop.notice.left", { name: m.name });
    },
  };

  const ctl: FakeCoopCtl = {
    room(r, n) {
      role = r;
      status = "lobby";
      localPlayer = r === "host" ? 0 : 1;
      members = [];
      for (let pid = 0; pid < Math.min(MAX_PLAYERS, Math.max(2, n)); pid++) members.push(pid === localPlayer ? me(pid) : other(pid));
      changed();
    },
    setStatus(s) {
      status = s;
      changed();
    },
    notice,
    sampleInvite: () => randomCode("O"),
  };
  return { api, ctl };
}
