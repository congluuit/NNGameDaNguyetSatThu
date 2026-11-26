/*
 * Nén SDP thành mã mời ngắn và dựng lại SDP tối thiểu từ mã đó. Thuần, không DOM, chạy được trong Node.
 *
 * Ý tưởng theo "minimal-webrtc" của fippo và "sdp-compact" của ntsd: phiên chỉ có DataChannel thì
 * trình duyệt chỉ cần ufrag, pwd, vân tay DTLS, vai setup và danh sách ứng viên ICE. Phần còn lại
 * (m-line, sctp-port, BUNDLE...) là hằng số nên bên nhận tự viết lại.
 *
 * Bố cục byte (sau đó base64url, thêm tiền tố "NST1."):
 *   [cờ] [ufrag] [pwd] [vân tay 32 byte] ([mid] nếu cờ có) [số ứng viên] [ứng viên...] [tổng kiểm]
 *   cờ: bit 0 loại (0 offer, 1 answer), bit 1-2 setup (0 actpass, 1 active, 2 passive), bit 3 có mid riêng.
 *   chuỗi: 1 byte đầu, 2 bit cao là kiểu (0 thô, 1 hex thường, 2 bảng chữ ICE 6 bit), 6 bit thấp là độ dài
 *     ký tự. Kiểu thô có độ dài lớn hơn 63 thì 6 bit thấp là 63 và thêm 1 byte độ dài thật.
 *   ứng viên: 1 byte kiểu địa chỉ (0 IPv4, 1 IPv6, 2 tên mDNS dạng uuid.local, 3 tên miền bất kỳ),
 *     địa chỉ (4, 16, 16 byte hoặc chuỗi), cổng 2 byte. Chỉ giữ ứng viên host, UDP, component 1.
 */

export type SignalType = "offer" | "answer";

const PREFIX = "NST1.";
/** Giới hạn số ứng viên để mã còn vừa một QR dễ quét. */
const MAX_CANDIDATES = 6;
const SETUPS = ["actpass", "active", "passive"] as const;
type Setup = (typeof SETUPS)[number];

/** Bảng chữ ICE (ALPHA, DIGIT, "+", "/") trùng đúng bảng base64 chuẩn nên gói được 6 bit một ký tự. */
const ICE_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const B64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

const MDNS_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.local$/;
const IPV4_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const HOST_RE = /^[A-Za-z0-9.-]{1,253}$/;

interface Candidate {
  /** 0 IPv4, 1 IPv6, 2 mDNS uuid, 3 tên miền. */
  kind: number;
  address: string;
  port: number;
}

interface SignalFields {
  type: SignalType;
  setup: Setup;
  ufrag: string;
  pwd: string;
  /** 32 byte SHA-256 của chứng chỉ DTLS. */
  fingerprint: Uint8Array;
  mid: string;
  candidates: Candidate[];
}

function badCode(): Error {
  return new Error("coop.err.badCode");
}

// ---------- Đọc SDP ----------

function parseCandidate(line: string): Candidate | null {
  // candidate:<foundation> <component> <transport> <priority> <address> <port> typ <type> ...
  const parts = line.slice(line.indexOf(":") + 1).trim().split(/\s+/);
  if (parts.length < 8 || parts[1] !== "1" || parts[2]?.toLowerCase() !== "udp") return null;
  if (parts[6] !== "typ" || parts[7] !== "host") return null;
  const address = parts[4] ?? "";
  const port = Number(parts[5]);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
  if (IPV4_RE.test(address)) return ipv4Bytes(address) ? { kind: 0, address, port } : null;
  if (address.includes(":")) return ipv6Bytes(address) ? { kind: 1, address, port } : null;
  if (MDNS_RE.test(address)) return { kind: 2, address, port };
  if (HOST_RE.test(address)) return { kind: 3, address, port };
  return null;
}

