// Chỉnh cấu hình demo cho khớp bộ tài liệu trong docs/docs seed (chủ dự án chốt 16/12/2026): node scripts/align-config.ts
// Mọi thay đổi đi qua hàm nghiệp vụ nên có nhật ký như khi Admin/HR làm trên màn hình. Chạy lại không làm gì thêm.
import 'dotenv/config';
import { createContainer } from '../src/container.ts';
import { openDb } from '../src/shared/db.ts';
import { loadSettings, setting, updateSettings } from '../src/shared/settings.ts';
import { today } from '../src/shared/clock.ts';
import { loadActor } from '../src/modules/core/services/access.ts';
import * as accounts from '../src/modules/core/models/account.repo.ts';
import * as orgRepo from '../src/modules/core/models/org.repo.ts';
import * as shiftRepo from '../src/modules/att/models/shift.repo.ts';
import * as leaveRepo from '../src/modules/lvo/models/leave.repo.ts';
import * as onsiteRepo from '../src/modules/lvo/models/onsite.repo.ts';
import { firstGrantMonth, fullYearGrant, proratedTotal } from '../src/modules/lvo/models/policy.ts';

const COMPANY = 'Công ty Cổ phần Future';
const ANNUAL_DAYS = 14;
const REASON = `Áp dụng Quy định nghỉ phép: ${ANNUAL_DAYS} ngày phép năm`;

await openDb(process.env.DATABASE_URL!);
await loadSettings();
const { core, att, lvo } = createContainer().modules;
const admin = await loadActor((await accounts.findUser(1))!);
const hr = await loadActor((await accounts.findUser(6))!);

// 1. Tên công ty và những gì mang tên công ty (không đổi email đăng nhập của nhân viên).
const company = await orgRepo.getCompany();
if (company.name !== COMPANY) {
  await core.services.org.updateCompany(admin, { name: COMPANY, taxCode: company.taxCode, address: company.address, phone: company.phone, email: 'lienhe@future.vn' });
  console.log(`Đổi tên công ty: ${company.name} → ${COMPANY}`);
}
const office = await onsiteRepo.findLocation(1);
if (office && office.name !== 'Văn phòng Future') {
  await lvo.services.locations.update(admin, office.id, { name: 'Văn phòng Future', address: office.address, lat: office.lat, lng: office.lng, radius: office.radius, forAttendance: office.forAttendance });
  console.log('Đổi tên địa điểm: Văn phòng Future');
}

// 2. Phép năm 14 ngày; số dư năm nay đã tạo theo mức cũ nên bù phần chênh qua Điều chỉnh số dư.
const oldBase = setting<number>('lvo.annual_days');
if (oldBase !== ANNUAL_DAYS) {
  await updateSettings(admin, 'lvo', { 'lvo.annual_days': ANNUAL_DAYS, 'lvo.carry_expiry': '31/03' });
  const year = Number(today().slice(0, 4));
  const seniority = [setting<number>('lvo.seniority_days'), setting<number>('lvo.seniority_years')] as const;
  for (const employee of await core.api.activeEmployees()) {
    if (employee.workType === 'PART_TIME') continue;
    const first = firstGrantMonth(employee.joinDate, year);
    const delta = proratedTotal(fullYearGrant(employee.joinDate, year, ANNUAL_DAYS, ...seniority), first) - proratedTotal(fullYearGrant(employee.joinDate, year, oldBase, ...seniority), first);
    if (delta > 0) await lvo.services.balance.adjust(employee.id === hr.employeeId ? admin : hr, { employeeId: employee.id, year, delta, reason: REASON });
    console.log(`  ${employee.fullName}: +${delta} ngày`);
  }
}

// 3. Nội quy chấm công Điều 5: bổ sung công trong 2 ngày.
if (setting<number>('att.adjust_deadline') !== 2) await updateSettings(admin, 'att', { 'att.adjust_deadline': 2 });

// 4. Loại nghỉ: báo trước phép năm 2 ngày; mô tả theo Quy định nghỉ phép Điều 4.
const types: Record<string, Partial<leaveRepo.LeaveTypeInput>> = {
  P: { noticeDays: 2, description: 'Báo trước 2 ngày làm việc (1–2 ngày nghỉ), 5 ngày làm việc (3–5 ngày), 15 ngày làm việc (trên 5 ngày).' },
  VR: { description: 'Bản thân kết hôn 3 ngày; con kết hôn 1 ngày; cha mẹ, vợ/chồng, con mất 3 ngày; ông bà, anh chị em ruột mất hoặc cha/mẹ, anh chị em ruột kết hôn 1 ngày.' },
  KL: { description: 'Khi đã hết phép hoặc có việc riêng; tối đa 5 ngày liên tục mỗi lần và 15 ngày mỗi năm.' },
};
for (const [code, change] of Object.entries(types)) {
  const type = (await leaveRepo.findTypeByCode(code))!;
  if (Object.entries(change).every(([k, v]) => type[k as keyof typeof type] === v)) continue;
  const { id, status, isSystem, ...input } = type;
  await lvo.services.types.update(hr, id, { ...input, ...change });
  console.log(`Sửa loại nghỉ ${code}`);
}

// 5. Giờ làm 08:30–17:30, đến trước 09:30 không tính muộn. Tạo ca mới thay vì sửa ca cũ để các ngày đã qua vẫn tính
// theo giờ cũ; lưu lại mẫu "Hành chính" thì lịch tự động đổi theo từ ngày mai.
const shiftData = [
  { code: 'HS', name: 'Ca sáng hành chính', startTime: '08:30', endTime: '12:00', flexMinutes: 60, earlyWindow: 60, lateWindow: 30 },
  { code: 'HC', name: 'Ca chiều hành chính', startTime: '13:00', endTime: '17:30', flexMinutes: 5, earlyWindow: 30, lateWindow: 60 },
];
const all = await shiftRepo.listShifts();
const ids: number[] = [];
for (const s of shiftData) {
  const found = all.find((x) => x.code === s.code);
  ids.push(found ? found.id : (await att.services.shiftService.createShift(admin, { ...s, breakStart: null, breakEnd: null, workValue: 0.5, checkInCount: 1, checkOutCount: 1, color: null })).id);
}
const template = (await shiftRepo.findDayTemplate(1))!;
if (template.shifts.map((s) => s.id).join() !== ids.join()) {
  await att.services.scheduleService.saveDayTemplate(admin, template.id, { name: template.name, shiftIds: ids });
  console.log('Mẫu "Hành chính" dùng ca 08:30–12:00 và 13:00–17:30 từ ngày mai');
}
process.exit(0);
