/**
 * Bố cục bảng Nguyệt Ấn tính theo cỡ khung thật (không kéo giãn hai trục như bản cũ).
 * Vị trí nút khai bằng "ô" (1 ô xấp xỉ khoảng cách hai nút kề nhau), gốc ở nút gốc, x sang phải, y xuống dưới.
 * Năm nhánh tỏa như ngôi sao dẹt để hợp màn ngang thấp của điện thoại: Công lên trên (hình thoi),
 * Thủ và Đặc biệt chếch lên hai bên, Máu và Hồi phục chếch xuống hai bên. Cả hình được co đều theo khung,
 * nên khoảng cách giữa các nút không bao giờ nhỏ hơn cỡ nút cộng nhãn cấp.
 * Chỉ là trình bày: dữ liệu luật chơi (cấp, giá, điều kiện mở) vẫn ở src/data/sigils.ts.
 */
import { SIGIL_NODES } from "../../../data/sigils";

/** Vị trí theo ô của từng nút. Nút nào chưa có ở đây thì rơi về tọa độ phần trăm cũ trong dữ liệu. */
const UNITS: Readonly<Record<string, readonly [number, number]>> = {
  core: [0, 0],
  // Công: hình thoi đứng phía trên gốc.
  atk1: [0, -1.08],
  atk2: [-0.98, -1.64],
  atk3: [0.98, -1.64],
  atk4: [0, -2.18],
  // Thủ: chếch lên bên phải. Đặc biệt đối xứng bên trái.
  def1: [1.26, -0.4],
  def2: [2.44, -0.88],
  def3: [3.66, -0.5],
  spc1: [-1.26, -0.4],
  spc2: [-2.44, -0.88],
  spc3: [-3.66, -0.5],
  // Máu: chếch xuống bên phải. Hồi phục đối xứng bên trái.
  vit1: [1.1, 0.84],
  vit2: [2.3, 1.28],
  vit3: [3.52, 0.96],
  rec1: [-1.1, 0.84],
  rec2: [-2.3, 1.28],
  rec3: [-3.52, 0.96],
};

/** Cỡ đĩa nút theo ô, nút gốc lớn hơn. */
const NODE_UNITS = 0.66;
const CORE_SCALE = 1.32;
/** Nhãn cấp nằm dưới đĩa, chiếm thêm chừng này ô ở mép dưới. */
const LABEL_UNITS = 0.24;
/** Cỡ đĩa (px) luôn trong khoảng này để chạm được và không quá to trên màn lớn. */
const MIN_NODE = 34;
const MAX_NODE = 58;
/** Khoảng đệm quanh hình (px) để vòng chọn, vòng sáng không bị cắt. */
const PAD = 12;

export interface NodePos {
  x: number;
  y: number;
}

export interface BoardLayout {
  /** Vị trí tâm nút (px) trong khung. */
  pos: Record<string, NodePos>;
  /** Cỡ đĩa nút thường và nút gốc (px). */
  node: number;
  core: number;
  /** Số px của một ô sau khi co. */
  unit: number;
}

function unitsOf(id: string): readonly [number, number] {
  const u = UNITS[id];
  if (u) return u;
  // Nút mới chưa khai vị trí: lấy tọa độ phần trăm (0..100, gốc ở 50, 50) quy ra ô cho đỡ lệch.
  const n = SIGIL_NODES.find((m) => m.id === id);
  return n ? [(n.x - 50) / 14, (n.y - 50) / 20] : [0, 0];
}

/** Khung bao của cả hình theo ô, đã tính nửa đĩa và nhãn cấp. */
function bounds(): { minX: number; maxX: number; minY: number; maxY: number } {
  let minX = 0;
  let maxX = 0;
  let minY = 0;
  let maxY = 0;
  for (const n of SIGIL_NODES) {
    const [x, y] = unitsOf(n.id);
    const r = (n.id === "core" ? NODE_UNITS * CORE_SCALE : NODE_UNITS) / 2;
    minX = Math.min(minX, x - r);
    maxX = Math.max(maxX, x + r);
    minY = Math.min(minY, y - r);
    maxY = Math.max(maxY, y + r + LABEL_UNITS);
  }
  return { minX, maxX, minY, maxY };
}

const BOUNDS = bounds();

/** Co đều cả hình vào khung w x h (px), đặt giữa. */
export function computeLayout(w: number, h: number): BoardLayout {
  const bw = BOUNDS.maxX - BOUNDS.minX;
  const bh = BOUNDS.maxY - BOUNDS.minY;
  const aw = Math.max(1, w - PAD * 2);
  const ah = Math.max(1, h - PAD * 2);
  let unit = Math.min(aw / bw, ah / bh);
  // Đĩa không lớn quá trần: màn rộng thì giữ cỡ đĩa, chỉ giãn khoảng cách thêm một chút.
  const node = Math.max(MIN_NODE, Math.min(MAX_NODE, unit * NODE_UNITS));
  if (unit * NODE_UNITS > MAX_NODE) unit = Math.min(unit, (MAX_NODE / NODE_UNITS) * 1.35);
  const ox = w / 2 - ((BOUNDS.minX + BOUNDS.maxX) / 2) * unit;
  const oy = h / 2 - ((BOUNDS.minY + BOUNDS.maxY) / 2) * unit;
  const pos: Record<string, NodePos> = {};
  for (const n of SIGIL_NODES) {
    const [x, y] = unitsOf(n.id);
    pos[n.id] = { x: ox + x * unit, y: oy + y * unit };
  }
  return { pos, node, core: Math.min(MAX_NODE * 1.2, node * CORE_SCALE), unit };
}
