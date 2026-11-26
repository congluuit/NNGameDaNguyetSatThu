/** Va chạm hình tròn trên mặt phẳng XZ. Không dùng engine vật lý (xem PLAN mục 6.1). */

export interface Circle {
  x: number;
  z: number;
  radius: number;
}

export interface MassCircle extends Circle {
  mass: number;
}

export function circlesOverlap(a: Circle, b: Circle): boolean {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const r = a.radius + b.radius;
  return dx * dx + dz * dz < r * r;
}

export function pointInCircle(px: number, pz: number, c: Circle): boolean {
  const dx = px - c.x;
  const dz = pz - c.z;
  return dx * dx + dz * dz <= c.radius * c.radius;
}

/**
 * Đẩy hai hình tròn chồng nhau ra cho vừa chạm, chia quãng đẩy theo khối lượng
 * (vật nặng bị đẩy ít). Trùng tâm thì tách theo trục +X để kết quả vẫn xác định.
 * Trả về true nếu có đẩy.
 */
export function separateCircles(a: MassCircle, b: MassCircle): boolean {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const r = a.radius + b.radius;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return false;

  let nx = 1;
  let nz = 0;
  let dist = 0;
  if (d2 > 1e-12) {
    dist = Math.sqrt(d2);
    nx = dx / dist;
    nz = dz / dist;
  }
  const penetration = r - dist;
  const total = a.mass + b.mass;
  const wa = total > 0 ? b.mass / total : 0.5;
  const wb = 1 - wa;
  a.x -= nx * penetration * wa;
  a.z -= nz * penetration * wa;
  b.x += nx * penetration * wb;
  b.z += nz * penetration * wb;
  return true;
}
