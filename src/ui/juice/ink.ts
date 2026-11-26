/**
 * Hình mực vẽ bằng thủ tục (SVG), hợp nét vẽ tay viền mực của game: vết mực văng (inkSplat) làm nền cho tên
 * boss và chữ "Qua Ải", vệt cọ ngang (brushStroke) làm nền cho nhãn nhỏ. Seed cố định nên mỗi lần vẽ ra
 * cùng một hình, không cần file ảnh.
 */

/** mulberry32: đủ tốt cho hình trang trí, không dùng cho sim. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const f1 = (v: number): string => v.toFixed(1);

/** Đường cong kín đi qua trung điểm các cạnh (bo tròn kiểu mực loang). */
function smoothClosed(pts: [number, number][]): string {
  const n = pts.length;
  if (n < 3) return "";
  const mid = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const m0 = mid(pts[n - 1]!, pts[0]!);
  let d = `M${f1(m0[0])} ${f1(m0[1])}`;
  for (let i = 0; i < n; i++) {
    const p = pts[i]!;
    const m = mid(p, pts[(i + 1) % n]!);
    d += `Q${f1(p[0])} ${f1(p[1])} ${f1(m[0])} ${f1(m[1])}`;
  }
  return `${d}Z`;
}

export interface SplatOpts {
  /** Số tia mực bắn dài. */
  spikes?: number;
  /** Số giọt văng rời. */
  drops?: number;
  /** Bè ngang (1 là tròn, 1.6 là dẹt ngang như vệt quệt). */
  stretch?: number;
}

/** Vết mực văng trong viewBox -100..100, tô currentColor. */
export function inkSplatSvg(seed: number, o: SplatOpts = {}): string {
  const r = rng(seed);
  const spikes = o.spikes ?? 9;
  const drops = o.drops ?? 14;
  const sx = o.stretch ?? 1;
  const n = 46;
  // Góc của các tia, mỗi tia nhọn và hẹp.
  const spikeAt: { a: number; len: number; w: number }[] = [];
  for (let i = 0; i < spikes; i++) spikeAt.push({ a: r() * Math.PI * 2, len: 1.35 + r() * 0.75, w: 0.05 + r() * 0.07 });
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    let rad = 0.5 + r() * 0.12 + 0.06 * Math.sin(a * 3 + seed);
    for (const s of spikeAt) {
      let d = Math.abs(a - s.a);
      d = Math.min(d, Math.PI * 2 - d);
      if (d < s.w * 3) rad = Math.max(rad, 0.5 + (s.len - 0.5) * Math.max(0, 1 - d / (s.w * 3)) ** 2.2);
    }
    pts.push([Math.cos(a) * rad * 62 * sx, Math.sin(a) * rad * 62]);
  }
  let body = `<path d="${smoothClosed(pts)}"/>`;
  for (let i = 0; i < drops; i++) {
    const a = r() * Math.PI * 2;
    const d = 70 + r() * 28;
    const rr = 1.5 + r() * r() * 7;
    body += `<circle cx="${f1(Math.cos(a) * d * sx)}" cy="${f1(Math.sin(a) * d * 0.92)}" r="${f1(rr)}"/>`;
  }
  const vbx = 100 * Math.max(1, sx);
  return `<svg class="nst-inksplat" viewBox="${f1(-vbx)} -100 ${f1(vbx * 2)} 200" aria-hidden="true" preserveAspectRatio="xMidYMid meet"><g fill="currentColor">${body}</g></svg>`;
}

/** Vệt cọ ngang có đầu xơ, viewBox 0 0 200 40, tô currentColor. Kéo giãn theo khung chứa. */
export function brushStrokeSvg(seed: number): string {
  const r = rng(seed);
  const top: [number, number][] = [];
  const bot: [number, number][] = [];
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const x = 6 + (i / steps) * 188;
    const edge = i === 0 || i === steps ? 6 : 0;
    top.push([x, 6 + edge + r() * 4]);
    bot.push([x, 34 - edge - r() * 4]);
  }
  const pts = [...top, ...bot.reverse()];
  let d = `M${f1(pts[0]![0])} ${f1(pts[0]![1])}`;
  for (let i = 1; i < pts.length; i++) d += `L${f1(pts[i]![0])} ${f1(pts[i]![1])}`;
  d += "Z";
  // Sợi cọ khô ở hai đầu.
  let hairs = "";
  for (let i = 0; i < 6; i++) {
    const y = 9 + r() * 22;
    const len = 6 + r() * 14;
    hairs += `<rect x="${f1(194 - r() * 4)}" y="${f1(y)}" width="${f1(len)}" height="${f1(0.8 + r() * 1.4)}"/>`;
    hairs += `<rect x="${f1(6 - len + r() * 3)}" y="${f1(9 + r() * 22)}" width="${f1(len)}" height="${f1(0.8 + r() * 1.2)}"/>`;
  }
  return `<svg class="nst-brush" viewBox="-14 0 228 40" preserveAspectRatio="none" aria-hidden="true"><g fill="currentColor"><path d="${d}"/>${hairs}</g></svg>`;
}
