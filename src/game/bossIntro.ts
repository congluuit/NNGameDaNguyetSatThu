/**
 * Màn giới thiệu boss: boss vừa xuất hiện thì camera lướt từ nhân vật sang boss, sà thấp và đẩy dần vào trong
 * lúc boss gầm (rung nhẹ, cut-in tên boss của runHud chạy cùng lúc), rồi lướt về nhân vật. Trong lúc đó điều
 * khiển của người chơi tại máy bị khóa. Sim giữ boss đứng yên, bất tử suốt COMBAT.bossSpawnSec nên không ai bị
 * đánh lén trong lúc camera đi vắng, và máy nào trong phòng co-op cũng diễn như nhau.
 * Chỉ là trình bày: nghe sự kiện spawn, đọc World, đặt khung điện ảnh của CameraRig. Không ghi vào sim.
 */
import { ENEMIES } from "../data/enemies";
import type { EnemyStats } from "../data/enemies";
import type { Renderer } from "../render/renderer";
import type { EntityId } from "../sim/core/entity";
import type { SimEventBus } from "../sim/core/events";
import type { World } from "../sim/core/world";

/** Nhịp màn giới thiệu (giây). Tổng ba đoạn nên bằng COMBAT.bossSpawnSec. */
export const BOSS_INTRO = {
  panInSec: 0.6,
  holdSec: 1.45,
  panOutSec: 0.55,
  /** Khóa điều khiển tới khi camera đã về gần nhân vật. */
  lockSec: 2.35,
  /** Cut-in tên boss hiện khi camera vừa tới nơi. */
  cutInDelaySec: 0.45,
  /** Gầm: rung camera lúc này (tính từ đầu màn). */
  roarAtSec: 0.75,
  roarTrauma: 0.55,
  /** Khung camera: khoảng cách gốc (cộng theo bán kính boss), đẩy vào thêm trong lúc giữ, góc dọc, lệch ngang. */
  distanceBase: 7.6,
  distancePerRadius: 2.1,
  pushIn: 1.2,
  pitchDeg: 20,
  yawOffset: 0.32,
  /** Điểm nhìn cao theo bán kính boss (boss to thì nhìn cao hơn). */
  heightBase: 1.1,
  heightPerRadius: 0.75,
};

function smooth(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

export class BossIntro {
  private t = -1;
  private bossId: EntityId = 0;
  private lastX = 0;
  private lastZ = 0;
  private radius = 1;
  private roared = false;
  private readonly offs: Array<() => void>;
  private readonly renderer: Renderer;

  constructor(bus: SimEventBus, world: World, renderer: Renderer) {
    this.renderer = renderer;
    this.offs = [
      bus.on("spawn", (e) => {
        if (e.kind !== "enemy") return;
        const ent = world.getEntity(e.id);
        if (!ent || ent.kind !== "enemy" || (ENEMIES as Record<string, EnemyStats>)[ent.archetype]?.ai !== "boss") return;
        this.start(e.id, ent.x, ent.z, ent.radius);
      }),
      bus.on("roomEnter", () => this.stop()),
      bus.on("runStart", () => this.stop()),
      bus.on("runEnd", () => this.stop()),
    ];
  }

  /** Đang khóa điều khiển của người chơi tại máy. */
  get lockInput(): boolean {
    return this.t >= 0 && this.t < BOSS_INTRO.lockSec;
  }

  private start(id: EntityId, x: number, z: number, radius: number): void {
    this.bossId = id;
    this.lastX = x;
    this.lastZ = z;
    this.radius = radius;
    this.roared = false;
    this.t = 0;
  }

  stop(): void {
    if (this.t < 0) return;
    this.t = -1;
    this.renderer.cameraRig.setCinematic(null, 0);
  }

  /** Gọi mỗi khung trước khi vẽ. */
  update(dtSeconds: number): void {
    if (this.t < 0) return;
    this.t += Math.max(0, Math.min(dtSeconds, 0.1));
    const c = BOSS_INTRO;
    const t = this.t;
    const total = c.panInSec + c.holdSec + c.panOutSec;
    if (t >= total) {
      this.stop();
      return;
    }
    const pos = this.renderer.getDisplayPosition(this.bossId);
    if (pos) {
      this.lastX = pos.x;
      this.lastZ = pos.z;
    }
    let w: number;
    if (t < c.panInSec) w = smooth(t / c.panInSec);
    else if (t < c.panInSec + c.holdSec) w = 1;
    else w = 1 - smooth((t - c.panInSec - c.holdSec) / c.panOutSec);
    const push = smooth((t - c.panInSec * 0.5) / (c.panInSec * 0.5 + c.holdSec)) * c.pushIn;
    this.renderer.cameraRig.setCinematic(
      {
        x: this.lastX,
        z: this.lastZ,
        height: c.heightBase + this.radius * c.heightPerRadius,
        distance: c.distanceBase + this.radius * c.distancePerRadius - push,
        pitchDeg: c.pitchDeg,
        yawOffset: c.yawOffset,
      },
      w,
    );
    if (!this.roared && t >= c.roarAtSec) {
      this.roared = true;
      this.renderer.addTrauma(c.roarTrauma);
    }
  }

  dispose(): void {
    for (const off of this.offs) off();
    this.offs.length = 0;
    this.stop();
  }
}
