// ============================================================
//  BỘ LỌC PHẠM VI TRI THỨC (gatekeeper) — Maika chỉ HỌC đúng việc của một đại lý vật liệu
//  Dùng chung: máy chủ maika (Deno), các script học (Node), app (Vite). JS thuần, không import gì.
//
//  Mọi đường nạp tri thức phải hỏi bộ lọc này trước khi ghi vào bảng tri_thuc:
//    cao-tri-thuc · cao-tin-tuc · maika-tu-hoc · thẻ "câu hỏi chưa có dữ liệu" trên máy chủ · dọn kho.
//  Không lọc: đoạn 'web' đồng bộ từ chính danh mục vatlieunha.vn (bán gì học nấy) và nội dung Admin tự nạp.
//
//  2 tầng:
//   1) luatNhanh(text)  — từ khoá ngành / từ khoá cấm, không tốn token, chặn rác hiển nhiên.
//   2) danhGiaPhamVi(text, { goiJSON }) — thêm LLM giám khảo (Groq/Gemini JSON) chấm điểm liên quan
//      và độ bền vững khi luật nhanh chưa đủ chắc. Không có goiJSON → chỉ dùng luật nhanh.
//  Viết mẫu từ khoá CÓ DẤU; câu gõ không dấu tự so với bản bỏ dấu của chính các mẫu đó.
// ============================================================

export const boDau = (s = '') =>
  String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').normalize('NFC')
const coDau = (s = '') => /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i.test(s)
// Mẫu có dấu → 2 bản: áp cho câu có dấu và cho câu gõ không dấu.
// \b của JS chỉ hiểu chữ ASCII ("mái", "thuế" kết thúc bằng chữ có dấu → \b hỏng) → thay bằng ranh giới Unicode.
const RANH_GIOI = '(?:(?<![\\p{L}\\p{N}])(?=[\\p{L}\\p{N}])|(?<=[\\p{L}\\p{N}])(?![\\p{L}\\p{N}]))'
const taoRe = (src) => new RegExp(src.replace(/\\b/g, RANH_GIOI), 'iu')
const mau = (src) => ({ coDau: taoRe(src), khongDau: taoRe(boDau(src)) })
const khop = (m, text, kd) => (kd ? m.khongDau.test(boDau(text)) : m.coDau.test(text.toLowerCase()))

