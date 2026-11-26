# Ghi chú khảo sát rig hero_fixed.glb

Đo bằng script Python đọc thẳng GLB (thế nghỉ của node glTF, ma trận nghịch đảo bind, trọng số đỉnh và
các clip Meshy trong file). Mọi số dưới đây nằm trong không gian glTF của model.

## Trục cơ thể

- Gốc scene là node `SmartRigArmature`, không xoay, không co. Thế nghỉ của node trùng hoàn toàn với
  bind pose (sai số 1e-6), nên ma trận rest của Bone trong Babylon dùng được làm thế nghỉ.
- +Y lên, +Z phía trước mặt (mũi chân trái chĩa +Z), +X là bên TRÁI nhân vật (LeftArm ở x = +0.12).
  Babylon đổi tay qua node `__root__` nên trong scene nhân vật vẫn nhìn về +Z. Clip Meshy cũng nhìn +Z.
- Thế nghỉ: đường hai vai lệch khoảng 25 độ quanh trục đứng so với đường hai háng (vai phải lùi ra sau),
  bàn chân phải xoay ra ngoài khoảng 60 độ. `rig.ts` chỉ chỉnh xoay quanh trục đứng (`corrHips`,
  `corrChest`) và xoay bàn chân để tư thế 0 là vai vuông, mũi chân thẳng.
- Khớp cột sống đặt lệch: đường Spine1 tới Neck nghiêng ngang 26 độ, Hips tới Spine1 ngả sau 13 độ,
  trong khi trọng tâm lưới theo từng xương (Spine 1,18 m, Spine1 1,31 m, Neck 1,50 m, Head 1,59 m) gần
  như thẳng đứng (lệch ngang 1 cm, ngả sau 8 độ). Bản đầu dựng thẳng thân theo đường khớp nên cả ngực
  bị vẹo 26 độ; Neck, Head kế thừa phép chỉnh đó cộng với toàn bộ độ cúi của thân nên cổ gập, đầu vẹo
  và cắm xuống khi chạy. Đã bỏ phần dựng thẳng theo khớp.
- Đầu ở thế nghỉ đã đúng dáng đứng thẳng nhìn trước: trong clip Walking và Running của Meshy, hướng
  toàn cục của Neck và Head gần như trùng thế nghỉ (trục Y của Head chỉ lên chóp tóc, lệch đứng 39 độ,
  nên không dùng trục này làm hướng đầu). Pose giờ đặt đầu theo trục model: chỉ theo 30% độ cúi và độ
  nghiêng của thân, cổ lấy giữa ngực và đầu, nên thân chúi thì đầu tự ngẩng bù.
- Hông ở tư thế trung tính cao khoảng 1,0 m, cổ chân 0,19 m. Clip Meshy đặt hông ở x = 0, z = 0, clip tự
  soạn cũng vậy.

## Trục cục bộ của xương

- Với mọi xương Mixamo chính (Hips tới Head, tay, chân), trục cục bộ +Y chỉ đúng tới xương con
  (tích vô hướng 1,000). Bàn tay: +Y lệch hướng ngón giữa 15 đến 25 độ.
- Các trục X, Z cục bộ không theo quy luật đối xứng giữa hai bên (Meshy dựng tùy ý), nên không soạn góc
  Euler cục bộ mà đo bản lề từ clip Meshy:
  - Bản lề khuỷu (trong khung cánh tay trên, chiều dương là gập): trái (0.067, 0, -0.998),
    phải (1, 0, 0.008). Đo trên 873 và 732 mẫu gập trên 35 độ, độ lệch chuẩn 0.
  - Bản lề gối (trong khung đùi): trái (0.982, 0, 0.184), phải (0.997, 0, -0.069).
  - Cổ tay so với cẳng tay lúc nghỉ gần như không xoay (quaternion cục bộ gần đơn vị).

## Kiếm so với bàn tay

- Kiếm dính liền lưới bàn tay, chạy dọc theo hướng ngón tay chứ không vuông góc nắm đấm: kiếm là phần
  nối dài của bàn tay.
- Đo đường tâm lưỡi kiếm (dò từ mũi về cổ tay), tính trong khung cục bộ xương bàn tay, đơn vị mét:

  | | Mũi kiếm | Giữa lưỡi | Dài dây cung | Độ võng lớn nhất |
  |---|---|---|---|---|
  | Trái | (-0.076, 0.960, 0.685) | (0.002, 0.517, 0.276) | 1,18 m | 9 cm |
  | Phải | (0.103, 0.963, 0.502) | (0.041, 0.506, 0.198) | 1,09 m | 8 cm |

