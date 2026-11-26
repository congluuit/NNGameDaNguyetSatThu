import { sanitizeLook, type HeroLook } from "../data/gearLook";
import type { MetaBonus } from "../data/metaStats";
import type { PlayerId } from "../sim/core/input";
import { HostSync } from "./hostSync";
import { cleanName, parseMsg, WIRE_VERSION } from "./protocol";
import type { ClientMsg, HostMsg, SnapMsg, WireCommand, WireMember } from "./protocol";
import { answerInvite, createHostInvite } from "./signal";
import { MAX_PLAYERS } from "./types";
import type { CoopApi, CoopRole, CoopState, CoopStatus, GuestAnswer, HostInvite, LobbyMember, PeerLink } from "./types";

/*
 * Phiên co-op: cài CoopApi cho ui, giữ các đường nối, sảnh chờ, ping, và chuyển tin giữa mạng với game.
 * Game cấp CoopHooks để phiên gọi ngược (nạp ải, vào lượt, nạp snapshot, về trại).
 */

export interface CoopHooks {
  /** Lực chiến và thưởng ngoài trận hiện tại của máy này. */
  profile(): { power: number; bonus: MetaBonus | null; look: HeroLook };
  /** Khách: host bấm xuất chinh, nạp asset của ải. */
  prepareStage(stageId: string): Promise<void>;
  /** Khách: host bắt đầu lượt chơi, chuyển sang chế độ soi gương. */
  beginRun(stageId: string): void;
  /** Khách: một gói snapshot. */
  applySnap(msg: SnapMsg): void;
  /** Khách: host về trại. */
  hostCamp(): void;
  /** Khách: mất host hoặc tự rời phòng. Máy về chơi đơn. */
  sessionEnded(): void;
  /** Host: một khách rời phòng (bỏ nhân vật của khách khỏi lượt chơi nếu đang chơi). */
  peerLeft(playerId: PlayerId): void;
  /** Host: có tin từ khách (để host ở tab ẩn vẫn chạy sim theo nhịp tin tới). */
  peerActivity(): void;
}

const NAME_KEY = "nst.coopName";
const HELLO_TIMEOUT_MS = 8000;
const READY_TIMEOUT_MS = 30000;
const PING_EVERY_MS = 1000;

interface HostPeer {
  playerId: PlayerId;
  link: PeerLink;
  name: string;
  power: number;
  bonus: MetaBonus | null;
  /** Đồ đang mặc của khách (đã làm sạch), để host sinh nhân vật đúng ngoại hình. */
  look: HeroLook;
  pingMs: number;
  ready: string;
}

function loadName(): string {
  try {
    const s = localStorage.getItem(NAME_KEY);
    if (s) return cleanName(s, "");
  } catch {
    // Không có localStorage thì dùng tên mặc định.
  }
  return "";
}

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

export class CoopSession implements CoopApi {
  readonly sync = new HostSync();
  private role: CoopRole = "solo";
  private status: CoopStatus = "idle";
  private localPlayer: PlayerId = 0;
  private members: LobbyMember[] = [];
  private _name = loadName();
  private readonly listeners = new Set<() => void>();
  private readonly noticeListeners = new Set<(key: string, params?: Record<string, string | number>) => void>();
  // host
  private readonly peers = new Map<PlayerId, HostPeer>();
  private readonly invites = new Set<HostInvite>();
  private pingTimer = 0;
  private readyWait: { stageId: string; resolve: () => void; timer: number } | null = null;
  // khách
  private hostLink: PeerLink | null = null;
  private hostPing = -1;
  private pendingAnswer: GuestAnswer | null = null;

  private readonly hooks: CoopHooks;

  constructor(hooks: CoopHooks) {
    this.hooks = hooks;
  }

  // ---------------------------------------------------------------- CoopApi

  get state(): CoopState {
    return { role: this.role, status: this.status, localPlayer: this.localPlayer, members: this.members };
  }

  get name(): string {
    return this._name;
  }

