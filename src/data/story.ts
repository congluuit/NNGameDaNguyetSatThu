/**
 * Truyện: tranh tĩnh kèm chữ ở đầu và cuối chapter, nhân vật phụ ở trại lửa và thoại của họ.
 * Ảnh nằm trong public/assets/story/.
 */

export interface StoryPanel {
  id: string;
  /** Tên file ảnh trong public/assets/story/ (webp, ngang 16:9, cạnh dài 1280). */
  image: string;
  title: string;
  /** Mỗi phần tử là một trang chữ hiện dưới tranh, bấm để sang trang. 1 đến 2 câu mỗi trang. */
  pages: string[];
}

/**
 * Lúc hiện (ui thực hiện, đánh dấu bằng meta.markSeen(id), chỉ tự hiện một lần, xem lại được trong Codex):
 *   prologue: lần đầu mở game, trước khi thấy trại lửa.
 *   ch<N>Intro: trước lượt chơi đầu tiên của chapter N.
 *   ch<N>Outro: khi về trại sau lần đầu thắng ải cuối của chapter N.
 */
export const STORY_PANELS: StoryPanel[] = [
  {
    id: "prologue",
    image: "prologue.webp",
    title: "Đáy Vực",
    pages: [
      "Một nghìn năm trước, Thực Nguyệt cắn mất nửa vầng trăng. Mảnh trăng rơi xuống, đục thủng mặt đất thành Vực.",
      "Mỗi lần nguyệt thực đỏ, Vực lại mở miệng. Nguyệt Ảnh Hội gửi sát thủ xuống, lưng khắc ấn trăng.",
      "Ấn cho họ sức mạnh của mảnh trăng vỡ. Đổi lại, nó ăn dần ký ức của người mang.",
      "Dạ Liêm tỉnh dậy dưới đáy tầng một. Quanh hắn là sáu cái xác khoác áo của hội.",
      "Hắn không nhớ vì sao mình ở đây. Chỉ biết lưng mình nóng rát, như có lửa cháy dưới da.",
    ],
  },
  {
    id: "ch1Intro",
    image: "ch1_intro.webp",
    title: "Rừng Rễ Đen",
    pages: [
      "Dây thừng lên miệng Vực đã đứt. Lối duy nhất còn mở là đi sâu hơn vào rừng.",
      "Rễ đen ăn xuyên đá, xương người mắc trên rễ như quả chín. Nấm sáng soi đường cho cả kẻ săn lẫn con mồi.",
      "Cuối rừng có một thứ đứng canh cổng xuống tầng hai. Người dưới Vực gọi nó là Mộc Ma.",
      "Dạ Liêm siết hai lưỡi liềm. Mỗi con quái gục xuống, ấn trên lưng lại ấm thêm một chút.",
    ],
  },
  {
    id: "ch1Outro",
    image: "ch1_outro.webp",
    title: "Vết Cắt Đôi",
    pages: [
      "Mộc Ma đổ xuống. Mảnh ký ức cuối cùng rơi vào tay Dạ Liêm, rõ như nước soi.",
      "Nguyệt thực đỏ. Ấn thức giấc. Sáu người quay lại nhìn đội trưởng của mình.",
      "Không con quái nào giết họ. Trên xác cả sáu là một vết cắt đôi, cong như hai vầng trăng non.",
      "Dạ Liêm nhìn đôi liềm trong tay. Ấn trên lưng im lặng, như kẻ vừa ăn no.",
    ],
  },
  {
    id: "ch2Intro",
    image: "ch2_intro.webp",
    title: "Hang Tinh Thể",
    pages: [
      "Dưới gốc Mộc Ma là một khe đá dẫn xuống tầng hai. Ánh xanh ngọc hắt lên từ bên dưới.",
      "Ở đây tinh thể mọc thành rừng. Mỗi mặt đá soi lại một gương mặt, có những gương mặt hắn đã quên.",
      "Người dưới Vực đồn có một kẻ không tên lang thang trong hang. Hắn gõ dao hai lần trước mỗi nhát chém.",
      "Dạ Liêm cũng có thói quen ấy. Hắn chỉ không nhớ mình đã học nó từ ai.",
    ],
  },
  {
    id: "ch2Outro",
    image: "ch2_outro.webp",
    title: "Lá Lệnh",
    pages: [
      "Ảnh Sát Vô Danh quỳ xuống giữa rừng tinh thể. Trong hơi thở cuối, mắt hắn sáng lại.",
      "Hắn gọi tên Dạ Liêm, bằng giọng của người thầy đã dạy hắn cầm liềm.",
      "Trong giáp thầy là một lá lệnh mang dấu hội chủ, ký từ mười năm trước, trước cả ngày khắc ấn.",
      "Hội biết ngày ấn thức. Hội chọn sáu người cho ấn ăn. Rồi hội thả Dạ Liêm xuống.",
    ],
  },
  {
    id: "ch3Intro",
    image: "ch3_intro.webp",
    title: "Thành Chìm",
    pages: [
      "Tầng ba mở ra như một cái hồ đen. Giữa hồ là một tòa thành ngập nước tới chân tường.",
      "Chuông thành vẫn điểm canh đều đặn. Trên tường, những bóng giáp đứng gác một tòa thành không còn ai.",
      "Lính gác ở đây không hỏi mật khẩu. Họ nhìn vết ấn trên lưng kẻ lạ, rồi giương giáo.",
      "Trên tòa tháp cao nhất, một gã khổng lồ tựa vào cây kích dài, nhìn xuống. Hắn đã đợi rất lâu.",
    ],
  },
  {
    id: "ch3Outro",
    image: "ch3_outro.webp",
    title: "Người Gác Cuối",
    pages: [
      "Người Canh Thành buông kích. Dưới lớp giáp mục là một vết ấn trăng, cũ hơn mọi vết ấn Dạ Liêm từng thấy.",
      "Mộc Ma, người thầy, kẻ canh thành. Cả ba đều từng mang ấn, đều từng xuống Vực như hắn.",
      "Ấn ăn hết ký ức, chỉ chừa lại một việc để làm. Và họ làm việc đó mãi mãi.",
      "Dưới chân tháp, một cầu thang đá dẫn xuống nơi hơi nóng bốc lên, mùi tro và tiếng búa đều đặn.",
      "Dạ Liêm tự hỏi tầng nào đang đợi mình đứng canh. Và ai đã đặt những người gác ấy ở đó.",
    ],
  },
];

