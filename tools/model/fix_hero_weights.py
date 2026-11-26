"""Sua trong so xuong cho model nhan vat chinh sau khi rig bang Meshy.

Loi goc: auto rig gan gan nhu toan bo chan trai vao xuong ban tay trai, vi thanh
kiem trai buong sat chan o dang dung chu A. Cac buoc:
1. Dinh vung chan dang bi tay trai chi phoi gan lai cho chuoi chan gan nhat (trai hoac phai).
2. Xuong phu Bone_xxx (kiem, giap vai, vang trang) don ve xuong Mixamo dung.
3. Dinh co trong so chuoi tay (moi xuong con chau cua canh tay, ke ca Bone_036, Bone_087 ben phai)
   ma o xa xuong tay (vat ao trai, vung hang, de giay phai) bo trong so tay hoac noi suy lai tu lan
   can; vung ban tay cham hong luc nghi quy han ve mot phia.
4. Luoi kiem gan cung 100% vao xuong ban tay.
5. Cat tam giac noi ban tay hoac cang tay voi vat ao (remesh da han chung vao nhau).

Chay: python tools/model/fix_hero_weights.py <glb vao> <glb ra>
File ra giu nguyen cau truc, chi ghi de JOINTS_0, WEIGHTS_0 va chi so tam giac (so dinh khong doi).
"""
import json
import struct
import sys

import numpy as np

CT = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
HAND_SIDE = "mixamorig:LeftHand"
HAND_EXTRA = ("Bone_086", "Bone_041", "Bone_040")
LEG_CHAIN = ["mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
             "mixamorig:LeftToeBase", "mixamorig:LeftToe_End"]
LEG_RADIUS = [0.17, 0.14, 0.17, 0.14]
SWORD_TIP_BONE = "Bone_076"
HAND_SHARE_MIN = 0.25
BLEND = 0.18
# Buoc 3 (vat ao trai): ban kinh ong quanh duong tam luoi kiem, ban kinh vung ban tay quanh co tay,
# khoang cach toi xuong tay ma qua do thi trong so tay la nham.
SWORD_TUBE = 0.06
HAND_RADIUS = 0.13
HAND_CAPSULE = 0.045
ARMPIT_Y = 1.2
SLEEVE_R = 0.07
SPATIAL_K = 8
SPATIAL_R = 0.05
ARM_REACH = 0.15


def sword_mask(P, wrist, cand_rows, finger=None):
    """Danh dau dinh thuoc luoi kiem va ban tay: do duong tam luoi kiem tu mui (dinh xa co tay nhat)
    lui dan ve co tay, moi buoc 2 cm lay tam cum dinh gan diem du doan. Ban tay la khoi cau HAND_RADIUS
    quanh co tay, hoac khoi tru HAND_CAPSULE quanh doan co tay toi dau ngon giua neu co finger."""
    cand = np.nonzero(cand_rows.any(1))[0]
    Q = P[cand]
    dist = np.linalg.norm(Q - wrist, axis=1)
    cur = Q[np.argmax(dist)].copy()
    centers = [cur.copy()]
    dirv = (wrist - cur) / np.linalg.norm(wrist - cur)
    step = 0.02
    for _ in range(400):
        if np.linalg.norm(cur - wrist) <= 0.1:
            break
        pred = cur + dirv * step
        near = Q[np.linalg.norm(Q - pred, axis=1) < 0.05]
        nxt = pred if len(near) == 0 else near.mean(0)
        nxt = cur + (nxt - cur) / max(np.linalg.norm(nxt - cur), 1e-6) * step
        nd = (nxt - cur) / np.linalg.norm(nxt - cur)
        back = (wrist - nxt) / max(np.linalg.norm(wrist - nxt), 1e-6)
        dirv = nd * 0.8 + back * 0.2
        dirv /= np.linalg.norm(dirv)
        cur = nxt
        centers.append(cur.copy())
    centers.append(wrist)
    C = np.array(centers)
    best = np.full(len(P), 9.0)
    for a, b in zip(C[:-1], C[1:]):
        ab = b - a
        t = np.clip(((P - a) @ ab) / max(ab @ ab, 1e-9), 0, 1)
        best = np.minimum(best, np.linalg.norm(P - (a + t[:, None] * ab), axis=1))
    if finger is None:
        near_hand = np.linalg.norm(P - wrist, axis=1) < HAND_RADIUS
    else:
        ab = finger - wrist
        t = np.clip(((P - wrist) @ ab) / (ab @ ab), 0, 1)
        near_hand = np.linalg.norm(P - (wrist + t[:, None] * ab), axis=1) < HAND_CAPSULE
    mask = np.zeros(len(P), bool)
    mask[cand] = True
    return mask & ((best < SWORD_TUBE) | near_hand)


