// Nâng dữ liệu demo của Công ty Cổ phần Future lên khoảng 120 nhân viên đang làm (chủ dự án chốt 24/12/2026):
// giữ 10 phòng ban, thêm hồ sơ, tài khoản, hợp đồng, chấm công tháng 12, đơn phép, OT, đơn từ, người thử việc, bán thời gian, đã nghỉ việc.
// Mọi thao tác đi qua hàm nghiệp vụ như khi HR làm trên màn hình. Đã đủ người thì không làm gì: node scripts/seed-staff.ts
import 'dotenv/config';
import { createContainer } from '../src/container.ts';
import { closeDb, openDb } from '../src/shared/db.ts';
import { loadSettings } from '../src/shared/settings.ts';
import { addDays, eachDay, nowTime, setClock, today, weekday } from '../src/shared/clock.ts';
import type { Actor } from '../src/shared/actor.ts';
import { loadActor } from '../src/modules/core/services/access.ts';
import { createUser } from '../src/modules/core/services/account.service.ts';
import { currentApprovers } from '../src/modules/core/services/approval.ts';
import * as accounts from '../src/modules/core/models/account.repo.ts';
import * as orgRepo from '../src/modules/core/models/org.repo.ts';
import { listEmployees } from '../src/modules/core/models/employee.repo.ts';
import type { ApprovalType, EducationLevel } from '../src/modules/core/models/schema.ts';
import { insertPunch } from '../src/modules/att/models/punch.repo.ts';
import { effectiveShifts } from '../src/modules/att/models/schedule.repo.ts';

const PASSWORD = 'Demo@123';
const MONTH_START = '2026-12-01';

await openDb(process.env.DATABASE_URL!);
await loadSettings();
const container = createContainer();
const { core, att, lvo } = container.modules;
const { employees, contracts, org, proposals, hrServices, resignations } = core.services;
const { processing, ot, adjustments, lateEarly } = att.services;
const { leaves, balance } = lvo.services;

const admin = await loadActor((await accounts.findUser(1))!);
const hr = await loadActor((await accounts.findUser(6))!);
const existing = (await listEmployees(undefined, { limit: 1000, offset: 0 })).rows;
if (existing.length >= 100) {
  console.log(`Đã có ${existing.length} nhân viên, bỏ qua.`);
  await closeDb();
  process.exit(0);
}