function parseSdp(sdp: string, type: SignalType): SignalFields {
  let ufrag = "";
  let pwd = "";
  let fp: Uint8Array | null = null;
  let setup: Setup | null = null;
  let mid = "0";
  let midSeen = false;
  const candidates: Candidate[] = [];
  const seen = new Set<string>();
  for (const raw of sdp.split(/\r?\n/)) {
    const line = raw.trim();
    if (!ufrag && line.startsWith("a=ice-ufrag:")) ufrag = line.slice(12);
    else if (!pwd && line.startsWith("a=ice-pwd:")) pwd = line.slice(10);
    else if (!fp && /^a=fingerprint:sha-256 /i.test(line)) fp = hexColonBytes(line.slice(22));
    else if (!setup && line.startsWith("a=setup:")) {
      const s = line.slice(8) as Setup;
      if (SETUPS.includes(s)) setup = s;
    } else if (!midSeen && line.startsWith("a=mid:")) {
      mid = line.slice(6);
      midSeen = true;
    } else if (line.startsWith("a=candidate:")) {
      const c = parseCandidate(line);
      const key = c ? `${c.address} ${c.port}` : "";
      if (c && !seen.has(key) && candidates.length < MAX_CANDIDATES) {
        seen.add(key);
        candidates.push(c);
      }
    }
  }
  if (!ufrag || !pwd || !fp || fp.length !== 32) throw new Error("coop.err.badSdp");
  return {
    type,
    setup: setup ?? (type === "offer" ? "actpass" : "active"),
    ufrag,
    pwd,
    fingerprint: fp,
    mid,
    candidates,
  };
}

// ---------- Địa chỉ ----------

function ipv4Bytes(a: string): number[] | null {
  const m = IPV4_RE.exec(a);
  if (!m) return null;
  const out = m.slice(1, 5).map(Number);
  return out.every((n) => n <= 255) ? out : null;
}

function ipv6Bytes(a: string): number[] | null {
  if (a.includes("%")) return null; // địa chỉ có zone id không dùng được ở máy khác
  let tail: number[] = [];
  let s = a;
  const v4 = /:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(s);
  if (v4) {
    const b = ipv4Bytes(v4[1] ?? "");
    if (!b) return null;
    tail = b;
    s = s.slice(0, v4.index + 1) + "0:0";
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const back = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const fill = 8 - head.length - back.length;
  if (halves.length === 1 ? fill !== 0 : fill < 1) return null;
  const groups = [...head, ...Array<string>(halves.length === 2 ? fill : 0).fill("0"), ...back];
  const out: number[] = [];
  for (const g of groups) {
    if (!/^[0-9a-fA-F]{1,4}$/.test(g)) return null;
    const n = parseInt(g, 16);
    out.push(n >> 8, n & 0xff);
  }
  if (tail.length) out.splice(12, 4, ...tail);
  return out.length === 16 ? out : null;
}

function ipv6String(b: Uint8Array, at: number): string {
  const groups: string[] = [];
  for (let i = 0; i < 8; i++) groups.push((((b[at + i * 2] ?? 0) << 8) | (b[at + i * 2 + 1] ?? 0)).toString(16));
  // Rút gọn chuỗi số 0 dài nhất thành "::" (RFC 5952) cho dễ đọc, trình duyệt nhận cả hai dạng.
  let bestAt = -1;
  let bestLen = 1;
  for (let i = 0; i < 8; ) {
    if (groups[i] !== "0") {
      i++;
      continue;
    }
    let j = i;
    while (j < 8 && groups[j] === "0") j++;
    if (j - i > bestLen) {
      bestAt = i;
      bestLen = j - i;
    }
    i = j;
  }
  if (bestAt < 0) return groups.join(":");
  return `${groups.slice(0, bestAt).join(":")}::${groups.slice(bestAt + bestLen).join(":")}`;
}

function hexColonBytes(s: string): Uint8Array | null {
  const parts = s.trim().split(":");
  const out = new Uint8Array(parts.length);
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i] ?? "";
    if (!/^[0-9a-fA-F]{2}$/.test(p)) return null;
    out[i] = parseInt(p, 16);
  }
  return out;
}

// ---------- Ghi byte ----------

class Writer {
  readonly bytes: number[] = [];
  u8(n: number): void {
    this.bytes.push(n & 0xff);
  }
  u16(n: number): void {
    this.bytes.push((n >> 8) & 0xff, n & 0xff);
  }
  raw(b: ArrayLike<number>): void {
    for (let i = 0; i < b.length; i++) this.bytes.push((b[i] ?? 0) & 0xff);
  }
  str(s: string): void {
    const len = s.length;
    if (len > 0 && len <= 63 && len % 2 === 0 && /^[0-9a-f]+$/.test(s)) {
      this.u8(0x40 | len);
      for (let i = 0; i < len; i += 2) this.u8(parseInt(s.slice(i, i + 2), 16));
      return;
    }
    if (len > 0 && len <= 63 && [...s].every((c) => ICE_CHARS.includes(c))) {
      this.u8(0x80 | len);
      let acc = 0;
      let bits = 0;
      for (const c of s) {
        acc = (acc << 6) | ICE_CHARS.indexOf(c);
        bits += 6;
        while (bits >= 8) {
          bits -= 8;
          this.u8(acc >> bits);
        }
      }
      if (bits > 0) this.u8(acc << (8 - bits));
      return;
    }
    const enc = new TextEncoder().encode(s);
    if (enc.length > 255) throw new Error("coop.err.badSdp");
    if (enc.length < 63) this.u8(enc.length);
    else {
      this.u8(63);
      this.u8(enc.length);
    }
    this.raw(enc);
  }
}

