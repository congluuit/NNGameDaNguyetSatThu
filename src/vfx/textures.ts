import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { Scene } from "@babylonjs/core/scene";

/*
 * Texture xám cho VFX. Mọi texture là canvas trắng trên đen: vẽ sẵn bằng code để dùng ngay,
 * rồi khi ảnh vẽ tay (public/assets/vfx, do GPT image tạo) nạp xong thì vẽ đè lên ô tương ứng.
 * Thiếu file ảnh thì vẫn chạy với hình vẽ bằng code.
 */

/** Ô trong atlas hạt 4x4, mỗi ô 256 px. */
export const CELL = {
  glow: 0,
  spark: 1,
  streak: 2,
  ring: 3,
  smoke: 4,
  shard: 5,
  crescent: 6,
  sigil: 7,
  moon: 8,
  rays: 9,
  shock: 10,
  ember: 11,
} as const;

export type CellName = keyof typeof CELL;

export const ATLAS_GRID = 4;
const CELL_PX = 256;

export interface FxTextures {
  /** Atlas hạt, ô theo CELL. */
  atlas: DynamicTexture;
  /** Dải vệt chém: u dọc cung (1 là đầu vệt), v theo bán kính (0 mép trong, 1 mép ngoài). */
  slash: DynamicTexture;
  /** Nhiễu sọc lặp theo u để cuộn UV trên vệt chém. */
  streakNoise: DynamicTexture;
  dispose(): void;
}

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("Không tạo được canvas 2D cho VFX");
  g.fillStyle = "#000";
  g.fillRect(0, 0, w, h);
  return { canvas, g };
}

