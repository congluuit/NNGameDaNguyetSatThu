import "./run.css";
import { STAGES } from "../data/stages";
import type { PresentationContext } from "../game/context";
import type { RunState, RunStats } from "../sim/run/runState";
import { BossBar } from "./bossBar";
import "./coop/strings";
import { CODEX_ENEMY } from "../data/codex";
import { ENEMIES } from "../data/enemies";
import type { EnemyStats } from "../data/enemies";
import { BOSS_INTRO } from "../game/bossIntro";
import { ClearStamp } from "./clearStamp";
import { CutIn } from "./cutIn";
import { t } from "./i18n";
import type { LastHit } from "./lastHit";
import type { Banner } from "./overlays";
import { ResultScreen } from "./resultScreen";
import type { ResultData } from "./resultScreen";
import { RewardList } from "./rewardList";
import { RewardPanel } from "./rewardPanel";
import { RoomIndicator } from "./roomIndicator";
import { stageName } from "./runText";
import { codexImageUrl, enemyLabel, probeImage, stageBossArchetype } from "./storyText";
import { DoorArrow, RoomFade, StageIntro } from "./runOverlays";

/** Trễ trước khi hiện màn kết quả, để kịp xem nhân vật ngã hoặc boss đổ. */
const RESULT_DELAY_SEC = 0.9;

/**
 * Gợi ý Huyết Ảnh (src/data/recovery.ts): lần đầu trong lượt có vệt ảnh đủ dày thì biểu ngữ nhắc đánh trả.
 * Chỉ ở vài lượt chơi đầu, sau đó người chơi đã quen vệt sọc trên thanh máu.
 */
const RALLY_HINT_RUNS = 3;
const RALLY_HINT_STORE = "nst.rallyHintRuns";
/** Vệt ảnh từ chừng này phần máu tối đa trở lên mới nhắc (vết xước nhỏ không đáng dừng mắt). */
const RALLY_HINT_FRAC = 0.035;

function rallyHintRunsSeen(): number {
  try {
    return Number(localStorage.getItem(RALLY_HINT_STORE)) || 0;
  } catch {
    return RALLY_HINT_RUNS;
  }
}

function markRallyHintSeen(): void {
  try {
    localStorage.setItem(RALLY_HINT_STORE, String(rallyHintRunsSeen() + 1));
  } catch {
    // Không lưu được thì thôi, lần sau nhắc lại.
  }
}

export interface RunHud {
  /** Đang trong lượt chơi (phase khác "idle"). Sân thử thì false. */
  inRun(): boolean;
  /** Có lớp phủ chặn điều khiển đang mở (bảng phần thưởng, màn kết quả). */
  blocking(): boolean;
  update(dt: number): void;
  /** Đổi ngôn ngữ: viết lại chữ đang hiện. */
  relang(): void;
  dispose(): void;
}

/**
 * Phần HUD của lượt chơi Phase 2: chỉ báo phòng, giới thiệu stage, chuyển phòng, bảng phần thưởng,
 * danh sách đã nhặt, mũi tên cửa, thanh boss, màn kết quả. Chỉ đọc sim và nghe sự kiện.
 */