def inpaint_weights(J, Wt, tri, unknown, blocked, hand_ids, fallback, nbones, P):
    """Noi suy trong so cho cac dinh unknown tu dinh lan can (khong lay tu dinh blocked, tuc luoi kiem).
    Giai he Laplace dong deu tren do thi canh cua luoi, cong them canh toi SPATIAL_K dinh gan nhat
    trong khong gian (luoi sau remesh vo thanh hang tram dao nho, dao vat ao khong cham dinh da biet
    nao qua canh tam giac). Cum dinh van co lap thi keo nhe ve xuong fallback de he khong suy bien."""
    n = len(J)
    dense = np.zeros((n, nbones))
    np.add.at(dense, (np.repeat(np.arange(n), 4), J.reshape(-1)), Wt.reshape(-1))
    dense[:, hand_ids] = 0.0
    edges = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
    edges = np.unique(np.sort(edges, axis=1), axis=0)
    U = np.nonzero(unknown)[0]
    pos = -np.ones(n, np.int64)
    pos[U] = np.arange(len(U))
    A = np.zeros((len(U), len(U)))
    B = np.zeros((len(U), nbones))
    eps = 1e-3
    for a, b in edges:
        for u, v in ((a, b), (b, a)):
            if pos[u] < 0 or blocked[v]:
                continue
            A[pos[u], pos[u]] += 1.0
            if pos[v] >= 0:
                A[pos[u], pos[v]] -= 1.0
            else:
                B[pos[u]] += dense[v]
    free = np.nonzero(~blocked)[0]
    pf = P[free]
    pf2 = (pf * pf).sum(1)
    for k0 in range(0, len(U), 512):
        rows = U[k0:k0 + 512]
        pr = P[rows]
        d = np.sqrt(np.maximum((pr * pr).sum(1)[:, None] + pf2[None, :] - 2 * pr @ pf.T, 0))
        d[free[None, :] == rows[:, None]] = 9.0
        near = np.argsort(d, axis=1)[:, :SPATIAL_K]
        for r, u in enumerate(rows):
            for c in near[r]:
                if d[r, c] > SPATIAL_R:
                    continue
                v = free[c]
                A[pos[u], pos[u]] += 1.0
                if pos[v] >= 0:
                    A[pos[u], pos[v]] -= 1.0
                else:
                    B[pos[u]] += dense[v]
    A[np.arange(len(U)), np.arange(len(U))] += eps
    B[np.arange(len(U)), fallback[U]] += eps
    X = np.linalg.solve(A, B)
    X = np.clip(X, 0.0, None)
    J2, W2 = J.copy(), Wt.copy()
    for k, v in enumerate(U):
        order = np.argsort(-X[k])[:4]
        w = X[k, order]
        s = w.sum()
        if s <= 1e-6:
            order, w, s = np.array([fallback[v], 0, 0, 0]), np.array([1.0, 0, 0, 0]), 1.0
        J2[v] = order
        W2[v] = w / s
    return J2, W2


