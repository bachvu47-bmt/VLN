// ============================================================
//  ĐỌC TÌNH HUỐNG TRƯỚC KHI TRẢ LỜI — dùng chung máy chủ maika (Deno) + app (Vite) + bộ kiểm tra (Node)
//  Thuần luật (không gọi AI): không tốn thêm lượt Groq/Gemini free, không làm chậm câu trả lời.
//  docTinhHuong(lichSu, { cheDo }) → {
//    nguoiHoi: khach_le | thau_tho | nhan_vien,
//    kenh: app | web,
//    yDinh: tu_van_ky_thuat | chon_san_pham | tinh_vat_tu | bao_gia_ton_kho | xu_ly_su_co | dich_vu | ngoai_nganh | tro_chuyen,
//    hangMuc, beMat, dienTich, thieuThongTin: [...], nenHoiLai, ngoaiNganh, nhanh: [...] }
//  khoiTinhHuong(th) → đoạn lời dặn gắn vào systemPrompt (Maika không đọc to ra cho người hỏi).
// ============================================================
import { boDau, CAM, luatNhanh, TU_NGANH_CHUNG } from './phamViTriThuc.js'

const coDau = (s = '') => /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i.test(s)
// Mẫu viết có dấu, tự so được cả câu gõ không dấu (giống phamViTriThuc.js)
const RANH_GIOI = '(?:(?<![\\p{L}\\p{N}])(?=[\\p{L}\\p{N}])|(?<=[\\p{L}\\p{N}])(?![\\p{L}\\p{N}]))'
const taoRe = (src) => new RegExp(src.replace(/\\b/g, RANH_GIOI), 'iu')
const mau = (src) => ({ coDau: taoRe(src), khongDau: taoRe(boDau(src)) })
const co = (m, s = '') => (coDau(s) ? m.coDau.test(s) : m.khongDau.test(boDau(s)))
const lay = (m, s = '') => {
  const r = coDau(s) ? s.match(m.coDau) : boDau(s).match(m.khongDau)
  return r ? r[0] : ''
}

const Y_DINH = {
  tro_chuyen: mau('^(chào|xin chào|hello|hi|alo|cảm ơn|cám ơn|thanks|ok|oke|vâng|dạ|ừ|tạm biệt|bye)\\b|bạn là ai|em là ai|maika là ai|^(em|anh|chị|shop|maika|ad|admin) ơi\\s*[!.?]*$'),
  bao_gia_ton_kho: mau('\\bgiá\\b|bao nhiêu tiền|còn hàng|hết hàng|tồn kho|\\btồn\\b|báo giá|chiết khấu|khuyến mãi|giá sỉ|có bán .{0,40}không|còn bán|còn (mấy|bao nhiêu) (thùng|cuộn|bao|tấm|hộp|xô)|(sản phẩm|loại này|cái này|mã này|hàng này) còn .{0,15}không|có sẵn hàng'),
  tinh_vat_tu: mau('(cần|mua|hết|dùng|tốn) (bao nhiêu|mấy) (thùng|kg|lít|bao|cuộn|tấm|hộp|xô|bộ|m2|mét)|bao nhiêu (thùng|kg|lít|bao|cuộn|tấm|hộp|xô)|tính (vật tư|khối lượng|số lượng)|đủ (bao nhiêu|mấy) (m2|mét)|\\d+(?:[.,]\\d+)?\\s*(m2|m²|mét vuông)'),
  xu_ly_su_co: mau('bị (thấm|dột|nứt|bong|phồng|mốc|rêu|ố|loang|chảy|rỉ|ẩm|đọng)|thấm dột|rò rỉ|nước (chảy|rỉ|thấm|đọng)|xử lý|khắc phục|\\bsửa\\b|hư hỏng|xuống cấp|nồm|ẩm mốc'),
  chon_san_pham: mau('nên (dùng|chọn|mua|lấy|xài)|loại nào|hãng nào|thương hiệu|so sánh|khác (nhau|gì)|tốt hơn|bền hơn|hay là|hoặc là|gợi ý (sản phẩm|loại)|dùng gì|dùng cái gì'),
}
// Hỏi về dịch vụ cửa hàng (giao hàng, giờ mở cửa, hoá đơn, bảo hành…) — trong phạm vi, không phải ngoài ngành
const DICH_VU = mau('giao hàng|\\bship\\b|vận chuyển|cửa hàng|\\bshop\\b|chi nhánh|kho hàng|mấy giờ|mở cửa|đóng cửa|hoá đơn|hóa đơn|\\bvat\\b|bảo hành|đổi trả|trả hàng|thanh toán|chuyển khoản|trả góp|\\bcod\\b|hotline|số điện thoại (cửa hàng|shop|bên)|\\bzalo\\b|kỹ thuật viên|khảo sát|thi công giúp|nhận thi công|vật liệu nhà|khôi anh|maika|đặt hàng|lên đơn|\\bđơn hàng|tư vấn giúp|gọi lại')

