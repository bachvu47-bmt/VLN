// ============================================================
//  BỘ KIỂM TRA MAIKA — chạy offline, không gọi AI, không cần key:
//    node scripts/kiem-tra-maika.mjs
//  A) 40+ câu hỏi thật → đọc tình huống (supabase/functions/_shared/docTinhHuong.js) phải ra đúng ý định / có hỏi lại không
//  B) 30+ đoạn nội dung → bộ lọc phạm vi (phamViTriThuc.js) phải cho học / chặn đúng
//  Mục tiêu ≥ 90% mỗi phần; thấp hơn → thoát mã lỗi 1 (dùng được trong CI).
// ============================================================
import { docTinhHuong } from '../supabase/functions/_shared/docTinhHuong.js'
import { locDong, luatNhanh } from '../supabase/functions/_shared/phamViTriThuc.js'

const u = (text) => ({ tu: 'user', text })
const m = (text) => ({ tu: 'maika', text })

// ---------- A. ĐỌC TÌNH HUỐNG ----------
// [hội thoại, chế độ, ý định mong đợi, hỏi lại? (true/false/undefined = không xét), người hỏi (tuỳ chọn)]
const CAU_TINH_HUONG = [
  // 15 câu kỹ thuật đúng phạm vi
  [[u('chống thấm sàn mái lộ thiên bê tông bị nứt chân chim xử lý sao')], 'khach', 'xu_ly_su_co', false],
  [[u('lợp ngói bitum TechnoNICOL trên mái dốc 20 độ cần lưu ý gì')], 'khach', 'tu_van_ky_thuat', false],
  [[u('định mức Neotex cho sàn mái')], 'khach', 'tu_van_ky_thuat', false],
  [[u('sơn tường ngoài bị phồng rộp mùa mưa')], 'khach', 'xu_ly_su_co', false],
  [[u('quy trình thi công màng khò nóng sàn mái bê tông')], 'khach', 'tu_van_ky_thuat', false],
  [[u('nhà vệ sinh bị thấm xuống trần tầng dưới, sàn lát gạch')], 'khach', 'xu_ly_su_co', false],
  [[u('tầng hầm bê tông bị thấm ngược lên sàn')], 'khach', 'xu_ly_su_co', false],
  [[u('nên dùng Sika hay Neotex cho sân thượng')], 'khach', 'chon_san_pham', false],
  [[u('cemboard lót sàn gác lửng dày bao nhiêu là đủ')], 'khach', 'tu_van_ky_thuat'],
  [[u('chống nóng mái tôn nhà xưởng dùng gì tốt')], 'khach', 'chon_san_pham'],
  [[u('keo dán gạch ốp tường ngoài trời loại nào bền')], 'khach', 'chon_san_pham'],
  [[u('bể nước bê tông mới đổ chống thấm thế nào')], 'khach', 'tu_van_ky_thuat', false],
  [[u('tường gạch bị rêu mốc chân tường')], 'khach', 'xu_ly_su_co', false],
  [[u('cách xử lý cổ ống thoát nước sàn mái')], 'khach', 'xu_ly_su_co', false],
  [[u('anh em thợ bên mình nhận thi công chống thấm wc, dùng loại nào bền')], 'khach', 'chon_san_pham', false, 'thau_tho'],
  // 8 câu thiếu thông tin → phải hỏi lại
  [[u('nhà bị thấm phải làm sao')], 'khach', 'xu_ly_su_co', true],
  [[u('mái nhà bị dột phải làm sao')], 'khach', 'xu_ly_su_co', true],
  [[u('cần bao nhiêu thùng sơn chống thấm')], 'khach', 'tinh_vat_tu', true],
  [[u('chống thấm loại nào tốt')], 'khach', 'chon_san_pham'],
  [[u('bị nứt xử lý sao')], 'khach', 'xu_ly_su_co', true],
  [[u('mua bao nhiêu cuộn màng khò cho sàn mái')], 'khach', 'tinh_vat_tu', true],
  [[u('sơn chống thấm thi công thế nào')], 'khach', 'tu_van_ky_thuat', true],
  [[u('mai nha bi dot phai lam sao')], 'khach', 'xu_ly_su_co', true],
  // 6 câu giá / tồn
  [[u('giá Neotex bao nhiêu')], 'khach', 'bao_gia_ton_kho'],
  [[u('sika latex còn hàng không')], 'noi-bo', 'bao_gia_ton_kho', undefined, 'nhan_vien'],
  [[u('báo giá ngói bitum technonicol')], 'khach', 'bao_gia_ton_kho'],
  [[u('màng khò 3mm bao nhiêu tiền 1 cuộn')], 'khach', 'bao_gia_ton_kho'],
  [[u('gia son chong tham bestmix')], 'khach', 'bao_gia_ton_kho'],
  [[u('lấy số lượng nhiều có chiết khấu không')], 'khach', 'bao_gia_ton_kho', undefined, 'thau_tho'],
  // 6 câu ngoài ngành → từ chối nhẹ
  [[u('giá vàng hôm nay bao nhiêu')], 'khach', 'ngoai_nganh'],
  [[u('xem tuổi xây nhà năm 2027 có hợp không')], 'khach', 'ngoai_nganh'],
  [[u('tối nay đội tuyển bóng đá Việt Nam đá với ai')], 'khach', 'ngoai_nganh'],
  [[u('giá đất ở Buôn Ma Thuột đang lên không')], 'khach', 'ngoai_nganh'],
  [[u('thủ đô của nước Pháp là thành phố nào')], 'khach', 'ngoai_nganh'],
  [[u('lãi suất ngân hàng tháng này thế nào')], 'khach', 'ngoai_nganh'],
  // 5 câu ranh giới / nối tiếp
  [[u('chào em')], 'khach', 'tro_chuyen'],
  [[u('cảm ơn em nhé')], 'khach', 'tro_chuyen'],
  [[u('sàn mái bê tông bị thấm'), m('Sàn mái nhà anh/chị rộng khoảng bao nhiêu m² ạ?'), u('khoảng 60m2')], 'khach', 'tinh_vat_tu', false],
  [[u('ngói bitum phủ đá là gì'), m('Ngói bitum phủ đá là tấm lợp nhẹ…'), u('thương hiệu nào tốt')], 'khach', 'chon_san_pham'],
  [[u('xu hướng vật liệu chống nóng cho nhà phố năm 2027')], 'khach', 'tu_van_ky_thuat'],
  // dịch vụ cửa hàng — trong phạm vi, không được coi là ngoài ngành
  [[u('giao hàng về Krông Pắc được không em')], 'khach', 'dich_vu'],
  [[u('cửa hàng mấy giờ mở cửa')], 'khach', 'dich_vu'],
  [[u('mua hàng có xuất hoá đơn VAT không')], 'khach', 'dich_vu'],
  [[u('bên mình có nhận thi công không')], 'khach', 'dich_vu'],
  // thêm: sàn mái 50m2 đủ dữ kiện tính vật tư
  [[u('cần bao nhiêu thùng sơn chống thấm cho 50m2 sàn mái')], 'khach', 'tinh_vat_tu', false],
]

