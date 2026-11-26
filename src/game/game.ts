import { SANDBOX_ARENA } from "../data/arenas";
import type { ArenaConfig } from "../data/arenas";
import { lookFromSave, lookKey } from "../data/gearLook";
import { DEFAULT_HERO } from "../data/heroes";
import { DEFAULT_STAGE, STAGES } from "../data/stages";
import type { StageConfig } from "../data/stages";
import { InputMixer } from "../input/inputMixer";
import { KeyboardMouseSource } from "../input/keyboardMouse";
import type { InputContext } from "../input/types";
import { Renderer } from "../render/renderer";
import { SimEventBus } from "../sim/core/events";
import { FixedStepClock } from "../sim/core/fixedStep";
import { emptyCommand } from "../sim/core/input";
import type { InputCommand, PlayerId } from "../sim/core/input";
import {
  restartRun,
  restartTrial,
  setupTrial,
  worldOptionsFor,
  worldOptionsForStage,
} from "../sim/core/scenario";
import { World } from "../sim/core/world";
import { clearHazards } from "../sim/run/hazards";
import type { MetaApi, RunLoot } from "../meta/types";
import { registerStrings, setLang, t } from "../ui/i18n";

registerStrings("vi", { "loading.text": "Đang vào Vực" });
registerStrings("en", { "loading.text": "Entering the Abyss" });
import { createAudio } from "../audio";
import type { AudioModule } from "../audio";
import { TouchSource } from "../input/touch";
import { createHud } from "../ui";
import { createFx } from "../vfx";
import { AutoPlayController } from "./autoPlay";
import { BossIntro } from "./bossIntro";
import { CoopDriver } from "./coopDriver";
import { FrameLimiter } from "./frameRate";
import type { AppMode, AppState, PresentationContext, PresentationModule } from "./context";

/** Người chơi tại máy khi chơi đơn (và khi là chủ phòng co-op). Khách co-op dùng số host cấp, xem Game.localPlayer. */
export const LOCAL_PLAYER: PlayerId = 0;

/** Nửa cạnh "sân" của trại lửa (nhân vật không di chuyển, số này chỉ để sim có giới hạn). */
const CAMP_HALF_SIZE = 8;

export interface GameOptions {
  seed?: number;
  arena?: ArenaConfig;
  /** Stage của lượt chơi. Mặc định DEFAULT_STAGE. */
  stage?: StageConfig;
  /** Chạy sân thử Phase 1 (năm đợt quái trên một sân) thay cho lượt chơi. */
  trial?: boolean;
  /** File lưu và thao tác ngoài trận. */
  meta: MetaApi;
  /** Vào thẳng lượt chơi của stage mặc định, bỏ qua trại lửa (công cụ thử, ?run). */
  skipCamp?: boolean;
}

/**
 * Ghép sim, input, render. Vòng lặp mỗi khung:
 *   1. clock.advance(dt) ra số bước sim cần chạy.
 *   2. Nếu có bước: lấy mẫu input một lần, chạy từng bước, sau mỗi bước phát sự kiện qua bus.
 *   3. Render nội suy theo clock.alpha.
 */
export class Game {
  readonly world: World;
  readonly bus = new SimEventBus();
  readonly renderer: Renderer;
  readonly input = new InputMixer();
  readonly clock = new FixedStepClock();
  readonly seed: number;
  private readonly commands = new Map<PlayerId, InputCommand>();
  private readonly localCommand: InputCommand = emptyCommand();
  private readonly inputCtx: InputContext;
  private readonly detach: () => void;
  private readonly arena: ArenaConfig;
  private readonly modules: PresentationModule[] = [];
  readonly audio: AudioModule;
  /** Hệ số thời gian của sim (công cụ thử: chạy chậm). 1 là bình thường, 0 là dừng. */
  timeScale = 1;
  /** Màn cài đặt trong lượt chơi đang mở: sim đứng yên, timeScale giữ nguyên cho công cụ thử. */
  private paused = false;
  private readonly uiRoot: HTMLElement;
  private stage: StageConfig;
  readonly meta: MetaApi;
  private readonly skipCamp: boolean;
  private mode: AppMode = "loading";
  private lastLoot: RunLoot | null = null;
  private readonly modeListeners = new Set<(mode: AppMode) => void>();
  readonly app: AppState;
  /** true là sân thử Phase 1, false là lượt chơi theo stage. */
  readonly trial: boolean;
  /** Lựa chọn phần thưởng đang chờ gửi vào sim (1 đến 3), 0 là không có. */
  private pendingChoice = 0;
  /** Đang nạp asset của ải vừa chọn (chặn bấm xuất chinh lần hai). */
  private starting = false;
  /** Sân đã dựng chưa. Trước đó chỉ vẽ cảnh, sim chưa chạy. */
  private started = false;
  /** Co-op LAN: phiên, chế độ soi gương của khách, luồng snapshot của host. */
  readonly coop: CoopDriver;
  /** Tự đánh (nút Auto). */
  readonly auto: AutoPlayController;
  /** Camera giới thiệu boss lúc boss xuất hiện. */
  private readonly bossIntro: BossIntro;

