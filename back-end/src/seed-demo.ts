import 'dotenv/config';
import { SYSTEM, type Actor } from './shared/actor.ts';
import { addDays, eachDay, setClock, today, weekday } from './shared/clock.ts';
import { closeDb, openDb } from './shared/db.ts';
import { loadSettings } from './shared/settings.ts';
import { createContainer } from './container.ts';
import { createUser } from './modules/core/services/account.service.ts';
import * as accounts from './modules/core/models/account.repo.ts';
import { loadActor } from './modules/core/index.ts';
import { insertPunch } from './modules/att/models/punch.repo.ts';

// Dữ liệu mẫu để xem thử hệ thống. Toàn bộ tên, công ty, số liệu đều là giả lập, phải xóa trước khi dùng thật.
const PASSWORD = 'Demo@123';

await openDb(process.env.DATABASE_URL || 'pglite://data/pglite');
await loadSettings();
const container = createContainer();
await container.seed();

const { org, employees } = container.modules.core.services;
const { calendar, scheduleService, processing, ot, adjustments } = container.modules.att.services;
const { balance, leaves, locations, onsite } = container.modules.lvo.services;
const { hiring, candidates, interviews, pipeline } = container.modules.rec.services;

if ((await employees.list({ ...SYSTEM, perms: { 'core.employee': { view: true, create: true, update: true, delete: false, approve: false, scope: 'ALL' } } }, { limit: 1, offset: 0 })).total) {
  console.log('Database đã có nhân viên, bỏ qua dữ liệu mẫu.');
  await closeDb();
  process.exit(0);
}

const actor: Actor = { ...SYSTEM, name: 'Dữ liệu mẫu', roles: ['HR', 'ADMIN'] };

await org.updateCompany(actor, { name: 'Công ty Cổ phần Future', taxCode: '0312345678', address: '12 Duy Tân, Cầu Giấy, Hà Nội', phone: '02437123456', email: 'lienhe@future.vn' });

const department = async (code: string, name: string, parentId: number | null = null) => (await org.createDepartment(actor, { code, name, parentId, headEmployeeId: null, description: null }))!;
const position = async (name: string) => (await org.createPosition(actor, { name, description: null }))!;
const board = await department('BGD', 'Ban Giám đốc');
const [engineering, sales, operations] = [await department('KT', 'Kỹ thuật', board.id), await department('KD', 'Kinh doanh', board.id), await department('VH', 'Vận hành', board.id)];
const [development, quality] = [await department('PTPM', 'Phát triển phần mềm', engineering.id), await department('KTCL', 'Kiểm thử chất lượng', engineering.id)];
const [northSales, southSales] = [await department('KDMB', 'Kinh doanh miền Bắc', sales.id), await department('KDMN', 'Kinh doanh miền Nam', sales.id)];
const [people, accounting] = [await department('NS', 'Nhân sự', operations.id), await department('TCKT', 'Tài chính kế toán', operations.id)];
const [director, developer, tester, salesman, hrOfficer, accountant, lead] = [await position('Giám đốc'), await position('Lập trình viên'), await position('Kiểm thử viên'), await position('Chuyên viên kinh doanh'), await position('Chuyên viên nhân sự'), await position('Kế toán viên'), await position('Trưởng nhóm')];

const roleIds = new Map((await accounts.systemRoles()).map((r) => [r.code, r.id]));

async function person(fullName: string, email: string, gender: string, departmentId: number, positionId: number, joinDate: string, roles: string[], managerId: number | null = null) {
  const row = await employees.create(actor, {
    fullName,
    gender,
    birthDate: '1994-06-15',
    nationalId: null,
    phone: `09${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`,
    workEmail: email,
    personalEmail: null,
    address: 'Hà Nội',
    joinDate,
    employeeType: 'OFFICIAL',
    officialDate: addDays(joinDate, 60),
    workType: 'FULL_TIME',
    hometown: 'Nam Định',
    nationality: 'Việt Nam',
    ethnicity: 'Kinh',
    maritalStatus: 'SINGLE',
    permanentAddress: 'Nam Định',
    educationLevel: 'BACHELOR',
    major: 'Quản trị kinh doanh',
    school: 'Đại học Kinh tế Quốc dân',
    departmentId,
    positionId,
    managerId,
  });
  await createUser({ employeeId: row.id, email, password: PASSWORD, mustChange: false, roleIds: roles.map((r) => roleIds.get(r)!) });
  return row;
}

