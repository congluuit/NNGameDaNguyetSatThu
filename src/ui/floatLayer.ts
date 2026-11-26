import type { PresentationContext } from "../game/context";
import type { EntityId } from "../sim/core/entity";
import type { SimEventOf } from "../sim/core/events";
import { HAND_FONT } from "./fonts";

/**
 * Lớp canvas 2D phủ trên cảnh: số sát thương, thanh máu nhỏ trên đầu quái, và thanh máu dưới chân
 * nhân vật của người chơi tại máy. Một canvas nhẹ hơn nhiều so với hàng chục phần tử DOM nhảy mỗi khung.
 */

const MAX_NUMBERS = 40;
const MERGE_SEC = 0.25;
const LIFE_SEC = 0.9;
const POP_SEC = 0.14;
/**
 * Thanh máu dưới chân nhân vật: mắt người chơi luôn ở nhân vật, thanh máu góc trái thì xa. Chỉ hiện khi
 * cần (vừa mất hoặc hồi máu, hoặc máu thấp), đầy máu thì ẩn để sân thoáng.
 */
const HERO_BAR_SHOW_SEC = 2.4;
const HERO_BAR_FADE_SEC = 0.35;
const HERO_LOW_FRAC = 0.3;
/** Độ cao (mét) đặt số sát thương so với điểm trúng trên sàn. */
const NUMBER_Y = 1.5;

/** Chiều cao đầu quái theo loại, chỉ để đặt thanh máu. Tham số trình bày, không phải chỉ số chơi. */
const ENEMY_HEAD_Y: Readonly<Record<string, number>> = {
  swarm: 1.5,
  shooter: 1.8,
  charger: 2.0,
  elite: 2.7,
  dummy: 2.1,
};

type NumKind = "normal" | "crit" | "hurt";

interface FloatNumber {
  active: boolean;
  targetId: EntityId;
  kind: NumKind;
  value: number;
  x: number;
  z: number;
  jitter: number;
  age: number;
  /** Thời điểm (giây, theo đồng hồ lớp) gộp lần cuối. */
  mergedAt: number;
  popAge: number;
  seq: number;
}

interface BarState {
  lag: number;
  seen: number;
}

export class FloatLayer {
  readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly ctx: PresentationContext;
  private readonly pool: FloatNumber[] = [];
  private readonly bars = new Map<EntityId, BarState>();
  private readonly tmp = { x: 0, y: 0 };
  private readonly resizeObs: ResizeObserver;
  private readonly offHit: () => void;
  private dpr = 1;
  private cssW = 0;
  private cssH = 0;
  private time = 0;
  private seq = 0;
  private frame = 0;
  /** Canvas đang trống thì khỏi xóa lại. */
  private dirty = true;
  private heroHp = -1;
  private heroLag = 1;
  /** Thời gian còn hiện thanh máu dưới chân (giây). */
  private heroShow = 0;

  constructor(ctx: PresentationContext, parent: HTMLElement) {
    this.ctx = ctx;
    this.canvas = document.createElement("canvas");
    this.canvas.className = "nst-float";
    parent.appendChild(this.canvas);
    const g = this.canvas.getContext("2d");
    if (!g) throw new Error("Không tạo được canvas 2D cho HUD");
    this.g = g;
    for (let i = 0; i < MAX_NUMBERS; i++) {
      this.pool.push({
        active: false, targetId: -1, kind: "normal", value: 0, x: 0, z: 0,
        jitter: 0, age: 0, mergedAt: 0, popAge: 0, seq: 0,
      });
    }
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(this.canvas);
    this.resize();
    this.offHit = ctx.bus.on("hit", (e) => this.onHit(e));
  }

  dispose(): void {
    this.offHit();
    this.resizeObs.disconnect();
    this.canvas.remove();
  }

