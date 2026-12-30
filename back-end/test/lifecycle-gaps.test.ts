import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setClock } from '../src/shared/clock.ts';
import { db } from '../src/shared/db.ts';
import { notifications } from '../src/shared/schema.ts';
import { saveSetting } from '../src/shared/settings.ts';
import * as punches from '../src/modules/att/models/punch.repo.ts';
import { contractWarnings, fullySuspendedMonths, resignNoticeDays } from '../src/modules/core/models/policy.ts';
import type { StatusChange } from '../src/modules/core/services/employee.service.ts';
import { defaultHolidays } from '../src/modules/att/models/policy.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture, sendOt, sendResignation, SYSTEM_HR } from './helpers.ts';

// Lỗ hổng nghiệp vụ quanh vòng đời nhân viên (chủ dự án chốt 30/12/2026).
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
const OFFICE = { lat: 21.0285, lng: 105.8542, accuracy: 20 };
const core = () => c.modules.core.services;
const att = () => c.modules.att.services;
const lvo = () => c.modules.lvo.services;
const hr = () => actorOf('hr@test.vn');
const status = (id: number, change: StatusChange) => core().employees.changeStatus(SYSTEM_HR, id, change);
const resign = (date: string): StatusChange => ({ action: 'RESIGN', date, reason: 'Chuyển việc', headReplacementId: null, managerReplacementId: null });
const detail = async (id: number) => core().employees.detail(await hr(), id);
const statusOn = async (id: number, date: string) => {
  await att().processing.processDay(id, date);
  return [...new Set((await punches.resultsOfDay(id, date)).map((r) => r.result.status))];
};
const balanceOf = async (id: number, year: number) => lvo().balance.myBalance(await hr(), id, year);
const typeId = async (code: string) => (await lvo().leaves.types()).find((t) => t.code === code)!.id;
const newDay = async (date: string) => {
  setClock(`${date} 09:00:00`);
  await core().employees.runDailyJobs();
  await att().scheduleService.runDailyJobs();
  await lvo().balance.runDailyJobs();
};

