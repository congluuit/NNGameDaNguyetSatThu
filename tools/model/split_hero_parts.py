"""Tach hai luoi kiem (liem) va vang trang sau lung cua nhan vat chinh thanh primitive rieng.

Primitive 1, luoi kiem: sau fix_hero_weights.py, luoi kiem gan cung 100% vao xuong ban tay va cach co
tay hon HAND_RADIUS. Dung dung tieu chi do de chon dinh. Game doi vat lieu rieng cho no (mau, phat sang
theo vu khi dang cam).
Primitive 2, vang trang do sau lung: trong file Meshy goc (truoc khi sua trong so) vang trang gan vao
cac xuong phu Bone_061 den Bone_068. Game giu vat lieu goc cho no (khong nhuom theo ao), giu mau do
cua Huyet Nguyet.

Tam giac co ca ba dinh thuoc mot phan thi chuyen sang primitive cua phan do. Moi primitive dung chung
material 0 (Babylon dung chung mot vat lieu, khong nap trung texture) va chi chua dinh cua no (danh lai
chi so) nen luoi vien muc cung nho. Babylon dat ten "<ten luoi>_primitive1", "_primitive2".

Chay: python tools/model/split_hero_parts.py <glb vao, mot primitive> <glb Meshy goc> <glb ra>
File vao la ket qua cua fix_hero_weights.py (cung thu tu dinh voi file Meshy goc).
In ra truc luoi kiem (goc, mui) trong khong gian luoi de dien vao BLADE_AXES o src/render/hero/gearShaders.ts.
"""
import json
import struct
import sys

import numpy as np

CT = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
HAND_RADIUS = 0.13
RIGID_MIN = 0.999
MOON_BONES = ["Bone_0%d" % k for k in range(61, 69)]
# Tam giac thuoc vang trang khi trung binh trong so xuong vang trang cua ba dinh vuot nguong nay (mep
# vang trang tron trong so voi than, chon theo tung dinh thi con sot vien hai dau mui).
MOON_SHARE = 0.3


def moon_mask(path, count):
    """Tong trong so cac xuong Bone_061..068 cua tung dinh trong file Meshy goc."""
    blob = open(path, "rb").read()
    jlen = struct.unpack_from("<I", blob, 12)[0]
    g = json.loads(blob[20:20 + jlen])
    base = 20 + jlen + 8

    def read(i):
        a = g["accessors"][i]
        bv = g["bufferViews"][a["bufferView"]]
        dt = np.dtype(CT[a["componentType"]])
        n = NC[a["type"]]
        off = base + bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        stride = bv.get("byteStride", 0) or dt.itemsize * n
        raw = np.frombuffer(blob[off:off + stride * a["count"]], dtype=np.uint8).reshape(-1, stride)[:, :dt.itemsize * n].copy()
        return raw.view(dt).reshape(-1, n)

    attrs = g["meshes"][0]["primitives"][0]["attributes"]
    J = read(attrs["JOINTS_0"]).astype(np.int64)
    Wraw = read(attrs["WEIGHTS_0"])
    W = Wraw.astype(np.float64)
    if Wraw.dtype != np.float32:
        W /= np.iinfo(Wraw.dtype).max
    if len(J) != count:
        raise SystemExit("File Meshy goc khac so dinh, khong dung duoc de tim vang trang.")
    names = [g["nodes"][i].get("name", "") for i in g["skins"][0]["joints"]]
    ids = [k for k, n in enumerate(names) if n in MOON_BONES]
    return np.where(np.isin(J, ids), W, 0).sum(1)