const ceo = await person('Phan Thanh Tùng', 'tung.phan@future.vn', 'Nam', board.id, director.id, '2018-01-02', ['BOARD', 'EMPLOYEE']);
const techLead = await person('Trần Quốc Bảo', 'bao.tran@future.vn', 'Nam', engineering.id, lead.id, '2019-05-06', ['MANAGER', 'INTERVIEWER', 'EMPLOYEE'], ceo.id);
const salesLead = await person('Đỗ Khánh Linh', 'linh.do@future.vn', 'Nữ', sales.id, lead.id, '2021-03-01', ['MANAGER', 'EMPLOYEE'], ceo.id);
const opsLead = await person('Mai Hồng Nhung', 'nhung.mai@future.vn', 'Nữ', operations.id, lead.id, '2019-09-16', ['MANAGER', 'EMPLOYEE'], ceo.id);
const hr = await person('Lê Thu Hà', 'ha.le@future.vn', 'Nữ', people.id, hrOfficer.id, '2020-02-03', ['HR', 'EMPLOYEE'], opsLead.id);
const devLead = await person('Ngô Thanh Sơn', 'son.ngo@future.vn', 'Nam', development.id, lead.id, '2020-07-20', ['MANAGER', 'INTERVIEWER', 'EMPLOYEE'], techLead.id);

const team = [
  await person('Nguyễn Minh Anh', 'anh.nguyen@future.vn', 'Nữ', development.id, developer.id, '2022-08-01', ['EMPLOYEE'], techLead.id),
  await person('Phạm Đức Long', 'long.pham@future.vn', 'Nam', development.id, developer.id, '2023-02-13', ['EMPLOYEE'], techLead.id),
  await person('Vũ Hải Yến', 'yen.vu@future.vn', 'Nữ', quality.id, tester.id, '2023-09-04', ['EMPLOYEE'], techLead.id),
  await person('Đinh Gia Bách', 'bach.dinh@future.vn', 'Nam', development.id, developer.id, '2024-03-11', ['EMPLOYEE'], devLead.id),
  await person('Lương Mỹ Duyên', 'duyen.luong@future.vn', 'Nữ', development.id, developer.id, '2024-06-03', ['EMPLOYEE'], devLead.id),
  await person('Cao Nhật Minh', 'minh.cao@future.vn', 'Nam', quality.id, tester.id, '2025-02-17', ['EMPLOYEE'], techLead.id),
  await person('Hoàng Tuấn Kiệt', 'kiet.hoang@future.vn', 'Nam', northSales.id, salesman.id, '2022-11-07', ['EMPLOYEE'], salesLead.id),
  await person('Bùi Phương Thảo', 'thao.bui@future.vn', 'Nữ', southSales.id, salesman.id, '2024-01-15', ['EMPLOYEE'], salesLead.id),
  await person('Tô Hoài Nam', 'nam.to@future.vn', 'Nam', northSales.id, salesman.id, '2024-10-07', ['EMPLOYEE'], salesLead.id),
  await person('Trương Ngọc Mai', 'mai.truong@future.vn', 'Nữ', southSales.id, salesman.id, '2025-04-01', ['EMPLOYEE'], salesLead.id),
  await person('Hồ Thị Lan', 'lan.ho@future.vn', 'Nữ', accounting.id, accountant.id, '2021-08-09', ['EMPLOYEE'], opsLead.id),
];
const staff = [ceo, techLead, salesLead, opsLead, hr, devLead, ...team];

// Hợp đồng mẫu: vào làm từ 2025 ký có thời hạn 2 năm (Trương Ngọc Mai sắp hết hạn), còn lại không thời hạn.
// Tô Hoài Nam chưa có hợp đồng, để thấy trang Hồ sơ cần hoàn tất.
const { contracts } = container.modules.core.services;
for (const employee of staff.filter((e) => e.id !== team[8].id)) {
  const fixedTerm = employee.joinDate >= '2025-01-01';
  const endDate = employee.id === team[9].id ? addDays(today(), 25) : addDays(employee.joinDate, 730);
  await contracts.create(actor, { employeeId: employee.id, number: `HD-${employee.code}`, type: fixedTerm ? 'FIXED_TERM' : 'INDEFINITE', signedDate: employee.joinDate, startDate: employee.joinDate, endDate: fixedTerm ? endDate : null, note: null });
}

