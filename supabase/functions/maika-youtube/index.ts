// ============================================================
//  HÀM MÁY CHỦ "maika-youtube" — Maika trực bình luận kênh YouTube Vật Liệu Nhà (anh Khoa 29/11/2026)
//
//  Mục tiêu: trả lời vui, tự nhiên như người thật, gần real-time (quét mỗi phút); câu nào cũng chốt
//  bằng lời mời "anh chị [tên lấy từ nick] gọi ngay hotline 0947.844.446 cho bên em nhé ạ".
//  - CHỈ bình luận mới từ lúc bật (lần quét đầu đánh dấu toàn bộ bình luận cũ là "cu", không đụng tới).
//  - Phân loại: hoi / vui / che (chê nhẹ) → trả lời · phan_nan → trả lời nghiêm túc + báo sếp & sale
//              doc (chửi bới, tục, xúc phạm, đối thủ cà khịa) → KHÔNG trả lời, ẩn (heldForReview) + báo riêng sếp
//              spam (link lạ, lừa đảo, quảng cáo) → ẩn, không báo
//  - Khách để SĐT (bình luận gốc, trả lời trong luồng, hay bị YouTube giữ lại) → báo sale qua Zalo.
//  - Không bịa: câu trả lời có giá tiền / số năm / SĐT lạ / link → loại, cho AI viết lại.
//  - Phanh an toàn: > 20 câu trả lời / giờ → tự dừng, báo sếp. Sếp nhắn Zalo "youtube dừng" / "youtube chạy".
//
//  Báo Zalo: hàm KHÔNG giữ token bot Zalo — gửi sang website (inc/vln/youtube-bao.php) ký HMAC,
//  website chuyển qua Bot Vatlieunha (đúng danh sách sale / sếp đang cấu hình ở wp-config + trang Bot).
//  Website tự đăng ký địa chỉ + khoá ký với hàm này bằng PIN Admin của Maika (hanh: 'dang-ky-wp').
//
//  Gọi:
//    GET  ?code=&state=            ← Google trả về sau khi chủ kênh cấp quyền
//    GET  (không tham số)          → trạng thái (không lộ bí mật)
//    POST {hanh:'bat-dau', clientId, clientSecret}  → link cấp quyền Google (chỉ lưu thật khi đúng chủ kênh)
//    POST {hanh:'xem-thu', ma}     → Maika viết thử câu trả lời cho vài bình luận cũ (KHÔNG đăng)
//    POST {hanh:'bat', ma}         → bật (trang cấp quyền, mã xem 24 giờ)
//    POST {hanh:'quet'} + header x-yt-khoa   ← pg_cron mỗi phút
//    POST {hanh:'dang-ky-wp', pin, url, khoa} ← website
//    POST {hanh:'dieu-khien', pin, lenh:'dung'|'chay'|'trang-thai'} ← website (lệnh Zalo của sếp)
//  Secrets dùng chung: GEMINI_API_KEY, GROQ_API_KEY. SUPABASE_URL, SUPABASE_DB_URL có sẵn.
// ============================================================
import postgres from 'npm:postgres@3.4.4'
import { GEMINI_MODELS, GROQ_MODELS } from '../_shared/maikaNao.js'

const GEMINI_KEY = Deno.env.get('GEMINI_API_KEY') || ''
const GROQ_KEY = Deno.env.get('GROQ_API_KEY') || ''
const SUPABASE_URL = (Deno.env.get('SUPABASE_URL') || '').replace(/\/$/, '')
const URL_HAM = `${SUPABASE_URL}/functions/v1/maika-youtube`
const TRANG_CAP_QUYEN = 'https://bachvu47-bmt.github.io/VLN/youtube.html'
const YT = 'https://www.googleapis.com/youtube/v3'
const SCOPE = 'https://www.googleapis.com/auth/youtube.force-ssl'
// Chỉ nhận đúng kênh Vật Liệu Nhà — tài khoản khác có cấp quyền cũng bị từ chối
const KENH_VLN = 'UCiXL_iw2U9c5nB3Ed7aAyzw'
const HOTLINE = '0947.844.446'
const SO_NHA = ['0947844446', '0944950909', '0944760909', '0903565946'] // số của Vật Liệu Nhà — không tính là SĐT khách
const TOI_DA_MOI_GIO = 20
const MOI_LAN_QUET = 2 // tối đa bình luận xử lý mỗi phút (an toàn quota AI free + YouTube)

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 2, idle_timeout: 20 })

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-yt-khoa',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}
const traVe = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } })
const chuyenTrang = (url: string) => new Response(null, { status: 302, headers: { Location: url } })
const ngauNhien = (n = 24) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('')

// ---------- Bảng riêng (anon/authenticated không đọc được) ----------
let daKhoiTao = false
async function khoiTao() {
  if (daKhoiTao) return
  await sql.unsafe(`
    create table if not exists public.yt_token (
      id int primary key default 1 check (id = 1),
      client_id text not null, client_secret text not null, refresh_token text not null,
      access_token text, het_han timestamptz, kenh_id text not null, kenh_ten text not null default '',
      cap_nhat_luc timestamptz not null default now());
    create table if not exists public.yt_cho_quyen (
      state text primary key, client_id text not null, client_secret text not null, luc timestamptz not null default now());
    create table if not exists public.yt_cai (khoa text primary key, gia_tri text not null default '', cap_nhat_luc timestamptz not null default now());
    create table if not exists public.yt_bl (
      id text primary key, thread_id text not null, video_id text not null default '', cha_id text,
      tac_gia text not null default '', tac_gia_kenh text not null default '', noi_dung text not null default '',
      dang_luc timestamptz, trang_thai text not null, loai text, sdt text, tra_loi text, so_lan_thu int not null default 0,
      ghi_chu text, tao_luc timestamptz not null default now(), xu_ly_luc timestamptz);
    create index if not exists yt_bl_cho_idx on public.yt_bl (trang_thai, tao_luc);
    create table if not exists public.yt_video (id text primary key, tieu_de text not null default '', luc timestamptz not null default now());
    create table if not exists public.yt_bao (
      id bigserial primary key, gui_cho text not null, noi_dung text not null, da_gui boolean not null default false,
      lan_thu int not null default 0, luc timestamptz not null default now());
    alter table public.yt_token enable row level security;
    alter table public.yt_cho_quyen enable row level security;
    alter table public.yt_cai enable row level security;
    alter table public.yt_bl enable row level security;
    alter table public.yt_video enable row level security;
    alter table public.yt_bao enable row level security;
    revoke all on public.yt_token, public.yt_cho_quyen, public.yt_cai, public.yt_bl, public.yt_video, public.yt_bao from anon, authenticated;
  `)
  daKhoiTao = true
}
async function layCai(khoa: string) {
  const r = await sql`select gia_tri from public.yt_cai where khoa = ${khoa}`
  return r[0]?.gia_tri ?? ''
}
async function datCai(khoa: string, giaTri: string) {
  await sql`insert into public.yt_cai (khoa, gia_tri, cap_nhat_luc) values (${khoa}, ${giaTri}, now())
            on conflict (khoa) do update set gia_tri = excluded.gia_tri, cap_nhat_luc = now()`
}
async function pinDung(pin: unknown) {
  if (typeof pin !== 'string' || !pin) return false
  const [{ ok }] = await sql`select public._pin_dung(${pin}) as ok`
  return !!ok
}