before(async () => {
  setClock('2026-10-05 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  await lvo().balance.runDailyJobs();
  await lvo().locations.create(SYSTEM_HR, { name: 'Văn phòng', address: '1 Tràng Tiền', lat: OFFICE.lat, lng: OFFICE.lng, radius: 150, forAttendance: true });
});
after(async () => {
  setClock(null);
  await closeDb();
});

test('Tháng tạm nghỉ trọn: chỉ đếm tháng mọi ngày đều nằm trong các đợt tạm nghỉ', () => {
  assert.equal(fullySuspendedMonths([{ from: '2026-02-01', to: '2026-04-15' }], 2026, 1, 12), 2);
  assert.equal(fullySuspendedMonths([{ from: '2026-02-01', to: '2026-02-10' }, { from: '2026-02-11', to: '2026-02-28' }], 2026, 1, 12), 1);
});

test('Ngày lễ có 24/11 từ năm 2026; tạo lại năm đã khởi tạo chỉ thêm ngày còn thiếu', async () => {
  assert.ok(!defaultHolidays(2025).some((h) => h.fromDate === '2025-11-24'));
  await att().calendar.initYear(SYSTEM_HR, 2028);
  const day = (await att().calendar.view(2028)).periods.find((p) => p.fromDate === '2028-11-24')!;
  await expectCode('VALIDATION', () => att().calendar.initYear(SYSTEM_HR, 2028));
  await att().calendar.deletePeriod(SYSTEM_HR, day.id);
  assert.deepEqual((await att().calendar.view(2028)).missing, ['Ngày Văn hóa Việt Nam']);
  const count = (await att().calendar.view(2028)).periods.length;
  assert.equal((await att().calendar.initYear(SYSTEM_HR, 2028)).length, count + 1);
});

test('Đi làm ngày lễ: tạo được đơn làm thêm giờ trùng ca, công lễ giữ nguyên, giờ làm vào làm thêm ngày lễ', async () => {
  const person = await f.person('le@test.vn', 'EMPLOYEE', { managerId: f.manager.id });
  await att().calendar.createPeriod(SYSTEM_HR, { name: 'Lễ thử', type: 'HOLIDAY', fromDate: '2026-10-07', toDate: '2026-10-07', note: null });
  const me = await actorOf('le@test.vn');
  await expectCode('MSG-ATT-04', () => sendOt(c, me, { date: '2026-10-08', startTime: '08:00', endTime: '12:00', reason: 'Trùng ca ngày thường' }));
  const [ot] = await sendOt(c, me, { date: '2026-10-07', startTime: '08:00', endTime: '12:00', reason: 'Trực lễ' });
  await att().ot.approve(await actorOf('manager@test.vn'), ot.id);
  for (const time of ['08:00', '12:00']) {
    setClock(`2026-10-07 ${time}:00`);
    await att().punchService.webPunch(me, '10.0.0.5', OFFICE);
  }
  setClock('2026-10-08 07:00:00');
  const row = (await att().timesheet.list(await hr(), { from: '2026-10-07', to: '2026-10-07' })).find((r) => r.employeeId === person.id)!;
  assert.deepEqual([row.holiday, row.worked, row.ot.HOLIDAY], [1, 0, 4]);
  // Không cần duyệt trước: giờ có mặt trong ngày lễ đều là làm thêm.
  await saveSetting('att.ot_pre_approval', false);
  await att().processing.processDay(person.id, '2026-10-07');
  assert.equal((await punches.otActualsInRange([person.id], '2026-10-07', '2026-10-07'))[0].minutes, 240);
  await saveSetting('att.ot_pre_approval', true);
});

test('Người nghỉ việc vẫn có trong bảng công của kỳ họ còn làm, không có ở kỳ sau', async () => {
  setClock('2026-10-12 09:00:00');
  const person = await f.person('roi@test.vn', 'EMPLOYEE', { managerId: f.manager.id });
  await status(person.id, resign('2026-10-20'));
  await newDay('2026-11-02');
  assert.equal((await detail(person.id)).status, 'RESIGNED');
  const has = async (email: string, from: string, to: string) => (await att().timesheet.list(await actorOf(email), { from, to })).some((r) => r.employeeId === person.id);
  assert.deepEqual([await has('hr@test.vn', '2026-10-01', '2026-10-31'), await has('manager@test.vn', '2026-10-01', '2026-10-31')], [true, true]);
  assert.deepEqual([await has('hr@test.vn', '2026-11-01', '2026-11-30'), await has('manager@test.vn', '2026-11-01', '2026-11-30')], [false, false]);
  const matrix = await att().timesheet.matrix(await hr(), { from: '2026-10-01', to: '2026-10-31', departmentId: f.department.id });
  assert.ok(matrix.rows.some((r) => r.employeeId === person.id));
});

test('Tạm nghỉ: đúng ngày mới đổi trạng thái, ghi nghỉ không lương, tháng nghỉ trọn không cấp phép, đi làm lại sớm vẫn giữ', async () => {
  setClock('2026-11-02 09:00:00');
  const person = await f.person('nghi@test.vn', 'EMPLOYEE', { managerId: f.manager.id });
  await lvo().balance.runDailyJobs();
  await expectCode('VALIDATION', () => status(person.id, { action: 'SUSPEND', from: '2026-11-20', to: '2026-11-10', reason: 'Sai ngày' }));
  await status(person.id, { action: 'SUSPEND', from: '2026-11-16', to: '2027-02-15', reason: 'Việc riêng' });
  assert.equal((await detail(person.id)).status, 'ACTIVE');
  await expectCode('VALIDATION', () => status(person.id, { action: 'SUSPEND', from: '2026-12-01', to: '2026-12-10', reason: 'Trùng' }));
  await status(person.id, { action: 'CANCEL_SUSPEND', reason: 'Đổi ngày' });
  await expectCode('VALIDATION', () => status(person.id, { action: 'CANCEL_SUSPEND', reason: 'Không còn' }));
  await status(person.id, { action: 'SUSPEND', from: '2026-11-16', to: '2027-02-15', reason: 'Việc riêng' });

  await newDay('2026-11-18');
  assert.equal((await detail(person.id)).status, 'ON_LEAVE');
  assert.deepEqual([await statusOn(person.id, '2026-11-13'), await statusOn(person.id, '2026-11-17')], [['ABSENT'], ['UNPAID']]);
  const granted = (await balanceOf(person.id, 2026)).granted;
  await newDay('2026-12-02');
  assert.equal((await balanceOf(person.id, 2026)).granted, granted);
  await newDay('2027-01-04');
  assert.equal((await balanceOf(person.id, 2027)).granted, 0);
  await status(person.id, { action: 'RESUME', reason: 'Quay lại sớm' });
  await newDay('2027-02-02');
  assert.equal((await balanceOf(person.id, 2027)).granted, 2);
  assert.deepEqual([await statusOn(person.id, '2026-12-29'), await statusOn(person.id, '2027-01-05')], [['UNPAID'], ['ABSENT']]);
});

test('Hủy ngày nghỉ việc đã hẹn: người đó làm tiếp, lịch sinh lại; đã nghỉ rồi thì không hủy được', async () => {
  setClock('2027-02-02 09:00:00');
  const person = await f.person('rut@test.vn', 'EMPLOYEE', { managerId: f.manager.id });
  await expectCode('VALIDATION', () => status(person.id, { action: 'CANCEL_RESIGN', reason: 'Chưa có' }));
  const leave = await lvo().leaves.createDefault(await hr(), { typeId: await typeId('KL'), fromDate: '2027-02-08', toDate: '2027-02-19', firstSession: 'ALL', lastSession: 'ALL', reason: 'Việc riêng' }, { employeeId: person.id, autoApprove: true });
  const days = async () => (await lvo().leaves.detail(await hr(), leave.id)).request.days;
  await status(person.id, resign('2027-02-12'));
  assert.equal(await days(), 5);
  await status(person.id, { action: 'CANCEL_RESIGN', reason: 'Đổi ý' });
  assert.equal(await days(), 10);
  await newDay('2027-02-15');
  const row = await detail(person.id);
  assert.deepEqual([row.status, row.resignDate], ['ACTIVE', null]);
  await status(person.id, resign('2027-02-10'));
  await expectCode('INVALID_STATE', () => status(person.id, { action: 'CANCEL_RESIGN', reason: 'Muộn rồi' }));
});

test('Tuyển lại: thâm niên và phép tính từ ngày vào làm mới, tài khoản mở khóa, ngày cũ còn trong lịch sử', async () => {
  setClock('2027-02-15 09:00:00');
  const person = await f.person('lai@test.vn', 'EMPLOYEE', { managerId: f.manager.id });
  await lvo().balance.runDailyJobs();
  await lvo().balance.adjust(await hr(), { employeeId: person.id, year: 2027, delta: 7, reason: 'Số dư thử' });
  await status(person.id, resign('2027-02-12'));
  assert.equal((await detail(person.id)).account?.status, 'LOCKED');
  await newDay('2027-05-10');
  await expectCode('VALIDATION', () => status(person.id, { action: 'REHIRE', joinDate: '2027-02-12', reason: 'Trùng ngày nghỉ' }));
  await status(person.id, { action: 'REHIRE', joinDate: '2027-05-10', reason: 'Quay lại' });
  const row = await detail(person.id);
  assert.deepEqual([row.status, row.joinDate, row.seniority, row.account?.status], ['ACTIVE', '2027-05-10', { years: 0, months: 0 }, 'ACTIVE']);
  const balance = await balanceOf(person.id, 2027);
  assert.deepEqual([balance.yearTotal, balance.granted, balance.available], [8, 1, 1]);
  assert.ok((await core().employees.history(await hr(), person.id)).some((h) => h.field === 'Ngày vào làm' && h.oldValue === '2024-01-02'));
});

test('Nghỉ việc: số ngày phải báo trước theo loại hợp đồng, tính từ ngày gửi đơn; phép chưa nghỉ theo số tháng đã làm', async () => {
  assert.deepEqual(
    [
      resignNoticeDays({ type: 'INDEFINITE', startDate: '2027-01-01', endDate: null }),
      resignNoticeDays({ type: 'FIXED_TERM', startDate: '2027-01-01', endDate: '2027-12-31' }),
      resignNoticeDays({ type: 'FIXED_TERM', startDate: '2027-01-01', endDate: '2027-12-30' }),
      resignNoticeDays({ type: 'PROBATION', startDate: '2027-01-01', endDate: '2027-02-28' }),
    ],
    [45, 30, 3, 0],
  );
  setClock('2027-05-10 09:00:00');
  const person = await f.person('bao@test.vn', 'EMPLOYEE', { managerId: f.manager.id });
  await lvo().balance.runDailyJobs();
  await core().contracts.create(SYSTEM_HR, { employeeId: person.id, number: 'HD-BAO', type: 'INDEFINITE', signedDate: '2024-01-02', startDate: '2024-01-02', endDate: null, note: null });
  await sendResignation(core(), await actorOf('bao@test.vn'), '2027-06-20', 'Chuyển việc');
  setClock('2027-05-20 09:00:00');
  await lvo().leaves.createDefault(await hr(), { typeId: await typeId('P'), fromDate: '2027-05-24', toDate: '2027-05-25', firstSession: 'ALL', lastSession: 'ALL', reason: 'Việc riêng' }, { employeeId: person.id, autoApprove: true });
  // Sáu tháng được 6 ngày, đã nghỉ 2 ngày; nghỉ ngày 20/06 tính đủ tháng 6.
  assert.deepEqual(await core().offboarding.resignationSummary(person.id, '2027-06-20'), { required: 45, given: 41, noticedFrom: '2027-05-10', short: true, leaveLeft: 4 });
  // Nghỉ trước hai ngày phép đã duyệt thì hai ngày đó chưa nghỉ; ngày 14 không tính tháng 5.
  assert.equal((await core().offboarding.resignationSummary(person.id, '2027-05-14')).leaveLeft, 4);
  assert.equal((await core().offboarding.resignationSummary(person.id, '2027-07-01')).short, false);
});

test('Hợp đồng vượt giới hạn: phải ghi lý do mới lưu được', async () => {
  const fixed = (startDate: string, endDate: string) => ({ type: 'FIXED_TERM' as const, startDate, endDate });
  assert.equal(contractWarnings(fixed('2027-01-01', '2029-12-31'), [], 60).length, 0);
  assert.equal(contractWarnings(fixed('2027-01-01', '2030-01-01'), [], 60).length, 1);
  assert.equal(contractWarnings(fixed('2027-01-01', '2027-12-31'), [fixed('2025-01-01', '2025-12-31'), fixed('2026-01-01', '2026-12-31')], 60).length, 1);
  assert.equal(contractWarnings({ type: 'PROBATION', startDate: '2027-01-01', endDate: '2027-03-01' }, [], 60).length, 0);
  assert.equal(contractWarnings({ type: 'PROBATION', startDate: '2027-01-01', endDate: '2027-03-02' }, [], 60).length, 1);
  const input = { employeeId: f.staff.id, number: 'HD-DAI', ...fixed('2027-05-01', '2031-04-30'), signedDate: '2027-05-01', note: null };
  await expectCode('CONTRACT_LIMIT', () => core().contracts.create(SYSTEM_HR, input));
  const saved = await core().contracts.create(SYSTEM_HR, { ...input, limitReason: 'Người lao động cao tuổi' });
  assert.equal(saved.limitReason, 'Người lao động cao tuổi');
  // Lý do là ghi chú nội bộ của HR, nhân viên xem hợp đồng của mình không thấy.
  const seen = async (actor: Awaited<ReturnType<typeof hr>>) => (await core().contracts.ofEmployee(actor, f.staff.id)).find((c) => c.number === 'HD-DAI')?.limitReason;
  assert.equal(await seen(await hr()), 'Người lao động cao tuổi');
  assert.equal(await seen(await actorOf('staff@test.vn')), null);
});

test('Ảnh và vị trí chấm công tự xóa sau thời hạn, giờ chấm giữ nguyên', async () => {
  const person = (await core().employees.list(await hr(), { q: 'le@test.vn', limit: 5, offset: 0 })).rows[0];
  setClock('2027-10-06 09:00:00');
  await att().punchService.purgeLocations();
  const load = () => punches.punchesOfDay(person.id!, '2026-10-07');
  assert.ok((await load()).every((p) => p.lat !== null));
  setClock('2027-10-08 09:00:00');
  await att().punchService.purgeLocations();
  assert.deepEqual((await load()).map((p) => [p.at.slice(11, 16), p.lat, p.lng]), [['08:00', null, null], ['12:00', null, null]]);
});

test('Hồ sơ nghỉ việc quá thời hạn: nhắc HR một lần, HR bấm ẩn danh; chưa quá hạn thì chặn', async () => {
  setClock('2028-10-19 09:00:00');
  const old = (await core().employees.list(await hr(), { q: 'roi@test.vn', limit: 5, offset: 0 })).rows[0];
  const id = old.id!;
  await expectCode('VALIDATION', async () => core().offboarding.anonymize(await hr(), id));
  setClock('2028-10-22 09:00:00');
  const notices = async () => (await db().select().from(notifications)).filter((n) => n.code === 'NTF-CORE-12' && n.body?.includes(old.code!)).length;
  await core().offboarding.remindExpired();
  await core().offboarding.remindExpired();
  assert.equal(await notices(), 1);
  assert.equal((await detail(id)).retentionExpired, true);
  await core().offboarding.anonymize(await hr(), id);
  const row = await detail(id);
  assert.deepEqual([row.fullName, row.phone, row.nationalId, row.birthDate, row.retentionExpired], ['Đã ẩn danh', '', null, '1995-01-01', false]);
  assert.match(row.workEmail!, /an-danh/);
  await expectCode('VALIDATION', () => status(id, { action: 'REHIRE', joinDate: '2028-11-01', reason: 'Quay lại' }));
});
