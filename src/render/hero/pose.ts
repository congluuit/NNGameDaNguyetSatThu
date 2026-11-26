// Từ bộ tham số tư thế (soạn trong không gian model) ra quaternion cục bộ của từng xương.
// Cách làm port từ NANORougelike/scripts/hero_anims.gd: thân xoay theo góc (cúi, xoay, nghiêng),
// tay chân giải IK hai đoạn, hướng toàn cục mong muốn quy về quaternion cục bộ theo xương cha.
import {
  type Q,
  type V3,
  DEG,
  QID,
  add,
  angleDeg,
  dot,
  flat,
  madd,
  norm,
  qaxis,
  qconj,
  qmap,
  qmul,
  qrot,
  qslerp,
  sub,
  ik2,
  twistAngle,
  wrapDeg,
} from "./poseMath";
import { type Rig, type Role, type Side, HERO_SURVEY, SIDES, sideVec } from "./rig";

/**
 * Tham số một tư thế. Quy ước:
 * - Góc thân (cúi, xoay, nghiêng) theo độ: cúi > 0 gập người về trước, xoay > 0 mặt quay sang TRÁI,
 *   nghiêng > 0 đỉnh đầu ngả sang phải.
 * - Vector theo bên tay chân (ra ngoài, lên, trước): cùng một bộ số cho hai bên là hai bên đối xứng gương.
 * - Vị trí cổ tay tính từ khớp vai, đơn vị là chiều dài cả cánh tay. Vị trí cổ chân tính bằng mét từ chỗ
 *   đứng thẳng ngay dưới khớp háng.
 */
export interface PoseParams {
  /** Dời hông (mét, phải, lên, trước), theo trục model chưa xoay spin. */
  hipsOff: V3;
  hipsRot: V3;
  /** Góc thân trên, chia đều cho Spine, Spine1, Spine2. */
  spineRot: V3;
  headRot: V3;
  /** 0..1: đầu tự quay ngược phần xoay của thân để mắt vẫn nhìn hướng spin. */
  look: number;
  /** Xoay cả người quanh trục đứng qua hông (độ, dương là quay sang trái). Bàn chân xoay theo. */
  spin: number;
  /** 0: vị trí tay và hướng kiếm theo trục model (đã xoay spin). 1: theo khung ngực. */
  armFrame: number;
  lHand: V3;
  rHand: V3;
  /** Hướng lưỡi kiếm, tính từ cổ tay tới mũi kiếm. */
  lBlade: V3;
  rBlade: V3;
  /** Hướng cạnh sắc (pháp tuyến phía lưng cong lồi của lưỡi) muốn quay về, cùng khung với lBlade. */
  lEdge: V3;
  rEdge: V3;
  /** Trọng số giữ hướng cạnh sắc (0 là bỏ, cổ tay chọn roll ít xoắn nhất). */
  edgeWeight: number;
  /** Hướng khuỷu tay chĩa tới. */
  lPole: V3;
  rPole: V3;
  lFoot: V3;
  rFoot: V3;
  /** Góc bàn chân (độ): cúi > 0 là mũi chân chúc xuống (kiễng gót), xoay > 0 là mũi chân xoay ra ngoài. */
  lFootRot: V3;
  rFootRot: V3;
  /** Gối chĩa ra ngoài (0 là thẳng trước). */
  kneeOut: number;
  /** Phần xoắn cổ tay chuyển sang cẳng tay (0..1) để cổ tay đỡ bị vặn. */
  twistShare: number;
  /** Khuỷu tay được tự xoay quanh trục vai tới cổ tay tối đa bao nhiêu độ để bớt vặn cổ tay. */
  swivelMax: number;
  /** Mức phạt mỗi độ xoay khuỷu (tính theo độ xoắn cổ tay tương đương). */
  swivelCost: number;
}

