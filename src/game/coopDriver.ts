import { lookFromSave } from "../data/gearLook";
import { SIM_DT } from "../sim/core/constants";
import type { SimEventBus } from "../sim/core/events";
import type { InputCommand, PlayerId } from "../sim/core/input";
import type { World } from "../sim/core/world";
import type { MetaApi } from "../meta/types";
import { ClientSync } from "../net/clientSync";
import { packCommand } from "../net/protocol";
import type { SnapMsg, WireCommand } from "../net/protocol";
import { CoopSession } from "../net/session";
import type { AppMode } from "./context";

/** Phần Game mà driver co-op được gọi. */
export interface CoopGameLink {
  readonly world: World;
  readonly bus: SimEventBus;
  readonly meta: MetaApi;
  readonly mode: AppMode;
  readonly started: boolean;
  /** Nạp asset của ải (render). */
  prepareStage(stageId: string): Promise<void>;
  /** Về trại lửa (dọn world, dựng nhân vật đứng cạnh lửa). */
  enterCamp(): void;
  /** Khách: vào lượt chơi ở chế độ soi gương (dọn world, đổi màn, chờ snapshot). */
  enterMirror(stageId: string): void;
  /** Phát sự kiện sim đang chờ (và gửi cho khách nếu là host). */
  flushEvents(): void;
  /** Host ở tab ẩn: chạy sim theo thời gian thật mà không vẽ. */
  simulate(dtSeconds: number): void;
}

/**
 * Nối phiên co-op (src/net/session.ts) với Game: cài các hook, giữ ClientSync cho chế độ soi gương của khách,
 * gom lệnh của khách để gửi, và giữ sim của host chạy khi tab bị ẩn (trình duyệt dừng requestAnimationFrame
 * ở tab ẩn, nhưng tin DataChannel vẫn tới, nên host chạy bước sim theo nhịp tin của khách).
 */
export class CoopDriver {
  readonly session: CoopSession;
  readonly mirror: ClientSync;
  /** Khách đang soi gương lượt chơi của host (không tự chạy sim). */
  mirroring = false;
  private readonly link: CoopGameLink;
  private readonly outbox: WireCommand[] = [];
  private lastHiddenAt = 0;
  private hiddenTimer = 0;
  private campPending = false;

  constructor(link: CoopGameLink) {
    this.link = link;
    this.mirror = new ClientSync(link.world, link.bus);
    this.session = new CoopSession({
      profile: () => ({ power: link.meta.power(), bonus: link.meta.bonus(), look: lookFromSave(link.meta.data) }),
      prepareStage: (stageId) => link.prepareStage(stageId),
      beginRun: (stageId) => {
        this.mirror.reset();
        this.mirroring = true;
        link.enterMirror(stageId);
      },
      applySnap: (msg: SnapMsg) => {
        if (this.mirroring) this.mirror.apply(msg);
      },
      hostCamp: () => {
        if (this.mirroring || link.mode === "run") this.backToCamp();
      },
      sessionEnded: () => {
        // Về chơi đơn: dựng lại trại với PlayerId 0 (đang ở lượt chơi soi gương thì bỏ lượt).
        if (link.started) this.backToCamp();
      },
      peerLeft: (playerId: PlayerId) => {
        const w = link.world;
        if (link.mode === "run" && w.run.state.players[playerId]) {
          w.run.removePlayer(playerId);
          link.flushEvents();
        }
      },
      peerActivity: () => this.hiddenTick(),
    });
    // Đổi vai (vào phòng, rời phòng) làm đổi PlayerId của máy này: dựng lại nhân vật ở trại.
    let lastLocal = this.session.state.localPlayer;
    this.session.onChange(() => {
      const pid = this.session.state.localPlayer;
      if (pid === lastLocal) return;
      lastLocal = pid;
      if (link.started && link.mode === "camp") link.enterCamp();
    });
    document.addEventListener("visibilitychange", this.onVisibility);
  }

  get localPlayer(): PlayerId {
    return this.session.state.localPlayer;
  }

  get isClient(): boolean {
    return this.session.state.role === "client";
  }

  /** Host đang phát luồng snapshot cho khách (đang trong lượt chơi chung). */
  get hosting(): boolean {
    return this.session.sync.streaming;
  }

  /** Đang trong phiên co-op (có phòng). */
  get active(): boolean {
    return this.session.state.status !== "idle";
  }

  /** Khách: ghi lệnh của các bước sim vừa qua (lựa chọn phần thưởng chỉ đi kèm bước đầu). */
  queueCommands(cmd: InputCommand, steps: number): void {
    for (let i = 0; i < steps; i++) {
      const w = packCommand(cmd);
      if (i > 0) w[5] = 0;
      this.outbox.push(w);
    }
    this.session.sendCommands(this.outbox.splice(0));
  }

  /** Về trại mà không đệ quy qua hook (enterCamp có thể gọi lại driver). */
  private backToCamp(): void {
    if (this.campPending) return;
    this.campPending = true;
    this.mirroring = false;
    this.mirror.reset();
    try {
      this.link.enterCamp();
    } finally {
      this.campPending = false;
    }
  }

  /** Game gọi đầu enterCamp: báo phiên biết máy này về trại (host kéo khách về theo, khách giữa lượt thì rời). */
  onEnterCamp(midRunClient: boolean): void {
    if (this.campPending && !midRunClient) return;
    const s = this.session;
    if (s.state.role === "host" && (s.state.status === "inRun" || s.state.status === "starting")) s.hostCamp();
    else if (s.state.role === "client") {
      this.mirroring = false;
      this.mirror.reset();
      if (midRunClient) {
        // Đang trong enterCamp rồi: chặn hook sessionEnded gọi enterCamp lần nữa.
        this.campPending = true;
        try {
          s.leave();
        } finally {
          this.campPending = false;
        }
      } else s.clientCamp();
    }
  }

  private readonly onVisibility = (): void => {
    window.clearInterval(this.hiddenTimer);
    this.hiddenTimer = 0;
    if (document.hidden) {
      this.lastHiddenAt = performance.now();
      // Dự phòng khi khách không gửi gì: trình duyệt hãm hẹn giờ ở tab ẩn còn khoảng 1 lần mỗi giây.
      this.hiddenTimer = window.setInterval(() => this.hiddenTick(), 50);
    }
  };

  private hiddenTick(): void {
    if (!document.hidden || !this.hosting) return;
    const now = performance.now();
    const dt = (now - this.lastHiddenAt) / 1000;
    if (dt < SIM_DT) return;
    this.lastHiddenAt = now;
    this.link.simulate(Math.min(dt, 0.25));
  }

  dispose(): void {
    document.removeEventListener("visibilitychange", this.onVisibility);
    window.clearInterval(this.hiddenTimer);
    this.session.dispose();
  }
}