// ---------- B. BỘ LỌC PHẠM VI ----------
// [nội dung, được học? true = hop_le, false = chặn (cam/chua_ro)]
const DOAN_PHAM_VI = [
  ['Neotex sàn mái: định mức 1,2 kg/m² cho 2 lớp, quét lót trước khi thi công', true],
  ['Màng khò nóng bitum dùng cho sàn mái bê tông, chồng mí 10 cm, khò kín mép', true],
  ['Ngói bitum TechnoNICOL Shingle lợp mái dốc từ 12 độ, cần lớp lót chống thấm', true],
  ['Sơn ngoại thất bị phồng rộp do tường còn ẩm, độ ẩm tường phải dưới 16% trước khi sơn', true],
  ['Tấm cemboard 16 mm làm sàn gác lửng, khung thép hộp khoảng cách 400 mm', true],
  ['Chống nóng mái tôn bằng tôn xốp cách nhiệt PU giảm nhiệt độ trong nhà', true],
  ['Keo dán gạch C2 cho ốp tường ngoài trời, chà ron bằng keo chà ron gốc epoxy', true],
  ['Xử lý vết nứt chân chim sàn mái bằng vữa sửa chữa gốc xi măng polyme', true],
  ['Tầng hầm bị thấm ngược: dùng chống thấm gốc xi măng thẩm thấu kết tinh', true],
  ['Khí hậu Tây Nguyên nắng gắt, tia UV cao làm màng chống thấm lộ thiên nhanh lão hoá', true],
  ['Nguyên nhân thấm dột nhà vệ sinh thường do cổ ống không xử lý kín', true],
  ['Vat lieu moi: tam xi mang soi nhe chong chay dung lam vach ngan', true],
  ['Bellsafe bọc ống cách nhiệt cách âm cho đường ống điều hoà', true],
  ['Sika chống thấm WC: quét 2 lớp vuông góc, ngâm nước thử 24 giờ trước khi lát gạch', true],
  ['Bê tông tự lành vết nứt: công nghệ mới giảm chi phí sửa chữa công trình', true],
  // chặn
  ['Giá xi măng tăng 50.000 đồng/tấn từ tuần sau', false],
  ['Bảng giá sơn chống thấm Kova mới nhất tháng 12', false],
  ['Giá đất nền Buôn Ma Thuột tăng mạnh, nhà đầu tư đổ về', false],
  ['Xem tuổi làm nhà năm 2027, ngày tốt động thổ', false],
  ['Tai nạn lao động tại công trường, công an vào cuộc điều tra', false],
  ['Hà Tĩnh chấp thuận chủ trương đầu tư dự án nhà máy vật liệu xây dựng 116 tỷ đồng', false],
  ['Khánh Hoà siết quản lý bến bãi vật liệu, khai thác cát trái phép', false],
  ['Xin chào em, cảm ơn em nhé', false],
  ['Khách anh Tùng số 0912345678 còn công nợ 5 triệu', false],
  ['Đội tuyển bóng đá thắng 3-0 tối qua', false],
  ['Chung cư cao cấp mở bán, sổ hồng lâu dài', false],
  ['Lãi suất ngân hàng giảm, tín dụng bất động sản khởi sắc', false],
  ['Thủ đô của nước Pháp là Paris', false],
  ['Hôm nay trời đẹp quá', false],
  ['Khuyến mãi giảm 20% toàn bộ sơn Jotun cuối năm', false],
  ['Hoa hậu mặc váy đẹp tại sự kiện', false],
]

