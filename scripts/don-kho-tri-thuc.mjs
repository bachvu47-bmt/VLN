// ============================================================
//  DỌN KHO TRI THỨC — cho toàn bộ bảng tri_thuc chạy qua bộ lọc phạm vi (supabase/functions/_shared/phamViTriThuc.js)
//  MẶC ĐỊNH CHỈ BÁO CÁO, KHÔNG SỬA GÌ:
//    node scripts/don-kho-tri-thuc.mjs [tệp-báo-cáo.md]
//  Cần: VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY (.env.local hoặc biến môi trường) — key public chỉ ĐỌC.
//  Bỏ qua: đoạn 'web' (đồng bộ từ chính danh mục vatlieunha.vn) và thẻ đã xoá.
//  Báo cáo: số thẻ theo trạng thái / nhánh, số thẻ ngoài phạm vi kèm lý do, thẻ chưa rõ phạm vi, 50 ví dụ mỗi nhóm.
//  Áp dụng thật (từ chối các thẻ CHỜ DUYỆT ngoài phạm vi): chỉ làm khi chủ dự án đồng ý —
//    AP_DUNG=1 ADMIN_PIN=… node scripts/don-kho-tri-thuc.mjs
//    → gọi admin_xoa cho thẻ cho_duyet bị chặn cứng (giá, phong thuỷ, dữ liệu khách, BĐS/xã hội không có nội dung kỹ thuật).
//    Thẻ ĐÃ DUYỆT không bao giờ bị đụng tới ở đây: chỉ liệt kê để Admin tự xem.
// ============================================================
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { luatNhanh, tenNhanh } from '../supabase/functions/_shared/phamViTriThuc.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const env = existsSync(join(ROOT, '.env.local')) ? readFileSync(join(ROOT, '.env.local'), 'utf8') : ''
const docEnv = (ten) => process.env[ten] || (env.match(new RegExp(`^${ten}=(.*)$`, 'm'))?.[1] || '').trim()
const URL_KHO = docEnv('VITE_SUPABASE_URL').replace(/\/$/, '')
const KEY = docEnv('VITE_SUPABASE_ANON_KEY')
const AP_DUNG = process.env.AP_DUNG === '1'
const PIN = process.env.ADMIN_PIN || (existsSync(join(ROOT, '.admin-pin.local')) ? readFileSync(join(ROOT, '.admin-pin.local'), 'utf8').trim() : '')
const TEP = process.argv[2] || join(ROOT, 'bao-cao-don-kho.md')
if (!URL_KHO || !KEY) throw new Error('Thiếu VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY')
if (AP_DUNG && !PIN) throw new Error('AP_DUNG=1 cần ADMIN_PIN')
const hdr = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }

// 1) Đọc kho (trừ 'web' và thẻ đã xoá)
const the = []
for (let tu = 0; ; tu += 1000) {
  const r = await fetch(`${URL_KHO}/rest/v1/tri_thuc?select=id,loai,trang_thai,tieu_de,noi_dung,cau_hoi,tags,nguoi_tao&da_xoa=eq.false&loai=neq.web&order=id&offset=${tu}&limit=1000`, { headers: hdr })
  if (!r.ok) throw new Error(`Đọc kho HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`)
  const ds = await r.json()
  the.push(...ds)
  if (ds.length < 1000) break
}

// 2) Phân loại
const nguonThe = (t) => {
  const tags = Array.isArray(t.tags) ? t.tags : []
  if (tags.includes('tin-tuc')) return 'tin tức'
  if (tags.includes('kien-thuc-chung')) return 'câu hỏi chưa có dữ liệu'
  if (tags.includes('maika-tu-hoc')) return 'Maika tự học'
  if (tags.includes('nha-san-xuat') || String(t.id).startsWith('nsx:')) return 'nhà sản xuất'
  if (String(t.id).startsWith('hs:')) return 'hồ sơ sản phẩm'
  return t.loai === 'sua_sai' ? 'đính chính / đề xuất' : 'tài liệu'
}
const ketQua = the.map((t) => {
  // Thẻ câu hỏi: chấm theo câu hỏi (câu trả lời chung chung dễ "chạm" từ khoá ngành dù câu hỏi lạc đề)
  const text = t.cau_hoi && t.loai === 'sua_sai' ? t.cau_hoi : `${t.tieu_de}\n${t.noi_dung}`
  return { t, nguon: nguonThe(t), kq: luatNhanh(text) }
})