/** Số giả ngẫu nhiên cố định để texture giống nhau mỗi lần chạy. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function radial(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, stops: Array<[number, number]>): void {
  const grad = g.createRadialGradient(cx, cy, 0, cx, cy, r);
  for (const [t, v] of stops) grad.addColorStop(t, `rgba(255,255,255,${v})`);
  g.fillStyle = grad;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill();
}

function drawCell(g: CanvasRenderingContext2D, cell: number, draw: (g: CanvasRenderingContext2D, s: number) => void): void {
  const x = (cell % ATLAS_GRID) * CELL_PX;
  const y = Math.floor(cell / ATLAS_GRID) * CELL_PX;
  g.save();
  g.beginPath();
  g.rect(x, y, CELL_PX, CELL_PX);
  g.clip();
  g.fillStyle = "#000";
  g.fillRect(x, y, CELL_PX, CELL_PX);
  g.translate(x, y);
  draw(g, CELL_PX);
  g.restore();
}

function drawProceduralAtlas(g: CanvasRenderingContext2D): void {
  const rnd = seeded(7);
  const h = CELL_PX / 2;
  drawCell(g, CELL.glow, (c) => radial(c, h, h, h, [[0, 1], [0.25, 0.75], [0.6, 0.18], [1, 0]]));
  drawCell(g, CELL.spark, (c) => {
    radial(c, h, h, h * 0.5, [[0, 1], [0.4, 0.5], [1, 0]]);
    c.fillStyle = "#fff";
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + rnd() * 0.3;
      const len = h * (0.5 + rnd() * 0.45);
      c.save();
      c.translate(h, h);
      c.rotate(a);
      c.beginPath();
      c.moveTo(0, -4);
      c.lineTo(len, 0);
      c.lineTo(0, 4);
      c.fill();
      c.restore();
    }
  });
  drawCell(g, CELL.streak, (c, s) => {
    // Vệt dài nằm ngang, đầu (bên phải) sáng, đuôi thon.
    const grad = c.createLinearGradient(0, 0, s, 0);
    grad.addColorStop(0, "rgba(255,255,255,0)");
    grad.addColorStop(0.75, "rgba(255,255,255,0.8)");
    grad.addColorStop(1, "rgba(255,255,255,1)");
    c.fillStyle = grad;
    c.beginPath();
    c.moveTo(4, h);
    c.quadraticCurveTo(s * 0.6, h - 18, s - 6, h);
    c.quadraticCurveTo(s * 0.6, h + 18, 4, h);
    c.fill();
  });
  drawCell(g, CELL.ring, (c) => {
    c.strokeStyle = "#fff";
    c.lineWidth = 10;
    c.shadowColor = "#fff";
    c.shadowBlur = 18;
    c.beginPath();
    c.arc(h, h, h * 0.8, 0, Math.PI * 2);
    c.stroke();
  });
  drawCell(g, CELL.smoke, (c) => {
    for (let i = 0; i < 14; i++) {
      const a = rnd() * Math.PI * 2;
      const d = rnd() * h * 0.35;
      radial(c, h + Math.cos(a) * d, h + Math.sin(a) * d, h * (0.3 + rnd() * 0.3), [[0, 0.35], [1, 0]]);
    }
  });
  drawCell(g, CELL.shard, (c) => {
    c.fillStyle = "#fff";
    c.beginPath();
    c.moveTo(h * 0.4, h * 0.6);
    c.lineTo(h * 1.7, h * 0.85);
    c.lineTo(h * 1.1, h * 1.55);
    c.closePath();
    c.fill();
    c.fillStyle = "rgba(0,0,0,0.45)";
    c.beginPath();
    c.moveTo(h * 1.1, h * 1.55);
    c.lineTo(h * 1.7, h * 0.85);
    c.lineTo(h * 1.25, h * 1.0);
    c.closePath();
    c.fill();
  });
  drawCell(g, CELL.crescent, (c) => {
    radial(c, h, h, h * 0.95, [[0, 1], [0.8, 1], [1, 0]]);
    c.globalCompositeOperation = "destination-out";
    radial(c, h, h * 1.3, h * 0.95, [[0, 1], [0.85, 1], [1, 0]]);
    c.globalCompositeOperation = "source-over";
  });
  drawCell(g, CELL.sigil, (c) => {
    c.strokeStyle = "#fff";
    c.lineWidth = 6;
    c.beginPath();
    c.arc(h, h, h * 0.88, 0, Math.PI * 2);
    c.stroke();
    c.lineWidth = 3;
    c.beginPath();
    c.arc(h, h, h * 0.7, 0, Math.PI * 2);
    c.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      c.beginPath();
      c.moveTo(h + Math.cos(a) * h * 0.7, h + Math.sin(a) * h * 0.7);
      c.lineTo(h + Math.cos(a) * h * 0.88, h + Math.sin(a) * h * 0.88);
      c.stroke();
    }
  });
  drawCell(g, CELL.moon, (c) => {
    radial(c, h, h, h * 0.98, [[0, 0.95], [0.86, 0.85], [0.93, 1], [1, 0]]);
    c.globalCompositeOperation = "multiply";
    for (let i = 0; i < 9; i++) {
      const x = h + (rnd() - 0.5) * h;
      const y = h + (rnd() - 0.5) * h;
      const r = h * (0.08 + rnd() * 0.16);
      const grad = c.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, "rgb(200,200,200)");
      grad.addColorStop(1, "rgb(255,255,255)");
      c.fillStyle = grad;
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    }
    c.globalCompositeOperation = "source-over";
  });
  drawCell(g, CELL.rays, (c) => {
    for (let i = 0; i < 28; i++) {
      const a = rnd() * Math.PI * 2;
      const w = 0.02 + rnd() * 0.05;
      const grad = c.createRadialGradient(h, h, 0, h, h, h);
      grad.addColorStop(0, "rgba(255,255,255,0.7)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = grad;
      c.beginPath();
      c.moveTo(h, h);
      c.arc(h, h, h * (0.6 + rnd() * 0.4), a - w, a + w);
      c.closePath();
      c.fill();
    }
  });
  drawCell(g, CELL.shock, (c) => {
    const grad = c.createRadialGradient(h, h, h * 0.45, h, h, h * 0.98);
    grad.addColorStop(0, "rgba(255,255,255,0)");
    grad.addColorStop(0.75, "rgba(255,255,255,0.55)");
    grad.addColorStop(0.9, "rgba(255,255,255,1)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = grad;
    c.fillRect(0, 0, CELL_PX, CELL_PX);
  });
  drawCell(g, CELL.ember, (c) => radial(c, h, h, h * 0.35, [[0, 1], [0.5, 0.9], [1, 0]]));
}

function drawProceduralSlash(g: CanvasRenderingContext2D, w: number, hgt: number): void {
  // Dải sáng: mép ngoài (hàng trên của canvas) sáng nhất, nhạt dần vào trong.
  const rnd = seeded(11);
  for (let y = 0; y < hgt; y++) {
    const v = 1 - y / (hgt - 1);
    const prof = Math.pow(Math.max(0, v), 2.2) * (v > 0.92 ? Math.max(0, (1 - v) / 0.08) : 1);
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, "rgba(255,255,255,0)");
    grad.addColorStop(0.55, `rgba(255,255,255,${prof * 0.7})`);
    grad.addColorStop(0.9, `rgba(255,255,255,${prof})`);
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, y, w, 1);
  }
  g.globalCompositeOperation = "lighter";
  for (let i = 0; i < 26; i++) {
    const y = rnd() * hgt * 0.8;
    const x0 = rnd() * w * 0.6;
    g.fillStyle = `rgba(255,255,255,${0.1 + rnd() * 0.25})`;
    g.fillRect(x0, y, w * (0.2 + rnd() * 0.4), 1 + rnd() * 2);
  }
  g.globalCompositeOperation = "source-over";
}

function drawStreakNoise(g: CanvasRenderingContext2D, w: number, hgt: number): void {
  const rnd = seeded(23);
  g.fillStyle = "rgb(150,150,150)";
  g.fillRect(0, 0, w, hgt);
  for (let i = 0; i < 90; i++) {
    const y = Math.floor(rnd() * hgt);
    const x = rnd() * w;
    const len = w * (0.1 + rnd() * 0.5);
    const v = Math.floor(80 + rnd() * 175);
    g.fillStyle = `rgb(${v},${v},${v})`;
    // Vẽ hai lần để sọc nối liền khi lặp theo u.
    g.fillRect(x, y, len, 1 + Math.floor(rnd() * 3));
    g.fillRect(x - w, y, len, 1 + Math.floor(rnd() * 3));
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Không nạp được ${url}`));
    img.src = url;
  });
}

/** Thư mục ảnh VFX vẽ tay. */
export const VFX_ASSET_DIR = `${import.meta.env.BASE_URL}assets/vfx/`;

