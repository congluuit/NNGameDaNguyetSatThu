import type { EntityId } from "./entity";

const OFFSET = 32768;

function cellKey(cx: number, cz: number): number {
  return (cx + OFFSET) * 65536 + (cz + OFFSET);
}

/**
 * Lưới không gian đều trên XZ để tìm lân cận. Mỗi thực thể chỉ nằm ở ô chứa tâm,
 * truy vấn tự nới rộng thêm bán kính lớn nhất đã chèn nên không bỏ sót.
 * Xây lại mỗi bước (rẻ với vài trăm thực thể). Thứ tự kết quả xác định:
 * duyệt ô theo z rồi x, trong ô theo thứ tự chèn.
 */
export class SpatialGrid {
  private readonly cells = new Map<number, EntityId[]>();
  private readonly pool: EntityId[][] = [];
  private maxRadius = 0;
  private readonly invCell: number;
  readonly cellSize: number;

  constructor(cellSize: number) {
    if (!(cellSize > 0)) throw new Error("SpatialGrid: cellSize phải > 0");
    this.cellSize = cellSize;
    this.invCell = 1 / cellSize;
  }

  clear(): void {
    for (const list of this.cells.values()) {
      list.length = 0;
      this.pool.push(list);
    }
    this.cells.clear();
    this.maxRadius = 0;
  }

  insert(id: EntityId, x: number, z: number, radius: number): void {
    const key = cellKey(Math.floor(x * this.invCell), Math.floor(z * this.invCell));
    let list = this.cells.get(key);
    if (!list) {
      list = this.pool.pop() ?? [];
      this.cells.set(key, list);
    }
    list.push(id);
    if (radius > this.maxRadius) this.maxRadius = radius;
  }

  /**
   * Ghi vào `out` id các thực thể có thể chạm hình tròn (x, z, radius). Đây là pha thô,
   * người gọi tự kiểm tra khoảng cách thật. Trả về chính `out`.
   */
  queryCircle(x: number, z: number, radius: number, out: EntityId[]): EntityId[] {
    out.length = 0;
    const reach = radius + this.maxRadius;
    const minX = Math.floor((x - reach) * this.invCell);
    const maxX = Math.floor((x + reach) * this.invCell);
    const minZ = Math.floor((z - reach) * this.invCell);
    const maxZ = Math.floor((z + reach) * this.invCell);
    for (let cz = minZ; cz <= maxZ; cz++) {
      for (let cx = minX; cx <= maxX; cx++) {
        const list = this.cells.get(cellKey(cx, cz));
        if (list) for (const id of list) out.push(id);
      }
    }
    return out;
  }
}