// Người hỏi là thầu thợ / nhận thi công
const THAU_THO = mau('anh em thợ|đội thợ|thợ (của|bên) (em|anh|tôi)|bên (em|anh|tôi) (nhận|thi công|làm)|\\bthầu\\b|công trình (của|cho) khách|lấy (sỉ|số lượng)|giá sỉ|chủ nhà (yêu cầu|muốn)|nghiệm thu')
// Dữ kiện cốt lõi để tư vấn
const HANG_MUC = mau('sàn mái|sân thượng|\\bmái\\b|nhà vệ sinh|\\bwc\\b|phòng tắm|tường (ngoài|trong|nhà|đứng|gạch|rào)?|\\btrần\\b|tầng hầm|bể (nước|bơi|phốt)|hồ (nước|bơi|cá)|ban công|lô gia|logia|ngoài trời|trong nhà|\\bsàn\\b|\\bnền\\b|vách|máng xối|sê nô|seno|chân tường|cổ ống|khe (co giãn|lún)|bồn hoa|mặt tiền|cầu thang')
const BE_MAT = mau('bê tông|\\bvữa\\b|gạch|\\btôn\\b|\\bgỗ\\b|kim loại|\\bsắt\\b|thép|thạch cao|xi măng|sơn cũ|\\bđá\\b|kính|nhựa|cemboard|ngói|màng cũ|lớp cũ')
const DIEN_TICH = mau('\\d+(?:[.,]\\d+)?\\s*(m2|m²|mét vuông|mét|m\\b)|\\d+\\s*x\\s*\\d+')

const NGOAI_NGANH_CAM = new Set(['bat-dong-san', 'chinh-sach-thue', 'khai-thac', 'xa-hoi', 'phong-thuy'])

const demTu = (s) => String(s).trim().split(/\s+/).filter(Boolean).length