// Kiểm thử chất lượng và Kinh doanh miền Nam để trống Trưởng phòng, giống doanh nghiệp đang kiện toàn nhân sự.
const headOf = (unit: Awaited<ReturnType<typeof department>>, head: { id: number }) => org.updateDepartment(actor, unit.id, { name: unit.name, parentId: unit.parentId, headEmployeeId: head.id, description: null });
await headOf(board, ceo);
await headOf(engineering, techLead);
await headOf(sales, salesLead);
await headOf(operations, opsLead);
await headOf(people, hr);
await headOf(development, devLead);
await headOf(northSales, team[6]);
await headOf(accounting, team[10]);

const actorOf = async (email: string) => loadActor((await accounts.findUserByEmail(email))!);

await calendar.initYear(actor, Number(today().slice(0, 4)));
await balance.runDailyJobs();

const headOffice = await locations.create(actor, { name: 'Văn phòng Future', address: '12 Duy Tân, Cầu Giấy, Hà Nội', lat: 21.0306, lng: 105.7839, radius: 150, forAttendance: true });

// Lượt chấm giả lập từ đầu tháng (ít nhất 14 ngày, để biểu đồ 14 ngày luôn có số liệu) đến hôm qua, có vài ngày đi muộn và quên chấm cho giống thực tế.
const [punchStart] = [`${today().slice(0, 7)}-01`, addDays(today(), -14)].sort();
// Lịch tự sinh từ đầu kỳ công hiện tại; phần trước đó sinh thêm ở đây.
await scheduleService.generateFixed(null, punchStart, addDays(today(), -1));
for (const date of eachDay(punchStart, addDays(today(), -1))) {
  if (weekday(date) > 5) continue;
  for (const [index, employee] of staff.entries()) {
    const seed = (index * 7 + Number(date.slice(8))) % 11;
    const times = [seed === 3 ? '08:27' : '07:55', '12:02', '12:58', seed === 5 ? '16:40' : '17:04'];
    if (seed === 8) times.pop();
    for (const time of times) await insertPunch({ employeeId: employee.id, at: `${date} ${time}:00`, source: 'WEB', ip: '10.0.0.5', lat: headOffice.lat, lng: headOffice.lng, place: headOffice.name, distance: 20 + seed });
    setClock(`${addDays(date, 1)} 00:30:00`);
    await processing.processDay(employee.id, date);
    setClock(null);
  }
}

// Sáng nay có người đã chấm, có người đi muộn, có người chưa chấm, để trang đầu có số liệu.
if (weekday(today()) <= 5) {
  for (const [index, employee] of staff.entries()) {
    if (index % 7 === 3) continue;
    await insertPunch({ employeeId: employee.id, at: `${today()} ${index % 5 === 2 ? '08:24' : '07:52'}:00`, source: 'WEB', ip: '10.0.0.5', lat: headOffice.lat, lng: headOffice.lng, place: headOffice.name, distance: 18 });
    await processing.processDay(employee.id, today());
  }
}

const annual = (await leaves.types()).find((t) => t.code === 'P')!;
const anh = await actorOf('anh.nguyen@future.vn');
const long = await actorOf('long.pham@future.vn');
const yen = await actorOf('yen.vu@future.vn');
const bao = await actorOf('bao.tran@future.vn');
const ha = await actorOf('ha.le@future.vn');
// Phép cộng dồn theo tháng nên đầu năm gần như chưa có; cộng số dư đầu kỳ để nạp dữ liệu vào tháng nào cũng gửi được đơn phép năm.
for (const employee of staff) await balance.adjust(actor, { employeeId: employee.id, year: Number(today().slice(0, 4)), delta: 5, reason: 'Số dư đầu kỳ' });
// Ngày làm việc thứ n tính từ hôm nay.
const nextWorkday = (count: number) => {
  let date = today();
  for (let left = count; left > 0; ) {
    date = addDays(date, 1);
    if (weekday(date) <= 5) left -= 1;
  }
  return date;
};

