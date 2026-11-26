// Suy ra animation của người chơi từ trạng thái sim mỗi khung. Đòn đánh, lướt, skill đồng bộ theo
// thời gian sim: thời điểm trong clip = actionTick / 60 * clipSpeed * actionSpeed (cộng phần nội suy),
// nên hình luôn khớp cửa sổ trúng của sim (sim cũng chia thời gian đòn cho actionSpeed, Huyết Nguyệt
// Thực làm đòn thường nhanh hơn) và tự đứng lại khi dừng hình (actionTick không tăng lúc hitstopTicks > 0).
import { MOVES, type MoveDef } from "../../data/moves";
import type { PlayerEntity } from "../../sim/core/entity";
import { SIM_HZ } from "../../sim/core/constants";
import type { BakedClip, ClipLibrary } from "../anim/bakedClip";
import type { PoseMixer } from "../anim/poseMixer";

/** Tham số trình bày của bộ điều khiển (không phải chỉ số chơi). */
export const HERO_ANIM = {
  /** Thời gian trộn giữa đứng và chạy, giây. */
  locomotionFade: 0.12,
  /** Trộn giữa thế nghỉ và thế thủ khi đứng yên (ở trại lửa khoe vũ khí vừa đổi). */
  stanceFade: 0.4,
  /** Ở trại lửa, đổi hoặc nâng vũ khí thì đứng thế thủ chừng này giây để thấy lưỡi rồi mới về thế nghỉ. */
  showGuardSec: 3,
  /** Thời gian trộn vào đòn, giây. Ngắn để đòn phản hồi tức thì. */
  actionFade: 0.05,
  /** Trộn từ đòn về đứng hoặc chạy. */
  recoverFade: 0.14,
  hurtFade: 0.05,
  deadFade: 0.08,
  /** Ngưỡng tốc độ (m/s) để coi là đang chạy, có trễ để không chập chờn. */
  runOn: 0.6,
  runOff: 0.3,
  /** Tốc độ chạy (m/s) ứng với clip run phát ở tốc độ gốc. Đổi nếu chân trượt trên sàn. */
  runClipSpeed: 6,
  idleClip: "idle_combat",
  runClip: "run",
  hurtClip: "Hit_Reaction",
  deadClip: "Dead",
  hurtRate: 1.4,
};

/** Thế đứng khi không làm gì: thế thủ trong trận, thế nghỉ ở trại lửa. Renderer đổi khi vào, rời trại. */
let restStance = false;
export function setHeroRestStance(on: boolean): void {
  restStance = on;
}

type Mode = "idle" | "run" | "action" | "hurt" | "dead";

export class HeroAnimator {
  private readonly mixer: PoseMixer;
  private readonly clips: ClipLibrary;
  private mode: Mode | null = null;
  private clip: BakedClip | null = null;
  private seq = -1;
  private locoTime = 0;
  /** Sim không tăng actionTick khi đã chết, nên clip chết tự đếm thời gian. */
  private deadTime = 0;
  /** Giây còn lại đứng thế thủ dù đang ở trại lửa (showGuard). */
  private guardLeft = 0;

  constructor(mixer: PoseMixer, clips: ClipLibrary) {
    this.mixer = mixer;
    this.clips = clips;
  }

  update(p: PlayerEntity, alpha: number, dt: number): void {
    const frozen = p.hitstopTicks > 0;
    const fdt = frozen ? 0 : dt;
    // Vị trí hiển thị trễ một tick (nội suy prev -> hiện tại), thời gian đòn cũng vậy cho khớp.
    const tickTime = Math.max(0, p.actionTick - 1 + (frozen ? 1 : alpha)) / SIM_HZ;

    if (p.action === "dead") {
      if (this.mode !== "dead") this.deadTime = 0;
      if (this.enter("dead", this.clips.get(HERO_ANIM.deadClip), p.actionSeq, HERO_ANIM.deadFade)) {
        this.deadTime += fdt;
        this.play(this.deadTime, false, fdt);
        return;
      }
    }
    if (p.action === "hurt") {
      if (this.enter("hurt", this.clips.get(HERO_ANIM.hurtClip), p.actionSeq, HERO_ANIM.hurtFade)) {
        this.play(tickTime * HERO_ANIM.hurtRate, false, fdt);
        return;
      }
    }
    if (p.action === "attack" || p.action === "dash" || p.action === "skill") {
      const move = (MOVES as Record<string, MoveDef | undefined>)[p.moveId];
      const clip = move ? this.clips.get(move.clip) : undefined;
      if (move && clip) {
        this.enter("action", clip, p.actionSeq, HERO_ANIM.actionFade);
        const rate = move.clipSpeed * (p.actionSpeed > 0 ? p.actionSpeed : 1);
        this.play(tickTime * rate, !!move.clipLoop, fdt);
        return;
      }
    }
    this.locomotion(p, fdt);
  }

  /** Ở trại lửa: đứng thế thủ thêm vài giây (khoe lưỡi liềm vừa đổi hoặc vừa nâng) rồi về thế nghỉ. */
  showGuard(seconds = HERO_ANIM.showGuardSec): void {
    this.guardLeft = Math.max(this.guardLeft, seconds);
  }

  private locomotion(p: PlayerEntity, dt: number): void {
    const speed = Math.hypot(p.vx, p.vz);
    const wasRun = this.mode === "run";
    const run = speed > (wasRun ? HERO_ANIM.runOff : HERO_ANIM.runOn);
    if (this.guardLeft > 0) this.guardLeft -= dt;
    const idleName = restStance && this.guardLeft <= 0 ? "idle_rest" : HERO_ANIM.idleClip;
    const clip = this.clips.get(run ? HERO_ANIM.runClip : idleName) ?? this.clips.get(HERO_ANIM.idleClip);
    if (!clip) return;
    const stanceSwap = !run && this.mode === "idle" && this.clip !== clip;
    const fade = this.mode === "action" || this.mode === "hurt" ? HERO_ANIM.recoverFade : stanceSwap ? HERO_ANIM.stanceFade : HERO_ANIM.locomotionFade;
    if (this.mode !== (run ? "run" : "idle") || (!run && this.clip !== clip)) {
      // Vào chạy từ đứng yên thì bắt đầu clip chạy từ đầu (bước chân đầu tiên).
      if (run) this.locoTime = 0;
      this.mode = run ? "run" : "idle";
      this.clip = clip;
      this.seq = -1;
      this.mixer.transition(fade);
    }
    const rate = run ? Math.min(1.5, Math.max(0.6, speed / HERO_ANIM.runClipSpeed)) : 1;
    this.locoTime += dt * rate;
    this.mixer.evaluate(clip, this.locoTime, true, dt);
  }

  private enter(mode: Mode, clip: BakedClip | undefined, seq: number, fade: number): boolean {
    if (!clip) return false;
    if (this.mode === mode && this.seq === seq && this.clip === clip) return true;
    this.mode = mode;
    this.seq = seq;
    this.clip = clip;
    this.mixer.transition(fade);
    return true;
  }

  private play(time: number, loop: boolean, dt: number): void {
    if (!this.clip) return;
    this.mixer.evaluate(this.clip, time, loop, dt);
  }
}