// ---------- 1. CÂY PHẠM VI ĐƯỢC HỌC ----------
export const NHANH = [
  { ma: 'chong-tham', ten: 'Chống thấm', mau: mau('chống thấm|thấm dột|\\bdột\\b|bị thấm|rò rỉ|rỉ nước|thấm ngược|màng (khò|tự dính|chống thấm|bitum)|khe co giãn|cổ ống|hồ nước|bể nước|bể bơi|tầng hầm|nhà vệ sinh|\\bwc\\b|sàn mái|sân thượng|polyurethane|\\bpu\\b|epoxy|gốc xi măng|neotex|sika|bestmix|maxbond|kova|waterproof') },
  { ma: 'mai-lop', ten: 'Mái & tấm lợp', mau: mau('ngói|mái tôn|tôn lợp|tấm lợp|mái nhà|máng xối|xối nước|thoát nước mái|chống nóng mái|technonicol|shingle|mái dốc|mái bằng|mái bê tông|diềm mái') },
  { ma: 'son-phu-be-mat', ten: 'Sơn & phủ bề mặt', mau: mau('\\bsơn (nước|lót|phủ|chống|nội thất|ngoại thất|epoxy|sàn|giả gỗ|giả đá|bóng|mờ|dầu|kẽm|tường)|bả matit|bột bả|trám tường|kiềm hoá|kiềm hóa|rêu mốc|nấm mốc|bong tróc|phồng rộp|phấn hoá|phấn hóa|loang màu|jotun|dulux|nippon|mykolor') },
  { ma: 'cach-nhiet-cach-am', ten: 'Cách nhiệt – cách âm', mau: mau('cách nhiệt|cách âm|chống nóng|tiêu âm|túi khí|xốp (pe|cách)|bông thuỷ tinh|bông thủy tinh|bông khoáng|rockwool|bellsafe|\\beps\\b|\\bxps\\b|pu foam|tôn xốp') },
  { ma: 'tam-op-lat-san', ten: 'Tấm ốp, trần, sàn', mau: mau('cemboard|xi măng sợi|tấm ốp|ốp tường|ốp trần|trần thả|trần thạch cao|ván sàn|sàn gỗ|\\bdeck\\b|gỗ nhựa|gỗ xi măng|smartboard|keo dán gạch|chà ron|keo chà|lát sàn|ốp lát|gạch (ốp|lát|men|thẻ)|tấm lót sàn|vách ngăn') },
  { ma: 'vua-be-tong-sua-chua', ten: 'Vữa, bê tông, sửa chữa', mau: mau('\\bvữa\\b|bê tông|phụ gia|vết nứt|nứt (tường|sàn|trần|chân chim|dầm|cột|chân tường)|gia cố|neo cấy|cấy thép|\\bgrout\\b|sửa chữa bê tông|tự san phẳng|xi măng|cốt thép|rỗ tổ ong') },
  { ma: 'khoa-hoc-cong-trinh', ten: 'Khoa học công trình', mau: mau('độ ẩm|ngưng tụ|đọng sương|giãn nở|co ngót|tia uv|\\buv\\b|khí hậu|nóng ẩm|mưa (bão|lớn|kéo dài)|tây nguyên|nhiệt độ (bề mặt|thi công|mái)|hơi nước|mao dẫn|thông gió') },
  { ma: 'quy-trinh-thi-cong', ten: 'Quy trình thi công', mau: mau('thi công|quy trình|chuẩn bị bề mặt|vệ sinh bề mặt|lớp lót|lớp phủ|nghiệm thu|ngâm nước thử|định mức|tỷ lệ pha|tỉ lệ pha|thời gian khô|giữa các lớp|số lớp|độ dày (lớp|màng)|lưới gia cường|an toàn thi công') },
  { ma: 'chan-doan-su-co', ten: 'Chẩn đoán sự cố', mau: mau('nguyên nhân|khắc phục|xử lý (thấm|nứt|bong|mốc|dột|rêu)|bị (nứt|bong|phồng|mốc|rêu|ố|loang|thấm|dột)|sự cố|hư hỏng|xuống cấp|ố vàng|chảy nước') },
  { ma: 'san-pham-dang-ban', ten: 'Sản phẩm đang bán', mau: mau('\\btds\\b|tài liệu kỹ thuật|thông số kỹ thuật|quy cách|đóng gói|hạn dùng|chống chỉ định|giải pháp đi kèm|neotex|sika|bestmix|maxbond|technonicol|bellsafe|kova|jotun') },
  { ma: 'xu-huong-cong-nghe', ten: 'Xu hướng & công nghệ', mau: mau('vật liệu mới|công nghệ mới|xu hướng (vật liệu|hoàn thiện|xây dựng)|vật liệu xanh|bền vững|tiết kiệm năng lượng|công trình xanh|vật liệu (tái chế|nhẹ)') },
]

// Từ vựng xây – sửa nhà chung: không đủ để HỌC, nhưng cho biết câu hỏi vẫn trong ngành (đọc tình huống)
export const TU_NGANH_CHUNG = mau('\\bnhà\\b|tường|\\bsàn\\b|\\bmái\\b|\\btrần\\b|cửa|công trình|\\bxây\\b|sửa nhà|\\bthợ\\b|\\bthầu\\b|vật liệu|vật tư|ban công|\\bnền\\b|móng|cầu thang|nhà xưởng|nhà kho|biệt thự|căn hộ|phòng (tắm|ngủ|khách)|bếp|lan can|hàng rào|chống thấm|keo|sơn|gạch|tấm|tôn|ngói')

