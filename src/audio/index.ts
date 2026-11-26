import type { PresentationContext, PresentationModule } from "../game/context";
import { getEnemyAttack } from "../data/enemies";
import { MOVES } from "../data/moves";
import type { MoveId } from "../data/moves";
import type { EntityId } from "../sim/core/entity";
import { bindMusic, MusicPlayer } from "./music";
import { bindRunAudio } from "./runAudio";
import { SfxPlayer } from "./sfxPlayer";

export type { MusicTrack } from "./music";

export interface AudioModule extends PresentationModule {
  /** Gọi ở lần chạm, bấm đầu tiên để trình duyệt cho phát tiếng. */
  unlock(): void;
  /** Âm lượng SFX 0 đến 1. Nhạc nền tự đọc settings.musicVolume qua ctx.meta. */
  setVolume(volume: number): void;
  /** Âm lượng nhạc nền 0 đến 1 (thường không cần gọi, module tự nghe ctx.meta.onChange). */
  setMusicVolume(volume: number): void;
}

const SFX_DIR = `${import.meta.env.BASE_URL}assets/sfx/`;
const MUSIC_DIR = `${import.meta.env.BASE_URL}assets/music/`;

/** Âm giao diện cho tầng ui gọi qua playUi. */
export type UiSound =
  | "chestOpen"
  | "chestRare"
  | "memoryUnlock"
  | "pageTurn"
  | "click"
  | "confirm"
  | "back"
  | "cutBoss"
  | "cutElite"
  | "stamp"
  | "star"
  | "revealEpic"
  | "revealLegend"
  | "upgrade"
  | "upgradeMax";

const UI_SOUND: Record<UiSound, string> = {
  chestOpen: "chest_open",
  chestRare: "chest_rare",
  memoryUnlock: "memory_unlock",
  pageTurn: "page_turn",
  click: "ui_click",
  confirm: "ui_confirm",
  back: "ui_back",
  cutBoss: "cut_in",
  cutElite: "cut_in",
  stamp: "ui_stamp",
  star: "ui_star",
  revealEpic: "reveal_hi",
  revealLegend: "reveal_hi",
  upgrade: "ui_upgrade",
  upgradeMax: "ui_upgrade_max",
};

/** Âm có nhiều biến thể chọn theo chỉ số (manifest pick = index): biến thể cố định cho từng khóa. */
const UI_INDEX: Partial<Record<UiSound, number>> = { cutBoss: 0, cutElite: 1, revealEpic: 0, revealLegend: 1 };

/** Bộ phát của module audio đang chạy (chỉ có một game mỗi trang). */
let activeSfx: SfxPlayer | null = null;

/**
 * Phát âm giao diện: mở rương ("chestOpen", "chestRare" khi ra đồ hiếm), mở mảnh ký ức ("memoryUnlock"),
 * lật trang truyện ("pageTurn"), nút bấm. Gọi trong sự kiện bấm của người dùng. Chưa có module audio thì bỏ qua.
 */
export function playUi(kind: UiSound, volume = 1, index?: number): void {
  const sfx = activeSfx;
  if (!sfx) return;
  sfx.unlock();
  const idx = index ?? UI_INDEX[kind];
  sfx.play(UI_SOUND[kind], { volume, jitter: kind === "pageTurn" ? 0.06 : 0.02, ...(idx === undefined ? {} : { index: idx }) });
}

/** Quái cầm khiên chặn phía trước (frontGuard), khớp với src/vfx/combatFx.ts. */
const SHIELD_ARCHETYPES = new Set(["shieldGuard", "elite3"]);

/** Độ nặng của một nhát (0 nhẹ, 1 vừa, 2 nặng). Bảng MOVES chưa có số thì đoán theo tên đòn. */
function swingWeight(moveId: string, hitIndex: number): number {
  const def = (MOVES as Partial<Record<string, (typeof MOVES)[MoveId]>>)[moveId];
  const hit = def?.hits[hitIndex] ?? def?.hits[0];
  if (hit) return hit.weight;
  return moveId === "atk4" || moveId === "eclipseFinisher" ? 2 : moveId === "atk3" ? 1 : 0;
}

/** Đòn quái theo khóa, không ném lỗi khi loại quái lạ. */
function enemyAttack(archetype: string, attackId: string): ReturnType<typeof getEnemyAttack> {
  try {
    return getEnemyAttack(archetype, attackId);
  } catch {
    return undefined;
  }
}

/**
 * Phát SFX theo sự kiện sim và nhạc nền theo màn. Chặn trùng nằm trong SfxPlayer (cooldownMs của manifest,
 * tối đa 12 tiếng), nên 30 quái trúng cùng khung chỉ kêu một lần mỗi loại. Nhạc dùng chung AudioContext.
 */
