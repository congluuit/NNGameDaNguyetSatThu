import { describe, expect, it } from "vitest";
import { decodeSignal, encodeSignal, isSignalCode } from "./sdpCodec";

const CHROME_FP =
  "6B:8B:F0:65:5F:78:E2:51:3B:AC:6F:F3:3F:46:1B:35:DC:B8:5F:64:1A:24:C2:43:F0:A1:58:D0:A1:2C:19:08";
const FIREFOX_FP =
  "AB:4F:12:9C:00:7E:D3:21:88:5A:66:B1:C4:E9:0F:73:2A:DD:51:9B:47:C0:3E:8F:12:A6:B7:5C:E4:01:FF:20";

// Offer thật của Chrome (rút gọn số id), có hai ứng viên mDNS, một IPv4 và một TCP.
const CHROME_OFFER = [
  "v=0",
  "o=- 4611731400430051336 2 IN IP4 127.0.0.1",
  "s=-",
  "t=0 0",
  "a=group:BUNDLE 0",
  "a=extmap-allow-mixed",
  "a=msid-semantic: WMS",
  "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
  "c=IN IP4 0.0.0.0",
  "a=candidate:2999745851 1 udp 2122260223 3c1f4e7a-9b2d-4c6e-8f10-2a3b4c5d6e7f.local 54400 typ host generation 0 network-id 1",
  "a=candidate:1162875081 1 udp 2122194687 7d8e9f00-1122-4334-8556-778899aabbcc.local 61022 typ host generation 0 network-id 2",
  "a=candidate:4233069003 1 udp 2122129151 192.168.1.23 50123 typ host generation 0 network-id 3 network-cost 10",
  "a=candidate:3015418483 1 tcp 1518280447 3c1f4e7a-9b2d-4c6e-8f10-2a3b4c5d6e7f.local 9 typ host tcptype active generation 0 network-id 1",
  "a=ice-ufrag:Kq7Z",
  "a=ice-pwd:bR2y+x/9lPqz0WvC3dE4fG5h",
  "a=ice-options:trickle",
  `a=fingerprint:sha-256 ${CHROME_FP}`,
  "a=setup:actpass",
  "a=mid:0",
  "a=sctp-port:5000",
  "a=max-message-size:262144",
  "",
].join("\r\n");

// Answer thật của Firefox: vân tay ở mức phiên, UDP viết hoa, có IPv6 và TCP.
const FIREFOX_ANSWER = [
  "v=0",
  "o=mozilla...THIS_IS_SDPARTA-99.0 7062214410436405893 0 IN IP4 0.0.0.0",
  "s=-",
  "t=0 0",
  "a=sendrecv",
  `a=fingerprint:sha-256 ${FIREFOX_FP}`,
  "a=group:BUNDLE 0",
  "a=ice-options:trickle",
  "a=msid-semantic:WMS *",
  "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
  "c=IN IP4 0.0.0.0",
  "a=candidate:0 1 UDP 2122252543 a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d.local 52713 typ host",
  "a=candidate:2 1 UDP 2122187007 2001:db8:0:0:0:0:0:1a2b 52714 typ host",
  "a=candidate:1 1 TCP 2105524479 a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d.local 9 typ host tcptype active",
  "a=sendrecv",
  "a=end-of-candidates",
  "a=ice-pwd:3f5e1c0d9a8b7c6d5e4f3a2b1c0d9e8f",
  "a=ice-ufrag:9a8b7c6d",
  "a=mid:0",
  "a=setup:active",
  "a=sctp-port:5000",
  "a=max-message-size:1073741823",
  "",
].join("\r\n");

function attr(sdp: string, name: string): string[] {
  return sdp
    .split("\r\n")
    .filter((l) => l.startsWith(`a=${name}:`))
    .map((l) => l.slice(name.length + 3));
}

function candidateAddrs(sdp: string): string[] {
  return attr(sdp, "candidate").map((c) => {
    const p = c.split(" ");
    return `${p[2]} ${p[4]} ${p[5]} ${p[7]}`;
  });
}