def main(src, dst):
    blob = bytearray(open(src, "rb").read())
    jlen = struct.unpack_from("<I", blob, 12)[0]
    gltf = json.loads(bytes(blob[20:20 + jlen]))
    base = 20 + jlen + 8
    nodes = gltf["nodes"]
    skin = gltf["skins"][0]
    joints = skin["joints"]
    names = [nodes[i].get("name", "") for i in joints]
    jid = {n: k for k, n in enumerate(names)}

    def view(i):
        a = gltf["accessors"][i]
        bv = gltf["bufferViews"][a["bufferView"]]
        dt = np.dtype(CT[a["componentType"]])
        n = NC[a["type"]]
        off = base + bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        stride = bv.get("byteStride", 0) or dt.itemsize * n
        return a, dt, n, off, stride

    def read(i):
        a, dt, n, off, stride = view(i)
        raw = np.frombuffer(bytes(blob[off:off + stride * a["count"]]), dtype=np.uint8)
        raw = raw.reshape(-1, stride)[:, :dt.itemsize * n].copy()
        return raw.view(dt).reshape(-1, n)

    def write(i, arr):
        a, dt, n, off, stride = view(i)
        data = np.ascontiguousarray(arr.astype(dt)).view(np.uint8).reshape(-1, dt.itemsize * n)
        for row in range(a["count"]):
            s = off + row * stride
            blob[s:s + dt.itemsize * n] = data[row].tobytes()

    ib = read(skin["inverseBindMatrices"]).reshape(-1, 4, 4)
    jpos = np.array([np.linalg.inv(m.T)[:3, 3] for m in ib])
    prim = gltf["meshes"][0]["primitives"][0]["attributes"]
    P = read(prim["POSITION"]).astype(np.float64)
    JI = read(prim["JOINTS_0"]).astype(np.int64)
    Wraw = read(prim["WEIGHTS_0"])
    wdt = Wraw.dtype
    W = Wraw.astype(np.float64)
    if wdt != np.float32:
        W /= np.iinfo(wdt).max

    hand_ids = [jid[HAND_SIDE]] + [jid[n] for n in HAND_EXTRA if n in jid]
    hand_ids += [k for k, n in enumerate(names) if n.startswith("mixamorig:LeftHand") and k not in hand_ids]
    hand_share = np.where(np.isin(JI, hand_ids), W, 0).sum(1)

    def seg_dist(a, b):
        ab = b - a
        t = np.clip(((P - a) @ ab) / (ab @ ab), 0, 1)
        return np.linalg.norm(P - (a + t[:, None] * ab), axis=1), t

    chain = [jpos[jid[n]] for n in LEG_CHAIN]
    d_leg = np.full(len(P), 9.0)
    seg = np.zeros(len(P), int)
    tpar = np.zeros(len(P))
    inside = np.zeros(len(P), bool)
    for k in range(4):
        d, t = seg_dist(chain[k], chain[k + 1])
        better = d < d_leg
        d_leg[better], seg[better], tpar[better] = d[better], k, t[better]
        inside |= d < LEG_RADIUS[k]
    # Chuoi chan phai: dinh o giua hai dui ma gan chan phai hon thi gan cho chan phai.
    rchain = [jpos[jid[n.replace("Left", "Right")]] for n in LEG_CHAIN]
    d_r = np.full(len(P), 9.0)
    seg_r = np.zeros(len(P), int)
    tpar_r = np.zeros(len(P))
    for k in range(4):
        d, t = seg_dist(rchain[k], rchain[k + 1])
        better = d < d_r
        d_r[better], seg_r[better], tpar_r[better] = d[better], k, t[better]
    hand = jpos[jid[HAND_SIDE]]
    tip = jpos[jid[SWORD_TIP_BONE]]
    d_sword, _ = seg_dist(hand, hand + (tip - hand) * 2.2)

    fix = (hand_share > HAND_SHARE_MIN) & inside & (d_leg < d_sword)
    bones_l = [jid[n] for n in LEG_CHAIN[:4]]
    bones_r = [jid[n.replace("Left", "Right")] for n in LEG_CHAIN[:4]]
    hips = jid["mixamorig:Hips"]
    newJ, newW = JI.copy(), W.copy()
    for v in np.nonzero(fix)[0]:
        acc = {}
        for j, w in zip(JI[v], W[v]):
            if w > 0 and j not in hand_ids:
                acc[j] = acc.get(j, 0) + w
        k, t, share = seg[v], tpar[v], hand_share[v]
        bones = bones_l
        if d_r[v] < d_leg[v]:
            k, t, bones = seg_r[v], tpar_r[v], bones_r
        main_w, prev_w, next_w = 1.0, 0.0, 0.0
        if t < BLEND:
            prev_w = 0.5 * (1 - t / BLEND)
        elif t > 1 - BLEND and k < 3:
            next_w = 0.5 * (1 - (1 - t) / BLEND)
        main_w -= prev_w + next_w
        parts = [(bones[k], main_w)]
        if prev_w:
            parts.append((bones[k - 1] if k > 0 else hips, prev_w))
        if next_w:
            parts.append((bones[k + 1], next_w))
        for j, w in parts:
            acc[j] = acc.get(j, 0) + w * share
        top = sorted(acc.items(), key=lambda x: -x[1])[:4]
        s = sum(w for _, w in top)
        newJ[v] = [j for j, _ in top] + [0] * (4 - len(top))
        newW[v] = [w / s for _, w in top] + [0.0] * (4 - len(top))

    # Buoc 2: cac xuong phu (Bone_xxx) treo duoi dau khong duoc animation dieu khien.
    # Don trong so cua chung ve xuong mixamo dung: kiem ve ban tay, giap vai ve canh tay,
    # vang trang ve nguc tren de no di cung than nhu mot khoi cung.
    def nearest_of(bone_names):
        ids = [jid[n] for n in bone_names]
        best = np.full(len(P), 9.0)
        out = np.zeros(len(P), int)
        for k in range(len(ids) - 1):
            d, _ = seg_dist(jpos[ids[k]], jpos[ids[k + 1]])
            m = d < best
            best[m], out[m] = d[m], ids[k]
        return out

    transfers = []
    for side, arm, sword in (("Left", ["Bone_051", "Bone_050", "Bone_049"], ["Bone_048", "Bone_047", "Bone_077", "Bone_076"]),
                             ("Right", ["Bone_056", "Bone_055", "Bone_054"], ["Bone_053", "Bone_052", "Bone_085", "Bone_084"])):
        pre = "mixamorig:" + side
        transfers.append((arm, nearest_of([pre + "Shoulder", pre + "Arm", pre + "ForeArm", pre + "Hand"])))
        transfers.append((sword, np.full(len(P), jid[pre + "Hand"])))
    transfers.append((["Bone_069"], nearest_of(["mixamorig:Spine", "mixamorig:Spine1", "mixamorig:Spine2", "mixamorig:Neck"])))
    transfers.append((["Bone_0%d" % k for k in range(61, 69)], np.full(len(P), jid["mixamorig:Spine2"])))
    moved = 0
    for group, target in transfers:
        gids = [jid[n] for n in group if n in jid]
        hit = np.isin(newJ, gids) & (newW > 0)
        for v in np.nonzero(hit.any(1))[0]:
            acc = {}
            for j, w in zip(newJ[v], newW[v]):
                if w <= 0:
                    continue
                j = int(target[v]) if j in gids else int(j)
                acc[j] = acc.get(j, 0) + w
            top = sorted(acc.items(), key=lambda x: -x[1])[:4]
            tot = sum(w for _, w in top)
            newJ[v] = [j for j, _ in top] + [0] * (4 - len(top))
            newW[v] = [w / tot for _, w in top] + [0.0] * (4 - len(top))
            moved += 1
    print(f"dinh don xuong phu: {moved}")

    # Buoc 3: vat ao ben trai (khoang 2800 dinh quanh dui trai) van an theo ban tay trai, vung tay la
    # vat ao bay theo. Ngoai ra con hang nghin dinh o xa canh tay (ca vung hang) dinh chut trong so cua
    # cang tay trai. Moi dinh co trong so chuoi tay ma cach xuong tay qua ARM_REACH va khong thuoc luoi
    # kiem: phan tay nho thi bo di roi chuan hoa lai, phan tay lon thi noi suy trong so tu dinh lan can
    # (bai toan Laplace tren do thi canh cua luoi).
    tri = read(gltf["meshes"][0]["primitives"][0]["indices"]).reshape(-1, 3).astype(np.int64)
    node_parent = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}

    def is_under(node, anc):
        while True:
            if node == anc:
                return True
            if node not in node_parent:
                return False
            node = node_parent[node]

    unknown = np.zeros(len(P), bool)
    blocked = np.zeros(len(P), bool)
    body_dist = np.full(len(P), 9.0)
    for chain_names in (["Hips", "Spine", "Spine1", "Spine2"], ["LeftUpLeg", "LeftLeg", "LeftFoot"],
                        ["RightUpLeg", "RightLeg", "RightFoot"]):
        pts = [jpos[jid["mixamorig:" + n]] for n in chain_names]
        for a, b in zip(pts[:-1], pts[1:]):
            d, _ = seg_dist(a, b)
            body_dist = np.minimum(body_dist, d)
    arm_all = []
    for side in ("Left", "Right"):
        pre = "mixamorig:" + side
        hids = [k for k, n in enumerate(names) if n.startswith(pre + "Hand")]
        # Moi xuong thuoc nhanh tay (ke ca xuong phu Bone_xxx treo duoi cang tay, ban tay). Ben phai co
        # Bone_036 (con cua RightForeArm) va Bone_087 (con cua RightHand) dat sat san va an vao de giay
        # phai, vung tay phai la mot mang de giay bi keo theo, trong nhu thua mot chiec giay.
        aids = [k for k, j in enumerate(joints) if is_under(j, joints[jid[pre + "Arm"]])]
        sw = sword_mask(P, jpos[jid[pre + "Hand"]], np.isin(newJ, hids) & (newW > 0.5), jpos[jid[pre + "HandMiddle4"]])
        chain = [jpos[jid[pre + n]] for n in ("Arm", "ForeArm", "Hand", "HandMiddle4")]
        dist = np.full(len(P), 9.0)
        for a, b in zip(chain[:-1], chain[1:]):
            d, _ = seg_dist(a, b)
            dist = np.minimum(dist, d)
        share = np.where(np.isin(newJ, aids), newW, 0).sum(1)
        far = (share > 0.0) & ~sw & (dist > ARM_REACH)
        small = far & (share < 0.5)
        for v in np.nonzero(small)[0]:
            keep = ~np.isin(newJ[v], aids) & (newW[v] > 0)
            w = np.where(keep, newW[v], 0.0)
            newW[v] = w / w.sum()
            newJ[v] = np.where(keep, newJ[v], 0)
        # Vung tay cham hong luc dung nghi: dinh tron trong so tay va than duoc quy han ve mot phia (gan
        # xuong tay hon thi theo tay, gan than hon thi bo trong so tay), tam giac noi hai phia cat o buoc 5.
        contact = (share > 0.05) & (share < 0.95) & ~sw & ~far & (P[:, 1] < ARMPIT_Y)
        to_arm = contact & (dist < np.minimum(body_dist, SLEEVE_R))
        for v in np.nonzero(contact)[0]:
            keep = np.isin(newJ[v], aids) if to_arm[v] else ~np.isin(newJ[v], aids)
            w = np.where(keep & (newW[v] > 0), newW[v], 0.0)
            if w.sum() <= 1e-6:
                far[v] = True
                continue
            newW[v] = w / w.sum()
            newJ[v] = np.where(w > 0, newJ[v], 0)
        un = far & ~small
        print(f"  vung cham hong: {int(contact.sum())} dinh, theo tay {int(to_arm.sum())}")
        print(f"{side}: luoi kiem va ban tay {int(sw.sum())}, dinh xa tay bo trong so tay {int(small.sum())}, noi suy lai {int(un.sum())}")
        unknown |= un
        blocked |= sw
        arm_all += aids
    left_leg = nearest_of(LEG_CHAIN[:4])
    right_leg = nearest_of([n.replace("Left", "Right") for n in LEG_CHAIN[:4]])
    fallback = np.where(P[:, 0] > jpos[hips][0], left_leg, right_leg)
    newJ, newW = inpaint_weights(newJ, newW, tri, unknown, blocked, arm_all, fallback, len(names), P)

    # Buoc 4: luoi kiem la khoi cung, phan cach co tay hon HAND_RADIUS gan tron cho xuong ban tay (luoi
    # kiem trai con dinh chut trong so cua ngon tay va xuong phu vat ao, xoay ngon la luoi kiem bi tach).
    rigid = 0
    for side in ("Left", "Right"):
        hid = jid["mixamorig:%sHand" % side]
        ids = [k for k, n in enumerate(names) if n.startswith("mixamorig:%sHand" % side)]
        wrist = jpos[hid]
        blade = sword_mask(P, wrist, np.isin(newJ, ids) & (newW > 0.5))
        blade &= np.linalg.norm(P - wrist, axis=1) > HAND_RADIUS
        newJ[blade] = [hid, 0, 0, 0]
        newW[blade] = [1.0, 0.0, 0.0, 0.0]
        rigid += int(blade.sum())
    print(f"dinh luoi kiem gan cung vao ban tay: {rigid}")

    # Buoc 5: remesh da han dinh ban tay, chuoi kiem vao vat ao o cho chung cham nhau luc dung nghi.
    # Tam giac noi mot dinh an theo ban tay voi dinh an theo than (khong thuoc chuoi tay) bi keo thanh
    # soi dai khi vung tay, nen cat bo (gop thanh tam giac suy bien, khong doi so dinh).
    tri_acc = gltf["meshes"][0]["primitives"][0]["indices"]
    tri2 = tri.copy()
    cut = 0
    for side in ("Left", "Right"):
        hids = [k for k, n in enumerate(names) if n.startswith("mixamorig:%sHand" % side)]
        aids = [k for k, n in enumerate(names) if n.startswith("mixamorig:" + side)
                and any(x in n for x in ("Hand", "ForeArm", "Arm", "Shoulder"))]
        hs = np.where(np.isin(newJ, hids), newW, 0).sum(1)
        ars = np.where(np.isin(newJ, aids), newW, 0).sum(1)
        bridge = (hs[tri2].max(1) > 0.5) & (ars[tri2].min(1) < 0.5)
        # Cang tay va ong tay ao cung han vao vat ao canh hong (duoi nach), cat luon.
        low = P[tri2][:, :, 1].max(1) < ARMPIT_Y
        bridge |= low & (ars[tri2].max(1) > 0.5) & (ars[tri2].min(1) < 0.5)
        tri2[bridge] = tri2[bridge][:, :1]
        cut += int(bridge.sum())
    print(f"tam giac noi ban tay voi vat ao bi cat: {cut}")
    write(tri_acc, tri2.reshape(-1, 1))

    dom0 = JI[np.arange(len(P)), W.argmax(1)]
    dom1 = newJ[np.arange(len(P)), newW.argmax(1)]
    print(f"dinh sua: {int(fix.sum())} / {len(P)}")
    for n in [HAND_SIDE, "Bone_086"] + LEG_CHAIN[:4] + ["mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot"]:
        print(f"  {n:26s} truoc {int((dom0 == jid[n]).sum()):5d}  sau {int((dom1 == jid[n]).sum()):5d}")
    left = np.isin(dom1, hand_ids)
    q = P[left]
    print(f"  tay trai con lai: x[{q[:,0].min():.2f},{q[:,0].max():.2f}] y[{q[:,1].min():.2f},{q[:,1].max():.2f}]")

    write(prim["JOINTS_0"], newJ)
    write(prim["WEIGHTS_0"], newW if wdt == np.float32 else np.round(newW * np.iinfo(wdt).max))
    open(dst, "wb").write(blob)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
