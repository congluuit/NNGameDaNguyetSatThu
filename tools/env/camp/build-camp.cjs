#!/usr/bin/env node
/*
 * Chuẩn hóa model cho cảnh trại lửa (xem README.md cùng thư mục).
 *
 * Đạo cụ mẫu Meshy (meshy.pieces): giảm lưới giữ UV, gom texture vào atlas webp, ghi lưới "<id>@tex<k>"
 * vào camp_kit.glb (xem buildMeshyPieces). Nhân vật phụ mẫu Meshy (npcs có src "meshy"): xem buildMeshyNpc.
 *
 * Đạo cụ cũ: đọc từng model gốc (KayKit, Kenney, đều CC0), đổi texture hoặc màu vật liệu thành màu đỉnh
 * (lấy mẫu texture tại UV của từng đỉnh), hạ tông theo nguồn, phóng về mét, gộp mọi lưới của một món thành
 * một lưới không vật liệu. Phần tự phát sáng (ngọn nến, kính đèn, mũ nấm) tách thành lưới riêng tên
 * "<id>@warm" hoặc "<id>@cold". Tất cả ghi vào một file public/assets/env/camp/camp_kit.glb.
 *
 * Nhân vật phụ kiểu cũ (giữ để dựng lại khi cần): lấy model Quaternius (tô màu bằng vật liệu), gom các lưới da thành một lưới màu đỉnh một
 * vật liệu, đổi màu theo bảng màu đêm đỏ bạc, ghép lưới từ model cùng bộ xương (ba lô), giảm lưới, chỉ giữ
 * hai clip và đổi tên thành khóa (idle, gesture), ghi public/assets/npc/<id>.glb và manifest.json.
 *
 *   node tools/env/camp/build-camp.cjs --deps <thư mục có node_modules của @gltf-transform, sharp, meshoptimizer>
 *        --dl <thư mục chứa các bộ đã tải> [--meshy-dl <thư mục mẫu Meshy>] [--only kit|npc] [--config ...]
 *        [--env-out ...] [--npc-out ...]
 *
 * Script chỉ đọc file glTF và ảnh như dữ liệu, không chạy mã nào từ file tải về.
 */
'use strict';
const path = require('path');
const fs = require('fs');
const { createRequire } = require('module');

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : fallback;
}

const projectRoot = path.resolve(__dirname, '..', '..', '..');
const depsDir = arg('deps');
const dlDir = arg('dl');
// Thư mục chứa mẫu Meshy đã tải (đạo cụ ở <meshy-dl>/<meshy.dir>, nhân vật ở <meshy-dl>/<npc.dir>), mặc định là --dl.
const meshyDl = arg('meshy-dl', dlDir);
const only = arg('only');
const configPath = path.resolve(arg('config', path.join(__dirname, 'camp.config.json')));
const envOut = path.resolve(arg('env-out', path.join(projectRoot, 'public', 'assets', 'env', 'camp')));
const npcOut = path.resolve(arg('npc-out', path.join(projectRoot, 'public', 'assets', 'npc')));
if (!depsDir || !dlDir) {
  console.error('Thiếu --deps hoặc --dl. Xem tools/env/camp/README.md');
  process.exit(1);
}
const req = createRequire(path.join(path.resolve(depsDir), 'package.json'));
const { NodeIO } = req('@gltf-transform/core');
const { ALL_EXTENSIONS } = req('@gltf-transform/extensions');
const { prune, dedup, resample, unpartition, getBounds, quantize } = req('@gltf-transform/functions');
// Nén lưới (KHR_mesh_quantization, Babylon đọc được): vị trí 14 bit, pháp tuyến, màu, trọng số 8 bit.
const QUANT = { quantizePosition: 14, quantizeNormal: 8, quantizeColor: 8, quantizeWeight: 8, quantizeTexcoord: 12 };
const sharp = req('sharp');

const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

// ---------- màu ----------

function rgb2hsv(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d > 1e-6) {
    if (mx === r) h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, mx > 0 ? d / mx : 0, mx];
}

function hsv2rgb(h, s, v) {
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [r + m, g + m, b + m];
}

function grade(c, g) {
  if (!g) return c;
  const [h, s, v] = rgb2hsv(c[0], c[1], c[2]);
  return hsv2rgb(h, Math.min(1, s * (g.sat ?? 1)), Math.min(1, v * (g.val ?? 1)));
}

function inHue(h, a, b) {
  return a <= b ? h >= a && h <= b : h >= a || h <= b;
}

function isWarm(c, rule) {
  const [h, s, v] = rgb2hsv(c[0], c[1], c[2]);
  return v >= rule.minVal && s >= rule.minSat && inHue(h, rule.hueMin, rule.hueMax);
}

// sRGB 0..1 <-> tuyến tính (baseColorFactor của glTF là tuyến tính, texture là sRGB).
const toSrgb = (x) => (x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);

// ---------- ảnh ----------

