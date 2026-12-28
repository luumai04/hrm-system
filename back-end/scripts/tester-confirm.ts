// Luồng Tester: HR xác nhận các hồ sơ Chờ xác nhận của vị trí (cùng API với nút "Lưu và sang hồ sơ tiếp").
// Hồ sơ nào AI chưa đọc xong thì để lần chạy sau. Chạy khi server đang bật: node scripts/tester-confirm.ts <jobId>
import { ApiError, log, signIn } from './tester-api.ts';

// Họ tên đúng theo docs/cv seed/CV_Tester_30_mau/00_Danh_sach_CV.xlsx; AI không đọc được thì HR nhìn CV và gõ lại.
const NAMES = ['Nguyễn Thị Minh Thư', 'Trần Quốc Bảo', 'Lê Hoàng Phương Anh', 'Phạm Đức Long', 'Võ Thị Kim Ngân', 'Đặng Văn Khôi', 'Hoàng Thị Thanh Mai', 'Bùi Anh Tuấn', 'Mai Gia Hân', 'Đỗ Minh Quân', 'Ngô Thị Bích Trâm', 'Trịnh Công Danh', 'Lý Hải Đăng', 'Phan Thị Ngọc Diễm', 'Vũ Đình Trọng', 'Tạ Nhật Huy', 'Cao Xuân Phúc', 'Nguyễn Hồng Nhung', 'Đinh Trọng Nghĩa', 'Huỳnh Bảo Ngọc', 'Lâm Chí Thành', 'Phùng Khánh Linh', 'Trương Vĩnh Khang', 'Châu Mỹ Duyên', 'Đoàn Hữu Phát', 'Kiều Thảo Vy', 'Hồ Văn Tính', 'Dương Thế Vinh', 'Quách Tường Vi', 'Tô Ngọc Hiếu'];
const PROFILE = ['birthDate', 'gender', 'address', 'currentCompany', 'currentTitle', 'yearsExperience', 'educationLevel', 'school', 'major', 'expectedSalary', 'availableDate', 'profileLink'];

const jobId = Number(process.argv[2]);
const hr = await signIn('ha.le@future.vn');
const board = await hr.get<{ applications: { id: number; stage: string }[] }>(`/rec/jobs/${jobId}/pipeline`);
for (const { id } of board.applications.filter((a) => a.stage === 'CONFIRMING')) {
  const ai = await hr.get<{ status: string | null }>(`/aie/applications/${id}`);
  if (ai.status === 'QUEUED' || ai.status === 'PROCESSING') {
    log(`#${id} AI chưa đọc xong (${ai.status}), để sau`);
    continue;
  }
  const app = await hr.get<Record<string, any>>(`/rec/applications/${id}`);
  const fromFile = String(app.fullName).match(/^(\d\d)_/);
  const body: Record<string, unknown> = Object.fromEntries(PROFILE.map((k) => [k, app[k] ?? null]));
  Object.assign(body, { fullName: fromFile ? NAMES[Number(fromFile[1]) - 1] : app.fullName, email: app.email, phone: app.phone, source: app.source ?? 'Trang tuyển dụng', note: app.note, consent: true, retainConsent: true });
  if (fromFile) log(`#${id} AI không đọc được họ tên (tên tạm ${app.fullName}), HR gõ lại: ${body.fullName}`);
  try {
    await hr.post(`/rec/applications/${id}/confirm`, body);
  } catch (e) {
    // CV mẫu dùng số điện thoại minh họa 0900 000 1xx trùng bộ CV BA ở vị trí khác: người khác, HR bỏ số trùng, giữ email.
    if (!(e instanceof ApiError && e.body.code === 'MSG-REC-02')) throw e;
    log(`#${id} ${e.body.message} → người khác, bỏ số điện thoại trùng`);
    await hr.post(`/rec/applications/${id}/confirm`, { ...body, phone: null });
  }
  log(`#${id} đã xác nhận: ${body.fullName} | ${body.email ?? '(không email)'} | ${body.phone ?? '(không SĐT)'}`);
}
