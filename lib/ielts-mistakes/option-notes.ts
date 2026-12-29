/**
 * Why the other answers are wrong, for redo questions with options or True / False /
 * Not Given. Written by hand from the passage or recording, for questions in the
 * user's own Mistake log. Key: "skill|set|test|question".
 *
 * A note starting with "!" is a real distractor: the text mentions it, or it is easy
 * to hear or read as the answer. The rest can be ruled out at once.
 */
type OptionNotes = Record<string, string>;

const L = (cam: number, test: number, q: number) => `listening|cambridge-${cam}|test-${test}|${q}`;
const R = (cam: number, test: number, q: number) => `reading|cambridge-${cam}|test-${test}|${q}`;

const LESSONS: OptionNotes = {
  A: "!Có nhắc bơi, nhưng là lớp đang có và rất đông: \"there's a waiting list\". Câu hỏi cần lớp mới.",
  D: "!Đạp xe cũng đang có sẵn: \"another favourite\", hàng chục học sinh đã tham gia.",
  E: "!\"We already teach…\" sound and lighting: chữ already cho biết lớp này không mới.",
};
const FIRST_WEEK: OptionNotes = {
  B: "!Có câu \"You're here to learn\", nhưng không hề nói học từ lỗi sai.",
  D: "!Người mentor sẽ giúp tìm \"areas for improvement\", nhưng không khuyên cách đón nhận góp ý.",
  E: "!Nghe thấy \"quite challenging\", nhưng đó là mô tả tuần đầu, không phải lời khuyên hãy thích thử thách.",
};