// ---------- 2. DANH SÁCH CẤM HỌC ----------
// luon: true → luôn chặn (kể cả có từ khoá ngành). Còn lại: chặn trừ khi nội dung chạm ≥ 2 nhánh kỹ thuật.
export const CAM = [
  { ma: 'gia-ca', luon: true, lyDo: 'Giá cả, báo giá, chiết khấu — giá và tồn chỉ lấy từ KiotViet lúc trả lời, không lưu vào tri thức', mau: mau('giá (bán|cả|thị trường|vật liệu|vlxd|xi măng|thép|cát|gạch|sỉ|lẻ|niêm yết|tham khảo)|bảng giá|báo giá|bao nhiêu tiền|giá bao nhiêu|giá (tăng|giảm)|(tăng|giảm|hạ|leo thang|biến động) giá|chiết khấu|khuyến mãi|khuyến mại|\\d[\\d.,]*\\s*(đ|₫|đồng|vnđ|vnd|nghìn|ngàn|triệu|tỷ)(\\/|\\b)') },
  { ma: 'bat-dong-san', lyDo: 'Bất động sản, nhà đất', mau: mau('bất động sản|giá đất|giá nhà|sốt đất|chung cư|căn hộ (cao cấp|chung cư)|sổ đỏ|sổ hồng|phân lô|đấu giá đất|thị trường nhà ở|dự án nhà ở|môi giới') },
  { ma: 'chinh-sach-thue', lyDo: 'Chính sách, thuế, tài chính, đấu thầu', mau: mau('\\bthuế\\b|lãi suất|tín dụng|ngân hàng|đấu thầu|gói thầu|đầu tư công|giải ngân|ngân sách|chủ trương đầu tư|thu hút đầu tư|dự án đầu tư|vốn đầu tư|nhà đầu tư|cổ phiếu|chứng khoán|doanh thu quý|lợi nhuận quý') },
  { ma: 'khai-thac', lyDo: 'Khai thác cát đá, khoáng sản, hạ tầng công', mau: mau('khai thác (cát|đá|khoáng sản|mỏ)|mỏ (đá|cát)|cát lậu|bãi (cát|tập kết)|bến bãi|khoáng sản|cao tốc|dự án giao thông') },
  { ma: 'xa-hoi', lyDo: 'Tin xã hội, pháp luật, chính trị, giải trí, thể thao', mau: mau('tai nạn|tử vong|thiệt mạng|bắt giữ|khởi tố|công an|vụ án|lừa đảo|trộm cắp|chính trị|bầu cử|đại hội|bóng đá|thể thao|ca sĩ|showbiz|giải trí|hoa hậu|bộ phim|diễn viên|giá vàng|xổ số') },
  { ma: 'phong-thuy', luon: true, lyDo: 'Phong thuỷ, tử vi, xem ngày', mau: mau('phong thủy|phong thuỷ|tử vi|xem ngày|ngày tốt|giờ tốt|tuổi (xây|làm nhà|động thổ)|hợp mệnh|con giáp|động thổ|cúng') },
  { ma: 'du-lieu-ca-nhan', luon: true, lyDo: 'Dữ liệu cá nhân khách hàng (SĐT, địa chỉ, công nợ)', mau: mau('công nợ|nợ (tiền|khách)|số tài khoản|\\bstk\\b|địa chỉ nhà (anh|chị|khách)|\\b0(?!947844446|903565946)\\d{9}\\b') },
]
// Chuyện phiếm: câu ngắn, không chạm ngành
const PHIEM = mau('^(chào|xin chào|hello|hi|alo|cảm ơn|cám ơn|thanks|ok|oke|vâng|dạ|ừ|good|bye|tạm biệt)\\b|bạn là ai|em là ai|maika là ai|ăn cơm|ngủ ngon|thời tiết hôm nay|kể chuyện|hát (một|1) bài')

const demTu = (s) => String(s).trim().split(/\s+/).filter(Boolean).length