const imageCache = new Map();
async function decodeTexture(tex) {
  if (!tex) return null;
  if (imageCache.has(tex)) return imageCache.get(tex);
  const { data, info } = await sharp(Buffer.from(tex.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const img = { data, w: info.width, h: info.height };
  imageCache.set(tex, img);
  return img;
}

function sample(img, u, v) {
  // Lặp UV, lấy điểm gần nhất (texture KayKit, Kenney là ô màu phẳng hoặc dải dọc).
  u -= Math.floor(u);
  v -= Math.floor(v);
  const x = Math.min(img.w - 1, Math.floor(u * img.w));
  const y = Math.min(img.h - 1, Math.floor(v * img.h));
  const i = (y * img.w + x) * 4;
  return [img.data[i] / 255, img.data[i + 1] / 255, img.data[i + 2] / 255];
}

// ---------- ma trận ----------

function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
function xform(m, x, y, z, w) {
  return [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w];
}
function det3(m) {
  return m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);
}
// ---------- đạo cụ ----------

/** Đọc một model, trả các lớp { solid, warm, cold } dạng mảng đỉnh đã đổi về mét. */
async function loadPiece(p) {
  const src = config.sources[p.src];
  const file = path.join(dlDir, src.dir, p.file);
  const doc = await io.read(file);
  const root = doc.getRoot();
  const scene = root.getDefaultScene() || root.listScenes()[0];
  const layers = { solid: newLayer(), warm: newLayer(), cold: newLayer() };
  const nodes = [];
  /** Đỉnh màu bấc nến (mét chưa phóng): nến KayKit không có ngọn lửa, ta tự cắm ngọn lửa lên đầu bấc. */
  const wicks = [];
  const wickColor = p.wick ? hexColor(p.wick) : null;
  scene.traverse((n) => {
    if (n.getMesh()) nodes.push(n);
  });
  for (const n of nodes) {
    const M = n.getWorldMatrix();
    const flip = det3(M) < 0;
    for (const prim of n.getMesh().listPrimitives()) {
      const P = prim.getAttribute('POSITION');
      const N = prim.getAttribute('NORMAL');
      const UV = prim.getAttribute('TEXCOORD_0');
      const mat = prim.getMaterial();
      const factor = mat ? mat.getBaseColorFactor() : [1, 1, 1, 1];
      const img = mat ? await decodeTexture(mat.getBaseColorTexture()) : null;
      const matName = mat ? mat.getName() : '';
      let layerOfMat = 'solid';
      for (const [k, names] of Object.entries(p.glowMaterials || {})) if (names.includes(matName)) layerOfMat = k;
      const count = P.getCount();
      const pos = [], nrm = [], col = [];
      const e = [0, 0, 0], f = [0, 0, 0];
      for (let i = 0; i < count; i++) {
        P.getElement(i, e);
        pos.push(xform(M, e[0], e[1], e[2], 1));
        if (N) {
          N.getElement(i, f);
          const w = xform(M, f[0], f[1], f[2], 0);
          const l = Math.hypot(w[0], w[1], w[2]) || 1;
          nrm.push([w[0] / l, w[1] / l, w[2] / l]);
        } else nrm.push(null);
        let c = [toSrgb(factor[0]), toSrgb(factor[1]), toSrgb(factor[2])];
        if (img && UV) {
          const uv = UV.getElement(i, [0, 0]);
          const t = sample(img, uv[0], uv[1]);
          c = [c[0] * t[0], c[1] * t[1], c[2] * t[2]];
        }
        col.push(c);
        if (wickColor && Math.hypot(c[0] - wickColor[0], c[1] - wickColor[1], c[2] - wickColor[2]) < 0.03) wicks.push(pos[i]);
      }
      const idx = prim.getIndices() ? Array.from(prim.getIndices().getArray()) : Array.from({ length: count }, (_, i) => i);
      for (let t = 0; t < idx.length; t += 3) {
        const tri = flip ? [idx[t], idx[t + 2], idx[t + 1]] : [idx[t], idx[t + 1], idx[t + 2]];
        let layer = layerOfMat;
        if (layer === 'solid' && p.glow === 'warm' && tri.every((k) => isWarm(col[k], config.warmRule))) layer = 'warm';
        const L = layers[layer];
        for (const k of tri) {
          const n = nrm[k];
          let c = col[k];
          if (layer === 'solid') c = grade(c, src.grade);
          L.push(pos[k], n, c);
        }
      }
    }
  }
  // Phóng về mét: theo chiều cao đích (lớp solid) hoặc hệ số cố định.
  const all = [...layers.solid.pos, ...layers.warm.pos, ...layers.cold.pos];
  let minY = Infinity, maxY = -Infinity;
  for (const q of all) {
    minY = Math.min(minY, q[1]);
    maxY = Math.max(maxY, q[1]);
  }
  const s = p.height ? p.height / Math.max(1e-6, maxY - Math.max(0, minY)) : p.scale ?? 1;
  for (const L of Object.values(layers)) L.scale(s);
  if (wicks.length) addFlames(layers.warm, wicks.map((q) => q.map((x) => x * s)), p.flame ?? 0.07);
  return layers;
}

/**
 * Gom đỉnh bấc thành từng cụm (mỗi cây nến một cụm), cắm lên đỉnh mỗi cụm một ngọn lửa hình thoi thon
 * (8 tam giác) vào lớp tự phát sáng ấm. h là chiều cao ngọn lửa (mét).
 */
function addFlames(L, pts, h) {
  const clusters = [];
  for (const q of pts) {
    let c = clusters.find((k) => Math.hypot(k.x - q[0], k.z - q[2]) < h * 0.5);
    if (!c) clusters.push((c = { x: q[0], z: q[2], y: q[1], n: 0, sx: 0, sz: 0 }));
    c.sx += q[0];
    c.sz += q[2];
    c.n++;
    c.y = Math.max(c.y, q[1]);
  }
  const color = [1, 0.78, 0.4];
  for (const c of clusters) {
    const x = c.sx / c.n, z = c.sz / c.n, y = c.y + h * 0.05;
    const r = h * 0.28;
    const top = [x, y + h, z], bot = [x, y, z];
    const ring = [0, 1, 2, 3].map((i) => {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      return [x + Math.cos(a) * r, y + h * 0.32, z + Math.sin(a) * r];
    });
    for (let i = 0; i < 4; i++) {
      const a = ring[i], b = ring[(i + 1) % 4];
      // Pháp tuyến để trống: lớp sáng không chịu đèn, toBuffers tự tính theo mặt.
      L.push(top, null, color);
      L.push(b, null, color);
      L.push(a, null, color);
      L.push(bot, null, color);
      L.push(a, null, color);
      L.push(b, null, color);
    }
  }
}

function newLayer() {
  const L = {
    pos: [], nrm: [], col: [],
    push(p, n, c) {
      L.pos.push(p);
      L.nrm.push(n);
      L.col.push(c);
    },
    scale(s) {
      L.pos = L.pos.map((q) => [q[0] * s, q[1] * s, q[2] * s]);
    },
    get tris() {
      return L.pos.length / 3;
    },
  };
  return L;
}

/** Gộp đỉnh trùng (vị trí, pháp tuyến, màu) để lưới gọn; pháp tuyến thiếu thì tính theo mặt. */
function toBuffers(L) {
  const map = new Map();
  const pos = [], nrm = [], col = [], idx = [];
  for (let t = 0; t < L.pos.length; t += 3) {
    const a = L.pos[t], b = L.pos[t + 1], c = L.pos[t + 2];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const fn = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const fl = Math.hypot(fn[0], fn[1], fn[2]) || 1;
    for (let k = 0; k < 3; k++) {
      const p = L.pos[t + k];
      const n = L.nrm[t + k] || [fn[0] / fl, fn[1] / fl, fn[2] / fl];
      const cc = L.col[t + k].map((x) => Math.round(Math.max(0, Math.min(1, x)) * 255));
      const key = `${p.map((x) => x.toFixed(4)).join(',')}|${n.map((x) => x.toFixed(3)).join(',')}|${cc.join(',')}`;
      let i = map.get(key);
      if (i === undefined) {
        i = pos.length / 3;
        map.set(key, i);
        pos.push(...p);
        nrm.push(...n);
        col.push(...cc, 255);
      }
      idx.push(i);
    }
  }
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), col: new Uint8Array(col), idx: pos.length / 3 > 65535 ? new Uint32Array(idx) : new Uint16Array(idx) };
}

