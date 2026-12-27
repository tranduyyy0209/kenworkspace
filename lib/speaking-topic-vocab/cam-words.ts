/**
 * "What to say" for the Cambridge tests: phrases to use for the topic of each part.
 * Topic: "English label | Vietnamese label", then one "phrase | meaning | nghĩa" a line.
 */
const TOPICS: Record<string, string> = {
  weekend: `Weekends | Cuối tuần
sleep in | get up late | ngủ nướng
unwind | relax after a busy week | xả hơi
catch up with friends | meet and share news | gặp gỡ bạn bè
recharge my batteries | get my energy back | nạp lại năng lượng
run errands | do small jobs outside | đi lo việc vặt
fly by | pass very quickly | trôi vèo
a change of pace | something different from the week | đổi nhịp sống
work-life balance | time for work and for life | cân bằng công việc, cuộc sống`,
  good_at: `Someone with a talent | Người giỏi một việc
have a gift for | be naturally good at | có năng khiếu về
pick it up quickly | learn it fast | học rất nhanh
years of practice | a long time training | nhiều năm luyện tập
pay attention to detail | notice small things | để ý từng chi tiết
make it look easy | do it without effort | làm nhẹ như không
self-taught | learned without a teacher | tự học
put their heart into it | do it with real passion | dồn tâm huyết
I look up to them | I admire them | tôi ngưỡng mộ họ`,
  skills_jobs: `Skills & salaries | Kỹ năng & lương
be in high demand | many employers want it | được săn đón
soft skills | communication, teamwork | kỹ năng mềm
problem-solving | finding answers | giải quyết vấn đề
life skills | cooking, managing money | kỹ năng sống
adapt to change | get used to new things | thích nghi với thay đổi
a well-paid job | a job with a high salary | công việc lương cao
be underpaid | earn less than they deserve | bị trả lương thấp
lose motivation | stop wanting to try | mất động lực`,
  music: `Music | Âm nhạc
a catchy tune | easy to remember | giai điệu bắt tai
be into | like a lot | mê, thích
put me in a good mood | make me happy | làm tôi vui lên
play in the background | on while I do other things | bật làm nhạc nền
help me concentrate | keep me focused | giúp tôi tập trung
take piano lessons | learn with a teacher | học đàn piano
give up halfway | stop before the end | bỏ giữa chừng
express themselves | show their feelings | thể hiện bản thân`,
  local_shop: `A shop near me | Cửa hàng gần nhà
a convenience store | small shop open long hours | cửa hàng tiện lợi
just around the corner | very near | ngay gần nhà
a wide range of | many kinds of | đủ loại
reasonable prices | not too expensive | giá phải chăng
well organised | everything in its place | sắp xếp gọn gàng
friendly staff | kind shop workers | nhân viên thân thiện
a regular customer | someone who comes often | khách quen
pop in | go in for a short time | ghé vào`,
  local_business: `Local businesses | Kinh doanh địa phương
family-run | owned by a family | do gia đình quản lý
create jobs | give people work | tạo việc làm
a sense of community | people feel connected | tình làng nghĩa xóm
compete with | try to win against | cạnh tranh với
go out of business | close down | phá sản, đóng cửa
be my own boss | work for myself | tự làm chủ
take risks | do things that may fail | chấp nhận rủi ro
make a profit | earn more than you spend | có lãi`,
  travel: `Travelling | Đi du lịch
explore new places | discover somewhere new | khám phá nơi mới
get away from it all | escape daily life | trốn khỏi nhịp sống thường ngày
broaden my horizons | learn about the world | mở mang tầm mắt
try the local food | eat what people there eat | thử món địa phương
travel solo | go alone | đi một mình
split the cost | share the money | chia tiền
be on my bucket list | a place I must visit | nằm trong danh sách phải đến
off the beaten track | with few tourists | nơi ít người biết`,
  child: `A child I know | Một đứa trẻ
my little nephew | my brother or sister's son | cháu trai nhỏ của tôi
full of energy | always moving | tràn đầy năng lượng
curious about everything | asks many questions | tò mò mọi thứ
cheeky | funny and a bit naughty | lém lỉnh
well-behaved | polite, follows rules | ngoan
take after | look or act like a parent | giống (bố, mẹ)
make me laugh | be very funny | làm tôi cười
I have a soft spot for | I am especially fond of | tôi đặc biệt quý`,
  parents_children: `Parents & children | Cha mẹ & con cái
quality time | time really spent together | thời gian chất lượng bên nhau
have a busy schedule | have little free time | lịch bận rộn
build a strong bond | become close | gắn kết chặt chẽ
be more open with | talk more freely to | cởi mở hơn với
be glued to a screen | never stop looking at it | dán mắt vào màn hình
outdoor activities | games and sports outside | hoạt động ngoài trời
get enough exercise | move enough | vận động đủ
strict | with many rules | nghiêm khắc`,
  school: `School days | Thời đi học
within walking distance | near enough to walk | đi bộ được
get on well with | have a good relationship | hợp với
supportive teachers | teachers who help | thầy cô tận tình
strict rules | rules you must follow | nội quy nghiêm
too much homework | a lot to do at home | quá nhiều bài tập
crowded classrooms | too many students | lớp học đông
school facilities | library, lab, sports field | cơ sở vật chất
after-school clubs | activities after class | câu lạc bộ ngoài giờ`,
  want_to_own: `Something I want | Thứ tôi muốn có
I've had my eye on it | I have wanted it for a while | tôi nhắm nó lâu rồi
save up for | keep money to buy | để dành tiền mua
cost a fortune | be very expensive | đắt cắt cổ
high-end | expensive, top quality | cao cấp
a sleek design | smooth and modern | thiết kế tinh tế
come in handy | be useful | tiện dụng, hữu ích
a dream come true | something I always wanted | giấc mơ thành sự thật
treat myself | buy a nice thing for me | tự thưởng`,
  possessions: `Owning things | Sở hữu đồ đạc
the latest gadgets | newest phones, laptops | đồ công nghệ mới nhất
a status symbol | shows you are rich | biểu tượng địa vị
keep up with others | have what they have | chạy theo người khác
feel left out | not part of the group | cảm thấy lạc lõng
short-lived happiness | does not last | niềm vui ngắn ngủi
be influenced by | change because of | bị ảnh hưởng bởi
boost the economy | make it grow | thúc đẩy kinh tế
experiences matter more | they are more important | trải nghiệm quan trọng hơn`,
  food: `Food & eating | Ăn uống
home-cooked meals | made at home | cơm nhà
have a sweet tooth | love sweet things | hảo ngọt
eat out | go to a restaurant | đi ăn ngoài
order a takeaway | buy food to eat at home | gọi đồ ăn về
follow a recipe | cook step by step | nấu theo công thức
save money | spend less | tiết kiệm tiền
fresh ingredients | good vegetables, meat | nguyên liệu tươi
whip up | cook quickly | nấu nhanh`,
  someones_home: `Someone's home | Nhà của người quen
spacious | with a lot of room | rộng rãi
cosy | warm and comfortable | ấm cúng
an open-plan kitchen | no wall to the living room | bếp mở
let in natural light | be bright inside | đón ánh sáng tự nhiên
tastefully decorated | made to look nice | trang trí có gu
a quiet residential area | streets with homes | khu dân cư yên tĩnh
have a great view | see something beautiful | có tầm nhìn đẹp
a bit cramped | too small | hơi chật`,
  housing: `Homes & housing | Nhà ở
a block of flats | a building with many homes | chung cư
have more privacy | not be seen or heard | riêng tư hơn
housing prices | what homes cost | giá nhà đất
take out a loan | borrow from the bank | vay tiền ngân hàng
pay rent | pay to live there | trả tiền thuê nhà
move out | leave your parents' home | ra ở riêng
low maintenance | needs little work | ít phải chăm sóc
energy-saving | uses less electricity | tiết kiệm năng lượng`,
  friends_family: `Friends & family | Bạn bè & gia đình
hang out | spend free time together | đi chơi
keep in touch | still talk to each other | giữ liên lạc
have a lot in common | like the same things | có nhiều điểm chung
get along with | be friendly with | hoà hợp với
say hello in passing | greet but not talk long | chào hỏi qua lại
be there for me | help in hard times | luôn ở bên tôi
rely on | trust to help | dựa vào
inside jokes | jokes only we understand | chuyện cười chỉ nhóm hiểu`,
  writer: `A writer to meet | Nhà văn muốn gặp
a best-selling author | sells many books | tác giả bán chạy
be a big fan of | like very much | rất hâm mộ
can't put it down | want to keep reading | đọc không dứt ra được
write from experience | use their own life | viết từ trải nghiệm
where they get ideas | what inspires them | lấy cảm hứng từ đâu
relatable characters | like people we know | nhân vật gần gũi
have a way with words | write beautifully | dùng từ rất hay
pick their brain | ask for their ideas | hỏi để học từ họ`,
  children_reading: `Books & reading | Sách & đọc sách
picture books | books with drawings | truyện tranh thiếu nhi
fairy tales | old magic stories | truyện cổ tích
develop imagination | think more creatively | phát triển trí tưởng tượng
a bedtime story | read before sleep | truyện kể trước khi ngủ
get into the habit of | start doing it often | tạo thói quen
short attention span | cannot focus for long | khó tập trung lâu
skim through | read quickly | đọc lướt
printed books | on paper | sách giấy`,
  photos: `Taking photos | Chụp ảnh
capture the moment | keep it in a photo | lưu lại khoảnh khắc
take selfies | photograph myself | chụp tự sướng
scenery | mountains, sea, views | phong cảnh
camera-shy | dislike being photographed | ngại chụp ảnh
look back on | remember later | xem lại, nhớ lại
back them up | save another copy | sao lưu
post them online | share on social media | đăng lên mạng
strike a pose | stand for a photo | tạo dáng`,
  perfect_weather: `A perfect day | Một ngày đẹp trời
not a cloud in the sky | completely clear | trời không một gợn mây
a gentle breeze | light, pleasant wind | gió nhẹ
mild | not hot, not cold | ôn hoà, dễ chịu
soak up the sun | enjoy the sunshine | tắm nắng
have a picnic | eat outside | đi dã ngoại
after days of rain | when it finally stopped | sau nhiều ngày mưa
lift my spirits | make me feel happier | làm tinh thần phấn chấn
make the most of it | enjoy it fully | tận hưởng trọn vẹn`,
  weather: `Weather | Thời tiết
humid | hot and wet air | oi ẩm
a heatwave | many very hot days | đợt nắng nóng
heavy rain | a lot of rain | mưa to
check the forecast | see what is coming | xem dự báo
outdoor workers | farmers, builders | người làm ngoài trời
ruin the harvest | destroy the crops | làm mất mùa
unpredictable | hard to know before | khó đoán
plan ahead | prepare early | tính trước`,
  names: `Names | Tên gọi
be named after | get someone's name | được đặt theo tên của
a family tradition | done for generations | truyền thống gia đình
stand for | mean | tượng trưng cho
quite common | many people have it | khá phổ biến
stand out | be different | nổi bật
easy to pronounce | easy to say | dễ phát âm
a nickname | a friendly short name | biệt danh
it suits me | it is right for me | nó hợp với tôi`,
  documentary: `A documentary | Phim tài liệu
come across | find by chance | tình cờ thấy
eye-opening | teaches you surprising things | mở mang tầm mắt
be hooked | unable to stop watching | bị cuốn hút
explain it simply | make it easy to follow | giải thích dễ hiểu
stunning images | very beautiful pictures | hình ảnh tuyệt đẹp
I had no idea that | I did not know | tôi không hề biết là
be based on real events | about true things | dựa trên chuyện có thật
make me think twice | think more carefully | khiến tôi nghĩ lại`,
  tv: `TV | Truyền hình
a talent show | singing or dancing contest | chương trình tìm kiếm tài năng
binge-watch | watch many episodes at once | cày phim
a waste of time | not useful | phí thời gian
on demand | whenever you want | xem lúc nào cũng được
switch over | change the channel | chuyển kênh
commercial breaks | adverts in the middle | quảng cáo giữa chương trình
misleading adverts | adverts that are not true | quảng cáo gây hiểu lầm
follow the news | know what is happening | theo dõi tin tức`,
  health: `Healthy living | Sống khoẻ
a balanced diet | the right mix of food | chế độ ăn cân bằng
cut down on | eat or drink less | giảm bớt
junk food | burgers, chips, sweets | đồ ăn vặt
get plenty of rest | sleep a lot | nghỉ ngơi nhiều
come down with a cold | get ill | bị cảm
home remedies | cures from the kitchen | mẹo chữa tại nhà
work out | do exercise | tập thể dục
boost my immune system | fight illness better | tăng sức đề kháng`,
  waiting: `A long wait | Một lần chờ lâu
be stuck in traffic | unable to move | kẹt xe
be delayed | be late | bị hoãn, bị trễ
keep checking my phone | look at it again and again | cứ xem điện thoại
lose track of time | not notice the time | quên cả thời gian
kill time | do something while waiting | giết thời gian
run out of patience | stop being calm | hết kiên nhẫn
finally turn up | arrive at last | cuối cùng cũng đến
it was worth the wait | good in the end | đáng để chờ`,
  patience: `Being early & patient | Đúng giờ & kiên nhẫn
make a good impression | seem good to others | gây ấn tượng tốt
show respect | be polite | thể hiện sự tôn trọng
set a reminder | make the phone tell you | đặt nhắc nhở
avoid traffic jams | miss the busy roads | tránh kẹt xe
stay calm under pressure | not get angry | giữ bình tĩnh
deal with children | work with them | làm việc với trẻ em
meet a deadline | finish on time | kịp hạn
come with age | grow as you get older | có được theo tuổi tác`,
  singing: `Singing | Ca hát
sing along to | sing with the song | hát theo
go to karaoke | sing with friends | đi hát karaoke
out of tune | with wrong notes | lạc điệu
in the shower | when nobody hears | lúc tắm
know it by heart | remember every word | thuộc lòng
meaningful lyrics | words with a message | lời bài hát ý nghĩa
folk songs | traditional songs | dân ca
bring people together | make them feel close | gắn kết mọi người`,
  film_actor: `A popular actor | Diễn viên nổi tiếng
a household name | everyone knows them | ai cũng biết tên
play the lead role | be the main character | đóng vai chính
rise to fame | become famous | nổi tiếng lên
versatile | can play many roles | đa tài, đa năng
a box office hit | a film that earns a lot | phim ăn khách
down-to-earth | not proud | giản dị, gần gũi
come from a poor family | had a hard start | xuất thân nghèo khó
win an award | get a prize | đoạt giải`,
  cinema_theatre: `Cinema & theatre | Rạp phim & sân khấu
on the big screen | in a cinema | trên màn ảnh rộng
special effects | computer images | kỹ xảo
streaming services | Netflix and others | dịch vụ xem phim trực tuyến
in the comfort of home | relaxed at home | thoải mái tại nhà
a night out | an evening of fun | một buổi tối đi chơi
a live performance | real actors in front of you | biểu diễn trực tiếp
part of our heritage | from our history | một phần di sản
government funding | public money | tiền tài trợ của nhà nước`,
  clothes: `Clothes | Quần áo
casual clothes | relaxed everyday clothes | đồ thường ngày
try it on | wear it before buying | mặc thử
be on sale | cost less than usual | đang giảm giá
go with everything | match all my clothes | hợp với mọi đồ
good quality | made well | chất lượng tốt
follow trends | wear what is popular | chạy theo mốt
comfort over style | feeling good matters more | thoải mái hơn là đẹp
my taste has changed | I like other things now | gu của tôi đã thay đổi`,
  money_talk: `Talking about money | Nói chuyện tiền bạc
live within my means | not spend more than I earn | sống trong khả năng
waste money on | spend badly | phí tiền vào
set a budget | plan the spending | đặt ngân sách
put money aside | save some | để dành tiền
impulse buying | without thinking | mua sắm bốc đồng
see eye to eye | agree | đồng quan điểm
at the end of the month | when money is short | cuối tháng
change my habits | do things differently | thay đổi thói quen`,
  money_society: `Money & society | Tiền & xã hội
pocket money | given by parents | tiền tiêu vặt
teach them the value of money | how hard it is to earn | dạy giá trị đồng tiền
a part-time job | a few hours a week | việc làm thêm
fall behind with studies | do worse at school | học sa sút
make ends meet | have just enough money | đủ sống
the gap between rich and poor | the difference in money | khoảng cách giàu nghèo
lead to crime | cause crime | dẫn đến tội phạm
offer support to | help | hỗ trợ`,
  art: `Art & pictures | Mỹ thuật & tranh
not very artistic | not good at art | không có khiếu mỹ thuật
let my imagination run free | think of anything | thả trí tưởng tượng
do some sketching | draw quickly in pencil | vẽ phác
an art exhibition | paintings on show | triển lãm tranh
landscapes | pictures of nature | tranh phong cảnh
brighten up the room | make it look happier | làm sáng căn phòng
family photos | pictures of my family | ảnh gia đình
relieve stress | feel calmer | giảm căng thẳng`,
  workplace_visit: `Visiting a workplace | Thăm nơi làm việc
drop by | visit for a short time | ghé qua
show me around | let me see the place | dẫn tôi đi xem
a modern office | new and well equipped | văn phòng hiện đại
hard at work | working a lot | đang làm việc chăm chỉ
a friendly atmosphere | people are nice | không khí thân thiện
hand something over | give something | đưa đồ
see another side of | learn something new about | thấy một mặt khác của
I was impressed by | I admired | tôi ấn tượng với`,
  office_work: `Work & offices | Công việc & văn phòng
air conditioning | keeps the room cool | máy lạnh
an ergonomic chair | good for your back | ghế công thái học
be stuck at a desk | sit all day | ngồi lì ở bàn
get fresh air | be outside | hít thở không khí trong lành
supportive colleagues | who help you | đồng nghiệp hay giúp đỡ
feel bored and useless | have no purpose | thấy chán và vô dụng
every job matters | all are important | nghề nào cũng quan trọng
work overtime | stay longer at work | làm thêm giờ`,
  entrepreneur: `Business people | Người kinh doanh
set up a company | start a business | lập công ty
start from scratch | begin with nothing | bắt đầu từ con số không
spot a gap in the market | see what is missing | thấy khoảng trống thị trường
take a big risk | do something that may fail | mạo hiểm lớn
be her own boss | work for herself | tự làm chủ
work around the clock | all day and night | làm ngày làm đêm
grow into | become bigger | phát triển thành
never give up | keep trying | không bao giờ bỏ cuộc`,
  work_balance: `Jobs & work-life balance | Việc làm & cân bằng
manual work | work with your hands | lao động chân tay
low-paid jobs | jobs with little money | việc lương thấp
follow your passion | do what you love | theo đam mê
job security | not lose the job easily | sự ổn định công việc
work long hours | many hours a day | làm nhiều giờ
burn out | be too tired to go on | kiệt sức
flexible hours | choose when to work | giờ làm linh hoạt
paid leave | holiday with salary | nghỉ phép có lương`,
  growing_up: `Growing up | Trưởng thành
at my age | being as old as I am | ở tuổi của tôi
have more freedom | decide for myself | tự do hơn
dream of becoming | want to be | mơ trở thành
live in the moment | not worry about later | sống cho hiện tại
more mature | think like an adult | chín chắn hơn
take responsibility | do what I must | chịu trách nhiệm
settle down | have a home and family | ổn định cuộc sống
look forward to | wait for with joy | mong chờ`,
  new_device: `A new device | Thiết bị mới
upgrade to | change to a better one | nâng cấp lên
set it up | make it ready to use | cài đặt
user-friendly | easy to use | dễ dùng
get the hang of it | learn how to use it | quen tay
battery life | how long it works | thời lượng pin
save me hours | make work much faster | tiết kiệm hàng giờ
at first | in the beginning | lúc đầu
can't live without it | need it every day | không thể thiếu nó`,
  tech_learning: `Technology & learning | Công nghệ & học tập
at an early age | when very young | từ nhỏ
interactive lessons | students take part | bài học tương tác
learn at their own pace | as fast as they like | học theo tốc độ riêng
the human touch | care that machines lack | yếu tố con người
video calls | see and talk online | gọi video
artificial intelligence | smart computers | trí tuệ nhân tạo
screen time | hours on a phone or PC | thời gian dùng màn hình
take a digital detox | stop using devices | cai thiết bị một thời gian`,
  personal_money: `Money | Tiền bạc
pay by card | not with cash | trả bằng thẻ
go cashless | stop using cash | không dùng tiền mặt
keep track of | know how much I spend | theo dõi (chi tiêu)
save up for | keep money to buy | để dành mua
gain experience | learn by working | lấy kinh nghiệm
win the lottery | get a lot of money by luck | trúng số
pay off my debts | give back what I owe | trả hết nợ
financial freedom | no money worries | tự do tài chính`,
  discussion: `An interesting discussion | Một cuộc thảo luận
a group project | work done together | bài tập nhóm
share opinions | say what we think | chia sẻ ý kiến
have different views | not think the same | có quan điểm khác nhau
back up my point | give reasons for it | chứng minh ý mình
a heated debate | strong disagreement | tranh luận sôi nổi
see it from another angle | think in a new way | nhìn từ góc khác
reach an agreement | all agree in the end | đi đến thống nhất
it got me thinking | I thought about it later | nó khiến tôi suy nghĩ`,
  communication: `Problems & communication | Vấn đề & giao tiếp
get it off my chest | say what worries me | nói ra cho nhẹ lòng
a fresh perspective | a new way to see it | góc nhìn mới
give honest advice | say what they really think | khuyên thật lòng
keep it private | not tell others | giữ kín
be a good listener | listen well | biết lắng nghe
get straight to the point | say it clearly | nói thẳng vào vấn đề
cause misunderstandings | make people confused | gây hiểu lầm
work remotely | not in the office | làm việc từ xa`,
  animals: `Animals & wildlife | Động vật
stray cats and dogs | with no owner | chó mèo hoang
wake up to birdsong | hear birds in the morning | thức dậy nghe chim hót
wildlife documentaries | films about animals | phim về động vật hoang dã
in their natural habitat | where they live in nature | trong môi trường tự nhiên
kept in cages | not free | bị nhốt trong lồng
endangered species | few are left | loài có nguy cơ tuyệt chủng
an animal lover | someone who loves animals | người yêu động vật
work as a vet | be an animal doctor | làm bác sĩ thú y`,
  useful_website: `A useful website | Trang web hữu ích
look something up | search for it | tra cứu
free of charge | costs nothing | miễn phí
up to date | with new information | cập nhật
easy to navigate | simple to move around | dễ sử dụng
step-by-step | one thing at a time | từng bước một
save me a lot of time | make it faster | tiết kiệm nhiều thời gian
a reliable source | one you can trust | nguồn đáng tin
I'd be lost without it | I really need it | thiếu nó tôi không biết làm sao`,
  internet: `The internet | Internet
scroll endlessly | never stop looking | lướt mãi không dừng
be addicted to | unable to stop | nghiện
at our fingertips | easy to get | có ngay trong tầm tay
raise awareness | help people know | nâng cao nhận thức
hide behind a screen | not show who you are | núp sau màn hình
hurtful comments | words that cause pain | bình luận gây tổn thương
fake news | stories that are not true | tin giả
targeted ads | chosen for each person | quảng cáo nhắm đối tượng`,
  my_future: `My future | Tương lai của tôi
in ten years' time | ten years from now | mười năm nữa
my dream job | the job I want most | công việc mơ ước
climb the career ladder | get better positions | thăng tiến
open doors | give more chances | mở ra cơ hội
work abroad | in another country | làm việc ở nước ngoài
see the world | travel a lot | đi đây đi đó
be more independent | need less help | tự lập hơn
start a family | have children | lập gia đình`,
  thinking_book: `A book that made me think | Cuốn sách phải suy ngẫm
be recommended by | someone told me to read it | được giới thiệu bởi
thought-provoking | makes you think | đáng suy ngẫm
the main character | the person in the story | nhân vật chính
read between the lines | find the hidden meaning | hiểu ẩn ý
an unexpected ending | not what I guessed | kết thúc bất ngờ
put myself in their shoes | imagine being them | đặt mình vào vị trí họ
question my beliefs | ask if I am right | xem lại niềm tin của mình
it stayed with me | I still remember it | tôi nhớ mãi`,
  social_media: `Social media | Mạng xã hội
be active on | use it often | hay dùng
scroll through | look at many posts | lướt xem
keep in touch with | still talk to | giữ liên lạc với
kill time | do it when bored | giết thời gian
personal details | name, birthday, job | thông tin cá nhân
privacy settings | who can see my page | cài đặt riêng tư
compare myself to others | feel worse than them | so sánh mình với người khác
fake accounts | not real people | tài khoản giả`,
  home_item: `Something for my home | Món đồ cho nhà
a piece of furniture | table, chair, sofa | món đồ nội thất
catch my eye | make me look at it | lọt vào mắt tôi
a real bargain | very good for the price | món hời
match the room | look right with it | hợp với căn phòng
made of wood | wooden | làm bằng gỗ
add a cosy feel | make it warm and nice | tạo cảm giác ấm cúng
practical | useful every day | thiết thực
good value for money | worth the price | đáng đồng tiền`,
  neighbours: `Neighbours | Hàng xóm
bump into | meet by chance | tình cờ gặp
have a quick chat | talk for a short time | nói chuyện nhanh
come over | visit my home | sang nhà chơi
keep the noise down | be quiet | giữ yên lặng
lend a hand | help | giúp một tay
look after my house | watch it for me | trông nhà giúp
borrow something | use it and give it back | mượn đồ
keep to myself | not talk to others much | sống khép kín`,
  hard_task: `A task I'm proud of | Việc tôi tự hào
a tight deadline | very little time | hạn gấp
do a lot of research | read and find facts | tìm hiểu rất nhiều
break it into small steps | do it bit by bit | chia nhỏ ra làm
stay up late | not go to bed early | thức khuya
get stuck | not know what to do next | bị bí
with the help of | because someone helped | nhờ sự giúp đỡ của
pay off | bring a good result | được đền đáp
a sense of achievement | feeling proud | cảm giác thành tựu`,
  success: `Hard work & success | Nỗ lực & thành công
physically demanding | hard for the body | nặng nhọc
under a lot of pressure | with much stress | chịu nhiều áp lực
a sense of purpose | a reason to do it | có mục đích
challenge yourself | try hard things | thử thách bản thân
set realistic goals | goals you can reach | đặt mục tiêu thực tế
work your way up | start low, go higher | đi lên từ dưới
a bit of luck | some good chance | một chút may mắn
sacrifice family time | give it up for work | hy sinh thời gian gia đình`,
  neighbourhood: `My neighbourhood | Khu tôi ở
peaceful | quiet and calm | yên bình
lively | full of people and fun | nhộn nhịp
everything I need is nearby | shops, cafes are close | mọi thứ đều gần
go for a stroll | walk slowly | đi dạo
green space | parks and trees | không gian xanh
a cycle lane | a road for bikes | làn xe đạp
I'm attached to it | I love it and will miss it | tôi gắn bó với nó
move closer to work | live nearer the office | chuyển gần chỗ làm`,
  online_purchase: `Buying online | Mua hàng online
place an order | buy it on the site | đặt hàng
read the reviews | see what others say | đọc đánh giá
compare prices | find the cheapest | so sánh giá
arrive on time | come when promised | đến đúng hẹn
fast delivery | comes quickly | giao hàng nhanh
exactly as described | same as the pictures | đúng như mô tả
send it back | return it | trả lại hàng
a discount code | makes it cheaper | mã giảm giá`,
  online_shopping: `Online shopping | Mua sắm trực tuyến
with just a few clicks | very easily | chỉ vài cú nhấp
delivered to your door | brought to your home | giao tận nhà
a wider choice | more things to choose | nhiều lựa chọn hơn
can't try things on | not test before buying | không thử được
poor quality | badly made | chất lượng kém
online scams | tricks to take money | lừa đảo qua mạng
lower running costs | cheaper to operate | chi phí vận hành thấp
a place to hang out | meet friends there | chỗ để đi chơi`,
  emails: `Emails & messages | Email & tin nhắn
check my inbox | look for new emails | kiểm tra hộp thư
work-related | about my job | liên quan công việc
reply straight away | answer at once | trả lời ngay
drop them a text | send a short message | nhắn một tin
sound more formal | be more polite | nghe trang trọng hơn
face to face | in person | gặp trực tiếp
junk mail | emails I don't want | thư rác
unsubscribe | stop getting them | huỷ đăng ký`,
  hotel: `A hotel | Một khách sạn
a five-star hotel | the best class | khách sạn năm sao
right by the beach | next to the sea | ngay sát biển
a stunning view | very beautiful to see | tầm nhìn tuyệt đẹp
a rooftop pool | on top of the building | hồ bơi sân thượng
breakfast is included | no extra cost | có kèm bữa sáng
spotlessly clean | very clean | sạch bong
helpful staff | workers who help | nhân viên nhiệt tình
worth every penny | good for the price | đáng từng đồng`,
  hotel_work: `Hotels & hotel work | Khách sạn & nghề khách sạn
a convenient location | near everything | vị trí thuận tiện
stay within budget | not spend too much | trong ngân sách
feel more at home | relaxed like at home | thoải mái như ở nhà
a once-in-a-while treat | sometimes, not often | thỉnh thoảng tự thưởng
work shifts | days or nights | làm theo ca
deal with complaints | answer unhappy guests | xử lý phàn nàn
a personal touch | care for each guest | sự quan tâm riêng
lead a team | manage people | dẫn dắt đội ngũ`,
  languages: `Languages | Ngôn ngữ
my mother tongue | my first language | tiếng mẹ đẻ
be fluent in | speak very well | nói trôi chảy
get by in | speak just enough | đủ để giao tiếp
pick up new words | learn them naturally | học được từ mới
learn by heart | remember every word | học thuộc lòng
grammar rules | how sentences work | quy tắc ngữ pháp
a different writing system | not our letters | chữ viết khác
better job prospects | more chances of work | cơ hội việc làm tốt hơn`,
  consumerism: `Consumer society | Xã hội tiêu dùng
convenient | easy and quick | tiện lợi
tempting discounts | hard to say no to | giảm giá hấp dẫn
buy on impulse | without thinking | mua bốc đồng
keep up with trends | have what is new | chạy theo xu hướng
throw things away | put in the bin | vứt đi
harm the environment | be bad for nature | hại môi trường
create jobs | give people work | tạo việc làm
buy second-hand | used things | mua đồ cũ`,
  swimming: `Swimming | Bơi lội
take swimming lessons | learn with a teacher | học bơi
be afraid of deep water | scared of it | sợ nước sâu
a life skill | everyone should have it | kỹ năng sống
do a few lengths | swim across the pool | bơi vài vòng
cool off | feel less hot | làm mát người
a public pool | anyone can use it | hồ bơi công cộng
swim in the sea | outdoors in nature | bơi ở biển
a full-body workout | uses every muscle | vận động toàn thân`,
  fame: `Famous people | Người nổi tiếng
social media influencers | many people follow them | người có ảnh hưởng trên mạng
invade their privacy | follow their private life | xâm phạm đời tư
gossip | talk about others' lives | chuyện phiếm
go viral | spread fast online | lan truyền chóng mặt
advertising deals | money from brands | hợp đồng quảng cáo
loyal fans | who always support them | fan trung thành
a role model | someone to copy | hình mẫu
raise money for charity | collect it to help | quyên góp từ thiện`,
  jewellery: `Jewellery | Trang sức
on special occasions | weddings, parties | vào dịp đặc biệt
a silver necklace | worn on the neck | dây chuyền bạc
simple and elegant | not too much | đơn giản, thanh lịch
sentimental value | important to my heart | giá trị tinh thần
an engagement ring | given before marriage | nhẫn đính hôn
pass down | give to your children | truyền lại
a thoughtful gift | chosen with care | món quà ý nghĩa
go with my outfit | match my clothes | hợp với bộ đồ`,
  science: `Science | Khoa học
do experiments | test things in class | làm thí nghiệm
make it come alive | make it interesting | làm bài học sống động
hard to follow | difficult to understand | khó hiểu
out of curiosity | because I want to know | vì tò mò
a major breakthrough | a big discovery | bước đột phá lớn
life-saving vaccines | they stop diseases | vắc-xin cứu người
improve our lives | make life better | cải thiện cuộc sống
fund research | pay for it | tài trợ nghiên cứu`,
  working_together: `Working with others | Làm việc với người khác
my teammates | people in my team | đồng đội, đồng nghiệp
bounce ideas off each other | share and test ideas | trao đổi ý tưởng
share the workload | divide the work | chia việc
get distracted | lose focus | bị xao nhãng
work at my own pace | as fast as I like | làm theo tốc độ của mình
get along with | be friendly with | hoà hợp với
make time go faster | it feels shorter | thấy thời gian trôi nhanh
stay professional | be polite at work | giữ thái độ chuyên nghiệp`,
  attraction: `A tourist attraction | Điểm du lịch
a must-see | everyone should visit | nơi phải đến
breathtaking scenery | very beautiful nature | cảnh đẹp ngoạn mục
be packed with tourists | very crowded | chật kín du khách
rich in history | with an old story | giàu lịch sử
take a boat trip | go by boat | đi thuyền
take loads of photos | many pictures | chụp rất nhiều ảnh
the best time to go | when to visit | thời điểm đẹp nhất để đi
an unforgettable experience | I'll always remember | trải nghiệm khó quên`,
  tourism: `Tourism | Du lịch
theme parks | places with rides | công viên giải trí
historical sites | old, important places | di tích lịch sử
an entrance fee | money to go in | phí vào cửa
bring in money | earn for the country | mang lại thu nhập
create jobs for locals | give them work | tạo việc cho dân địa phương
experience another culture | see how others live | trải nghiệm văn hoá khác
basic phrases | hello, thank you | vài câu cơ bản
show respect | be polite to people there | thể hiện sự tôn trọng`,
  flowers: `Flowers & plants | Hoa & cây cảnh
in full bloom | flowers fully open | nở rộ
smell lovely | have a nice smell | thơm
potted plants | plants in pots | cây trong chậu
low-maintenance | easy to look after | dễ chăm
water the plants | give them water | tưới cây
brighten up my room | make it happier | làm phòng tươi sáng hơn
a bunch of roses | several together | một bó hoa hồng
have green fingers | be good with plants | mát tay trồng cây`,
  review: `A review I read | Một bài đánh giá
think about buying | nearly decide to | đang định mua
a five-star rating | the best score | đánh giá năm sao
the pros and cons | good and bad points | ưu và nhược điểm
detailed and honest | full and true | chi tiết và thật
put me off | make me not want it | làm tôi mất hứng
convince me to | make me decide to | thuyết phục tôi
make up my mind | decide | quyết định
turn out to be | be in the end | hoá ra là`,
  customer_service: `Reviews & customer service | Đánh giá & chăm sóc khách
leave a review | write one | để lại đánh giá
warn other people | tell them of a problem | cảnh báo người khác
fake reviews | not from real buyers | đánh giá giả
learn from feedback | get better because of it | rút kinh nghiệm từ góp ý
deal with angry customers | talk to unhappy people | xử lý khách nóng giận
stay patient | not get angry | giữ kiên nhẫn
ask for a refund | want the money back | đòi hoàn tiền
damage their reputation | make people trust them less | tổn hại uy tín`,
  summer: `Summer | Mùa hè
boiling hot | very hot | nóng như đổ lửa
stay indoors | not go out | ở trong nhà
turn on the air con | make the room cool | bật máy lạnh
hit the beach | go to the sea | đi biển
cool down | feel less hot | hạ nhiệt
a family getaway | a short trip | chuyến đi cùng gia đình
have no homework | be free from school | không có bài tập
long, lazy days | relaxed, nothing to do | những ngày thảnh thơi`,
  wealth: `Money & being rich | Giàu có
designer clothes | from famous brands | đồ hiệu
show off | want others to see | khoe khoang
buy property | houses or land | mua nhà đất
treat yourself | buy something nice for you | tự thưởng
start your own business | work for yourself | tự kinh doanh
come from a rich family | born with money | sinh ra trong nhà giàu
money can't buy health | some things are not for sale | tiền không mua được sức khoẻ
donate to charity | give to help others | quyên góp từ thiện`,
  fast_food: `Fast food | Đồ ăn nhanh
fried chicken | hot and crispy | gà rán
grab a quick bite | eat something fast | ăn nhanh cho xong
heat up leftovers | warm yesterday's food | hâm đồ ăn thừa
be in a rush | have little time | đang vội
on every corner | everywhere | góc phố nào cũng có
high in fat | with much oil | nhiều chất béo
once in a while | sometimes | thỉnh thoảng
a guilty pleasure | bad for me but I like it | biết không tốt mà vẫn thích`,
  quit_tech: `Tech I stopped using | Công nghệ tôi bỏ
delete the app | take it off my phone | xoá ứng dụng
waste hours on | spend too long | phí hàng giờ vào
be addicted to | unable to stop | nghiện
constant notifications | messages all the time | thông báo liên tục
keep crashing | stop working often | hay bị lỗi, văng
switch to | use another one | chuyển sang
feel relieved | happier, lighter | thấy nhẹ nhõm
I don't miss it | I'm fine without it | tôi không nhớ nó`,
  games_classroom: `Games & classroom tech | Game & công nghệ lớp học
online multiplayer games | played with others | game nhiều người chơi
escape from reality | forget daily life | trốn khỏi thực tại
violent content | fighting, killing | nội dung bạo lực
an age limit | not for young children | giới hạn độ tuổi
make lessons more fun | less boring | làm bài học vui hơn
tech-savvy | good with technology | rành công nghệ
grow up with | have it since childhood | lớn lên cùng với
motivate students | make them want to learn | tạo động lực cho học sinh`,
  history: `History | Lịch sử
memorise dates | learn them by heart | học thuộc ngày tháng
ancient times | very long ago | thời cổ đại
bring the past to life | make it feel real | làm quá khứ sống lại
a great storyteller | tells stories well | người kể chuyện hay
the war years | the time of war | những năm chiến tranh
where we come from | our roots | cội nguồn của mình
learn from past mistakes | not repeat them | học từ sai lầm quá khứ
be fascinated by | very interested in | bị cuốn hút bởi`,
  childhood_area: `Where I grew up | Nơi tôi lớn lên
on the outskirts of | at the edge of the city | ở ngoại ô
a close-knit community | people know each other well | cộng đồng gắn bó
play in the street | with other children | chơi ngoài đường
everyone knew each other | no strangers | ai cũng biết nhau
feel safe | with no danger | thấy an toàn
bring back memories | make me remember | gợi lại kỷ niệm
it has changed a lot | it is different now | đã thay đổi nhiều
raise a family there | have children there | nuôi con ở đó`,
  community: `Neighbours & city life | Hàng xóm & đời sống phố
do each other favours | help each other | giúp đỡ lẫn nhau
keep an eye on the house | watch it | trông nhà giúp
hardly know each other | almost strangers | gần như không quen
in an emergency | when something bad happens | khi khẩn cấp
public transport | buses, trains | giao thông công cộng
hospitals and parks | places people need | bệnh viện, công viên
more personal service | they know you | phục vụ thân tình hơn
save travel time | spend less on the way | đỡ tốn thời gian đi lại`,
  reading_habits: `Reading | Đọc sách báo
comic books | stories with pictures | truyện tranh
over and over again | many times | đọc đi đọc lại
a page-turner | hard to stop reading | sách cuốn không dừng được
read for pleasure | for fun | đọc để giải trí
work documents | reports, emails | tài liệu công việc
self-help books | how to live better | sách phát triển bản thân
read on my phone | not on paper | đọc trên điện thoại
the feel of paper | touching a real page | cảm giác cầm giấy`,
  big_city: `A big city to visit | Thành phố lớn muốn đến
a direct flight | without changing planes | chuyến bay thẳng
iconic landmarks | famous buildings | công trình biểu tượng
wander the streets | walk with no plan | lang thang phố phường
street food | sold outside | món ăn đường phố
the nightlife | bars, music at night | cuộc sống về đêm
a mix of old and new | both together | giao thoa cũ và mới
the city that never sleeps | busy day and night | thành phố không ngủ
see it with my own eyes | in real life | tận mắt thấy`,
  cities: `Cities | Thành phố
go sightseeing | visit famous places | đi tham quan
the high season | when most tourists come | mùa cao điểm
move to the city for work | leave the countryside | lên thành phố làm việc
overcrowded | with too many people | quá đông đúc
traffic congestion | too many cars | tắc nghẽn giao thông
air pollution | dirty air | ô nhiễm không khí
affordable housing | homes people can pay for | nhà ở giá hợp lý
smart, green cities | clean, high-tech | thành phố xanh, thông minh`,
  drinks: `Drinks | Đồ uống
a glass of iced tea | cold tea | một ly trà đá
stay hydrated | drink enough water | uống đủ nước
two litres a day | the usual advice | hai lít một ngày
a coffee person | someone who prefers coffee | người thích cà phê
wake me up | give me energy | làm tôi tỉnh táo
can't sleep if I drink it | it keeps me awake | uống là mất ngủ
freshly squeezed juice | made from real fruit | nước ép tươi
soft drinks | cola, lemonade | nước ngọt`,
  monument: `A monument | Một tượng đài
in the heart of the city | in the centre | ngay trung tâm thành phố
be made of stone | from rock | làm bằng đá
stand about ten metres tall | its height | cao khoảng mười mét
be built in honour of | to remember someone | xây để vinh danh
a national hero | loved by the country | anh hùng dân tộc
a symbol of | it means | biểu tượng của
carved in detail | cut with great care | chạm khắc tinh xảo
fill me with pride | make me proud | khiến tôi tự hào`,
  architecture: `Buildings & architecture | Kiến trúc
temples and pagodas | old religious places | đền chùa
pay tribute to | show respect for | tưởng nhớ, tri ân
preserve our heritage | keep old things | gìn giữ di sản
costly to maintain | expensive to keep | tốn kém để bảo trì
be creative | make new things | sáng tạo
open-plan spaces | with few walls | không gian mở
natural light | light from the sun | ánh sáng tự nhiên
affect our mood | change how we feel | ảnh hưởng tâm trạng`,
  maps: `Maps | Bản đồ
use GPS | a map that knows where I am | dùng định vị
find my way around | know where to go | tìm đường
get lost | not know where I am | bị lạc
run out of battery | the phone dies | hết pin
have no signal | no internet | không có sóng
ask for directions | ask people the way | hỏi đường
a good sense of direction | know the way easily | khả năng định hướng tốt
in real time | right now | theo thời gian thực`,
  hurry: `In a hurry | Làm việc gấp
at the last minute | very late | vào phút chót
completely slip my mind | I forgot it | quên khuấy mất
rush to | go very fast | lao đến
against the clock | with little time | chạy đua với thời gian
make careless mistakes | small, silly ones | mắc lỗi bất cẩn
just in time | almost too late | vừa kịp lúc
be stressed out | very worried | căng thẳng tột độ
leave it until the last minute | not start early | để nước đến chân`,
  time_management: `Time & punctuality | Quản lý thời gian
a few minutes late | not very late | trễ vài phút
let them know in advance | tell them before | báo trước
a verbal warning | the boss talks to you | nhắc nhở, cảnh cáo miệng
leave home earlier | start sooner | ra khỏi nhà sớm hơn
take regular breaks | rest often | nghỉ giải lao đều đặn
lose concentration | stop focusing | mất tập trung
cram before exams | study all at the end | học nhồi trước kỳ thi
let off steam | relax, use energy | xả stress`,
  bills: `Bills | Hoá đơn
electricity and water | the main bills | tiền điện nước
the internet bill | paid every month | tiền mạng
pay through a banking app | on my phone | trả qua app ngân hàng
set up automatic payment | the bank pays for me | cài thanh toán tự động
pay a late fee | extra money | bị phạt trả trễ
have the power cut off | lose electricity | bị cắt điện
turn off the lights | use less power | tắt đèn
cut down on | use less | giảm bớt`,
  learned_to_cook: `A dish I learned | Món tôi học nấu
follow a video tutorial | watch and copy | làm theo video hướng dẫn
my mum taught me | I learned from her | mẹ dạy tôi
simple ingredients | easy to buy | nguyên liệu đơn giản
chop the vegetables | cut them small | thái rau
stir-fry | cook fast in hot oil | xào
let it simmer | cook slowly | để lửa liu riu
burn the first one | cook it too long | làm cháy lần đầu
turn out delicious | be good in the end | thành phẩm rất ngon`,
  cooking_chef: `Cooking & chefs | Nấu ăn & đầu bếp
fry an egg | a first easy dish | chiên trứng
be more independent | need less help | tự lập hơn
bond with their parents | become closer | gắn bó với cha mẹ
a safe environment | with no danger | môi trường an toàn
a stressful kitchen | hot, busy, loud | căn bếp áp lực
work long hours | many hours a day | làm nhiều giờ
be creative with flavours | mix new tastes | sáng tạo hương vị
inspire people to cook | make them want to | truyền cảm hứng nấu ăn`,
  museums_tourism: `Museums & tourism | Bảo tàng & du lịch
free admission | no money to go in | miễn phí vào cửa
cover the running costs | pay for staff, lights | bù chi phí vận hành
interactive displays | you can touch and try | trưng bày tương tác
a guided tour | someone explains | tour có hướng dẫn
everything is arranged | no planning needed | mọi thứ được sắp xếp sẵn
have more freedom | go where you want | tự do hơn
push up prices | make things cost more | đẩy giá lên
damage the environment | harm nature | huỷ hoại môi trường`,
  family_visit: `Visiting family | Thăm người thân
my grandparents' house | where they live | nhà ông bà
it had been ages since | a long time since | đã lâu lắm rồi kể từ khi
a family reunion | everyone meets again | họp mặt gia đình
greet me with a hug | welcome me warmly | ôm chào đón tôi
cook my favourite dishes | food I love | nấu món tôi thích
catch up on | share all the news | kể chuyện cho nhau
look through old photos | see past pictures | xem lại ảnh cũ
feel at home | relaxed | thoải mái như ở nhà`,
  family_life: `Family life | Đời sống gia đình
Lunar New Year | our biggest holiday | Tết Nguyên đán
get together | meet as a group | tụ họp
the older generation | grandparents | thế hệ lớn tuổi
be asked personal questions | about work, marriage | bị hỏi chuyện riêng tư
learn to solve it alone | without help | tự học cách giải quyết
share stories at dinner | talk while eating | kể chuyện trong bữa tối
do the household chores | cook, clean, wash | làm việc nhà
share the load | everyone does some | cùng san sẻ`,
  sleep: `Sleep | Giấc ngủ
get eight hours | sleep that long | ngủ đủ tám tiếng
a night owl | goes to bed late | cú đêm
take a nap | sleep a little in the day | chợp mắt
toss and turn | not be able to sleep | trằn trọc
fall asleep | start sleeping | ngủ thiếp đi
put my phone away | stop using it | cất điện thoại đi
have a nightmare | a very bad dream | gặp ác mộng
forget it as soon as I wake up | lose the dream | tỉnh dậy là quên`,
  new_friend: `How we became friends | Kết bạn
through a mutual friend | someone we both know | qua một người bạn chung
break the ice | start talking | phá vỡ ngại ngùng
seem a bit shy | look quiet | có vẻ hơi nhút nhát
hit it off | like each other at once | hợp nhau ngay
have the same sense of humour | laugh at the same things | cùng khiếu hài hước
open up to | tell personal things | mở lòng với
through thick and thin | in good and bad times | dù vui hay buồn
be inseparable | always together | như hình với bóng`,
  making_friends: `Making friends | Kết bạn & tình bạn
social skills | how to be with others | kỹ năng xã hội
feel lonely | sad and alone | thấy cô đơn
a bad influence | leads them to do wrong | ảnh hưởng xấu
grow apart | become less close | dần xa nhau
share the same interests | like the same things | cùng sở thích
join a club | meet people there | tham gia câu lạc bộ
pretend to be someone else | lie about who they are | giả làm người khác
have less free time | be busy with work, family | ít thời gian rảnh`,
  foreign_food: `Food from other countries | Món ăn nước ngoài
Korean barbecue | grilled meat | thịt nướng Hàn Quốc
authentic | like the real one | đúng vị gốc
have a craving for | really want to eat | thèm
too spicy for me | with too much chilli | cay quá với tôi
find the recipe online | look for it | tìm công thức trên mạng
hard-to-find ingredients | not sold everywhere | nguyên liệu khó tìm
a bowl of pho | noodle soup | một tô phở
you have to try it | I recommend it | bạn phải thử`,
  good_law: `A good law | Một luật hay
come into force | start to work | có hiệu lực
wear a helmet | protect your head | đội mũ bảo hiểm
ban smoking in public | not allow it | cấm hút thuốc nơi công cộng
drink-driving | driving after alcohol | uống rượu bia lái xe
get a heavy fine | pay a lot | bị phạt nặng
reduce accidents | make them fewer | giảm tai nạn
at first people complained | they did not like it | lúc đầu người ta phàn nàn
save thousands of lives | stop deaths | cứu hàng nghìn mạng sống`,
  rules_law: `Rules & the law | Nội quy & nghề luật
wear a uniform | the same clothes | mặc đồng phục
be on time | not late | đúng giờ
teach discipline | how to control yourself | dạy tính kỷ luật
get a warning first | before punishment | bị nhắc nhở trước
talk to their parents | tell the family | nói chuyện với phụ huynh
a respected profession | people admire it | nghề được kính trọng
think logically | with clear reasons | tư duy logic
a heavy workload | too much work | khối lượng việc lớn`,
  flying: `Travelling by plane | Đi máy bay
a frequent flyer | someone who flies often | người hay đi máy bay
get there in no time | arrive very fast | đến nơi rất nhanh
a window seat | next to the window | ghế cạnh cửa sổ
take off | leave the ground | cất cánh
be nervous about flying | a little scared | sợ đi máy bay
noise pollution | too much noise | ô nhiễm tiếng ồn
cheap flights | low-cost tickets | vé máy bay giá rẻ
carbon footprint | harm to the climate | lượng khí thải carbon`,
  prize_winner: `A prize winner | Người đoạt giải
win a gold medal | come first | giành huy chương vàng
represent our country | play or speak for it | đại diện đất nước
make history | be the first to do it | làm nên lịch sử
train for years | practise a long time | tập luyện nhiều năm
overcome difficulties | get past problems | vượt qua khó khăn
beat the competition | win against others | đánh bại đối thủ
well deserved | right that they won | hoàn toàn xứng đáng
the whole country celebrated | everyone was happy | cả nước ăn mừng`,
  rewards_sport: `Rewards & sport | Phần thưởng & thể thao
a certificate | a paper prize | giấy khen
feel appreciated | know others value you | thấy được ghi nhận
only study for the prize | not to learn | chỉ học vì phần thưởng
praise from parents | kind words | lời khen của cha mẹ
have a short career | only a few years | sự nghiệp ngắn
be overpaid | get too much money | được trả quá cao
team spirit | helping each other | tinh thần đồng đội
do your best | try as hard as you can | cố hết sức`,
  holidays: `Holidays | Kỳ nghỉ
go on a trip with friends | travel together | đi chơi với bạn
less stressful with family | more relaxed | đi với gia đình đỡ mệt hơn
a homestay | a room in a local's house | homestay
a beach resort | hotel by the sea | khu nghỉ dưỡng biển
book in advance | pay early | đặt trước
nothing planned yet | no idea so far | chưa có kế hoạch gì
well worth a visit | a good place to go | rất đáng đến
local specialities | food from there | đặc sản`,
  car_journey: `A long car journey | Chuyến xe kéo dài
set off early | leave early | khởi hành sớm
be stuck in traffic | unable to move | kẹt xe
take a wrong turn | go the wrong way | rẽ nhầm đường
break down | stop working | hỏng xe
a two-hour drive | it should take that long | hai tiếng lái xe
be exhausted | very tired | mệt lử
sing to pass the time | not get bored | hát cho đỡ chán
get there in the end | arrive at last | cuối cùng cũng đến`,
  driving: `Driving & electric cars | Lái xe & xe điện
get a driving licence | be allowed to drive | lấy bằng lái
narrow, winding roads | small, not straight | đường hẹp quanh co
rush hour | the busiest time | giờ cao điểm
drive carelessly | not safely | lái ẩu
follow the traffic rules | obey them | tuân thủ luật giao thông
charging stations | where to fill the battery | trạm sạc
better for the environment | less pollution | tốt cho môi trường hơn
bring the price down | make it cheaper | giảm giá xuống`,
  cafe: `Cafes | Quán cà phê
my go-to place | where I always go | quán ruột
a relaxing atmosphere | calm and nice | không khí thư giãn
get some work done | do my work there | làm được việc
bring my laptop | to work or study | mang laptop theo
good wifi and seats | why people stay | wifi và chỗ ngồi tốt
nice for photos | pretty inside | đẹp để chụp ảnh
you know what to expect | always the same | biết trước chất lượng
have its own character | be special | có nét riêng`,
  beautiful_view: `A beautiful view | Một nơi cảnh đẹp
at the top of the mountain | the highest place | trên đỉnh núi
as far as the eye can see | very far | xa tít tầm mắt
watch the sunrise | see the sun come up | ngắm bình minh
rice terraces | steps of green fields | ruộng bậc thang
take my breath away | be amazing | đẹp nín thở
crystal-clear water | very clean | nước trong vắt
photos don't do it justice | it is better in real life | ảnh không tả hết được
feel so peaceful | calm inside | thấy thật bình yên`,
  beauty: `Beauty | Sắc đẹp
skincare products | creams for the face | sản phẩm dưỡng da
overpriced | costs too much | giá quá cao
celebrity endorsements | stars advertise it | người nổi tiếng quảng cáo
low self-esteem | feel bad about yourself | tự ti
look young and healthy | why youth seems beautiful | trông trẻ khoẻ
anti-ageing | to look younger | chống lão hoá
first impressions | what people think at first | ấn tượng đầu tiên
beauty standards | what people call beautiful | chuẩn mực cái đẹp`,
  walking: `Walking | Đi bộ
go for a stroll | walk slowly for fun | đi dạo
on foot | walking, not by car | đi bộ
get my steps in | walk enough each day | đi đủ số bước
clear my head | stop thinking too much | cho đầu óc thư thái
get some fresh air | be outside | hít thở không khí
I hardly ever walk | almost never | tôi hiếm khi đi bộ
around the lake | a nice place to walk | quanh hồ
go hiking | walk in the mountains | đi bộ đường dài, leo núi`,
  film_again: `A film to see again | Phim muốn xem lại
a must-watch | everyone should see it | phim phải xem
be set in | happen in that place or time | lấy bối cảnh ở
the plot | the story | cốt truyện
a twist at the end | a surprise | cú lật ở cuối
on the edge of my seat | very excited | hồi hộp đến phút cuối
get great reviews | people say it is good | được khen nhiều
bring me to tears | make me cry | làm tôi rơi nước mắt
notice new details | see things I missed | nhận ra chi tiết mới`,
  theatre_acting: `Theatre & acting | Sân khấu & diễn xuất
musicals and comedies | with songs or jokes | nhạc kịch và hài kịch
sell out quickly | no tickets left | bán hết vé nhanh
student discounts | cheaper for them | giảm giá cho sinh viên
modern stories | about life today | câu chuyện hiện đại
be in the spotlight | everyone looks at you | được chú ý
show emotions | let people see feelings | thể hiện cảm xúc
memorise the lines | learn the words | học thuộc thoại
an unstable income | money is not regular | thu nhập bấp bênh`,
  fruit: `Fruit | Trái cây
juicy | full of juice | mọng nước
refreshing | cool and fresh | thanh mát
ripe | ready to eat | chín
in season | the right time of year | đúng mùa
a strong smell | hard to like, e.g. durian | mùi nồng
sour | like a lemon | chua
fruit in a salad or cake | with other food | trái cây trong salad, bánh
the local market | fresh and cheap | chợ gần nhà`,
  changed_plan: `A changed plan | Đổi kế hoạch
be supposed to | that was the plan | đáng lẽ phải
have everything booked | all was paid | đã đặt hết mọi thứ
something came up | a sudden problem | có việc đột xuất
call it off | cancel it | huỷ
put it off until | do it later | hoãn đến
a last-minute change | just before | thay đổi phút chót
be disappointed at first | a little sad | lúc đầu hơi thất vọng
turn out for the best | be good in the end | hoá ra lại hay`,
  plans_careers: `Plans & careers | Kế hoạch & nghề nghiệp
plan a trip together | decide where to go | lên kế hoạch đi chơi
have more life experience | know more of life | nhiều trải nghiệm hơn
follow the crowd | do what others do | chạy theo đám đông
choose what suits you | right for you | chọn cái hợp với mình
job prospects | chances of work | triển vọng việc làm
do an internship | work to learn | đi thực tập
switch careers | change to another job | chuyển nghề
start from zero | begin again | bắt đầu lại từ đầu`,
  museums: `Museums | Bảo tàng
go on a school trip | visit with my class | đi tham quan với trường
find it boring | not interesting | thấy chán
an exhibition | things on show | buổi triển lãm
take my time | not hurry | thong thả xem
share our thoughts | talk about it | chia sẻ cảm nhận
learn about the local culture | how people live | tìm hiểu văn hoá địa phương
historical objects | old things | hiện vật lịch sử
not my cup of tea | I don't enjoy it | không phải gu của tôi`,
  satisfaction: `A satisfying life & job | Hài lòng với cuộc sống
be unhappy with their income | want more money | không hài lòng thu nhập
have high ambitions | want to achieve a lot | có tham vọng lớn
put too much pressure on yourself | expect too much | tự tạo áp lực
good health | not ill | sức khoẻ tốt
close relationships | family and friends | các mối quan hệ thân thiết
enjoy going to work | like the job | thích đi làm
get stuck in a routine | every day the same | mắc kẹt trong lối mòn
make a difference | help others | tạo ra điều có ích`,
  qualities: `Personal qualities | Tính cách
hard-working | works a lot | chăm chỉ
easy-going | relaxed, not strict | dễ tính
take after my mum | be like her | giống mẹ
stubborn | won't change their mind | bướng bỉnh
honest and loyal | true to friends | thật thà, trung thành
a good listener | listens well | biết lắng nghe
make tough decisions | choose in hard times | đưa ra quyết định khó
lack confidence | not sure of myself | thiếu tự tin`,
  news_story: `Discussing the news | Bàn về một tin tức
make the headlines | be big news | lên trang nhất
come up in conversation | we started to talk of it | được nhắc đến khi nói chuyện
strongly believe that | be very sure | tin chắc rằng
take opposite sides | not agree | ở hai phe đối lập
a controversial topic | people disagree on it | chủ đề gây tranh cãi
have a point | say something right | nói có lý
go on for hours | not stop | kéo dài hàng giờ
agree to disagree | stop arguing, still differ | mỗi người giữ một ý`,
  news: `News & discussion shows | Tin tức & chương trình thảo luận
on social media | the first place people look | trên mạng xã hội
breaking news | just happened | tin nóng
affect them directly | change their own life | ảnh hưởng trực tiếp đến họ
know what's going on | in the world | biết chuyện gì đang xảy ra
hear ordinary people's views | not only experts | nghe ý kiến người bình thường
have strong opinions | be very sure | có chính kiến mạnh
shape public opinion | change what people think | định hướng dư luận
spread false information | tell untrue things | lan truyền tin sai`,
};