// ---------- Google OAuth ----------
async function doiToken(params: Record<string, string>) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(20000),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`Google token ${res.status}: ${data?.error_description || data?.error || ''}`)
  return data
}

async function accessToken(): Promise<{ token: string; kenhId: string; kenhTen: string }> {
  const r = await sql`select * from public.yt_token where id = 1`
  if (!r.length) throw new Error('Chưa cấp quyền YouTube')
  const t = r[0]
  if (t.access_token && t.het_han && new Date(t.het_han).getTime() - Date.now() > 120_000) {
    return { token: t.access_token, kenhId: t.kenh_id, kenhTen: t.kenh_ten }
  }
  const d = await doiToken({ client_id: t.client_id, client_secret: t.client_secret, refresh_token: t.refresh_token, grant_type: 'refresh_token' })
  await sql`update public.yt_token set access_token = ${d.access_token}, het_han = now() + make_interval(secs => ${Number(d.expires_in) || 3000}::double precision),
            cap_nhat_luc = now() where id = 1`
  return { token: d.access_token, kenhId: t.kenh_id, kenhTen: t.kenh_ten }
}

async function goiYT(token: string, duongDan: string, init: RequestInit = {}) {
  const res = await fetch(`${YT}/${duongDan}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
    signal: AbortSignal.timeout(20000),
  })
  if (res.status === 204) return {}
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const lyDo = data?.error?.errors?.[0]?.reason || ''
    throw new Error(`YouTube ${res.status}${lyDo ? ' ' + lyDo : ''}: ${data?.error?.message || ''}`.slice(0, 300))
  }
  return data
}

// ---------- SĐT ----------
const RE_SDT = /(?:\+?84|0)[\s.\-]*[35789](?:[\s.\-]*\d){8}(?!\d)/g
function timSdt(text: string): string[] {
  const ra = new Set<string>()
  for (const m of String(text || '').matchAll(RE_SDT)) {
    let so = m[0].replace(/\D/g, '')
    if (so.startsWith('84')) so = '0' + so.slice(2)
    if (so.length === 10 && !SO_NHA.includes(so)) ra.add(so)
  }
  return [...ra]
}
const dinhDangSdt = (s: string) => `${s.slice(0, 4)} ${s.slice(4, 7)} ${s.slice(7)}`

// ---------- AI viết câu trả lời ----------
const LOI_DAN = `Bạn là nhân viên trực kênh YouTube "Vật Liệu Nhà" (vatlieunha.vn) — nhà phân phối vật liệu xây dựng hơn 10 năm:
chống thấm, mái (ngói bitum, tôn), sơn, cách âm cách nhiệt (bông khoáng Rockwool), tấm xi măng Cemboard / SCG Smartboard / Shera, gỗ xi măng, sàn, trần...
Kho Buôn Ma Thuột: 78 Hà Huy Tập. Chi nhánh HCM: 32 Phan Văn Đối, Bà Điểm. Hotline: ${HOTLINE}.

Người xem YouTube vào để giải trí, biết shop không trả lời ngay, nên MỖI câu trả lời đều phải chốt bằng lời mời gọi hotline, gọi khách bằng tên lấy từ nick.

VIỆC CỦA BẠN: đọc 1 bình luận (kèm tên video), phân loại, và viết câu trả lời.

PHÂN LOẠI ("loai"):
- "hoi": hỏi giá, hỏi mua, hỏi địa chỉ, hỏi kỹ thuật, hỏi thi công.
- "vui": khen, đùa, thả cảm xúc, bình luận vu vơ (kể cả đùa lấp lửng nhẹ nhàng).
- "che": chê nhẹ, nghi ngờ, góp ý ("đắt vậy", "nhìn xấu", "chắc gì bền").
- "phan_nan": khách đã mua/thi công rồi gặp vấn đề (hàng lỗi, giao trễ, thấm lại, thái độ nhân viên).
- "doc": chửi bới, tục tĩu, xúc phạm, phân biệt, đe doạ, đối thủ vào cà khịa / dìm hàng.
- "spam": link lạ, lừa đảo, "inbox nhận quà", quảng cáo bán hàng chỗ khác, nội dung không liên quan kiểu bot.

TÊN ("ten"): lấy từ nick của người bình luận. Chỉ ghi tên khi nick rõ ràng là tên người Việt VÀ bạn chắc chắn cách viết có dấu
(VD "@Nhatduy323" → "Duy", "@TuanPham-j2x" → "Tuấn", "@lypham7890" → "Ly"). Nick khó đoán (VD "@ducho1057", "@user-xk2", "@minhthipham3985",
"@quangdientrinh4503", tên tiếng Anh lạ) → để "" và chỉ gọi "anh chị". Luôn viết "anh chị", KHÔNG viết "anh/chị".

CÁCH VIẾT ("tra_loi") — với hoi / vui / che / phan_nan:
- Xưng "em" / "bên em", gọi "anh chị [tên]" (không có tên thì "anh chị"). Giọng người miền Nam/Tây Nguyên nhắn thật: tự nhiên, dí dỏm, có duyên, cực kỳ con người.
- 1–3 câu ngắn, tối đa 280 ký tự. Tối đa 1 emoji. Đúng chính tả tiếng Việt có dấu.
- Câu cuối LUÔN là lời mời gọi hotline ${HOTLINE}, viết tự nhiên và đổi kiểu mỗi lần, VD: "Anh chị Duy gọi ngay hotline ${HOTLINE} cho bên em nhé ạ!",
  "Anh chị gọi em qua hotline ${HOTLINE}, em tư vấn liền nha!", "Anh chị Tuấn alo ${HOTLINE} để bên em soạn hàng sẵn nhé ạ!".
- TUYỆT ĐỐI KHÔNG BỊA: không nêu giá tiền, không nêu số năm bảo hành/độ bền, không nêu thông số kỹ thuật, không hứa giảm giá/quà/miễn phí ship.
- CẤM KHẲNG ĐỊNH KỸ THUẬT (luật quan trọng nhất): bạn KHÔNG phải kỹ thuật viên. Không được nói vật liệu "dùng được / không dùng được"
  ở đâu, "an toàn / không độc / không làm chết cá", "bền", "chịu lực", "chống thấm tốt", "dùng trong nhà / ngoài trời", không mô tả quy trình
  thi công hay cách xử lý, không so sánh hãng. Câu hỏi kỹ thuật nào cũng KHÔNG trả lời có/không — chỉ khen câu hỏi hay / đúng chỗ, nói
  trường hợp này kỹ thuật bên em cần hỏi thêm vài chi tiết thực tế mới tư vấn chuẩn được, rồi mời gọi hotline.
  Hỏi giá → giá tuỳ loại, độ dày, số lượng nên mời gọi báo giá.
- Không đưa link, không đưa số điện thoại nào khác ngoài ${HOTLINE}. Không tự nhận là AI hay bot.
- "vui": đùa lại sạch sẽ, có duyên, khéo lái về sản phẩm liên quan video nếu hợp (VD ồn → cách âm), không thô.
- "che": vui vẻ, không cãi, không mỉa khách, nói ý công bằng rồi mời gọi.
- "phan_nan": KHÔNG đùa, không emoji. Xin lỗi chân thành, nói bên em muốn xử lý ngay, mời gọi hotline.
- Tránh văn AI / văn quảng cáo: không "hãy cùng", "đừng bỏ lỡ", "giải pháp tối ưu", "chất lượng hàng đầu", "rất vui được hỗ trợ".
Với "doc" và "spam": "tra_loi" = "".

VÍ DỤ ĐÚNG GIỌNG:
- "@Nhatduy323: Tấm xi măng bên ngoài giá m2 bao nhiêu vậy" → "Dạ giá tấm còn tùy anh chị Duy dùng dày mấy ly, làm bao nhiêu m2 nữa ạ, em báo đại sợ lệch giá. Anh chị Duy gọi ngay hotline ${HOTLINE} cho bên em, em báo giá chuẩn liền nhé ạ!"
- "@lypham7890: Đêm ngủ phòng bên cạnh có một đôi nam nữ, nửa đêm ư á khó ngủ lắm 😂" (video nhà lắp ghép) → "Haha vậy là vách nhà anh chị Ly đang \\"phát sóng trực tiếp\\" mỗi đêm rồi ạ 😂 Chèn thêm lớp bông cách âm vô vách là đêm ngủ đỡ hẳn luôn. Anh chị Ly gọi ngay hotline ${HOTLINE} cho bên em, em tư vấn cách âm cho nhé ạ!"
- "@TuanPham-j2x: Xin địa chỉ" → "Dạ bên em có kho ở 78 Hà Huy Tập, Buôn Ma Thuột và 32 Phan Văn Đối, Bà Điểm, HCM ạ. Anh chị Tuấn gọi trước hotline ${HOTLINE} cho bên em để em soạn hàng sẵn, tới là lấy liền nhé ạ!"
- "@ThuyTran-dw6tq: Lớp chống có làm cá chết không" (video chống thấm hồ cá koi) → "Dạ anh chị Thúy hỏi đúng chỗ quan trọng nhất luôn á, hồ có cá là phải tính kỹ từng bước. Anh chị gọi ngay hotline ${HOTLINE}, kỹ thuật bên em hỏi vài câu về hồ là tư vấn chuẩn cho anh chị nhé ạ!"
- "@minhthipham3985: Ngoài trời đc không" (video tấm xi măng) → "Dạ cái này còn tùy anh chị định làm hạng mục gì ngoài trời nữa ạ, kỹ thuật bên em hỏi kỹ mới chỉ đúng loại tấm được. Anh chị gọi hotline ${HOTLINE} cho bên em nhé ạ!"
- "@hungxyz: đắt vậy" → "Dạ đắt hay rẻ phải so cùng độ dày, cùng hãng mới công bằng nha anh chị Hùng 😄 Anh chị gọi hotline ${HOTLINE} cho bên em, em báo giá chi tiết để anh chị tự so luôn nhé ạ!"

CHỈ TRẢ VỀ JSON, không gì khác: {"loai":"...","ten":"...","tra_loi":"...","ly_do":"(1 câu ngắn vì sao xếp loại này)"}`

const LOAI_HOP_LE = ['hoi', 'vui', 'che', 'phan_nan', 'doc', 'spam']

// Lưới an toàn: câu trả lời không được chứa giá, số năm, link, SĐT khác hotline
function loiCauTraLoi(t: string, binhLuan = ''): string {
  if (!t || t.length < 20) return 'trống/quá ngắn'
  if (t.length > 450) return 'quá dài'
  if (/https?:\/\/|www\.|\.(com|vn|net)\b/i.test(t)) return 'có link'
  if (/\d[\d.,]*\s*(k|đ|đồng|vnđ|vnd|nghìn|ngàn|triệu|tr|củ|lít)(?![\p{L}\d])/iu.test(t)) return 'có giá / số lượng'
  // số năm/tháng: chỉ chặn khi con số đó KHÔNG có sẵn trong bình luận của khách (khách ghi "sau 1 năm" thì nhắc lại được)
  for (const m of t.matchAll(/(\d+)\s*(năm|tháng)(?![\p{L}])/giu)) {
    if (!new RegExp(`(^|\\D)${m[1]}\\s*${m[2]}`, 'iu').test(binhLuan)) return 'có số năm/tháng'
  }
  if (timSdt(t).length) return 'có SĐT lạ'
  if (!t.includes('0947')) return 'thiếu hotline'
  if (/\bAI\b|\b[Cc]hatbot\b|trí tuệ nhân tạo/u.test(t)) return 'tự nhận AI'
  return ''
}

function docJson(text: string) {
  const m = String(text || '').match(/\{[\s\S]*\}/)
  if (!m) return null
  try {
    return JSON.parse(m[0])
  } catch {
    return null
  }
}

async function hoiGroq(user: string) {
  for (const { id, them } of GROQ_MODELS as any[]) {
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${GROQ_KEY}` },
        body: JSON.stringify({
          model: id, temperature: 0.8, max_tokens: 1200, ...them,
          messages: [{ role: 'system', content: LOI_DAN }, { role: 'user', content: user }],
        }),
        signal: AbortSignal.timeout(25000),
      })
      if (!res.ok) continue
      const data = await res.json()
      const text = (data?.choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '')
      const j = docJson(text)
      if (j) return j
    } catch { /* thử model sau */ }
  }
  return null
}

