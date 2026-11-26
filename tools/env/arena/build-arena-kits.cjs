#!/usr/bin/env node
/*
 * Chuẩn hóa đạo cụ môi trường cho phòng đấu (ba bộ theo chapter: forest, crystal, sunken) thành
 * public/assets/env/arena/<theme>.glb.
 *
 * Mỗi bộ là một file GLB gồm nhiều lưới đặt tên theo khóa đạo cụ (wall, pillar, tree_a...). Mỗi lưới chỉ
 * có POSITION, NORMAL, COLOR_0 và TEXCOORD_0, không có texture:
 *   - Màu lấy từ texture bảng màu của KayKit (lấy mẫu theo UV ở từng đỉnh) hoặc từ màu vật liệu của
 *     Kenney, rồi đổi tông theo bảng trong file cấu hình (tối, ngả lam, kiểu vẽ tay).
 *   - TEXCOORD_0 là tọa độ chiếu hộp theo mét (chia 2), để lúc chạy phủ một texture vân đá xám lặp lên mọi
 *     đạo cụ bằng một vật liệu duy nhất.
 *   - Phần phát sáng (mũ nấm, tinh thể) tách thành lưới riêng tên <khóa>__glow (vật liệu "glow").
 *   - Gốc lưới: giữa đáy (x, z giữa hộp bao, y thấp nhất bằng 0), trừ khi cấu hình ghi "origin".
 *     Nút có "pivot" thì giữ điểm xoay ở translation của nút (cánh cổng xoay quanh bản lề).
 * Nhờ vậy lúc chạy mỗi khóa là một lưới nguồn dùng thin instance, cả bộ chung một vật liệu.
 *
 * Cách chạy (xem README.md cùng thư mục):
 *   node tools/env/arena/build-arena-kits.cjs --deps <thư mục có node_modules của @gltf-transform>
 *        --dungeon <thư mục .glb KayKit Dungeon Remastered> --halloween <thư mục .gltf KayKit Halloween Bits>
 *        --nature "<Kenney Nature Kit>/Models/GLTF format" --space "<Kenney Space Kit>/Models/GLTF format"
 *        [--only forest,crystal] [--out public/assets/env/arena]
 *
 * Script chỉ đọc file glTF và PNG như dữ liệu, không chạy mã nào từ file tải về.
 */
'use strict';
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const { createRequire } = require('module');

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  if (i >= 0 && i + 1 < process.argv.length) return process.argv[i + 1];
  return fallback;
}

const projectRoot = path.resolve(__dirname, '..', '..', '..');
const depsDir = arg('deps', process.env.GLTF_TOOLS_DIR);
if (!depsDir) {
  console.error('Thiếu --deps. Xem tools/env/arena/README.md');
  process.exit(1);
}
const req = createRequire(path.join(path.resolve(depsDir), 'package.json'));
const { NodeIO, Document } = req('@gltf-transform/core');
const { ALL_EXTENSIONS } = req('@gltf-transform/extensions');

const outDir = path.resolve(arg('out', path.join(projectRoot, 'public', 'assets', 'env', 'arena')));
const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'arena-kits.config.json'), 'utf8'));
const only = arg('only') ? arg('only').split(',') : null;
const packs = {};
for (const p of ['dungeon', 'halloween', 'nature', 'space']) packs[p] = arg(p);
// Mẫu cộng đồng Meshy đã tải (mỗi chủ đề đọc <meshy-dl>/<file> theo bảng "meshy" của chủ đề).
const meshyDl = arg('meshy-dl');

// ---------- Giải mã PNG (8 bit, không xen dòng) để lấy mẫu màu ----------
function decodePng(buf) {
  let off = 8;
  let w = 0, h = 0, ct = 0, bd = 0, inter = 0;
  const idat = [];
  let palette = null;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4); bd = data[8]; ct = data[9]; inter = data[12];
    } else if (type === 'PLTE') palette = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (bd !== 8 || inter !== 0) throw new Error(`PNG không hỗ trợ: bitdepth ${bd}, interlace ${inter}`);
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct];
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * ch;
  const px = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? px[y * stride + x - ch] : 0;
      const b = y > 0 ? px[(y - 1) * stride + x] : 0;
      const c = x >= ch && y > 0 ? px[(y - 1) * stride + x - ch] : 0;
      let v = src[x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      px[y * stride + x] = v & 255;
    }
  }
  return {
    w, h,
    /** RGB 0..1 (giá trị sRGB như trong ảnh). */
    sample(u, v) {
      const x = Math.min(w - 1, Math.max(0, Math.floor((((u % 1) + 1) % 1) * w)));
      const y = Math.min(h - 1, Math.max(0, Math.floor((((v % 1) + 1) % 1) * h)));
      const i = y * stride + x * ch;
      if (ct === 3) {
        const k = px[i] * 3;
        return [palette[k] / 255, palette[k + 1] / 255, palette[k + 2] / 255];
      }
      if (ch <= 2) return [px[i] / 255, px[i] / 255, px[i] / 255];
      return [px[i] / 255, px[i + 1] / 255, px[i + 2] / 255];
    },
  };
}