  /** Thêm một số sát thương (cũng dùng được từ trang thử). */
  addNumber(targetId: EntityId, value: number, kind: NumKind, x: number, z: number): void {
    if (value <= 0) return;
    // Gộp vào số còn mới của cùng mục tiêu.
    for (const n of this.pool) {
      if (!n.active || n.targetId !== targetId || (n.kind === "hurt") !== (kind === "hurt")) continue;
      if (this.time - n.mergedAt > MERGE_SEC) continue;
      n.value += value;
      if (kind === "crit") n.kind = "crit";
      n.mergedAt = this.time;
      n.popAge = 0;
      n.age = Math.min(n.age, 0.12);
      return;
    }
    let slot = this.pool.find((n) => !n.active);
    if (!slot) {
      // Hết chỗ: tái dùng số cũ nhất.
      slot = this.pool[0]!;
      for (const n of this.pool) if (n.seq < slot.seq) slot = n;
    }
    slot.active = true;
    slot.targetId = targetId;
    slot.kind = kind;
    slot.value = value;
    slot.x = x;
    slot.z = z;
    slot.jitter = (Math.random() - 0.5) * 34;
    slot.age = 0;
    slot.popAge = 0;
    slot.mergedAt = this.time;
    slot.seq = ++this.seq;
  }