export const OPTION_NOTES: Record<string, OptionNotes> = {
  // ——— Reading: options ———
  [R(15, 3, 19)]: {
    i: "!Đoạn F có giá tiền, nhưng là giá bán cho khách. Tiền để sản xuất nằm ở đoạn G.",
    iv: "!Có nhắc nước nghèo và nước giàu, nhưng chỉ để nói giá khác nhau. Các nhóm khách hàng nằm ở đoạn E.",
  },
  [R(15, 3, 20)]: {
    iv: "!Có kể nơi sẽ bán (Australia, Peru, Texas…), nhưng chỉ là một câu cuối, không phải ý chính.",
    viii: "!\"Humanitarian field\" dễ làm nhớ tới mục đích xã hội, nhưng ý đó là của đoạn F.",
  },
  [R(10, 1, 33)]: {
    E: "!Câu ngay trước đó có \"hard-wired to play it safe\" (= tránh rủi ro), nhưng đó là khi mọi thứ thay đổi. Khi sợ mất, người ta lại \"take more gambles\".",
    B: "!Chia sẻ ý tưởng nằm ở đoạn nói về nhóm Memphis không có luật lệ, không liên quan đến chuyện sợ mất.",
  },
  [R(10, 1, 34)]: {
    A: "!Liều lĩnh là khi sợ mất mát (câu 33). Dưới sếp độc đoán, nhân viên thụ động, không liều.",
    E: "!\"Passivity\" nghe giống né rủi ro, nhưng bài nói rõ họ \"opt out of team responsibilities\" = bỏ phần việc của mình.",
  },
  [R(10, 1, 35)]: {
    A: "!Ít luật dễ khiến mình đoán là liều hơn, nhưng bài chỉ nói \"free interchange of ideas\".",
    C: "!Bài nói ngược lại: họ trao đổi ý tưởng tự do, không cạnh tranh với nhau.",
  },

  // ——— Listening ———
  [L(16, 2, 11)]: {
    A: "!Có kế hoạch làm tourist information centre, nhưng \"didn't come about\" vì thiếu tiền.",
    B: "!Được xây để làm nhà riêng (\"intended as his family home\"), nhưng ông mất trước khi xây xong nên chưa từng là nhà ở.",
  },
  [L(16, 2, 12)]: {
    A: "Không nói sẽ sửa tất cả các toà nhà ở khu chính.",
    C: "!Có xây toà nhà mới cho trường, nhưng ở main site, không phải lower school site.",
  },
  [L(16, 2, 13)]: {
    B: "!Có nhắc \"before afternoon lessons start\", nhưng giờ học không đổi. Đó chỉ là hậu quả của việc xếp hàng lâu.",
    C: "!Ngược lại: học sinh \"like the food that's on offer\".",
  },
  [L(16, 2, 16)]: {
    A: "!Học sinh góp ý món là ở quầy Street Life.",
    B: "!Chỉ có đồ chay là quầy Speedy Italian.",
    C: "!Bẫy ở chữ week: thực đơn được lên kế hoạch \"for a week at a time\", nhưng món thì đổi \"each day\".",
  },
  [L(16, 2, 19)]: LESSONS,
  [L(16, 2, 20)]: LESSONS,
  [L(16, 2, 21)]: {
    A: "!Đây là điều Luke từng nghĩ (\"I'd always assumed… we didn't have room\"), không phải điều Luke đọc được.",
    C: "!Luke nói giấc mơ của mình \"aren't that interesting\", nhưng đó không phải lý do ta quên.",
  },
  [L(13, 2, 12)]: {
    A: "!Có người nói nó tốt cho CV, nhưng chỉ \"one or two people\", không phải gần như tất cả.",
    C: "!Có nói xây dựng quan hệ, nhưng với \"people in the local community\", không phải đồng nghiệp.",
  },
  [L(13, 2, 14)]: {
    A: "!Dự án đọc sách ở trường có thật, nhưng là việc \"continue\", không phải mới.",
    C: "!Làm với các tổ chức từ thiện cũng là việc đang làm tiếp, không phải mới.",
  },
  [L(13, 2, 19)]: {
    A: "!Có hỏi về tablets (máy tính bảng), nghe giống tables. Mà việc này để dành cho lần sau.",
    C: "!Có nhắc mua hàng online, nhưng họ \"weren't that impressed\" vì thích ra cửa hàng.",
    E: "!Email chỉ được nhắc là thứ các cháu ít thích dùng hơn mạng xã hội.",
  },
  [L(19, 2, 12)]: {
    A: "Không nhắc tới tổ chức nào ở địa phương.",
    C: "!Có nhắc \"funding provided by the government\", nhưng để nói họ không dựa vào nguồn đó.",
  },
  [L(19, 2, 14)]: {
    A: "!5 phút là thời gian để tới trạm (\"get there\"). Câu hỏi là sau khi tới trạm.",
    C: "!8 phút rưỡi là mức trung bình của cả nước, không phải mục tiêu của đội.",
  },
  [L(13, 4, 12)]: {
    A: "!Có nhắc đua, nhưng là lũ chó vừa đua trên TV. Chiều nay không có cuộc đua nào.",
    C: "!Có nghe \"our leader on the trail\", nhưng leader là hướng dẫn viên, khách đi theo sau.",
  },
  [L(13, 4, 16)]: {
    A: "!Có nhắc xe buýt ra sân bay, nhưng là để bảo đừng lo, vì xe có lẽ cũng không chạy.",
    C: "!Có máy phát tín hiệu trong lán, nhưng chỉ dùng khi thật sự khẩn cấp, như có người ốm hay bị thương.",
  },
  [L(13, 4, 17)]: {
    D: "!Có nhắc \"ideal for experts\", nhưng đường này cho cả người mới, không đòi hỏi kỹ năng cao.",
    A: "Chỗ nghỉ chân là ở Stony Trail.",
    E: "Có thể đóng vì thời tiết xấu là Loser's Trail.",
  },
  [L(13, 4, 18)]: {
    C: "!Có nhắc sông, nhưng chỉ là nhìn xuống sông (\"looking right down on the river\"), không băng qua.",
    B: "!Đó là Highland Trail. Pine Trail thì \"leave this one to the experts\".",
    F: "\"Steep valley\" là dốc, không phải hẹp.",
  },
  [L(13, 4, 24)]: {
    A: "!Ngược lại: Jack nói \"I'm not sure it's the easiest for people to use\".",
    B: "Jack không nói gì về việc nó hợp lý hơn.",
  },
  [L(13, 4, 25)]: {
    A: "!Có nhắc \"artificial additives\", nhưng không nói con số ghi sai. Điều lạ là không có tí thịt gà nào.",
    C: "!Jack thích biết đủ thành phần, nhưng đó là khi nói về hệ thống daily value, không phải bim bim.",
  },
  [L(13, 4, 29)]: {
    A: "!Alice nói họ nên chọn nhóm này (\"should have focused on\"), tức là thực tế đã không làm vậy.",
    B: "!Bài nói thẳng là không ghi rõ họ mua đồ đóng gói thường xuyên không, chỉ biết họ đi siêu thị bao lâu một lần.",
    C: "!Alice nghĩ họ tự đăng ký (\"I think they volunteered\"), nên không phải chọn ngẫu nhiên.",
  },
  [L(11, 1, 21)]: {
    A: "!Họ có học môn vật lý, nhưng \"weren't actually majoring in physics\".",
    B: "!Psychologists và physicists là nhóm nghiên cứu, không phải sinh viên.",
  },
  [L(11, 1, 24)]: {
    A: "!Bài nói \"not particularly to do with the subject they were studying\", nên không phải vật lý.",
    B: "!Có nhắc \"people who mattered to them\", nhưng là người quan trọng với họ, không phải thành công của người khác.",
  },
  [L(11, 1, 25)]: {
    B: "!Có hoạt động viết nên dễ đoán là luyện ngôn ngữ, nhưng mục đích là giúp thư giãn (\"relax them\").",
    C: "!Có nghe \"thinking in a positive way\", nhưng là nghĩ tích cực, không phải nghĩ logic.",
  },
  [L(11, 1, 28)]: {
    B: "!Greg đề xuất một nửa viết, một nửa nói, nhưng Lisa đưa ý khác và Greg đồng ý với ý sau (\"That's it\").",
    C: "Chỉ có một oral task được nhắc tới, và ý đó bị bỏ.",
  },
  [L(12, 1, 13)]: {
    A: "!Có nghe chữ holiday, nhưng là bếp trưởng đi nghỉ tuần trước, không phải ngày lễ.",
    B: "!Bếp trưởng vắng tuần trước, còn hôm nay đã quay lại (\"we've got our Head Chef back\").",
  },
  [L(12, 1, 14)]: {
    A: "!Máy huỷ rác thì ai cũng bị cấm đến khi được hướng dẫn, \"whatever your age\", không phải vì tuổi.",
    B: "!Máy trộn cũng vậy: không ai được dùng cho đến khi được chỉ, không liên quan đến tuổi.",
  },
  [L(19, 4, 14)]: {
    B: "!Có nhắc buổi tối, nhưng Liz nói giờ nào cũng được: \"I don't think the time of day is especially important\".",
    C: "!Có nhắc chạy với bạn, nhưng Liz nói nghe nhạc tốt hơn, vì chạy cùng bạn dễ thành thi đua.",
    E: "!Đây là lời người khác hay khuyên. Liz nói nó \"can prevent progress\".",
  },
  [L(19, 4, 19)]: {
    A: "!Ngược lại: \"I never dreamed I'd be doing one\".",
    B: "!Chồng Liz chạy marathon nhiều năm, nhưng không nói là đã thuyết phục Liz.",
  },
  [L(13, 1, 12)]: {
    A: "!Có nhắc phụ huynh, nhưng là gây tắc đường gần trường, và \"wasn't top of the list\".",
    B: "!Khói và tiếng ồn xe tải chỉ được \"some people\" nhắc tới, không phải điều bị phàn nàn nhiều nhất.",
  },
  [L(13, 1, 13)]: {
    A: "!Có nhắc tiền, nhưng tiền đã đủ: \"covered by the Council\".",
    C: "!Cảnh sát đang giúp rồi (\"with the help of representatives from the police force\"), nên không phải vấn đề.",
  },
  [L(14, 1, 11)]: FIRST_WEEK,
  [L(14, 1, 12)]: FIRST_WEEK,
  [L(18, 1, 11)]: {
    A: "!\"Squashed\" (chật) dễ nghĩ là ghế nhỏ, nhưng chật là vì kê thêm ghế.",
    B: "!Có nhắc chuyện phải đứng, nhưng họ đã thêm ghế \"so that no one has to stand\", nên đủ ghế.",
  },
  [L(18, 1, 13)]: {
    B: "!Có nhắc managers, nhưng họ thích làm việc khác. Người dạy là \"other experienced volunteers\".",
    C: "!Ngược lại: \"it's all face-to-face\".",
  },
  [L(18, 1, 17)]: {
    B: "!Ý tưởng mới lạ là cho việc gây quỹ, nói ngay trước đó.",
    D: "Hiểu biết về ăn uống là cho \"playmates\", nói ngay sau đó.",
  },
  [L(18, 1, 20)]: {
    G: "!Sức khoẻ tốt là cho việc nhặt rác, không phải sơ cứu.",
    C: "Bài nói không cần có con, và đó là phần \"playmates\".",
  },
  [L(17, 1, 12)]: {
    A: "!Đỏ sẫm là màu ghế ngồi, không phải màu thuyền.",
    B: "!Đen là màu cũ: \"They used to be jet black\".",
  },
  [L(17, 1, 17)]: {
    A: "!Chỉ thấy \"in the distance\", bay quanh vách đá.",
    D: "!Cá voi có săn dọc bờ biển, nhưng \"spotting one of these is rare\".",
    E: "!Chim cánh cụt nhút nhát, thường \"hide from passing boats\".",
  },
  [L(17, 1, 20)]: {
    A: "Không nói thuyền lớn. Thuyền của họ còn \"aren't huge\".",
    B: "!Có nhắc \"narrow channel\" và \"openings to the caves\", nhưng không nói cửa hang bị chặn.",
    C: "!Ngược lại: ai muốn xem thêm có thể tự chèo kayak vào.",
  },
  [L(12, 2, 11)]: {
    A: "!Có nhắc bữa sáng, nhưng là ăn ở nhà trước khi đi.",
    C: "!Có nhắc bữa trưa, nhưng \"it's too early to have lunch at the airport\".",
  },
  [L(12, 2, 16)]: {
    A: "!Có nhắc tác giả vở kịch, nhưng đang ốm và \"unlikely to be able to attend\".",
    D: "!Có nhạc, nhưng là nhạc điện tử thu sẵn (\"soundtrack\"), không phải nhạc sống.",
    B: "Kịch viết cho dịp kỷ niệm là vở thứ Năm.",
    E: "Diễn ngoài trời là vở thứ Sáu.",
    G: "Quan chức tới dự là hôm thứ Bảy.",
    C: "Toà nhà lịch sử là vở thứ Hai.",
  },
  [L(12, 2, 24)]: {
    B: "!Đây là lựa chọn đầu tiên của James, nhưng Beth khuyên để lúc khác vì khó mượn sách.",
    C: "!Beth gợi ý cả modern novels lẫn playwrights. James chọn kịch: \"I've read or seen several plays\".",
  },
  [L(12, 2, 27)]: {
    B: "!Có nhắc phim, nhưng James đã có DVD, và Beth bảo bỏ qua vì \"more fantasy than reality\".",
    E: "!Bài của sinh viên khoá trước thì ở thư viện, không mượn từ Beth.",
    F: "!Sách giáo khoa có nhắc, nhưng Beth nói chúng ôm quá nhiều chủ đề.",
  },
  [L(12, 2, 28)]: {
    C: "!Ghi chú là bước sau, làm sau khi có dàn ý.",
    A: "!Gạch đầu dòng là bước cuối, điền dưới từng mục của dàn ý.",
  },
  [L(11, 2, 11)]: {
    C: "!Có nhắc thang máy, nhưng đã phải \"postpone\" (hoãn) vì vượt ngân sách.",
    D: "!Bên ngoài thì \"about to start\", tức là chưa làm. Mới sơn xong bên trong.",
    E: "!Ngược lại: ghế to hơn nên \"fewer seats in total\".",
  },
  [L(11, 2, 14)]: {
    A: "!Hai phòng cho thuê phải đợi trang trí xong tháng sau. Câu hỏi là \"currently\" (hiện tại).",
    C: "!Mới đang cân nhắc: \"We're also considering hiring out costumes\".",
    E: "!Mới đang xem xét mở quán: \"looking into the possibility\".",
  },
  [L(17, 2, 16)]: {
    G: "!Chăm sóc lừa và ngựa là ở small barn. Chú ý large hay small.",
    B: "Sữa là ở dairy, và là chuyện trước đây.",
  },
  [L(17, 2, 19)]: {
    G: "!Có ngựa, nhưng ngựa kéo xe đưa khách đi. Chải lông ngựa là ở small barn.",
    A: "Mua sắm là ở stables, nói ngay trước đó.",
    F: "Giống vật hiếm là ở parkland, nói ngay sau đó.",
  },
  [L(17, 2, 28)]: {
    A: "!Có nhắc \"disagreements\" và \"violence\", nhưng không nói xung đột bắt đầu dễ thế nào. Ý chính là cha mẹ và con cái.",
    C: "!Nghe rất gần, nhưng cụ thể là mâu thuẫn giữa con cái và cha mẹ, không phải dạy về các mối quan hệ.",
  },
  [L(17, 2, 29)]: {
    A: "Không ai thấy bực. Ed còn thôi lo chuyện không hiểu hết từ.",
    B: "!Gemma tưởng sẽ khó (\"I expected to find it more challenging\"), nhưng vẫn theo được cốt truyện.",
  },
  [L(18, 2, 14)]: {
    A: "!Có nhắc người đi xe đạp, nhưng họ muốn có thêm, tức là đang chê thiếu.",
    D: "!Người ta thích giá đa dạng (\"variety of accommodation types and prices\"), không phải tất cả đều rẻ.",
    E: "!Có khen dễ ra vùng quê, nhưng phải lái xe một đoạn. Khu nhà không nằm ở vùng quê.",
  },
  [L(14, 3, 15)]: {
    E: "!Có đi cùng nhiều người già khác, nhưng điều được nhấn mạnh là bài hát đưa họ về thời trẻ (\"back to their youth\").",
    B: "!\"Youth\" gợi chuyện ngày xưa, nhưng họ nhớ lại kỷ niệm, không phải dùng lại kỹ năng cũ.",
  },
  [L(14, 3, 16)]: {
    D: "!Tự giải quyết vấn đề là phần của Alexei.",
    B: "!Họ gần như đã bỏ đi bộ rồi đi lại, nhưng lý do là khó khăn về thể chất (\"difficulty walking\"), không phải quên kỹ năng.",
  },
  [L(14, 3, 17)]: {
    A: "!Anh ấy không tự ra khỏi nhà được, nhưng Minh giúp gặp người khác, không chữa khó khăn thể chất.",
    C: "!Gặp bạn bè dễ nghĩ tới giao tiếp, nhưng cải thiện giao tiếp là phần của Juba.",
  },
  [L(17, 4, 12)]: {
    B: "!Mất tinh thần là của nhân viên còn lại (\"remaining staff\"), không phải quản lý.",
    C: "!Bài nói quản lý không có thời gian cải thiện dịch vụ, không nhắc tới chỉ tiêu.",
  },
  [L(17, 4, 14)]: {
    A: "!Phàn nàn có giảm thật, nhưng đó là mục tiêu ban đầu nên không phải bất ngờ. Chú ý \"Not only… but they also noticed\".",
    B: "!Chương trình khách hàng thân thiết được mở sau đó, không phải kết quả của việc giữ nhân viên.",
  },
  [L(17, 4, 25)]: {
    C: "!Tự làm dụng cụ là gậy hockey, không phải vợt bóng bàn.",
    E: "Không nhắc gì tới giá của cao su.",
  },
  [L(17, 4, 26)]: {
    G: "!Có nhắc bị thương, nhưng mũ là để bảo vệ. Gây chấn thương là quả bóng đá.",
    A: "!Ra mồ hôi là mũ xe đạp, nói ngay sau đó.",
  },
  [L(17, 4, 27)]: {
    F: "!Bị la ó là mũ cricket. Người phụ nữ đội mũ xe đạp thì cười và tự hào.",
    G: "Không nói mũ xe đạp gây chấn thương.",
  },
  [L(17, 4, 28)]: {
    C: "!Phải tự làm là gậy hockey (\"you had to produce a stick yourself\"), nói ngay sau đó.",
    E: "Gậy hay gãy nên phải mua cái khác, nhưng không nói là đắt.",
  },
  [L(14, 4, 15)]: {
    D: "!Kèm đồ ăn là chuyến đi bộ trong rừng (\"a drink and sandwiches\").",
    B: "Hợp cho người mới là cưỡi ngựa.",
    E: "Miễn phí là tour thủ công. Chuyến này 90 euro.",
    C: "!Ngắm sao dễ khiến mình nghĩ cần trời đẹp, nhưng bài không nói điều kiện đó.",
  },
  [L(14, 4, 18)]: {
    A: "!Ngược lại: \"unlimited free drinks\".",
    C: "!Có nhắc giá vé và thêm 10 euro để ngồi gần sân khấu, nhưng không có giảm giá khi mua hai vé.",
    E: "!Tham gia nhảy cùng là ở Castle Feast. Ở đây diễn viên xuống trò chuyện với khách.",
  },
  [L(19, 1, 12)]: {
    B: "!Đã tính mua ghế, nhưng chính quyền \"weren't happy with that idea\".",
    C: "!Xây cầu là việc ở Malatte (Pháp), không phải Stanthorpe.",
  },
  [L(15, 1, 12)]: {
    A: "!Liverpool là lựa chọn khác, đi tàu hoả rồi lên phà. Tour manager không đón ở đó.",
    C: "!Luton là chỗ dành cho người muốn bay.",
  },
  [L(16, 1, 13)]: {
    A: "!Có nghe \"moving to a new location\", nhưng đi với \"has never been necessary\".",
    C: "!Sắp tới là sửa sang lớn tại chỗ (\"refurbishment of this site\"), không phải chuyển đi.",
  },

  // ——— Reading: True / False / Not Given ———
  [R(10, 1, 25)]: {
    FALSE: "!Bài có con số 30, nhưng là \"in 30 years' time\" (tương lai). Không hề nói hội đồng này lập năm nào, nên không có gì để bác bỏ.",
  },
  [R(10, 1, 36)]: {
    "NOT GIVEN": "!Bài có trả lời: nơi làm việc sang trọng vẫn không sáng tạo, còn thiếu tiền và chật chội vẫn sáng tạo. Vậy là trái với câu hỏi.",
  },
  [R(10, 3, 6)]: {
    FALSE: "!Con số 6% là của cả thế giới (\"the world's national product\"). Bài không cho số của Úc, nên không thể nói là sai.",
  },
  [R(10, 4, 10)]: {
    "NOT GIVEN": "!Dễ bỏ qua vì từ khác hẳn: \"engines, planes, and helicopters\" = firefighting tools, \"more up-to-date… fulfilled\" = đã thay.",
  },
  [R(11, 1, 10)]: {
    "NOT GIVEN": "!\"All year round\" = quanh năm, tức là không phụ thuộc mùa. Bài nói trái hẳn với câu hỏi.",
  },
  [R(11, 4, 2)]: {
    TRUE: "!Bài so sánh sinh đôi cùng trứng với khác trứng. Không so sinh đôi với người không sinh đôi.",
  },
  [R(12, 1, 2)]: {
    "NOT GIVEN": "!\"Technology has never succeeded in replicating\" = chưa từng làm được, trái với câu hỏi.",
  },
  [R(12, 1, 4)]: {
    FALSE: "!Đọc nhanh \"when the air is damp\" dễ tưởng là trái. Nhưng bóc lúc ẩm thì cây bị hại, nên phải bóc lúc khô.",
  },
  [R(13, 1, 9)]: {
    TRUE: "!Bài chỉ nói có thể tìm theo địa điểm và theo hoạt động. Không nói phần lớn khách bắt đầu bằng cách nào.",
  },
  [R(13, 1, 10)]: {
    TRUE: "!Có đúng số 26%, nhưng là của \"transport and accommodation\" cộng lại, không riêng chỗ ở.",
  },
  [R(13, 2, 12)]: {
    TRUE: "!Bài nói trồng thêm vì cây dại ít dần. Không so sánh cây nào cho nhiều quế hơn.",
  },
  [R(13, 4, 2)]: {
    TRUE: "!Tên có lấy từ bài thơ thật, nhưng \"cutty sark\" là cái váy ngủ. Nhân vật tên là Nannie.",
  },
  [R(15, 1, 7)]: {
    "NOT GIVEN": "!Không có chữ \"all the islands\", nhưng \"monopoly over the nutmeg trade\" (độc quyền) chính là nắm hết.",
  },
  [R(16, 1, 2)]: {
    TRUE: "!Có so sánh thật, nhưng là gấu Bắc Cực với gấu nâu, không phải các nhóm gấu Bắc Cực với nhau.",
  },
  [R(16, 2, 1)]: {
    FALSE: "!\"Scattered around England\" dễ làm tưởng là rải đều, nhưng phần sau nói \"the vast majority\" ở các hạt miền nam.",
  },
  [R(16, 2, 6)]: {
    "NOT GIVEN": "!\"The vast majority of hill figures have disappeared\" = phần lớn không còn thấy. Hill figures ở đây là geoglyphs.",
  },
  [R(16, 2, 7)]: {
    "NOT GIVEN": "!\"The outlines would sometimes change\" = hình dạng có thay đổi, đúng với \"some\".",
  },
  [R(17, 1, 11)]: {
    "NOT GIVEN": "!Bài có nói vị trí: \"just below the roof\" (sát trần), nên không ngang tầm mắt.",
  },
  [R(17, 2, 11)]: {
    TRUE: "!Các trường đại học có được nhắc, nhưng Mar Samuel là người chào bán, và \"unsuccessfully\": không ai mua.",
  },
  [R(17, 3, 10)]: {
    FALSE: "!Bài chỉ nói Flynn đề xuất đưa thú ra đảo. Không nói việc đó có làm được hay không.",
  },
  [R(17, 4, 4)]: {
    "NOT GIVEN": "!Phải ghép ý: dơi tận dụng môi trường bị thay đổi để ăn côn trùng trên ruộng lúa, tức là có lợi cho nông dân.",
  },
  [R(18, 2, 11)]: {
    TRUE: "!Có nghiên cứu thế kỷ 20 thật, nhưng chữ \"However\" báo trước là nó bác bỏ: Stonehenge có trước người Celt hơn 1.000 năm.",
  },
  [R(19, 1, 1)]: {
    "NOT GIVEN": "!Bài có nói: 5 năm trước đó Murray chỉ được xem là \"talented outsider\" chưa thắng giải lớn, nên không ai kỳ vọng.",
  },
  [R(19, 1, 2)]: {
    "NOT GIVEN": "!\"Pass more or less unnoticed\" = gần như không ai để ý, trái với \"attracted a lot of attention\".",
  },
  [R(19, 2, 8)]: {
    TRUE: "!Có tàu chở hàng trên kênh thật, nhưng bài không nói mạng lưới kênh mở rộng nhanh hay vì sao.",
  },
  [R(19, 3, 2)]: {
    TRUE: "!\"The earliest axes at Kelo\" chỉ là sớm nhất tại Kelo. Rìu vỏ sò đã \"previously been found elsewhere in this region\".",
  },
  [R(19, 4, 3)]: {
    TRUE: "!Bẫy ở một chữ: phenology là về thời điểm (\"timing\"), câu hỏi lại viết là địa điểm (\"location\").",
  },
  [R(19, 4, 4)]: {
    TRUE: "!Bài nói bướm bắt đầu sớm hơn vài ngày, không nói chúng sống ngắn đi.",
  },
  [R(20, 4, 12)]: {
    TRUE: "!Bà vẽ sân này hơn 30 lần và thấy có cảm hứng, nhưng không nói đó là những bức bà thích nhất.",
  },
};

export type OptionNote = { option: string; note: string; tempting: boolean };

/** Notes for one question, real distractors first; empty when none are written. */
export function optionNotesFor(q: {
  skill: string;
  setId: string;
  testId: string;
  questionNumber: number;
}): OptionNote[] {
  const notes = OPTION_NOTES[`${q.skill}|${q.setId}|${q.testId}|${q.questionNumber}`] ?? {};
  return Object.entries(notes)
    .map(([option, note]) => ({ option, note: note.replace(/^!/, ""), tempting: note.startsWith("!") }))
    .sort((a, b) => Number(b.tempting) - Number(a.tempting));
}
