// Texture sinh bằng canvas cho đấu trường: sàn đá lát có hoa văn, đá tường, quầng sáng.
// Lửa đuốc dùng texture GPT image của src/render/fx/fireKit.ts.
// Vẽ kiểu tay: mảng màu phẳng, viền sẫm, vệt sáng ở mép trên, không cần ảnh ngoài.
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { Scene } from "@babylonjs/core/scene";

export type Ctx = CanvasRenderingContext2D;

/** Ngẫu nhiên có hạt giống (chỉ để bố cục trang trí cố định giữa các lần mở). */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function mixHex(a: [number, number, number], b: [number, number, number], u: number, dv: number): string {
  const c = a.map((x, i) => Math.max(0, Math.min(255, Math.round(x + (b[i]! - x) * u + dv))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

export function makeTex(scene: Scene, name: string, w: number, h: number, draw: (g: Ctx) => void, alpha = false): DynamicTexture {
  const tex = new DynamicTexture(name, { width: w, height: h }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  const g = tex.getContext() as unknown as Ctx;
  draw(g);
  tex.hasAlpha = alpha;
  tex.update(true);
  tex.anisotropicFilteringLevel = 8;
  return tex;
}

const SLATE: [number, number, number] = [36, 44, 50];
const UMBER: [number, number, number] = [48, 40, 33];

/** Một viên đá: mảng màu, mép trên sáng, mép dưới tối, vài vết nứt và chấm. */
export function stone(g: Ctx, rnd: () => number, x: number, y: number, w: number, h: number, grout: number, a: [number, number, number] = SLATE, b: [number, number, number] = UMBER): void {
  const u = rnd();
  const dv = (rnd() - 0.5) * 14;
  g.fillStyle = mixHex(a, b, u * u, dv);
  const r = Math.min(w, h) * 0.12;
  const x0 = x + grout, y0 = y + grout, x1 = x + w - grout, y1 = y + h - grout;
  g.beginPath();
  g.moveTo(x0 + r, y0);
  g.lineTo(x1 - r * rnd(), y0);
  g.lineTo(x1, y0 + r);
  g.lineTo(x1, y1 - r * rnd());
  g.lineTo(x1 - r, y1);
  g.lineTo(x0 + r * rnd(), y1);
  g.lineTo(x0, y1 - r);
  g.lineTo(x0, y0 + r * rnd());
  g.closePath();
  g.fill();
  g.save();
  g.clip();
  // Mép sáng phía trên trái, mép tối phía dưới phải.
  g.strokeStyle = "rgba(150,170,175,0.10)";
  g.lineWidth = grout * 1.6;
  g.beginPath();
  g.moveTo(x0, y1);
  g.lineTo(x0, y0);
  g.lineTo(x1, y0);
  g.stroke();
  g.strokeStyle = "rgba(0,0,0,0.35)";
  g.beginPath();
  g.moveTo(x1, y0);
  g.lineTo(x1, y1);
  g.lineTo(x0, y1);
  g.stroke();
  // Mảng loang.
  for (let i = 0; i < 3; i++) {
    const cx = x0 + rnd() * (x1 - x0), cy = y0 + rnd() * (y1 - y0), rr = Math.min(w, h) * (0.2 + rnd() * 0.3);
    const grad = g.createRadialGradient(cx, cy, 0, cx, cy, rr);
    const dark = rnd() < 0.6;
    grad.addColorStop(0, dark ? "rgba(0,0,0,0.16)" : "rgba(120,130,120,0.07)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(cx - rr, cy - rr, rr * 2, rr * 2);
  }
  // Vết nứt.
  if (rnd() < 0.45) {
    g.strokeStyle = "rgba(5,7,9,0.7)";
    g.lineWidth = 1.5;
    let px = x0 + rnd() * (x1 - x0), py = y0 + rnd() * (y1 - y0);
    g.beginPath();
    g.moveTo(px, py);
    for (let i = 0; i < 5; i++) {
      px += (rnd() - 0.5) * w * 0.4;
      py += (rnd() - 0.5) * h * 0.4;
      g.lineTo(px, py);
    }
    g.stroke();
  }
  g.restore();
}

/** Vòng trận giữa sân: các vòng tròn khắc chìm, vạch phù văn, ánh đỏ trăng máu và bạc rất nhạt. */
export function sigil(g: Ctx, cx: number, cy: number, R: number, rnd: () => number): void {
  const ring = (r: number, width: number, color: string): void => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.stroke();
  };
  ring(R, 9, "rgba(4,6,8,0.75)");
  ring(R, 3, "rgba(200,60,60,0.2)");
  ring(R * 0.82, 5, "rgba(4,6,8,0.7)");
  ring(R * 0.82, 2, "rgba(200,190,200,0.1)");
  ring(R * 0.3, 6, "rgba(4,6,8,0.7)");
  ring(R * 0.3, 2, "rgba(200,60,60,0.18)");
  // Phù văn: các nét ngắn gãy khúc giữa hai vòng ngoài.
  g.lineWidth = 3;
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const r0 = R * 0.86, r1 = R * 0.96;
    const da = 0.04 * (rnd() - 0.5);
    g.strokeStyle = "rgba(4,6,8,0.75)";
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    g.lineTo(cx + Math.cos(a + da) * (r0 + r1) * 0.5, cy + Math.sin(a + da) * (r0 + r1) * 0.5);
    g.lineTo(cx + Math.cos(a - da) * r1, cy + Math.sin(a - da) * r1);
    g.stroke();
  }
  // Ngôi sao tám cánh khắc giữa hai vòng trong.
  g.strokeStyle = "rgba(4,6,8,0.6)";
  g.lineWidth = 4;
  g.beginPath();
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const r = i % 2 ? R * 0.34 : R * 0.8;
    const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.stroke();
}

/**
 * Sàn đá lát cho hình vuông cạnh size mét. Mỗi mét khoảng 64 điểm ảnh, tối đa 2048.
 */
export function createFloorTexture(scene: Scene, size: number): DynamicTexture {
  const px = Math.min(2048, Math.pow(2, Math.ceil(Math.log2(size * 56))));
  const m = px / size;
  const rnd = seeded(1337);
  return makeTex(scene, "arenaFloorTex", px, px, (g) => {
    g.fillStyle = "#0c0f12";
    g.fillRect(0, 0, px, px);
    const grout = Math.max(2, m * 0.05);
    for (let y = 0; y < size; ) {
      const h = 1.2 + rnd() * 0.8;
      for (let x = -rnd() * 1.5; x < size; ) {
        const w = 1.1 + rnd() * 1.4;
        stone(g, rnd, x * m, y * m, w * m, h * m, grout);
        x += w;
      }
      y += h;
    }
    // Rêu xanh rêu tối ở kẽ đá gần mép (rừng rễ đen).
    for (let i = 0; i < 140; i++) {
      const edge = rnd() < 0.7;
      let x = rnd() * px, y = rnd() * px;
      if (edge) {
        if (rnd() < 0.5) x = rnd() < 0.5 ? rnd() * px * 0.12 : px - rnd() * px * 0.12;
        else y = rnd() < 0.5 ? rnd() * px * 0.12 : px - rnd() * px * 0.12;
      }
      const r = m * (0.2 + rnd() * 0.6);
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, "rgba(46,84,40,0.2)");
      grad.addColorStop(1, "rgba(46,84,40,0)");
      g.fillStyle = grad;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    sigil(g, px / 2, px / 2, m * 5.5, rnd);
    // Phần tối dần về phía tường làm bằng màu đỉnh của lưới sàn (đi theo cỡ phòng), không vẽ ở đây.
  });
}

/**
 * Mặt nạ vệt dẫn đường (trắng, alpha): mép ngang mềm, mờ dần ở hai đầu. U là bề ngang, V là chiều dài.
 */
export function createPathMaskTexture(scene: Scene): DynamicTexture {
  const w = 64, h = 256;
  return makeTex(
    scene,
    "pathMaskTex",
    w,
    h,
    (g) => {
      g.clearRect(0, 0, w, h);
      const img = g.createImageData(w, h);
      for (let y = 0; y < h; y++) {
        const v = y / (h - 1);
        const ends = Math.min(1, v / 0.18) * Math.min(1, (1 - v) / 0.1);
        for (let x = 0; x < w; x++) {
          const u = Math.abs(x / (w - 1) - 0.5) * 2;
          const side = Math.max(0, 1 - u * u) * (0.35 + 0.65 * Math.max(0, 1 - u * 1.6));
          const a = Math.round(255 * side * ends * ends);
          const i = (y * w + x) * 4;
          img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
          img.data[i + 3] = a;
        }
      }
      g.putImageData(img, 0, 0);
    },
    true,
  );
}

/**
 * Dải chảy của vệt dẫn đường (lặp theo V): các mũi nhọn chỉ về phía cửa trên nền tối cùng tông. Có màu sẵn vì
 * texture phát sáng của StandardMaterial được cộng vào màu phát sáng chứ không nhân. rgb là màu cổng (0..1),
 * gọi drawPathFlow để vẽ lại khi đổi chủ đề.
 */
export function createPathFlowTexture(scene: Scene, rgb: [number, number, number] = [1, 0.16, 0.12]): DynamicTexture {
  const tex = makeTex(scene, "pathFlowTex", 64, 64, (g) => drawPathFlowInto(g, rgb));
  tex.wrapU = Texture.CLAMP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  return tex;
}

/** Vẽ lại dải chảy với màu mới. */
export function drawPathFlow(tex: DynamicTexture, rgb: [number, number, number]): void {
  drawPathFlowInto(tex.getContext() as unknown as Ctx, rgb);
  tex.update(true);
}

function drawPathFlowInto(g: Ctx, rgb: [number, number, number]): void {
  const w = 64, h = 64;
  const c = (k: number, a = 1): string => `rgba(${Math.round(Math.min(255, rgb[0] * 255 * k))},${Math.round(Math.min(255, rgb[1] * 255 * k))},${Math.round(Math.min(255, rgb[2] * 255 * k))},${a})`;
  g.shadowBlur = 0;
  g.fillStyle = c(0.27);
  g.fillRect(0, 0, w, h);
  // Mũi nhọn hướng về V tăng (phía cửa): hình chữ V ngược, mép mềm.
  const hi = (i: number): number => Math.round(Math.min(255, rgb[i]! * 255 * 0.78 + 56));
  g.strokeStyle = `rgb(${hi(0)},${hi(1)},${hi(2)})`;
  g.lineWidth = 6;
  g.lineCap = "round";
  g.lineJoin = "round";
  g.shadowColor = c(0.9, 0.9);
  g.shadowBlur = 8;
  g.beginPath();
  g.moveTo(w * 0.18, h * 0.7);
  g.lineTo(w * 0.5, h * 0.3);
  g.lineTo(w * 0.82, h * 0.7);
  g.stroke();
  g.shadowBlur = 0;
}

/** Đất tối ngoài tường, lát lặp. */
export function createOuterTexture(scene: Scene): DynamicTexture {
  const px = 512;
  const rnd = seeded(77);
  const tex = makeTex(scene, "arenaOuterTex", px, px, (g) => {
    g.fillStyle = "#1a1a15";
    g.fillRect(0, 0, px, px);
    for (let i = 0; i < 260; i++) {
      const x = rnd() * px, y = rnd() * px, r = 4 + rnd() * 30;
      g.fillStyle = rnd() < 0.5 ? "rgba(30,36,38,0.5)" : "rgba(8,8,6,0.5)";
      g.beginPath();
      g.ellipse(x, y, r, r * (0.5 + rnd() * 0.5), rnd() * 3, 0, Math.PI * 2);
      g.fill();
    }
  });
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  return tex;
}

/** Đá khối cho tường và cột: mảng xám lam, vạch mạch vữa ngang. */
export function createWallTexture(scene: Scene): DynamicTexture {
  const px = 256;
  const rnd = seeded(5);
  const tex = makeTex(scene, "arenaWallTex", px, px, (g) => {
    g.fillStyle = "#8a9299";
    g.fillRect(0, 0, px, px);
    for (let i = 0; i < 90; i++) {
      const x = rnd() * px, y = rnd() * px, r = 6 + rnd() * 26;
      g.fillStyle = rnd() < 0.5 ? "rgba(0,0,0,0.13)" : "rgba(160,170,170,0.06)";
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = "rgba(0,0,0,0.45)";
    g.lineWidth = 3;
    for (let y = 0; y <= px; y += px / 4) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(px, y);
      g.stroke();
    }
  });
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  return tex;
}

/** Quầng sáng tròn mềm (trắng, alpha giảm dần ra mép). */
export function createGlowTexture(scene: Scene): DynamicTexture {
  const s = 128;
  return makeTex(
    scene,
    "glowTex",
    s,
    s,
    (g) => {
      g.clearRect(0, 0, s, s);
      const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      grad.addColorStop(0, "rgba(255,255,255,0.9)");
      grad.addColorStop(0.35, "rgba(255,255,255,0.35)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grad;
      g.fillRect(0, 0, s, s);
    },
    true,
  );
}