// ---------- đạo cụ Meshy (texture vẽ, gom vào atlas) ----------

/**
 * Đọc một model Meshy (thường một lưới, một vật liệu, texture màu 2K đến 4K): nhân ma trận thế giới, hàn đỉnh
 * trùng (vị trí, UV), giảm lưới về số tam giác đích bằng meshoptimizer (giữ đường nối UV), đặt gốc ở giữa đáy,
 * phóng về mét theo chiều cao đích, xoay quanh Y nếu cần. Trả hình học cùng ảnh màu gốc (chưa thu nhỏ).
 */
async function loadMeshyPiece(p) {
  const file = path.join(meshyDl, config.meshy.dir, p.file);
  const doc = await io.read(file);
  const root = doc.getRoot();
  const scene = root.getDefaultScene() || root.listScenes()[0];
  const pos = [], nrm = [], uv = [], idx = [];
  let texture = null;
  const nodes = [];
  scene.traverse((n) => n.getMesh() && nodes.push(n));
  for (const n of nodes) {
    const M = n.getWorldMatrix();
    const flip = det3(M) < 0;
    for (const prim of n.getMesh().listPrimitives()) {
      const mat = prim.getMaterial();
      const tex = mat && mat.getBaseColorTexture();
      if (!tex) throw new Error(`${p.id}: primitive không có texture màu`);
      if (texture && texture !== tex) throw new Error(`${p.id}: nhiều texture màu, chưa hỗ trợ`);
      texture = tex;
      const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL'), T = prim.getAttribute('TEXCOORD_0');
      const base = pos.length / 3;
      const e = [0, 0, 0], f = [0, 0, 0], t = [0, 0];
      for (let i = 0; i < P.getCount(); i++) {
        P.getElement(i, e);
        pos.push(...xform(M, e[0], e[1], e[2], 1));
        N.getElement(i, f);
        const w = xform(M, f[0], f[1], f[2], 0);
        const l = Math.hypot(w[0], w[1], w[2]) || 1;
        nrm.push(w[0] / l, w[1] / l, w[2] / l);
        T.getElement(i, t);
        uv.push(t[0], t[1]);
      }
      const I = prim.getIndices().getArray();
      for (let k = 0; k < I.length; k += 3) {
        if (flip) idx.push(base + I[k], base + I[k + 2], base + I[k + 1]);
        else idx.push(base + I[k], base + I[k + 1], base + I[k + 2]);
      }
    }
  }
  const g = await simplifyTextured({ pos, nrm, uv, idx }, p.tris, p.id);
  // Gốc ở giữa đáy, phóng theo chiều cao (hoặc cạnh dài nhất), xoay quanh Y.
  let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < g.pos.length; i += 3) for (let k = 0; k < 3; k++) {
    mn[k] = Math.min(mn[k], g.pos[i + k]);
    mx[k] = Math.max(mx[k], g.pos[i + k]);
  }
  const s = p.height ? p.height / (mx[1] - mn[1]) : p.length ? p.length / Math.max(mx[0] - mn[0], mx[2] - mn[2]) : 1;
  const cx = (mn[0] + mx[0]) / 2, cz = (mn[2] + mx[2]) / 2;
  const a = ((p.rotY ?? 0) * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  for (let i = 0; i < g.pos.length; i += 3) {
    const x = (g.pos[i] - cx) * s, y = (g.pos[i + 1] - mn[1]) * s - (p.sink ?? 0), z = (g.pos[i + 2] - cz) * s;
    g.pos[i] = x * ca + z * sa;
    g.pos[i + 1] = y;
    g.pos[i + 2] = -x * sa + z * ca;
    const nx = g.nrm[i], nz = g.nrm[i + 2];
    g.nrm[i] = nx * ca + nz * sa;
    g.nrm[i + 2] = -nx * sa + nz * ca;
  }
  return { ...g, image: Buffer.from(texture.getImage()), size: [(mx[0] - mn[0]) * s, (mx[1] - mn[1]) * s, (mx[2] - mn[2]) * s] };
}

