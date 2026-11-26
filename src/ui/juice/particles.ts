/**
 * Hạt 2D vẽ trên một canvas phủ toàn màn (nằm trong lớp juice, không bắt chạm). Dùng cho tia lửa khi nâng
 * cấp, bụi sáng khi lật thẻ hiếm, giọt mực khi đóng dấu, vòng sóng khi bùng. Chỉ chạy requestAnimationFrame
 * khi còn hạt sống, hết hạt thì dừng và xóa canvas.
 *
 * Hạt sáng vẽ cộng màu ("lighter") bằng ảnh tròn mờ dựng sẵn theo màu (không dùng shadowBlur cho nhẹ),
 * hạt mực vẽ thường để ra màu tối đè lên nền.
 */
import { centerOf, juiceLayer, reducedMotion } from "./motion";

export type ParticleKind = "spark" | "dot" | "star" | "shard" | "ink";

interface P {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  rot: number;
  vr: number;
  drag: number;
  grav: number;
}

interface Ring {
  x: number;
  y: number;
  r0: number;
  r1: number;
  life: number;
  max: number;
  width: number;
  color: string;
}

/** Giới hạn số hạt sống cùng lúc (giữ nút nâng cấp liên tục không làm đầy máy yếu). */
const MAX_PARTICLES = 700;

let canvas: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let dpr = 1;
let raf = 0;
let last = 0;
const parts: P[] = [];
const rings: Ring[] = [];
const glowCache = new Map<string, HTMLCanvasElement>();

function ensureCanvas(): CanvasRenderingContext2D | null {
  if (canvas && canvas.isConnected && ctx) {
    fit();
    return ctx;
  }
  canvas = document.createElement("canvas");
  canvas.className = "nst-juice-canvas";
  juiceLayer().appendChild(canvas);
  ctx = canvas.getContext("2d");
  fit();
  return ctx;
}

function fit(): void {
  if (!canvas) return;
  dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(window.innerWidth * dpr);
  const h = Math.round(window.innerHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}

/** Ảnh tròn mờ một màu (dựng một lần cho mỗi màu), vẽ phóng to thu nhỏ thay cho shadowBlur. */
function glow(color: string): HTMLCanvasElement {
  let g = glowCache.get(color);
  if (g) return g;
  g = document.createElement("canvas");
  g.width = g.height = 64;
  const c = g.getContext("2d");
  if (c) {
    const grd = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "#ffffff");
    grd.addColorStop(0.18, color);
    grd.addColorStop(0.45, `${color}66`);
    grd.addColorStop(1, `${color}00`);
    c.fillStyle = grd;
    c.fillRect(0, 0, 64, 64);
  }
  glowCache.set(color, g);
  return g;
}

function rand(a: number, b: number): number {
  return a + Math.random() * (b - a);
}

export interface BurstOpts {
  colors: string[];
  count?: number;
  /** Tốc độ px/giây [min, max]. */
  speed?: [number, number];
  /** Tuổi thọ giây [min, max]. */
  life?: [number, number];
  /** Cỡ px [min, max]. */
  size?: [number, number];
  kinds?: ParticleKind[];
  /** Hướng giữa (độ, 0 là sang phải, -90 là lên trên) và độ xòe (độ). 360 là tỏa tròn. */
  angle?: number;
  spread?: number;
  /** Gia tốc rơi px/giây². */
  gravity?: number;
  /** Lực cản (1/giây). */
  drag?: number;
  /** Bán kính vùng sinh (hạt sinh trên vòng tròn này, bay ra ngoài). */
  radius?: number;
}

/** Bắn một chùm hạt tại tọa độ màn (px CSS). */
export function burst(x: number, y: number, o: BurstOpts): void {
  if (reducedMotion() || !ensureCanvas()) return;
  const count = Math.min(o.count ?? 24, MAX_PARTICLES - parts.length);
  const kinds = o.kinds ?? ["spark", "dot"];
  const [s0, s1] = o.speed ?? [140, 420];
  const [l0, l1] = o.life ?? [0.4, 0.9];
  const [z0, z1] = o.size ?? [2, 5];
  const spread = ((o.spread ?? 360) * Math.PI) / 180;
  const base = ((o.angle ?? -90) * Math.PI) / 180;
  const r = o.radius ?? 0;
  for (let i = 0; i < count; i++) {
    const a = spread >= Math.PI * 2 ? Math.random() * Math.PI * 2 : base + (Math.random() - 0.5) * spread;
    const sp = rand(s0, s1);
    const kind = kinds[Math.floor(Math.random() * kinds.length)] ?? "dot";
    const max = rand(l0, l1);
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    parts.push({
      kind,
      x: x + ca * r,
      y: y + sa * r,
      vx: ca * sp,
      vy: sa * sp,
      life: max,
      max,
      size: rand(z0, z1),
      color: o.colors[Math.floor(Math.random() * o.colors.length)] ?? "#fff",
      rot: Math.random() * Math.PI * 2,
      vr: rand(-8, 8),
      drag: o.drag ?? 2.4,
      grav: o.gravity ?? 0,
    });
  }
  start();
}

export interface RingOpts {
  color: string;
  /** Bán kính đầu và cuối (px). */
  from?: number;
  to?: number;
  ms?: number;
  width?: number;
}

/** Vòng sóng nở ra rồi tan. */
export function ring(x: number, y: number, o: RingOpts): void {
  if (reducedMotion() || !ensureCanvas()) return;
  const max = (o.ms ?? 450) / 1000;
  rings.push({ x, y, r0: o.from ?? 6, r1: o.to ?? 70, life: max, max, width: o.width ?? 3, color: o.color });
  start();
}