class Reader {
  private at = 0;
  private readonly b: Uint8Array;
  constructor(b: Uint8Array) {
    this.b = b;
  }
  get done(): boolean {
    return this.at === this.b.length;
  }
  u8(): number {
    if (this.at >= this.b.length) throw badCode();
    return this.b[this.at++] ?? 0;
  }
  u16(): number {
    return (this.u8() << 8) | this.u8();
  }
  take(n: number): Uint8Array {
    if (this.at + n > this.b.length) throw badCode();
    const out = this.b.subarray(this.at, this.at + n);
    this.at += n;
    return out;
  }
  str(): string {
    const head = this.u8();
    const mode = head >> 6;
    let len = head & 63;
    if (mode === 1) {
      if (len % 2) throw badCode();
      let s = "";
      for (const v of this.take(len / 2)) s += v.toString(16).padStart(2, "0");
      return s;
    }
    if (mode === 2) {
      const data = this.take(Math.ceil((len * 6) / 8));
      let s = "";
      let acc = 0;
      let bits = 0;
      let i = 0;
      while (s.length < len) {
        if (bits < 6) {
          acc = ((acc << 8) | (data[i++] ?? 0)) & 0xffff;
          bits += 8;
        }
        bits -= 6;
        s += ICE_CHARS[(acc >> bits) & 63];
      }
      return s;
    }
    if (mode !== 0) throw badCode();
    if (len === 63) len = this.u8();
    return new TextDecoder("utf-8", { fatal: true }).decode(this.take(len));
  }
}

function checksum(bytes: ArrayLike<number>, end: number): number {
  let h = 0x5a;
  for (let i = 0; i < end; i++) h = (h * 31 + (bytes[i] ?? 0)) & 0xff;
  return h;
}

// ---------- base64url ----------

function toBase64Url(bytes: ArrayLike<number>): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0;
    const b = bytes[i + 1] ?? 0;
    const c = bytes[i + 2] ?? 0;
    const n = (a << 16) | (b << 8) | c;
    const left = bytes.length - i;
    out += B64URL[(n >> 18) & 63]! + B64URL[(n >> 12) & 63]!;
    if (left > 1) out += B64URL[(n >> 6) & 63]!;
    if (left > 2) out += B64URL[n & 63]!;
  }
  return out;
}

function fromBase64Url(s: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) throw badCode();
  const out = new Uint8Array(Math.floor((s.length * 6) / 8));
  let acc = 0;
  let bits = 0;
  let o = 0;
  for (const c of s) {
    acc = ((acc << 6) | B64URL.indexOf(c)) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (acc >> bits) & 0xff;
    }
  }
  return out;
}

// ---------- Dựng lại SDP ----------

function buildSdp(f: SignalFields): string {
  // Mã phiên suy từ vân tay cho ổn định (dưới 2^48, an toàn cho mọi trình duyệt).
  let sessId = 0;
  for (let i = 0; i < 6; i++) sessId = sessId * 256 + (f.fingerprint[i] ?? 0);
  const fpHex = Array.from(f.fingerprint, (v) => v.toString(16).toUpperCase().padStart(2, "0")).join(":");
  const lines = [
    "v=0",
    `o=- ${sessId || 1} 2 IN IP4 127.0.0.1`,
    "s=-",
    "t=0 0",
    `a=group:BUNDLE ${f.mid}`,
    "a=msid-semantic: WMS",
    "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
    "c=IN IP4 0.0.0.0",
  ];
  f.candidates.forEach((c, i) => {
    // Ưu tiên kiểu host: 126 << 24, ưu tiên cục bộ giảm dần theo thứ tự gốc, component 1.
    const priority = 126 * 2 ** 24 + (65535 - i) * 256 + 255;
    lines.push(`a=candidate:${i + 1} 1 udp ${priority} ${c.address} ${c.port} typ host generation 0`);
  });
  lines.push(
    `a=ice-ufrag:${f.ufrag}`,
    `a=ice-pwd:${f.pwd}`,
    "a=ice-options:trickle",
    `a=fingerprint:sha-256 ${fpHex}`,
    `a=setup:${f.setup}`,
    `a=mid:${f.mid}`,
    "a=sctp-port:5000",
    "a=max-message-size:262144",
    "a=end-of-candidates",
  );
  return lines.join("\r\n") + "\r\n";
}