// Số ngẫu nhiên có hạt giống, chạy lại trên database sạch ra cùng một bộ dữ liệu.
let state = 20261224;
const rand = () => ((state = (state * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = <T>(list: readonly T[]) => list[Math.floor(rand() * list.length)];
const between = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
const dateIn = (from: string, to: string) => addDays(from, between(0, Math.round((Date.parse(to) - Date.parse(from)) / 86400000)));

// Họ tên tiếng Việt: chọn tên đệm và tên theo giới tính, tránh trùng người đã có.
const FAMILY = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý', 'Đinh', 'Trịnh', 'Đoàn', 'Mai', 'Tạ', 'Lương', 'Hà', 'Chu', 'Kiều'];
const MIDDLE = { Nam: ['Văn', 'Đức', 'Minh', 'Quang', 'Hữu', 'Thành', 'Tuấn', 'Hoàng', 'Công', 'Xuân', 'Gia', 'Trung'], Nữ: ['Thị', 'Thu', 'Ngọc', 'Thanh', 'Phương', 'Hồng', 'Minh', 'Khánh', 'Bảo', 'Mỹ', 'Diệu', 'Hải'] };
const GIVEN = {
  Nam: ['Anh', 'Bình', 'Cường', 'Dũng', 'Đạt', 'Hiếu', 'Hùng', 'Huy', 'Khang', 'Khoa', 'Lâm', 'Lộc', 'Nam', 'Nghĩa', 'Phong', 'Phúc', 'Quân', 'Sơn', 'Tài', 'Thắng', 'Thịnh', 'Trí', 'Trung', 'Tú', 'Việt', 'Vinh', 'Hải', 'Hưng', 'Kiên', 'Toàn'],
  Nữ: ['An', 'Chi', 'Dung', 'Giang', 'Hà', 'Hạnh', 'Hằng', 'Hiền', 'Hoa', 'Hương', 'Lan', 'Linh', 'Ly', 'Mai', 'My', 'Ngân', 'Nhi', 'Oanh', 'Phương', 'Quyên', 'Thảo', 'Trang', 'Trâm', 'Uyên', 'Vân', 'Vy', 'Yến', 'Tâm', 'Nga', 'Thư'],
};
const ascii = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
const usedNames = new Set(existing.map((e) => e.fullName));
const usedEmails = new Set(existing.map((e) => e.workEmail));
function newName(gender: 'Nam' | 'Nữ') {
  for (;;) {
    const family = pick(FAMILY);
    const given = pick(GIVEN[gender]);
    const fullName = `${family} ${pick(MIDDLE[gender])} ${given}`;
    if (usedNames.has(fullName)) continue;
    usedNames.add(fullName);
    let email = `${ascii(given)}.${ascii(family)}@future.vn`;
    for (let n = 2; usedEmails.has(email); n++) email = `${ascii(given)}.${ascii(family)}${n}@future.vn`;
    usedEmails.add(email);
    return { fullName, email };
  }
}

// Chức danh thêm cho công ty 120 người; chức danh đã có thì dùng lại.
const positions = new Map((await orgRepo.listPositions()).map((p) => [p.name, p.id]));
for (const name of ['Phó Giám đốc', 'Kỹ sư DevOps', 'Nhân viên hành chính', 'Chuyên viên chăm sóc khách hàng']) {
  if (!positions.has(name)) positions.set(name, (await org.createPosition(admin, { name, description: null }))!.id);
}
const pos = (name: string) => positions.get(name)!;
const dept = new Map((await orgRepo.listDepartments()).map((d) => [d.code, d]));
const deptId = (code: string) => dept.get(code)!.id;
const roleIds = new Map((await accounts.systemRoles()).map((r) => [r.code, r.id]));
const byCode = new Map(existing.map((e) => [e.code, e]));
const old = (code: string) => byCode.get(code)!.id as number;

const HOMETOWNS = ['Hà Nội', 'Nam Định', 'Thái Bình', 'Hải Phòng', 'Nghệ An', 'Thanh Hóa', 'Bắc Ninh', 'Hưng Yên', 'Hải Dương', 'Phú Thọ', 'Hà Tĩnh', 'Quảng Ninh', 'Ninh Bình', 'Vĩnh Phúc', 'Đà Nẵng', 'TP. Hồ Chí Minh'];
const DISTRICTS = ['Cầu Giấy', 'Đống Đa', 'Thanh Xuân', 'Nam Từ Liêm', 'Bắc Từ Liêm', 'Hà Đông', 'Hoàng Mai', 'Ba Đình', 'Tây Hồ', 'Long Biên'];
const SCHOOLS: Record<string, [string, string]> = {
  tech: ['Đại học Bách khoa Hà Nội', 'Công nghệ thông tin'],
  tech2: ['Đại học Công nghệ, ĐHQG Hà Nội', 'Khoa học máy tính'],
  tech3: ['Học viện Công nghệ Bưu chính Viễn thông', 'Kỹ thuật phần mềm'],
  biz: ['Đại học Kinh tế Quốc dân', 'Quản trị kinh doanh'],
  biz2: ['Đại học Thương mại', 'Marketing'],
  fin: ['Học viện Tài chính', 'Kế toán'],
  hr: ['Đại học Lao động - Xã hội', 'Quản trị nhân lực'],
  law: ['Đại học Luật Hà Nội', 'Luật kinh tế'],
};
let phoneSeq = 0;

type Plan = {
  dept: string;
  position: string;
  managerId: number;
  roles?: string[];
  joined: [string, string];
  school: keyof typeof SCHOOLS | (keyof typeof SCHOOLS)[];
  kind?: 'PROBATION' | 'PART_TIME';
};

async function hire(plan: Plan) {
  const gender = rand() < (plan.dept === 'PTPM' || plan.dept === 'KTCL' ? 0.32 : 0.6) ? 'Nữ' : 'Nam';
  const { fullName, email } = newName(gender);
  const joinDate = dateIn(...plan.joined);
  const age = between(23, plan.position.startsWith('Trưởng') || plan.position.startsWith('Phó') ? 40 : 34);
  const birthYear = Math.min(Number(joinDate.slice(0, 4)) - 21, 2026 - age);
  const [school, major] = SCHOOLS[Array.isArray(plan.school) ? pick(plan.school) : plan.school];
  const hometown = pick(HOMETOWNS);
  const probation = plan.kind === 'PROBATION';
  const row = await employees.create(hr, {
    fullName,
    gender,
    birthDate: `${birthYear}-${String(between(1, 12)).padStart(2, '0')}-${String(between(1, 28)).padStart(2, '0')}`,
    nationalId: `0${String(between(1, 96)).padStart(2, '0')}${gender === 'Nam' ? '0' : '1'}${String(birthYear).slice(2)}${String(100000 + ++phoneSeq).slice(1)}`,
    phone: `09${String(12000000 + phoneSeq * 7919).padStart(8, '0')}`,
    workEmail: email,
    personalEmail: `${ascii(fullName).replace(/ /g, '')}${birthYear % 100}@gmail.com`,
    address: `Số ${between(1, 200)} ngõ ${between(10, 300)}, ${pick(DISTRICTS)}, Hà Nội`,
    joinDate,
    employeeType: probation ? 'PROBATION' : 'OFFICIAL',
    officialDate: probation ? null : addDays(joinDate, 60),
    workType: plan.kind === 'PART_TIME' ? 'PART_TIME' : 'FULL_TIME',
    hometown,
    nationality: 'Việt Nam',
    ethnicity: 'Kinh',
    maritalStatus: age > 29 && rand() < 0.7 ? 'MARRIED' : 'SINGLE',
    permanentAddress: hometown,
    educationLevel: (plan.kind === 'PART_TIME' ? 'COLLEGE' : rand() < 0.12 ? 'MASTER' : 'BACHELOR') as EducationLevel,
    major,
    school,
    departmentId: deptId(plan.dept),
    positionId: pos(plan.position),
    managerId: plan.managerId,
  });
  await createUser({ employeeId: row!.id, email, password: PASSWORD, mustChange: false, roleIds: [...(plan.roles ?? []), 'EMPLOYEE'].map((r) => roleIds.get(r)!) });
  return row!;
}

const many = async (count: number, plan: Plan) => {
  const rows = [];
  for (let i = 0; i < count; i++) rows.push(await hire(plan));
  return rows;
};

// 1. Hồ sơ. Đích: BGD 3, KT 2, KD 3, VH 4, PTPM 54, KTCL 16, KDMB 14, KDMN 12, NS 6, TCKT 6 người đang làm.
const ceo = old('NV00001'), techLead = old('NV00002'), salesLead = old('NV00003'), opsLead = old('NV00004'), devLead = old('NV00006');
const hired = [];
hired.push(...(await many(2, { dept: 'BGD', position: 'Phó Giám đốc', managerId: ceo, roles: ['BOARD'], joined: ['2018-03-01', '2020-06-30'], school: 'biz' })));
hired.push(await hire({ dept: 'KT', position: 'Chuyên viên phân tích nghiệp vụ', managerId: techLead, roles: ['INTERVIEWER'], joined: ['2021-01-04', '2022-12-30'], school: 'biz' }));
hired.push(...(await many(2, { dept: 'KD', position: 'Chuyên viên chăm sóc khách hàng', managerId: salesLead, joined: ['2023-01-04', '2025-09-30'], school: 'biz2' })));
hired.push(...(await many(3, { dept: 'VH', position: 'Nhân viên hành chính', managerId: opsLead, joined: ['2021-01-04', '2025-06-30'], school: ['biz', 'law'] })));

// Phát triển phần mềm: 3 trưởng nhóm mới, mỗi nhóm 13 đến 14 người, cộng người thử việc và bán thời gian.
const devLeads = await many(3, { dept: 'PTPM', position: 'Trưởng nhóm', managerId: techLead, roles: ['MANAGER', 'INTERVIEWER'], joined: ['2019-02-11', '2021-06-30'], school: ['tech', 'tech2'] });
hired.push(...devLeads);
const devTeams = [devLead, ...devLeads.map((l) => l.id)];
for (const [i, managerId] of devTeams.entries()) {
  hired.push(...(await many(i === 0 ? 6 : 9, { dept: 'PTPM', position: 'Lập trình viên', managerId, joined: ['2020-03-02', '2025-11-28'], school: ['tech', 'tech2', 'tech3'] })));
  hired.push(await hire({ dept: 'PTPM', position: 'Lập trình viên', managerId, roles: ['INTERVIEWER'], joined: ['2019-06-03', '2021-12-30'], school: ['tech', 'tech2'] }));
}
hired.push(...(await many(4, { dept: 'PTPM', position: 'Kỹ sư DevOps', managerId: devLead, joined: ['2021-03-01', '2025-05-30'], school: 'tech' })));
hired.push(...(await many(4, { dept: 'PTPM', position: 'Chuyên viên phân tích nghiệp vụ', managerId: techLead, joined: ['2021-09-06', '2025-08-29'], school: ['biz', 'tech3'] })));
hired.push(...(await many(4, { dept: 'PTPM', position: 'Lập trình viên', managerId: devLeads[0].id, joined: ['2026-10-05', '2026-12-01'], school: 'tech3', kind: 'PROBATION' })));
hired.push(...(await many(3, { dept: 'PTPM', position: 'Lập trình viên', managerId: devLeads[1].id, joined: ['2026-07-01', '2026-11-16'], school: 'tech3', kind: 'PART_TIME' })));

// Kiểm thử chất lượng và Kinh doanh miền Nam đang trống Trưởng phòng: tuyển người làm trưởng nhóm.
const qaLead = await hire({ dept: 'KTCL', position: 'Trưởng nhóm', managerId: techLead, roles: ['MANAGER', 'INTERVIEWER'], joined: ['2020-04-01', '2021-08-31'], school: 'tech3' });
hired.push(qaLead);
hired.push(...(await many(12, { dept: 'KTCL', position: 'Kiểm thử viên', managerId: qaLead.id, joined: ['2021-05-04', '2026-06-30'], school: ['tech2', 'tech3'] })));
hired.push(await hire({ dept: 'KTCL', position: 'Kiểm thử viên', managerId: qaLead.id, joined: ['2026-11-02', '2026-11-30'], school: 'tech3', kind: 'PROBATION' }));

hired.push(...(await many(11, { dept: 'KDMB', position: 'Chuyên viên kinh doanh', managerId: salesLead, joined: ['2021-02-01', '2026-08-31'], school: ['biz', 'biz2'] })));
hired.push(await hire({ dept: 'KDMB', position: 'Chuyên viên kinh doanh', managerId: salesLead, joined: ['2026-10-12', '2026-11-30'], school: 'biz2', kind: 'PROBATION' }));
const southLead = await hire({ dept: 'KDMN', position: 'Trưởng nhóm', managerId: salesLead, roles: ['MANAGER', 'INTERVIEWER'], joined: ['2020-08-03', '2022-03-31'], school: 'biz' });
hired.push(southLead);
hired.push(...(await many(7, { dept: 'KDMN', position: 'Chuyên viên kinh doanh', managerId: southLead.id, joined: ['2022-01-04', '2026-09-30'], school: ['biz', 'biz2'] })));
hired.push(...(await many(2, { dept: 'KDMN', position: 'Chuyên viên chăm sóc khách hàng', managerId: southLead.id, joined: ['2025-03-03', '2026-08-31'], school: 'biz2', kind: 'PART_TIME' })));

hired.push(...(await many(2, { dept: 'NS', position: 'Chuyên viên nhân sự', managerId: opsLead, roles: ['HR', 'INTERVIEWER'], joined: ['2021-04-05', '2024-03-29'], school: 'hr' })));
hired.push(...(await many(3, { dept: 'NS', position: 'Chuyên viên nhân sự', managerId: opsLead, joined: ['2023-02-06', '2026-04-30'], school: 'hr' })));
hired.push(...(await many(5, { dept: 'TCKT', position: 'Kế toán viên', managerId: opsLead, joined: ['2020-05-04', '2026-03-31'], school: 'fin' })));

await org.updateDepartment(admin, deptId('KTCL'), { name: dept.get('KTCL')!.name, parentId: dept.get('KTCL')!.parentId, headEmployeeId: qaLead.id, description: null });
await org.updateDepartment(admin, deptId('KDMN'), { name: dept.get('KDMN')!.name, parentId: dept.get('KDMN')!.parentId, headEmployeeId: southLead.id, description: null });
console.log(`Đã thêm ${hired.length} nhân viên đang làm.`);

// 2. Người đã nghỉ việc trong năm, để báo cáo nhân sự có tỷ lệ nghỉ việc.
const leavers = [
  { plan: { dept: 'PTPM', position: 'Lập trình viên', managerId: devLeads[2].id, joined: ['2022-03-01', '2024-06-28'], school: 'tech' }, date: '2026-03-31', reason: 'Chuyển sang công ty khác' },
  { plan: { dept: 'PTPM', position: 'Lập trình viên', managerId: devLead, joined: ['2023-01-09', '2025-02-28'], school: 'tech2' }, date: '2026-05-29', reason: 'Đi du học thạc sĩ' },
  { plan: { dept: 'KTCL', position: 'Kiểm thử viên', managerId: qaLead.id, joined: ['2023-04-03', '2025-03-31'], school: 'tech3' }, date: '2026-06-30', reason: 'Lý do gia đình, chuyển về quê' },
  { plan: { dept: 'KDMB', position: 'Chuyên viên kinh doanh', managerId: salesLead, joined: ['2022-06-01', '2024-09-30'], school: 'biz' }, date: '2026-08-14', reason: 'Chuyển sang công ty khác' },
  { plan: { dept: 'KDMN', position: 'Chuyên viên kinh doanh', managerId: southLead.id, joined: ['2024-02-01', '2025-10-31'], school: 'biz2' }, date: '2026-09-30', reason: 'Không phù hợp môi trường làm việc' },
  { plan: { dept: 'TCKT', position: 'Kế toán viên', managerId: opsLead, joined: ['2021-07-01', '2023-12-29'], school: 'fin' }, date: '2026-10-30', reason: 'Nghỉ sinh con và chăm con nhỏ' },
  { plan: { dept: 'PTPM', position: 'Kỹ sư DevOps', managerId: devLead, joined: ['2022-08-01', '2024-12-31'], school: 'tech' }, date: '2026-11-27', reason: 'Chuyển sang công ty khác' },
] as const;
const resigned = [];
for (const l of leavers) resigned.push({ ...l, row: await hire(l.plan as unknown as Plan) });

// 3. Hợp đồng cho mọi người (trừ Tô Hoài Nam, để trang Hồ sơ cần hoàn tất còn một người).
// Thử việc ký hợp đồng thử việc 2 tháng; vào làm từ 2024 ký xác định thời hạn 36 tháng; vào trước đó ký không thời hạn.
const everyone = [...existing.filter((e) => e.code !== 'NV00015'), ...hired, ...resigned.map((r) => r.row)];
const expiringSoon = new Set(hired.filter((e) => e.employeeType === 'OFFICIAL' && e.joinDate >= '2024-01-01' && e.joinDate < '2025-06-01').slice(0, 3).map((e) => e.id));
expiringSoon.add(old('NV00016'));
for (const e of everyone) {
  const probation = e.employeeType === 'PROBATION';
  const fixed = !probation && e.joinDate >= '2024-01-01';
  const endDate = probation ? addDays(e.joinDate, 59) : expiringSoon.has(e.id) ? addDays(today(), between(10, 28)) : fixed ? addDays(e.joinDate, 3 * 365) : null;
  await contracts.create(hr, { employeeId: e.id, number: `HD-${e.code}`, type: probation ? 'PROBATION' : fixed ? 'FIXED_TERM' : 'INDEFINITE', signedDate: e.joinDate, startDate: e.joinDate, endDate, note: null });
}
console.log(`Đã tạo ${everyone.length} hợp đồng.`);

for (const r of resigned) await employees.changeStatus(hr, r.row.id, { action: 'RESIGN', date: r.date, reason: r.reason, headReplacementId: null, managerReplacementId: null });
await balance.runDailyJobs();
console.log(`Đã cho ${resigned.length} người nghỉ việc.`);

// 4. Đơn từ tháng 12. Đơn đã qua tạo với đồng hồ lùi về trước ngày đó để đúng hạn báo trước, rồi người duyệt ở từng cấp duyệt.
const actorCache = new Map<number, Actor>();
const actorOf = async (employeeId: number) => {
  if (!actorCache.has(employeeId)) actorCache.set(employeeId, await loadActor((await accounts.findUserByEmployee(employeeId))!));
  return actorCache.get(employeeId)!;
};
type Flow = { approve: (a: Actor, id: number) => Promise<any>; approveOnBehalf: (a: Actor, id: number, note: string) => Promise<any> };
async function approveAll(flow: Flow, type: ApprovalType, row: { id: number; employeeId: number; status: string }) {
  let current = row;
  for (let step = 0; step < 5 && current.status === 'PENDING'; step++) {
    const approverId = (await currentApprovers(type, current as never)).find((id) => id !== current.employeeId);
    current = approverId ? await flow.approve(await actorOf(approverId), current.id) : await flow.approveOnBehalf(hr, current.id, 'Duyệt trên giấy');
  }
}
const at = async <T>(clock: string, run: () => Promise<T>) => {
  setClock(clock);
  try {
    return await run();
  } finally {
    setClock(null);
  }
};
const workdays = (from: string, to: string) => eachDay(from, to).filter((d) => weekday(d) <= 5);
const past = workdays(MONTH_START, addDays(today(), -1));
const future = workdays(addDays(today(), 3), addDays(today(), 20));
const fullTime = hired.filter((e) => e.workType === 'FULL_TIME');
const types = new Map((await lvo.services.leaves.types()).map((t) => [t.code, t.id]));
const leaveDays = new Map<number, Set<string>>();
let made = 0, failed = 0;
const tryMake = async (label: string, run: () => Promise<unknown>) => {
  try {
    await run();
    made++;
  } catch (error) {
    failed++;
    console.warn(`  bỏ qua ${label}: ${(error as Error).message}`);
  }
};

const LEAVE_REASONS: Record<string, string[]> = {
  P: ['Về quê có việc gia đình', 'Đưa con đi khám', 'Giải quyết thủ tục hành chính', 'Nghỉ ngơi cuối năm', 'Đi du lịch cùng gia đình'],
  OM: ['Sốt, đi khám bệnh viện', 'Đau dạ dày', 'Cảm cúm'],
  KL: ['Việc riêng kéo dài'],
};
for (const [i, e] of fullTime.slice(0, 60).entries()) {
  if (i % 2) continue;
  const code = i % 10 === 4 ? 'OM' : i % 14 === 6 ? 'KL' : 'P';
  const date = pick(past);
  if (date < e.joinDate || !types.has(code)) continue;
  const half = i % 6 === 2;
  await tryMake(`đơn nghỉ ${e.code}`, async () => {
    const row = await at(`${addDays(date, -4)} 09:15:00`, async () => leaves.createDefault(await actorOf(e.id), { typeId: types.get(code)!, fromDate: date, toDate: date, firstSession: half ? 'AM' : 'ALL', lastSession: half ? 'AM' : 'ALL', reason: pick(LEAVE_REASONS[code]) }));
    await approveAll(leaves, 'leave', row);
    leaveDays.set(e.id, new Set([...(leaveDays.get(e.id) ?? []), date]));
  });
}
for (const e of fullTime.slice(5, 95).filter((_, i) => i % 8 === 0)) {
  const from = pick(future);
  await tryMake(`đơn nghỉ chờ duyệt ${e.code}`, async () => {
    await leaves.createDefault(await actorOf(e.id), { typeId: types.get('P')!, fromDate: from, toDate: from, firstSession: 'ALL', lastSession: 'ALL', reason: pick(LEAVE_REASONS.P) });
  });
}
console.log(`Đơn nghỉ: ${made} đơn${failed ? `, bỏ qua ${failed}` : ''}.`);

// 5. Chấm công từ 01/12 đến hôm qua theo đúng ca của từng người; có người đi muộn, về sớm, quên chấm, nghỉ không phép.
const active = (await listEmployees(undefined, { limit: 1000, offset: 0 })).rows.filter((e) => e.status === 'ACTIVE');
const office = { lat: 21.0306, lng: 105.7839, place: 'Văn phòng Future' };
const clock = (time: string, delta: number) => {
  const m = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) + delta;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
const forgotOut: { employeeId: number; date: string; shiftId: number; end: string }[] = [];
const lateDays: { employeeId: number; date: string; shiftId: number; minutes: number }[] = [];
for (const e of active) {
  const partTime = e.workType === 'PART_TIME';
  for (const date of eachDay(MONTH_START, today())) {
    if (date < e.joinDate || weekday(date) > 5 || leaveDays.get(e.id)?.has(date)) continue;
    const isToday = date === today();
    const roll = rand();
    if (!isToday && roll < 0.015) continue; // nghỉ không báo
    let shifts = await effectiveShifts(e.id, date);
    if (partTime) shifts = shifts.slice(0, date.charCodeAt(9) % 2 ? 1 : 2);
    const punches: string[] = [];
    for (const [k, s] of shifts.entries()) {
      const late = k === 0 && roll > 0.9 ? between(6, 45) : 0;
      if (late) lateDays.push({ employeeId: e.id, date, shiftId: s.id, minutes: late });
      punches.push(k === 0 ? clock(s.startTime, late || -between(3, 25)) : clock(s.startTime, -between(0, 8)));
      const last = k === shifts.length - 1;
      if (last && roll > 0.04 && roll < 0.07) {
        forgotOut.push({ employeeId: e.id, date, shiftId: s.id, end: s.endTime });
        continue;
      }
      punches.push(last ? clock(s.endTime, roll > 0.85 && roll <= 0.9 ? -between(10, 40) : between(1, 40)) : clock(s.endTime, between(0, 6)));
    }
    for (const time of punches) {
      if (isToday && time >= nowTime()) continue;
      await insertPunch({ employeeId: e.id, at: `${date} ${time}:00`, source: 'GPS', ip: '10.0.0.5', lat: office.lat, lng: office.lng, place: office.place, distance: between(5, 60) });
    }
    if (!isToday) await at(`${addDays(date, 1)} 00:30:00`, () => processing.processDay(e.id, date));
  }
}
for (const e of active) await processing.processDays(e.id, [today()]);
console.log(`Chấm công: ${active.length} người từ ${MONTH_START} đến hôm nay.`);

// 6. Đơn sửa công: quên chấm ra (phần lớn đã duyệt), đi muộn có lý do, OT đã làm và OT sắp tới.
made = failed = 0;
for (const [i, f] of forgotOut.slice(0, 18).entries()) {
  await tryMake(`điều chỉnh ${f.employeeId}`, async () => {
    const row = await at(`${addDays(f.date, 1)} 08:40:00`, async () => adjustments.createDefault(await actorOf(f.employeeId), { date: f.date, shiftId: f.shiftId, kind: 'OUT', checkIn: null, checkOut: f.end, reason: 'Quên chấm công cuối ngày' }));
    if (i % 4 !== 3 && f.date < addDays(today(), -1)) await approveAll(adjustments, 'adjustment', row);
  });
}
for (const [i, l] of lateDays.filter((l) => l.minutes >= 20).slice(0, 10).entries()) {
  await tryMake(`đi muộn ${l.employeeId}`, async () => {
    const requestTypeId = 5;
    const row = await at(`${l.date} 10:00:00`, async () =>
      lateEarly.create(await actorOf(l.employeeId), { requestTypeId, answers: { date: l.date, shiftId: l.shiftId, kind: 'LATE', minutes: l.minutes, reason: pick(['Tắc đường do mưa lớn', 'Đưa con đi học', 'Xe hỏng giữa đường']) } }),
    );
    if (i % 3 !== 2) await approveAll(lateEarly, 'late-early', row);
  });
}
const otPeople = fullTime.filter((e) => ['Lập trình viên', 'Kiểm thử viên', 'Kỹ sư DevOps'].includes(e.positionName ?? ''));
for (const [i, e] of otPeople.slice(0, 16).entries()) {
  const date = past[(i * 3) % past.length];
  if (date < e.joinDate || leaveDays.get(e.id)?.has(date)) continue;
  await tryMake(`OT ${e.code}`, async () => {
    const rows = await at(`${addDays(date, -1)} 10:00:00`, async () => ot.createDefault(await actorOf(e.id), { date, startTime: '17:45', endTime: i % 2 ? '19:45' : '20:15', reason: pick(['Hoàn thành tính năng trước khi bàn giao', 'Sửa lỗi gấp cho khách hàng', 'Kiểm thử bản phát hành cuối năm', 'Nâng cấp máy chủ ngoài giờ']) }));
    for (const row of rows) await approveAll(ot, 'ot', row);
  });
}
for (const e of otPeople.slice(16, 22)) {
  await tryMake(`OT chờ duyệt ${e.code}`, async () => {
    await ot.createDefault(await actorOf(e.id), { date: future[0], startTime: '17:45', endTime: '19:45', reason: 'Chuẩn bị phát hành phiên bản đầu năm' });
  });
}
console.log(`Đơn chấm công và OT: ${made} đơn${failed ? `, bỏ qua ${failed}` : ''}.`);

// 7. Đơn đề xuất, dịch vụ nhân sự và một đơn xin nghỉ việc đang chờ duyệt.
made = failed = 0;
const proposalsToMake = [
  { typeId: 8, title: 'Mua thêm màn hình cho nhóm phát triển', reason: 'Nhóm có 4 người mới cần màn hình thứ hai để làm việc.' },
  { typeId: 8, title: 'Thay laptop đã hỏng pin', reason: 'Máy hiện tại không giữ pin quá 30 phút, ảnh hưởng khi họp với khách hàng.' },
  { typeId: 9, title: 'Công tác phí gặp khách hàng tại Hải Phòng', reason: 'Đi lại và lưu trú 2 ngày để triển khai hệ thống.' },
  { typeId: 10, title: 'Khóa học AWS Solutions Architect', reason: 'Chuẩn bị cho dự án chuyển hạ tầng lên cloud năm 2027.' },
  { typeId: 10, title: 'Khóa học kiểm thử tự động', reason: 'Nâng cao kỹ năng viết test tự động cho nhóm kiểm thử.' },
];
for (const [i, p] of proposalsToMake.entries()) {
  const e = fullTime[10 + i * 7];
  await tryMake(`đề xuất ${e.code}`, async () => {
    const row = await proposals.create(await actorOf(e.id), { requestTypeId: p.typeId, answers: { title: p.title, reason: p.reason } });
    if (i % 2 === 0) await approveAll(proposals, 'proposal', row);
  });
}
const services = [
  { typeId: 11, answers: { title: 'Xin giấy xác nhận đang công tác', reason: 'Bổ sung hồ sơ vay mua nhà.', paper: 'WORKING', copies: 2 } },
  { typeId: 11, answers: { title: 'Xin giấy xác nhận thu nhập', reason: 'Làm thủ tục xin thị thực du lịch.', paper: 'INCOME', copies: 1 } },
  { typeId: 13, answers: { title: 'Cấp thẻ ra vào cho nhân viên mới', reason: 'Nhân viên mới vào làm từ đầu tháng 12.', needs: ['ACCESS', 'EMAIL'] } },
  { typeId: 14, answers: { title: 'Đăng ký khóa tiếng Anh giao tiếp', reason: 'Học buổi tối thứ 3 và thứ 5.', course: 'Tiếng Anh giao tiếp văn phòng', provider: 'Trung tâm Anh ngữ ILA' } },
  { typeId: 15, answers: { title: 'Hỗ trợ thủ tục thai sản', reason: 'Dự sinh tháng 02/2027, cần hướng dẫn hồ sơ bảo hiểm.', case: 'MATERNITY' } },
  { typeId: 16, answers: { title: 'Đặt phòng họp lớn cho buổi đào tạo', reason: 'Đào tạo nội bộ 40 người ngày cuối tháng.', kind: 'ROOM', neededOn: '2026-12-30' } },
];
for (const [i, s] of services.entries()) {
  const e = fullTime[3 + i * 9];
  await tryMake(`dịch vụ nhân sự ${e.code}`, async () => {
    const row = await hrServices.create(await actorOf(e.id), { requestTypeId: s.typeId, answers: s.answers });
    if (i % 2 === 1) await approveAll(hrServices, 'hr-service', row);
  });
}
const leaving = fullTime.find((e) => e.departmentId === deptId('KDMB') && e.joinDate < '2025-01-01') ?? fullTime[40];
await tryMake(`xin nghỉ việc ${leaving.code}`, async () => {
  await resignations.create(await actorOf(leaving.id), { requestTypeId: 6, answers: { lastDate: addDays(today(), 30), reason: 'Chuyển công tác vào TP. Hồ Chí Minh theo gia đình' } });
});
console.log(`Đơn đề xuất, dịch vụ nhân sự, nghỉ việc: ${made} đơn${failed ? `, bỏ qua ${failed}` : ''}.`);

const total = (await listEmployees(undefined, { limit: 1000, offset: 0 })).rows;
console.log(`Xong: ${total.filter((e) => e.status !== 'RESIGNED').length} người đang làm, ${total.filter((e) => e.status === 'RESIGNED').length} người đã nghỉ. Mật khẩu ${PASSWORD}.`);
await closeDb();
process.exit(0);
