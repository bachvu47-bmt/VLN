// ============================================================
//  PHẠM VI CỦA 1 THẺ CHỜ DUYỆT (màn Duyệt) — dùng bộ lọc chung supabase/functions/_shared/phamViTriThuc.js
//  Thẻ câu hỏi (đính chính / "câu hỏi chưa có dữ liệu"): chấm theo CÂU HỎI — câu trả lời chung chung
//  hay chạm từ khoá ngành dù câu hỏi lạc đề. Thẻ cào / tin tức / tài liệu: chấm theo tiêu đề + nội dung.
// ============================================================
import { luatNhanh, tenNhanh } from '../../supabase/functions/_shared/phamViTriThuc.js'

const _nho = new Map()
export function phamViThe(r) {
  const text = r?.loai === 'sua_sai' && r?.cauHoi ? r.cauHoi : `${r?.tieuDe || ''}\n${r?.traLoiDung || r?.noiDung || ''}`
  const khoa = `${r?.id}|${text.length}`
  if (_nho.has(khoa)) return _nho.get(khoa)
  const kq = luatNhanh(text)
  const v = { ...kq, tenNhanh: kq.nhanh.map(tenNhanh) }
  if (_nho.size > 2000) _nho.clear()
  _nho.set(khoa, v)
  return v
}
export const nghiRac = (r) => phamViThe(r).ketLuan !== 'hop_le'