// ---------- Toán ma trận 4x4 (cột trước, như glTF) ----------
function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
function xformP(m, x, y, z) {
  return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
}
function det3(m) {
  return m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);
}
/** Pháp tuyến qua nghịch đảo chuyển vị của phần 3x3 (dùng ma trận phụ hợp, bỏ hệ số định thức). */
function xformN(m, x, y, z) {
  const a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
  const nx = (e * i - f * h) * x + (f * g - d * i) * y + (d * h - e * g) * z;
  const ny = (c * h - b * i) * x + (a * i - c * g) * y + (b * g - a * h) * z;
  const nz = (b * f - c * e) * x + (c * d - a * f) * y + (a * e - b * d) * z;
  const l = Math.hypot(nx, ny, nz) || 1;
  const s = det3(m) < 0 ? -1 : 1;
  return [(nx / l) * s, (ny / l) * s, (nz / l) * s];
}

const lin2srgb = (c) => Math.pow(Math.max(0, c), 1 / 2.2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const meshy = meshyDl ? require('./meshyPieces.cjs').createMeshyBuilder(req, io, meshyDl) : null;
const docCache = new Map();
const pngCache = new Map();

async function loadSource(src) {
  const [pack, file] = src.split('/');
  const dir = packs[pack];
  if (!dir) throw new Error(`Thiếu tham số --${pack} (cần cho ${src})`);
  const full = path.join(dir, file);
  if (!docCache.has(full)) docCache.set(full, await io.read(full));
  return docCache.get(full);
}

/**
 * Gom các primitive của một nguồn (lọc theo tên nút) thành danh sách tam giác đã biến đổi ra không gian
 * gốc của file, kèm màu đỉnh. Trả về { solid, glow }, mỗi cái là { pos, nrm, col, idx }.
 */
function collect(doc, spec) {
  const out = { solid: newGeo(), glow: newGeo() };
  const scene = doc.getRoot().getDefaultScene() || doc.getRoot().listScenes()[0];
  const want = spec.nodes ? new Set(spec.nodes) : null;
  const skip = new Set(spec.excludeNodes || []);
  let pivot = null;
  const visit = (node, parentM, inside) => {
    const name = node.getName();
    if (skip.has(name)) return;
    const M = mul(parentM, node.getMatrix());
    const take = inside || !want || want.has(name);
    if (take && spec.pivotNode === name) pivot = [M[12], M[13], M[14]];
    const mesh = node.getMesh();
    if (mesh && take) for (const prim of mesh.listPrimitives()) addPrim(out, prim, M, spec);
    for (const ch of node.listChildren()) visit(ch, M, take && !!want);
  };
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const n of scene.listChildren()) visit(n, I, false);
  return { ...out, pivot };
}

function newGeo() {
  return { pos: [], nrm: [], col: [], idx: [] };
}

