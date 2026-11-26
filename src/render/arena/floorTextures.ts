// Texture sàn, đất ngoài và vân đá theo chủ đề chapter (vẽ bằng canvas, kiểu tay, tối và ít tương phản để
// vạch báo đòn đỏ, xanh trên sàn luôn dễ đọc):
//   forest  sàn đá lát có vòng trận (textures.ts), đất rừng tối.
//   crystal nền đá hang nứt thành mảng (nhiễu Worley), vài đốm khoáng xanh ngọc, vệt ẩm; đất ngoài sỏi đá lạnh.
//   sunken  sân lát đá vuông lớn của thành cổ, rêu xanh và vết nước đọng, hoa văn tròn giữa sân.
// Texture vân đá xám (detail) phủ lên mọi đạo cụ để mặt phẳng có chất liệu, nhân với màu đỉnh.
import type { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { Scene } from "@babylonjs/core/scene";
import type { ChapterTheme } from "../../data/chapters";
import { createFloorTexture, createOuterTexture, makeTex, seeded, sigil, stone, type Ctx } from "./textures";

/** Sàn của chủ đề cho hình vuông cạnh size mét. */
export function createThemeFloor(scene: Scene, size: number, theme: ChapterTheme): DynamicTexture {
  if (theme === "crystal") return crystalFloor(scene, size);
  if (theme === "sunken") return sunkenFloor(scene, size);
  return createFloorTexture(scene, size);
}

/** Đất ngoài tường (lát lặp). Thành chìm phủ nước lên nên chỉ cần bùn tối. */
export function createThemeOuter(scene: Scene, theme: ChapterTheme): DynamicTexture {
  if (theme === "forest") return createForestOuter(scene);
  if (theme !== "crystal") return createOuterTexture(scene);
  const px = 512;
  const rnd = seeded(91);
  const tex = makeTex(scene, "arenaOuterTex", px, px, (g) => {
    g.fillStyle = "#0e1418";
    g.fillRect(0, 0, px, px);
    for (let i = 0; i < 320; i++) {
      const x = rnd() * px, y = rnd() * px, r = 3 + rnd() * 22;
      g.fillStyle = rnd() < 0.5 ? "rgba(34,46,54,0.55)" : "rgba(5,8,10,0.55)";
      g.beginPath();
      g.ellipse(x, y, r, r * (0.45 + rnd() * 0.5), rnd() * 3, 0, Math.PI * 2);
      g.fill();
    }
    for (let i = 0; i < 40; i++) {
      g.fillStyle = "rgba(70,190,175,0.16)";
      g.fillRect(rnd() * px, rnd() * px, 2, 2);
    }
  });
  tex.wrapU = tex.wrapV = Texture.WRAP_ADDRESSMODE;
  return tex;
}

/** Vân đá xám lặp (trung bình gần 1 sau khi nhân), dùng cho mọi đạo cụ của bộ. */
export function createDetailTexture(scene: Scene): DynamicTexture {
  const px = 256;
  const rnd = seeded(4242);
  const tex = makeTex(scene, "arenaDetailTex", px, px, (g) => {
    g.fillStyle = "rgb(236,236,236)";
    g.fillRect(0, 0, px, px);
    const blot = (x: number, y: number, r: number, c: string): void => {
      for (const dx of [-px, 0, px]) for (const dy of [-px, 0, px]) {
        const grad = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        grad.addColorStop(0, c);
        grad.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = grad;
        g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
    };
    for (let i = 0; i < 70; i++) blot(rnd() * px, rnd() * px, 8 + rnd() * 34, rnd() < 0.65 ? "rgba(0,0,0,0.2)" : "rgba(255,255,255,0.16)");
    // Vết xước, nứt ngắn.
    g.strokeStyle = "rgba(0,0,0,0.3)";
    g.lineWidth = 1.2;
    for (let i = 0; i < 26; i++) {
      let x = rnd() * px, y = rnd() * px;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 4; k++) {
        x += (rnd() - 0.5) * 26;
        y += (rnd() - 0.5) * 26;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    for (let i = 0; i < 900; i++) {
      g.fillStyle = rnd() < 0.5 ? "rgba(0,0,0,0.12)" : "rgba(255,255,255,0.1)";
      g.fillRect(rnd() * px, rnd() * px, 1 + rnd() * 2, 1 + rnd() * 2);
    }
  });
  tex.wrapU = tex.wrapV = Texture.WRAP_ADDRESSMODE;
  return tex;
}

function floorPx(size: number): number {
  return Math.min(2048, Math.pow(2, Math.ceil(Math.log2(size * 56))));
}

/** Nền đá hang: mảng đá nứt (Worley tính ở nửa độ phân giải rồi phóng), khe nứt đen, đốm khoáng. */
function crystalFloor(scene: Scene, size: number): DynamicTexture {
  const px = floorPx(size);
  const m = px / size;
  const rnd = seeded(2024);
  return makeTex(scene, "arenaFloorTex", px, px, (g) => {
    const lo = px / 2;
    const cell = 1.15 * (lo / size);
    const cells = Math.ceil(lo / cell) + 1;
    const pts: number[] = [];
    const tone: number[] = [];
    for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
      pts.push((i + 0.15 + rnd() * 0.7) * cell, (j + 0.15 + rnd() * 0.7) * cell);
      tone.push(rnd());
    }
    const img = g.createImageData(lo, lo);
    for (let y = 0; y < lo; y++) {
      const cj = Math.floor(y / cell);
      for (let x = 0; x < lo; x++) {
        const ci = Math.floor(x / cell);
        let f1 = 1e9, f2 = 1e9, best = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const i = ci + di, j = cj + dj;
          if (i < 0 || j < 0 || i >= cells || j >= cells) continue;
          const k = j * cells + i;
          const dx = pts[k * 2]! - x, dy = pts[k * 2 + 1]! - y;
          const d = dx * dx + dy * dy;
          if (d < f1) {
            f2 = f1;
            f1 = d;
            best = k;
          } else if (d < f2) f2 = d;
        }
        const edge = (Math.sqrt(f2) - Math.sqrt(f1)) / cell;
        const t = tone[best]!;
        // Mảng đá: xám lam tối, mép mảng sẫm dần, khe nứt gần đen.
        // Mỗi mảng nghiêng nhẹ một phía (sáng dần theo hướng riêng của mảng), mép mảng sẫm dần.
        const kx = pts[best * 2]!, ky = pts[best * 2 + 1]!;
        const tilt = 1 + ((x - kx) * Math.cos(t * 6.28) + (y - ky) * Math.sin(t * 6.28)) / cell * 0.18;
        const shade = (0.82 + 0.18 * Math.min(1, edge * 6)) * tilt;
        const crack = edge < 0.025 ? 0.45 : 1;
        const i4 = (y * lo + x) * 4;
        img.data[i4] = (24 + t * 12) * shade * crack;
        img.data[i4 + 1] = (31 + t * 12) * shade * crack;
        img.data[i4 + 2] = (39 + t * 13) * shade * crack;
        img.data[i4 + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    g.imageSmoothingEnabled = true;
    g.drawImage(g.canvas as unknown as CanvasImageSource, 0, 0, lo, lo, 0, 0, px, px);
    // Vệt ẩm sáng nhẹ và mảng tối loang.
    for (let i = 0; i < 90; i++) {
      const x = rnd() * px, y = rnd() * px, r = m * (0.6 + rnd() * 2.2);
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, rnd() < 0.5 ? "rgba(90,130,150,0.07)" : "rgba(0,0,0,0.16)");
      grad.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = grad;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // Đốm khoáng xanh ngọc nhỏ, rất nhạt (không lẫn với vạch báo đòn).
    for (let i = 0; i < 160; i++) {
      g.fillStyle = `rgba(80,210,190,${0.05 + rnd() * 0.08})`;
      const s = 1 + rnd() * 3;
      g.fillRect(rnd() * px, rnd() * px, s, s);
    }
    hexSigil(g, px / 2, px / 2, m * 5.5);
  });
}

/** Vòng lục giác khắc chìm giữa hang (sigil của chapter 2). */
function hexSigil(g: Ctx, cx: number, cy: number, R: number): void {
  const hex = (r: number, rot: number, w: number, c: string): void => {
    g.strokeStyle = c;
    g.lineWidth = w;
    g.beginPath();
    for (let i = 0; i <= 6; i++) {
      const a = rot + (i / 6) * Math.PI * 2;
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  };
  hex(R, 0, 9, "rgba(3,6,8,0.7)");
  hex(R, 0, 2.5, "rgba(80,210,190,0.14)");
  hex(R * 0.78, Math.PI / 6, 6, "rgba(3,6,8,0.6)");
  hex(R * 0.3, 0, 6, "rgba(3,6,8,0.65)");
  hex(R * 0.3, 0, 2, "rgba(80,210,190,0.12)");
  g.strokeStyle = "rgba(3,6,8,0.55)";
  g.lineWidth = 4;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * R * 0.3, cy + Math.sin(a) * R * 0.3);
    g.lineTo(cx + Math.cos(a) * R * 0.78, cy + Math.sin(a) * R * 0.78);
    g.stroke();
  }
}

const SUNK_A: [number, number, number] = [30, 42, 44];
const SUNK_B: [number, number, number] = [40, 42, 36];

/** Sân lát đá vuông của thành chìm: hàng gạch lớn, rêu xanh ở kẽ, vết nước đọng, viên vỡ mất. */
function sunkenFloor(scene: Scene, size: number): DynamicTexture {
  const px = floorPx(size);
  const m = px / size;
  const rnd = seeded(733);
  return makeTex(scene, "arenaFloorTex", px, px, (g) => {
    g.fillStyle = "#081012";
    g.fillRect(0, 0, px, px);
    const grout = Math.max(2, m * 0.06);
    const T = 1.85;
    for (let y = 0; y < size; y += T) {
      const shift = Math.floor(y / T) % 2 ? T * 0.5 : 0;
      for (let x = -shift; x < size; x += T) {
        if (rnd() < 0.05) continue; // Viên mất, lộ bùn tối.
        stone(g, rnd, x * m, y * m, T * m, T * m, grout, SUNK_A, SUNK_B);
      }
    }
    // Rêu xanh lam ở kẽ đá và vết nước đọng tối.
    for (let i = 0; i < 220; i++) {
      const x = rnd() * px, y = rnd() * px;
      const r = m * (0.2 + rnd() * 0.7);
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      const c = rnd() < 0.6 ? "rgba(40,96,82,0.2)" : "rgba(0,4,6,0.28)";
      grad.addColorStop(0, c);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = grad;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    sigil(g, px / 2, px / 2, m * 5.5, rnd);
  });
}

/**
 * Đất rừng ngoài sân của Rừng Rễ Đen: nền đất mùn, lá mục nâu đỏ, cành và rễ nhỏ, cỏ khô, đốm rêu. Lặp liền
 * (mỗi nét vẽ ở chín vị trí dời một ô), một ô phủ khoảng 7,8 mét.
 */
function createForestOuter(scene: Scene): DynamicTexture {
  const px = 512;
  const rnd = seeded(5150);
  const tex = makeTex(scene, "arenaOuterTex", px, px, (g) => {
    const wrap = (x: number, y: number, r: number, draw: (x: number, y: number) => void): void => {
      for (const dx of [-px, 0, px]) for (const dy of [-px, 0, px]) {
        const xx = x + dx, yy = y + dy;
        if (xx + r < 0 || yy + r < 0 || xx - r > px || yy - r > px) continue;
        draw(xx, yy);
      }
    };
    g.fillStyle = "#1c1a13";
    g.fillRect(0, 0, px, px);
    // Mảng đất ẩm và rêu lớn.
    for (let i = 0; i < 70; i++) {
      const x = rnd() * px, y = rnd() * px, r = 20 + rnd() * 60;
      const c = rnd() < 0.55 ? "rgba(10,10,7,0.45)" : rnd() < 0.5 ? "rgba(40,48,30,0.35)" : "rgba(46,36,24,0.35)";
      wrap(x, y, r, (xx, yy) => {
        const grad = g.createRadialGradient(xx, yy, 0, xx, yy, r);
        grad.addColorStop(0, c);
        grad.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = grad;
        g.fillRect(xx - r, yy - r, r * 2, r * 2);
      });
    }
    // Rễ nhỏ và cành khô: nét cong sẫm.
    for (let i = 0; i < 46; i++) {
      const x = rnd() * px, y = rnd() * px;
      const pts: [number, number][] = [[0, 0]];
      let a = rnd() * Math.PI * 2;
      for (let k = 0; k < 5; k++) {
        a += (rnd() - 0.5) * 0.9;
        const l = 8 + rnd() * 16;
        const last = pts[pts.length - 1]!;
        pts.push([last[0] + Math.cos(a) * l, last[1] + Math.sin(a) * l]);
      }
      const w = 1.2 + rnd() * 2.6;
      const col = rnd() < 0.6 ? "rgba(14,10,8,0.85)" : "rgba(62,46,32,0.8)";
      wrap(x, y, 90, (xx, yy) => {
        g.strokeStyle = col;
        g.lineWidth = w;
        g.lineCap = "round";
        g.beginPath();
        g.moveTo(xx, yy);
        for (const [px2, py2] of pts) g.lineTo(xx + px2, yy + py2);
        g.stroke();
      });
    }
    // Lá mục: hình thoi nhỏ màu nâu, đỏ gỉ, vàng úa.
    const leaf = ["rgba(74,42,25,0.8)", "rgba(58,29,20,0.8)", "rgba(82,63,32,0.75)", "rgba(44,34,24,0.85)", "rgba(66,26,22,0.75)"];
    for (let i = 0; i < 1500; i++) {
      const x = rnd() * px, y = rnd() * px, l = 3 + rnd() * 5, a = rnd() * Math.PI;
      const c = leaf[Math.floor(rnd() * leaf.length)]!;
      wrap(x, y, 8, (xx, yy) => {
        g.fillStyle = c;
        g.beginPath();
        g.ellipse(xx, yy, l, l * 0.45, a, 0, Math.PI * 2);
        g.fill();
      });
    }
    // Cỏ khô và cỏ rêu: chùm nét ngắn.
    for (let i = 0; i < 160; i++) {
      const x = rnd() * px, y = rnd() * px;
      const col = rnd() < 0.5 ? "rgba(70,78,44,0.7)" : "rgba(96,88,56,0.6)";
      wrap(x, y, 10, (xx, yy) => {
        g.strokeStyle = col;
        g.lineWidth = 1;
        for (let k = 0; k < 6; k++) {
          const a = -Math.PI / 2 + (k - 2.5) * 0.25;
          g.beginPath();
          g.moveTo(xx, yy);
          g.lineTo(xx + Math.cos(a) * 7, yy + Math.sin(a) * 7);
          g.stroke();
        }
      });
    }
  });
  tex.wrapU = tex.wrapV = Texture.WRAP_ADDRESSMODE;
  return tex;
}