- Dây cung lệch trục +Y của bàn tay 28 độ (phải) và 36 độ (trái), về phía +Z cục bộ (phía ngón cái).
- Cạnh sắc: lưỡi cong võng về một phía (độ võng lớn nhất 8 đến 9 cm, nằm trong mặt phẳng lưỡi, trùng
  trục bề ngang của lưỡi ở thanh phải, lệch 35 độ ở thanh trái). Phía lưng cong lồi là cạnh sắc; phía
  đối diện có gai răng cưa gần chuôi (thấy rõ khi chụp gần). Pháp tuyến cạnh sắc, vuông góc dây cung,
  trong khung bàn tay: trái (-0.07, 0.576, -0.815), phải (-0.324, 0.465, -0.824). Hai thanh không đối
  xứng gương theo số vì khung cục bộ hai bàn tay của Meshy không đối xứng.
- Roll bàn tay quanh trục lưỡi được tìm cùng góc xoay khuỷu: chi phí gồm độ lệch cạnh sắc, độ xoắn cổ
  tay so với cẳng tay, độ gập cổ tay quá 50 độ. Phần xoắn còn lại chia 60% sang cẳng tay, và khi tay gần
  duỗi thẳng thì một nửa phần đó tiếp lên cánh tay trên.
  Pose giải hướng bàn tay sao cho dây cung trùng đúng hướng kiếm mong muốn và trục Y bàn tay gần cẳng
  tay nhất. Số này nằm trong `HERO_SURVEY` của `rig.ts`, dùng luôn để tính vị trí mũi kiếm cho vệt chém.

## Trọng số (đã sửa trong tools/model/fix_hero_weights.py)

- Vạt áo bên đùi trái (khoảng 2600 đỉnh) và vài nghìn đỉnh khác (cả vùng háng, gót chân) dính trọng
  số cẳng tay hoặc bàn tay trái. Đã bỏ hoặc nội suy lại từ đỉnh lân cận.
- Remesh hàn bàn tay, chuôi kiếm vào vạt áo ở chỗ chạm nhau lúc đứng nghỉ: cắt 246 tam giác nối.
- Lưỡi kiếm gắn cứng 100% vào xương bàn tay (trước đó dính chút ngón tay, xương phụ vạt áo).
- Giày thừa ở chân phải (bên phải của nhân vật, tức bên trái màn hình khi nhìn thẳng mặt): xương phụ
  Bone_036 (con của RightForeArm, khớp đặt sát sàn cạnh gót phải) và Bone_087 (con của RightHand) ăn
  trọng số 0,13 đến 0,16 vào 58 đỉnh đế và mũi giày phải. Vung tay phải là một mảng đế giày bị kéo theo,
  trông như thừa một chiếc giày dẹt. Đây là cặp gương của lỗi Bone_086 ở chân trái. Đã sửa bằng cách coi
  mọi xương con cháu của cánh tay là thuộc tay khi dọn trọng số ở xa tay.
- Còn lại: một mảng vạt áo nhỏ quanh chuôi kiếm trái vẫn đi theo tay (nằm sát lưỡi kiếm dưới 6 cm,
  thu hẹp vùng giữ thì lưỡi kiếm rơi vụn ở hông); vạt áo trước giữa hai chân bị kéo giãn khi đứng
  tấn sâu (đến khoảng 0,3 m ở attack_4 và dash).

## Chia phần lưới (tools/model/split_hero_parts.py)

- Model chia ba primitive dùng chung một material: 0 là thân, 1 là hai lưỡi liềm (2275 tam giác, 3315 đỉnh),
  2 là vầng trăng đỏ sau lưng (1201 tam giác). Babylon tạo ba lưới tên `output_unwrapped_primitive0..2`.
- Lưỡi chọn đúng như bước 4 của fix_hero_weights.py: đỉnh gắn cứng 100% vào xương bàn tay và cách cổ tay quá
  13 cm. Chuôi trong nắm tay vẫn thuộc thân nên phần phát sáng bắt đầu ngay sau nắm tay.
- Vầng trăng nhận ra bằng trọng số các xương phụ Bone_061 đến Bone_068 trong file Meshy gốc (thứ tự đỉnh trùng
  file đã sửa trọng số). Tam giác lấy theo trung bình trọng số ba đỉnh trên 0,3, để không sót viền hai đầu mũi.
- Trục lưỡi trong không gian lưới (thế nghỉ): trái gốc (0.296, 0.797, 0.179) mũi (0.963, 0.187, 0.746), phải gốc
  (-0.389, 0.777, -0.118) mũi (-1.005, 0.116, 0.220). Shader lưỡi dùng để chạy mạch sáng từ chuôi tới mũi.
- Ở tư thế nghỉ của trại lửa (`setHeroRestStance(true)`) hai lưỡi chĩa ra sau lưng xuống đất, bị thân che gần hết
  khi nhìn từ phía camera trại; tư thế thủ trong trận thì lưỡi chĩa ra trước, thấy rõ.