const leaveInput = (date: string, reason: string) => ({ typeId: annual.id, fromDate: date, toDate: date, firstSession: 'ALL' as const, lastSession: 'ALL' as const, reason });
const approved = await leaves.createDefault(long, leaveInput(nextWorkday(3), 'Về quê có việc gia đình'));
await leaves.approve(bao, approved.id);
await leaves.createDefault(anh, leaveInput(nextWorkday(5), 'Đưa con đi khám'));
await leaves.createDefault(await actorOf('minh.cao@future.vn'), leaveInput(nextWorkday(4), 'Giải quyết thủ tục hành chính'));
await ot.createDefault(yen, { date: nextWorkday(1), startTime: '17:30', endTime: '19:30', reason: 'Kiểm thử trước khi phát hành' });

const yesterday = addDays(today(), -1);
const missing = (await container.modules.att.services.timesheet.dayDetail(ha, team[0].id, weekday(yesterday) <= 5 ? yesterday : addDays(today(), -3))).shifts[1];
if (missing) await adjustments.createDefault(anh, { date: missing.date, shiftId: missing.shiftId, kind: 'OUT', checkIn: null, checkOut: '17:00', reason: 'Quên chấm công cuối ngày' });

const office = await locations.create(bao, { name: 'Văn phòng khách hàng Hòa Phát', address: '39 Nguyễn Đình Chiểu, Hai Bà Trưng, Hà Nội', lat: 21.0129, lng: 105.8497, radius: 200 });
const trip = nextWorkday(2);
const { created: [visit] } = await onsite.createDefault(long, { kind: 'CUSTOMER', title: 'Triển khai hệ thống cho khách hàng', locationId: office.id, fromDate: trip, toDate: trip, purpose: 'Cài đặt và hướng dẫn sử dụng', memberIds: [] });
await onsite.approve(bao, visit.id);

// Onsite phải tạo trước ít nhất 1 ngày, nên lùi đồng hồ để có một chuyến đúng hôm nay cho màn GPS.
const realToday = today();
setClock(`${addDays(realToday, -2)} 09:00:00`);
const { created: [current] } = await onsite.createDefault(yen, { kind: 'TRAINING', title: 'Tập huấn kiểm thử tự động', locationId: office.id, fromDate: realToday, toDate: realToday, purpose: 'Tham gia khóa tập huấn', memberIds: [] });
await onsite.approve(bao, current.id);
setClock(null);

// Nhu cầu đi hết luồng: Trưởng phòng viết JD nháp, HR soạn tiêu chí, người tạo xác nhận, HR duyệt; vị trí mở ra có sẵn JD và tiêu chí.
const request = await hiring.createRequest(bao, {
  departmentId: engineering.id,
  positionId: developer.id,
  quantity: 2,
  reason: 'EXPAND',
  replacedEmployeeId: null,
  neededBy: addDays(today(), 60),
  summary: 'Cần 2 lập trình viên backend cho dự án mới',
  description: 'Xây dựng API cho sản phẩm nhân sự, phối hợp với đội giao diện.',
  requirements: 'Tối thiểu 2 năm kinh nghiệm backend, thành thạo SQL và REST API.',
  benefits: 'Lương cạnh tranh, 12 ngày phép năm, thưởng dự án.',
});
await hiring.saveRequestCriteria(ha, request.id, [
  { name: 'Kinh nghiệm Backend', groupName: 'Kinh nghiệm', level: 'Tối thiểu 2 năm', weight: 35, kind: 'REQUIRED', interviewOnly: false },
  { name: 'SQL', groupName: 'Kỹ năng chuyên môn', level: 'Khá', weight: 25, kind: 'REQUIRED', interviewOnly: false },
  { name: 'REST API', groupName: 'Kỹ năng chuyên môn', level: 'Có kinh nghiệm', weight: 15, kind: 'PREFERRED', interviewOnly: false },
  { name: 'Tiếng Anh', groupName: 'Ngoại ngữ', level: 'Đọc hiểu tài liệu', weight: 10, kind: 'PREFERRED', interviewOnly: false },
  { name: 'Giao tiếp, làm việc nhóm', groupName: 'Kỹ năng mềm', level: 'Trình bày rõ, phối hợp tốt', weight: 15, kind: 'PREFERRED', interviewOnly: true },
]);
await hiring.submitRequest(ha, request.id);
await hiring.confirmRequest(bao, request.id);
await hiring.approveRequest(ha, request.id);
const job = await hiring.createJob(ha, {
  title: 'Lập trình viên Backend',
  departmentId: engineering.id,
  positionId: developer.id,
  quantity: 2,
  description: null,
  requirements: null,
  benefits: null,
  deadline: addDays(today(), 30),
  ownerId: hr.id,
  requestId: request.id,
});
await hiring.saveQuestions(ha, job.id, [
  { question: 'Hãy kể về một API bạn thiết kế gần đây và cách bạn xử lý phân trang, lỗi.', expected: 'Nêu được cấu trúc tài nguyên, mã lỗi, phân trang.' },
  { question: 'Khi một truy vấn SQL chạy chậm, bạn kiểm tra theo các bước nào?', expected: 'EXPLAIN, chỉ mục, giảm dữ liệu trả về.' },
]);
await hiring.changeJobStatus(ha, job.id, 'OPEN');