export function createRunHud(
  ctx: PresentationContext,
  hud: HTMLElement,
  safe: HTMLElement,
  banner: Banner,
  lastHit: LastHit,
): RunHud {
  const fade = new RoomFade(hud);
  const door = new DoorArrow(hud);
  const intro = new StageIntro(safe);
  const room = new RoomIndicator(safe);
  const boss = new BossBar(safe);
  const cut = new CutIn(hud);
  const list = new RewardList(safe);
  const stamp = new ClearStamp(hud);
  const panel = new RewardPanel(
    hud,
    (i) => ctx.actions.chooseReward(i),
    () => list.anchor,
  );
  const result = new ResultScreen(hud, {
    restart: () => ctx.actions.restartRun(),
    toCamp: () => ctx.actions.returnToCamp(),
    loot: () => ctx.app.lastLoot,
    // Khách co-op: chỉ chủ phòng chơi lại cho cả phòng.
    canRestart: () => ctx.coop.state.role !== "client",
  });

  const state = (): Readonly<RunState> => ctx.sim.run.state;
  const inRun = (): boolean => state().phase !== "idle";
  const owned = (): Readonly<Record<string, number>> => state().players[ctx.localPlayer]?.rewards ?? {};

  let introTick = -1;
  let roomWaves = 0;
  let pending: ResultData | null = null;
  let pendingFor = 0;
  /** Lượt này đã nhắc Huyết Ảnh (hoặc không cần nhắc nữa). */
  let rallyHinted = true;

  /** Cut-in tên boss chờ camera lướt tới boss (giây còn lại, âm là không chờ) và loại boss. */
  let bossCutIn = -1;
  let bossCutArch = "";
  const resetAll = (): void => {
    bossCutIn = -1;
    panel.reset();
    list.reset();
    result.hide();
    boss.reset();
    door.hide();
    intro.hide();
    banner.hide();
    cut.hide();
    stamp.hide();
    pending = null;
    pendingFor = 0;
  };

  const copyStats = (s: RunStats): RunStats => ({ ...s });
  /** Loại boss của lượt: thực thể boss đang sống, không có thì đọc phòng boss của stage. */
  const bossArchetype = (): string => {
    const id = state().bossId;
    const b = id ? ctx.sim.getEntity(id) : undefined;
    if (b && b.kind === "enemy") return b.archetype;
    return stageBossArchetype(state().stageId) || "boss";
  };
  /** Tinh anh cố định của phòng (theo hạng trong codex), "" nếu phòng không có. */
  const eliteArchetype = (index: number): string => {
    const fixed = STAGES[state().stageId]?.rooms[index]?.fixed ?? [];
    return fixed.find((f) => CODEX_ENEMY[f.archetype]?.rank === "elite")?.archetype ?? fixed[0]?.archetype ?? "";
  };
  /** Cut-in boss, tinh anh, nổi giận: tên trong codex (cùng tên với thanh máu), chân dung codex, tên ải. */
  const playCut = (variant: "boss" | "elite" | "enrage", archetype: string, sub: string): void => {
    cut.play({
      variant,
      name: archetype ? enemyLabel(archetype) : t("run.banner.elite"),
      tag: t(`cut.tag.${variant}`),
      kicker: t("cut.kicker"),
      sub,
      portrait: archetype ? codexImageUrl(archetype) : undefined,
    });
  };

  const offs = [
    ctx.bus.on("runStart", (e) => {
      resetAll();
      rallyHinted = rallyHintRunsSeen() >= RALLY_HINT_RUNS;
      introTick = e.tick;
      intro.show(e.stageId, e.traits);
      // Dò sẵn chân dung boss để cut-in ở phòng cuối có ảnh ngay.
      const b = stageBossArchetype(e.stageId);
      if (b) void probeImage(codexImageUrl(b));
    }),
    ctx.bus.on("roomEnter", (e) => {
      const stage = STAGES[state().stageId];
      roomWaves = stage?.rooms[e.index]?.waves ?? 0;
      room.setRoom(e.index, e.total, e.kind);
      room.setWaves(roomWaves, roomWaves);
      room.pulse();
      stamp.hide();
      door.hide();
      panel.reset();
      if (e.index > 0) {
        fade.play(450);
        intro.hide();
      }
      // Phòng đầu đã có màn giới thiệu stage nên không cần biểu ngữ.
      if (e.index === 0 && e.tick === introTick) return;
      const n = { n: e.index + 1, total: e.total };
      if (e.kind === "boss") {
        // Cut-in tên boss đợi lúc boss xuất hiện và camera lướt tới (src/game/bossIntro.ts), xem "spawn" bên dưới.
        banner.hide();
      } else if (e.kind === "elite") {
        banner.hide();
        playCut("elite", eliteArchetype(e.index), t("run.banner.roomSub", n));
      } else banner.show(t("run.banner.room", n), t("run.banner.count", n));
    }),
    ctx.bus.on("wave", (e) => {
      if (!inRun()) return;
      roomWaves = e.total;
      room.setWaves(e.total - e.index, e.total);
    }),
    ctx.bus.on("roomClear", (e) => {
      room.setWaves(0, roomWaves);
      // Phòng boss có con dấu riêng ở màn kết quả.
      if (e.kind === "boss") return;
      const elite = e.kind === "elite";
      stamp.play(t(elite ? "clear.elite" : "clear.room"), t("run.banner.roomSub", { n: e.index + 1, total: state().roomTotal }), elite);
    }),
    ctx.bus.on("rewardOffer", (e) => {
      if (e.playerId !== ctx.localPlayer) return;
      list.close();
      intro.hide();
      banner.hide();
      panel.open(e.choices, owned(), e.rare);
    }),
    ctx.bus.on("rewardPicked", (e) => {
      // Công cụ thử cũng phát rewardPicked khi tặng: chỉ đóng khi bảng chào đã xong.
      if (e.playerId === ctx.localPlayer && !state().players[ctx.localPlayer]?.offer) panel.close();
    }),
    ctx.bus.on("doorOpen", (e) => {
      intro.hide();
      door.show(e.x, e.z);
      banner.show(t("run.banner.door"), t("run.banner.doorSub"));
    }),
    ctx.bus.on("spawn", (e) => {
      if (e.kind !== "enemy") return;
      const ent = ctx.sim.getEntity(e.id);
      if (!ent || ent.kind !== "enemy" || (ENEMIES as Record<string, EnemyStats>)[ent.archetype]?.ai !== "boss") return;
      bossCutArch = ent.archetype;
      bossCutIn = BOSS_INTRO.cutInDelaySec;
    }),
    ctx.bus.on("bossPhase", (e) => {
      boss.onPhase(e.phase);
      if (e.phase >= 2) {
        banner.hide();
        playCut("enrage", bossArchetype(), t("run.banner.enragedSub"));
      }
    }),
    // Rời lượt chơi (về trại): đóng màn kết quả ngay, không chờ khung kế.
    ctx.app.onMode((m) => {
      if (m === "run") return;
      result.hide();
      cut.hide();
      stamp.hide();
      pending = null;
    }),
    ctx.bus.on("runEnd", (e) => {
      const s = state();
      pending = {
        victory: e.victory,
        stars: [...e.stars],
        stats: copyStats(e.stats),
        stageId: s.stageId,
        roomIndex: s.roomIndex,
        roomTotal: s.roomTotal,
        player: s.players[ctx.localPlayer] ?? null,
        fell: e.victory ? null : lastHit.snapshot(),
      };
      pendingFor = 0;
      panel.reset();
      list.close();
      door.hide();
      intro.hide();
      cut.hide();
    }),
  ];

  return {
    inRun,
    blocking: () => panel.visible || result.visible,
    update(dt: number): void {
      const s = state();
      const running = s.phase !== "idle";
      if (bossCutIn >= 0) {
        bossCutIn -= dt;
        if (bossCutIn < 0) playCut("boss", bossCutArch || bossArchetype(), `${stageName(s.stageId)}, ${t("run.banner.bossSub")}`);
      }
      room.setVisible(running && !result.visible);
      if (running && s.roomTotal > 0) room.setRoom(s.roomIndex, s.roomTotal, s.roomKind);
      boss.update(ctx.sim, dt);
      const ps = running ? (s.players[ctx.localPlayer] ?? null) : null;
      panel.sync(ps?.offer ?? null, ps?.rewards ?? {}, s.roomKind === "elite", dt);
      list.update(ps, running && !result.visible && !panel.visible);
      if (s.phase !== "door") door.hide();
      door.update(ctx.view, ctx.canvas);
      if (!rallyHinted && s.phase === "fighting") {
        const me = ctx.sim.getPlayerEntity(ctx.localPlayer);
        if (me && me.action !== "dead" && me.rallyHp >= me.maxHp * RALLY_HINT_FRAC) {
          rallyHinted = true;
          markRallyHintSeen();
          banner.show(t("run.hint.rally"), t("run.hint.rallySub"));
        }
      }
      if (pending) {
        pendingFor += dt;
        if (pendingFor >= RESULT_DELAY_SEC) {
          // Đọc lại danh sách phần thưởng lúc hiện, phòng khi sự kiện tới trước khi state cập nhật.
          pending.player = s.players[ctx.localPlayer] ?? pending.player;
          banner.hide();
          result.show(pending);
          pending = null;
        }
      }
      if (!running && result.visible) result.hide();
    },
    relang(): void {
      room.relang();
      boss.relang();
      panel.relang();
      list.relang();
      result.relang();
    },
    dispose(): void {
      for (const off of offs) off();
      panel.dispose();
      list.dispose();
      result.dispose();
    },
  };
}