const dem = (ds, khoa) => ds.reduce((m, x) => ((m[khoa(x)] = (m[khoa(x)] || 0) + 1), m), {})
const bang = (obj) => Object.entries(obj).sort((a, b) => b[1] - a[1]).map(([k, v]) => `| ${k} | ${v} |`).join('\n')
const cam = ketQua.filter((x) => x.kq.ketLuan === 'cam')
const chuaRo = ketQua.filter((x) => x.kq.ketLuan === 'chua_ro')
const hopLe = ketQua.filter((x) => x.kq.ketLuan === 'hop_le')
const theoNhanh = {}
for (const x of hopLe) for (const n of x.kq.nhanh) theoNhanh[tenNhanh(n)] = (theoNhanh[tenNhanh(n)] || 0) + 1
const vd = (ds) =>
  ds.slice(0, 50).map((x) => `- [${x.t.trang_thai === 'da_duyet' ? 'đã duyệt' : 'chờ duyệt'} · ${x.nguon}] ${String(x.t.tieu_de || x.t.cau_hoi || '').replace(/\s+/g, ' ').slice(0, 110)} — _${x.kq.lyDo.slice(0, 120)}_`).join('\n')

const baoCao = `# Báo cáo dọn kho tri thức Maika — ${new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}

Chế độ: **${AP_DUNG ? 'ÁP DỤNG (đã từ chối thẻ chờ duyệt ngoài phạm vi)' : 'CHỈ BÁO CÁO — chưa sửa gì'}** · Bỏ qua đoạn 'web' đồng bộ từ vatlieunha.vn.

## Tổng quan (${the.length} thẻ)
| Kết luận | Số thẻ |
|---|---|
| Đúng phạm vi | ${hopLe.length} |
| Ngoài phạm vi (cấm học) | ${cam.length} |
| Chưa rõ phạm vi (không chạm nhánh kỹ thuật nào) | ${chuaRo.length} |

## Ngoài phạm vi theo lý do
| Lý do | Số thẻ |
|---|---|
${bang(dem(cam, (x) => x.kq.cam.map((c) => c.ma).join(' + ')))}

## Ngoài phạm vi theo nguồn thẻ
| Nguồn | Số thẻ |
|---|---|
${bang(dem(cam, (x) => x.nguon + (x.t.trang_thai === 'da_duyet' ? ' (đã duyệt)' : ' (chờ duyệt)')))}

## Thẻ đúng phạm vi theo nhánh (1 thẻ có thể thuộc nhiều nhánh)
| Nhánh | Số thẻ |
|---|---|
${bang(theoNhanh)}

## Ví dụ thẻ ngoài phạm vi (tối đa 50)
${vd(cam) || '(không có)'}

## Ví dụ thẻ chưa rõ phạm vi (tối đa 50) — Admin xem tay
${vd(chuaRo) || '(không có)'}
`
writeFileSync(TEP, baoCao)
console.log(`✓ ${the.length} thẻ · đúng phạm vi ${hopLe.length} · ngoài phạm vi ${cam.length} · chưa rõ ${chuaRo.length} → ${TEP}`)

// 3) Áp dụng (chỉ khi được phép): từ chối thẻ CHỜ DUYỆT ngoài phạm vi. Không đụng thẻ đã duyệt.
if (AP_DUNG) {
  const ids = cam.filter((x) => x.t.trang_thai === 'cho_duyet').map((x) => x.t.id)
  for (let i = 0; i < ids.length; i += 300) {
    const r = await fetch(`${URL_KHO}/rest/v1/rpc/admin_xoa`, { method: 'POST', headers: hdr, body: JSON.stringify({ p_pin: PIN, p_ids: ids.slice(i, i + 300) }) })
    if (!r.ok) throw new Error(`admin_xoa HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`)
  }
  console.log(`✓ Đã từ chối ${ids.length} thẻ chờ duyệt ngoài phạm vi`)
}
