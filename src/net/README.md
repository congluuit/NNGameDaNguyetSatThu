# src/net

Co-op LAN (Phase 5). Host chạy sim, khách gửi InputCommand và nhận snapshot nén delta kèm sự kiện qua WebRTC
DataChannel. Hai máy trao mã mời bằng QR hoặc dán chuỗi, không cần server. Chi tiết ở `docs/ARCHITECTURE.md`
mục Phase 5.

| File | Việc |
|---|---|
| `types.ts` | Hợp đồng chung cho net, game, ui |
| `protocol.ts` | Tin nhắn, phiên bản, nén lệnh |
| `delta.ts` | Chênh lệch giữa hai snapshot |
| `hostSync.ts`, `clientSync.ts` | Đồng bộ phía host và phía khách (không phụ thuộc DOM, test bằng Node) |
| `session.ts` | Cài `CoopApi`: sảnh, mời, vào phòng, ping |
| `sdpCodec.ts`, `signal.ts` | Mã mời ngắn và kết nối WebRTC |
| `qr.ts` | Vẽ và quét QR |
| `solo.ts` | `CoopApi` luôn chơi đơn cho trang thử |
