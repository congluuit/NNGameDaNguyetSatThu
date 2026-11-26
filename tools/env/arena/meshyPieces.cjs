/*
 * Đạo cụ mẫu cộng đồng Meshy cho bộ phòng đấu: đọc GLB tải từ trang mẫu, giảm lưới giữ đường nối UV, đặt gốc
 * ở giữa đáy, phóng về mét, gom texture màu vào atlas webp của chủ đề, tách phần tự phát sáng (mũ nấm, tinh
 * thể) theo màu texture. Phần lớn lấy lại từ tools/env/camp/build-camp.cjs (loadMeshyPiece, simplifyTextured,
 * packAtlas) để hai cảnh xử lý mẫu Meshy giống nhau.
 *
 * Mỗi món ra một hay hai lưới trong <theme>.glb:
 *   <khóa>@tex<k>   phần thường, UV trỏ vào <theme>_atlas<k>.webp, lúc chạy dùng vật liệu chia bậc có texture.
 *   <khóa>@glow<k>  phần tự phát sáng, cùng atlas, lúc chạy dùng shader dải màu nhấp nháy của chủ đề.
 * Không có màu đỉnh, không có vật liệu.
 *
 * Chỉ đọc file glTF và ảnh như dữ liệu, không chạy mã nào từ file tải về.
 */
'use strict';
const path = require('path');
const fs = require('fs');

function det3(m) {
  return m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);
}
function xform(m, x, y, z, w) {
  return [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w];
}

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
const inHue = (h, a, b) => (a <= b ? h >= a && h <= b : h >= a || h <= b);

/**
 * Bộ dựng dùng chung cho một lần chạy: req là require trỏ vào thư mục có @gltf-transform, sharp, meshoptimizer.
 */