export const STORY: Record<string, StoryPanel> = Object.fromEntries(STORY_PANELS.map((p) => [p.id, p]));

export type NpcId = "smith" | "keeper" | "merchant";

export interface NpcDef {
  id: NpcId;
  name: string;
  /** Vai trò một dòng, hiện dưới tên. */
  role: string;
  /** Ảnh chân dung trong public/assets/story/ (webp vuông 512). */
  portrait: string;
  /** Màn chức năng gắn với nhân vật này ở trại. */
  screen: "equipment" | "sigil" | "chest";
  /** Câu nói vu vơ khi không có thoại mới, rút ngẫu nhiên. */
  idle: string[];
}

export const NPC_LIST: NpcDef[] = [
  {
    id: "smith",
    name: "Lão Khấu",
    role: "Thợ rèn của hội",
    portrait: "npc_smith.webp",
    screen: "equipment",
    idle: [
      "Đồ mòn thì mang lại đây. Ta không rèn cho kẻ chết.",
      "Lưỡi tốt không cứu được tay run. Nhưng lưỡi cùn thì giết chắc.",
      "Đừng nhìn ta. Nhìn cái bao tay rách của ngươi kìa.",
      "Ngày xưa trại này đông lắm. Giờ còn ta với cái đe.",
      "Vàng nằm trong túi thì không chém được ai. Mang đồ tới, ta nâng cho.",
      "Ăn đi. Ở dưới này, đói cũng giết người như quái.",
    ],
  },
  {
    id: "keeper",
    name: "Tịch Nguyệt",
    role: "Người giữ ấn",
    portrait: "npc_keeper.webp",
    screen: "sigil",
    idle: [
      "Ấn đang ngủ. Đừng đánh thức nó vô cớ.",
      "Mảnh ấn không phải đá. Nó còn nhớ chủ cũ.",
      "Trăng ở dưới này không mọc. Nó chỉ đợi.",
      "Tay ta lạnh. Ngươi vẫn chưa quen sao.",
      "Mỗi nhánh trên cây ấn là một con đường. Đường nào cũng phải trả giá.",
      "Ngươi hỏi nhiều hơn trước. Đó là dấu tốt, hoặc dấu xấu.",
    ],
  },
  {
    id: "merchant",
    name: "Mụ Xích",
    role: "Thương nhân Vực",
    portrait: "npc_merchant.webp",
    screen: "chest",
    idle: [
      "Tinh thể đâu? Không có thì đứng xa ra, che hàng của ta.",
      "Hội thả rương xuống, ta vớt lên, ngươi trả tiền. Ai cũng sống.",
      "Tin tức nóng hổi đây. Giá cũng nóng.",
      "Mặt ngươi như vừa đào mả. À, ở dưới này thì đúng thế thật.",
      "Mười rương một lần, chắc chắn có món ra hồn. Mụ Xích chưa lừa ai quá hai lần.",
      "Đừng chết vội. Ngươi còn nợ ta một câu cảm ơn.",
    ],
  },
];