  setName(name: string): void {
    this._name = cleanName(name, "");
    try {
      localStorage.setItem(NAME_KEY, this._name);
    } catch {
      // Bỏ qua.
    }
    if (this.role === "client") this.sendProfile();
    if (this.role === "host") this.broadcastLobby();
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onNotice(fn: (key: string, params?: Record<string, string | number>) => void): () => void {
    this.noticeListeners.add(fn);
    return () => this.noticeListeners.delete(fn);
  }

  async createInvite(): Promise<HostInvite> {
    if (this.role === "client") throw new Error("coop.err.unavailable");
    if (this.status === "inRun" || this.status === "starting") throw new Error("coop.err.inRun");
    if (this.role === "solo") this.becomeHost();
    if (this.peers.size + this.invites.size + 1 >= MAX_PLAYERS) throw new Error("coop.err.full");
    const inv = await createHostInvite();
    this.invites.add(inv);
    const wrapped: HostInvite = {
      code: inv.code,
      accept: async (answerCode: string) => {
        const link = await inv.accept(answerCode.trim());
        this.invites.delete(inv);
        await this.admit(link);
        return link;
      },
      cancel: () => {
        this.invites.delete(inv);
        inv.cancel();
        // Mở phòng mà chưa ai vào và không còn lời mời nào thì về chơi đơn.
        if (this.role === "host" && this.peers.size === 0 && this.invites.size === 0) this.resetSolo();
      },
    };
    return wrapped;
  }

  async join(offerCode: string): Promise<GuestAnswer> {
    if (this.role !== "solo") throw new Error("coop.err.unavailable");
    this.pendingAnswer?.cancel();
    const ans = await answerInvite(offerCode.trim());
    this.pendingAnswer = ans;
    const link = ans.link.then((l) => this.greetHost(l));
    link.catch(() => {});
    return {
      code: ans.code,
      link,
      cancel: () => {
        if (this.pendingAnswer === ans) this.pendingAnswer = null;
        ans.cancel();
      },
    };
  }

  leave(): void {
    if (this.role === "client") {
      this.sendHost({ t: "leave" });
      const link = this.hostLink;
      this.hostLink = null;
      link?.close();
      this.resetSolo();
      this.hooks.sessionEnded();
      return;
    }
    if (this.role === "host") {
      const gone = Array.from(this.peers.values());
      this.peers.clear();
      for (const p of gone) {
        p.link.close();
        // Đang trong lượt thì bỏ nhân vật của khách khỏi lượt (host chơi tiếp một mình).
        this.hooks.peerLeft(p.playerId);
      }
      for (const inv of this.invites) inv.cancel();
      this.invites.clear();
      this.resetSolo();
    }
  }

  kick(playerId: PlayerId): void {
    const p = this.peers.get(playerId);
    if (!p || this.role !== "host") return;
    this.sendTo(p, { t: "kick" });
    // Cho tin kick đi trước rồi mới đóng.
    window.setTimeout(() => p.link.close(), 200);
  }

  // ---------------------------------------------------------------- cho game

  /** Có khách nào trong phòng không (host). */
  get hasPeers(): boolean {
    return this.role === "host" && this.peers.size > 0;
  }

  /** Khách: gửi lệnh các bước sim vừa chạy. */
  sendCommands(cmds: WireCommand[]): void {
    if (this.role === "client" && cmds.length > 0) this.sendHost({ t: "cmds", c: cmds });
  }

  /** Host: báo mọi khách nạp ải, chờ tất cả xong (hoặc hết giờ). */
  hostPrepare(stageId: string): Promise<void> {
    this.setStatus("starting");
    for (const p of this.peers.values()) {
      p.ready = "";
      this.sendTo(p, { t: "prepare", stageId });
    }
    this.broadcastLobby();
    return new Promise((resolve) => {
      const done = (): void => {
        if (this.readyWait) window.clearTimeout(this.readyWait.timer);
        this.readyWait = null;
        resolve();
      };
      const timer = window.setTimeout(() => {
        for (const p of this.peers.values()) if (p.ready !== stageId) this.notice("coop.notice.startFail", { name: p.name });
        done();
      }, READY_TIMEOUT_MS);
      this.readyWait = { stageId, resolve: done, timer };
      this.checkReady();
    });
  }

  /** Host: danh sách người chơi của lượt (host trước), kèm thưởng ngoài trận. */
  slots(hostBonus: MetaBonus | null, hostLook: HeroLook = {}): Array<{ playerId: PlayerId; bonus: MetaBonus | null; look: HeroLook }> {
    const out = [{ playerId: 0, bonus: hostBonus, look: hostLook }];
    for (const p of this.sortedPeers()) out.push({ playerId: p.playerId, bonus: p.bonus, look: p.look });
    return out;
  }

  /** Host: bắt đầu lượt chơi chung (gửi begin, mở luồng snapshot). Gọi ngay trước khi dựng sân. */
  hostBegin(stageId: string): void {
    for (const p of this.peers.values()) this.sendTo(p, { t: "begin", stageId });
    this.sync.beginStream();
    this.setStatus("inRun");
    this.broadcastLobby();
  }

  /** Host: về trại, khách về theo. */
  hostCamp(): void {
    if (this.role !== "host") return;
    this.sync.stopStream();
    for (const p of this.peers.values()) this.sendTo(p, { t: "camp" });
    this.setStatus("lobby");
    this.broadcastLobby();
  }

  /** Khách: tự về trại sau màn kết quả (vẫn ở trong phòng). */
  clientCamp(): void {
    if (this.role === "client") this.setStatus("lobby");
  }

  /** Gửi snapshot của host tới các khách (game gọi sau mỗi khung). */
  hostSend(msg: HostMsg, playerId: PlayerId): void {
    const p = this.peers.get(playerId);
    if (p) this.sendTo(p, msg);
  }

  dispose(): void {
    this.leave();
  }

  // ---------------------------------------------------------------- host

  private becomeHost(): void {
    this.role = "host";
    this.localPlayer = 0;
    this.status = "lobby";
    window.clearInterval(this.pingTimer);
    this.pingTimer = window.setInterval(() => this.pingAll(), PING_EVERY_MS);
    this.refreshMembers();
  }

  private freeId(): PlayerId {
    for (let id = 1; id < MAX_PLAYERS; id++) if (!this.peers.has(id)) return id;
    return -1;
  }

  /** Đường nối mới mở: chờ hello, kiểm phiên bản, cấp playerId. */
  private admit(link: PeerLink): Promise<void> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const fail = (reason: string): void => {
        if (settled) return;
        settled = true;
        off();
        window.clearTimeout(timer);
        link.send(JSON.stringify({ t: "reject", reason } satisfies HostMsg));
        window.setTimeout(() => link.close(), 200);
        reject(new Error(reason));
      };
      const timer = window.setTimeout(() => fail("coop.err.timeout"), HELLO_TIMEOUT_MS);
      const off = link.onMessage((data) => {
        const m = parseMsg<ClientMsg>(data);
        if (!m || m.t !== "hello" || settled) return;
        if (m.v !== WIRE_VERSION) return fail("coop.err.version");
        if (this.role !== "host") return fail("coop.err.rejected");
        if (this.status !== "lobby") return fail("coop.err.inRun");
        const pid = this.freeId();
        if (pid < 0) return fail("coop.err.full");
        settled = true;
        off();
        window.clearTimeout(timer);
        const peer: HostPeer = {
          playerId: pid,
          link,
          name: cleanName(m.name, `P${pid + 1}`),
          power: typeof m.power === "number" ? m.power : 0,
          bonus: m.bonus ?? null,
          look: sanitizeLook(m.look),
          pingMs: -1,
          ready: "",
        };
        this.peers.set(pid, peer);
        this.sync.addPeer(pid, (msg) => this.sendTo(peer, msg), () => link.bufferedAmount);
        link.onMessage((d) => this.onPeerMessage(peer, d));
        link.onClose(() => this.dropPeer(peer));
        this.sendTo(peer, { t: "welcome", v: WIRE_VERSION, playerId: pid });
        this.broadcastLobby();
        this.notice("coop.notice.joined", { name: peer.name });
        resolve();
      });
    });
  }

  private onPeerMessage(p: HostPeer, data: string): void {
    const m = parseMsg<ClientMsg>(data);
    if (!m || !this.peers.has(p.playerId)) return;
    switch (m.t) {
      case "cmds":
        this.sync.pushCommands(p.playerId, m.c);
        this.hooks.peerActivity();
        break;
      case "ready":
        p.ready = typeof m.stageId === "string" ? m.stageId : "";
        if (m.bonus !== undefined) p.bonus = m.bonus;
        if (m.look !== undefined) p.look = sanitizeLook(m.look);
        if (typeof m.power === "number") p.power = m.power;
        this.checkReady();
        break;
      case "profile":
        p.name = cleanName(m.name, p.name);
        if (typeof m.power === "number") p.power = m.power;
        if (m.bonus !== undefined) p.bonus = m.bonus;
        if (m.look !== undefined) p.look = sanitizeLook(m.look);
        this.broadcastLobby();
        break;
      case "pong":
        if (typeof m.at === "number") p.pingMs = Math.max(0, Math.round(now() - m.at));
        break;
      case "leave":
        p.link.close();
        break;
    }
  }

  private dropPeer(p: HostPeer): void {
    if (this.peers.get(p.playerId) !== p) return;
    this.peers.delete(p.playerId);
    this.sync.removePeer(p.playerId);
    this.hooks.peerLeft(p.playerId);
    this.notice("coop.notice.left", { name: p.name });
    this.checkReady();
    this.broadcastLobby();
  }

  private checkReady(): void {
    const w = this.readyWait;
    if (!w) return;
    for (const p of this.peers.values()) if (p.ready !== w.stageId) return;
    w.resolve();
  }

  private pingAll(): void {
    if (this.role !== "host") return;
    const at = now();
    for (const p of this.peers.values()) this.sendTo(p, { t: "ping", at });
    if (this.peers.size > 0) this.broadcastLobby();
  }

  private sortedPeers(): HostPeer[] {
    return Array.from(this.peers.values()).sort((a, b) => a.playerId - b.playerId);
  }

  private broadcastLobby(): void {
    if (this.role !== "host") return;
    const members: WireMember[] = [
      { playerId: 0, name: this.displayName(0), power: this.hooks.profile().power, pingMs: -1 },
    ];
    for (const p of this.sortedPeers()) members.push({ playerId: p.playerId, name: p.name, power: p.power, pingMs: p.pingMs });
    const msg: HostMsg = { t: "lobby", members, inRun: this.status === "inRun" };
    for (const p of this.peers.values()) this.sendTo(p, msg);
    this.setMembers(members);
  }

  private sendTo(p: HostPeer, msg: HostMsg): void {
    if (p.link.open) p.link.send(JSON.stringify(msg));
  }

  // ---------------------------------------------------------------- khách

  /** Đường nối tới host vừa mở: chào, chờ welcome. */
  private greetHost(link: PeerLink): Promise<PeerLink> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = window.setTimeout(() => finish(new Error("coop.err.timeout")), HELLO_TIMEOUT_MS);
      const finish = (err: Error | null, pid = 0): void => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        off();
        if (err) {
          link.close();
          reject(err);
          return;
        }
        this.pendingAnswer = null;
        this.hostLink = link;
        this.role = "client";
        this.localPlayer = pid;
        this.status = "lobby";
        link.onMessage((d) => this.onHostMessage(d));
        link.onClose(() => this.hostGone());
        this.emitChange();
        resolve(link);
      };
      const off = link.onMessage((data) => {
        const m = parseMsg<HostMsg>(data);
        if (!m) return;
        if (m.t === "welcome") {
          if (m.v !== WIRE_VERSION) finish(new Error("coop.err.version"));
          else finish(null, m.playerId);
        } else if (m.t === "reject") finish(new Error(typeof m.reason === "string" ? m.reason : "coop.err.rejected"));
      });
      const prof = this.hooks.profile();
      link.send(JSON.stringify({ t: "hello", v: WIRE_VERSION, name: this.displayName(-1), power: prof.power, bonus: prof.bonus, look: prof.look } satisfies ClientMsg));
    });
  }

  private onHostMessage(data: string): void {
    const m = parseMsg<HostMsg>(data);
    if (!m || this.role !== "client") return;
    switch (m.t) {
      case "snap":
        this.hooks.applySnap(m);
        break;
      case "lobby": {
        const mine = m.members.find((x) => x.playerId === this.localPlayer);
        this.hostPing = mine ? mine.pingMs : -1;
        this.setMembers(m.members);
        break;
      }
      case "prepare":
        this.setStatus("starting");
        this.notice("coop.notice.loading");
        void this.hooks
          .prepareStage(m.stageId)
          .catch(() => {})
          .then(() => {
            const prof = this.hooks.profile();
            this.sendHost({ t: "ready", stageId: m.stageId, bonus: prof.bonus, look: prof.look, power: prof.power });
          });
        break;
      case "begin":
        this.setStatus("inRun");
        this.hooks.beginRun(m.stageId);
        break;
      case "camp":
        this.setStatus("lobby");
        this.hooks.hostCamp();
        break;
      case "ping":
        this.sendHost({ t: "pong", at: m.at });
        break;
      case "kick":
        this.notice("coop.notice.kicked");
        this.hostLink?.close();
        break;
    }
  }

  private hostGone(): void {
    if (this.role !== "client") return;
    this.hostLink = null;
    if (this.status !== "idle") this.notice("coop.notice.hostLeft");
    this.resetSolo();
    this.hooks.sessionEnded();
  }

  private sendHost(msg: ClientMsg): void {
    const l = this.hostLink;
    if (l && l.open) l.send(JSON.stringify(msg));
  }

  private sendProfile(): void {
    const prof = this.hooks.profile();
    this.sendHost({ t: "profile", name: this.displayName(-1), power: prof.power, bonus: prof.bonus, look: prof.look });
  }

  // ---------------------------------------------------------------- chung

  private displayName(pid: PlayerId): string {
    if (this._name) return this._name;
    return pid >= 0 ? `P${pid + 1}` : "";
  }

  private setMembers(list: readonly WireMember[]): void {
    this.members = list
      .map((m) => ({
        playerId: m.playerId,
        name: cleanName(m.name, `P${m.playerId + 1}`),
        power: typeof m.power === "number" ? m.power : 0,
        local: m.playerId === this.localPlayer,
        pingMs: m.playerId === this.localPlayer && this.role === "client" ? this.hostPing : m.pingMs,
      }))
      .sort((a, b) => a.playerId - b.playerId);
    this.emitChange();
  }

  private refreshMembers(): void {
    if (this.role === "host") this.broadcastLobby();
    else this.emitChange();
  }

  private resetSolo(): void {
    window.clearInterval(this.pingTimer);
    this.pingTimer = 0;
    if (this.readyWait) {
      window.clearTimeout(this.readyWait.timer);
      const r = this.readyWait.resolve;
      this.readyWait = null;
      r();
    }
    this.sync.stopStream();
    for (const id of Array.from(this.peers.keys())) this.sync.removePeer(id);
    this.peers.clear();
    this.role = "solo";
    this.status = "idle";
    this.localPlayer = 0;
    this.members = [];
    this.hostPing = -1;
    this.emitChange();
  }

  private setStatus(s: CoopStatus): void {
    if (this.status === s) return;
    this.status = s;
    this.emitChange();
  }

  private emitChange(): void {
    for (const fn of Array.from(this.listeners)) fn();
  }

  /** Phát một thông báo cho ui (khóa i18n). */
  notice(key: string, params?: Record<string, string | number>): void {
    for (const fn of Array.from(this.noticeListeners)) fn(key, params);
  }
}