/**
 * Hàn đỉnh trùng vị trí và UV (pháp tuyến cộng dồn), rồi giảm lưới có tính UV (simplifyWithAttributes) tới số
 * tam giác đích, nới sai số dần nếu chưa tới; vẫn chưa tới thì giảm thô (simplifySloppy). Bỏ đỉnh thừa.
 */
async function simplifyTextured(m, target, id) {
  const { MeshoptSimplifier } = req('meshoptimizer');
  await MeshoptSimplifier.ready;
  const map = new Map();
  const W = { pos: [], nrm: [], uv: [] };
  const remap = new Uint32Array(m.pos.length / 3);
  for (let i = 0; i < remap.length; i++) {
    const key = `${m.pos[i * 3].toFixed(5)},${m.pos[i * 3 + 1].toFixed(5)},${m.pos[i * 3 + 2].toFixed(5)}|${m.uv[i * 2].toFixed(5)},${m.uv[i * 2 + 1].toFixed(5)}`;
    let j = map.get(key);
    if (j === undefined) {
      j = W.pos.length / 3;
      map.set(key, j);
      W.pos.push(m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]);
      W.nrm.push(0, 0, 0);
      W.uv.push(m.uv[i * 2], m.uv[i * 2 + 1]);
    }
    for (let k = 0; k < 3; k++) W.nrm[j * 3 + k] += m.nrm[i * 3 + k];
    remap[i] = j;
  }
  for (let j = 0; j < W.nrm.length / 3; j++) {
    const l = Math.hypot(W.nrm[j * 3], W.nrm[j * 3 + 1], W.nrm[j * 3 + 2]) || 1;
    for (let k = 0; k < 3; k++) W.nrm[j * 3 + k] /= l;
  }
  const idx = new Uint32Array(m.idx.length);
  for (let i = 0; i < idx.length; i++) idx[i] = remap[m.idx[i]];
  const before = idx.length / 3;
  const P = new Float32Array(W.pos), A = new Float32Array(W.uv);
  const want = Math.min(idx.length, target * 3);
  let res = idx;
  if (want < idx.length) {
    // Lần lượt: giữ đường nối UV, rồi cho phép gộp qua đường nối (Permissive, vẫn tính sai số UV), cuối cùng giảm thô.
    outer: for (const flags of [['Prune'], ['Prune', 'Permissive']]) {
      for (const err of [0.01, 0.03, 0.08, 0.2, 0.5]) {
        [res] = MeshoptSimplifier.simplifyWithAttributes(idx, P, 3, A, 2, [0.5, 0.5], null, want, err, flags);
        if (res.length <= want * 1.08) break outer;
      }
      console.log(`  ${id}: giảm (${flags.join('+')}) dừng ở ${res.length / 3}`);
    }
    if (res.length > want * 1.08) {
      console.log(`  ${id}: giảm thô`);
      [res] = MeshoptSimplifier.simplifySloppy(idx, P, 3, null, want, 0.5);
    }
  }
  const used = new Map();
  const C = { pos: [], nrm: [], uv: [], idx: [] };
  for (const i of res) {
    let j = used.get(i);
    if (j === undefined) {
      j = C.pos.length / 3;
      used.set(i, j);
      C.pos.push(W.pos[i * 3], W.pos[i * 3 + 1], W.pos[i * 3 + 2]);
      C.nrm.push(W.nrm[i * 3], W.nrm[i * 3 + 1], W.nrm[i * 3 + 2]);
      C.uv.push(W.uv[i * 2], W.uv[i * 2 + 1]);
    }
    C.idx.push(j);
  }
  console.log(`  ${id}: ${before} -> ${C.idx.length / 3} tam giác, ${C.pos.length / 3} đỉnh`);
  return C;
}

/**
 * Xếp ô vuông vào các atlas vuông cạnh A (ô lớn trước, lấp theo lưới của từng cỡ). Trả { atlas, x, y, size }.
 */
function packAtlas(sizes, A) {
  const order = sizes.map((s, i) => [s, i]).sort((a, b) => b[0] - a[0]);
  const atlases = [];
  const out = new Array(sizes.length);
  for (const [s, i] of order) {
    let placed = false;
    for (let k = 0; k < atlases.length && !placed; k++) {
      const used = atlases[k];
      for (let y = 0; y + s <= A && !placed; y += s) for (let x = 0; x + s <= A && !placed; x += s) {
        if (used.some((r) => x < r.x + r.s && r.x < x + s && y < r.y + r.s && r.y < y + s)) continue;
        used.push({ x, y, s });
        out[i] = { atlas: k, x, y, size: s };
        placed = true;
      }
    }
    if (!placed) {
      atlases.push([{ x: 0, y: 0, s }]);
      out[i] = { atlas: atlases.length - 1, x: 0, y: 0, size: s };
    }
  }
  // Cắt chiều cao mỗi atlas về lũy thừa 2 nhỏ nhất còn chứa hết các ô.
  const heights = atlases.map((used) => {
    const h = Math.max(...used.map((r) => r.y + r.s));
    let p = 1;
    while (p < h) p *= 2;
    return p;
  });
  return { cells: out, count: atlases.length, heights };
}

/**
 * Đạo cụ Meshy: giảm lưới, thu texture về cỡ ô (hạ tông theo món), gom vào atlas webp
 * (public/assets/env/camp/camp_atlas<k>.webp), đổi UV về ô của món. Mỗi món thành lưới "<id>@tex<k>"
 * (POSITION, NORMAL, TEXCOORD_0) trong camp_kit.glb.
 */
