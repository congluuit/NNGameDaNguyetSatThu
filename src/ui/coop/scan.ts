/**
 * Khung quét mã QR trong màn Đồng hành: mở camera bằng startQrScan (src/net/qr.ts), đặt video vào khung,
 * chỉ nhận chữ trông như mã co-op. Đọc được mã thì tự tắt camera và gọi onCode một lần.
 */
import { canScan, startQrScan } from "../../net/qr";
import type { QrScanner } from "../../net/qr";
import { looksLikeCode } from "./util";

export interface ScanBox {
  /** Đang mở camera hoặc đang quét. */
  readonly active: boolean;
  /** Mở camera, video đặt vào frame. Lỗi (không có camera) thì ném Error("coop.err.camera"). */
  start(frame: HTMLElement, onCode: (code: string) => void): Promise<void>;
  stop(): void;
}

export { canScan };

export function createScanBox(onActive: (on: boolean) => void): ScanBox {
  let scanner: QrScanner | null = null;
  let active = false;
  /** Tăng mỗi lần start hoặc stop, để lần mở camera cũ (chưa xong) tự hủy. */
  let gen = 0;

  const setActive = (on: boolean): void => {
    if (on === active) return;
    active = on;
    onActive(on);
  };

  function stop(): void {
    gen++;
    if (scanner) {
      scanner.stop();
      scanner.video.remove();
      scanner = null;
    }
    setActive(false);
  }

  return {
    get active() {
      return active;
    },
    async start(frame, onCode) {
      stop();
      const my = ++gen;
      setActive(true);
      let s: QrScanner;
      try {
        s = await startQrScan((text) => {
          if (my !== gen) return;
          stop();
          onCode(text.trim());
        }, looksLikeCode);
      } catch (err) {
        if (my === gen) setActive(false);
        throw err;
      }
      if (my !== gen) {
        // Đã tắt hoặc đóng màn trong lúc chờ quyền camera.
        s.stop();
        return;
      }
      scanner = s;
      s.video.className = "nst-coop-video";
      frame.appendChild(s.video);
    },
    stop,
  };
}