  update(dt: number): void {
    this.time += dt;
    this.frame++;
    const g = this.g;
    if (this.dirty) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.dirty = false;
    }
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const drewBars = this.drawBars(dt);
    const drewHero = this.drawHeroBar(dt);
    const drewNums = this.drawNumbers(dt);
    this.dirty = drewBars || drewHero || drewNums;
  }

  private onHit(e: SimEventOf<"hit">): void {
    if (e.damage <= 0) return;
    const me = this.ctx.sim.getPlayerEntity(this.ctx.localPlayer);
    const target = this.ctx.sim.getEntity(e.targetId);
    const isPlayer = (me !== undefined && e.targetId === me.id) || target?.kind === "player";
    this.addNumber(e.targetId, Math.round(e.damage), isPlayer ? "hurt" : e.crit ? "crit" : "normal", e.x, e.z);
  }

  private resize(): void {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.cssW = r.width;
    this.cssH = r.height;
    this.canvas.width = Math.max(1, Math.round(r.width * this.dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * this.dpr));
    this.dirty = true;
  }

  private drawNumbers(dt: number): boolean {
    const g = this.g;
    const p = this.tmp;
    let drew = false;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineJoin = "round";
    // Vẽ số cũ trước để số mới đè lên trên.
    const order = this.pool.filter((n) => n.active).sort((a, b) => a.seq - b.seq);
    for (const n of order) {
      n.age += dt;
      n.popAge += dt;
      if (n.age >= LIFE_SEC) {
        n.active = false;
        continue;
      }
      if (!this.ctx.view.worldToScreen(n.x, NUMBER_Y, n.z, p)) continue;
      const t = n.age / LIFE_SEC;
      // Nảy: phóng to rồi co về, sau đó trôi lên và mờ dần.
      const pop = n.popAge < POP_SEC ? 1 + 0.7 * (1 - n.popAge / POP_SEC) : 1;
      const rise = 46 * (1 - (1 - t) * (1 - t));
      const alpha = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
      const base = n.kind === "crit" ? 34 : n.kind === "hurt" ? 28 : 24;
      const size = base * pop;
      const x = p.x + n.jitter;
      const y = p.y - rise - (n.kind === "crit" ? 10 : 0);
      if (x < -60 || y < -60 || x > this.cssW + 60 || y > this.cssH + 60) continue;
      g.globalAlpha = alpha;
      g.font = `800 ${size.toFixed(1)}px ${HAND_FONT}`;
      const text = String(n.value);
      g.lineWidth = Math.max(3, size * 0.24);
      g.strokeStyle = "#000";
      g.strokeText(text, x, y);
      g.fillStyle = n.kind === "crit" ? "#ff9a2e" : n.kind === "hurt" ? "#ff3b46" : "#ffffff";
      g.fillText(text, x, y);
      drew = true;
    }
    g.globalAlpha = 1;
    return drew;
  }

  private drawHeroBar(dt: number): boolean {
    const me = this.ctx.sim.getPlayerEntity(this.ctx.localPlayer);
    if (!me || me.hp <= 0) {
      this.heroHp = -1;
      this.heroShow = 0;
      return false;
    }
    const frac = Math.max(0, Math.min(1, me.hp / Math.max(1, me.maxHp)));
    if (this.heroHp >= 0 && me.hp !== this.heroHp) this.heroShow = HERO_BAR_SHOW_SEC;
    if (this.heroHp < 0) this.heroLag = frac;
    this.heroHp = me.hp;
    this.heroLag = this.heroLag > frac ? Math.max(frac, this.heroLag - dt * 0.8) : frac;
    const low = frac <= HERO_LOW_FRAC;
    if (this.heroShow > 0) this.heroShow = Math.max(0, this.heroShow - dt);
    if (!low && this.heroShow <= 0) return false;
    const pos = this.ctx.view.getDisplayPosition(me.id);
    const p = this.tmp;
    if (!pos || !this.ctx.view.worldToScreen(pos.x, 0, pos.z, p)) return false;

    const g = this.g;
    const w = 54;
    const h = 5;
    const x = Math.round(p.x - w / 2);
    const y = Math.round(p.y + 14);
    // Máu thấp: thanh đập theo nhịp tim cùng viền đỏ mép màn.
    const fade = low ? 1 : Math.min(1, this.heroShow / HERO_BAR_FADE_SEC);
    const beat = low ? 0.7 + 0.3 * Math.abs(Math.sin(this.time * 5.7)) : 1;
    g.globalAlpha = fade;
    g.fillStyle = "rgba(5,6,10,0.85)";
    g.fillRect(x - 1, y - 1, w + 2, h + 2);
    g.fillStyle = "#f2d7c8";
    g.fillRect(x, y, w * this.heroLag, h);
    g.globalAlpha = fade * beat;
    g.fillStyle = low ? "#ff4d5e" : "#e0384a";
    g.fillRect(x, y, w * frac, h);
    g.globalAlpha = 1;
    return true;
  }

  private drawBars(dt: number): boolean {
    const g = this.g;
    const p = this.tmp;
    const view = this.ctx.view;
    let drew = false;
    for (const e of this.ctx.sim.entities()) {
      if (e.kind !== "enemy" || e.hp <= 0) continue;
      const elite = e.archetype === "elite" || e.maxArmor > 0;
      if (!elite && e.hp >= e.maxHp) continue;
      const pos = view.getDisplayPosition(e.id);
      if (!pos) continue;
      if (!view.worldToScreen(pos.x, ENEMY_HEAD_Y[e.archetype] ?? 2, pos.z, p)) continue;
      const frac = Math.max(0, Math.min(1, e.hp / Math.max(1, e.maxHp)));
      let st = this.bars.get(e.id);
      if (!st) {
        st = { lag: frac, seen: this.frame };
        this.bars.set(e.id, st);
      }
      st.seen = this.frame;
      // Vệt trễ: tụt từ từ về máu thật.
      st.lag = st.lag > frac ? Math.max(frac, st.lag - dt * 0.9) : frac;

      const w = elite ? 76 : 46;
      const h = elite ? 6 : 5;
      const x = Math.round(p.x - w / 2);
      const y = Math.round(p.y - 10);
      g.fillStyle = "rgba(5,6,10,0.85)";
      g.fillRect(x - 1, y - 1, w + 2, h + 2);
      g.fillStyle = "#f2d7c8";
      g.fillRect(x, y, w * st.lag, h);
      g.fillStyle = elite ? "#e0384a" : "#c41b31";
      g.fillRect(x, y, w * frac, h);
      if (elite && e.maxArmor > 0) {
        const af = Math.max(0, Math.min(1, e.armor / e.maxArmor));
        g.fillStyle = "rgba(5,6,10,0.85)";
        g.fillRect(x - 1, y - 6, w + 2, 5);
        g.fillStyle = af > 0 ? "#c9ccd3" : "#4a4d57";
        g.fillRect(x, y - 5, w * af, 3);
      }
      if (e.markTicks > 0) {
        // Dấu ấn: hình thoi đỏ cạnh thanh máu.
        g.fillStyle = "#ff3b46";
        g.beginPath();
        g.moveTo(x - 8, y + h / 2 - 4);
        g.lineTo(x - 4, y + h / 2);
        g.lineTo(x - 8, y + h / 2 + 4);
        g.lineTo(x - 12, y + h / 2);
        g.closePath();
        g.fill();
      }
      drew = true;
    }
    if (this.frame % 60 === 0) {
      for (const [id, st] of this.bars) if (this.frame - st.seen > 60) this.bars.delete(id);
    }
    return drew;
  }
}