export function basePose(): PoseParams {
  return {
    hipsOff: [0, -0.06, 0],
    hipsRot: [0, 0, 0],
    spineRot: [0, 0, 0],
    headRot: [0, 0, 0],
    look: 0.8,
    spin: 0,
    armFrame: 0,
    lHand: [0.3, -0.85, 0.15],
    rHand: [0.3, -0.85, 0.15],
    lBlade: [0.4, -0.6, 0.7],
    rBlade: [0.4, -0.6, 0.7],
    lEdge: [0.6, -0.8, 0],
    rEdge: [0.6, -0.8, 0],
    edgeWeight: 2,
    lPole: [0.6, -0.2, -0.8],
    rPole: [0.6, -0.2, -0.8],
    lFoot: [0.05, 0, 0.12],
    rFoot: [0.05, 0, -0.12],
    lFootRot: [0, 10, 0],
    rFootRot: [0, 10, 0],
    kneeOut: 0.2,
    twistShare: 0.6,
    swivelMax: 110,
    swivelCost: 0.35,
  };
}

/** Góc (cúi, xoay trái, nghiêng phải) theo độ -> quaternion quanh trục model. */
export function eulerBody(rig: Rig, e: V3): Q {
  const qy = qaxis(rig.up, e[1] * DEG);
  const qx = qaxis(rig.left, e[0] * DEG);
  const qz = qaxis(rig.fwd, e[2] * DEG);
  return qmul(qy, qmul(qx, qz));
}

/** Ghi đè lấy từ clip có sẵn (ví dụ chân và hông của clip chạy Meshy). */
export interface PoseOverride {
  hipsPos: V3;
  /** Chỉ số xương -> quaternion cục bộ. */
  local: Map<number, Q>;
}

export interface PoseResult {
  /** Quaternion cục bộ cho mọi xương (xương không điều khiển giữ rest). */
  local: Q[];
  hipsPos: V3;
  globalRot: Q[];
  globalPos: V3[];
  /** Vị trí mũi kiếm, điểm giữa lưỡi và pháp tuyến cạnh sắc hai bên trong không gian model. */
  tip: Record<Side, V3>;
  mid: Record<Side, V3>;
  edge: Record<Side, V3>;
  /** Chẩn đoán: độ gập cổ tay (độ, so với thế nghỉ) và độ xoắn cổ tay còn lại (độ). */
  wristBend: Record<Side, number>;
  wristTwist: Record<Side, number>;
}

const Y: V3 = [0, 1, 0];
/** Phần độ cúi và độ nghiêng của thân mà đầu đi theo (phần còn lại đầu tự bù để giữ thẳng). */
const HEAD_FOLLOW: V3 = [0.3, 0, 0.3];

/** Trạng thái giữ giữa các mẫu liên tiếp của một clip (góc xoay khuỷu đã chọn). */
export interface PoseState {
  phi: Partial<Record<Side, number>>;
  /** Góc roll bàn tay quanh trục lưỡi kiếm đã chọn ở mẫu trước. */
  psi: Partial<Record<Side, number>>;
  /** Hướng cạnh sắc mong muốn trong không gian model, ghi đè lEdge, rEdge (bộ dựng clip điền theo vận tốc). */
  edgeWorld?: Partial<Record<Side, V3>>;
}

