import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setClock } from '../src/shared/clock.ts';
import { has } from '../src/modules/core/index.ts';
import { otLevel } from '../src/modules/att/models/policy.ts';
import * as punches from '../src/modules/att/models/punch.repo.ts';
import * as otRequests from '../src/modules/att/models/request.repo.ts';
import * as leaveRepo from '../src/modules/lvo/models/leave.repo.ts';
import * as onsiteRepo from '../src/modules/lvo/models/onsite.repo.ts';
import { TENURE_BANDS, tenureBand, turnoverRate } from '../src/modules/core/models/workforce.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture, SYSTEM_HR } from './helpers.ts';

// Báo cáo theo kỳ (quyết định của chủ dự án 18/11/2026): Nhân sự, Chấm công và OT, Phép và vắng mặt.
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
let sales: { id: number; name: string };
let empty: { id: number; name: string };
let locationId: number;

const MONDAY = '2026-11-02';
const OFFICE = { lat: 21.0285, lng: 105.8542, accuracy: 20 };
const NOVEMBER = { from: '2026-11-01', to: '2026-11-30' };

const core = () => c.modules.core.services;
const att = () => c.modules.att.services;
const lvo = () => c.modules.lvo.services;

const staff = () => actorOf('staff@test.vn');
const hr = () => actorOf('hr@test.vn');
const manager = () => actorOf('manager@test.vn');
const board = () => actorOf('board@test.vn');
const admin = () => actorOf('admin@hrm.local');

async function punchAt(date: string, times: string[]) {
  for (const time of times) {
    setClock(`${date} ${time}:00`);
    await att().punchService.webPunch(await staff(), '10.0.0.5', OFFICE);
  }
}

before(async () => {
  setClock(`${MONDAY} 07:00:00`);
  c = await boot();
  f = await orgFixture(c);
  await f.person('board@test.vn', 'BOARD');
  sales = (await core().org.createDepartment(SYSTEM_HR, { code: 'KD', name: 'Kinh doanh', parentId: null, headEmployeeId: null, description: null }))!;
  empty = (await core().org.createDepartment(SYSTEM_HR, { code: 'TRONG', name: 'Phòng chưa có người', parentId: null, headEmployeeId: null, description: null }))!;
  locationId = (await lvo().locations.create(SYSTEM_HR, { name: 'Văn phòng', address: '1 Tràng Tiền, Hà Nội', lat: OFFICE.lat, lng: OFFICE.lng, radius: 150, forAttendance: true }))!.id;
});
after(async () => {
  setClock(null);
  await closeDb();
});

test('Quyền xem: nhân sự chỉ HR, Ban giám đốc và Admin; chấm công và phép thêm Manager (nhân viên dưới quyền); Employee không có', async () => {
  const grants = async (key: string) => ({
    hr: has(await hr(), key),
    board: has(await board(), key),
    manager: has(await manager(), key),
    staff: has(await staff(), key),
    admin: has(await admin(), key),
  });
  assert.deepEqual(await grants('core.report'), { hr: true, board: true, manager: false, staff: false, admin: true });
  for (const key of ['att.report', 'lvo.report']) assert.deepEqual(await grants(key), { hr: true, board: true, manager: true, staff: false, admin: true }, key);
  assert.equal((await manager()).perms['att.report'].scope, 'TEAM');
  assert.equal((await manager()).perms['lvo.report'].scope, 'TEAM');
  assert.equal((await board()).perms['att.report'].scope, 'ALL');
});