export function createFxTextures(scene: Scene): FxTextures {
  const atlasCanvas = makeCanvas(CELL_PX * ATLAS_GRID, CELL_PX * ATLAS_GRID);
  drawProceduralAtlas(atlasCanvas.g);
  const atlas = new DynamicTexture("fxAtlas", atlasCanvas.canvas, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  atlas.wrapU = atlas.wrapV = Texture.CLAMP_ADDRESSMODE;
  atlas.hasAlpha = false;
  atlas.update(false);

  const slashCanvas = makeCanvas(512, 128);
  drawProceduralSlash(slashCanvas.g, 512, 128);
  const slash = new DynamicTexture("fxSlash", slashCanvas.canvas, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  slash.wrapU = slash.wrapV = Texture.CLAMP_ADDRESSMODE;
  slash.update(false);

  const noiseCanvas = makeCanvas(256, 64);
  drawStreakNoise(noiseCanvas.g, 256, 64);
  const streakNoise = new DynamicTexture("fxStreakNoise", noiseCanvas.canvas, scene, true, Texture.BILINEAR_SAMPLINGMODE);
  streakNoise.wrapU = Texture.WRAP_ADDRESSMODE;
  streakNoise.wrapV = Texture.CLAMP_ADDRESSMODE;
  streakNoise.update(false);

  let disposed = false;
  const art: Array<[CellName, string]> = [
    ["spark", "spark.png"],
    ["crescent", "crescent.png"],
    ["sigil", "sigil.png"],
  ];
  for (const [cell, file] of art) {
    loadImage(VFX_ASSET_DIR + file)
      .then((img) => {
        if (disposed) return;
        drawCell(atlasCanvas.g, CELL[cell], (c, s) => c.drawImage(img, 0, 0, s, s));
        atlas.update(false);
      })
      .catch(() => {
        // Giữ hình vẽ bằng code.
      });
  }
  loadImage(VFX_ASSET_DIR + "slash_strip.png")
    .then((img) => {
      if (disposed) return;
      slashCanvas.g.fillStyle = "#000";
      slashCanvas.g.fillRect(0, 0, 512, 128);
      slashCanvas.g.drawImage(img, 0, 0, 512, 128);
      slash.update(false);
    })
    .catch(() => {});

  return {
    atlas,
    slash,
    streakNoise,
    dispose() {
      disposed = true;
      atlas.dispose();
      slash.dispose();
      streakNoise.dispose();
    },
  };
}

/** Khung UV của một ô atlas: u0, v0, u1, v1 (v tính từ trên xuống như canvas). */
export function cellUv(cell: number): [number, number, number, number] {
  const s = 1 / ATLAS_GRID;
  const cx = cell % ATLAS_GRID;
  const cy = Math.floor(cell / ATLAS_GRID);
  const pad = 1 / (CELL_PX * ATLAS_GRID);
  return [cx * s + pad, cy * s + pad, (cx + 1) * s - pad, (cy + 1) * s - pad];
}