async function buildMeshyPieces(out, buf, scene, report) {
  const M = config.meshy;
  if (!M || !M.pieces.length) return;
  const A = M.atlasSize;
  const loaded = [];
  for (const p of M.pieces) loaded.push(await loadMeshyPiece(p));
  const { cells, count, heights } = packAtlas(M.pieces.map((p) => p.tex), A);
  const layers = Array.from({ length: count }, () => []);
  for (let i = 0; i < M.pieces.length; i++) {
    const p = M.pieces[i], g = loaded[i], c = cells[i];
    const pad = Math.max(4, Math.round(c.size / 64));
    const inner = c.size - pad * 2;
    const gr = { ...M.grade, ...(p.grade || {}) };
    // Thu nhỏ, hạ tông (độ sáng, độ bão hòa), rồi đặt vào ô có viền đệm lặp mép (đỡ lem khi thu mipmap).
    const img = await sharp(g.image).resize(inner, inner, { fit: 'fill' }).modulate({ brightness: gr.val ?? 1, saturation: gr.sat ?? 1 }).removeAlpha().png().toBuffer();
    const padded = await sharp(img).extend({ top: pad, bottom: pad, left: pad, right: pad, extendWith: 'copy' }).png().toBuffer();
    layers[c.atlas].push({ input: padded, left: c.x, top: c.y });
    const uv = new Float32Array(g.uv.length);
    for (let k = 0; k < g.uv.length; k += 2) {
      const u = Math.min(1, Math.max(0, g.uv[k])), v = Math.min(1, Math.max(0, g.uv[k + 1]));
      uv[k] = (c.x + pad + u * inner) / A;
      uv[k + 1] = (c.y + pad + v * inner) / heights[c.atlas];
    }
    const nV = g.pos.length / 3;
    const prim = out.createPrimitive()
      .setAttribute('POSITION', out.createAccessor().setType('VEC3').setArray(new Float32Array(g.pos)).setBuffer(buf))
      .setAttribute('NORMAL', out.createAccessor().setType('VEC3').setArray(new Float32Array(g.nrm)).setBuffer(buf))
      .setAttribute('TEXCOORD_0', out.createAccessor().setType('VEC2').setArray(uv).setBuffer(buf))
      .setIndices(out.createAccessor().setType('SCALAR').setArray(nV > 65535 ? new Uint32Array(g.idx) : new Uint16Array(g.idx)).setBuffer(buf));
    const name = `${p.id}@tex${c.atlas}`;
    scene.addChild(out.createNode(name).setMesh(out.createMesh(name).addPrimitive(prim)));
    report.push(`${p.id.padEnd(12)} tex${c.atlas}:${g.idx.length / 3} ô ${c.size}`.padEnd(41) + ` ${g.size.map((v) => v.toFixed(2)).join('x')} m`);
  }
  for (let k = 0; k < count; k++) {
    const file = path.join(envOut, `camp_atlas${k}.webp`);
    await sharp({ create: { width: A, height: heights[k], channels: 3, background: { r: 20, g: 18, b: 18 } } })
      .composite(layers[k]).webp({ quality: M.webpQuality ?? 80 }).toFile(file);
    console.log(`=> ${path.relative(projectRoot, file)} ${(fs.statSync(file).size / 1024).toFixed(0)} KiB`);
  }
}

async function buildKit() {
  const { Document } = req('@gltf-transform/core');
  const out = new Document();
  const buf = out.createBuffer();
  const scene = out.createScene('camp');
  const report = [];
  const pieces = new Map();
  fs.mkdirSync(envOut, { recursive: true });
  await buildMeshyPieces(out, buf, scene, report);
  for (const p of config.pieces) {
    const layers = await loadPiece(p);
    pieces.set(p.id, layers);
    const parts = [];
    for (const [k, L] of Object.entries(layers)) {
      if (L.tris === 0) continue;
      const b = toBuffers(L);
      const prim = out.createPrimitive()
        .setAttribute('POSITION', out.createAccessor().setType('VEC3').setArray(b.pos).setBuffer(buf))
        .setAttribute('NORMAL', out.createAccessor().setType('VEC3').setArray(b.nrm).setBuffer(buf))
        .setAttribute('COLOR_0', out.createAccessor().setType('VEC4').setArray(b.col).setNormalized(true).setBuffer(buf))
        .setIndices(out.createAccessor().setType('SCALAR').setArray(b.idx).setBuffer(buf));
      const name = k === 'solid' ? p.id : `${p.id}@${k}`;
      const mesh = out.createMesh(name).addPrimitive(prim);
      scene.addChild(out.createNode(name).setMesh(mesh));
      parts.push(`${k}:${L.tris}`);
    }
    let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const q of layers.solid.pos) for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], q[i]);
      max[i] = Math.max(max[i], q[i]);
    }
    report.push(`${p.id.padEnd(12)} ${parts.join(' ').padEnd(28)} ${max.map((v, i) => (v - min[i]).toFixed(2)).join('x')} m`);
  }
  fs.mkdirSync(envOut, { recursive: true });
  const file = path.join(envOut, 'camp_kit.glb');
  await out.transform(quantize(QUANT));
  await io.write(file, out);
  console.log(report.join('\n'));
  console.log(`=> ${path.relative(projectRoot, file)} ${(fs.statSync(file).size / 1024).toFixed(0)} KiB`);
  return pieces;
}

// ---------- nhân vật phụ ----------