// ---------- API ----------

/** Nén SDP cục bộ (sau khi đã gom xong ứng viên ICE) thành mã "NST1.xxxx". Ném coop.err.badSdp nếu thiếu trường. */
export function encodeSignal(sdp: string, type: SignalType): string {
  const f = parseSdp(sdp, type);
  const w = new Writer();
  const customMid = f.mid !== "0";
  w.u8((type === "answer" ? 1 : 0) | (SETUPS.indexOf(f.setup) << 1) | (customMid ? 8 : 0));
  w.str(f.ufrag);
  w.str(f.pwd);
  w.raw(f.fingerprint);
  if (customMid) w.str(f.mid);
  w.u8(f.candidates.length);
  for (const c of f.candidates) {
    w.u8(c.kind);
    if (c.kind === 0) w.raw(ipv4Bytes(c.address) ?? []);
    else if (c.kind === 1) w.raw(ipv6Bytes(c.address) ?? []);
    else if (c.kind === 2) {
      const hex = c.address.slice(0, 36).replace(/-/g, "");
      for (let i = 0; i < 32; i += 2) w.u8(parseInt(hex.slice(i, i + 2), 16));
    }
    else w.str(c.address);
    w.u16(c.port);
  }
  w.u8(checksum(w.bytes, w.bytes.length));
  return PREFIX + toBase64Url(w.bytes);
}

/** Giải mã và dựng lại SDP tối thiểu. Ném Error("coop.err.badCode") nếu mã hỏng hoặc sai định dạng. */
export function decodeSignal(code: string): { type: SignalType; sdp: string } {
  const text = code.replace(/\s+/g, "");
  if (!text.startsWith(PREFIX)) throw badCode();
  const bytes = fromBase64Url(text.slice(PREFIX.length));
  if (bytes.length < 39 || checksum(bytes, bytes.length - 1) !== bytes[bytes.length - 1]) throw badCode();
  const r = new Reader(bytes.subarray(0, bytes.length - 1));
  try {
    const flags = r.u8();
    if (flags & 0xf0) throw badCode();
    const setup = SETUPS[(flags >> 1) & 3];
    if (!setup) throw badCode();
    const type: SignalType = flags & 1 ? "answer" : "offer";
    const ufrag = r.str();
    const pwd = r.str();
    const fingerprint = new Uint8Array(r.take(32));
    const mid = flags & 8 ? r.str() : "0";
    const count = r.u8();
    if (count > MAX_CANDIDATES) throw badCode();
    const candidates: Candidate[] = [];
    for (let i = 0; i < count; i++) {
      const kind = r.u8();
      let address: string;
      if (kind === 0) address = Array.from(r.take(4)).join(".");
      else if (kind === 1) address = ipv6String(r.take(16), 0);
      else if (kind === 2) {
        const h = Array.from(r.take(16), (v) => v.toString(16).padStart(2, "0")).join("");
        address = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}.local`;
      } else if (kind === 3) {
        address = r.str();
        if (!HOST_RE.test(address)) throw badCode();
      } else throw badCode();
      const port = r.u16();
      if (port === 0) throw badCode();
      candidates.push({ kind, address, port });
    }
    if (!r.done || !ufrag || !pwd || !/^[\x21-\x7e]+$/.test(ufrag + pwd + mid)) throw badCode();
    return { type, sdp: buildSdp({ type, setup, ufrag, pwd, fingerprint, mid, candidates }) };
  } catch {
    throw badCode();
  }
}

/** true nếu chuỗi (đã bỏ khoảng trắng, xuống dòng) là mã hợp lệ. */
export function isSignalCode(text: string): boolean {
  try {
    decodeSignal(text);
    return true;
  } catch {
    return false;
  }
}
