/**
 * Hồi máu tự nhiên trong lượt chơi, không cần thẻ phần thưởng. Một ải có 10 phòng nên chỉ dựa vào hồi máu
 * sau phòng (REWARD_TUNING.healOnRoomClearPct) và thẻ thì máu cạn dần tới boss. Ba nguồn bổ sung:
 *
 * - Hồi dần: không mất máu regenDelaySec giây thì máu tự hồi chậm. Né giỏi thì được thưởng.
 * - Nghỉ chân: phòng đã sạch (lúc chọn phần thưởng, lúc đi tới cửa) thì máu hồi thêm, có trần mỗi phòng
 *   để 10 phòng vẫn là một chặng phải giữ máu. Phòng ngay trước boss trần cao hơn.
 * - Huyết Ảnh: một phần máu vừa mất hiện thành vệt sọc trên thanh máu. Đánh trúng quái trong lúc vệt còn thì
 *   lấy lại dần. Vệt giữ một nhịp rồi tụt nhanh, nên phải đánh trả ngay thay vì chạy vòng.
 *
 * Mọi số theo phần máu tối đa. Sim đọc mỗi tick nên sửa trực tiếp được (bảng chỉnh số ở bản dev, nhóm "recovery").
 * Số hiện tại cân bằng bằng tools/balance/campaign.sim.ts: bot đứng chịu đòn không né vẫn thua gần hết,
 * mức né trung bình qua ải khó (chapter 3) dễ thở hơn hẳn. Bot luôn bị trúng đòn nên mô phỏng gần như không
 * thấy hồi dần; người chơi thật né được sẽ nhận nhiều hơn.
 */
export const RECOVERY = {
  /** Hồi dần trong trận: phần máu tối đa mỗi giây, bắt đầu sau regenDelaySec giây không mất máu. */
  regenPctPerSec: 0.005,
  regenDelaySec: 5,

  /** Nghỉ chân: phòng sạch thì hồi calmPctPerSec mỗi giây, tối đa calmCapPct mỗi phòng (đầy trong khoảng 3 giây). */
  calmPctPerSec: 0.02,
  calmCapPct: 0.06,
  /** Phòng ngay trước boss: trần và tốc độ riêng (đầy trong khoảng thời gian như phòng thường). */
  calmCapBeforeBossPct: 0.15,
  calmBeforeBossPctPerSec: 0.05,

  /** Huyết Ảnh: phần máu vừa mất thành vệt ảnh (0.35 là hơn một phần ba). */
  rallyRatio: 0.35,
  /** Vệt giữ nguyên chừng này giây sau mỗi lần trúng đòn, rồi tụt rallyDecayPctPerSec máu tối đa mỗi giây. */
  rallyHoldSec: 1.2,
  rallyDecayPctPerSec: 0.1,
  /** Mỗi đòn trúng quái (đòn đánh, chiêu, đạn của người chơi; không tính vòng nguyên tố, độc) lấy lại chừng này, ít nhất 1 máu. */
  rallyPerHitPct: 0.008,
};