function hexColor(h) {
  const v = parseInt(h.replace('#', ''), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

function invert(m) {
  const inv = new Array(16);
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  const d = 1 / det;
  inv[0] = (a11 * b11 - a12 * b10 + a13 * b09) * d; inv[1] = (a02 * b10 - a01 * b11 - a03 * b09) * d;
  inv[2] = (a31 * b05 - a32 * b04 + a33 * b03) * d; inv[3] = (a22 * b04 - a21 * b05 - a23 * b03) * d;
  inv[4] = (a12 * b08 - a10 * b11 - a13 * b07) * d; inv[5] = (a00 * b11 - a02 * b08 + a03 * b07) * d;
  inv[6] = (a32 * b02 - a30 * b05 - a33 * b01) * d; inv[7] = (a20 * b05 - a22 * b02 + a23 * b01) * d;
  inv[8] = (a10 * b10 - a11 * b08 + a13 * b06) * d; inv[9] = (a01 * b08 - a00 * b10 - a03 * b06) * d;
  inv[10] = (a30 * b04 - a31 * b02 + a33 * b00) * d; inv[11] = (a21 * b02 - a20 * b04 - a23 * b00) * d;
  inv[12] = (a11 * b07 - a10 * b09 - a12 * b06) * d; inv[13] = (a00 * b09 - a01 * b07 + a02 * b06) * d;
  inv[14] = (a31 * b01 - a30 * b03 - a32 * b00) * d; inv[15] = (a20 * b03 - a21 * b01 + a22 * b00) * d;
  return inv;
}

function ibmOf(skin, i) {
  const a = skin.getInverseBindMatrices();
  return Array.from(a.getElement(i, new Array(16)));
}

/**
 * Lấy mọi primitive của các lưới da cần giữ thành mảng đỉnh chung: vị trí, pháp tuyến, khớp (theo tên xương),
 * trọng số, màu (màu vật liệu, có thể thay theo bảng màu, rồi hạ tông).
 */
function collectSkinned(doc, nodeNames, palette, gradeSpec, dropPrims, out, retarget) {
  const root = doc.getRoot();
  for (const name of nodeNames) {
    const node = root.listNodes().find((x) => x.getName() === name);
    if (!node || !node.getMesh() || !node.getSkin()) throw new Error(`không thấy lưới da ${name}`);
    const skin = node.getSkin();
    const joints = skin.listJoints().map((j) => j.getName());
    for (const prim of node.getMesh().listPrimitives()) {
      const matName = prim.getMaterial() ? prim.getMaterial().getName() : '';
      if ((dropPrims || []).some((d) => d.node === name && d.material === matName)) continue;
      let c = palette[matName] ? hexColor(palette[matName]) : (() => {
        const f = prim.getMaterial() ? prim.getMaterial().getBaseColorFactor() : [1, 1, 1, 1];
        return [toSrgb(f[0]), toSrgb(f[1]), toSrgb(f[2])];
      })();
      c = grade(c, gradeSpec);
      const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL');
      const J = prim.getAttribute('JOINTS_0'), W = prim.getAttribute('WEIGHTS_0');
      const base = out.pos.length / 3;
      const e = [0, 0, 0, 0], jj = [0, 0, 0, 0], ww = [0, 0, 0, 0];
      for (let i = 0; i < P.getCount(); i++) {
        let p = P.getElement(i, [0, 0, 0]);
        let nn = N.getElement(i, [0, 0, 0]);
        J.getElement(i, jj);
        W.getElement(i, ww);
        if (retarget) [p, nn] = retarget(p, nn, jj, ww, joints);
        out.pos.push(...p);
        out.nrm.push(...nn);
        out.col.push(...c);
        for (let k = 0; k < 4; k++) out.jnt.push(ww[k] > 0 ? out.jointIndex(joints[jj[k]]) : 0);
        out.wgt.push(...ww);
      }
      const idx = prim.getIndices().getArray();
      for (let t = 0; t < idx.length; t++) out.idx.push(base + idx[t]);
      void e;
    }
  }
}

/**
 * Giảm lưới nhân vật: hàn đỉnh trùng vị trí, màu, khớp (bỏ qua pháp tuyến, cộng dồn rồi chuẩn hóa), rồi để
 * meshoptimizer gộp cạnh tới tỉ lệ tam giác mong muốn. Lưới gốc tách đỉnh theo mặt nên không hàn thì gần
 * như không giảm được.
 */
async function simplifyNpc(out, ratio) {
  const { MeshoptSimplifier } = req('meshoptimizer');
  await MeshoptSimplifier.ready;
  const map = new Map();
  const remap = new Uint32Array(out.pos.length / 3);
  const W = { pos: [], nrm: [], col: [], jnt: [], wgt: [] };
  for (let i = 0; i < remap.length; i++) {
    const key = [0, 1, 2].map((k) => out.pos[i * 3 + k].toFixed(6)).join(',') + '|' + [0, 1, 2].map((k) => out.col[i * 3 + k].toFixed(3)).join(',') + '|' + out.jnt.slice(i * 4, i * 4 + 4).join(',');
    let j = map.get(key);
    if (j === undefined) {
      j = W.pos.length / 3;
      map.set(key, j);
      W.pos.push(out.pos[i * 3], out.pos[i * 3 + 1], out.pos[i * 3 + 2]);
      W.nrm.push(0, 0, 0);
      W.col.push(out.col[i * 3], out.col[i * 3 + 1], out.col[i * 3 + 2]);
      W.jnt.push(...out.jnt.slice(i * 4, i * 4 + 4));
      W.wgt.push(...out.wgt.slice(i * 4, i * 4 + 4));
    }
    for (let k = 0; k < 3; k++) W.nrm[j * 3 + k] += out.nrm[i * 3 + k];
    remap[i] = j;
  }
  for (let j = 0; j < W.nrm.length / 3; j++) {
    const l = Math.hypot(W.nrm[j * 3], W.nrm[j * 3 + 1], W.nrm[j * 3 + 2]) || 1;
    for (let k = 0; k < 3; k++) W.nrm[j * 3 + k] /= l;
  }
  const idx = new Uint32Array(out.idx.map((i) => remap[i]));
  const target = Math.floor((idx.length * ratio) / 3) * 3;
  const [res] = MeshoptSimplifier.simplify(idx, new Float32Array(W.pos), 3, target, 0.02, []);
  // Bỏ đỉnh không còn tam giác nào dùng.
  const used = new Map();
  const C = { pos: [], nrm: [], col: [], jnt: [], wgt: [], idx: [] };
  for (const i of res) {
    let j = used.get(i);
    if (j === undefined) {
      j = C.pos.length / 3;
      used.set(i, j);
      C.pos.push(...W.pos.slice(i * 3, i * 3 + 3));
      C.nrm.push(...W.nrm.slice(i * 3, i * 3 + 3));
      C.col.push(...W.col.slice(i * 3, i * 3 + 3));
      C.jnt.push(...W.jnt.slice(i * 4, i * 4 + 4));
      C.wgt.push(...W.wgt.slice(i * 4, i * 4 + 4));
    }
    C.idx.push(j);
  }
  const before = out.idx.length / 3;
  Object.assign(out, C);
  console.log(`  giảm lưới ${before} -> ${C.idx.length / 3} tam giác, ${C.pos.length / 3} đỉnh`);
}

async function buildNpc(n) {
  const src = config.sources[n.src];
  const doc = await io.read(path.join(dlDir, src.dir, n.file));
  const root = doc.getRoot();
  const first = root.listNodes().find((x) => x.getName() === n.keep[0]);
  const skin = first.getSkin();
  const jointNames = skin.listJoints().map((j) => j.getName());
  const out = {
    pos: [], nrm: [], col: [], jnt: [], wgt: [], idx: [],
    jointIndex(name) {
      const i = jointNames.indexOf(name);
      if (i < 0) throw new Error(`${n.id}: xương ${name} không có trong bộ xương đích`);
      return i;
    },
  };
  collectSkinned(doc, n.keep, n.palette || {}, n.grade, n.dropPrims, out, null);

  // Ghép lưới da từ model khác cùng bộ xương (ba lô): đổi đỉnh từ không gian bind của nguồn sang đích
  // theo từng xương có trọng số, rồi trộn theo trọng số.
  for (const g of n.graft || []) {
    const other = await io.read(path.join(dlDir, src.dir, g.file));
    const oskin = other.getRoot().listNodes().find((x) => x.getName() === g.node).getSkin();
    const ojoints = oskin.listJoints().map((j) => j.getName());
    const cache = new Map();
    const xf = (jName) => {
      if (!cache.has(jName)) {
        const si = ojoints.indexOf(jName), ti = jointNames.indexOf(jName);
        cache.set(jName, mul(invert(ibmOf(skin, ti)), ibmOf(oskin, si)));
      }
      return cache.get(jName);
    };
    const retarget = (p, nn, jj, ww, joints) => {
      const rp = [0, 0, 0], rn = [0, 0, 0];
      for (let k = 0; k < 4; k++) {
        if (ww[k] <= 0) continue;
        const M = xf(joints[jj[k]]);
        const a = xform(M, p[0], p[1], p[2], 1), b = xform(M, nn[0], nn[1], nn[2], 0);
        for (let i = 0; i < 3; i++) {
          rp[i] += a[i] * ww[k];
          rn[i] += b[i] * ww[k];
        }
      }
      const l = Math.hypot(rn[0], rn[1], rn[2]) || 1;
      return [rp, [rn[0] / l, rn[1] / l, rn[2] / l]];
    };
    collectSkinned(other, [g.node], n.palette || {}, n.grade, null, out, retarget);
  }

  if (n.simplify && n.simplify < 1) await simplifyNpc(out, n.simplify);

  // Một primitive, một vật liệu trắng, màu ở đỉnh (VEC3 để Babylon không bật trộn alpha).
  const buf = root.listBuffers()[0];
  const mat = doc.createMaterial(`${n.id}_mat`).setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(1);
  const count = out.pos.length / 3;
  const prim = doc.createPrimitive()
    .setMaterial(mat)
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(out.pos)).setBuffer(buf))
    .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(out.nrm)).setBuffer(buf))
    .setAttribute('COLOR_0', doc.createAccessor().setType('VEC3').setArray(new Float32Array(out.col)).setBuffer(buf))
    .setAttribute('JOINTS_0', doc.createAccessor().setType('VEC4').setArray(new Uint8Array(out.jnt)).setBuffer(buf))
    .setAttribute('WEIGHTS_0', doc.createAccessor().setType('VEC4').setArray(new Float32Array(out.wgt)).setBuffer(buf))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(count > 65535 ? new Uint32Array(out.idx) : new Uint16Array(out.idx)).setBuffer(buf));
  const mesh = doc.createMesh(`${n.id}_body`).addPrimitive(prim);
  first.setMesh(mesh).setName(`${n.id}_body`);
  // Bỏ mọi lưới khác (lưới da đã gộp, vũ khí, phụ kiện thừa).
  for (const node of root.listNodes()) {
    if (node === first || !node.getMesh()) continue;
    node.setMesh(null);
    node.dispose();
  }

  // Clip: chỉ giữ các clip cần, đổi tên thành khóa.
  const wanted = new Map(Object.entries(n.clips).map(([k, v]) => [v, k]));
  for (const anim of root.listAnimations()) {
    const key = wanted.get(anim.getName());
    if (key) {
      anim.setName(key);
      continue;
    }
    for (const c of anim.listChannels()) c.dispose();
    for (const s of anim.listSamplers()) s.dispose();
    anim.dispose();
  }
  if (root.listAnimations().length !== wanted.size) throw new Error(`${n.id}: thiếu clip`);

  await doc.transform(dedup(), resample({ tolerance: 1e-4 }), prune({ keepLeaves: true }));
  const scene = root.getDefaultScene() || root.listScenes()[0];
  const bb = getBounds(scene);
  await doc.transform(quantize(QUANT), unpartition());
  fs.mkdirSync(npcOut, { recursive: true });
  const file = path.join(npcOut, `${n.id}.glb`);
  await io.write(file, doc);
  console.log(`${n.id.padEnd(9)} tris ${out.idx.length / 3} clips ${root.listAnimations().map((x) => x.getName()).join(',')} height ${(bb.max[1] - bb.min[1]).toFixed(3)} => ${(fs.statSync(file).size / 1024).toFixed(0)} KiB`);
  return { file: `${n.id}.glb`, height: +(bb.max[1] - bb.min[1]).toFixed(3) };
}