  /** Người chơi tại máy này (0 khi chơi đơn hoặc là host, số host cấp khi là khách). */
  get localPlayer(): PlayerId {
    return this.coop.localPlayer;
  }

  constructor(canvas: HTMLCanvasElement, options: GameOptions) {
    const arena = options.arena ?? SANDBOX_ARENA;
    this.seed = options.seed ?? Math.floor(Math.random() * 0x7fffffff);
    this.stage = options.stage ?? DEFAULT_STAGE;
    this.trial = options.trial === true;
    this.meta = options.meta;
    // Ngôn ngữ đã lưu có hiệu lực ngay từ màn nạp.
    setLang(this.meta.data.settings.lang);
    this.skipCamp = options.skipCamp === true;
    const self = this;
    this.app = {
      get mode() {
        return self.mode;
      },
      get stageId() {
        return self.mode === "loading" ? "" : self.stage.id;
      },
      get lastLoot() {
        return self.lastLoot;
      },
      onMode: (fn) => {
        this.modeListeners.add(fn);
        return () => this.modeListeners.delete(fn);
      },
    };
    this.world = new World(
      this.trial ? worldOptionsFor(arena, this.seed) : worldOptionsForStage(this.stage, this.seed),
    );
    this.renderer = new Renderer(canvas, this.world, arena);
    this.detach = this.renderer.attach(this.bus);

    this.arena = arena;
    const uiRoot = document.getElementById("ui-root");
    if (!uiRoot) throw new Error("Không tìm thấy #ui-root");
    this.coop = new CoopDriver({
      world: this.world,
      bus: this.bus,
      meta: this.meta,
      get mode() {
        return self.mode;
      },
      get started() {
        return self.started;
      },
      prepareStage: (stageId) => this.renderer.prepareStage(stageId),
      enterCamp: () => this.enterCamp(),
      enterMirror: (stageId) => this.enterMirror(stageId),
      flushEvents: () => this.flushEvents(),
      simulate: (dt) => this.simulate(dt),
    });
    this.auto = new AutoPlayController(this.bus);
    this.bossIntro = new BossIntro(this.bus, this.world, this.renderer);
    const ctx: PresentationContext = {
      bus: this.bus,
      sim: this.world,
      view: this.renderer,
      get localPlayer() {
        return self.localPlayer;
      },
      coop: this.coop.session,
      uiRoot,
      canvas,
      actions: {
        chooseReward: (index) => {
          this.pendingChoice = index + 1;
        },
        restartRun: () => this.restart(),
        startRun: (stageId) => this.startRun(stageId),
        returnToCamp: () => this.enterCamp(),
        setPaused: (paused) => {
          // Co-op không dừng được (máy khác vẫn đang chơi).
          this.paused = paused && !this.coop.active;
        },
      },
      meta: this.meta,
      app: this.app,
      auto: this.auto,
    };
    // Lượt chơi kết thúc: ghi kết quả vào file lưu ngay, màn kết quả đọc app.lastLoot để hiện phần nhận được.
    this.bus.on("runEnd", (e) => {
      if (this.trial) return;
      this.lastLoot = this.meta.applyRunResult(this.stage.id, e.victory, e.stars, e.stats);
    });
    this.meta.onChange(() => {
      this.applySettings();
      this.refreshCampLook();
    });
    // Rung máy (điện thoại) khi nhân vật của người chơi tại máy trúng đòn, nếu cài đặt cho phép.
    this.bus.on("hit", (e) => {
      if (!this.meta.data.settings.vibration || e.damage <= 0) return;
      const me = this.world.getPlayerEntity(this.localPlayer);
      if (!me || e.targetId !== me.id) return;
      try {
        navigator.vibrate?.(e.weight >= 2 ? 60 : 25);
      } catch {
        // Trình duyệt không cho rung thì thôi.
      }
    });
    // Vào phòng nào nhân vật cũng nhảy từ trên xuống.
    this.bus.on("roomEnter", () => this.enterHero());
    // Đăng ký nghe trước khi dựng sân, để module nào cũng nhận được spawn đầu tiên.
    this.audio = createAudio(ctx);
    this.modules.push(createFx(ctx), this.audio, createHud(ctx, { onRestart: () => this.restart() }));

    this.uiRoot = uiRoot;

    this.input.add(new KeyboardMouseSource(canvas));
    this.input.add(new TouchSource(uiRoot), 1);
    const unlock = (): void => this.audio.unlock();
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    const renderer = this.renderer;
    this.inputCtx = {
      cameraForwardX: 0,
      cameraForwardZ: 1,
      aimOrigin: null,
      projectToGround: (x, y) => renderer.projectToGround(x, y),
    };
  }