/** Bắn chùm hạt tại tâm phần tử. */
export function burstAt(el: Element, o: BurstOpts): void {
  const c = centerOf(el);
  if (c) burst(c.x, c.y, o);
}

export function ringAt(el: Element, o: RingOpts): void {
  const c = centerOf(el);
  if (c) ring(c.x, c.y, o);
}

function start(): void {
  if (raf) return;
  last = performance.now();
  raf = requestAnimationFrame(frame);
}

function frame(now: number): void {
  const c = ctx;
  if (!c || !canvas) {
    raf = 0;
    return;
  }
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, canvas.width, canvas.height);
  c.setTransform(dpr, 0, 0, dpr, 0, 0);

  for (let i = rings.length - 1; i >= 0; i--) {
    const g = rings[i]!;
    g.life -= dt;
    if (g.life <= 0) {
      rings.splice(i, 1);
      continue;
    }
    const k = 1 - g.life / g.max;
    const e = 1 - (1 - k) ** 3;
    c.globalCompositeOperation = "lighter";
    c.globalAlpha = (1 - k) * 0.9;
    c.strokeStyle = g.color;
    c.lineWidth = g.width * (1 - k * 0.7);
    c.beginPath();
    c.arc(g.x, g.y, g.r0 + (g.r1 - g.r0) * e, 0, Math.PI * 2);
    c.stroke();
  }

  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]!;
    p.life -= dt;
    if (p.life <= 0) {
      parts.splice(i, 1);
      continue;
    }
    const damp = Math.exp(-p.drag * dt);
    p.vx *= damp;
    p.vy = p.vy * damp + p.grav * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.vr * dt;
    const k = p.life / p.max;
    draw(c, p, k);
  }
  c.globalAlpha = 1;
  c.globalCompositeOperation = "source-over";

  if (parts.length === 0 && rings.length === 0) {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, canvas.width, canvas.height);
    raf = 0;
    return;
  }
  raf = requestAnimationFrame(frame);
}

function draw(c: CanvasRenderingContext2D, p: P, k: number): void {
  switch (p.kind) {
    case "spark": {
      // Vệt sáng dài theo vận tốc, ngắn dần khi chậm lại.
      c.globalCompositeOperation = "lighter";
      c.globalAlpha = Math.min(1, k * 1.6);
      c.strokeStyle = p.color;
      c.lineWidth = p.size * 0.55;
      c.lineCap = "round";
      const tail = 0.045;
      c.beginPath();
      c.moveTo(p.x, p.y);
      c.lineTo(p.x - p.vx * tail, p.y - p.vy * tail);
      c.stroke();
      break;
    }
    case "dot": {
      c.globalCompositeOperation = "lighter";
      c.globalAlpha = k;
      const s = p.size * 4 * (0.6 + 0.4 * k);
      c.drawImage(glow(p.color), p.x - s / 2, p.y - s / 2, s, s);
      break;
    }
    case "star": {
      // Sao bốn cánh nhấp nháy.
      c.globalCompositeOperation = "lighter";
      const tw = 0.6 + 0.4 * Math.sin(p.rot * 3);
      c.globalAlpha = k * tw;
      const s = p.size * (0.7 + 0.6 * k);
      c.fillStyle = p.color;
      c.save();
      c.translate(p.x, p.y);
      c.rotate(p.rot * 0.15);
      c.beginPath();
      c.moveTo(0, -s * 2);
      c.quadraticCurveTo(s * 0.18, -s * 0.18, s * 2, 0);
      c.quadraticCurveTo(s * 0.18, s * 0.18, 0, s * 2);
      c.quadraticCurveTo(-s * 0.18, s * 0.18, -s * 2, 0);
      c.quadraticCurveTo(-s * 0.18, -s * 0.18, 0, -s * 2);
      c.fill();
      c.restore();
      const g = s * 3;
      c.drawImage(glow(p.color), p.x - g / 2, p.y - g / 2, g, g);
      break;
    }
    case "shard": {
      // Mảnh vụn tam giác xoay, sáng.
      c.globalCompositeOperation = "lighter";
      c.globalAlpha = Math.min(1, k * 1.4);
      c.fillStyle = p.color;
      c.save();
      c.translate(p.x, p.y);
      c.rotate(p.rot);
      const s = p.size;
      c.beginPath();
      c.moveTo(0, -s * 1.4);
      c.lineTo(s * 0.7, s * 0.8);
      c.lineTo(-s * 0.6, s * 0.5);
      c.closePath();
      c.fill();
      c.restore();
      break;
    }
    case "ink": {
      // Giọt mực: tròn méo, màu tối, vẽ thường.
      c.globalCompositeOperation = "source-over";
      c.globalAlpha = Math.min(1, k * 2);
      c.fillStyle = p.color;
      const s = p.size * (0.5 + 0.5 * k);
      const sp = Math.min(2.2, 1 + Math.hypot(p.vx, p.vy) / 500);
      c.save();
      c.translate(p.x, p.y);
      c.rotate(Math.atan2(p.vy, p.vx));
      c.beginPath();
      c.ellipse(0, 0, s * sp, s, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
      break;
    }
  }
}

/** Hủy mọi hạt đang bay (khi đổi màn đột ngột). */
export function clearParticles(): void {
  parts.length = 0;
  rings.length = 0;
}