// ---------- TẦNG 1: LUẬT NHANH ----------
// → { ketLuan: 'hop_le' | 'cam' | 'chua_ro', hopLe: true|false|null, nhanh: [ma], cam: [{ma, lyDo}], diemLienQuan, lyDo }
export function luatNhanh(text = '') {
  const s = String(text || '')
  const kd = !coDau(s)
  const nhanh = NHANH.filter((n) => khop(n.mau, s, kd)).map((n) => n.ma)
  const cam = CAM.filter((c) => khop(c.mau, s, kd))
  const chan = cam.filter((c) => c.luon || nhanh.length < 2)
  const diemLienQuan = Math.min(100, nhanh.length ? 50 + 15 * nhanh.length : 0)
  if (chan.length) {
    return { ketLuan: 'cam', hopLe: false, nhanh, cam: chan.map(({ ma, lyDo }) => ({ ma, lyDo })), diemLienQuan, lyDo: 'Cấm học: ' + chan.map((c) => c.lyDo).join('; ') }
  }
  if (!nhanh.length && demTu(s) <= 12 && khop(PHIEM, s.trim(), kd)) {
    return { ketLuan: 'cam', hopLe: false, nhanh, cam: [{ ma: 'chuyen-phiem', lyDo: 'Chào hỏi / chuyện phiếm, không có bài học kỹ thuật' }], diemLienQuan: 0, lyDo: 'Chuyện phiếm' }
  }
  if (nhanh.length) return { ketLuan: 'hop_le', hopLe: true, nhanh, cam: [], diemLienQuan, lyDo: 'Đúng phạm vi: ' + nhanh.join(', ') }
  return { ketLuan: 'chua_ro', hopLe: null, nhanh, cam: [], diemLienQuan: 0, lyDo: 'Không chạm nhánh kỹ thuật nào' }
}

// Bỏ từng DÒNG thuộc diện cấm-luôn (giá, khuyến mãi, SĐT khách…) khỏi thẻ, giữ phần kỹ thuật còn lại.
// Dùng cho thẻ cào: trang nhà sản xuất có 1 dòng giá thì bỏ dòng đó, không bỏ cả hồ sơ sản phẩm.
export function locDong(dong = []) {
  return dong.filter((d) => {
    const s = String(d || '')
    const kd = !coDau(s)
    return !CAM.some((c) => c.luon && khop(c.mau, s, kd))
  })
}

// ---------- TẦNG 2: LLM GIÁM KHẢO ----------
export const NGUONG_MAC_DINH = { lienQuan: 70, benVung: 60 }

export const SYS_GIAM_KHAO_PHAM_VI = `Bạn là người gác cổng kho tri thức của Maika — trợ lý kỹ thuật cho đại lý vật liệu xây dựng "Vật Liệu Nhà" (Buôn Ma Thuột, Tây Nguyên). Đại lý bán chống thấm, ngói/tấm lợp, sơn, cách nhiệt – cách âm, cemboard, ván sàn, tấm ốp, keo – vữa (Neotex, Sika, Bestmix, Maxbond, TechnoNICOL…). Nhu cầu lớn nhất: chống thấm sàn mái lộ thiên.
Chấm một ĐOẠN NỘI DUNG xem có đáng cho Maika HỌC (lưu lâu dài để tư vấn) không.
Nhánh được học: ${NHANH.map((n) => `${n.ma} (${n.ten})`).join(', ')}.
CẤM học: ${CAM.map((c) => c.lyDo).join('; ')}; chào hỏi, chuyện phiếm; ý kiến chưa kiểm chứng; tin chỉ mang tính sự kiện không rút ra được bài học kỹ thuật.
diemLienQuan: mức gắn với vật liệu – giải pháp – thi công mà đại lý bán/tư vấn. diemBenVung: còn đúng sau 1–2 năm, kiểm chứng được (kiến thức kỹ thuật cao điểm; tin thời sự, giá, khuyến mãi thấp điểm).
Trả về DUY NHẤT JSON: {"nhanh": ["mã nhánh"], "diemLienQuan": 0-100, "diemBenVung": 0-100, "cam": "mã lý do cấm nếu có, không thì rỗng", "lyDo": "1 câu"}`