export function docTinhHuong(lichSu = [], { cheDo = 'noi-bo' } = {}) {
  const ds = Array.isArray(lichSu) ? lichSu : []
  const hoi = ds.filter((m) => m.tu === 'user')
  const cau = String(hoi[hoi.length - 1]?.text || '').trim()
  const coAnh = hoi.some((m) => m.anh || m.coAnh)
  const toanBo = hoi.map((m) => m.text || '').join('\n')
  const ph = luatNhanh(cau)
  const phTruoc = luatNhanh(hoi.slice(0, -1).map((m) => m.text || '').join('\n'))
  const trongNganh = ph.nhanh.length > 0 || co(TU_NGANH_CHUNG, cau)
  const dangNoiNganh = phTruoc.nhanh.length > 0 || co(TU_NGANH_CHUNG, hoi.slice(0, -1).map((m) => m.text || '').join('\n'))

  // 1) Ý định — ưu tiên: ngoài ngành → trò chuyện → báo giá/tồn → tính vật tư → sự cố → chọn SP → tư vấn kỹ thuật
  let yDinh = 'tu_van_ky_thuat'
  const camNgoai = ph.cam.filter((c) => NGOAI_NGANH_CAM.has(c.ma))
  const tuyChuyen = !trongNganh && demTu(cau) <= 8 && co(Y_DINH.tro_chuyen, cau)
  if (camNgoai.length && !ph.nhanh.length && !co(DICH_VU, cau)) yDinh = 'ngoai_nganh'
  else if (tuyChuyen) yDinh = 'tro_chuyen'
  else if (ph.nhanh.every((n) => n === 'quy-trinh-thi-cong') && co(DICH_VU, cau) && !co(Y_DINH.bao_gia_ton_kho, cau)) yDinh = 'dich_vu'
  else if (co(Y_DINH.bao_gia_ton_kho, cau)) yDinh = 'bao_gia_ton_kho'
  else if (co(Y_DINH.tinh_vat_tu, cau)) yDinh = 'tinh_vat_tu'
  else if (co(Y_DINH.xu_ly_su_co, cau)) yDinh = 'xu_ly_su_co'
  else if (co(Y_DINH.chon_san_pham, cau)) yDinh = 'chon_san_pham'
  // Câu dài, không chạm ngành, không nối tiếp chủ đề ngành trước đó → ngoài ngành (vd "thủ đô nước Pháp là gì")
  else if (!trongNganh && !dangNoiNganh && !coAnh && demTu(cau) >= 4) yDinh = 'ngoai_nganh'

  // 2) Người hỏi
  const nguoiHoi = cheDo === 'noi-bo' ? 'nhan_vien' : co(THAU_THO, toanBo) ? 'thau_tho' : 'khach_le'

  // 3) Dữ kiện còn thiếu (tính trên cả hội thoại: khách có thể đã nói ở tin trước)
  const hangMuc = lay(HANG_MUC, toanBo)
  const beMat = lay(BE_MAT, toanBo)
  const dienTich = lay(DIEN_TICH, toanBo)
  const thieuThongTin = []
  if (['xu_ly_su_co', 'tu_van_ky_thuat', 'tinh_vat_tu'].includes(yDinh) && !coAnh) {
    if (!hangMuc) thieuThongTin.push('vị trí/hạng mục (sàn mái, WC, tường ngoài…)')
    if (yDinh === 'xu_ly_su_co' && !beMat) thieuThongTin.push('bề mặt/vật liệu hiện có (bê tông, gạch, tôn…)')
  }
  if (yDinh === 'tinh_vat_tu' && !dienTich) thieuThongTin.push('diện tích (m²)')

  // Hỏi lại tối đa 1 lần: chỉ khi câu trả lời trước của Maika chưa hỏi lại; thiếu hạng mục (sự cố/tư vấn) hoặc diện tích (tính vật tư)
  const traLoiTruoc = [...ds].reverse().find((m) => m.tu === 'maika')?.text || ''
  const daHoiLai = /\?\s*$/.test(traLoiTruoc.trim()) || /\?[^?]{0,80}$/.test(traLoiTruoc)
  // "mái bị dột": mái tôn, mái ngói hay mái bê tông xử lý khác hẳn nhau → phải biết bề mặt
  const maiChuaRo = /^m(á|a)i$/i.test(hangMuc.trim()) && !beMat
  const thieuCotLoi =
    yDinh === 'tinh_vat_tu' ? !dienTich : ['xu_ly_su_co', 'tu_van_ky_thuat'].includes(yDinh) && !coAnh && (!hangMuc || (yDinh === 'xu_ly_su_co' && maiChuaRo))
  const cauNgan = demTu(cau) <= 25
  const nenHoiLai = thieuCotLoi && !daHoiLai && hoi.length <= 3 && cauNgan && ph.nhanh.length > 0

  return {
    nguoiHoi,
    kenh: cheDo === 'khach' ? 'web' : 'app',
    yDinh,
    ngoaiNganh: yDinh === 'ngoai_nganh',
    hangMuc,
    beMat,
    dienTich,
    thieuThongTin,
    nenHoiLai,
    nhanh: ph.nhanh,
    vungMien: 'Tây Nguyên (Buôn Ma Thuột, Đắk Lắk)',
  }
}

const TEN_Y_DINH = {
  tu_van_ky_thuat: 'tư vấn kỹ thuật',
  chon_san_pham: 'chọn sản phẩm',
  tinh_vat_tu: 'tính vật tư',
  bao_gia_ton_kho: 'hỏi giá / còn hàng',
  xu_ly_su_co: 'xử lý sự cố',
  ngoai_nganh: 'ngoài ngành',
  tro_chuyen: 'chào hỏi / trò chuyện',
  dich_vu: 'dịch vụ cửa hàng (giao hàng, giờ mở cửa, hoá đơn, bảo hành…)',
}
const TEN_NGUOI = { khach_le: 'khách lẻ', thau_tho: 'thầu thợ', nhan_vien: 'nhân viên Vật Liệu Nhà' }