/**
 * Nhân vật phụ từ mẫu Meshy đã rig và thêm động tác trên trang Meshy (một GLB có lưới da, texture màu, các
 * clip; clip có thể nằm ở file khác cùng bộ xương). Chỉ giữ các clip trong `clips` (đổi tên thành khóa),
 * bỏ texture pháp tuyến, kim loại, che khuất (vật liệu chia bậc của game chỉ dùng màu), thu texture màu về
 * `tex` cạnh, nén webp, nén lưới, ghi public/assets/npc/<id>.glb.
 */
async function buildMeshyNpc(n) {
  const { EXTTextureWebP } = req('@gltf-transform/extensions');
  const dir = path.join(meshyDl, n.dir);
  const doc = await io.read(path.join(dir, n.file));
  const root = doc.getRoot();
  const buf = root.listBuffers()[0];
  const nodeByName = new Map(root.listNodes().map((x) => [x.getName(), x]));
  const keep = new Map();
  for (const [key, spec] of Object.entries(n.clips)) {
    let anim;
    if (!spec.file || spec.file === n.file) {
      const list = root.listAnimations();
      anim = spec.anim !== undefined ? list.find((a) => a.getName() === spec.anim) : list[spec.index ?? 0];
    } else {
      // Chép clip từ file khác: kênh nhắm node cùng tên trong file chính.
      const other = await io.read(path.join(dir, spec.file));
      const list = other.getRoot().listAnimations();
      const src = spec.anim !== undefined ? list.find((a) => a.getName() === spec.anim) : list[spec.index ?? 0];
      if (!src) throw new Error(`${n.id}: không thấy clip ${key} trong ${spec.file}`);
      anim = doc.createAnimation(key);
      for (const ch of src.listChannels()) {
        const target = ch.getTargetNode() && nodeByName.get(ch.getTargetNode().getName());
        if (!target) continue;
        const s = ch.getSampler();
        const copy = (a) => doc.createAccessor().setType(a.getType()).setArray(a.getArray().slice()).setBuffer(buf);
        const sampler = doc.createAnimationSampler().setInput(copy(s.getInput())).setOutput(copy(s.getOutput())).setInterpolation(s.getInterpolation());
        anim.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(target).setTargetPath(ch.getTargetPath()).setSampler(sampler));
      }
    }
    if (!anim) throw new Error(`${n.id}: không thấy clip ${key}`);
    keep.set(anim, key);
  }
  for (const anim of root.listAnimations()) {
    if (keep.has(anim)) {
      anim.setName(keep.get(anim));
      continue;
    }
    for (const c of anim.listChannels()) c.dispose();
    for (const s of anim.listSamplers()) s.dispose();
    anim.dispose();
  }
  // Texture: chỉ giữ màu, thu nhỏ, webp.
  doc.createExtension(EXTTextureWebP).setRequired(true);
  for (const mat of root.listMaterials()) {
    for (const t of [mat.getNormalTexture(), mat.getMetallicRoughnessTexture(), mat.getOcclusionTexture(), mat.getEmissiveTexture()]) if (t) t.dispose();
    mat.setMetallicFactor(0).setRoughnessFactor(1).setEmissiveFactor([0, 0, 0]);
    const tex = mat.getBaseColorTexture();
    if (!tex) continue;
    const gr = n.grade || {};
    const img = await sharp(Buffer.from(tex.getImage())).resize(n.tex, n.tex, { fit: 'fill' }).modulate({ brightness: gr.val ?? 1, saturation: gr.sat ?? 1 }).webp({ quality: n.webpQuality ?? 82 }).toBuffer();
    tex.setImage(new Uint8Array(img)).setMimeType('image/webp').setURI(`${n.id}.webp`);
  }
  await doc.transform(dedup(), resample({ tolerance: 1e-4 }), prune({ keepLeaves: true }));
  const scene = root.getDefaultScene() || root.listScenes()[0];
  const bb = getBounds(scene);
  await doc.transform(quantize(QUANT), unpartition());
  fs.mkdirSync(npcOut, { recursive: true });
  const file = path.join(npcOut, `${n.id}.glb`);
  await io.write(file, doc);
  let tris = 0;
  for (const m of root.listMeshes()) for (const p of m.listPrimitives()) tris += p.getIndices().getCount() / 3;
  console.log(`${n.id.padEnd(9)} tris ${tris} clips ${root.listAnimations().map((x) => `${x.getName()}`).join(',')} height ${(bb.max[1] - bb.min[1]).toFixed(3)} => ${(fs.statSync(file).size / 1024).toFixed(0)} KiB`);
  return { file: `${n.id}.glb`, height: +(bb.max[1] - bb.min[1]).toFixed(3) };
}

(async () => {
  if (only !== 'npc') await buildKit();
  if (only !== 'kit') {
    const manifest = { version: 1, npcs: {} };
    for (const n of config.npcs) manifest.npcs[n.id] = n.src === 'meshy' ? await buildMeshyNpc(n) : await buildNpc(n);
    fs.writeFileSync(path.join(npcOut, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