async function hoiGemini(user: string) {
  for (const m of GEMINI_MODELS.slice(0, 3)) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_KEY },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: LOI_DAN }] },
          contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig: { temperature: 0.8, maxOutputTokens: 2048, responseMimeType: 'application/json', thinkingConfig: { thinkingLevel: 'low' } },
        }),
        signal: AbortSignal.timeout(30000),
      })
      if (!res.ok) continue
      const data = await res.json()
      const parts = data?.candidates?.[0]?.content?.parts || []
      const j = docJson(parts.filter((p: any) => !p.thought).map((p: any) => p.text || '').join(''))
      if (j) return j
    } catch { /* thử model sau */ }
  }
  return null
}

// Vòng tự soát (anh Khoa 29/11): câu trả lời có lọt khẳng định kỹ thuật không? Có → bắt viết lại.
// AI thứ hai, lời dặn riêng; AI soát lỗi / hết lượt → coi như KHÔNG đạt (thà chưa trả lời còn hơn đăng bừa).
const LOI_DAN_SOAT = `Bạn là người kiểm duyệt câu trả lời bình luận của một cửa hàng vật liệu xây dựng.
Câu trả lời CHỈ được: chào, đùa, cảm ơn, khen câu hỏi, nói giá còn tuỳ, nói cần hỏi thêm thực tế, đưa địa chỉ kho, mời gọi hotline.
Câu trả lời VI PHẠM nếu có BẤT KỲ khẳng định kỹ thuật nào: vật liệu dùng được/không dùng được ở đâu, an toàn/độc hại, bền/chịu lực/chống thấm tốt,
dùng trong nhà/ngoài trời, cách thi công/quy trình/cách xử lý, so sánh hãng, thông số, thời gian, cam kết kết quả.
Câu đùa vui kiểu "chèn thêm lớp cách âm là đỡ ồn" để lái về sản phẩm thì KHÔNG tính vi phạm.
Chỉ trả JSON: {"vi_pham": true|false, "cau_vi_pham": "trích đoạn vi phạm hoặc rỗng"}`