def main(src, meshy_src, dst):
    blob = bytearray(open(src, "rb").read())
    jlen = struct.unpack_from("<I", blob, 12)[0]
    gltf = json.loads(bytes(blob[20:20 + jlen]))
    base = 20 + jlen + 8
    bin_len = struct.unpack_from("<I", blob, 20 + jlen)[0]
    binchunk = bytearray(blob[base:base + bin_len])
    mesh = gltf["meshes"][0]
    if len(mesh["primitives"]) != 1:
        raise SystemExit("Luoi da tach roi (co hon mot primitive).")
    prim = mesh["primitives"][0]
    attrs = prim["attributes"]
    nodes = gltf["nodes"]
    skin = gltf["skins"][0]
    names = [nodes[i].get("name", "") for i in skin["joints"]]
    jid = {n: k for k, n in enumerate(names)}

    def read(i):
        a = gltf["accessors"][i]
        bv = gltf["bufferViews"][a["bufferView"]]
        dt = np.dtype(CT[a["componentType"]])
        n = NC[a["type"]]
        off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        stride = bv.get("byteStride", 0) or dt.itemsize * n
        raw = np.frombuffer(bytes(binchunk[off:off + stride * a["count"]]), dtype=np.uint8)
        raw = raw.reshape(-1, stride)[:, :dt.itemsize * n].copy()
        return raw.view(dt).reshape(-1, n), a

    P, _ = read(attrs["POSITION"])
    J, _ = read(attrs["JOINTS_0"])
    Wraw, _ = read(attrs["WEIGHTS_0"])
    W = Wraw.astype(np.float64)
    if Wraw.dtype != np.float32:
        W /= np.iinfo(Wraw.dtype).max
    tri, idx_acc = read(prim["indices"])
    tri = tri.reshape(-1, 3).astype(np.int64)
    ib, _ = read(skin["inverseBindMatrices"])
    jpos = np.array([np.linalg.inv(m.reshape(4, 4).T)[:3, 3] for m in ib])

    blade = np.zeros(len(P), bool)
    axes = {}
    for side, key in (("Left", "l"), ("Right", "r")):
        hid = jid["mixamorig:%sHand" % side]
        wrist = jpos[hid]
        rigid = (J[:, 0] == hid) & (W[:, 0] >= RIGID_MIN)
        far = np.linalg.norm(P - wrist, axis=1) > HAND_RADIUS
        side_mask = rigid & far
        blade |= side_mask
        pts = P[side_mask].astype(np.float64)
        d = np.linalg.norm(pts - wrist, axis=1)
        tip = pts[np.argmax(d)]
        # Goc luoi: dinh luoi kiem gan co tay nhat (chuoi hoac chan luoi).
        root = pts[np.argmin(d)]
        axes[key] = {"wrist": wrist.tolist(), "root": root.tolist(), "tip": tip.tolist(), "verts": int(side_mask.sum())}

    moon_share = np.where(blade, 0.0, moon_mask(meshy_src, len(P)))
    is_blade_tri = blade[tri].all(1)
    is_moon_tri = (moon_share[tri].mean(1) > MOON_SHARE) & ~is_blade_tri
    body_tri = tri[~is_blade_tri & ~is_moon_tri]
    blade_tri = tri[is_blade_tri]
    moon_tri = tri[is_moon_tri]
    print(f"tam giac luoi kiem: {len(blade_tri)}, vang trang: {len(moon_tri)}, con lai: {len(body_tri)}")

    # Ghi de chi so cua primitive cu bang phan than (ngan hon, bufferView giu nguyen do dai).
    a = gltf["accessors"][prim["indices"]]
    bv = gltf["bufferViews"][a["bufferView"]]
    dt = np.dtype(CT[a["componentType"]])
    off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    data = body_tri.reshape(-1).astype(dt).tobytes()
    binchunk[off:off + len(data)] = data
    a["count"] = int(body_tri.size)

    def append(arr, comp, typ, target=None, minmax=False):
        nonlocal binchunk
        while len(binchunk) % 4:
            binchunk.append(0)
        raw = np.ascontiguousarray(arr).tobytes()
        view = {"buffer": 0, "byteOffset": len(binchunk), "byteLength": len(raw)}
        if target is not None:
            view["target"] = target
        binchunk += raw
        gltf["bufferViews"].append(view)
        acc = {"bufferView": len(gltf["bufferViews"]) - 1, "componentType": comp, "count": int(arr.shape[0]), "type": typ}
        if minmax:
            acc["min"] = arr.min(0).astype(float).tolist()
            acc["max"] = arr.max(0).astype(float).tolist()
        gltf["accessors"].append(acc)
        return len(gltf["accessors"]) - 1

    def add_primitive(part_tri):
        used = np.unique(part_tri.reshape(-1))
        remap = -np.ones(len(P), np.int64)
        remap[used] = np.arange(len(used))
        new_tri = remap[part_tri].reshape(-1).astype(np.uint32)
        new_attrs = {}
        for name, acc_id in attrs.items():
            arr, acc = read(acc_id)
            new_attrs[name] = append(arr[used], acc["componentType"], acc["type"], 34962, name == "POSITION")
        new_idx = append(new_tri.reshape(-1, 1), 5125, "SCALAR", 34963)
        mesh["primitives"].append({"attributes": new_attrs, "indices": new_idx, "material": prim.get("material", 0)})
        return len(used)

    blade_verts = add_primitive(blade_tri)
    moon_verts = add_primitive(moon_tri)

    while len(binchunk) % 4:
        binchunk.append(0)
    gltf["buffers"][0]["byteLength"] = len(binchunk)
    js = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(js) % 4:
        js += b" "
    total = 12 + 8 + len(js) + 8 + len(binchunk)
    out = bytearray()
    out += struct.pack("<III", 0x46546C67, 2, total)
    out += struct.pack("<II", len(js), 0x4E4F534A) + js
    out += struct.pack("<II", len(binchunk), 0x004E4942) + binchunk
    open(dst, "wb").write(out)
    print(f"dinh luoi kiem: {blade_verts}, dinh vang trang: {moon_verts}")
    for key in ("l", "r"):
        ax = axes[key]
        f = lambda v: "[" + ", ".join(f"{x:.4f}" for x in v) + "]"
        print(f"{key}: wrist {f(ax['wrist'])} root {f(ax['root'])} tip {f(ax['tip'])} ({ax['verts']} dinh)")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3])
