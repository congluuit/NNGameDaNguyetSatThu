/**
 * RNG có seed (mulberry32). Mọi ngẫu nhiên trong sim phải đi qua đây, không dùng Math.random,
 * để hai máy cùng seed và cùng chuỗi lệnh cho ra cùng kết quả.
 * Trạng thái chỉ là một số nguyên 32 bit nên lưu vào snapshot rất gọn.
 */
export class Rng {
  private state: number;

  constructor(seed: number) {
    this.state = seed | 0;
  }

  /** Số nguyên không dấu 32 bit. */
  nextU32(): number {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }

  /** Số thực trong [0, 1). */
  next(): number {
    return this.nextU32() / 4294967296;
  }

  /** Số thực trong [min, max). */
  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  /** Số nguyên trong [min, maxExclusive). */
  int(min: number, maxExclusive: number): number {
    return min + Math.floor((maxExclusive - min) * this.next());
  }

  chance(probability: number): boolean {
    return this.next() < probability;
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error("Rng.pick: mảng rỗng");
    return items[this.int(0, items.length)] as T;
  }

  getState(): number {
    return this.state;
  }

  setState(state: number): void {
    this.state = state | 0;
  }
}