/** Topics of Part 1, 2 and 3 of each test, test 1 to 4. */
const TESTS: Record<number, string[]> = {
  10: ["weekend good_at skills_jobs", "music local_shop local_business", "travel child parents_children", "school want_to_own possessions"],
  11: ["food someones_home housing", "friends_family writer children_reading", "photos perfect_weather weather", "names documentary tv"],
  12: ["health waiting patience", "singing film_actor cinema_theatre", "clothes money_talk money_society", "art workplace_visit office_work"],
  13: ["tv entrepreneur work_balance", "growing_up new_device tech_learning", "personal_money discussion communication", "animals useful_website internet"],
  14: ["my_future thinking_book children_reading", "social_media home_item housing", "neighbours hard_task success", "neighbourhood online_purchase online_shopping"],
  15: ["emails hotel hotel_work", "languages online_purchase consumerism", "swimming entrepreneur fame", "jewellery documentary science"],
  16: ["working_together attraction tourism", "flowers review customer_service", "summer want_to_own wealth", "fast_food quit_tech games_classroom"],
  17: ["history childhood_area community", "reading_habits big_city cities", "drinks monument architecture", "maps hurry time_management"],
  18: ["bills learned_to_cook cooking_chef", "science attraction museums_tourism", "online_purchase family_visit family_life", "sleep new_friend making_friends"],
  19: ["foreign_food good_law rules_law", "flying prize_winner rewards_sport", "holidays car_journey driving", "cafe beautiful_view beauty"],
  20: ["walking film_again theatre_acting", "fruit changed_plan plans_careers", "museums hard_task satisfaction", "qualities news_story news"],
};

export function camTopicWords(questionId: string) {
  const m = questionId.match(/^cam:cambridge-(\d+):test-(\d+):p([123]):/);
  const topic = m && TOPICS[TESTS[Number(m[1])]?.[Number(m[2]) - 1]?.split(" ")[Number(m[3]) - 1] ?? ""];
  if (!topic) return null;
  const [label, ...rows] = topic.split("\n").map((line) => line.split("|").map((s) => s.trim()));
  return {
    label: { en: label[0], vi: label[1] },
    words: rows.map(([word, en, vi]) => ({ word, note: { en, vi } })),
  };
}
