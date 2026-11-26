// Thông tin rig của nhân vật chính dựng từ thế nghỉ (rest) của bộ xương, dùng cho phần tính tư thế.
// Mọi vị trí và hướng ở đây nằm trong không gian model glTF: +X là bên TRÁI nhân vật, +Y lên, +Z phía trước.
// Số đo khảo sát (trục bản lề khuỷu, gối, hướng lưỡi kiếm trong khung bàn tay) ghi trong rig-notes.md.
import {
  type Q,
  type V3,
  add,
  cross,
  len,
  norm,
  qconj,
  qmul,
  qrot,
  qarc,
  qslerp,
  sub,
  flat,
  scale,
} from "./poseMath";

/** Một xương ở thế nghỉ: tên, chỉ số cha (-1 nếu là gốc), dịch chuyển và xoay cục bộ. */
export interface RestBone {
  name: string;
  parent: number;
  t: V3;
  q: Q;
}

export type Side = "l" | "r";
export const SIDES: readonly Side[] = ["l", "r"];

/** Số đo khảo sát riêng cho model hero_fixed.glb (xem rig-notes.md). */
export const HERO_SURVEY = {
  /** Trục bản lề khuỷu tay trong khung cục bộ xương cánh tay trên, chiều dương là chiều gập. */
  elbowHinge: { l: [0.067, 0, -0.998], r: [1, 0, 0.008] } as Record<Side, V3>,
  /** Trục bản lề gối trong khung cục bộ xương đùi, chiều dương là chiều gập. */
  kneeHinge: { l: [0.982, 0, 0.184], r: [0.997, 0, -0.069] } as Record<Side, V3>,
  /** Mũi kiếm trong khung cục bộ xương bàn tay (mét, gốc ở cổ tay). Lưỡi cong, đây là dây cung. */
  bladeTip: { l: [-0.076, 0.96, 0.685], r: [0.103, 0.963, 0.502] } as Record<Side, V3>,
  /**
   * Pháp tuyến cạnh sắc trong khung bàn tay: hướng vuông góc dây cung, nằm trong mặt phẳng lưỡi, chỉ về
   * phía lưng cong lồi (cạnh sắc của kiếm cong).
   */
  edgeNormal: { l: [-0.07, 0.576, -0.815], r: [-0.324, 0.465, -0.824] } as Record<Side, V3>,
  /** Điểm giữa lưỡi kiếm (một nửa chiều dài) trong khung bàn tay, dùng cho vệt chém. */
  bladeMid: { l: [0.002, 0.517, 0.276], r: [0.041, 0.506, 0.198] } as Record<Side, V3>,
};

/** Tên lõi của các xương được điều khiển (bỏ tiền tố "mixamorig:"). */
const ROLE_NAMES = {
  hips: "Hips",
  spine0: "Spine",
  spine1: "Spine1",
  spine2: "Spine2",
  neck: "Neck",
  head: "Head",
  lShoulder: "LeftShoulder",
  lArm: "LeftArm",
  lFore: "LeftForeArm",
  lHand: "LeftHand",
  rShoulder: "RightShoulder",
  rArm: "RightArm",
  rFore: "RightForeArm",
  rHand: "RightHand",
  lUpLeg: "LeftUpLeg",
  lLeg: "LeftLeg",
  lFoot: "LeftFoot",
  lToe: "LeftToeBase",
  rUpLeg: "RightUpLeg",
  rLeg: "RightLeg",
  rFoot: "RightFoot",
  rToe: "RightToeBase",
} as const;
export type Role = keyof typeof ROLE_NAMES;

export interface Rig {
  bones: RestBone[];
  /** Thứ tự duyệt: cha luôn đứng trước con. */
  order: number[];
  restPos: V3[];
  restRot: Q[];
  idx: Record<Role, number>;
  /** Trục cơ thể trong không gian model. */
  left: V3;
  up: V3;
  fwd: V3;
  /** Độ dài cánh tay trên, cẳng tay, đùi, cẳng chân (mét). */
  armLen: Record<Side, [number, number]>;
  legLen: Record<Side, [number, number]>;
  /** Vị trí xương hông ở tư thế đứng thẳng trung tính. */
  hipsNeutral: V3;
  /** Vị trí cổ chân khi đứng thẳng (ngay dưới khớp hông, hơi ra ngoài). */
  footBase: Record<Side, V3>;
  /** Phép xoay toàn cục chuẩn: thân thẳng đứng, vai vuông, bàn chân hướng thẳng trước. */
  canon: Map<number, Q>;
  /** Phép chỉnh xoay thân dưới và thân trên quanh trục đứng cho vuông với hướng trước (áp lên hướng rest). */
  corrHips: Q;
  corrChest: Q;
  /** Hướng lưỡi kiếm (dây cung, đơn vị) trong khung cục bộ bàn tay. */
  bladeDir: Record<Side, V3>;
}

function findBone(bones: RestBone[], core: string): number {
  const i = bones.findIndex((b) => b.name === core || b.name.endsWith(":" + core));
  if (i < 0) throw new Error(`Thiếu xương ${core}`);
  return i;
}