  start(): void {
    const engine = this.renderer.engine;
    engine.runRenderLoop(() => {
      // Giới hạn khung theo cài đặt (mặc định theo màn hình). Nhịp bị bỏ thì dồn thời gian sang khung kế.
      const dt = this.limiter.tick(engine.getDeltaTime());
      if (dt >= 0) this.frame(dt);
    });

    // Chờ model nhân vật nạp xong rồi mới dựng sân, để không bao giờ thấy hình tạm.
    const loading = document.createElement("div");
    loading.className = "nst-loading";
    const moon = document.createElement("div");
    moon.className = "nst-loading-moon";
    const text = document.createElement("div");
    text.className = "nst-loading-text";
    text.textContent = t("loading.text");
    loading.append(moon, text);
    this.uiRoot.appendChild(loading);
    void this.renderer.ready.then(() => {
      this.applySettings();
      this.started = true;
      if (this.trial) {
        setupTrial(this.world, this.arena, [{ playerId: LOCAL_PLAYER, heroId: DEFAULT_HERO, look: lookFromSave(this.meta.data) }]);
        this.bus.dispatch(this.world.drainEvents());
        this.enterHero();
        this.setMode("run");
      } else if (this.skipCamp) {
        this.startRun(this.stage.id);
      } else {
        this.enterCamp();
      }
      loading.classList.add("done");
      window.setTimeout(() => loading.remove(), 500);
    });
  }

  /** Camera bám nhân vật và diễn màn nhảy từ trên xuống, chạm đất thì rung và tỏa vòng chấn. */
  private enterHero(): void {
    const local = this.world.getPlayerEntity(this.localPlayer);
    this.renderer.setFollowTarget(local ? local.id : null);
    // Co-op: đồng đội cũng nhảy xuống (không rung camera của máy này).
    for (const e of this.world.entities()) {
      if (e.kind === "player" && e !== local && e.action !== "dead") this.renderer.playHeroDrop(e.id);
    }
    if (!local) return;
    const id = local.id;
    this.renderer.playHeroDrop(id, () => {
      const p = this.world.getEntity(id);
      if (!p) return;
      this.renderer.addTrauma(0.5);
      // Sự kiện trình diễn (không đi qua sim): mượn vệt chém tròn của đòn nặng làm vòng chấn tiếp đất.
      this.bus.dispatch([
        {
          type: "swing",
          tick: this.world.tick,
          id,
          moveId: "atk4",
          hitIndex: 0,
          x: p.x,
          z: p.z,
          dirX: p.fx,
          dirZ: p.fz,
          shape: { kind: "circle", radius: 3.2, forward: 0 },
          ticks: 8,
        },
      ]);
    });
  }

  /** Một khung hình. Tách riêng để test hoặc debug gọi tay được. */
  frame(dtSeconds: number): void {
    const coop = this.coop;
    if (coop.mirroring) {
      // Khách co-op: không chạy sim, chỉ gửi lệnh mỗi bước và vẽ trạng thái host gửi về (nội suy giữa hai gói).
      const steps = this.clock.advance(dtSeconds);
      if (steps > 0) {
        this.sampleLocalInput();
        coop.queueCommands(this.localCommand, steps);
      }
      coop.mirror.advance(dtSeconds);
      for (const m of this.modules) m.update(dtSeconds);
      this.bossIntro.update(dtSeconds);
      this.renderer.renderFrame(coop.mirror.alpha, dtSeconds);
      return;
    }
    this.simulate(dtSeconds);
    for (const m of this.modules) m.update(dtSeconds);
    // Màn cài đặt đang mở (sim đứng yên) thì camera giới thiệu boss cũng chờ.
    if (!this.paused || this.coop.hosting) this.bossIntro.update(dtSeconds);
    this.renderer.renderFrame(this.clock.alpha, dtSeconds);
  }