function addPrim(out, prim, M, spec) {
  const mat = prim.getMaterial();
  const mname = mat ? mat.getName() : '';
  if ((spec.excludeMaterials || []).includes(mname)) return;
  const glow = (spec.glow || []).includes(mname);
  const geo = glow ? out.glow : out.solid;
  const P = prim.getAttribute('POSITION');
  const N = prim.getAttribute('NORMAL');
  const UV = prim.getAttribute('TEXCOORD_0');
  const C = prim.getAttribute('COLOR_0');
  const base = geo.pos.length / 3;
  let tex = null;
  if (mat && mat.getBaseColorTexture() && UV) {
    const img = mat.getBaseColorTexture();
    if (!pngCache.has(img)) pngCache.set(img, decodePng(Buffer.from(img.getImage())));
    tex = pngCache.get(img);
  }
  const f = mat ? mat.getBaseColorFactor() : [1, 1, 1, 1];
  const override = spec.colors && spec.colors[mname];
  const tint = spec.tint || [1, 1, 1];
  const v = [], n = [], uv = [], c = [];
  for (let i = 0; i < P.getCount(); i++) {
    P.getElement(i, v);
    const p = xformP(M, v[0], v[1], v[2]);
    let nn = [0, 1, 0];
    if (N) {
      N.getElement(i, n);
      nn = xformN(M, n[0], n[1], n[2]);
    }
    let rgb;
    if (override) rgb = override.slice(0, 3);
    else if (tex) {
      UV.getElement(i, uv);
      const s = tex.sample(uv[0], uv[1]);
      rgb = [s[0] * lin2srgb(f[0]), s[1] * lin2srgb(f[1]), s[2] * lin2srgb(f[2])];
    } else {
      rgb = [lin2srgb(f[0]), lin2srgb(f[1]), lin2srgb(f[2])];
      if (C) {
        C.getElement(i, c);
        rgb = [rgb[0] * c[0], rgb[1] * c[1], rgb[2] * c[2]];
      }
    }
    geo.pos.push(...p);
    geo.nrm.push(...nn);
    geo.col.push(rgb[0] * tint[0], rgb[1] * tint[1], rgb[2] * tint[2]);
  }
  const I = prim.getIndices();
  const flip = det3(M) < 0;
  const cnt = I ? I.getCount() : P.getCount();
  for (let i = 0; i < cnt; i += 3) {
    const a = I ? I.getScalar(i) : i, b = I ? I.getScalar(i + 1) : i + 1, cc = I ? I.getScalar(i + 2) : i + 2;
    if (flip) geo.idx.push(base + a, base + cc, base + b);
    else geo.idx.push(base + a, base + b, base + cc);
  }
}

/** Gom nhiều nguồn ("parts" trong cấu hình) vào một hình, mỗi nguồn có dời, xoay, tỉ lệ riêng. */
async function buildPart(spec) {
  const sources = spec.parts || [spec];
  const all = { solid: newGeo(), glow: newGeo() };
  let pivot = null;
  for (const s of sources) {
    if (s.lathe) {
      const g = lathe(s.lathe);
      appendGeo(s.lathe.glow ? all.glow : all.solid, s.lathe.flat ? flatten(g) : g, s);
      continue;
    }
    const doc = await loadSource(s.src);
    const g = collect(doc, s);
    if (g.pivot) pivot = g.pivot;
    appendGeo(all.solid, g.solid, s);
    appendGeo(all.glow, g.glow, s);
  }
  return { ...all, pivot };
}

/** Chép hình g vào out qua phép xoay quanh Y (độ), tỉ lệ và dời của nguồn. */
function appendGeo(out, g, s) {
  const sc = s.scale ? (Array.isArray(s.scale) ? s.scale : [s.scale, s.scale, s.scale]) : [1, 1, 1];
  const ry = ((s.rotY || 0) * Math.PI) / 180;
  const rx = ((s.rotX || 0) * Math.PI) / 180;
  const t = s.offset || [0, 0, 0];
  const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx);
  const base = out.pos.length / 3;
  for (let i = 0; i < g.pos.length; i += 3) {
    let x = g.pos[i] * sc[0], y = g.pos[i + 1] * sc[1], z = g.pos[i + 2] * sc[2];
    [y, z] = [y * cx - z * sx, y * sx + z * cx];
    [x, z] = [x * cy + z * sy, -x * sy + z * cy];
    out.pos.push(x + t[0], y + t[1], z + t[2]);
    let nx = g.nrm[i] / sc[0], ny = g.nrm[i + 1] / sc[1], nz = g.nrm[i + 2] / sc[2];
    [ny, nz] = [ny * cx - nz * sx, ny * sx + nz * cx];
    [nx, nz] = [nx * cy + nz * sy, -nx * sy + nz * cy];
    const l = Math.hypot(nx, ny, nz) || 1;
    out.nrm.push(nx / l, ny / l, nz / l);
    out.col.push(g.col[i], g.col[i + 1], g.col[i + 2]);
  }
  const flip = sc[0] * sc[1] * sc[2] < 0;
  for (let i = 0; i < g.idx.length; i += 3) {
    if (flip) out.idx.push(base + g.idx[i], base + g.idx[i + 2], base + g.idx[i + 1]);
    else out.idx.push(base + g.idx[i], base + g.idx[i + 1], base + g.idx[i + 2]);
  }
}