export function buildRig(bones: RestBone[]): Rig {
  const n = bones.length;
  const depth = (i: number): number => (bones[i]!.parent < 0 ? 0 : 1 + depth(bones[i]!.parent));
  const order = [...Array(n).keys()].sort((a, b) => depth(a) - depth(b));
  const restPos: V3[] = new Array(n);
  const restRot: Q[] = new Array(n);
  for (const i of order) {
    const b = bones[i]!;
    if (b.parent < 0) {
      restPos[i] = b.t;
      restRot[i] = b.q;
    } else {
      restPos[i] = add(restPos[b.parent]!, qrot(restRot[b.parent]!, b.t));
      restRot[i] = qmul(restRot[b.parent]!, b.q);
    }
  }
  const idx = {} as Record<Role, number>;
  for (const [role, core] of Object.entries(ROLE_NAMES)) idx[role as Role] = findBone(bones, core);
  const P = (r: Role): V3 => restPos[idx[r]]!;

  const up: V3 = [0, 1, 0];
  const left = norm(flat(sub(P("lUpLeg"), P("rUpLeg")), up));
  const fwd = cross(left, up);

  const seg = (a: Role, b: Role): number => len(sub(P(b), P(a)));
  const armLen: Record<Side, [number, number]> = {
    l: [seg("lArm", "lFore"), seg("lFore", "lHand")],
    r: [seg("rArm", "rFore"), seg("rFore", "rHand")],
  };
  const legLen: Record<Side, [number, number]> = {
    l: [seg("lUpLeg", "lLeg"), seg("lLeg", "lFoot")],
    r: [seg("rUpLeg", "rLeg"), seg("rLeg", "rFoot")],
  };

  // Chỉnh thân về thế vuông: chỉ xoay quanh trục đứng (đường hai vai lệch khoảng 25 độ so với đường hai
  // háng). Không dựng thẳng theo đường nối khớp cột sống: các khớp Spine1, Neck của rig đặt lệch ngang
  // tới 26 độ trong khi lưới thân vốn đứng thẳng (xem rig-notes.md), dựng theo khớp làm thân và đầu vẹo.
  const corrHips = qarc(flat(sub(P("lUpLeg"), P("rUpLeg")), up), left);
  const corrChest = qarc(flat(sub(P("lArm"), P("rArm")), up), left);
  const canon = new Map<number, Q>();
  const setCanon = (r: Role, corr: Q): void => {
    canon.set(idx[r], qmul(corr, restRot[idx[r]]!));
  };
  setCanon("hips", corrHips);
  setCanon("spine0", qslerp(corrHips, corrChest, 1 / 3));
  setCanon("spine1", qslerp(corrHips, corrChest, 2 / 3));
  setCanon("spine2", corrChest);
  setCanon("neck", corrChest);
  setCanon("head", corrChest);
  for (const s of SIDES) {
    // Bàn chân: xoay quanh trục đứng cho mũi chân hướng thẳng trước (rest của chân phải xoay ra ngoài 60 độ).
    const foot = s === "l" ? "lFoot" : "rFoot";
    const toe = s === "l" ? "lToe" : "rToe";
    const toeDir = flat(sub(P(toe), P(foot)), up);
    canon.set(idx[foot], qmul(qarc(toeDir, fwd), restRot[idx[foot]]!));
  }

  // Tư thế đứng trung tính: khớp háng cao hơn cổ chân 97% chiều dài chân, hông đặt ở gốc XZ.
  const ankleY = (P("lFoot")[1] + P("rFoot")[1]) / 2;
  const legAvg = (legLen.l[0] + legLen.l[1] + legLen.r[0] + legLen.r[1]) / 2;
  const hipsRot0 = qmul(corrHips, restRot[idx.hips]!);
  const hipJoint = (r: Role): V3 => qrot(hipsRot0, qrot(qconj(restRot[idx.hips]!), sub(P(r), P("hips"))));
  const jl = hipJoint("lUpLeg");
  const jr = hipJoint("rUpLeg");
  const hipsY = ankleY + legAvg * 0.97 - (jl[1] + jr[1]) / 2;
  const hipsNeutral: V3 = [0, hipsY, 0];
  const footBase: Record<Side, V3> = {
    l: add([jl[0], ankleY, jl[2]], scale(left, 0.03)),
    r: add([jr[0], ankleY, jr[2]], scale(left, -0.03)),
  };

  const bladeDir: Record<Side, V3> = { l: norm(HERO_SURVEY.bladeTip.l), r: norm(HERO_SURVEY.bladeTip.r) };
  return {
    bones,
    order,
    restPos,
    restRot,
    idx,
    left,
    up,
    fwd,
    armLen,
    legLen,
    hipsNeutral,
    footBase,
    canon,
    corrHips,
    corrChest,
    bladeDir,
  };
}

/** Hướng (ra ngoài, lên, trước) theo bên tay/chân -> không gian model. */
export function sideVec(rig: Rig, s: Side, v: V3): V3 {
  const out = s === "l" ? rig.left : scale(rig.left, -1);
  return add(add(scale(out, v[0]), scale(rig.up, v[1])), scale(rig.fwd, v[2]));
}

/** Hướng (phải, lên, trước) -> không gian model. */
export function bodyVec(rig: Rig, v: V3): V3 {
  return add(add(scale(rig.left, -v[0]), scale(rig.up, v[1])), scale(rig.fwd, v[2]));
}