describe("sdpCodec", () => {
  it("giữ đủ trường của offer Chrome", () => {
    const code = encodeSignal(CHROME_OFFER, "offer");
    expect(code.startsWith("NST1.")).toBe(true);
    const { type, sdp } = decodeSignal(code);
    expect(type).toBe("offer");
    expect(attr(sdp, "ice-ufrag")).toEqual(["Kq7Z"]);
    expect(attr(sdp, "ice-pwd")).toEqual(["bR2y+x/9lPqz0WvC3dE4fG5h"]);
    expect(attr(sdp, "fingerprint")).toEqual([`sha-256 ${CHROME_FP}`]);
    expect(attr(sdp, "setup")).toEqual(["actpass"]);
    expect(attr(sdp, "mid")).toEqual(["0"]);
    expect(candidateAddrs(sdp)).toEqual([
      "udp 3c1f4e7a-9b2d-4c6e-8f10-2a3b4c5d6e7f.local 54400 host",
      "udp 7d8e9f00-1122-4334-8556-778899aabbcc.local 61022 host",
      "udp 192.168.1.23 50123 host",
    ]);
    expect(sdp).toContain("m=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n");
    expect(sdp).toContain("a=sctp-port:5000\r\n");
    expect(sdp.endsWith("\r\n")).toBe(true);
    // Ưu tiên ứng viên giảm dần theo thứ tự gốc.
    const prios = attr(sdp, "candidate").map((c) => Number(c.split(" ")[3]));
    expect(prios).toEqual([...prios].sort((a, b) => b - a));
  });

  it("giữ đủ trường của answer Firefox", () => {
    const code = encodeSignal(FIREFOX_ANSWER, "answer");
    const { type, sdp } = decodeSignal(code);
    expect(type).toBe("answer");
    expect(attr(sdp, "ice-ufrag")).toEqual(["9a8b7c6d"]);
    expect(attr(sdp, "ice-pwd")).toEqual(["3f5e1c0d9a8b7c6d5e4f3a2b1c0d9e8f"]);
    expect(attr(sdp, "fingerprint")).toEqual([`sha-256 ${FIREFOX_FP}`]);
    expect(attr(sdp, "setup")).toEqual(["active"]);
    expect(candidateAddrs(sdp)).toEqual([
      "udp a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d.local 52713 host",
      "udp 2001:db8::1a2b 52714 host",
    ]);
  });

  it("mã ổn định khi nén lại SDP đã dựng", () => {
    for (const [sdp, type] of [
      [CHROME_OFFER, "offer"],
      [FIREFOX_ANSWER, "answer"],
    ] as const) {
      const code = encodeSignal(sdp, type);
      expect(encodeSignal(decodeSignal(code).sdp, type)).toBe(code);
    }
  });

  it("mã đủ ngắn cho QR", () => {
    const offer = encodeSignal(CHROME_OFFER, "offer");
    const answer = encodeSignal(FIREFOX_ANSWER, "answer");
    expect(offer.length).toBeLessThan(200);
    expect(answer.length).toBeLessThan(200);
    expect(offer).toMatch(/^NST1\.[A-Za-z0-9_-]+$/);
  });

  it("chịu được khoảng trắng và xuống dòng khi dán", () => {
    const code = encodeSignal(CHROME_OFFER, "offer");
    const messy = `  ${code.slice(0, 40)}\r\n${code.slice(40, 90)}\n ${code.slice(90)}\t \n`;
    expect(decodeSignal(messy)).toEqual(decodeSignal(code));
    expect(isSignalCode(messy)).toBe(true);
  });

  it("giữ IPv4, IPv6 rút gọn, tên miền thường và mid riêng", () => {
    const sdp = CHROME_OFFER.replace("a=mid:0", "a=mid:data").replace(
      "a=candidate:3015418483 1 tcp",
      [
        "a=candidate:9 1 udp 1 ::1 4000 typ host",
        "a=candidate:10 1 udp 1 fe80::1%eth0 4001 typ host",
        "a=candidate:11 1 udp 1 my-pc.lan 4002 typ host",
        "a=candidate:12 1 udp 1 10.0.0.9 4003 typ srflx raddr 0.0.0.0 rport 0",
        "a=candidate:3015418483 1 tcp",
      ].join("\r\n"),
    );
    const { sdp: out } = decodeSignal(encodeSignal(sdp, "offer"));
    expect(attr(out, "mid")).toEqual(["data"]);
    expect(out).toContain("a=group:BUNDLE data");
    expect(candidateAddrs(out).slice(3)).toEqual(["udp ::1 4000 host", "udp my-pc.lan 4002 host"]);
  });

  it("từ chối mã rác", () => {
    const good = encodeSignal(CHROME_OFFER, "offer");
    const body = good.slice(5);
    const flip = body[20] === "A" ? "B" : "A";
    const bad = [
      "",
      "hello",
      "NST1.",
      "NST1.!!!!",
      `NST2.${body}`,
      `nst1.${body}`,
      good.slice(0, -3),
      good + "AA",
      `NST1.${body.slice(0, 20)}${flip}${body.slice(21)}`,
      "NST1.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    ];
    for (const b of bad) {
      expect(() => decodeSignal(b), b).toThrow("coop.err.badCode");
      expect(isSignalCode(b)).toBe(false);
    }
  });

  it("báo lỗi khi SDP thiếu trường bắt buộc", () => {
    expect(() => encodeSignal("v=0\r\n", "offer")).toThrow("coop.err.badSdp");
  });
});