export const NPCS: Record<NpcId, NpcDef> = Object.fromEntries(NPC_LIST.map((n) => [n.id, n])) as Record<NpcId, NpcDef>;

export interface DialogueDef {
  id: string;
  npc: NpcId;
  /** Mở khi đã thắng stage này ("" là có ngay từ đầu). */
  after: string;
  /** Từng câu thoại theo thứ tự. who "npc" là nhân vật phụ nói, "hero" là Dạ Liêm. */
  lines: { who: "npc" | "hero"; text: string }[];
}

/**
 * Mỗi nhân vật có một chuỗi thoại mở dần theo tiến trình. Ui hiện dấu báo khi nhân vật có thoại đã mở
 * mà chưa xem (meta.seen("talk:" + id)), và phát thoại chưa xem cũ nhất.
 */
export const DIALOGUES: DialogueDef[] = [
  {
    id: "smith-1",
    npc: "smith",
    after: "",
    lines: [
      { who: "npc", text: "Còn sống à. Ta tưởng hội lại gửi xuống thêm một cái xác." },
      { who: "hero", text: "Ông là ai." },
      { who: "npc", text: "Khấu. Thợ rèn của hội. Mùa trước hội chủ đẩy ta xuống trông cái trại này." },
      { who: "npc", text: "Đồ nhặt được dưới kia thì mang về đây. Món nào hợp tay, ta nâng cho cứng, cho bén." },
      { who: "hero", text: "Không có vàng." },
      { who: "npc", text: "Thì đi giết thêm. Quái dưới Vực con nào cũng ngậm ít vàng trong bụng." },
    ],
  },
  {
    id: "smith-2",
    npc: "smith",
    after: "1-1",
    lines: [
      { who: "npc", text: "Ngươi về một mình. Sáu đứa kia đâu?" },
      { who: "hero", text: "Chết rồi." },
      { who: "npc", text: "Ta biết. Ta hỏi xem ngươi có biết không." },
      { who: "npc", text: "Trước khi ta xuống đây, con bé A Sương nhờ ta mài thanh đoản đao. Nó bảo muốn chém một thứ cho ra trò." },
      { who: "hero", text: "Nó còn nhỏ." },
      { who: "npc", text: "Ở dưới này không ai nhỏ cả. Đưa giáp đây, ta gõ lại mấy chỗ móp. Đồ tốt thì đáng nâng lên mãi." },
    ],
  },
  {
    id: "smith-3",
    npc: "smith",
    after: "1-3",
    lines: [
      { who: "npc", text: "Ta đi nhặt xác rồi. Sáu người, ta chôn đủ sáu." },
      { who: "hero", text: "Ông thấy vết cắt." },
      { who: "npc", text: "Ta rèn liềm bốn mươi năm. Nhìn vết là biết lưỡi." },
      { who: "hero", text: "Sao ông không nói." },
      { who: "npc", text: "Vì ngươi phải tự thấy. Và vì ngươi vẫn phải sống mà đi tiếp." },
      { who: "npc", text: "Đưa liềm đây. Lưỡi mẻ rồi. Mẻ vì chém người quen." },
    ],
  },
  {
    id: "smith-4",
    npc: "smith",
    after: "2-2",
    lines: [
      { who: "npc", text: "Tầng hai có kẻ gõ dao hai lần trước khi chém, phải không?" },
      { who: "hero", text: "Ông biết hắn." },
      { who: "npc", text: "Thẩm Khuyết. Đôi dao của hắn do ta rèn, chuôi quấn da cá đen." },
      { who: "npc", text: "Mười năm trước hội báo hắn chết. Không xác, không tro, chỉ một tờ giấy." },
      { who: "hero", text: "Hắn chưa chết." },
      { who: "npc", text: "Thế thì ngươi làm nốt việc đó cho tử tế. Mặc giáp tốt nhất vào, hắn không nương tay đâu." },
    ],
  },
  {
    id: "smith-5",
    npc: "smith",
    after: "2-3",
    lines: [
      { who: "npc", text: "Ngồi đi. Có chuyện ta nợ ngươi." },
      { who: "npc", text: "Trước ngày nguyệt thực, hội gửi lệnh xuống trại: dọn chỗ ngủ cho một người." },
      { who: "hero", text: "Một." },
      { who: "npc", text: "Một. Ta tưởng chúng viết nhầm. Ta già rồi, ta muốn tin là chúng viết nhầm." },
      { who: "hero", text: "Ông không có lỗi." },
      { who: "npc", text: "Có hay không thì ta tự biết. Từ giờ ngươi mang gì tới, ta rèn bằng hết sức. Coi như trả nợ cho sáu đứa nhỏ." },
    ],
  },
  {
    id: "smith-6",
    npc: "smith",
    after: "3-3",
    lines: [
      { who: "npc", text: "Giáp của gã canh thành, kiểu tán đinh ấy là của thầy ta. Cả ba kẻ canh tầng đều từng là người của hội." },
      { who: "hero", text: "Ông biết từ bao giờ." },
      { who: "npc", text: "Từ khi ngươi mang mảnh giáp ấy về. Còn chuyện này. Ngươi nghe tiếng búa dưới cầu thang chưa?" },
      { who: "hero", text: "Ba nhịp nặng, một nhịp nhẹ." },
      { who: "npc", text: "Thầy ta đánh búa đúng như thế. Hội bảo ông chết trong lò. Hội cũng bảo Thẩm Khuyết chết." },
      { who: "npc", text: "Xuống đó thì mặc giáp dày vào. Gặp ông ấy, đừng nhắc tên ta." },
    ],
  },
  {
    id: "keeper-1",
    npc: "keeper",
    after: "",
    lines: [
      { who: "npc", text: "Ngươi tỉnh rồi. Ấn trên lưng ngươi vẫn còn đỏ." },
      { who: "hero", text: "Cô là ai." },
      { who: "npc", text: "Tịch Nguyệt, người giữ ấn. Ta xuống sau ngươi một ngày." },
      { who: "hero", text: "Ai gửi cô." },
      { who: "npc", text: "Người muốn ngươi sống. Mảnh ấn nhặt được thì mang tới đây, ta khắc nó lên cây ấn cho ngươi." },
    ],
  },
  {
    id: "keeper-2",
    npc: "keeper",
    after: "1-3",
    lines: [
      { who: "npc", text: "Ngươi đã nhớ ra. Ta thấy trên mặt ngươi." },
      { who: "hero", text: "Cô không ngạc nhiên." },
      { who: "npc", text: "Huyết Nguyệt Ấn không ăn ký ức. Nó ăn mạng, và ngày nguyệt thực là ngày nó đói nhất." },
      { who: "hero", text: "Vậy sao ta quên." },
      { who: "npc", text: "Có những thứ ấn không lấy, người ta tự chôn đi. Ngồi xuống. Nhánh Máu trên cây ấn sẽ giúp ngươi đứng vững hơn." },
    ],
  },
  {
    id: "keeper-3",
    npc: "keeper",
    after: "2-1",
    lines: [
      { who: "npc", text: "Hang tinh thể làm ngươi bồn chồn." },
      { who: "hero", text: "Mặt đá soi ra một người. Ta biết người đó." },
      { who: "npc", text: "Đá ở đó nhớ lâu hơn người. Đừng nhìn nó quá lâu." },
      { who: "hero", text: "Cô từng xuống đó." },
      { who: "npc", text: "Ta từng xuống nhiều nơi. Mảnh ấn đâu? Đường còn dài, ngươi cần cả nhánh Công lẫn nhánh Thủ." },
    ],
  },
  {
    id: "keeper-4",
    npc: "keeper",
    after: "2-3",
    lines: [
      { who: "hero", text: "Lá lệnh có dấu hội chủ. Ký từ mười năm trước." },
      { who: "npc", text: "Ta biết." },
      { who: "hero", text: "Từ đầu." },
      { who: "npc", text: "Ta biết ngươi sẽ xuống. Ta không biết ngươi còn sống mà hỏi ta câu đó." },
      { who: "hero", text: "Cô là người của hội." },
      { who: "npc", text: "Ta là người giữ ấn. Hội đến rồi đi, ấn thì còn. Quay lưng lại, vết ấn của ngươi lại rỉ máu rồi." },
    ],
  },
  {
    id: "keeper-5",
    npc: "keeper",
    after: "3-1",
    lines: [
      { who: "npc", text: "Thành Chìm. Ta từng thấy nó khi còn khô, khi chuông còn có người kéo." },
      { who: "hero", text: "Đó là bao giờ." },
      { who: "npc", text: "Lâu đến mức ngươi sẽ không tin." },
      { who: "hero", text: "Cô không già đi." },
      { who: "npc", text: "Người giữ ấn thì không. Ấn giữ lại cho ta đúng thứ nó lấy đi của ngươi." },
    ],
  },
  {
    id: "keeper-6",
    npc: "keeper",
    after: "3-3",
    lines: [
      { who: "hero", text: "Họ đều từng mang ấn. Mộc Ma, thầy ta, kẻ canh thành." },
      { who: "npc", text: "Phải." },
      { who: "hero", text: "Ấn ăn hết, người ta thành thứ canh cửa." },
      { who: "npc", text: "Ấn ăn hết, chỉ còn lại một việc. Họ làm việc đó vì không còn gì khác để làm." },
      { who: "hero", text: "Còn ta." },
      { who: "npc", text: "Người Canh Thành từng hỏi ta đúng câu ấy. Ngồi xuống. Tầng bốn nóng lắm, ngươi cần cây ấn hơn bao giờ hết." },
    ],
  },
  {
    id: "merchant-1",
    npc: "merchant",
    after: "",
    lines: [
      { who: "npc", text: "Ồ, một con mồi biết đi. Hiếm đấy." },
      { who: "hero", text: "Bà bán gì." },
      { who: "npc", text: "Bà cái gì, gọi Mụ Xích. Ta bán rương. Hội thả rương xuống cho lính của họ, lính chết hết, ta vớt lên." },
      { who: "hero", text: "Rồi bán lại cho lính." },
      { who: "npc", text: "Cho lính còn sống, chính xác. Tinh thể kiếm ở phòng tinh anh với lúc thắng ải. Đủ tinh thể thì ta mở rương cho." },
    ],
  },
  {
    id: "merchant-2",
    npc: "merchant",
    after: "1-2",
    lines: [
      { who: "npc", text: "Tin mới đây. Ai mua tin không?" },
      { who: "hero", text: "Không." },
      { who: "npc", text: "Thì ta cho không. Rễ ở rừng này nhớ máu. Chỗ nào có máu cũ, nó mọc dày nhất." },
      { who: "hero", text: "Rồi sao." },
      { who: "npc", text: "Rồi chỗ ngươi tỉnh dậy, rễ dày như tóc. Ngươi tự nghĩ tiếp. Còn tin thứ hai, cũng cho không: mở mười rương một lần chắc chắn có đồ Hiếm." },
    ],
  },
  {
    id: "merchant-3",
    npc: "merchant",
    after: "1-3",
    lines: [
      { who: "npc", text: "Mặt ngươi trắng như bột. Cuối cùng cũng nhớ ra rồi hả." },
      { who: "hero", text: "Bà biết." },
      { who: "npc", text: "Ta sống dưới Vực ba mươi năm. Ta ngửi được mùi kẻ vừa giết người quen." },
      { who: "hero", text: "Sao không nói." },
      { who: "npc", text: "Tin đó đắt quá, ngươi không trả nổi. Thôi, mua cái rương đi. Buồn thì phải tiêu tiền." },
    ],
  },
  {
    id: "merchant-4",
    npc: "merchant",
    after: "2-1",
    lines: [
      { who: "npc", text: "Tầng hai có một gã không tên. Ta bán tin về hắn, giá rẻ." },
      { who: "hero", text: "Nói." },
      { who: "npc", text: "Hắn gõ dao hai lần trước khi chém. Và vừa chém vừa lẩm bẩm một cái tên, không ai nghe rõ." },
      { who: "hero", text: "Hai lần." },
      { who: "npc", text: "Ngươi biết hắn. Biết thế ta đã đòi giá cao hơn." },
    ],
  },
  {
    id: "merchant-5",
    npc: "merchant",
    after: "3-1",
    lines: [
      { who: "npc", text: "Giờ ngươi biết chuyện lá lệnh rồi, ta nói được." },
      { who: "hero", text: "Nói." },
      { who: "npc", text: "Một tháng trước nguyệt thực, ta vớt được một rương của hội. Trên nắp ghi: gửi Dạ Liêm, một suất." },
      { who: "hero", text: "Một suất." },
      { who: "npc", text: "Ta tưởng hội keo kiệt. Hóa ra hội tính sẵn. Rương ấy ta vẫn giữ, giá hữu nghị cho chính chủ." },
    ],
  },
  {
    id: "merchant-6",
    npc: "merchant",
    after: "3-2",
    lines: [
      { who: "npc", text: "Thành Chìm à. Mẹ ta từng bán nến cho lính gác ở đó." },
      { who: "hero", text: "Họ là xác." },
      { who: "npc", text: "Xác cũng cần soi đường. Họ trả bằng bạc cổ, đúc từ thời chẳng ai còn nhớ." },
      { who: "hero", text: "Họ vẫn trả." },
      { who: "npc", text: "Trừ lão đội trưởng gác cổng, còn nợ mẹ ta ba cây nến. Gặp lão thì đòi giúp. Đùa thôi, cứ chém trước rồi hẵng đòi." },
    ],
  },
];