/**
 * Lưới tròn xoay quanh trục Y từ biên dạng [[bán kính, cao], ...] (chuông), tô một màu.
 * Hình tự dựng, không lấy từ gói nào.
 */
function lathe(L) {
  const seg = L.segments || 16;
  // Biên dạng đi từ trên xuống thì đảo lại để mặt luôn quay ra ngoài.
  const prof = L.profile[L.profile.length - 1][1] < L.profile[0][1] ? [...L.profile].reverse() : L.profile;
  const g = newGeo();
  for (let k = 0; k < prof.length; k++) {
    const [r, y] = prof[k];
    const prev = prof[Math.max(0, k - 1)], next = prof[Math.min(prof.length - 1, k + 1)];
    // Pháp tuyến biên dạng: vuông góc với tiếp tuyến (dr, dy).
    const dr = next[0] - prev[0], dy = next[1] - prev[1];
    let pnr = dy, pny = -dr;
    const l = Math.hypot(pnr, pny) || 1;
    pnr /= l; pny /= l;
    for (let s = 0; s <= seg; s++) {
      const a = (s / seg) * Math.PI * 2;
      g.pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
      g.nrm.push(Math.cos(a) * pnr, pny, Math.sin(a) * pnr);
      const shade = L.color;
      g.col.push(shade[0], shade[1], shade[2]);
    }
  }
  const row = seg + 1;
  for (let k = 0; k < prof.length - 1; k++) {
    for (let s = 0; s < seg; s++) {
      const a = k * row + s, b = a + 1, c = a + row, d = c + 1;
      g.idx.push(a, c, b, b, c, d);
    }
  }
  return g;
}

/** Tách đỉnh theo từng tam giác, pháp tuyến mặt phẳng (mặt cắt tinh thể sắc cạnh). */
function flatten(g) {
  const o = newGeo();
  for (let i = 0; i < g.idx.length; i += 3) {
    const v = [g.idx[i], g.idx[i + 1], g.idx[i + 2]].map((k) => [g.pos[k * 3], g.pos[k * 3 + 1], g.pos[k * 3 + 2]]);
    const e1 = v[1].map((x, k) => x - v[0][k]);
    const e2 = v[2].map((x, k) => x - v[0][k]);
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(n[0], n[1], n[2]);
    if (l < 1e-9) continue;
    n = n.map((x) => x / l);
    for (let k = 0; k < 3; k++) {
      const vi = g.idx[i + k];
      o.pos.push(...v[k]);
      o.nrm.push(...n);
      o.col.push(g.col[vi * 3], g.col[vi * 3 + 1], g.col[vi * 3 + 2]);
      o.idx.push(o.idx.length);
    }
  }
  return o;
}

function bounds(pos) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) {
    mn[k] = Math.min(mn[k], pos[i + k]);
    mx[k] = Math.max(mx[k], pos[i + k]);
  }
  return { mn, mx };
}

/** Đưa về gốc giữa đáy (hoặc pivot), co về chiều cao đích, tính UV chiếu hộp. */
function normalize(part, spec) {
  const both = part.solid.pos.concat(part.glow.pos);
  if (!both.length) throw new Error('trống');
  const b = bounds(both);
  let k = 1;
  if (spec.height) k = spec.height / (b.mx[1] - b.mn[1]);
  else if (spec.width) k = spec.width / (b.mx[0] - b.mn[0]);
  let o;
  if (part.pivot) o = part.pivot;
  else if (spec.origin === 'keep') o = [0, 0, 0];
  else o = [(b.mn[0] + b.mx[0]) / 2, b.mn[1] + (spec.sink || 0) / k, (b.mn[2] + b.mx[2]) / 2];
  for (const g of [part.solid, part.glow]) {
    g.uv = [];
    for (let i = 0; i < g.pos.length; i += 3) {
      for (let a = 0; a < 3; a++) g.pos[i + a] = (g.pos[i + a] - o[a]) * k;
      const ax = Math.abs(g.nrm[i]), ay = Math.abs(g.nrm[i + 1]), az = Math.abs(g.nrm[i + 2]);
      const [x, y, z] = [g.pos[i], g.pos[i + 1], g.pos[i + 2]];
      // Chiếu hộp theo trục trội của pháp tuyến đỉnh, 2 mét một vòng lặp texture.
      if (ay >= ax && ay >= az) g.uv.push(x * 0.5, z * 0.5);
      else if (ax >= az) g.uv.push(z * 0.5, y * 0.5);
      else g.uv.push(x * 0.5, y * 0.5);
    }
  }
  const nb = bounds(part.solid.pos.concat(part.glow.pos));
  return {
    size: nb.mx.map((v, i) => +(v - nb.mn[i]).toFixed(3)),
    tris: (part.solid.idx.length + part.glow.idx.length) / 3,
    // Điểm xoay ghi vào translation của nút (lúc chạy đọc lại làm bản lề).
    pivot: part.pivot ? part.pivot.map((v) => v * k) : null,
  };
}