  /** Chạy các bước sim cho dt giây (chơi đơn và host). Host co-op lấy lệnh của khách và gửi snapshot. */
  private simulate(dtSeconds: number): void {
    const hosting = this.coop.hosting;
    // Co-op không dừng và không chạy chậm được.
    const scale = hosting ? 1 : this.timeScale;
    const steps = this.started && (!this.paused || hosting) ? this.clock.advance(dtSeconds * scale) : 0;
    if (steps > 0) {
      this.sampleLocalInput();
      for (let i = 0; i < steps; i++) {
        if (hosting) this.coop.session.sync.fillCommands(this.commands);
        this.world.step(this.commands);
        this.flushEvents();
        // Lựa chọn phần thưởng chỉ đi vào bước đầu.
        this.localCommand.choice = 0;
      }
    }
    if (hosting) this.coop.session.sync.flush(this.world);
  }

  /** Phát sự kiện sim đang chờ qua bus, và gom gửi cho khách nếu đang làm host. */
  private flushEvents(): void {
    const ev = this.world.drainEvents();
    if (ev.length === 0) return;
    this.bus.dispatch(ev);
    this.coop.session.sync.queueEvents(ev);
  }

  /** Chơi lại từ đầu: sân thử dựng lại sân, lượt chơi bắt đầu lại stage hiện tại với trang bị hiện có. */
  restart(): void {
    this.pendingChoice = 0;
    if (this.trial) {
      restartTrial(this.world, this.arena, [{ playerId: LOCAL_PLAYER, heroId: DEFAULT_HERO }]);
      this.bus.dispatch(this.world.drainEvents());
      this.enterHero();
      return;
    }
    this.startRun(this.stage.id);
  }

  /** Rời trại lửa (hoặc lượt chơi cũ) và bắt đầu lượt chơi của stage. */
  startRun(stageId: string): void {
    const stage = STAGES[stageId];
    if (!stage || this.trial || !this.started) return;
    if (this.starting) return;
    const session = this.coop.session;
    // Khách co-op không tự xuất chinh: host chọn ải cho cả phòng.
    if (this.coop.isClient) {
      session.notice("coop.notice.waitHost");
      return;
    }
    this.starting = true;
    // Nạp bộ môi trường và model quái của chapter trước, xong mới rời trại (trại vẫn hiện trong lúc chờ).
    // Co-op: chờ cả các máy khách nạp xong.
    const begin = () => {
      this.starting = false;
      this.beginRun(stage);
    };
    const local = this.renderer.prepareStage(stageId).catch(() => {});
    if (session.hasPeers) void Promise.all([local, session.hostPrepare(stageId)]).then(begin, begin);
    else void local.then(begin, begin);
  }

  private beginRun(stage: StageConfig): void {
    this.stage = stage;
    this.pendingChoice = 0;
    this.lastLoot = null;
    if (this.mode === "camp") this.renderer.leaveCamp();
    this.setMode("run");
    const session = this.coop.session;
    const coop = session.hasPeers;
    if (coop) session.hostBegin(stage.id);
    const look = lookFromSave(this.meta.data);
    const slots = coop
      ? session.slots(this.meta.bonus(), look).map((s) => ({ playerId: s.playerId, heroId: DEFAULT_HERO, bonus: s.bonus, look: s.look }))
      : [{ playerId: LOCAL_PLAYER, heroId: DEFAULT_HERO, bonus: this.meta.bonus(), look }];
    restartRun(this.world, stage, slots);
    this.flushEvents();
    // Gửi ngay snapshot đầy đủ để khách dựng sân cùng lúc.
    if (coop) session.sync.flush(this.world, true);
  }

  /** Khách co-op: host bắt đầu lượt chơi. Dọn world của máy này, đổi màn, chờ snapshot đầu tiên. */
  private enterMirror(stageId: string): void {
    this.stage = STAGES[stageId] ?? this.stage;
    this.pendingChoice = 0;
    this.lastLoot = null;
    this.starting = false;
    const ids: number[] = [];
    for (const e of this.world.entities()) ids.push(e.id);
    for (const id of ids) this.world.despawn(id, "removed");
    clearHazards(this.world);
    this.world.run.reset();
    this.bus.dispatch(this.world.drainEvents());
    if (this.mode === "camp") this.renderer.leaveCamp();
    this.clock.reset();
    this.setMode("run");
  }