export function createAudio(ctx: PresentationContext): AudioModule {
  const sfx = new SfxPlayer(SFX_DIR);
  activeSfx = sfx;
  const music = new MusicPlayer(sfx.context, MUSIC_DIR);
  const bus = ctx.bus;
  /** Loạn Vũ đang kêu: khóa vòng lặp theo người chơi và actionSeq lúc bắt đầu. */
  const whirls = new Map<EntityId, number>();

  const isPlayer = (id: EntityId): boolean => ctx.sim.getEntity(id)?.kind === "player";
  const isLocal = (id: EntityId): boolean => {
    const e = ctx.sim.getEntity(id);
    return !!e && e.kind === "player" && e.playerId === ctx.localPlayer;
  };
  /** Người chơi khác (co-op) nghe nhỏ hơn. */
  const who = (id: EntityId): number => (isLocal(id) ? 1 : 0.6);

  /** Tiếng phóng đạn của quái theo loại đạn. Đạn bắn xòe, bắn vòng ra cùng khung chỉ kêu một lần nhờ cooldown. */
  const playEnemyShot = (projType: string): void => {
    switch (projType) {
      case "harpoon":
        sfx.play("harpoon_throw");
        break;
      case "knife":
        sfx.play("knife_throw");
        break;
      case "shard":
        // Mảnh tinh thể: tiếng bắn thường lên cao, thêm chút ngân thủy tinh của gai tinh thể.
        sfx.play("enemy_shoot", { rate: 1.35, volume: 0.8 });
        sfx.play("crystal_rise", { rate: 1.6, volume: 0.25 });
        break;
      case "tideOrb":
        sfx.play("water_column", { rate: 1.7, volume: 0.35 });
        sfx.play("enemy_shoot", { rate: 0.7, volume: 0.6 });
        break;
      default:
        // bolt, thorn và loại khác: tiếng bắn chung như cũ.
        sfx.play("enemy_shoot");
        break;
    }
  };

  /** Mở khóa âm thanh ở lần chạm đầu tiên (game.ts cũng gọi unlock, đây là lưới an toàn cho iOS cần touchend). */
  const unlockEvents = ["pointerdown", "touchend", "keydown"] as const;
  const tryUnlock = (): void => {
    sfx.unlock();
    if (sfx.context?.state === "running") for (const ev of unlockEvents) window.removeEventListener(ev, tryUnlock, true);
  };
  for (const ev of unlockEvents) window.addEventListener(ev, tryUnlock, true);

  /** Tab ẩn: tạm dừng cả context (nhạc và SFX), hiện lại thì chạy tiếp nếu chính module này đã dừng. */
  let suspendedByUs = false;
  const onVisibility = (): void => {
    const ac = sfx.context;
    if (!ac) return;
    if (document.hidden) {
      if (ac.state === "running") {
        suspendedByUs = true;
        void ac.suspend().catch(() => {});
      }
    } else if (suspendedByUs) {
      suspendedByUs = false;
      void ac.resume().catch(() => {});
    }
  };
  document.addEventListener("visibilitychange", onVisibility);

  const offs = [
    bus.on("actionStart", (e) => {
      const v = who(e.id);
      switch (e.moveId) {
        case "dash":
          sfx.play("dash", { volume: v });
          break;
        case "crescent":
          sfx.play("skill_crescent", { volume: v });
          break;
        case "whirl": {
          const p = ctx.sim.getEntity(e.id);
          if (p && p.kind === "player") {
            whirls.set(e.id, p.actionSeq);
            sfx.startLoop("skill_whirl", `whirl:${e.id}`, v);
          }
          break;
        }
        case "eclipseFinisher":
          sfx.play("ult_end", { volume: v });
          break;
      }
    }),
    bus.on("swing", (e) => {
      if (e.moveId === "whirl") return;
      if (isPlayer(e.id)) {
        const w = swingWeight(e.moveId, e.hitIndex);
        sfx.play(w >= 1 ? "swing_heavy" : "swing_light", { volume: who(e.id), rate: w === 2 ? 0.92 : 1 });
      } else {
        const ent = ctx.sim.getEntity(e.id);
        const atk = ent && ent.kind === "enemy" ? enemyAttack(ent.archetype, e.moveId) : undefined;
        const heavy = (atk?.weight ?? 0) >= 1;
        sfx.play(heavy ? "swing_heavy" : "swing_light", { volume: heavy ? 0.6 : 0.5, rate: 0.82 });
      }
    }),
    bus.on("hit", (e) => {
      const target = ctx.sim.getEntity(e.targetId);
      if (target && target.kind === "player") {
        if (e.killed || target.action === "dead") sfx.play("player_die");
        else sfx.play("player_hurt", { volume: target.playerId === ctx.localPlayer ? 1 : 0.6 });
        return;
      }
      // Cầu nguyên tố (runAudio lo tiếng chạm nhỏ) và độc rút máu: chỉ kêu khi giết.
      if (e.moveId.startsWith("orb_") || e.moveId === "poison") {
        if (e.killed) sfx.play("enemy_die");
        return;
      }
      const rate = e.weight === 2 ? 0.9 : e.weight === 1 ? 0.97 : 1.05;
      // Đòn bị khiên trước mặt chặn (quái không còn giáp cứng): tiếng khiên gỗ bọc sắt thay cho tiếng giáp.
      const guard = e.armored && !!target && target.kind === "enemy" && target.armor <= 0
        && (target.maxArmor === 0 || SHIELD_ARCHETYPES.has(target.archetype));
      if (e.crit) sfx.play("hit_crit", { volume: guard ? 0.5 : 1 });
      if (guard) sfx.play("shield_block", { rate: rate * 1.02 });
      else if (e.armored) sfx.play("hit_armor", { rate });
      else sfx.play("hit_flesh", { rate, volume: e.crit ? 0.7 : 1 });
      if (e.marked && (e.killed || e.moveId === "pursuit")) sfx.play("mark_execute");
      if (e.killed) sfx.play("enemy_die");
      else if (e.weight >= 1 && !e.armored) sfx.play("enemy_hurt", { volume: 0.8 });
    }),
    bus.on("death", (e) => {
      if (isPlayer(e.id)) sfx.play("player_die");
    }),
    bus.on("telegraph", (e) => {
      const ent = ctx.sim.getEntity(e.id);
      if (!ent || ent.kind !== "enemy") return;
      if (ent.archetype === "charger") sfx.play("enemy_roar", { rate: 1.1 });
      else if (ent.archetype === "elite" || ent.archetype === "boss") {
        sfx.play("telegraph_warn");
        sfx.play("enemy_roar", { rate: 0.85 });
      }
    }),
    bus.on("spawn", (e) => {
      const ent = ctx.sim.getEntity(e.id);
      if (!ent) return;
      if (ent.kind === "projectile") {
        const owner = ctx.sim.getEntity(ent.ownerId);
        if (owner && owner.kind === "enemy") playEnemyShot(ent.projType);
      } else if (ent.kind === "enemy" && (ent.archetype === "elite" || ent.archetype === "boss")) {
        sfx.play("enemy_roar", { rate: ent.archetype === "boss" ? 0.65 : 0.8, volume: ent.archetype === "boss" ? 1.2 : 0.8 });
      }
    }),
    bus.on("blink", (e) => {
      sfx.play("skill_blink", { volume: who(e.id) });
    }),
    bus.on("mark", () => {
      sfx.play("mark_apply");
    }),
    bus.on("armorBreak", () => {
      sfx.play("hit_armor", { rate: 0.7, jitter: 0.02, volume: 1.3 });
      sfx.play("hit_crit", { rate: 0.8, volume: 0.6 });
    }),
    bus.on("combo", (e) => {
      if (e.tierUp && e.tier > 0 && isLocal(e.id)) sfx.play("combo_tier_up", { index: e.tier - 1, jitter: 0 });
    }),
    bus.on("eclipse", (e) => {
      sfx.play(e.active ? "ult_start" : "ult_end", { volume: who(e.id), jitter: 0 });
    }),
    bus.on("arenaClear", () => {
      sfx.play("door_open");
    }),
    ...bindRunAudio(ctx, sfx),
    ...bindMusic(ctx, music),
  ];

  return {
    update(): void {
      // Dừng tiếng Loạn Vũ khi người chơi chuyển sang hành động khác.
      for (const [id, seq] of whirls) {
        const p = ctx.sim.getEntity(id);
        const still = !!p && p.kind === "player" && p.actionSeq === seq && p.moveId === "whirl";
        if (!still) {
          sfx.stopLoop(`whirl:${id}`);
          whirls.delete(id);
        }
      }
    },
    dispose(): void {
      for (const off of offs) off();
      for (const ev of unlockEvents) window.removeEventListener(ev, tryUnlock, true);
      document.removeEventListener("visibilitychange", onVisibility);
      whirls.clear();
      music.dispose();
      if (activeSfx === sfx) activeSfx = null;
      sfx.dispose();
    },
    unlock(): void {
      sfx.unlock();
    },
    setVolume(volume: number): void {
      sfx.setVolume(volume);
    },
    setMusicVolume(volume: number): void {
      music.setVolume(volume);
    },
  };
}
