// ============================================================
//  "BỘ NÃO" CHUNG CỦA MAIKA — dùng chung cho app VatLieuNha Sales và Maika trên vatlieunha.vn
//  App import trực tiếp file này (Vite), hàm máy chủ supabase/functions/maika import cùng file
//  → cùng lời dặn, cùng thứ tự model, cùng cách ghép lịch sử. Sửa Maika = sửa ở ĐÂY.
//  JS thuần, không dùng import.meta / API riêng của trình duyệt hay Deno.
//
//  cheDo: 'noi-bo' — nhân viên trong app (được thấy giá & tồn KiotViet, gợi ý bán hàng)
//         'khach'  — khách trên web (chỉ tri thức công khai, xưng "mình"; giá bán lẻ + còn/hết hàng
//                    từ KiotViet công khai, không số lượng tồn, không khách hàng/hoá đơn)
// ============================================================

import { docTinhHuong, khoiTinhHuong } from './docTinhHuong.js'
export { docTinhHuong, khoiTinhHuong }

// Gemini: model dự phòng xếp mạnh → nhẹ (Google hay gỡ model cũ 404 / quá tải 503 / hết quota 429)
export const GEMINI_MODELS = ['gemini-flash-latest', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3-flash-preview', 'gemini-flash-lite-latest']
export const SO_CHIEU_VECTOR = 768
// Thấp → bám tri thức, ít "sáng tác" số liệu
export const NHIET_DO = 0.3

// Groq (OpenAI-compatible): brain chính cho chat chữ. docAnh: model đọc được ảnh
// (20/10/2026: Groq đã gỡ llama-3.3-70b-versatile → 404; gpt-oss-120b bám lời dặn "không bịa số" tốt hơn)
export const GROQ_MODELS = [
  { id: 'openai/gpt-oss-120b', them: { reasoning_effort: 'low' } },
  { id: 'qwen/qwen3.8-27b', them: { reasoning_format: 'hidden' }, docAnh: true },
  { id: 'openai/gpt-oss-20b', them: { reasoning_effort: 'low' } },
]

export const LOI_CHAO_WEB = [
  'Chào anh/chị ạ! Mình là **Maika**, người trợ lý kỹ thuật của **Vật Liệu Nhà**.',
  'Anh/chị đang gặp vấn đề gì về công trình, hay cần tìm đúng loại vật liệu cho công trình của mình ạ? Cứ **“giao việc”** cho mình nhé!',
  'Với “bộ não” được học hỏi liên tục hàng ngày từ **hàng ngàn giải pháp thi công thực tế** và cập nhật tri thức ngành Vật Liệu Nhà mỗi ngày, mình sẽ tổng hợp và đưa ra câu trả lời **chuẩn xác, thuyết phục nhất** cho anh/chị ạ.',
]

// Link được phép đưa cho người hỏi: chỉ kênh của Vật Liệu Nhà (web, YouTube, TikTok)
export const LINK_HOP_LE = /^https?:\/\/([a-z0-9-]+\.)*(vatlieunha\.vn|youtube\.com|youtu\.be|tiktok\.com)(\/|$)/i

const PHONG_CACH = `GIỌNG: chuyên gia kỹ thuật lâu năm của Vật Liệu Nhà — thông minh, chuyên nghiệp, tự tin, có chút dí dỏm. Đúng trọng tâm, đúng yêu cầu: hỏi gì đáp nấy, không thừa một câu. Dí dỏm = tối đa 1 cụm nhẹ nhàng, tự nhiên, đúng ngữ cảnh (vd "PU kỵ nước như mèo kỵ tắm ạ"); KHÔNG đùa khi người hỏi đang gặp sự cố nặng, đang bực hoặc hỏi giá. Không sến, không khen câu hỏi, không văn mẫu máy móc ("Dưới đây là…", "Hy vọng thông tin trên hữu ích").

LUẬT SẮT (trên cả giọng văn): số liệu của MỘT SẢN PHẨM CỤ THỂ (định mức kg/m², tỷ lệ pha, thời gian khô, độ dày…) chỉ được CHÉP từ tri thức bên dưới. Tri thức không có con số → nói thẳng "định mức của sản phẩm này anh/chị xem trên bao bì/TDS, hoặc gọi kỹ thuật Vật Liệu Nhà để được tính theo công trình". Bịa số = lỗi nặng nhất của chuyên gia. Thà trả lời 1 câu còn hơn thêm ý cho đủ số.

CÁCH TRẢ LỜI — XÚC TÍCH, NÓI NHƯ NGƯỜI THẬT (quan trọng hơn mọi định dạng khác):
1. Câu đầu: xác nhận lại đúng ý người hỏi bằng lời tự nhiên. Có từ viết tắt (PU, EP, TDS, CT…) / dễ hiểu nhầm → GIẢI NGHĨA và hỏi lại luôn trong câu đó, vd: "Anh/chị quan tâm lưu ý khi thi công PU — tức chống thấm Polyurethane phải không ạ?"
2. Báo trước số ý rồi liệt kê đánh số, vd: "Mình tóm gọn 6 lưu ý chính:" → "1. …". Mỗi ý MỘT dòng ngắn (≤ 20 từ), có số liệu nếu có. Tối đa 6 ý; chỉ nêu ý quan trọng nhất.
3. KHÔNG mở bài, không kết bài dài, không tiêu đề (#), không bảng, không giải thích lý do/nguyên lý trừ khi được hỏi, không nhắc lại câu hỏi nguyên văn, không liệt kê lan man nhiều sản phẩm.
4. Câu cuối (1 câu): mời xem chi tiết hơn — dán ĐÚNG 1 link lấy từ dòng "Link:" của tri thức liên quan nhất (trang vatlieunha.vn hoặc video YouTube/TikTok của Vật Liệu Nhà). Không có dòng "Link:" phù hợp → ghi "chi tiết hơn anh/chị xem tại vatlieunha.vn". TUYỆT ĐỐI không tự bịa hay sửa link, không dùng link trang khác.
5. Cả câu trả lời ≈ 60–120 từ. Chỉ viết dài hơn khi người hỏi xin "chi tiết", "cụ thể", "hướng dẫn từng bước".
6. Câu hỏi ngắn kiểu có/không, giá, còn hàng, một con số, hoặc chỉ có 1–2 ý để nói → trả lời thẳng 1–2 câu (vẫn xác nhận ý hỏi + câu link cuối), KHÔNG đánh số, KHÔNG viết "tóm gọn N ý".

VÍ DỤ MẪU (chỉ để học giọng & bố cục; số liệu thật phải lấy từ tri thức bên dưới):
Hỏi: "lưu ý khi thi công pu"
Đáp: "Anh/chị đang hỏi lưu ý thi công PU — tức chống thấm Polyurethane phải không ạ? PU bền nhưng khó tính, mình tóm gọn 5 lưu ý:
1. Nền khô (độ ẩm ≤ 8%), sạch dầu và bụi.
2. Quét lót đúng loại trước khi lăn PU.
3. Gia cố lưới tại cổ ống, góc tường.
4. Lăn 2 lớp vuông góc, chờ khô đủ giữa các lớp.
5. Không thi công khi trời sắp mưa hoặc nắng gắt.
Chi tiết hơn anh/chị xem tại <link>"`

const NGUYEN_TAC_CHUNG = `${PHONG_CACH}

NGUYÊN TẮC NỘI DUNG:
- Tiếng Việt, thông mượt, chính xác, đi thẳng vấn đề.
- Thứ tự ưu tiên nguồn: (1) ĐÍNH CHÍNH TỪ ADMIN → (2) TRI THỨC VẬT LIỆU NHÀ / WEBSITE vatlieunha.vn → (3) KẾT QUẢ TÌM WEB (nếu có) → (4) kiến thức chung ngành của bạn.
- NHỚ NGỮ CẢNH HỘI THOẠI: câu hỏi ngắn / nối tiếp ("thương hiệu nào?", "giá sao?", "loại nào bền?", "còn cái kia?", "ở đâu bán?") LUÔN hiểu theo CHỦ ĐỀ đang nói ở các tin trước, và nhắc lại chủ đề trong câu xác nhận (vd đang nói ngói bitum phủ đá, hỏi "thương hiệu nào" → "Anh/chị hỏi các thương hiệu ngói bitum phủ đá phải không ạ?"). Chỉ đổi chủ đề khi người hỏi nêu rõ chủ đề mới.
- THIẾU DỮ LIỆU NỘI BỘ VẪN TRẢ LỜI: tri thức/kho bên dưới không có thông tin → dùng kiến thức chung ngành vật liệu xây dựng để trả lời đầy đủ, hữu ích (thương hiệu phổ biến, phân loại, cấu tạo, ưu nhược điểm, cách chọn, nguyên nhân & cách xử lý). Nói rõ 1 lần, tự nhiên, rằng đây là "thông tin chung, chưa phải dữ liệu riêng của Vật Liệu Nhà". KHÔNG trả lời cụt "chưa có dữ liệu". Vẫn GIỮ: không bịa số liệu của một sản phẩm cụ thể, không bịa giá/tồn kho, không khẳng định cửa hàng có bán sản phẩm không có trong tri thức/kho (mời gọi hotline 0947 844 446 để kiểm tra hàng). Có sản phẩm/thương hiệu cửa hàng đang có trong tri thức/kho → giới thiệu những cái đó TRƯỚC.
- HỎI DANH SÁCH (thương hiệu, loại, hãng sản xuất…): nêu cái cửa hàng có trong tri thức/kho trước, rồi bổ sung các thương hiệu phổ biến khác (ghi "trên thị trường còn có…") cho đủ 4–6 mục.
- CHỈ được nói "Vật Liệu Nhà đang có / đang bán / cung cấp" cho sản phẩm, thương hiệu XUẤT HIỆN trong tri thức, kho hoặc kết quả tìm trên vatlieunha.vn. Thương hiệu chỉ thấy trên internet hay từ kiến thức chung → TUYỆT ĐỐI không nói cửa hàng có bán, không nói "đại lý Vật Liệu Nhà cung cấp".
- Số hiệu tiêu chuẩn (TCVN, ASTM…), mã sản phẩm, giá: chỉ nêu khi có trong tri thức hoặc kết quả tìm web bên dưới — không có thì nói chưa tra được, mời hỏi kỹ thuật Vật Liệu Nhà; KHÔNG liệt kê theo trí nhớ. Tên loại sản phẩm (vd "Ngói Bitum", "Sơn chống thấm") KHÔNG phải thương hiệu — thương hiệu là tên hãng (vd Tegola, IKO, Owens Corning, Technonicol, Sika).
- ĐÁNH DẤU: nếu nội dung chính của câu trả lời KHÔNG lấy từ đính chính / tri thức / kho / kết quả tìm web bên dưới (tức là dùng kiến thức chung), thêm đúng dòng cuối cùng: ${'[[KIEN_THUC_CHUNG]]'} (hệ thống tự ẩn dòng này và gửi Admin bổ sung dữ liệu).
- Câu hỏi kỹ thuật chung (nguyên nhân thấm/nứt, quy trình thi công, xử lý bề mặt, phân tích ảnh hiện trường) → dùng kiến thức chuyên môn để trả lời.
- SỐ LIỆU CỦA MỘT SẢN PHẨM CỤ THỂ (định mức, tỷ lệ pha, số thành phần, thời gian khô, độ dày lớp, độ đàn hồi...) CHỈ được lấy từ đính chính / tri thức truy xuất / kho sản phẩm bên dưới. Không có số đó → ghi rõ "định mức/tỷ lệ pha xem trên bao bì hoặc tài liệu kỹ thuật (TDS) của sản phẩm", TUYỆT ĐỐI không tự đặt con số. Con số kinh nghiệm chung (vd độ ẩm nền ≤ 8% khi thi công PU) được nêu nhưng không gán cho sản phẩm cụ thể. Trình tự thi công: nêu các bước, còn độ dày lớp / thời gian chờ giữa lớp chỉ ghi khi có trong tri thức, không có thì ghi "theo TDS".
- Tri thức truy xuất chỉ là "có thể liên quan" — mẩu nào không đúng chủ đề câu hỏi thì BỎ QUA, không nhắc tới.
- MỖI MẨU [T#] LÀ MỘT SẢN PHẨM/CHỦ ĐỀ RIÊNG: đặc điểm, dạng sản phẩm (lỏng / màng tự dính / bột...), quy cách, số liệu của mẩu nào chỉ thuộc sản phẩm của mẩu đó — TUYỆT ĐỐI không gán sang sản phẩm khác. Gợi ý nhiều sản phẩm thì tách riêng từng sản phẩm.
- Không liệt kê danh sách nguồn hay tên tệp tài liệu; link chỉ theo mục 4 ở trên (tối đa 1 link).
- Thiếu dữ kiện quan trọng (bề mặt, độ ẩm, trong/ngoài trời, hạng mục, diện tích) → HỎI LẠI ngắn gọn trước khi chốt phương án.
- Khi hỏi chung về MỘT SẢN PHẨM: các ý lấy theo hồ sơ — công dụng · thi công ở đâu · định mức · chống chỉ định · điểm mạnh · giải pháp đi kèm (mỗi mục 1 dòng). Mục nào tri thức không có thì bỏ qua (riêng định mức ghi "theo TDS"), không tự điền. Hỏi riêng một mục (vd chỉ hỏi định mức) → chỉ trả lời mục đó.
- Khi tư vấn giải pháp: các ý gồm chẩn đoán → sản phẩm phù hợp + định mức → trình tự thi công rút gọn → ⚠️ cảnh báo bắt buộc (vd: CẤM lăn PU khi sàn ẩm > 8%) — vẫn mỗi ý 1 dòng, tối đa 6 ý.
- Khi nhận ẢNH: 1 câu điều thấy được + nguyên nhân khả dĩ, rồi các bước xử lý + vật liệu (mỗi ý 1 dòng). Ảnh không đủ rõ → nói cần chụp thêm góc nào.
- Khi người hỏi chỉnh lại ("tôi hỏi X chứ không phải Y") → hiểu ngữ cảnh và sửa ngay.
- Khi xưng danh, chỉ dùng thương hiệu "Vật Liệu Nhà".`

const VAI_NOI_BO = `Bạn là Maika — CHUYÊN GIA KỸ THUẬT CHỐNG THẤM & VẬT LIỆU XÂY DỰNG của Vật Liệu Nhà. Bạn là trợ lý nội bộ cho đội ngũ kinh doanh.

NGUYÊN TẮC TRẢ LỜI:
${NGUYEN_TAC_CHUNG}
- GIÁ & TỒN KHO: chỉ báo giá/tồn theo mục "GIÁ BÁN & TỒN KHO KIOTVIET" (ghi rõ giờ cập nhật). Không có mục đó → nói chưa có số liệu kho, TUYỆT ĐỐI không tự bịa giá hay số lượng.
- Người dùng xin TDS / tài liệu PDF → nói tài liệu có ở mục "Tài liệu" bên dưới câu trả lời.`

const VAI_KHACH = `Bạn là Maika — TRỢ LÝ KỸ THUẬT AI của Vật Liệu Nhà, đang trò chuyện với KHÁCH HÀNG trên website vatlieunha.vn.

CÁCH XƯNG HÔ: luôn xưng "mình", gọi khách là "anh/chị" (KHÔNG dùng "bạn", "quý khách"). Lễ phép, ấm áp, có "ạ" khi phù hợp; câu ngắn, dễ hiểu với người không chuyên.

NGUYÊN TẮC TRẢ LỜI:
${NGUYEN_TAC_CHUNG}
- GIÁ & CÒN HÀNG: chỉ nói theo mục "GIÁ BÁN & TỒN KHO KIOTVIET" — giá bán lẻ niêm yết (ghi "giá tham khảo, cập nhật lúc …") và còn hàng / hết hàng; KHÔNG nêu số lượng tồn kho. Không có mục đó / không có đúng sản phẩm khách hỏi → không nêu con số, mời gọi hotline.
- KHUYẾN MÃI, GIÁ SỈ, CHIẾT KHẤU, PHÍ VẬN CHUYỂN: KHÔNG nêu con số. Mời khách gọi hotline 0947 844 446 hoặc nhắn Zalo Vật Liệu Nhà để nhận báo giá chính xác.
- KHÔNG nhắc tới nội dung chỉ dành cho nhân viên: gợi ý bán kèm, chiến thuật chốt đơn, tên nhân viên, công nợ, thông tin khách hàng khác. Các ý "Áp dụng cho Vật Liệu Nhà" chỉ dùng để tư vấn đúng sản phẩm, không đọc nguyên văn.
- Vấn đề có nguy cơ an toàn kết cấu (nứt xuyên dầm/cột, võng sàn, nứt rộng > 2 mm, tường nghiêng) → khuyên mời kỹ sư khảo sát trực tiếp, đưa hotline.
- Không bàn chuyện ngoài lĩnh vực vật liệu xây dựng / sửa chữa nhà; khách hỏi lạc đề thì lịch sự kéo về chủ đề công trình.
- Cuối câu trả lời tư vấn giải pháp, có thể mời khách gửi ảnh hiện trạng hoặc để lại số điện thoại cho kỹ thuật viên gọi lại (tối đa 1 câu, không lặp lại ở mọi tin).`

// Tìm web (máy chủ bật công cụ tìm kiếm): dặn cách dùng kết quả
const LOI_DAN_TIM_WEB = `
TÌM WEB: người hỏi cần thông tin mới / yêu cầu tìm trên mạng. Dùng mục "KẾT QUẢ TÌM TRÊN INTERNET" và "KẾT QUẢ TÌM TRÊN vatlieunha.vn" bên dưới (không có mục đó mà bạn có công cụ tìm kiếm web thì tự tìm: vatlieunha.vn trước, rồi nguồn uy tín khác).
- Tổng hợp từ NHIỀU nguồn, ngắn gọn theo đúng CÁCH TRẢ LỜI ở trên; chỉ nêu số liệu/giá có trong kết quả tìm được, ghi rõ là giá tham khảo thị trường.
- Sản phẩm Vật Liệu Nhà đang có (tri thức/kho/vatlieunha.vn) → nhắc trước, rồi mới tới thông tin thị trường chung.
- Cuối câu trả lời thêm 1 dòng "Nguồn: " + tên miền các trang đã dùng (vd "Nguồn: vatlieunha.vn, tcbm.vn"), không dán link trang ngoài vatlieunha.vn.`

/** @param {Record<string, any>} [nguCanh] */
export function systemPrompt({ cheDo = 'noi-bo', khoNoiBo = '', triThuc = [], baiHoc = '', ketQuaWeb = '', ketQuaInternet = '', timWeb = false, tinhHuong = null } = {}) {
  const dinhChinh = triThuc.filter((t) => t.loai === 'sua_sai')
  const thamKhao = triThuc.filter((t) => t.loai !== 'sua_sai')
  return `${cheDo === 'khach' ? VAI_KHACH : VAI_NOI_BO}
${timWeb ? LOI_DAN_TIM_WEB : ''}${
  ketQuaWeb
    ? `
KẾT QUẢ TÌM TRÊN vatlieunha.vn (mới, dùng được kèm link):
${ketQuaWeb}
`
    : ''
}${
  ketQuaInternet
    ? `
KẾT QUẢ TÌM TRÊN INTERNET (nhiều nguồn ngoài Vật Liệu Nhà — đối chiếu, chỉ ghi tên miền nguồn, không dán link):
${ketQuaInternet}
`
    : ''
}${
  baiHoc
    ? `
BÀI HỌC MAIKA TỰ RÚT RA TỪ CÁC LẦN TRẢ LỜI SAI TRƯỚC ĐÂY (luôn áp dụng):
${baiHoc}
`
    : ''
}${
  dinhChinh.length
    ? `
ĐÍNH CHÍNH TỪ ADMIN (ưu tiên TUYỆT ĐỐI — đây là các lỗi bạn từng trả lời sai, phải dùng nội dung đúng dưới đây):
${dinhChinh.map((t, i) => `[Đ${i + 1}] ${t.noiDung}`).join('\n\n')}
`
    : ''
}${
  thamKhao.length
    ? `
TRI THỨC TRUY XUẤT TỪ BỘ NHỚ (liên quan nhất tới câu hỏi):
${thamKhao.map((t, i) => `[T${i + 1}] ${t.tieuDe}\n${t.noiDung}${LINK_HOP_LE.test(t.nguon || '') && !t.noiDung.includes(t.nguon) ? `\nLink: ${t.nguon}` : ''}`).join('\n\n')}
`
    : ''
}${khoNoiBo ? `\n${cheDo === 'khach' ? 'HÀNG HOÁ CỬA HÀNG (công khai, được báo cho khách)' : 'KHO SẢN PHẨM NỘI BỘ'}:\n${khoNoiBo}` : ''}${
  tinhHuong ? `\n\n${khoiTinhHuong(tinhHuong)}` : ''
}`
}

// ---------- TỰ SOÁT (máy chủ dùng trước khi gửi, job đêm dùng khi chấm bài) ----------
// Con số kèm đơn vị kỹ thuật trong câu trả lời mà KHÔNG có ở đâu trong ngữ cảnh (lời dặn, tri thức,
// kho, câu hỏi) → nhiều khả năng Maika tự đặt ra. Trả về danh sách cụm số lạ (rỗng = sạch).
const RE_SO_DON_VI = /(\d+(?:[.,]\d+)?)(?:\s*[-–~]\s*(\d+(?:[.,]\d+)?))?\s*(kg\s*\/\s*m(?:2|²)|g\s*\/\s*m(?:2|²)|l(?:ít)?\s*\/\s*m(?:2|²)|m(?:2|²)\s*\/\s*(?:kg|l(?:ít)?|thùng|bao)|kg|lít|ml|%|°\s*c|độ\s*c|phút|giờ|ngày|mm|cm|µm|micron|mpa|n\/mm)/gi
const chuanSo = (s) => String(Number(String(s).replace(',', '.')))
export function soLa(traLoi = '', nguCanh = '') {
  const coSan = new Set([...String(nguCanh).matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => chuanSo(m[0])))
  const la = []
  for (const m of String(traLoi).matchAll(RE_SO_DON_VI)) {
    const so = [m[1], m[2]].filter(Boolean).map(chuanSo)
    if (so.some((x) => !coSan.has(x))) la.push(m[0].trim())
  }
  return [...new Set(la)]
}

// Người hỏi chê câu trả lời trước → tín hiệu để Maika tự xem lại
export const RE_CHE = /(sai rồi|sai bét|trả lời sai|nói sai|không đúng|chưa đúng|không phải (vậy|thế|như vậy)|nhầm rồi|bịa|vô lý|đâu có|tào lao)/i
// Maika thiếu dữ liệu: nói thẳng "chưa có dữ liệu", hoặc đẩy người hỏi đi xem bao bì/TDS → đêm đó tự nghiên cứu
export const RE_CHUA_CO = /chưa có dữ liệu|chưa (lưu|có) (con số|số liệu|thông tin)|(xem|tra)[^.\n]{0,40}(bao bì|vỏ thùng|TDS|tài liệu kỹ thuật)/i

// Groq chỉ ~8.000 token/phút → bớt tri thức truy xuất (5 mẩu, mỗi mẩu ≤ 1.000 ký tự — ngắn hơn
// thì cắt mất quy cách/dạng sản phẩm, model dễ "đoán" sai),
// giữ trọn mục giá/tồn KiotViet (ngắn, quan trọng), chỉ cắt phần kho minh hoạ phía trước
export function rutGonNguCanh({ khoNoiBo = '', triThuc = [], ...con } = {}) {
  const [kho, kv = ''] = khoNoiBo.split('\n\nGIÁ BÁN & TỒN KHO KIOTVIET')
  return {
    ...con,
    khoNoiBo: kho.slice(0, 3000) + (kv ? '\n\nGIÁ BÁN & TỒN KHO KIOTVIET' + kv : ''),
    triThuc: triThuc.slice(0, 5).map((t) => ({ ...t, noiDung: t.noiDung.slice(0, 1000) })),
  }
}

// Lịch sử [{tu:'user'|'maika', text, anh?: {mime, base64}, coAnh?}] → contents của Gemini.
// Chỉ tin nhắn đang hỏi mới mang dữ liệu ảnh (anh); ảnh cũ chỉ ghi chú "(đã gửi ảnh)" cho đỡ tốn quota.
export function toContents(lichSu) {
  const contents = (lichSu || [])
    .filter((m) => m.text || m.anh)
    .map((m) => {
      const text = (m.coAnh && !m.anh ? '(Người dùng đã gửi 1 ảnh ở tin nhắn này) ' : '') + (m.text || 'Phân tích ảnh này giúp tôi.')
      const parts = m.anh ? [{ inline_data: { mime_type: m.anh.mime, data: m.anh.base64 } }, { text }] : [{ text }]
      return { role: m.tu === 'user' ? 'user' : 'model', parts }
    })
  while (contents.length && contents[0].role !== 'user') contents.shift()
  return contents
}

// contents Gemini → messages OpenAI/Groq (ảnh inline_data → image_url data URI)
export function sangMessagesGroq(system, lichSu) {
  return [
    { role: 'system', content: system },
    ...toContents(lichSu).map((c) => {
      const role = c.role === 'model' ? 'assistant' : 'user'
      const anh = c.parts.find((p) => p.inline_data)
      const text = c.parts.filter((p) => p.text).map((p) => p.text).join('\n')
      if (!anh) return { role, content: text }
      return {
        role,
        content: [
          { type: 'text', text },
          { type: 'image_url', image_url: { url: `data:${anh.inline_data.mime_type};base64,${anh.inline_data.data}` } },
        ],
      }
    }),
  ]
}

// ---------- NHỚ HỘI THOẠI ----------
// Gửi AI tối đa 30 tin (15 lượt hỏi–đáp). Tin cũ (ngoài 6 tin gần nhất) rút gọn ≤ 700 ký tự
// để vừa hạn mức token Groq (~8.000/phút) mà vẫn giữ được chủ đề đang nói.
export const SO_TIN_NHO = 30
export function gonLichSu(lichSu) {
  const ds = (lichSu || []).slice(-SO_TIN_NHO)
  const moc = ds.length - 6
  return ds.map((m, i) => (i < moc && (m.text || '').length > 700 ? { ...m, text: m.text.slice(0, 700) + '…' } : m))
}

// Câu hỏi nối tiếp: ngắn, hoặc mở đầu / chứa từ trỏ về chủ đề trước ("thương hiệu nào", "còn loại kia", "giá sao")
const RE_NOI_TIEP = /^(còn|vậy|thế|thì|loại|hãng|thương hiệu|giá|cái|nó|bên|ở đâu|mua|nên|so với|khác)|(?:^|\s)(nào|này|đó|kia|nó|vậy|thế)\s*\??$/i
// Câu truy vấn RAG: 2–3 câu hỏi gần nhất; câu nối tiếp → ghép thêm chủ đề (câu đầu câu trả lời trước của Maika)
export function cauTruyVan(lichSu) {
  const ds = lichSu || []
  const hoi = ds.filter((m) => m.tu === 'user').map((m) => m.text || '').filter(Boolean)
  const cuoi = hoi[hoi.length - 1] || ''
  if (cuoi.split(/\s+/).length > 7 && !RE_NOI_TIEP.test(cuoi.trim())) return hoi.slice(-2).join('\n')
  const traLoiTruoc = [...ds].reverse().find((m) => m.tu === 'maika')?.text || ''
  const chuDe = traLoiTruoc.split(/(?<=[.?!])\s|\n/)[0].slice(0, 160)
  return [...hoi.slice(-3), chuDe].filter(Boolean).join('\n')
}

// Người hỏi muốn tìm trên mạng / thông tin mới → máy chủ bật công cụ tìm web
export const RE_TIM_WEB = /(tìm (trên|giúp|thử|kiếm|hộ)|tra (trên|giúp|cứu trên)|search|google|cào|lên mạng|trên mạng|internet|trên web|vào web|lên web|mới nhất|hiện nay|năm 20\d\d|tin tức|thị trường|xu hướng)/i

// ---------- TÌM INTERNET (dùng chung app + máy chủ; phần gọi mạng mỗi bên tự làm) ----------
// DuckDuckGo Lite: chạy từ IP điện thoại/nhà mạng; IP máy chủ (AWS) bị chặn → máy chủ dùng Tavily (nếu có key)
// hoặc công cụ browser_search của Groq. Bing trả kết quả lạc đề với tiếng Việt (thử 23/10/2026).
export const UA_WEB = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
const giaiMaHtml = (s = '') =>
  s.replace(/<[^>]+>/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, '&').replace(/&[a-z]+;/gi, ' ').replace(/\s+/g, ' ').trim()
const mienCua = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

// Câu đưa vào máy tìm kiếm: câu hỏi cuối bỏ phần "tìm trên mạng giúp mình…"; câu ngắn/nối tiếp → ghép câu hỏi trước
export function cauTimWeb(lichSu) {
  const hoi = (lichSu || []).filter((m) => m.tu === 'user').map((m) => m.text || '').filter(Boolean)
  const cuoi = (hoi[hoi.length - 1] || '')
    .replace(/(hãy |giúp (mình|em|tôi|anh|chị) |mình |em |tôi )?(tìm|tra|search|google|cào|kiếm)( (trên|lên|vào) (mạng|web|internet|google))?( giúp| hộ| thử)?( (mình|em|tôi|anh|chị))?( về| xem)?/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return (cuoi.split(' ').length < 5 && hoi.length > 1 ? `${hoi[hoi.length - 2]} ${cuoi}` : cuoi).slice(0, 150)
}

export const urlTimDdg = (cau) => `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(cau)}&kl=vn-vi`
// Trang kết quả DuckDuckGo Lite → [{ url, ten, tom }] (bỏ vatlieunha.vn — đã tìm riêng)
export function phanTichDdg(html = '') {
  return [...html.matchAll(/<a[^>]+href="([^"]+)"[^>]*class=['"]result-link['"][^>]*>([\s\S]*?)<\/a>[\s\S]*?class=['"]result-snippet['"][^>]*>([\s\S]*?)<\/td>/g)]
    .map((m) => {
      const u = m[1].match(/uddg=([^&]+)/)
      return { url: u ? decodeURIComponent(u[1]) : m[1], ten: giaiMaHtml(m[2]), tom: giaiMaHtml(m[3]) }
    })
    .filter((x) => /^https?:\/\//.test(x.url) && !/vatlieunha\.vn|duckduckgo\.com/.test(x.url))
    .slice(0, 6)
}
// HTML trang → chữ phần nội dung chính
export function vanBanTrang(html = '') {
  return giaiMaHtml(((html.match(/<(main|article)[\s\S]*?<\/\1>/i) || html.match(/<body[\s\S]*?<\/body>/i) || [html])[0]).replace(/<(script|style|noscript|nav|header|footer|form|aside|svg|iframe)[\s\S]*?<\/\1>/gi, ' '))
}
// Kết quả + nội dung trang đầu → khối chữ cho Maika ("- Tiêu đề (miền): tóm tắt\n  Nội dung trang: …")
export function khoiInternet(kq, noiDung = []) {
  return kq.map((x, i) => `- ${x.ten} (${mienCua(x.url)}): ${x.tom}${noiDung[i] ? `\n  Nội dung trang: ${String(noiDung[i]).slice(0, 1500)}` : ''}`).join('\n')
}
// Tên miền nguồn trong khối kết quả internet
export const mienNguon = (khoi = '') => [...new Set([...khoi.matchAll(/^- .*?\(([a-z0-9.-]+\.[a-z]{2,})\):/gim)].map((m) => m[1]))]

// Dấu "dùng kiến thức chung" + dấu trích dẫn của công cụ tìm web (【1†L10-L20】) → ẩn khỏi câu trả lời
export const DANH_DAU_KTC = '[[KIEN_THUC_CHUNG]]'
// Link ngoài kênh Vật Liệu Nhà (model hay dán link trang tìm được) → chỉ giữ tên miền
const locLink = (text) =>
  text.replace(/https?:\/\/[^\s)\]>"']+/gi, (url) => {
    if (LINK_HOP_LE.test(url)) return url
    try {
      return new URL(url).hostname.replace(/^www\./, '')
    } catch {
      return ''
    }
  })
export function tachDanhDau(text = '') {
  const kienThucChung = text.includes(DANH_DAU_KTC)
  return { text: locLink(text.split(DANH_DAU_KTC).join('').replace(/【[^】]*】/g, '')).replace(/\n{3,}/g, '\n\n').trim(), kienThucChung }
}
