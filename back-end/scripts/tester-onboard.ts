// Luồng Tester phần 4c: HR chuyển hồ sơ Đã tuyển thành nhân viên (dữ liệu điền sẵn từ hồ sơ ứng viên và thư mời đã nhận),
// tạo tài khoản đăng nhập vai trò Nhân viên. Phần CV không có (ngày sinh, giới tính, số điện thoại) HR lấy từ giấy tờ
// nhận việc: ở dữ liệu mẫu lấy từ bảng ONBOARD trong scripts/tester-plan.ts. Chạy: node scripts/tester-onboard.ts <jobId>
import { log, signIn } from './tester-api.ts';
import { ONBOARD } from './tester-plan.ts';

const EMPLOYEE_ROLE = 5;
const HEAD_EMPLOYEE = 81; // Quản lý trực tiếp: Trưởng phòng KTCL
const jobId = Number(process.argv[2]);
const hr = await signIn('ha.le@future.vn');
const board = await hr.get<{ applications: { id: number; fullName: string; stage: string; employeeId: number | null }[] }>(`/rec/jobs/${jobId}/pipeline`);

for (const app of board.applications.filter((a) => a.stage === 'HIRED' && !a.employeeId)) {
  const pre = await hr.get<Record<string, any>>(`/rec/applications/${app.id}/prefill`);
  const extra = ONBOARD[app.fullName];
  if (!extra) throw new Error(`Thiếu thông tin nhận việc của ${app.fullName} trong scripts/tester-plan.ts`);
  const body = {
    ...pre,
    gender: pre.gender ?? extra.gender,
    birthDate: pre.birthDate ?? extra.birthDate,
    phone: pre.phone ?? extra.phone,
    workEmail: extra.workEmail,
    personalEmail: pre.personalEmail,
    employeeType: 'PROBATION',
    workMode: 'OFFICE',
    managerId: HEAD_EMPLOYEE,
  };
  const employee = await hr.post<{ id: number; code: string }>(`/rec/applications/${app.id}/convert`, body);
  await hr.post('/accounts', { employeeId: employee.id, roleIds: [EMPLOYEE_ROLE] });
  log(`${app.fullName}: nhân viên ${employee.code} (#${employee.id}), vào làm ${body.joinDate}, email ${body.workEmail}, đã tạo tài khoản`);
}