// goiJSON(system, user) → Promise<object>: hàm gọi LLM chế độ JSON do nơi dùng cung cấp (Groq/Gemini)
export async function danhGiaPhamVi(noiDung = '', { goiJSON, nguong = NGUONG_MAC_DINH, tieuDe = '' } = {}) {
  const text = `${tieuDe ? tieuDe + '\n' : ''}${noiDung}`
  const nhanh1 = luatNhanh(text)
  if (nhanh1.ketLuan === 'cam' || !goiJSON) return { ...nhanh1, diemBenVung: null, tang: 1 }
  try {
    const kq = await goiJSON(SYS_GIAM_KHAO_PHAM_VI, `ĐOẠN NỘI DUNG:\n${text.slice(0, 4000)}`)
    const maHopLe = new Set(NHANH.map((n) => n.ma))
    const nhanh = [...new Set([...(Array.isArray(kq?.nhanh) ? kq.nhanh.map(String).filter((m) => maHopLe.has(m)) : []), ...nhanh1.nhanh])]
    const lienQuan = Math.max(0, Math.min(100, Number(kq?.diemLienQuan) || 0))
    const benVung = Math.max(0, Math.min(100, Number(kq?.diemBenVung) || 0))
    const camLLM = String(kq?.cam || '').trim()
    const hopLe = !camLLM && nhanh.length > 0 && lienQuan >= nguong.lienQuan && benVung >= nguong.benVung
    return {
      ketLuan: hopLe ? 'hop_le' : 'cam',
      hopLe,
      nhanh,
      cam: camLLM ? [{ ma: camLLM, lyDo: String(kq?.lyDo || '') }] : [],
      diemLienQuan: lienQuan,
      diemBenVung: benVung,
      lyDo: String(kq?.lyDo || '').slice(0, 300) || (hopLe ? 'Đạt ngưỡng' : `Dưới ngưỡng (liên quan ${lienQuan}/${nguong.lienQuan}, bền vững ${benVung}/${nguong.benVung})`),
      tang: 2,
    }
  } catch {
    // Giám khảo lỗi → chỉ tin luật nhanh; chưa rõ thì KHÔNG cho học
    return { ...nhanh1, hopLe: nhanh1.ketLuan === 'hop_le', diemBenVung: null, tang: 1 }
  }
}

// Nhãn gắn vào tags của thẻ — màn Duyệt hiện lại, dọn kho đọc lại
export function nhanPhamVi(kq) {
  if (!kq) return []
  return [
    ...(kq.nhanh || []).map((m) => 'nhanh:' + m),
    ...(Number.isFinite(kq.diemLienQuan) ? ['lien-quan:' + kq.diemLienQuan] : []),
    ...(Number.isFinite(kq.diemBenVung) ? ['ben-vung:' + kq.diemBenVung] : []),
  ]
}
// Đọc lại nhãn từ tags → { nhanh: [], lienQuan, benVung } (null nếu thẻ chưa qua bộ lọc)
export function docNhanPhamVi(tags = []) {
  const ds = Array.isArray(tags) ? tags.map(String) : []
  const lay = (k) => ds.find((t) => t.startsWith(k + ':'))?.slice(k.length + 1)
  const nhanh = ds.filter((t) => t.startsWith('nhanh:')).map((t) => t.slice(6))
  if (!nhanh.length && lay('lien-quan') == null) return null
  return { nhanh, lienQuan: lay('lien-quan') != null ? Number(lay('lien-quan')) : null, benVung: lay('ben-vung') != null ? Number(lay('ben-vung')) : null }
}
export const tenNhanh = (ma) => NHANH.find((n) => n.ma === ma)?.ten || ma