// Lời dặn theo tình huống — ngắn, đặt cuối systemPrompt
export function khoiTinhHuong(th) {
  if (!th) return ''
  const dong = [`ĐỌC TÌNH HUỐNG (máy tự nhận định từ câu hỏi — dùng để định hướng, KHÔNG nhắc lại cho người hỏi): người hỏi: ${TEN_NGUOI[th.nguoiHoi] || th.nguoiHoi} · ý định: ${TEN_Y_DINH[th.yDinh] || th.yDinh}${th.hangMuc ? ` · hạng mục: ${th.hangMuc}` : ''}${th.beMat ? ` · bề mặt: ${th.beMat}` : ''}${th.dienTich ? ` · diện tích: ${th.dienTich}` : ''}.`]
  if (th.yDinh === 'ngoai_nganh') {
    dong.push('- Câu này NGOÀI lĩnh vực vật liệu xây dựng / sửa nhà: từ chối nhẹ nhàng trong 1–2 câu, không trả lời nội dung đó, không tìm web, rồi mời hỏi về chống thấm, mái, sơn, cách nhiệt, tấm ốp… Không đánh dấu [[KIEN_THUC_CHUNG]].')
    return dong.join('\n')
  }
  if (th.yDinh === 'tro_chuyen') {
    dong.push('- Chào hỏi / cảm ơn: đáp 1 câu ngắn, thân thiện, hỏi anh/chị cần hỗ trợ gì về công trình. Không liệt kê, không đánh dấu [[KIEN_THUC_CHUNG]].')
    return dong.join('\n')
  }
  if (th.yDinh === 'dich_vu') {
    dong.push('- Hỏi dịch vụ cửa hàng: trả lời ngắn theo thông tin có trong lời dặn / tri thức; không có thì nói thẳng chưa nắm chính xác và mời gọi hotline 0947 844 446 hoặc nhắn Zalo Vật Liệu Nhà. Không bịa giờ mở cửa, phí ship, chính sách. Không đánh dấu [[KIEN_THUC_CHUNG]].')
    return dong.join('\n')
  }
  if (th.yDinh === 'bao_gia_ton_kho') dong.push('- Giá / tồn: CHỈ theo mục "GIÁ BÁN & TỒN KHO KIOTVIET". Không có đúng sản phẩm → không nêu con số, mời gọi hotline 0947 844 446. Không lấy giá từ web hay trí nhớ.')
  if (th.nenHoiLai) {
    dong.push(`- Còn THIẾU: ${th.thieuThongTin.join('; ')}. Lượt này CHỈ hỏi lại tối đa 2 câu ngắn (có thể gợi ý sẵn lựa chọn), kèm 1 câu cho biết vì sao cần biết. KHÔNG đưa phương án, KHÔNG liệt kê sản phẩm, không đánh số ý.`)
  } else if (th.thieuThongTin.length) {
    dong.push(`- Chưa rõ: ${th.thieuThongTin.join('; ')} → vẫn trả lời theo trường hợp phổ biến nhất, nói rõ giả định trong 1 cụm và mời bổ sung.`)
  }
  if (th.yDinh === 'tinh_vat_tu') dong.push('- Tính vật tư: lấy định mức trong tri thức × diện tích, cộng hao hụt nếu tri thức có nêu; không có định mức trong tri thức → không tự đặt số, ghi "theo TDS".')
  if (th.yDinh === 'xu_ly_su_co') dong.push('- Sự cố: chẩn đoán nguyên nhân khả dĩ trước, rồi giải pháp + vật liệu đang bán, kèm cảnh báo bắt buộc.')
  if (th.nguoiHoi === 'thau_tho') dong.push('- Thầu thợ: nói ngắn, đúng kỹ thuật, định mức, quy cách; bỏ phần giải thích cơ bản.')
  if (th.nguoiHoi === 'khach_le') dong.push('- Khách lẻ: dễ hiểu, có 1 cảnh báo lỗi hay gặp khi tự làm.')
  if (th.nguoiHoi === 'nhan_vien') dong.push('- Nhân viên: thêm 1 dòng gợi ý bán kèm (lớp lót, lưới gia cường, băng cản nước…) khi hợp.')
  if (['xu_ly_su_co', 'tu_van_ky_thuat', 'tinh_vat_tu', 'chon_san_pham'].includes(th.yDinh)) {
    dong.push(`- Khí hậu ${th.vungMien}: mùa mưa dài, nắng gắt UV cao, chênh nhiệt ngày–đêm lớn → ưu tiên giải pháp chịu UV và giãn nở, thi công lúc khô ráo; chỉ nhắc khi liên quan.`)
  }
  return dong.join('\n')
}

export const CAM_NGOAI_NGANH = CAM.filter((c) => NGOAI_NGANH_CAM.has(c.ma)).map((c) => c.ma)