function createMeshyBuilder(req, io, meshyDir) {
  const sharp = req('sharp');

  /** Đọc một mẫu: nhân ma trận thế giới, gom primitive (một texture màu), giảm lưới, đặt gốc, phóng, xoay. */
  async function load(p) {
    const file = path.join(meshyDir, p.file);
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
        if (!tex) throw new Error(`${p.key}: primitive không có texture màu`);
        if (texture && texture !== tex) throw new Error(`${p.key}: nhiều texture màu, chưa hỗ trợ`);
        texture = tex;
        const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL'), T = prim.getAttribute('TEXCOORD_0');
        const base = pos.length / 3;
        const e = [0, 0, 0], f = [0, 0, 0], t = [0, 0];
        for (let i = 0; i < P.getCount(); i++) {
          P.getElement(i, e);
          pos.push(...xform(M, e[0], e[1], e[2], 1));
          if (N) N.getElement(i, f);
          else f[0] = f[2] = 0, f[1] = 1;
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
    const srcTris = idx.length / 3;
    const g = await simplifyTextured({ pos, nrm, uv, idx }, p.tris, p.key);
    let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < g.pos.length; i += 3) for (let k = 0; k < 3; k++) {
      mn[k] = Math.min(mn[k], g.pos[i + k]);
      mx[k] = Math.max(mx[k], g.pos[i + k]);
    }
    const s = p.height ? p.height / (mx[1] - mn[1]) : p.width ? p.width / (mx[0] - mn[0]) : p.length ? p.length / Math.max(mx[0] - mn[0], mx[2] - mn[2]) : 1;
    const cx = (mn[0] + mx[0]) / 2, cz = (mn[2] + mx[2]) / 2;
    const a = ((p.rotY ?? 0) * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
    // Lún: phần đế loe hoặc bệ đất của mẫu chìm xuống dưới sàn (mét, sau khi phóng).
    for (let i = 0; i < g.pos.length; i += 3) {
      const x = (g.pos[i] - cx) * s, y = (g.pos[i + 1] - mn[1]) * s - (p.sink ?? 0), z = (g.pos[i + 2] - cz) * s;
      g.pos[i] = x * ca + z * sa;
      g.pos[i + 1] = y;
      g.pos[i + 2] = -x * sa + z * ca;
      const nx = g.nrm[i], nz = g.nrm[i + 2];
      g.nrm[i] = nx * ca + nz * sa;
      g.nrm[i + 2] = -nx * sa + nz * ca;
    }
    // Cổng hai cánh: giữ nửa trái (x < 0) hoặc phải, gốc dời về bản lề ở mép ngoài (ghi vào translation của nút).
    let pivot = null;
    if (p.split) {
      const sign = p.split === 'left' ? -1 : 1;
      const keep = [];
      let edge = 0;
      for (let t = 0; t < g.idx.length; t += 3) {
        const cx3 = (g.pos[g.idx[t] * 3] + g.pos[g.idx[t + 1] * 3] + g.pos[g.idx[t + 2] * 3]) / 3;
        if (cx3 * sign > 0) keep.push(g.idx[t], g.idx[t + 1], g.idx[t + 2]);
      }
      for (const v of keep) edge = Math.max(edge, g.pos[v * 3] * sign);
      g.idx = keep;
      pivot = [edge * sign, 0, 0];
      for (let i = 0; i < g.pos.length; i += 3) g.pos[i] -= pivot[0];
    }
    const img = await sharp(Buffer.from(texture.getImage())).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    return {
      ...g,
      pivot,
      srcTris,
      image: Buffer.from(texture.getImage()),
      raw: { data: img.data, w: img.info.width, h: img.info.height, ch: img.info.channels },
      size: [(mx[0] - mn[0]) * s, (mx[1] - mn[1]) * s - (p.sink ?? 0), (mx[2] - mn[2]) * s],
    };
  }

  /** Hàn đỉnh trùng (vị trí, UV), giảm lưới có tính UV tới đích, nới sai số dần, cuối cùng giảm thô. */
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
    const P = new Float32Array(W.pos), A = new Float32Array(W.uv);
    const want = Math.min(idx.length, target * 3);
    let res = idx;
    if (want < idx.length) {
      // Prune bỏ mảnh rời nhỏ hơn sai số: sai số lớn có thể xóa sạch lưới, nên kết quả quá ít tam giác thì bỏ.
      let best = idx;
      outer: for (const flags of [['Prune'], ['Prune', 'Permissive'], ['Permissive']]) {
        for (const err of [0.01, 0.03, 0.08, 0.2, 0.5]) {
          const [r] = MeshoptSimplifier.simplifyWithAttributes(idx, P, 3, A, 2, [0.5, 0.5], null, want, err, flags);
          if (r.length < want * 0.5) continue;
          if (r.length < best.length) best = r;
          if (r.length <= want * 1.08) break outer;
        }
      }
      res = best;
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
    return C;
  }

  /**
   * Tách tam giác tự phát sáng theo màu texture tại trọng tâm UV: rule { hueMin, hueMax, minSat, minVal } hoặc
   * { all: true }; minY (0..1 theo chiều cao món) chỉ lấy phần trên (mũ nấm). Trả hai danh sách chỉ số.
   */
  function splitGlow(g, rule) {
    if (!rule) return { solid: g.idx, glow: [] };
    if (rule.all) return { solid: [], glow: g.idx };
    const { data, w, h, ch } = g.raw;
    let maxY = 0;
    for (let i = 1; i < g.pos.length; i += 3) maxY = Math.max(maxY, g.pos[i]);
    const solid = [], glow = [];
    for (let t = 0; t < g.idx.length; t += 3) {
      const a = g.idx[t], b = g.idx[t + 1], c = g.idx[t + 2];
      let hit = 0;
      // Ba đỉnh và trọng tâm, đa số thì tính là phát sáng.
      const pts = [[a], [b], [c], [a, b, c]];
      for (const set of pts) {
        let u = 0, v = 0;
        for (const k of set) {
          u += g.uv[k * 2];
          v += g.uv[k * 2 + 1];
        }
        u /= set.length;
        v /= set.length;
        const x = Math.min(w - 1, Math.max(0, Math.floor((u - Math.floor(u)) * w)));
        const y = Math.min(h - 1, Math.max(0, Math.floor((v - Math.floor(v)) * h)));
        const i = (y * w + x) * ch;
        const [hh, ss, vv] = rgb2hsv(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255);
        if (vv >= (rule.minVal ?? 0) && ss >= (rule.minSat ?? 0) && inHue(hh, rule.hueMin ?? 0, rule.hueMax ?? 360)) hit++;
      }
      const cy = (g.pos[a * 3 + 1] + g.pos[b * 3 + 1] + g.pos[c * 3 + 1]) / 3;
      const high = cy >= (rule.minY ?? 0) * maxY;
      (hit >= 3 && high ? glow : solid).push(a, b, c);
    }
    return { solid, glow };
  }

  /** Xếp ô vuông vào các atlas vuông cạnh A (ô lớn trước). */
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
    const heights = atlases.map((used) => {
      const h = Math.max(...used.map((r) => r.y + r.s));
      let p = 1;
      while (p < h) p *= 2;
      return p;
    });
    return { cells: out, count: atlases.length, heights };
  }

  /**
   * Dựng mọi món Meshy của một chủ đề vào doc (scene, buffer có sẵn), ghi atlas ra outDir/<theme>_atlas<k>.webp.
   * Trả danh sách dòng báo cáo và tổng tam giác.
   */
  async function buildPieces(theme, M, doc, buf, sceneOut, outDir) {
    // Món chưa tải thì bỏ qua và báo (dựng thử từng phần được).
    const missing = (M.pieces || []).filter((p) => !fs.existsSync(path.join(meshyDir, p.file)));
    const pieces = (M.pieces || []).filter((p) => !missing.includes(p) && !missing.some((m) => m.key === p.shareTex));
    for (const p of missing) console.log(`  ${theme}.${p.key}: thiếu file ${p.file}, bỏ qua`);
    const report = [];
    let total = 0;
    if (!pieces.length) return { report, total, atlases: [] };
    const A = M.atlasSize ?? 1024;
    const loaded = [];
    for (const p of pieces) loaded.push(await load(p));
    // Món dùng chung texture với món khác (hai cánh cổng cùng một mẫu) thì không chiếm ô riêng.
    const own = pieces.filter((p) => !p.shareTex);
    const packed = packAtlas(own.map((p) => p.tex), A);
    const { count, heights } = packed;
    const cellOf = new Map(own.map((p, i) => [p.key, packed.cells[i]]));
    const cells = pieces.map((p) => cellOf.get(p.shareTex || p.key));
    if (count > (M.maxAtlases ?? 2)) throw new Error(`${theme}: cần ${count} atlas, vượt ${M.maxAtlases ?? 2}`);
    const layers = Array.from({ length: count }, () => []);
    const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf);
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i], g = loaded[i], c = cells[i];
      const pad = Math.max(4, Math.round(c.size / 64));
      const inner = c.size - pad * 2;
      const gr = { ...M.grade, ...(p.grade || {}) };
      if (!p.shareTex) {
        const img = await sharp(g.image).resize(inner, inner, { fit: 'fill' }).modulate({ brightness: gr.val ?? 1, saturation: gr.sat ?? 1 }).removeAlpha().png().toBuffer();
        const padded = await sharp(img).extend({ top: pad, bottom: pad, left: pad, right: pad, extendWith: 'copy' }).png().toBuffer();
        layers[c.atlas].push({ input: padded, left: c.x, top: c.y });
      }
      const uv = new Float32Array(g.uv.length);
      for (let k = 0; k < g.uv.length; k += 2) {
        const u = Math.min(1, Math.max(0, g.uv[k])), v = Math.min(1, Math.max(0, g.uv[k + 1]));
        uv[k] = (c.x + pad + u * inner) / A;
        uv[k + 1] = (c.y + pad + v * inner) / heights[c.atlas];
      }
      const split = splitGlow(g, p.glow);
      const parts = [];
      for (const [kind, list] of [['tex', split.solid], ['glow', split.glow]]) {
        if (!list.length) continue;
        // Mỗi phần giữ các đỉnh nó dùng.
        const used = new Map();
        const P = [], N = [], T = [], I = [];
        for (const v of list) {
          let j = used.get(v);
          if (j === undefined) {
            j = P.length / 3;
            used.set(v, j);
            P.push(g.pos[v * 3], g.pos[v * 3 + 1], g.pos[v * 3 + 2]);
            N.push(g.nrm[v * 3], g.nrm[v * 3 + 1], g.nrm[v * 3 + 2]);
            T.push(uv[v * 2], uv[v * 2 + 1]);
          }
          I.push(j);
        }
        const prim = doc.createPrimitive()
          .setAttribute('POSITION', acc('VEC3', new Float32Array(P)))
          .setAttribute('NORMAL', acc('VEC3', new Float32Array(N)))
          .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(T)))
          .setIndices(acc('SCALAR', P.length / 3 > 65535 ? new Uint32Array(I) : new Uint16Array(I)));
        const name = `${p.key}@${kind}${c.atlas}`;
        const node = doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim));
        if (g.pivot) node.setTranslation(g.pivot);
        sceneOut.addChild(node);
        parts.push(`${kind}:${I.length / 3}`);
      }
      const tris = g.idx.length / 3;
      total += tris;
      report.push(`${p.key.padEnd(16)} ${String(g.srcTris).padStart(7)} -> ${String(tris).padStart(5)} tam giác (${parts.join(' ')}), ô ${c.size} atlas ${c.atlas}, cỡ ${g.size.map((v) => v.toFixed(2)).join(' x ')}`);
    }
    const atlases = [];
    for (let k = 0; k < count; k++) {
      const file = path.join(outDir, `${theme}_atlas${k}.webp`);
      await sharp({ create: { width: A, height: heights[k], channels: 3, background: { r: 20, g: 18, b: 18 } } })
        .composite(layers[k]).webp({ quality: M.webpQuality ?? 80 }).toFile(file);
      atlases.push(`${path.basename(file)} ${A}x${heights[k]} ${(fs.statSync(file).size / 1024).toFixed(0)} KiB`);
    }
    return { report, total, atlases };
  }

  return { buildPieces };
}

module.exports = { createMeshyBuilder };