  /** Về trại lửa: dọn world, nhân vật đứng cạnh lửa, không có chiến đấu. */
  enterCamp(): void {
    if (this.trial || !this.started) return;
    // Co-op: host kéo cả phòng về; khách bỏ lượt giữa chừng thì rời phòng, về sau màn kết quả thì vẫn ở phòng.
    const phase = this.world.run.state.phase;
    this.coop.onEnterCamp(this.coop.mirroring && phase !== "victory" && phase !== "defeat");
    this.coop.mirroring = false;
    this.pendingChoice = 0;
    const ids: number[] = [];
    for (const e of this.world.entities()) ids.push(e.id);
    for (const id of ids) this.world.despawn(id, "removed");
    clearHazards(this.world);
    this.world.run.reset();
    this.world.arenaHalfSize = CAMP_HALF_SIZE;
    const hero = this.world.spawnPlayer(this.localPlayer, DEFAULT_HERO, 0, 0);
    hero.look = lookFromSave(this.meta.data);
    // Nhân vật nhìn về phía camera.
    hero.fx = hero.prevFx = 0;
    hero.fz = hero.prevFz = -1;
    this.bus.dispatch(this.world.drainEvents());
    this.renderer.enterCamp();
    this.renderer.setFollowTarget(hero.id);
    this.setMode("camp");
    void this.meta.flush();
  }

  /**
   * Ở trại lửa: người chơi vừa mặc, tháo hoặc nâng đồ thì thay ngoại hình của nhân vật đứng cạnh lửa
   * (object mới, render và vfx nhận ra qua tham chiếu đổi và diễn hiệu ứng đổi đồ).
   */
  private refreshCampLook(): void {
    if (this.mode !== "camp") return;
    const hero = this.world.getPlayerEntity(this.localPlayer);
    if (!hero) return;
    const look = lookFromSave(this.meta.data);
    if (lookKey(look) !== lookKey(hero.look)) hero.look = look;
  }

  private setMode(mode: AppMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.paused = false;
    for (const fn of Array.from(this.modeListeners)) fn(mode);
  }

  /** Đưa cài đặt trong file lưu vào các tầng: âm lượng, chất lượng đồ họa, ngôn ngữ. */
  private applySettings(): void {
    const st = this.meta.data.settings;
    if (st.sfxVolume !== this.appliedVolume) {
      this.appliedVolume = st.sfxVolume;
      this.audio.setVolume(st.sfxVolume);
    }
    this.limiter.cap = st.fpsCap;
    if (st.quality !== this.appliedQuality) {
      this.appliedQuality = st.quality;
      this.renderer.setQuality(st.quality);
    }
    setLang(st.lang);
  }
  private appliedVolume = -1;
  private readonly limiter = new FrameLimiter();
  private appliedQuality = "";

  dispose(): void {
    this.renderer.engine.stopRenderLoop();
    this.coop.dispose();
    this.auto.dispose();
    this.bossIntro.dispose();
    this.input.dispose();
    for (const m of this.modules) m.dispose();
    this.detach();
    this.bus.clear();
    this.renderer.dispose();
  }

  private sampleLocalInput(): void {
    const fwd = this.renderer.cameraRig.forwardXZ();
    const ctx = this.inputCtx;
    ctx.cameraForwardX = fwd.x;
    ctx.cameraForwardZ = fwd.z;
    const local = this.world.getPlayerEntity(this.localPlayer);
    ctx.aimOrigin = local ? this.renderer.getDisplayPosition(local.id) : null;
    const cmd = this.input.sample(ctx, this.localCommand);
    // Ở trại lửa nhân vật đứng yên, mọi thao tác là bấm nút trên giao diện. Camera đang giới thiệu boss
    // thì cũng khóa điều khiển (boss đứng yên, bất tử trong lúc đó).
    if (this.mode === "camp" || this.bossIntro.lockInput) {
      cmd.moveX = 0;
      cmd.moveZ = 0;
      cmd.aimX = 0;
      cmd.aimZ = 0;
      cmd.buttons = 0;
    } else if (local) {
      this.auto.apply(cmd, this.world, this.localPlayer, performance.now());
    }
    // Lựa chọn bấm trên giao diện thắng lựa chọn của bot.
    if (this.pendingChoice !== 0 || !this.auto.on || this.mode === "camp") cmd.choice = this.pendingChoice;
    this.pendingChoice = 0;
    this.commands.set(this.localPlayer, cmd);
  }
}
