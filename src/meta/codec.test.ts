import { describe, expect, it } from "vitest";
import { base64Decode, base64Encode, decodeExport, encodeExport, utf8Decode, utf8Encode } from "./codec";
import { formatStat } from "./items";

describe("mã hóa chuỗi xuất", () => {
  const samples = ["", "a", "ab", "abc", "Rừng Rễ Đen, Huyết Nguyệt Ấn", "ỹ ọ ẫ đ Đ", "nốt nhạc \u{1D11E} ngoài BMP", '{"x":"Mặt Nạ Xương"}'];

  it("UTF-8 khớp TextEncoder và giải ngược đúng", () => {
    for (const s of samples) {
      const bytes = utf8Encode(s);
      expect(bytes).toEqual(Array.from(new TextEncoder().encode(s)));
      expect(utf8Decode(bytes)).toBe(s);
    }
  });

  it("base64 khớp btoa và giải ngược đúng", () => {
    for (const s of samples) {
      const bytes = utf8Encode(s);
      const b = base64Encode(bytes);
      expect(b).toBe(btoa(String.fromCharCode(...bytes)));
      expect(base64Decode(b)).toEqual(bytes);
    }
  });

  it("gói và mở chuỗi xuất", () => {
    for (const s of samples.slice(1)) expect(decodeExport(encodeExport(s))).toBe(s);
    expect(decodeExport("NST1.@@@")).toBeNull();
    expect(decodeExport("XYZ.abcd")).toBeNull();
    // Byte UTF-8 sai (0xff) thì coi là rác.
    expect(decodeExport("NST1." + base64Encode([0xff, 0x41]))).toBeNull();
    expect(decodeExport("NST1." + base64Encode([0xe1, 0x41]))).toBeNull();
  });

  it("ghi chỉ số cho người đọc", () => {
    expect(formatStat("hp", 18)).toBe("18");
    expect(formatStat("dmgPct", 7.2)).toBe("7.2%");
    expect(formatStat("dmgPct", 7.199999)).toBe("7.2%");
    expect(formatStat("killHeal", 0.36)).toBe("0.36");
    expect(formatStat("critDmgPct", 150)).toBe("150%");
  });
});