async function buildTheme(theme, def) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const sceneOut = doc.createScene(theme);
  const mats = {
    solid: doc.createMaterial('solid').setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(1).setMetallicFactor(0),
    glow: doc.createMaterial('glow').setBaseColorFactor([1, 1, 1, 1]).setEmissiveFactor([1, 1, 1]),
  };
  const report = [];
  let total = 0;
  for (const [key, spec] of Object.entries(def.parts || {})) {
    let part;
    try {
      part = await buildPart(spec);
    } catch (e) {
      throw new Error(`${theme}.${key}: ${e.message}`);
    }
    const info = normalize(part, spec);
    total += info.tris;
    report.push(`${key.padEnd(18)} ${String(info.tris).padStart(5)} tam giác, cỡ ${info.size.join(' x ')}`);
    for (const kind of ['solid', 'glow']) {
      const g = part[kind];
      if (!g.idx.length) continue;
      const name = kind === 'glow' ? `${key}__glow` : key;
      const acc = (type, arr, ctor) => doc.createAccessor().setType(type).setArray(new ctor(arr)).setBuffer(buffer);
      const prim = doc
        .createPrimitive()
        .setAttribute('POSITION', acc('VEC3', g.pos, Float32Array))
        .setAttribute('NORMAL', acc('VEC3', g.nrm, Float32Array))
        .setAttribute('COLOR_0', acc('VEC3', g.col.map((x) => Math.min(1, Math.max(0, x))), Float32Array))
        .setAttribute('TEXCOORD_0', acc('VEC2', g.uv, Float32Array))
        .setIndices(acc('SCALAR', g.idx, g.pos.length / 3 > 65535 ? Uint32Array : Uint16Array))
        .setMaterial(mats[kind]);
      const mesh = doc.createMesh(name).addPrimitive(prim);
      const node = doc.createNode(name).setMesh(mesh);
      if (info.pivot) node.setTranslation(info.pivot);
      sceneOut.addChild(node);
    }
  }
  fs.mkdirSync(outDir, { recursive: true });
  // Món mẫu Meshy: lưới <khóa>@tex<k> và <khóa>@glow<k> có UV trỏ vào atlas <theme>_atlas<k>.webp.
  let meshyInfo = { report: [], total: 0, atlases: [] };
  if (def.meshy && def.meshy.pieces && def.meshy.pieces.length) {
    if (!meshy) throw new Error(`${theme}: cần --meshy-dl cho các món Meshy`);
    for (const f of fs.readdirSync(outDir)) if (f.startsWith(`${theme}_atlas`)) fs.unlinkSync(path.join(outDir, f));
    meshyInfo = await meshy.buildPieces(theme, { ...config.meshy, ...def.meshy }, doc, buffer, sceneOut, outDir);
  }
  const file = path.join(outDir, `${theme}.glb`);
  await io.write(file, doc);
  const kb = (fs.statSync(file).size / 1024).toFixed(1);
  console.log(`== ${theme}: ${Object.keys(def.parts || {}).length} khóa cũ ${total} tam giác, ${(def.meshy?.pieces || []).length} món Meshy ${meshyInfo.total} tam giác, ${kb} KiB`);
  for (const r of report) console.log('   ' + r);
  for (const r of meshyInfo.report) console.log('   ' + r);
  for (const a of meshyInfo.atlases) console.log('   atlas ' + a);
}

(async () => {
  for (const [theme, def] of Object.entries(config.themes)) {
    if (only && !only.includes(theme)) continue;
    await buildTheme(theme, def);
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
