// Texture sinh bằng canvas cho trại lửa: đất rừng phủ lá mục, vầng trăng khuyết
// đỏ máu có quầng. (Sương và khói dùng texture khói của FireKit.) Vẽ kiểu tay: mảng phẳng, mép mềm, không cần ảnh ngoài.
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { Scene } from "@babylonjs/core/scene";
import { seeded } from "../arena/textures";

type Ctx = CanvasRenderingContext2D;

function makeTex(scene: Scene, name: string, w: number, h: number, draw: (g: Ctx) => void, alpha: boolean, wrap: boolean): DynamicTexture {
  const tex = new DynamicTexture(name, { width: w, height: h }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  const g = tex.getContext() as unknown as Ctx;
  draw(g);
  tex.hasAlpha = alpha;
  tex.update(true);
  tex.anisotropicFilteringLevel = 4;
  tex.wrapU = tex.wrapV = wrap ? Texture.WRAP_ADDRESSMODE : Texture.CLAMP_ADDRESSMODE;
  return tex;
}

/** Vẽ hình ở (x, y) và cả các bản lặp qua mép để texture lát liền. */
function tiled(px: number, x: number, y: number, r: number, draw: (x: number, y: number) => void): void {
  for (const dx of [-px, 0, px]) {
    for (const dy of [-px, 0, px]) {
      const cx = x + dx, cy = y + dy;
      if (cx + r < 0 || cx - r > px || cy + r < 0 || cy - r > px) continue;
      draw(cx, cy);
    }
  }
}

/** Đất rừng tối: nền đất mùn, mảng rêu, lá mục đỏ gỉ và nâu, cành khô, sỏi. Lát lặp. */
export function createCampGroundTexture(scene: Scene): DynamicTexture {
  const px = 512;
  const rnd = seeded(4049);
  return makeTex(scene, "campGroundTex", px, px, (g) => {
    g.fillStyle = "#30281f";
    g.fillRect(0, 0, px, px);
    // Mảng đất loang sáng tối.
    for (let i = 0; i < 70; i++) {
      const x = rnd() * px, y = rnd() * px, r = 30 + rnd() * 80;
      const dark = rnd() < 0.55;
      tiled(px, x, y, r, (cx, cy) => {
        const grad = g.createRadialGradient(cx, cy, 0, cx, cy, r);
        grad.addColorStop(0, dark ? "rgba(10,8,6,0.3)" : "rgba(92,74,56,0.2)");
        grad.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = grad;
        g.fillRect(cx - r, cy - r, r * 2, r * 2);
      });
    }
    // Rêu tối.
    for (let i = 0; i < 26; i++) {
      const x = rnd() * px, y = rnd() * px, r = 14 + rnd() * 34;
      tiled(px, x, y, r, (cx, cy) => {
        const grad = g.createRadialGradient(cx, cy, 0, cx, cy, r);
        grad.addColorStop(0, "rgba(38,58,32,0.32)");
        grad.addColorStop(1, "rgba(38,58,32,0)");
        g.fillStyle = grad;
        g.fillRect(cx - r, cy - r, r * 2, r * 2);
      });
    }
    // Cành khô mảnh.
    g.lineCap = "round";
    for (let i = 0; i < 40; i++) {
      const x = rnd() * px, y = rnd() * px, len = 14 + rnd() * 40, a = rnd() * Math.PI;
      const w = 1.5 + rnd() * 2.5;
      const col = rnd() < 0.5 ? "rgba(8,6,5,0.8)" : "rgba(66,50,38,0.55)";
      const bx = (rnd() - 0.5) * 8, by = (rnd() - 0.5) * 8;
      tiled(px, x, y, len, (cx, cy) => {
        g.strokeStyle = col;
        g.lineWidth = w;
        g.beginPath();
        g.moveTo(cx - Math.cos(a) * len / 2, cy - Math.sin(a) * len / 2);
        g.quadraticCurveTo(cx + bx, cy + by, cx + Math.cos(a) * len / 2, cy + Math.sin(a) * len / 2);
        g.stroke();
      });
    }
    // Lá mục: hình thoi thuôn có gân giữa.
    const leaf = ["rgba(74,30,22,", "rgba(58,40,26,", "rgba(44,42,28,", "rgba(90,40,26,", "rgba(30,24,18,"];
    for (let i = 0; i < 520; i++) {
      const x = rnd() * px, y = rnd() * px, l = 5 + rnd() * 9, a = rnd() * Math.PI * 2;
      const col = leaf[Math.floor(rnd() * leaf.length)]!;
      const alpha = 0.45 + rnd() * 0.45;
      tiled(px, x, y, l, (cx, cy) => {
        g.save();
        g.translate(cx, cy);
        g.rotate(a);
        g.fillStyle = `${col}${alpha})`;
        g.beginPath();
        g.moveTo(-l, 0);
        g.quadraticCurveTo(0, -l * 0.45, l, 0);
        g.quadraticCurveTo(0, l * 0.45, -l, 0);
        g.fill();
        g.strokeStyle = "rgba(10,8,6,0.5)";
        g.lineWidth = 0.8;
        g.beginPath();
        g.moveTo(-l * 0.8, 0);
        g.lineTo(l * 0.8, 0);
        g.stroke();
        g.restore();
      });
    }
    // Sỏi nhỏ có mép sáng.
    for (let i = 0; i < 90; i++) {
      const x = rnd() * px, y = rnd() * px, r = 1.5 + rnd() * 4, rot = rnd() * 3;
      tiled(px, x, y, r, (cx, cy) => {
        g.fillStyle = "rgba(70,70,68,0.7)";
        g.beginPath();
        g.ellipse(cx, cy, r, r * 0.7, rot, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "rgba(140,140,135,0.25)";
        g.beginPath();
        g.ellipse(cx - r * 0.25, cy - r * 0.25, r * 0.45, r * 0.3, 0, 0, Math.PI * 2);
        g.fill();
      });
    }
  }, false, true);
}

/**
 * Vầng trăng khuyết đỏ máu: quầng đỏ thẫm rất mờ, mặt trăng tối thoáng thấy, lưỡi liềm sáng bạc ngả đỏ
 * với vài vết loang. Nền trong suốt, dùng làm cả emissive lẫn opacity.
 */
export function createMoonTexture(scene: Scene): DynamicTexture {
  const px = 256;
  const c = px / 2;
  const R = px * 0.27;
  const rnd = seeded(66);
  return makeTex(scene, "campMoonTex", px, px, (g) => {
    g.clearRect(0, 0, px, px);
    const halo = g.createRadialGradient(c, c, R * 0.8, c, c, c);
    halo.addColorStop(0, "rgba(170,30,34,0.42)");
    halo.addColorStop(0.35, "rgba(120,18,24,0.16)");
    halo.addColorStop(1, "rgba(80,10,16,0)");
    g.fillStyle = halo;
    g.fillRect(0, 0, px, px);
    // Phần tối của mặt trăng.
    g.fillStyle = "rgba(90,22,26,0.35)";
    g.beginPath();
    g.arc(c, c, R, 0, Math.PI * 2);
    g.fill();
    // Lưỡi liềm vẽ trên canvas riêng rồi khoét bằng một đĩa lệch.
    const layer = document.createElement("canvas");
    layer.width = layer.height = px;
    const l = layer.getContext("2d");
    if (l) {
      const body = l.createRadialGradient(c - R * 0.5, c - R * 0.3, R * 0.1, c, c, R);
      body.addColorStop(0, "rgba(255,226,214,1)");
      body.addColorStop(0.55, "rgba(236,150,140,1)");
      body.addColorStop(1, "rgba(196,52,52,1)");
      l.fillStyle = body;
      l.beginPath();
      l.arc(c, c, R, 0, Math.PI * 2);
      l.fill();
      l.globalCompositeOperation = "source-atop";
      for (let i = 0; i < 9; i++) {
        const x = c - R + rnd() * R * 1.2, y = c - R + rnd() * R * 2, r = R * (0.08 + rnd() * 0.16);
        l.fillStyle = "rgba(150,40,46,0.35)";
        l.beginPath();
        l.arc(x, y, r, 0, Math.PI * 2);
        l.fill();
      }
      l.globalCompositeOperation = "destination-out";
      l.shadowColor = "rgba(0,0,0,1)";
      l.shadowBlur = R * 0.12;
      l.beginPath();
      l.arc(c + R * 0.52, c - R * 0.16, R * 0.93, 0, Math.PI * 2);
      l.fill();
      g.drawImage(layer, 0, 0);
    }
  }, true, false);
}