export function evalPose(rig: Rig, p: PoseParams, ov?: PoseOverride, state?: PoseState): PoseResult {
  const n = rig.bones.length;
  const gR: Q[] = new Array(n);
  const gP: V3[] = new Array(n);
  const local: Q[] = new Array(n);
  const idx = rig.idx;
  const S = qaxis(rig.up, p.spin * DEG);
  const qh = qmul(S, eulerBody(rig, p.hipsRot));
  const qs = eulerBody(rig, p.spineRot);
  // Đầu giữ thăng bằng theo trục model: chỉ theo một phần độ cúi, độ nghiêng của thân (HEAD_FOLLOW), theo
  // phần xoay ngang của thân còn lại sau khi trừ look, rồi cộng headRot. Nhờ vậy thân chúi về trước thì
  // đầu tự ngẩng bù, mắt vẫn nhìn phía trước; cổ nằm giữa ngực và đầu.
  const tot: V3 = [wrapDeg(p.hipsRot[0] + p.spineRot[0]), wrapDeg(p.hipsRot[1] + p.spineRot[1]), p.hipsRot[2] + p.spineRot[2]];
  const qHeadW = qmul(
    S,
    eulerBody(rig, [tot[0] * HEAD_FOLLOW[0] + p.headRot[0], tot[1] * (1 - p.look) + p.headRot[1], tot[2] * HEAD_FOLLOW[2] + p.headRot[2]]),
  );
  const qArm = qmul(S, qslerp(QID, qmul(eulerBody(rig, p.hipsRot), qs), p.armFrame));
  const hipsPos = ov ? ov.hipsPos : add(rig.hipsNeutral, [-p.hipsOff[0], p.hipsOff[1], p.hipsOff[2]]);
  const center: V3 = [hipsPos[0], 0, hipsPos[2]];

  const target = new Map<number, Q>();
  let qhEff = qh;
  const tip = { l: [0, 0, 0] as V3, r: [0, 0, 0] as V3 };
  const mid = { l: [0, 0, 0] as V3, r: [0, 0, 0] as V3 };
  const edge = { l: [0, 0, 0] as V3, r: [0, 0, 0] as V3 };
  const tiltRest = { l: norm(flat(rig.bladeDir.l, Y)), r: norm(flat(rig.bladeDir.r, Y)) };
  const wristBend = { l: 0, r: 0 };
  const wristTwist = { l: 0, r: 0 };

  for (const b of rig.order) {
    const bone = rig.bones[b]!;
    const pb = bone.parent;
    const pR = pb >= 0 ? gR[pb]! : QID;
    const pP: V3 = pb >= 0 ? gP[pb]! : [0, 0, 0];
    let pos = pb >= 0 ? add(pP, qrot(pR, bone.t)) : bone.t;
    let rot: Q;
    const ovq = ov?.local.get(b);
    if (ovq) {
      rot = qmul(pR, ovq);
      if (b === idx.hips) {
        pos = ov!.hipsPos;
        qhEff = qmul(rot, qconj(rig.canon.get(b)!));
      }
    } else {
      const t = targetFor(b);
      rot = t ?? qmul(pR, bone.q);
      if (b === idx.hips) pos = hipsPos;
    }
    gR[b] = rot;
    gP[b] = pos;
    target.set(b, rot);
  }
  for (let b = 0; b < n; b++) {
    const pb = rig.bones[b]!.parent;
    local[b] = pb >= 0 ? qmul(qconj(gR[pb]!), gR[b]!) : gR[b]!;
  }
  return { local, hipsPos: gP[idx.hips]!, globalRot: gR, globalPos: gP, tip, mid, edge, wristBend, wristTwist };

  // Hướng toàn cục mong muốn của xương b, hoặc undefined nếu giữ rest so với cha.
  function targetFor(b: number): Q | undefined {
    const c = rig.canon.get(b);
    switch (b) {
      case idx.hips:
        return qmul(qh, c!);
      case idx.spine0:
        return qmul(qmul(qhEff, qslerp(QID, qs, 1 / 3)), c!);
      case idx.spine1:
        return qmul(qmul(qhEff, qslerp(QID, qs, 2 / 3)), c!);
      case idx.spine2:
        return qmul(qmul(qhEff, qs), c!);
      case idx.neck:
        return qmul(qslerp(qmul(qhEff, qs), qHeadW, 0.5), c!);
      case idx.head:
        return qmul(qHeadW, c!);
    }
    for (const s of SIDES) {
      const r = (k: string): number => idx[(s + k) as Role];
      if (b === r("Arm")) return armChain(s, b);
      if (b === r("Fore")) return target.get(-1000 - (s === "l" ? 1 : 2));
      if (b === r("Hand")) return target.get(-2000 - (s === "l" ? 1 : 2));
      if (b === r("UpLeg")) return legChain(s, b);
      if (b === r("Leg")) return target.get(-3000 - (s === "l" ? 1 : 2));
      if (b === r("Foot")) {
        const fr = s === "l" ? p.lFootRot : p.rFootRot;
        const sg = s === "l" ? 1 : -1;
        return qmul(qmul(S, eulerBody(rig, [fr[0], fr[1] * sg, -fr[2] * sg])), c!);
      }
    }
    return undefined;
  }

  // Cả chuỗi tay: tính hướng cánh tay trên, cẳng tay, bàn tay một lượt, cất cẳng tay và bàn tay vào
  // target với khóa âm để lúc duyệt tới thì lấy ra.
  function armChain(s: Side, b: number): Q {
    const pb = rig.bones[b]!.parent;
    const shoulder = add(gP[pb]!, qrot(gR[pb]!, rig.bones[b]!.t));
    const [la, lb] = rig.armLen[s];
    const hand = s === "l" ? p.lHand : p.rHand;
    const pole = s === "l" ? p.lPole : p.rPole;
    const blade = s === "l" ? p.lBlade : p.rBlade;
    const tgt = madd(shoulder, qrot(qArm, sideVec(rig, s, hand)), la + lb);
    const k0 = ik2(shoulder, tgt, la, lb, qrot(qArm, sideVec(rig, s, pole)));
    const hinge = HERO_SURVEY.elbowHinge[s];
    const bl = norm(qrot(qArm, sideVec(rig, s, blade)));
    const bd = rig.bladeDir[s];
    // Hướng cạnh sắc mong muốn: lấy từ state (tự động theo vận tốc) nếu có, không thì từ tham số.
    const edgeW = state?.edgeWorld?.[s] ?? qrot(qArm, sideVec(rig, s, s === "l" ? p.lEdge : p.rEdge));
    const edgeT = norm(flat(edgeW, bl));
    const useEdge = p.edgeWeight > 0 && dot(edgeT, edgeT) > 0.5;
    const edgeLocal = HERO_SURVEY.edgeNormal[s];
    // Hai bậc tự do được tìm cùng lúc: phi xoay khuỷu quanh trục vai tới cổ tay (cổ tay giữ nguyên chỗ) và
    // psi xoay bàn tay quanh trục lưỡi kiếm (roll, quyết định cạnh sắc quay về đâu). Chi phí gồm độ xoắn cổ
    // tay so với cẳng tay, độ gập cổ tay vượt 50 độ, độ lệch cạnh sắc và độ lệch khuỷu so với pole tác giả.
    const axis = norm(sub(k0.end, shoulder));
    type Sol = { up: Q; fore: Q; hand: Q; tw: number; dl: V3; c: number };
    const solve = (phi: number, psi: number): Sol => {
      const r = qaxis(axis, phi * DEG);
      const du = qrot(r, k0.du);
      const dl = qrot(r, k0.dl);
      const h = qrot(r, k0.h);
      const fore = qmap(Y, hinge, dl, h);
      // Thế gốc: Y của bàn tay gần cẳng tay nhất, lệch về phía ngược với hướng lưỡi kiếm nghiêng so với
      // cẳng tay lúc nghỉ, để khi lưỡi kiếm thẳng hàng cẳng tay vẫn có nghiệm duy nhất.
      const hand0 = qmap(bd, Y, bl, madd(dl, qrot(fore, tiltRest[s]), -0.35));
      const hand = useEdge ? qmul(qaxis(bl, psi * DEG), hand0) : hand0;
      const tw = twistAngle(qmul(qconj(fore), hand), Y) / DEG;
      const bend = angleDeg(qrot(hand, Y), dl);
      let c = Math.abs(tw) * 0.5 + Math.abs(phi) * p.swivelCost + Math.max(0, bend - 50) * 1.5;
      if (useEdge) c += angleDeg(qrot(hand, edgeLocal), edgeT) * p.edgeWeight;
      return { up: qmap(Y, hinge, du, h), fore, hand, tw, dl, c };
    };
    const prevPhi = state?.phi[s];
    const prevPsi = state?.psi[s];
    let bestPhi = prevPhi ?? 0;
    let bestPsi = useEdge ? (prevPsi ?? 0) : 0;
    let best = solve(bestPhi, bestPsi);
    const scan = (phis: number[], psis: number[]): void => {
      for (const phi of phis) {
        for (const psi of psis) {
          const r = solve(phi, psi);
          if (r.c < best.c) {
            best = r;
            bestPhi = phi;
            bestPsi = psi;
          }
        }
      }
    };
    const range = (a: number, b: number, st: number): number[] => {
      const out: number[] = [];
      for (let x = a; x <= b + 1e-9; x += st) out.push(x);
      return out;
    };
    // Có góc của mẫu trước thì chỉ tìm quanh đó để khuỷu và bàn tay không nhảy giữa hai nghiệm.
    const phiLo = prevPhi === undefined ? -p.swivelMax : Math.max(-p.swivelMax, prevPhi - 24);
    const phiHi = prevPhi === undefined ? p.swivelMax : Math.min(p.swivelMax, prevPhi + 24);
    const psiC = prevPsi ?? 0;
    const psis = !useEdge ? [0] : prevPsi === undefined ? range(-180, 165, 15) : range(psiC - 45, psiC + 45, 9);
    scan(range(phiLo, phiHi, prevPhi === undefined ? 10 : 6), psis);
    scan(
      range(Math.max(phiLo, bestPhi - 6), Math.min(phiHi, bestPhi + 6), 2),
      useEdge ? range(bestPsi - 8, bestPsi + 8, 2) : [0],
    );
    if (state) state.psi[s] = bestPsi;
    if (state) state.phi[s] = bestPhi;
    const hand3 = best.hand;
    const tw = best.tw * DEG;
    // Chia phần xoắn của bàn tay so với cẳng tay: twistShare sang cẳng tay; khi tay gần duỗi thẳng thì một
    // nửa phần đó lại chuyển tiếp lên cánh tay trên (xoay quanh trục chính nó nên khuỷu, cổ tay không dời).
    const fore = qmul(best.fore, qaxis(Y, tw * p.twistShare));
    const straight = Math.max(0, Math.cos(angleDeg(k0.du, k0.dl) * DEG * 1.5));
    const up = qmul(best.up, qaxis(Y, tw * p.twistShare * 0.5 * straight));
    const k = { ...k0, dl: best.dl };
    wristTwist[s] = (tw * (1 - p.twistShare)) / DEG;
    wristBend[s] = angleDeg(qrot(hand3, Y), k.dl);
    tip[s] = add(k.end, qrot(hand3, HERO_SURVEY.bladeTip[s]));
    mid[s] = add(k.end, qrot(hand3, HERO_SURVEY.bladeMid[s]));
    edge[s] = qrot(hand3, edgeLocal);
    target.set(-1000 - (s === "l" ? 1 : 2), fore);
    target.set(-2000 - (s === "l" ? 1 : 2), hand3);
    return up;
  }

  function legChain(s: Side, b: number): Q {
    const pb = rig.bones[b]!.parent;
    const hip = add(gP[pb]!, qrot(gR[pb]!, rig.bones[b]!.t));
    const [la, lb] = rig.legLen[s];
    const f = s === "l" ? p.lFoot : p.rFoot;
    const fr = s === "l" ? p.lFootRot : p.rFootRot;
    let ankle = add(rig.footBase[s], sideVec(rig, s, [f[0], 0, f[2]]));
    ankle = add(center, qrot(S, sub(ankle, [rig.hipsNeutral[0], 0, rig.hipsNeutral[2]])));
    ankle = madd(ankle, rig.up, f[1] + (fr[0] > 0 ? 0.14 * Math.sin(fr[0] * DEG) : 0));
    const sg = s === "l" ? 1 : -1;
    const knee = qrot(qmul(S, qaxis(rig.up, fr[1] * sg * DEG * 0.5)), sideVec(rig, s, [p.kneeOut, 0, 1]));
    const k = ik2(hip, ankle, la, lb, knee);
    const hinge = HERO_SURVEY.kneeHinge[s];
    target.set(-3000 - (s === "l" ? 1 : 2), qmap(Y, hinge, k.dl, k.h));
    return qmap(Y, hinge, k.du, k.h);
  }
}

/** Đo nhanh: độ cao thấp nhất của cổ chân hai bên (để kiểm chân chạm đất). */
export function ankleHeights(rig: Rig, r: PoseResult): Record<Side, number> {
  return { l: dot(r.globalPos[rig.idx.lFoot]!, rig.up), r: dot(r.globalPos[rig.idx.rFoot]!, rig.up) };
}