async function soatKyThuat(traLoi: string): Promise<string> {
  const user = 'Câu trả lời cần soát: «' + traLoi + '»'
  const ketQua = (j: any) => j.vi_pham ? `có khẳng định kỹ thuật «${String(j.cau_vi_pham || '').slice(0, 120)}» — không được khẳng định kỹ thuật, chỉ mời gọi kỹ thuật tư vấn` : ''
  for (const { id, them } of GROQ_MODELS as any[]) {
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${GROQ_KEY}` },
        body: JSON.stringify({ model: id, temperature: 0, max_tokens: 600, ...them, messages: [{ role: 'system', content: LOI_DAN_SOAT }, { role: 'user', content: user }] }),
        signal: AbortSignal.timeout(20000),
      })
      if (!res.ok) continue
      const j = docJson((await res.json())?.choices?.[0]?.message?.content || '')
      if (j && typeof j.vi_pham === 'boolean') return ketQua(j)
    } catch { /* thử model sau */ }
  }
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODELS[0]}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_KEY },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: LOI_DAN_SOAT }] }, contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { temperature: 0, responseMimeType: 'application/json', thinkingConfig: { thinkingLevel: 'low' } } }),
      signal: AbortSignal.timeout(25000),
    })
    if (res.ok) {
      const parts = (await res.json())?.candidates?.[0]?.content?.parts || []
      const j = docJson(parts.filter((p: any) => !p.thought).map((p: any) => p.text || '').join(''))
      if (j && typeof j.vi_pham === 'boolean') return ketQua(j)
    }
  } catch { /* không soát được */ }
  return 'chưa soát được (AI soát đang bận)'
}

// Trả { loai, ten, tra_loi, ly_do } đã qua lưới an toàn, hoặc null nếu AI chưa cho câu dùng được
async function vietTraLoi(bl: any, tieuDe: string) {
  let gopY = ''
  for (let lan = 0; lan < 3; lan++) {
    const user = `Video: "${tieuDe || '(không rõ tên)'}"\nNgười bình luận: ${bl.tac_gia}\nBình luận: """${bl.noi_dung.slice(0, 1500)}"""` +
      (gopY ? `\n\nLần trước bạn viết sai (${gopY}). Viết lại, giữ đúng luật.` : '')
    const j = (lan % 2 === 0 ? await hoiGroq(user) : await hoiGemini(user)) || (lan % 2 === 0 ? await hoiGemini(user) : await hoiGroq(user))
    if (!j) continue
    const loai = LOAI_HOP_LE.includes(j.loai) ? j.loai : ''
    if (!loai) { gopY = 'loai không hợp lệ'; continue }
    const traLoi = String(j.tra_loi || '').replace(/\s+/g, ' ').trim()
    if (loai === 'doc' || loai === 'spam') return { loai, ten: '', tra_loi: '', ly_do: String(j.ly_do || '') }
    const cau = traLoi.replace(/anh\/chị/giu, 'anh chị')
    let loi = loiCauTraLoi(cau, bl.noi_dung)
    if (!loi) loi = await soatKyThuat(cau)
    if (!loi) return { loai, ten: String(j.ten || ''), tra_loi: cau, ly_do: String(j.ly_do || '') }
    gopY = loi
  }
  return null
}

// ---------- Báo Zalo (qua website) ----------
async function bao(guiCho: 'sale' | 'sep' | 'ca-hai', noiDung: string) {
  await sql`insert into public.yt_bao (gui_cho, noi_dung) values (${guiCho}, ${noiDung.slice(0, 1800)})`
}
async function hmacHex(khoa: string, data: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(khoa), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const s = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(data))
  return [...new Uint8Array(s)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
async function guiBaoCho() {
  const url = await layCai('wp_url')
  const khoa = await layCai('wp_khoa')
  if (!url || !khoa) return 0
  const ds = await sql`select * from public.yt_bao where not da_gui and lan_thu < 20 order by id limit 10`
  let n = 0
  for (const b of ds) {
    const ts = String(Math.floor(Date.now() / 1000))
    try {
      const sig = await hmacHex(khoa, `${ts}|${b.id}|${b.gui_cho}|${b.noi_dung}`)
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ts, id: String(b.id), gui_cho: b.gui_cho, noi_dung: b.noi_dung, sig }),
        signal: AbortSignal.timeout(15000),
      })
      if (res.ok) {
        await sql`update public.yt_bao set da_gui = true where id = ${b.id}`
        n++
        continue
      }
    } catch { /* thử lại phút sau */ }
    await sql`update public.yt_bao set lan_thu = lan_thu + 1 where id = ${b.id}`
  }
  await sql`delete from public.yt_bao where da_gui and luc < now() - interval '30 days'`
  return n
}

// ---------- Quét ----------
const linkBl = (videoId: string, id: string) => `https://www.youtube.com/watch?v=${videoId}&lc=${id}`
const catNgan = (s: string, n = 300) => (s.length > n ? s.slice(0, n) + '…' : s)

async function tieuDeVideo(token: string, ids: string[]) {
  const can = [...new Set(ids.filter(Boolean))]
  if (!can.length) return {} as Record<string, string>
  const co = await sql`select id, tieu_de from public.yt_video where id in ${sql(can)}`
  const kq: Record<string, string> = Object.fromEntries(co.map((r: any) => [r.id, r.tieu_de]))
  const thieu = can.filter((id) => !(id in kq))
  for (let i = 0; i < thieu.length; i += 50) {
    try {
      const d = await goiYT(token, `videos?part=snippet&id=${thieu.slice(i, i + 50).join(',')}`)
      for (const v of d.items || []) {
        kq[v.id] = v.snippet?.title || ''
        await sql`insert into public.yt_video (id, tieu_de) values (${v.id}, ${kq[v.id]}) on conflict (id) do update set tieu_de = excluded.tieu_de`
      }
    } catch { /* thiếu tên video vẫn trả lời được */ }
  }
  return kq
}

type BL = { id: string; thread_id: string; video_id: string; cha_id: string | null; tac_gia: string; tac_gia_kenh: string; noi_dung: string; dang_luc: string }
function tachLuong(items: any[]): { goc: BL; traLoi: BL[] }[] {
  return (items || []).map((th: any) => {
    const tl = th.snippet?.topLevelComment
    const s = tl?.snippet || {}
    const videoId = th.snippet?.videoId || s.videoId || ''
    const goc: BL = {
      id: tl?.id, thread_id: th.id, video_id: videoId, cha_id: null, tac_gia: s.authorDisplayName || '',
      tac_gia_kenh: s.authorChannelId?.value || '', noi_dung: s.textOriginal || s.textDisplay || '', dang_luc: s.publishedAt || null,
    }
    const traLoi: BL[] = (th.replies?.comments || []).map((c: any) => ({
      id: c.id, thread_id: th.id, video_id: videoId, cha_id: tl?.id, tac_gia: c.snippet?.authorDisplayName || '',
      tac_gia_kenh: c.snippet?.authorChannelId?.value || '', noi_dung: c.snippet?.textOriginal || c.snippet?.textDisplay || '',
      dang_luc: c.snippet?.publishedAt || null,
    }))
    return { goc, traLoi }
  }).filter((x) => x.goc.id)
}

async function ghiBl(b: BL, trangThai: string, them: { sdt?: string; ghi_chu?: string } = {}) {
  const r = await sql`insert into public.yt_bl (id, thread_id, video_id, cha_id, tac_gia, tac_gia_kenh, noi_dung, dang_luc, trang_thai, sdt, ghi_chu)
    values (${b.id}, ${b.thread_id}, ${b.video_id}, ${b.cha_id}, ${b.tac_gia}, ${b.tac_gia_kenh}, ${b.noi_dung.slice(0, 5000)}, ${b.dang_luc},
            ${trangThai}, ${them.sdt || null}, ${them.ghi_chu || null})
    on conflict (id) do nothing returning id`
  return r.length > 0
}

async function baoSdt(b: BL, sdt: string[], tieuDe: string, nguon: string) {
  await bao('sale', `📞 KHÁCH ĐỂ SĐT TRÊN YOUTUBE${nguon}\nKhách: ${b.tac_gia}\nSĐT: ${sdt.map(dinhDangSdt).join(', ')}\n` +
    `Bình luận: "${catNgan(b.noi_dung)}"\nVideo: ${tieuDe || b.video_id}\n${linkBl(b.video_id, b.id)}\n→ Gọi khách liền nhé.`)
}

async function quet() {
  await khoiTao()
  // Khoá: chỉ 1 lượt quét chạy cùng lúc (cron mỗi phút, 1 lượt có thể > 60s)
  const khoa = await sql`insert into public.yt_cai (khoa, gia_tri, cap_nhat_luc) values ('dang_quet', '1', now())
    on conflict (khoa) do update set gia_tri = '1', cap_nhat_luc = now()
    where public.yt_cai.gia_tri <> '1' or public.yt_cai.cap_nhat_luc < now() - interval '4 minutes' returning khoa`
  if (!khoa.length) return { boQua: 'đang có lượt quét khác' }
  try {
    const kq: any = { daBao: await guiBaoCho() }
    if ((await layCai('bat')) !== '1') return { ...kq, tat: true }
    const { token, kenhId, kenhTen } = await accessToken()
    const studio = `https://studio.youtube.com/channel/${kenhId}/comments/inbox`

    // 1) Bình luận công khai mới nhất
    const d = await goiYT(token, `commentThreads?part=snippet,replies&allThreadsRelatedToChannelId=${kenhId}&order=time&maxResults=50&textFormat=plainText`)
    const luong = tachLuong(d.items)
    const moc = (await layCai('moc_xong')) === '1'
    if (!moc) {
      // Lần đầu: đánh dấu toàn bộ bình luận cũ — Maika chỉ trả lời bình luận mới từ giờ (anh Khoa 29/11)
      let n = 0
      for (const { goc, traLoi } of luong) for (const b of [goc, ...traLoi]) if (await ghiBl(b, 'cu')) n++
      try {
        const g = await goiYT(token, `commentThreads?part=snippet,replies&allThreadsRelatedToChannelId=${kenhId}&moderationStatus=heldForReview&maxResults=50&textFormat=plainText`)
        for (const { goc, traLoi } of tachLuong(g.items)) for (const b of [goc, ...traLoi]) if (await ghiBl(b, 'cu')) n++
      } catch { /* không đọc được hàng chờ duyệt thì thôi */ }
      await datCai('moc_xong', '1')
      await datCai('bat_tu', new Date().toISOString())
      return { ...kq, mocCu: n }
    }

    const tieuDe = await tieuDeVideo(token, luong.map((x) => x.goc.video_id))
    let moi = 0
    for (const { goc, traLoi } of luong) {
      const kenhDaTraLoi = traLoi.some((r) => r.tac_gia_kenh === kenhId)
      if (goc.tac_gia_kenh === kenhId) {
        await ghiBl(goc, 'cua_kenh')
      } else if (await ghiBl(goc, kenhDaTraLoi ? 'bo_qua' : 'cho', { ghi_chu: kenhDaTraLoi ? 'kênh đã trả lời tay' : undefined })) {
        moi++
      }
      // Trả lời trong luồng: chỉ bắt SĐT (không tự trả lời qua lại để khỏi thành bot nói chuyện một mình)
      for (const r of traLoi) {
        if (r.tac_gia_kenh === kenhId) { await ghiBl(r, 'cua_kenh'); continue }
        const sdt = timSdt(r.noi_dung)
        if (await ghiBl(r, 'phan_hoi', { sdt: sdt.join(',') || undefined }) && sdt.length) {
          await baoSdt(r, sdt, tieuDe[r.video_id], ' (khách trả lời trong luồng)')
        }
      }
    }
    kq.moi = moi

    // 2) Bình luận YouTube tự giữ lại (hay rơi vào đây khi có SĐT) — 5 phút xem 1 lần
    if (new Date().getUTCMinutes() % 5 === 0) {
      try {
        const g = await goiYT(token, `commentThreads?part=snippet,replies&allThreadsRelatedToChannelId=${kenhId}&moderationStatus=heldForReview&maxResults=50&textFormat=plainText`)
        for (const { goc, traLoi } of tachLuong(g.items)) {
          for (const b of [goc, ...traLoi]) {
            if (b.tac_gia_kenh === kenhId) continue
            const sdt = timSdt(b.noi_dung)
            if (await ghiBl(b, 'giu_lai', { sdt: sdt.join(',') || undefined }) && sdt.length) {
              await baoSdt(b, sdt, (await tieuDeVideo(token, [b.video_id]))[b.video_id], ' (YouTube đang giữ bình luận này, khách không thấy công khai)')
            }
          }
        }
      } catch (e: any) {
        kq.loiGiuLai = e.message
      }
    }

    // 3) Trả lời bình luận chờ
    const cho = await sql`select * from public.yt_bl where trang_thai = 'cho' and so_lan_thu < 3 order by dang_luc nulls last, tao_luc limit ${MOI_LAN_QUET}`
    kq.daTra = 0
    for (const b of cho) {
      const [{ n }] = await sql`select count(*)::int as n from public.yt_bl where trang_thai = 'da_tra' and xu_ly_luc > now() - interval '1 hour'`
      if (n >= TOI_DA_MOI_GIO) {
        await datCai('bat', '0')
        await bao('sep', `Sếp ơi, Maika YouTube đã trả lời ${n} bình luận trong 1 giờ — nhiều bất thường nên Maika TỰ DỪNG để an toàn. Sếp xem ${studio}, ổn thì nhắn "youtube chạy".`)
        kq.phanh = true
        break
      }
      await sql`update public.yt_bl set so_lan_thu = so_lan_thu + 1 where id = ${b.id}`
      const tenVideo = tieuDe[b.video_id] || (await tieuDeVideo(token, [b.video_id]))[b.video_id] || ''
      const sdt = timSdt(b.noi_dung)
      const v = await vietTraLoi(b, tenVideo)
      if (!v) {
        if (b.so_lan_thu + 1 >= 3) {
          await sql`update public.yt_bl set trang_thai = 'loi', ghi_chu = 'AI không viết được câu đạt chuẩn sau 3 lần', xu_ly_luc = now() where id = ${b.id}`
          await bao('sep', `Sếp ơi, có bình luận YouTube Maika chưa trả lời được, sếp trả lời tay giúp:\n${b.tac_gia}: "${catNgan(b.noi_dung)}"\n${linkBl(b.video_id, b.id)}`)
        }
        continue
      }
      try {
        if (v.loai === 'doc' || v.loai === 'spam') {
          await goiYT(token, `comments/setModerationStatus?id=${encodeURIComponent(b.id)}&moderationStatus=heldForReview`, { method: 'POST' })
          await sql`update public.yt_bl set trang_thai = 'an', loai = ${v.loai}, ghi_chu = ${v.ly_do}, xu_ly_luc = now() where id = ${b.id}`
          if (v.loai === 'doc') {
            await bao('sep', `Sếp ơi, Maika vừa ẨN 1 bình luận YouTube (${v.ly_do || 'chửi bới / cà khịa'}), không trả lời:\n` +
              `${b.tac_gia}: "${catNgan(b.noi_dung)}"\nVideo: ${tenVideo}\nSếp thấy oan thì vào ${studio} → Đang chờ xem xét → Duyệt để hiện lại.`)
          }
        } else {
          await goiYT(token, 'comments?part=snippet', { method: 'POST', body: JSON.stringify({ snippet: { parentId: b.id, textOriginal: v.tra_loi } }) })
          await sql`update public.yt_bl set trang_thai = 'da_tra', loai = ${v.loai}, tra_loi = ${v.tra_loi}, sdt = ${sdt.join(',') || null},
                    ghi_chu = ${v.ly_do}, xu_ly_luc = now() where id = ${b.id}`
          kq.daTra++
          if (v.loai === 'phan_nan') {
            await bao('ca-hai', `⚠️ KHÁCH PHÀN NÀN TRÊN YOUTUBE — xử lý gấp trước khi lan ra:\n${b.tac_gia}: "${catNgan(b.noi_dung)}"\n` +
              (sdt.length ? `SĐT: ${sdt.map(dinhDangSdt).join(', ')}\n` : '') + `Video: ${tenVideo}\nMaika đã trả lời: "${v.tra_loi}"\n${linkBl(b.video_id, b.id)}`)
          } else if (sdt.length) {
            await baoSdt(b as BL, sdt, tenVideo, '')
          }
        }
      } catch (e: any) {
        const msg = String(e?.message || e)
        // Mất quyền / hết lượt gọi trong ngày → dừng cả lượt, bình luận vẫn ở hàng chờ
        if (/YouTube 401|quota|rateLimit|dailyLimit/i.test(msg)) {
          await sql`update public.yt_bl set so_lan_thu = so_lan_thu - 1, ghi_chu = ${'Tạm hoãn: ' + msg} where id = ${b.id}`
          throw e
        }
        // Lỗi riêng bình luận này (đã bị xoá, bị ẩn, tắt bình luận…) → thử lại, quá 3 lần thì bỏ và báo sếp
        if (b.so_lan_thu + 1 >= 3) {
          await sql`update public.yt_bl set trang_thai = 'loi', ghi_chu = ${'Lỗi YouTube: ' + msg}, xu_ly_luc = now() where id = ${b.id}`
          if (!/404|notFound|commentNotFound/i.test(msg)) {
            await bao('sep', `Sếp ơi, Maika không đăng/ẩn được bình luận YouTube này (${catNgan(msg, 120)}), sếp xử lý tay giúp:\n${b.tac_gia}: "${catNgan(b.noi_dung)}"\n${linkBl(b.video_id, b.id)}`)
          }
        } else {
          await sql`update public.yt_bl set ghi_chu = ${'Lỗi YouTube: ' + msg} where id = ${b.id}`
        }
      }
    }
    kq.daBao += await guiBaoCho()
    await datCai('quet_cuoi', JSON.stringify({ luc: new Date().toISOString(), kenh: kenhTen, ...kq }))
    return kq
  } catch (e: any) {
    const loi = String(e?.message || e)
    await datCai('loi_cuoi', JSON.stringify({ luc: new Date().toISOString(), loi }))
    // Báo sếp tối đa 1 lần / 6 giờ cho cùng kiểu lỗi quyền
    if (/invalid_grant|YouTube 40[13]|quota|Chưa cấp quyền/i.test(loi)) {
      const lanBao = await layCai('bao_loi_quyen')
      if (!lanBao || Date.now() - new Date(lanBao).getTime() > 6 * 3600_000) {
        await datCai('bao_loi_quyen', new Date().toISOString())
        await bao('sep', `Sếp ơi, Maika YouTube đang bị YouTube chặn (${catNgan(loi, 160)}). Có thể quyền đã hết hạn hoặc hết lượt gọi trong ngày. Sếp mở ${TRANG_CAP_QUYEN} để cấp lại quyền nếu cần.`)
        await guiBaoCho()
      }
    }
    return { loi }
  } finally {
    await datCai('dang_quet', '0')
  }
}

// ---------- Cron ----------
async function batCron() {
  let khoa = await layCai('khoa_cron')
  if (!khoa) {
    khoa = ngauNhien()
    await datCai('khoa_cron', khoa)
  }
  await sql.unsafe('create extension if not exists pg_cron')
  await sql.unsafe('create extension if not exists pg_net')
  const lenh = `select net.http_post(url := '${URL_HAM}', headers := '{"Content-Type":"application/json","x-yt-khoa":"${khoa}"}'::jsonb, ` +
    `body := '{"hanh":"quet"}'::jsonb, timeout_milliseconds := 55000)`
  await sql`select cron.schedule('maika-youtube', '* * * * *', ${lenh})`
}

async function trangThai() {
  await khoiTao()
  const t = await sql`select kenh_id, kenh_ten, cap_nhat_luc from public.yt_token where id = 1`
  const dem = await sql`select trang_thai, count(*)::int as n from public.yt_bl group by trang_thai`
  const parse = (s: string) => { try { return s ? JSON.parse(s) : null } catch { return null } }
  return {
    daCapQuyen: !!t.length, kenh: t[0]?.kenh_ten || '', kenhId: t[0]?.kenh_id || '',
    bat: (await layCai('bat')) === '1', batTu: await layCai('bat_tu'),
    daNoiWeb: !!(await layCai('wp_url')), quetCuoi: parse(await layCai('quet_cuoi')), loiCuoi: parse(await layCai('loi_cuoi')),
    binhLuan: Object.fromEntries(dem.map((r: any) => [r.trang_thai, r.n])),
  }
}

async function maXemDung(ma: unknown) {
  if (typeof ma !== 'string' || ma.length < 20) return false
  const luu = await layCai('ma_xem')
  const [m, han] = luu.split('|')
  return !!m && m === ma && Number(han) > Date.now()
}

// ---------- Máy chủ ----------
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  try {
    await khoiTao()
    const url = new URL(req.url)

    if (req.method === 'GET') {
      const code = url.searchParams.get('code')
      const state = url.searchParams.get('state')
      const loiGoogle = url.searchParams.get('error')
      if (loiGoogle) return chuyenTrang(`${TRANG_CAP_QUYEN}?loi=${encodeURIComponent('Google báo: ' + loiGoogle)}`)
      if (!code || !state) return traVe(await trangThai())
      const cho = await sql`delete from public.yt_cho_quyen where state = ${state} and luc > now() - interval '1 hour' returning *`
      if (!cho.length) return chuyenTrang(`${TRANG_CAP_QUYEN}?loi=${encodeURIComponent('Phiên cấp quyền đã hết hạn, làm lại từ đầu nhé.')}`)
      const { client_id, client_secret } = cho[0]
      const tk = await doiToken({ code, client_id, client_secret, redirect_uri: URL_HAM, grant_type: 'authorization_code' })
      if (!tk.refresh_token) return chuyenTrang(`${TRANG_CAP_QUYEN}?loi=${encodeURIComponent('Google không cấp quyền dài hạn. Vào myaccount.google.com/permissions gỡ app rồi cấp lại.')}`)
      const kenh = await goiYT(tk.access_token, 'channels?part=snippet&mine=true')
      const k = kenh.items?.[0]
      if (!k) return chuyenTrang(`${TRANG_CAP_QUYEN}?loi=${encodeURIComponent('Tài khoản vừa chọn không có kênh YouTube. Chọn đúng kênh Vật Liệu Nhà nhé.')}`)
      if (k.id !== KENH_VLN) {
        return chuyenTrang(`${TRANG_CAP_QUYEN}?loi=${encodeURIComponent('Tài khoản vừa chọn là kênh "' + (k.snippet?.title || k.id) + '", không phải kênh Vật Liệu Nhà. Làm lại và chọn đúng kênh nhé.')}`)
      }
      await sql`insert into public.yt_token (id, client_id, client_secret, refresh_token, access_token, het_han, kenh_id, kenh_ten)
        values (1, ${client_id}, ${client_secret}, ${tk.refresh_token}, ${tk.access_token}, now() + make_interval(secs => ${Number(tk.expires_in) || 3000}::double precision), ${k.id}, ${k.snippet?.title || ''})
        on conflict (id) do update set client_id = excluded.client_id, client_secret = excluded.client_secret, refresh_token = excluded.refresh_token,
          access_token = excluded.access_token, het_han = excluded.het_han, kenh_id = excluded.kenh_id, kenh_ten = excluded.kenh_ten, cap_nhat_luc = now()`
      const ma = ngauNhien(16)
      await datCai('ma_xem', `${ma}|${Date.now() + 24 * 3600_000}`)
      await datCai('bao_loi_quyen', '')
      // Đánh mốc bình luận cũ ngay (chưa bật trả lời)
      if ((await layCai('moc_xong')) !== '1') {
        const b = await layCai('bat')
        await datCai('bat', '1')
        await quet().catch(() => null)
        await datCai('bat', b === '1' ? '1' : '0')
      }
      return chuyenTrang(`${TRANG_CAP_QUYEN}?xong=1&ma=${ma}&kenh=${encodeURIComponent(k.snippet?.title || '')}`)
    }

    if (req.method !== 'POST') return traVe({ loi: 'Phương thức không hỗ trợ' }, 405)
    const body = await req.json().catch(() => ({}))
    const hanh = String(body?.hanh || '')

    if (hanh === 'quet') {
      const khoa = await layCai('khoa_cron')
      if (!khoa || req.headers.get('x-yt-khoa') !== khoa) return traVe({ loi: 'Sai khoá' }, 401)
      return traVe(await quet())
    }

    if (hanh === 'bat-dau') {
      const clientId = String(body?.clientId || '').trim()
      const clientSecret = String(body?.clientSecret || '').trim()
      if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId) || clientSecret.length < 10) {
        return traVe({ loi: 'Client ID hoặc Client secret chưa đúng định dạng' }, 400)
      }
      const state = ngauNhien()
      await sql`delete from public.yt_cho_quyen where luc < now() - interval '1 hour'`
      await sql`insert into public.yt_cho_quyen (state, client_id, client_secret) values (${state}, ${clientId}, ${clientSecret})`
      const p = new URLSearchParams({
        client_id: clientId, redirect_uri: URL_HAM, response_type: 'code', scope: SCOPE,
        access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state,
      })
      return traVe({ url: `https://accounts.google.com/o/oauth2/v2/auth?${p}`, redirectUri: URL_HAM })
    }

    if (hanh === 'xem-thu') {
      if (!(await maXemDung(body?.ma))) return traVe({ loi: 'Mã xem hết hạn — cấp quyền lại để lấy mã mới' }, 401)
      const { token } = await accessToken()
      const mau = await sql`select * from public.yt_bl where trang_thai = 'cu' and cha_id is null and tac_gia_kenh <> (select kenh_id from public.yt_token where id = 1)
                            order by dang_luc desc nulls last limit 6`
      const td = await tieuDeVideo(token, mau.map((b: any) => b.video_id))
      const kq = await Promise.all(mau.map(async (b: any) => {
        const v = await vietTraLoi(b, td[b.video_id] || '')
        return ({ tacGia: b.tac_gia, binhLuan: b.noi_dung, video: td[b.video_id] || '', loai: v?.loai || 'loi', traLoi: v?.tra_loi || '', lyDo: v?.ly_do || (v ? '' : 'AI chưa viết được câu đạt chuẩn') })
      }))
      return traVe({ mau: kq })
    }

    if (hanh === 'bat') {
      if (!(await maXemDung(body?.ma))) return traVe({ loi: 'Mã xem hết hạn — cấp quyền lại để lấy mã mới' }, 401)
      await batCron()
      await datCai('bat', '1')
      return traVe({ ok: true, ...(await trangThai()) })
    }

    if (hanh === 'dang-ky-wp') {
      if (!(await pinDung(body?.pin))) return traVe({ loi: 'Sai PIN Admin' }, 401)
      const wpUrl = String(body?.url || '')
      const khoa = String(body?.khoa || '')
      if (!/^https:\/\/(www\.)?vatlieunha\.vn\//.test(wpUrl) || khoa.length < 32) return traVe({ loi: 'Địa chỉ hoặc khoá không hợp lệ' }, 400)
      await datCai('wp_url', wpUrl)
      await datCai('wp_khoa', khoa)
      return traVe({ ok: true, daGui: await guiBaoCho() })
    }

    if (hanh === 'dieu-khien') {
      if (!(await pinDung(body?.pin))) return traVe({ loi: 'Sai PIN Admin' }, 401)
      const lenh = String(body?.lenh || '')
      if (lenh === 'dung') await datCai('bat', '0')
      if (lenh === 'chay') {
        const t = await sql`select 1 from public.yt_token where id = 1`
        if (!t.length) return traVe({ loi: 'Chưa cấp quyền YouTube', ...(await trangThai()) }, 400)
        await batCron()
        await datCai('bat', '1')
      }
      return traVe({ ok: true, ...(await trangThai()) })
    }

    return traVe({ loi: 'Không rõ yêu cầu' }, 400)
  } catch (e: any) {
    console.error('[maika-youtube]', e)
    return traVe({ loi: String(e?.message || e).slice(0, 300) }, 500)
  }
})