test('Công thức: tỷ lệ nghỉ việc theo số nhân sự bình quân, thâm niên chia nhóm, làm thêm giờ so với giới hạn', () => {
  assert.equal(turnoverRate(2, 18, 22), 10);
  assert.equal(turnoverRate(1, 0, 0), null);
  assert.deepEqual(['2026-06-01', '2025-01-01', '2023-01-01', '2020-01-01'].map((d) => tenureBand(d, '2026-11-18')), [...TENURE_BANDS]);
  const limits = { month: 40, year: 200, percent: 80 };
  assert.equal(otLevel({ monthHours: 31, yearHours: 100 }, limits), 'OK');
  assert.equal(otLevel({ monthHours: 32, yearHours: 100 }, limits), 'NEAR');
  assert.equal(otLevel({ monthHours: 10, yearHours: 200 }, limits), 'OVER');
  assert.equal(otLevel({ monthHours: 100, yearHours: 100 }, { month: 0, year: 0, percent: 80 }), 'OK');
});

test('Nhân sự: đầu kỳ, cuối kỳ, vào, nghỉ, điều chuyển và tỷ lệ nghỉ việc; phòng ban lùi đúng theo ngày', async () => {
  await f.person('newcomer@test.vn', 'EMPLOYEE', { joinDate: '2026-11-05', workType: 'PART_TIME' });
  const leaver = await f.person('leaver@test.vn', 'EMPLOYEE');
  await core().employees.changeStatus(await hr(), leaver.id, { action: 'RESIGN', date: MONDAY, reason: 'Xin nghỉ', headReplacementId: null, managerReplacementId: null });
  await core().employees.createTransfer(await hr(), f.staff.id, { departmentId: sales.id, positionId: null, managerId: null, changeManager: false, effectiveDate: MONDAY, reason: 'Chuyển sang kinh doanh' });

  setClock('2026-12-01 09:00:00');
  const report = await core().workforceReport.report(await hr(), NOVEMBER.from, NOVEMBER.to);
  const october = await core().workforceReport.report(await hr(), '2026-10-01', '2026-10-31');
  setClock(`${MONDAY} 09:00:00`);

  const { totals } = report;
  assert.equal(totals.joined, 1);
  assert.equal(totals.left, 1);
  assert.equal(totals.transfers, 1);
  assert.equal(totals.end, totals.start + totals.joined - totals.left);
  assert.equal(totals.turnoverRate, turnoverRate(1, totals.start, totals.end));

  const technical = report.departments.find((d) => d.name === f.department.name)!;
  const kd = report.departments.find((d) => d.name === sales.name)!;
  assert.deepEqual([kd.start, kd.end, kd.moveIn, kd.moveOut], [0, 1, 1, 0]);
  assert.equal(technical.moveOut, 1);
  assert.equal(technical.left, 1);
  assert.equal(technical.joined, 1);
  for (const key of ['start', 'end', 'joined', 'left'] as const) assert.equal(report.departments.reduce((sum, d) => sum + d[key], 0), totals[key], key);

  // Kỳ trước lần điều chuyển: nhân viên còn ở phòng cũ, phòng mới chưa có ai.
  assert.equal(october.departments.find((d) => d.name === sales.name), undefined);
  assert.equal(october.departments.find((d) => d.name === f.department.name)!.end, october.totals.end);

  assert.equal(report.joiners.length, 1);
  assert.equal(report.joiners[0].date, '2026-11-05');
  assert.equal(report.leavers[0].reason, 'Xin nghỉ');
  assert.equal(report.leavers[0].departmentName, f.department.name);
  assert.equal(report.structure.workTypes.find((w) => w.label === 'Bán thời gian')?.count, 1);
  for (const group of [report.structure.departments, report.structure.workTypes, report.structure.tenure]) assert.equal(group.reduce((sum, g) => sum + g.count, 0), totals.end);

  // Dữ liệu chi tiết cho pivot: cộng theo phòng trong tháng 11 khớp bảng theo phòng ban; người đổi phòng có dòng ở cả hai phòng.
  const november = report.facts.filter((r) => r.month === '2026-11');
  for (const key of ['start', 'end', 'joined', 'left', 'moveIn', 'moveOut'] as const) {
    for (const d of report.departments) assert.equal(november.filter((r) => r.department === d.name).reduce((sum, r) => sum + r[key], 0), d[key], `${d.name} ${key}`);
  }
  assert.equal(november.find((r) => r.joined)?.workType, 'Bán thời gian');
  await expectCode('VALIDATION', () => core().workforceReport.facts('2025-01-01', '2026-11-30'));
});

