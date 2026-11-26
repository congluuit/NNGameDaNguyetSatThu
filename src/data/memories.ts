/**
 * Mảnh ký ức: đoạn truyện ngắn rơi ra từ tinh anh và boss, đọc lại trong Codex.
 *
 * Luật mở (tầng meta thực hiện trong applyRunResult):
 *   - source "boss": mở khi THẮNG stage `stage` (lần nào cũng xét, đã mở rồi thì thôi).
 *   - source "elite": mỗi phòng tinh anh đã dọn trong lượt (thắng hay thua) mở mảnh "elite" kế tiếp
 *     chưa mở của chapter đó, theo thứ tự trong danh sách.
 */

export interface MemoryDef {
  id: string;
  chapter: number;
  source: "elite" | "boss";
  /** Chỉ có ở source "boss". */
  stage?: string;
  title: string;
  /** Các đoạn văn, mỗi phần tử một đoạn. Tổng 60 đến 120 chữ. */
  text: string[];
}

/**
 * Mỗi chapter 4 mảnh từ tinh anh (m<c>-e1 đến e4) và 3 mảnh từ boss (m<c>-b1 đến b3, ứng với ải c-1, c-2, c-3).
 * Thứ tự trong danh sách là thứ tự đọc trong Codex.
 */
export const MEMORY_LIST: MemoryDef[] = [
  {
    id: "m1-e1",
    chapter: 1,
    source: "elite",
    title: "Bảy Cái Bóng",
    text: [
      "Dây thừng thả xuống Vực dài tới mức A Sương đếm tới ba trăm thì bỏ cuộc. Bảy người, bảy cái bóng bám trên vách đá ướt.",
      "Lục Trầm đi cuối, vẫn cười như đi trẩy hội. Mạc Tứ càu nhàu vì dây cứa tay. Dạ Liêm đi đầu, không ai thấy mặt hắn.",
      "Chạm đáy, A Sương ngẩng nhìn miệng Vực. Trăng còn tròn. Con bé bảo trông như một con mắt đang nhìn xuống.",
    ],
  },
  {
    id: "m1-e2",
    chapter: 1,
    source: "elite",
    title: "Đêm Khắc Ấn",
    text: [
      "Hắn nhớ một phòng đá lạnh, mùi mực trộn máu. Mũi kim bạc đi trên lưng hắn chậm rãi như người viết thư.",
      "Người khắc ấn không nói một lời. Đôi tay ấy lạnh như nước giếng, và không run lấy một lần.",
      "Khi ấn thành hình, ai đó ngoài cửa nói khẽ: Huyết Nguyệt. Cả phòng im bặt, như vừa nghe một cái tên không được phép gọi.",
    ],
  },
  {
    id: "m1-b1",
    chapter: 1,
    source: "boss",
    stage: "1-1",
    title: "Rễ Nhớ Máu",
    text: [
      "Rừng rễ đón tiểu đội bằng im lặng. Không tiếng chim, không tiếng côn trùng, chỉ có nấm sáng dọc lối như ai thắp đèn sẵn.",
      "Lục Trầm đi ngang, ghé tai hắn: đội trưởng, mắt anh đỏ. Hắn bảo đó là ánh nấm.",
      "Đêm ấy hắn không ngủ. Lưng hắn nóng dần, như có thứ gì dưới da đang đếm từng hơi thở của sáu người quanh đống lửa.",
    ],
  },
  {
    id: "m1-e3",
    chapter: 1,
    source: "elite",
    title: "A Sương",
    text: [
      "A Sương mười bảy tuổi, nhỏ nhất đội. Con bé mang thanh đoản đao Lão Khấu mài cho, ngày nào cũng lau ba lần, lau tới khi lưỡi soi được mặt.",
      "Có lần nó hỏi: đội trưởng, ấn có đau không. Hắn bảo không, rồi quay đi trước khi nó kịp nhìn mắt hắn.",
      "Đó là câu nói dối đầu tiên hắn nhớ ra được. Hắn không chắc đó là câu cuối cùng.",
    ],
  },
  {
    id: "m1-b2",
    chapter: 1,
    source: "boss",
    stage: "1-2",
    title: "Trăng Bị Cắn",
    text: [
      "Nguyệt thực đến sớm hơn lời hội báo. Qua miệng Vực, vầng trăng tròn bị một bóng đen cắn dần, mép vết cắn đỏ như thịt sống.",
      "Lưng hắn bùng cháy. Hắn hét bảo cả đội chạy đi.",
      "Không ai chạy. Họ rút vũ khí, quay lưng về phía hắn, nhìn vào bóng tối tìm con quái. Họ tin đội trưởng đang thấy thứ họ chưa thấy.",
    ],
  },
  {
    id: "m1-e4",
    chapter: 1,
    source: "elite",
    title: "Đếm Ngược",
    text: [
      "Một mảnh rời rạc, mùi khói lẫn mùi máu. Có tiếng ai gọi tên hắn, rất xa, như vọng lên từ đáy giếng.",
      "Hắn đếm. Sáu. Hắn muốn buông liềm mà tay không nghe lời. Năm. Mùi sắt trong miệng. Bốn. Có ai đó đang khóc.",
      "Ký ức đứt ở đó, gọn như một nhát chém. Phần còn lại, hắn chưa dám nhặt lên.",
    ],
  },
  {
    id: "m1-b3",
    chapter: 1,
    source: "boss",
    stage: "1-3",
    title: "Vết Cắt Đôi",
    text: [
      "Lần này hắn nhớ hết. Lục Trầm ngã trước, không kịp quay lại. Mạc Tứ giơ khiên đỡ, rồi nhận ra mình đang đỡ ai.",
      "A Sương là người cuối cùng. Con bé không chạy, cũng không rút đao. Nó chỉ gọi: đội trưởng.",
      "Trên xác cả sáu người là một vết cắt đôi, cong như hai vầng trăng non. Không con quái nào dưới Vực chém được như vậy. Chỉ có đôi liềm trong tay hắn.",
    ],
  },

  {
    id: "m2-e1",
    chapter: 2,
    source: "elite",
    title: "Mặt Đá",
    text: [
      "Trong hang tinh thể, mỗi mặt đá là một tấm gương. Dạ Liêm thấy mình mười hai tuổi, gầy nhom, ôm một đôi liềm gỗ.",
      "Sau lưng đứa trẻ là một người đàn ông cao, tóc buộc vải đen. Gương mặt người ấy bị vết nứt trên đá chia đôi.",
      "Hắn đưa tay chạm vào. Đá lạnh, và vết nứt dài thêm một chút.",
    ],
  },
  {
    id: "m2-e2",
    chapter: 2,
    source: "elite",
    title: "Hai Tiếng Gõ",
    text: [
      "Thầy dạy hắn gõ sống liềm hai lần trước khi chém. Một tiếng cho kẻ sắp chết, một tiếng cho chính mình.",
      "Hắn hỏi vì sao phải gõ cho mình. Thầy bảo để nhớ rằng mình cũng sẽ có ngày bị gõ.",
      "Năm đó hắn mười bốn tuổi. Hắn cười, cho rằng thầy nói quá. Thầy không cười theo, chỉ gõ nhẹ hai lần lên trán hắn.",
    ],
  },
  {
    id: "m2-b1",
    chapter: 2,
    source: "boss",
    stage: "2-1",
    title: "Tờ Báo Tử",
    text: [
      "Mười năm trước, hội treo một tờ báo tử trong sảnh lớn. Thẩm Khuyết, hy sinh dưới Vực, không tìm được xác.",
      "Dạ Liêm đứng đọc rất lâu. Rồi hắn về phòng, gõ sống liềm hai lần, không biết mình đang chờ ai.",
      "Ba ngày sau, hội chủ gọi hắn lên. Ông ta bảo đã đến lúc hắn nhận một cái ấn xứng tầm.",
    ],
  },
  {
    id: "m2-e3",
    chapter: 2,
    source: "elite",
    title: "Tiếng Cãi Trong Sảnh",
    text: [
      "Đêm trước ngày khắc ấn, hắn nghe tiếng cãi vọng ra từ phòng hội chủ. Một giọng hắn quen, giọng của người đáng lẽ đã chết.",
      "Nó chưa sẵn sàng. Thứ ấn đó không phải ấn, nó là một cái miệng.",
      "Cửa đóng sập. Sáng hôm sau không ai nhắc tới giọng nói ấy. Hắn tự nhủ mình nghe nhầm.",
    ],
  },
  {
    id: "m2-b2",
    chapter: 2,
    source: "boss",
    stage: "2-2",
    title: "Kẻ Không Tên",
    text: [
      "Kẻ đó đứng giữa rừng tinh thể, hai dao buông thõng. Khuôn mặt bị ấn ăn mòn tới mức không còn đường nét.",
      "Trước nhát chém đầu tiên, nó gõ sống dao hai lần.",
      "Dạ Liêm đứng sững. Tay hắn tự nâng liềm, gõ đáp lại hai tiếng, như học trò trả bài. Kẻ không tên khựng lại một nhịp, rồi lao tới.",
    ],
  },
  {
    id: "m2-e4",
    chapter: 2,
    source: "elite",
    title: "Sáu Cái Tên",
    text: [
      "Trong ký ức có một tờ danh sách treo ở sảnh, mực còn ướt. Sáu cái tên đi cùng đội trưởng Dạ Liêm.",
      "Lục Trầm không cha mẹ. Mạc Tứ được nhặt về từ chợ nô. A Sương lớn lên trong trại của hội. Ba người kia cũng vậy.",
      "Không ai trong sáu người có gia đình để hỏi họ đã đi đâu. Hồi đó hắn nghĩ đó là tình cờ.",
    ],
  },
  {
    id: "m2-b3",
    chapter: 2,
    source: "boss",
    stage: "2-3",
    title: "Lá Lệnh",
    text: [
      "Thẩm Khuyết ngã xuống. Trong khoảnh khắc ấn buông hắn ra, mắt hắn sáng lại, và hắn gọi: Liêm.",
      "Trong lớp giáp mục là lá lệnh hắn lấy trộm từ phòng hội chủ, ký từ mười năm trước. Khi nguyệt thực đỏ, thả Huyết Nguyệt xuống cùng sáu người không thân thích. Ấn phải ăn no. Chỉ một người trở về.",
      "Thầy siết cổ tay hắn: ta xuống trước để chặn con. Ta không chặn được.",
    ],
  },

  {
    id: "m3-e1",
    chapter: 3,
    source: "elite",
    title: "Chuông Canh",
    text: [
      "Ký ức này không phải của hắn. Trong đó đuốc còn cháy trên tường, và Thành Chìm khi ấy chưa ngập.",
      "Chuông điểm canh ba. Một người lính trẻ kéo dây, đếm tiếng, rồi nhìn xuống con đường đá dẫn ra cổng.",
      "Hắn đợi đoàn tiếp viện từ trên kia xuống. Hắn đợi tới khi nước đen dâng lên chân tường, rồi qua đầu.",
    ],
  },
  {
    id: "m3-e2",
    chapter: 3,
    source: "elite",
    title: "Huy Hiệu Đồng",
    text: [
      "Dạ Liêm nhặt được một huy hiệu đồng trong bùn. Hình trăng trên đó còn tròn, chưa bị cắn khuyết như dấu của hội bây giờ.",
      "Ký ức trong đồng bốc lên như hơi lạnh: một sảnh đầy người, ai cũng mang ấn, ai cũng còn nhớ tên mình.",
      "Đây là pháo đài đầu tiên của Nguyệt Ảnh Hội. Không sử sách nào của hội nhắc tới nó.",
    ],
  },
  {
    id: "m3-b1",
    chapter: 3,
    source: "boss",
    stage: "3-1",
    title: "Người Giữ Cổng",
    text: [
      "Trong sổ quân của thành có một dòng mực đã nhòe: một người mang ấn, giữ cổng rừng tầng một, chưa về.",
      "Bên lề, ai đó vẽ một cành cây nhỏ, nét vụng như tay trẻ con.",
      "Dạ Liêm nhớ tới Mộc Ma, nhớ những cành rễ quấn quanh một tấm giáp cũ mà hắn tưởng là của con mồi. Hắn đã không nhìn kỹ vết ấn trên tấm giáp ấy.",
    ],
  },
  {
    id: "m3-e3",
    chapter: 3,
    source: "elite",
    title: "Kẻ Bỏ Thành",
    text: [
      "Một người lính đào ngũ. Hắn trèo tường lúc nửa đêm, lưng còn rỉ máu từ vết ấn mới khắc, miệng lẩm nhẩm tên một người đàn bà.",
      "Hắn leo được nửa vách Vực thì quên mất cái tên ấy, rồi quên luôn vì sao mình leo. Hắn dừng lại, nhìn lên, rồi nhìn xuống.",
      "Rồi hắn quay về thành, đứng vào hàng, và không bao giờ rời đi nữa.",
    ],
  },
  {
    id: "m3-b2",
    chapter: 3,
    source: "boss",
    stage: "3-2",
    title: "Lời Thề",
    text: [
      "Người Canh Thành khi ấy còn có tên, còn có vợ đợi ở cổng thành. Hắn quỳ trước một người phụ nữ khoác áo bạc, để bà ta khắc ấn lên lưng.",
      "Hắn thề giữ thành tới khi hội trở lại. Bà ta bảo: sẽ có người đến.",
      "Đôi tay khắc ấn lạnh như nước giếng, và không run lấy một lần. Gương mặt bà ta, ấn đã ăn mất. Chỉ đôi tay ấy là còn.",
    ],
  },
  {
    id: "m3-e4",
    chapter: 3,
    source: "elite",
    title: "Ba Vết Ấn",
    text: [
      "Dạ Liêm xếp lại những gì đã nhặt: mảnh vỏ cây từ rễ Mộc Ma, mảnh giáp mục của thầy, chiếc huy hiệu đồng của thành chìm.",
      "Cả ba mang cùng một nét ấn trăng, chỉ khác độ mòn.",
      "Hắn đưa tay ra sau sờ lưng mình. Nét ấn ấy, hắn đã thấy trong gương mỗi sáng suốt mười năm.",
    ],
  },
  {
    id: "m3-b3",
    chapter: 3,
    source: "boss",
    stage: "3-3",
    title: "Việc Cuối Cùng",
    text: [
      "Người Canh Thành gục xuống, ký ức của hắn tràn ra như nước vỡ bờ. Hắn là người mang ấn đầu tiên xuống Vực.",
      "Ấn ăn tên hắn, ăn mặt vợ con, ăn cả lý do hắn cầm kích. Thứ cuối cùng nó chừa lại là lời thề canh thành.",
      "Mộc Ma, Thẩm Khuyết, kẻ canh thành. Ai mang ấn xuống Vực rồi cũng thành kẻ canh một tầng. Dưới chân tháp, cầu thang xuống tầng bốn đang đợi người kế tiếp.",
    ],
  },
];

export const MEMORIES: Record<string, MemoryDef> = Object.fromEntries(MEMORY_LIST.map((m) => [m.id, m]));