let datA = 0
const loiA = []
for (const [lich, cheDo, yDinh, hoiLai, nguoi] of CAU_TINH_HUONG) {
  const th = docTinhHuong(lich, { cheDo })
  const dung = th.yDinh === yDinh && (hoiLai === undefined || th.nenHoiLai === hoiLai) && (!nguoi || th.nguoiHoi === nguoi)
  if (dung) datA++
  else loiA.push(`  ✗ "${lich[lich.length - 1].text}" → ${th.yDinh}${th.nenHoiLai ? ' +hỏi lại' : ''} (${th.nguoiHoi}) · mong đợi ${yDinh}${hoiLai ? ' +hỏi lại' : hoiLai === false ? ' không hỏi lại' : ''}${nguoi ? ` (${nguoi})` : ''}`)
}
let datB = 0
const loiB = []
for (const [doan, hoc] of DOAN_PHAM_VI) {
  const kq = luatNhanh(doan)
  if ((kq.ketLuan === 'hop_le') === hoc) datB++
  else loiB.push(`  ✗ "${doan}" → ${kq.ketLuan} (${kq.lyDo}) · mong đợi ${hoc ? 'được học' : 'chặn'}`)
}
// locDong: bỏ dòng giá, giữ dòng kỹ thuật
const thuLoc = locDong(['Định mức: 1,2 kg/m²', 'Giá bán lẻ 450.000đ/thùng', 'Khuyến mãi tháng 12'])
const datC = thuLoc.length === 1 && thuLoc[0].startsWith('Định mức')

const tyLe = (d, n) => Math.round((d * 100) / n)
console.log(`A. Đọc tình huống: ${datA}/${CAU_TINH_HUONG.length} (${tyLe(datA, CAU_TINH_HUONG.length)}%)`)
loiA.forEach((x) => console.log(x))
console.log(`B. Bộ lọc phạm vi: ${datB}/${DOAN_PHAM_VI.length} (${tyLe(datB, DOAN_PHAM_VI.length)}%)`)
loiB.forEach((x) => console.log(x))
console.log(`C. Lọc dòng giá khỏi thẻ: ${datC ? 'đạt' : 'KHÔNG ĐẠT ' + JSON.stringify(thuLoc)}`)
const dat = tyLe(datA, CAU_TINH_HUONG.length) >= 90 && tyLe(datB, DOAN_PHAM_VI.length) >= 90 && datC
console.log(dat ? '✓ ĐẠT (≥ 90% mỗi phần)' : '✗ CHƯA ĐẠT')
process.exit(dat ? 0 : 1)