test('Nhân sự: hợp đồng và thử việc sắp hết hạn trong 90 ngày, kể cả hợp đồng đã hết hạn chưa ký tiếp', async () => {
  const person = await f.person('probation@test.vn', 'EMPLOYEE', { joinDate: '2026-10-01', employeeType: 'PROBATION' });
  await core().contracts.create(await hr(), { employeeId: person.id, number: 'HD-TV', type: 'PROBATION', signedDate: '2026-10-01', startDate: '2026-10-01', endDate: '2026-12-01', note: null, limitReason: 'Vị trí quản lý' });
  await core().contracts.create(await hr(), { employeeId: f.hr.id, number: 'HD-HET', type: 'FIXED_TERM', signedDate: '2026-01-01', startDate: '2026-01-01', endDate: '2026-10-15', note: null });
  await core().contracts.create(await hr(), { employeeId: f.manager.id, number: 'HD-XA', type: 'FIXED_TERM', signedDate: '2026-01-01', startDate: '2026-01-01', endDate: '2027-06-30', note: null });

  const report = await core().workforceReport.report(await board(), NOVEMBER.from, NOVEMBER.to);
  assert.deepEqual(report.expiring.map((e) => [e.number, e.status]), [['HD-HET', 'EXPIRED'], ['HD-TV', 'EXPIRING']]);
  assert.equal(report.expiring[1].type, 'PROBATION');
  assert.equal(report.expiring[1].daysLeft, 29);
});