const cv = (name: string) => ({ buffer: Buffer.from('%PDF-1.4 CV mẫu'), originalname: `${name}.pdf`, mimetype: 'application/pdf', size: 16 }) as Express.Multer.File;
const applicant = async (fullName: string, email: string, source: string) =>
  candidates.create(ha, job.id, { fullName, email, phone: null, source, referrerId: null, consent: true, retainConsent: true, note: null }, cv(email), false);

await applicant('Đặng Hoàng Nam', 'nam.dang@ungvien.vn', 'LinkedIn');
await applicant('Ngô Bảo Châu Anh', 'chauanh.ngo@ungvien.vn', 'Trang tuyển dụng');
const screened = await applicant('Lý Gia Huy', 'huy.ly@ungvien.vn', 'Giới thiệu nội bộ');
await pipeline.move(ha, screened.id, 'SCREENING');
const finalist = await applicant('Tạ Minh Khôi', 'khoi.ta@ungvien.vn', 'LinkedIn');
await pipeline.move(ha, finalist.id, 'SCREENING');
await pipeline.move(ha, finalist.id, 'INTERVIEW');
const offered = await applicant('Vương Thùy Dung', 'dung.vuong@ungvien.vn', 'Giới thiệu nội bộ');
await pipeline.move(ha, offered.id, 'SCREENING');
await pipeline.move(ha, offered.id, 'INTERVIEW');
// Sang Đề nghị cần ít nhất 1 vòng phỏng vấn đạt, nên tạo một vòng đã diễn ra.
const passed = await interviews.create(ha, offered.id, { name: 'Phỏng vấn kỹ thuật', startAt: `${addDays(today(), -3)} 09:00:00`, durationMinutes: 60, mode: 'ONSITE', location: 'Phòng họp tầng 3', link: null, interviewerIds: [techLead.id], force: false });
await interviews.recordResult(ha, passed.id, { result: 'PASS', note: 'Nắm chắc SQL và thiết kế API.', force: true, forceReason: 'Dữ liệu mẫu: vòng ghi kết quả trước khi có phiếu.' });
await pipeline.move(ha, offered.id, 'OFFER');
const upcoming = await interviews.create(ha, finalist.id, { name: 'Phỏng vấn kỹ thuật', startAt: `${nextWorkday(1)} 14:00:00`, durationMinutes: 60, mode: 'ONSITE', location: 'Phòng họp tầng 3', link: null, interviewerIds: [techLead.id], force: false });
await interviews.assignScorecards(ha, upcoming.id);

console.log(`Đã tạo dữ liệu mẫu. Đăng nhập bằng mật khẩu ${PASSWORD}:`);
console.log('  Ban giám đốc: tung.phan@future.vn');
console.log('  HR:       ha.le@future.vn');
console.log('  Manager:  bao.tran@future.vn');
console.log('  Employee: anh.nguyen@future.vn');
await closeDb();
process.exit(0);