test('Chấm công và làm thêm giờ: mỗi người một dòng, công theo loại đơn, làm thêm đã duyệt và thực tế, cảnh báo lũy kế so với giới hạn', async () => {
  // Thứ 2 đủ công; thứ 3 đi muộn ca sáng; thứ 4 nghỉ không lương đã duyệt; thứ 5 và 6 vắng.
  const leave = await lvo().leaves.createDefault(await staff(), { typeId: (await lvo().leaves.types()).find((t) => t.code === 'KL')!.id, fromDate: '2026-11-04', toDate: '2026-11-04', firstSession: 'ALL', lastSession: 'ALL', reason: 'Việc gia đình riêng tư' });
  await lvo().leaves.approve(await manager(), leave.id);
  await punchAt('2026-11-02', ['07:55', '12:01', '12:58', '17:05']);
  await punchAt('2026-11-03', ['08:20', '12:00', '13:00', '17:00']);
  setClock('2026-11-09 07:00:00');
  for (const date of ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06']) await att().processing.processDay(f.staff.id, date);

  await punches.replaceOtActuals(f.staff.id, '2026-11-05', [{ requestId: null, minutes: 38 * 60, otType: 'WORKDAY' }]);
  await otRequests.insertOt({ code: 'OT-REPORT-1', employeeId: f.staff.id, date: '2026-11-05', startTime: '18:00', endTime: '20:30', reason: 'Kịp tiến độ dự án', status: 'APPROVED' });

  const filter = { from: '2026-11-01', to: '2026-11-08' };
  const report = await att().periodReport.report(await hr(), filter);
  const row = report.people.find((p) => p.employeeId === f.staff.id)!;
  const sheet = (await att().timesheet.list(await hr(), filter)).find((r) => r.employeeId === f.staff.id)!;

  assert.equal(row.standard, 5);
  assert.equal(row.actual, sheet.actual);
  assert.equal(row.lateCount, 1);
  assert.equal(row.absentValue, 2);
  assert.deepEqual(row.leaveByCode, { KL: 1 });
  assert.equal(row.otApproved, 2.5);
  assert.equal(row.otActual, 38);
  assert.equal(report.month, '2026-11');
  assert.deepEqual(report.leaveTypes, [{ code: 'KL', name: 'Nghỉ không lương' }]);
  // Mặc định giới hạn 40 giờ mỗi tháng, cảnh báo từ 80%: 38 giờ là gần chạm, 41 giờ là vượt.
  assert.equal(row.level, 'NEAR');
  await punches.replaceOtActuals(f.staff.id, '2026-11-06', [{ requestId: null, minutes: 3 * 60, otType: 'WORKDAY' }]);
  assert.equal((await att().periodReport.report(await hr(), filter)).people.find((p) => p.employeeId === f.staff.id)!.level, 'OVER');

  // Dòng tổng theo phòng cộng lại bằng toàn bộ.
  const total = report.total;
  assert.equal(report.departments.reduce((sum, d) => sum + d.standard, 0), total.standard);
  assert.equal(report.departments.reduce((sum, d) => sum + d.leaveByCode.KL, 0), total.leaveByCode.KL);
  assert.equal(total.nearLimit, 1);

  // Dữ liệu chi tiết theo kỳ: hai kỳ 10 và 11 (kỳ 11 đang chạy, cắt đến hết hôm qua); kỳ 11 khớp dòng của bảng.
  const facts = (await att().periodReport.report(await hr(), { from: '2026-10-01', to: '2026-11-30' })).facts;
  assert.deepEqual([...new Set(facts.map((r) => r.period))], ['2026-10-01', '2026-11-01']);
  const novemberFact = facts.find((r) => r.period === '2026-11-01' && r.employee.includes(f.staff.code))!;
  const novemberRow = (await att().periodReport.report(await hr(), { from: '2026-11-01', to: '2026-11-30' })).people.find((p) => p.employeeId === f.staff.id)!;
  for (const key of ['standard', 'actual', 'lateCount', 'absentValue', 'otApproved', 'otActual'] as const) assert.equal(novemberFact[key], novemberRow[key], key);
  assert.deepEqual(novemberFact.leaveByCode, { KL: 1 });
  await expectCode('VALIDATION', async () => att().periodReport.report(await hr(), { from: '2025-01-01', to: '2026-11-30' }));

  const file = await att().periodReport.exportExcel(await hr(), filter);
  assert.ok(Buffer.isBuffer(file) && file.length > 500);
});

test('Chấm công và làm thêm giờ: Manager chỉ thấy nhân viên dưới quyền, Ban giám đốc thấy cả công ty, Employee không có quyền', async () => {
  const filter = { from: '2026-11-01', to: '2026-11-08' };
  const ids = async (actor: Awaited<ReturnType<typeof hr>>) => (await att().periodReport.report(actor, filter)).people.map((p) => p.employeeId).sort();
  assert.deepEqual(await ids(await manager()), [f.manager.id, f.staff.id].sort());
  assert.ok((await ids(await board())).includes(f.hr.id));
  assert.deepEqual(await ids(await hr()), await ids(await board()));
  const onlyKd = await att().periodReport.report(await hr(), { ...filter, departmentId: sales.id });
  assert.deepEqual(onlyKd.people.map((p) => p.departmentName), [sales.name]);
});

test('Phép và vắng mặt: số dư từng người, phép năm trước chuyển sang sắp hết hạn, ngày nghỉ theo tháng và loại đơn; đào tạo, công tác tách mục làm việc ngoài văn phòng', async () => {
  const balance = await lvo().balance.ensureBalance(f.staff.id, 2026);
  await leaveRepo.updateBalance(balance.id, { carry: 3, carryExpiry: '2026-11-20' });
  const training = (await lvo().leaves.types()).find((t) => t.code === 'DT')!;
  await leaveRepo.insertRequest({ code: 'NP-REPORT-DT', employeeId: f.staff.id, typeId: training.id, fromDate: '2026-11-05', toDate: '2026-11-05', days: 1, reason: 'Khóa học', status: 'APPROVED' }, [{ date: '2026-11-05', session: 'ALL', value: 1 }]);
  await onsiteRepo.insertOnsite({ code: 'ON-REPORT-1', employeeId: f.staff.id, kind: 'CUSTOMER', title: 'Khảo sát khách hàng', locationId, fromDate: '2026-11-02', toDate: '2026-11-04', purpose: 'Khảo sát', status: 'APPROVED' }, [f.staff.id]);

  const report = await lvo().leaveReport.report(await hr(), 2026);
  const row = report.balances.find((b) => b.employeeId === f.staff.id)!;
  assert.equal(row.carryLeft, 3);
  assert.equal(row.carryExpiry, '2026-11-20');
  assert.equal(row.carryExpiring, true);
  assert.equal(row.available, (await lvo().balance.myBalance(await hr(), f.staff.id, 2026)).available);
  assert.equal(report.totals.carryExpiring, 1);

  // Tháng 11: nghỉ không lương 1 ngày (04/11). Đào tạo (05/11) và Onsite 3 ngày làm việc (02, 03, 04/11) là đi làm, không tính nghỉ.
  const november = report.months[10];
  assert.equal(november.month, '2026-11');
  assert.deepEqual(november.byType, { KL: 1 });
  assert.equal(november.total, 1);
  assert.deepEqual(report.types.map((t) => t.code), ['KL']);
  assert.equal(report.months[9].total, 0);
  assert.deepEqual(report.away.months[10].byType, { DT: 1, ONSITE: 3 });
  assert.equal(report.away.months[10].total, 4);
  assert.deepEqual(report.away.types.map((t) => t.code), ['DT', 'ONSITE']);
  // Dữ liệu chi tiết theo người, tháng, loại đơn cộng lại bằng biểu đồ.
  const sumBy = (facts: typeof report.facts) => Object.fromEntries([...new Set(facts.map((r) => r.typeCode))].map((code) => [code, facts.filter((r) => r.typeCode === code).reduce((sum, r) => sum + r.days, 0)]));
  const nov = report.facts.filter((r) => r.month === '2026-11');
  assert.deepEqual(sumBy(nov), { KL: 1 });
  assert.deepEqual(sumBy(report.away.facts.filter((r) => r.month === '2026-11')), { DT: 1, ONSITE: 3 });
  assert.ok(nov.every((r) => r.employee.includes(f.staff.code)));
});

test('Phép và vắng mặt: Manager chỉ thấy nhân viên dưới quyền, lọc phòng ban, công tác không tính ngày nghỉ hằng tuần', async () => {
  await onsiteRepo.insertOnsite({ code: 'ON-REPORT-2', employeeId: f.hr.id, kind: 'CONFERENCE', title: 'Hội nghị', locationId, fromDate: '2026-11-06', toDate: '2026-11-09', purpose: 'Hội nghị', status: 'APPROVED' }, [f.hr.id]);
  const all = await lvo().leaveReport.report(await hr(), 2026);
  // 06/11 (thứ 6) và 09/11 (thứ 2) là 2 ngày làm việc; 07, 08/11 là cuối tuần.
  assert.equal(all.away.months[10].byType.ONSITE, 5);
  const team = await lvo().leaveReport.report(await manager(), 2026);
  assert.equal(team.away.months[10].byType.ONSITE, 3);
  assert.ok(team.balances.every((b) => [f.manager.id, f.staff.id].includes(b.employeeId)));
  const none = await lvo().leaveReport.report(await hr(), 2026, empty.id);
  assert.equal(none.months[10].total, 0);
  assert.equal(none.away.months[10].total, 0);
  assert.deepEqual(none.balances, []);
  // Nhân viên đã chuyển sang Kinh doanh nên chỉ phòng đó thấy phép và Onsite của họ.
  const kd = await lvo().leaveReport.report(await hr(), 2026, sales.id);
  assert.deepEqual(kd.balances.map((b) => b.employeeId), [f.staff.id]);
  assert.equal(kd.away.months[10].byType.ONSITE, 3);
});
