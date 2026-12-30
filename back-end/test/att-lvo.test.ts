import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { setClock } from '../src/shared/clock.ts';
import { db } from '../src/shared/db.ts';
import { notifications } from '../src/shared/schema.ts';
import * as onsiteRepo from '../src/modules/lvo/models/onsite.repo.ts';
import { findUserByEmail } from '../src/modules/core/index.ts';
import { saveSetting, setting } from '../src/shared/settings.ts';
import { actorOf, boot, closeDb, expectCode, level, orgFixture, roleIdOf, sendAdjustment, sendLateEarly, sendShiftChange, setDefaultLevels, SYSTEM_HR, sendOt, sendOnsite } from './helpers.ts';

let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
const att = () => c.modules.att.services;
const lvo = () => c.modules.lvo.services;
const core = () => c.modules.core.services;

const MONDAY = '2026-11-02';
const OFFICE = { lat: 21.0285, lng: 105.8542, accuracy: 20 };

before(async () => {
  setClock(`${MONDAY} 09:00:00`);
  c = await boot();
  f = await orgFixture(c);
  await lvo().locations.create(SYSTEM_HR, { name: 'Văn phòng chính', address: '1 Tràng Tiền, Hà Nội', lat: OFFICE.lat, lng: OFFICE.lng, radius: 150, forAttendance: true });
});
after(async () => {
  setClock(null);
  await closeDb();
});

const staff = () => actorOf('staff@test.vn');
const manager = () => actorOf('manager@test.vn');
const hr = () => actorOf('hr@test.vn');

async function punchAt(date: string, times: string[]) {
  const actor = await staff();
  for (const time of times) {
    setClock(`${date} ${time}:00`);
    await att().punchService.webPunch(actor, '10.0.0.5', OFFICE);
  }
  setClock(`${date} 18:30:00`);
}

const dayResults = async (date: string) => (await att().timesheet.dayDetail(await hr(), f.staff.id, date)).shifts;

test('BR-ATT-05: chế độ Cố định tự sinh lịch T2-T6, không sinh cuối tuần', async () => {
  const shifts = (date: string) => att().scheduleService.effectiveShifts(f.staff.id, date);
  assert.deepEqual((await shifts(MONDAY)).map((s) => s.code), ['SA', 'CH']);
  assert.equal((await shifts('2026-11-07')).length, 0);
});

test('BR-ATT-12: chấm đủ 4 lượt, ca chiều muộn 24 phút thì công ngày 0,95', async () => {
  await punchAt(MONDAY, ['08:00', '12:00', '13:24', '17:00']);
  const results = await dayResults(MONDAY);
  assert.deepEqual(results.map((r) => [r.status, r.workValue]), [['FULL', 0.5], ['LATE', 0.45]]);
  setClock(`${MONDAY} 19:00:00`);
});

test('BR-ATT-08: khử trùng lượt chấm và chặn IP ngoài danh sách', async () => {
  setClock('2026-11-03 08:00:00');
  await saveSetting('att.ip_allow', ['192.168.1.0/24']);
  await expectCode('MSG-ATT-02', async () => att().punchService.webPunch(await staff(), '10.0.0.5', OFFICE));
  await saveSetting('att.ip_allow', []);
});

test('Quyết định chủ dự án: ngày Lễ vẫn sinh ca ở chế độ Cố định, đủ công không cần chấm', async () => {
  await att().calendar.createPeriod(SYSTEM_HR, { name: 'Nghỉ lễ thử', type: 'HOLIDAY', fromDate: '2026-11-04', toDate: '2026-11-04', note: null });
  assert.equal((await att().scheduleService.effectiveShifts(f.staff.id, '2026-11-04')).length, 2);
  setClock('2026-11-05 09:00:00');
  await att().processing.processDay(f.staff.id, '2026-11-04');
  const results = await dayResults('2026-11-04');
  assert.deepEqual(results.map((r) => r.status), ['HOLIDAY', 'HOLIDAY']);
  assert.equal(results.reduce((sum, r) => sum + r.workValue, 0), 1);
  setClock(`${MONDAY} 19:00:00`);
});

test('BR-ATT-05: Nghỉ đặc biệt không sinh ca; kỳ nghỉ giao nhau bị chặn', async () => {
  await att().calendar.createPeriod(SYSTEM_HR, { name: 'Nghỉ công ty', type: 'SPECIAL_OFF', fromDate: '2026-11-06', toDate: '2026-11-06', note: null });
  assert.equal((await att().scheduleService.effectiveShifts(f.staff.id, '2026-11-06')).length, 0);
  await expectCode('MSG-ATT-07', () => att().calendar.createPeriod(SYSTEM_HR, { name: 'Trùng', type: 'HOLIDAY', fromDate: '2026-11-06', toDate: '2026-11-06', note: null }));
});

const leaveInput = (typeId: number, fromDate: string, toDate = fromDate, overrides = {}) => ({
  typeId,
  fromDate,
  toDate,
  firstSession: 'ALL' as const,
  lastSession: 'ALL' as const,
  reason: 'Việc gia đình',
  ...overrides,
});

const annualId = async () => (await lvo().leaves.types()).find((t) => t.code === 'P')!.id;
const available = async () => (await lvo().balance.myBalance(await hr(), f.staff.id, 2026)).available;

test('BR-LVO-04: không đủ số dư bị chặn; cấp phép xong gửi được và chờ duyệt', async () => {
  const typeId = await annualId();
  await expectCode('MSG-LVO-01', async () => lvo().leaves.createDefault(await staff(), leaveInput(typeId, '2026-11-09')));
  await lvo().balance.runDailyJobs();
  assert.equal(await available(), 11);
  const created = await lvo().leaves.createDefault(await staff(), leaveInput(typeId, '2026-11-09', '2026-11-10'));
  assert.equal(created.days, 2);
  assert.equal(await available(), 9);
  await expectCode('MSG-LVO-03', async () => lvo().leaves.createDefault(await staff(), leaveInput(typeId, '2026-11-10')));
  await expectCode('MSG-LVO-02', async () => lvo().leaves.createDefault(await staff(), leaveInput(typeId, MONDAY)));
});

test('BR-LVO-05: số ngày nghỉ bỏ ngày Lễ, cuối tuần; nửa ngày tính 0,5', async () => {
  const typeId = await annualId();
  const preview = await lvo().leaves.preview(await staff(), leaveInput(typeId, '2026-11-04', '2026-11-09'));
  assert.deepEqual(preview.days.map((d) => d.date), ['2026-11-05', '2026-11-09']);
  const half = await lvo().leaves.preview(await staff(), leaveInput(typeId, '2026-11-11', '2026-11-12', { firstSession: 'PM', lastSession: 'AM' }));
  assert.equal(half.total, 1);
  await expectCode('MSG-LVO-04', async () => {
    const context = await lvo().leaves.createDefault(await staff(), leaveInput(typeId, '2026-11-07', '2026-11-08'));
    return context;
  });
});

test('Duyệt đơn: không tự duyệt, sai quản lý bị chặn; duyệt xong ATT ghi nghỉ phép, hủy thì hoàn phép', async () => {
  const id = (await lvo().leaves.list(await staff(), {}))[0].request.id;
  // Lọc theo ngày nghỉ cuối: đơn 09–10/11 còn trong danh sách từ 10/11, hết từ 11/11.
  assert.ok((await lvo().leaves.list(await staff(), { from: '2026-11-10' })).some((r) => r.request.id === id));
  assert.ok(!(await lvo().leaves.list(await staff(), { from: '2026-11-11' })).some((r) => r.request.id === id));
  await expectCode('FORBIDDEN', async () => lvo().leaves.approve(await staff(), id));
  await expectCode('FORBIDDEN', async () => lvo().leaves.approve(await hr(), id));
  await expectCode('VALIDATION', async () => lvo().leaves.reject(await manager(), id, ''));
  const approved = await lvo().leaves.approve(await manager(), id);
  assert.equal(approved.status, 'APPROVED');
  assert.equal(await available(), 9);

  setClock('2026-11-10 19:00:00');
  await att().processing.processDay(f.staff.id, '2026-11-09');
  assert.deepEqual((await dayResults('2026-11-09')).map((r) => r.status), ['LEAVE', 'LEAVE']);
  assert.equal((await dayResults('2026-11-09')).reduce((s, r) => s + r.workValue, 0), 1);
  await expectCode('FORBIDDEN', async () => lvo().leaves.cancel(await staff(), id));
  await lvo().leaves.cancel(await hr(), id, 'Nhân viên đi làm lại');
  assert.equal(await available(), 11);
  assert.deepEqual((await dayResults('2026-11-09')).map((r) => r.status), ['ABSENT', 'ABSENT']);
  setClock(`${MONDAY} 19:00:00`);
});

test('Duyệt nhiều cấp: Quản lý trực tiếp rồi HR, yêu cầu bổ sung, đúng người đúng cấp', async () => {
  await setDefaultLevels('leave', [level('ANY', { kind: 'MANAGER' }), level('ANY', { kind: 'ROLE', roleId: await roleIdOf('HR') })]);
  const created = await lvo().leaves.createDefault(await staff(), leaveInput(await annualId(), '2026-11-23'));
  await expectCode('FORBIDDEN', async () => lvo().leaves.approve(await hr(), created.id));

  await lvo().leaves.requestInfo(await manager(), created.id, 'Bổ sung giấy hẹn khám');
  assert.equal((await lvo().leaves.trail(await staff(), created.id)).needsInfo, true);
  await expectCode('FORBIDDEN', async () => lvo().leaves.supplement(await manager(), created.id, 'Không phải người gửi'));
  await lvo().leaves.supplement(await staff(), created.id, 'Đã gửi giấy hẹn');
  assert.equal((await lvo().leaves.trail(await manager(), created.id)).needsInfo, false);

  assert.equal((await lvo().leaves.approve(await manager(), created.id)).status, 'PENDING');
  await expectCode('FORBIDDEN', async () => lvo().leaves.approve(await manager(), created.id));
  const trail = await lvo().leaves.trail(await hr(), created.id);
  assert.deepEqual(trail.steps.map((s) => s.status), ['APPROVED', 'CURRENT']);
  assert.equal(trail.canDecide, true);
  assert.equal((await lvo().leaves.approve(await hr(), created.id)).status, 'APPROVED');

  // Từ chối ở cấp 2 thì đơn bị từ chối ngay.
  const second = await lvo().leaves.createDefault(await staff(), leaveInput(await annualId(), '2026-11-24'));
  await lvo().leaves.approve(await manager(), second.id);
  assert.equal((await lvo().leaves.reject(await hr(), second.id, 'Trùng lịch dự án')).status, 'REJECTED');
  await lvo().leaves.cancel(await hr(), created.id, 'Dọn dữ liệu thử');
  await setDefaultLevels('leave', [level('ANY', { kind: 'MANAGER' })]);
});

test('BR-LVO-09: đơn đã duyệt có ngày thành ngày Lễ thì tính lại và hoàn phần chênh', async () => {
  const typeId = await annualId();
  const row = await lvo().leaves.createDefault(await staff(), leaveInput(typeId, '2026-11-16', '2026-11-17'));
  await lvo().leaves.approve(await manager(), row.id);
  assert.equal(await available(), 9);
  await att().calendar.createPeriod(SYSTEM_HR, { name: 'Lễ mới', type: 'HOLIDAY', fromDate: '2026-11-17', toDate: '2026-11-17', note: null });
  const detail = await lvo().leaves.detail(await hr(), row.id);
  assert.equal(detail.request.days, 1);
  assert.equal(await available(), 10);
});

test('BR-LVO-06: Thử việc không dùng phép năm', async () => {
  const probation = await f.person('thuviec@test.vn', 'EMPLOYEE', { employeeType: 'PROBATION', managerId: f.manager.id });
  await lvo().balance.adjust(await hr(), { employeeId: probation.id, year: 2026, delta: 2, reason: 'Thử' });
  await expectCode('MSG-LVO-08', async () => lvo().leaves.createDefault(await actorOf('thuviec@test.vn'), leaveInput(await annualId(), '2026-11-18')));
});

test('Đơn Đào tạo (tính là đi làm, không phải chấm): đủ công đi làm, không trừ phép, không tính vào nghỉ có lương', async () => {
  const date = '2026-11-25';
  const typeId = (await lvo().leaves.types()).find((t) => t.code === 'DT')!.id;
  const before = await available();
  const row = await lvo().leaves.createDefault(await staff(), leaveInput(typeId, date, date, { reason: 'Dự khóa đào tạo' }));
  await lvo().leaves.approve(await manager(), row.id);
  assert.equal(await available(), before);

  setClock(`${date} 19:00:00`);
  await att().processing.processDay(f.staff.id, date);
  assert.deepEqual((await dayResults(date)).map((r) => [r.status, r.workValue]), [['FULL', 0.5], ['FULL', 0.5]]);
  const sheet = (await att().timesheet.list(await hr(), { from: date, to: date })).find((r) => r.employeeId === f.staff.id)!;
  assert.deepEqual([sheet.worked, sheet.paidLeave, sheet.actual], [1, 0, 1]);
  const related = (await att().timesheet.dayDetail(await hr(), f.staff.id, date)).requests;
  assert.deepEqual(related, [{ type: 'Đào tạo', code: row.code, status: 'APPROVED' }]);
  await lvo().leaves.cancel(await hr(), row.id, 'Dọn dữ liệu thử');
  setClock(`${MONDAY} 19:00:00`);
});

test('Làm thêm giờ: trùng ca, vượt giới hạn bị chặn; duyệt rồi tính thực tế; Manager tạo cho nhân viên dưới quyền duyệt ngay', async () => {
  const actor = await staff();
  const date = '2026-11-03';
  setClock(`${date} 09:00:00`);
  await expectCode('MSG-ATT-04', () => sendOt(c, actor, { date, startTime: '16:00', endTime: '18:00', reason: 'Trùng ca' }));
  await expectCode('MSG-ATT-04', () => sendOt(c, actor, { date, startTime: '17:30', endTime: '23:00', reason: 'Quá giờ' }));
  const [row] = await sendOt(c, actor, { date, startTime: '17:30', endTime: '19:30', reason: 'Phát hành' });
  assert.equal(row.status, 'PENDING');
  await att().ot.approve(await manager(), row.id);
  await punchAt(date, ['08:00', '12:00', '13:00', '19:10']);
  const list = await att().ot.list(await hr(), date, date);
  assert.equal(list[0].actualMinutes, 90);
  setClock(`${date} 21:00:00`);
  const sheet = await att().timesheet.list(await hr(), { from: date, to: date });
  assert.equal(sheet.find((r) => r.employeeId === f.staff.id)!.ot.WORKDAY, 1.5);

  setClock('2026-11-12 09:00:00');
  const [team] = await sendOt(c, await manager(), { date: '2026-11-12', startTime: '18:00', endTime: '19:00', reason: 'Trực', employeeIds: [f.staff.id] });
  assert.equal(team.status, 'APPROVED');
  setClock(`${MONDAY} 19:00:00`);
});

test('BR-ATT-14: quá hạn, ngoài cửa sổ bị chặn; duyệt tạo lượt Điều chỉnh và tính lại', async () => {
  const date = '2026-11-05';
  await punchAt(date, ['08:00', '13:00', '17:00']);
  assert.deepEqual((await dayResults(date)).map((r) => r.status), ['MISSING_OUT', 'FULL']);
  const morning = (await dayResults(date))[0].shiftId;
  const input = { date, shiftId: morning, kind: 'OUT' as const, checkIn: null, checkOut: '12:00', reason: 'Quên chấm' };

  setClock('2026-11-09 09:00:00');
  await expectCode('MSG-ATT-03', async () => sendAdjustment(c, await staff(), input));
  setClock('2026-11-06 09:00:00');
  await expectCode('MSG-ATT-03', async () => sendAdjustment(c, await staff(), { ...input, checkOut: '14:00' }));
  const row = await sendAdjustment(c, await staff(), input);
  await att().adjustments.approve(await manager(), row.id);
  const results = await dayResults(date);
  assert.deepEqual([results[0].status, results[0].adjusted, results[0].checkOut], ['FULL', true, '12:00']);

  // Hủy đơn đã duyệt (chủ dự án chốt 22/12/2026): người duyệt hoặc HR, kỳ công chưa chốt, bắt buộc lý do; giờ bổ sung bị gỡ và công tính lại.
  await expectCode('FORBIDDEN', async () => att().adjustments.cancel(await staff(), row.id, 'Tự hủy'));
  await expectCode('VALIDATION', async () => att().adjustments.cancel(await manager(), row.id));
  const cancelled = await att().adjustments.cancel(await manager(), row.id, 'Duyệt nhầm ngày');
  assert.equal(cancelled.status, 'CANCELLED');
  const after = await dayResults(date);
  assert.deepEqual([after[0].status, after[0].adjusted], ['MISSING_OUT', false]);
  const user = (await findUserByEmail('staff@test.vn'))!;
  const titles = (await db().select().from(notifications).where(eq(notifications.userId, user.id))).map((n) => n.title);
  assert.ok(titles.includes('Yêu cầu điều chỉnh đã bị hủy'), titles.join(' | '));
  setClock(`${MONDAY} 19:00:00`);
});

test('Đơn điều chỉnh tạo bằng câu trả lời theo biểu mẫu: giờ chỉ hiện theo loại bổ sung, thiếu giờ báo theo trường', async () => {
  const date = '2026-11-05';
  setClock('2026-11-06 09:00:00');
  const afternoon = (await dayResults(date))[1];
  const base = { date, shiftId: afternoon.shiftId, reason: 'Quên chấm vào' };
  const system = (await c.modules.core.services.workflows.activeTypes('adjustment')).find((t) => t.isSystem)!;

  // Chỉ bổ sung giờ vào: thiếu giờ vào thì báo đúng trường đó, không đòi giờ ra (đang ẩn).
  const missing = await att().adjustments.create(await staff(), { requestTypeId: system.id, answers: { ...base, kind: 'IN' } }).catch((e) => e);
  assert.equal(missing.code, 'VALIDATION');
  assert.deepEqual(missing.details.issues.map((i: { field: string }) => i.field), ['checkIn']);

  // Giờ ra gửi kèm khi loại là Giờ vào bị bỏ đi, không lưu.
  const row = await sendAdjustment(c, await staff(), { ...base, kind: 'IN', checkIn: '13:00', checkOut: '17:00' });
  assert.deepEqual([row.kind, row.checkIn, row.checkOut], ['IN', '13:00', null]);
  setClock(`${MONDAY} 19:00:00`);
});

test('F06-F08: đổi ca ghi đè lịch hiệu lực, lịch gốc giữ nguyên, hủy thì gỡ ghi đè', async () => {
  const { shiftService, shiftChanges, scheduleService } = att();
  const night = await shiftService.createShift(SYSTEM_HR, { code: 'TOI', name: 'Ca tối', startTime: '14:00', endTime: '22:00', breakStart: null, breakEnd: null, workValue: 1, flexMinutes: 5, earlyWindow: 60, lateWindow: 60, color: null });
  const date = '2026-11-13';
  const dayTemplateId = (await shiftService.saveDayTemplate(SYSTEM_HR, null, { name: 'Zz chỉ ca tối', shiftIds: [night.id] }))!.id;
  const request = await sendShiftChange(c, await staff(), { dates: [date], dayTemplateId, reason: 'Việc nhà' });
  await expectCode('MSG-ATT-05', async () => sendShiftChange(c, await staff(), { dates: [date], dayTemplateId, reason: 'Trùng' }));
  await shiftChanges.approve(await manager(), request.id);
  assert.deepEqual((await scheduleService.effectiveShifts(f.staff.id, date)).map((s) => s.code), ['TOI']);
  await shiftChanges.cancel(await staff(), request.id);
  assert.deepEqual((await scheduleService.effectiveShifts(f.staff.id, date)).map((s) => s.code), ['SA', 'CH']);
});

test('F05: phân ca hàng loạt có xem trước, ngày chốt và trùng được liệt kê; Employee không thấy Nháp', async () => {
  const { shiftService, scheduleService } = att();
  const defaultScheduleId = (await shiftService.listScheduleTemplates())[0].id;
  await scheduleService.changeCompanyMode(SYSTEM_HR, { companyMode: 'MIXED', defaultScheduleId });
  await scheduleService.changeEmployeeMode(SYSTEM_HR, f.staff.id, 'SHIFT');
  const dayTemplateId = (await shiftService.listDayTemplates())[0].id;
  const input = { scheduleTemplateId: null, dayTemplateId, weekdays: [1], employeeIds: [f.staff.id], departmentIds: [], from: '2026-11-23', to: '2026-11-30', onConflict: 'SKIP' as const };
  const preview = await scheduleService.bulkAssign(await hr(), input, false);
  assert.equal(preview.created, 2);
  assert.equal((await scheduleService.effectiveShifts(f.staff.id, '2026-11-23')).length, 0);
  await scheduleService.bulkAssign(await hr(), input, true);
  const draftView = await scheduleService.matrix(await staff(), { from: '2026-11-23', to: '2026-11-23' });
  assert.equal(draftView.cells[`${f.staff.id}:2026-11-23`], undefined);
  assert.equal((await scheduleService.matrix(await hr(), { from: '2026-11-23', to: '2026-11-23' })).cells[`${f.staff.id}:2026-11-23`].length, 2);
  assert.equal((await scheduleService.publish(await hr(), { from: '2026-11-23', to: '2026-11-30', employeeIds: [f.staff.id], departmentId: null })).count, 4);
  assert.equal((await scheduleService.matrix(await staff(), { from: '2026-11-23', to: '2026-11-23' })).cells[`${f.staff.id}:2026-11-23`].length, 2);
  await scheduleService.changeCompanyMode(SYSTEM_HR, { companyMode: 'FIXED', defaultScheduleId });
});

test('F05: xóa ca ngày đã công bố rồi kéo ca mới thì ca mới là Nháp, kể cả nhân viên Cố định', async () => {
  const { shiftService, scheduleService } = att();
  const date = '2026-11-26';
  const [shift] = await shiftService.listShifts();
  assert.ok((await scheduleService.effectiveShifts(f.staff.id, date)).length);
  await scheduleService.editDay(await hr(), { employeeId: f.staff.id, date, shiftIds: [], reason: 'Đổi lịch' });
  await scheduleService.setCell(await hr(), { employeeId: f.staff.id, date, shiftIds: [shift.id] });
  await scheduleService.runDailyJobs();
  assert.deepEqual((await scheduleService.matrix(await hr(), { from: date, to: date })).cells[`${f.staff.id}:${date}`].map((c) => c.status), ['DRAFT']);
  assert.equal((await scheduleService.effectiveShifts(f.staff.id, date)).length, 0);
  await scheduleService.publish(await hr(), { from: date, to: date, employeeIds: [f.staff.id], departmentId: null });
  assert.deepEqual((await scheduleService.effectiveShifts(f.staff.id, date)).map((s) => s.id), [shift.id]);
});

test('LVO: công tác và GPS theo đủ 6 điều kiện, dẫn chứng lưu cả lần không hợp lệ', async () => {
  const location = await lvo().locations.create(await manager(), { name: 'Khách hàng A', address: '1 Tràng Tiền, Hà Nội', lat: 21.0285, lng: 105.8542, radius: 200 });
  const date = '2026-11-19';
  const [request] = await sendOnsite(c, await staff(), { kind: 'CUSTOMER', title: 'Triển khai', locationId: location.id, fromDate: date, toDate: date, purpose: 'Cài đặt' });
  assert.equal(request.status, 'PENDING');
  const check = async (over = {}) => lvo().onsite.gpsCheck(await staff(), { onsiteId: request.id, type: 'IN', lat: 21.0285, lng: 105.8542, accuracy: 20, ...over });

  setClock(`${date} 08:00:00`);
  assert.equal((await check()).valid, false);
  setClock(`${MONDAY} 19:00:00`);
  await lvo().onsite.approve(await manager(), request.id);

  setClock(`${date} 05:00:00`);
  assert.equal((await check()).code, 'MSG-LVO-07');
  setClock(`${date} 08:00:00`);
  assert.equal((await check({ accuracy: 300 })).code, 'MSG-LVO-06');
  const far = await check({ lat: 21.0585 });
  assert.equal(far.code, 'MSG-LVO-05');
  assert.match(far.message, /vượt bán kính cho phép 200 m/);
  assert.equal((await check()).valid, true);
  await expectCode('VALIDATION', async () => att().punchService.webPunch(await staff(), null, OFFICE));

  const evidence = await lvo().onsite.evidence(await hr(), request.id);
  assert.equal(evidence.length, 5);
  assert.equal(evidence.filter((e) => e.evidence.valid).length, 1);
  setClock(`${date} 12:00:00`);
  await check({ type: 'OUT' });
  setClock(`${date} 13:00:00`);
  await check();
  setClock(`${date} 17:00:00`);
  await check({ type: 'OUT' });
  setClock(`${date} 19:00:00`);
  const results = await dayResults(date);
  assert.deepEqual(results.map((r) => [r.status, r.onsite]), [['FULL', true], ['FULL', true]]);
  const tracking = await lvo().onsite.tracking(await manager(), request.id);
  assert.equal(tracking.rows[0].status, 'Đã tham gia');
  setClock(`${MONDAY} 19:00:00`);
});

test('BR-LVO-11, F07.1: Manager tạo cho nhân viên dưới quyền duyệt ngay, phần tự đi vẫn chờ; trùng công tác bị chặn', async () => {
  const location = (await lvo().locations.list(await hr()))[0];
  const date = '2026-11-20';
  const created = await sendOnsite(c, await manager(), { kind: 'TRAINING', title: 'Tập huấn', locationId: location.id, fromDate: date, toDate: date, purpose: 'Học', memberIds: [f.staff.id, f.manager.id] });
  assert.deepEqual(created.map((r) => r.status).sort(), ['APPROVED', 'PENDING']);
  await expectCode('MSG-LVO-03', async () => sendOnsite(c, await staff(), { kind: 'CUSTOMER', title: 'Trùng', locationId: location.id, fromDate: date, toDate: date, purpose: 'x' }));

  // Quy tắc từng người (chủ dự án chốt): người vướng lịch bị loại riêng, đơn vẫn tạo cho người còn lại và báo ai bị loại.
  const teammate = await f.person('teammate@test.vn', 'EMPLOYEE', { managerId: f.manager.id });
  const system = (await core().workflows.listTypes()).find((t) => t.base === 'onsite' && t.isSystem)!;
  const answers = (memberIds: number[]) => ({ kind: 'TRAINING', title: 'Tập huấn lần 2', locationId: location.id, period: { from: date, to: date }, purpose: 'Học', memberIds });
  const result = await lvo().onsite.create(await manager(), { requestTypeId: system.id, answers: answers([f.staff.id, teammate.id]) });
  assert.equal(result.created.length, 1);
  assert.deepEqual(await onsiteRepo.memberIds(result.created[0].id), [teammate.id]);
  assert.deepEqual(result.skipped.map((s) => s.employeeId), [f.staff.id]);
  assert.match(result.skipped[0].reason, /đã có lịch công tác/);
  // Ai cũng vướng thì báo lỗi như trước.
  await expectCode('MSG-LVO-03', async () => lvo().onsite.create(await manager(), { requestTypeId: system.id, answers: answers([f.staff.id, teammate.id]) }));
});

test('Theo dõi công tác: chỉ người liên quan và HR mở được đơn, người khác bị chặn cả khi xuất Excel', async () => {
  const location = (await lvo().locations.list(await hr()))[0];
  const date = '2026-12-15';
  const colleague = await f.person('colleague@test.vn', 'EMPLOYEE', { managerId: f.manager.id });
  const approver = await f.person('approver@test.vn', 'EMPLOYEE');
  await f.person('outsider@test.vn', 'EMPLOYEE');
  await f.person('otherboss@test.vn', 'MANAGER');
  await setDefaultLevels('onsite', [level('ANY', { kind: 'EMPLOYEE', employeeId: approver.id })]);
  const [request] = await sendOnsite(c, await staff(), { kind: 'CUSTOMER', title: 'Bảo trì', locationId: location.id, fromDate: date, toDate: date, purpose: 'Việc riêng của đơn' });
  await lvo().onsite.changeMember(await manager(), request.id, colleague.id, true);

  for (const name of ['staff', 'colleague', 'manager', 'approver', 'hr']) {
    const view = await lvo().onsite.tracking(await actorOf(`${name}@test.vn`), request.id);
    assert.equal(view.onsite.id, request.id, name);
  }
  for (const name of ['outsider', 'otherboss']) {
    const actor = await actorOf(`${name}@test.vn`);
    await expectCode('FORBIDDEN', () => lvo().onsite.tracking(actor, request.id));
    await expectCode('FORBIDDEN', () => lvo().onsite.exportTracking(actor, request.id));
  }
  await setDefaultLevels('onsite', [level('ANY', { kind: 'MANAGER' })]);
});

test('F10.2: nhập tệp, dòng lỗi và trùng bị bỏ qua, dòng hợp lệ vẫn nhập', async () => {
  setClock('2026-11-24 19:00:00');
  // Chấm công trên hệ thống thì không nhập file (quyết định của chủ dự án).
  const tiny = { buffer: Buffer.from('Mã NV,Thời điểm\n'), originalname: 'x.csv', mimetype: 'text/csv', size: 16 } as Express.Multer.File;
  await assert.rejects(async () => att().punchService.previewImport(await hr(), tiny), /không nhập tệp/);
  await saveSetting('core.attendance_mode', 'DEVICE');
  const csv = `Mã NV,Thời điểm\n${f.staff.code},24/11/2026 08:00\n${f.staff.code},24/11/2026 08:00\nNV99999,24/11/2026 08:00\n${f.staff.code},sai\n`;
  const file = { buffer: Buffer.from(csv), originalname: 'cham-cong.csv', mimetype: 'text/csv', size: csv.length } as Express.Multer.File;
  const preview = await att().punchService.previewImport(await hr(), file);
  assert.deepEqual([preview.total, preview.okCount, preview.errorCount], [4, 1, 3]);
  assert.deepEqual(preview.errors.map((e) => e.error), ['Trùng lượt chấm', 'Mã NV không tồn tại', 'Sai định dạng thời điểm']);
  // Admin chuyển sang chấm trên hệ thống giữa lúc xem trước và nhập thì không nhập được.
  await saveSetting('core.attendance_mode', 'SYSTEM');
  await assert.rejects(async () => att().punchService.confirmImport(await hr(), preview.id), /không nhập tệp/);
  await saveSetting('core.attendance_mode', 'DEVICE');
  const done = (await att().punchService.confirmImport(await hr(), preview.id))!;
  assert.equal(done.status, 'DONE');
  await expectCode('VALIDATION', async () => att().punchService.confirmImport(await hr(), preview.id));
  assert.equal((await att().punchService.list(await hr(), { employeeId: f.staff.id, from: '2026-11-24', to: '2026-11-24', limit: 50, offset: 0 })).total, 1);
  await saveSetting('core.attendance_mode', 'SYSTEM');
});

test('F18: chưa hết kỳ không chốt được; chốt thì yêu cầu chờ hết hạn, hoàn phép và chặn thay đổi; mở lại phải có kỳ gần nhất', async () => {
  const typeId = await annualId();
  setClock('2026-11-26 09:00:00');
  const pending = await lvo().leaves.createDefault(await staff(), leaveInput(typeId, '2026-11-27'));
  const before = await available();
  const period = await att().periods.ensurePeriod('2026-11-26');
  await expectCode('VALIDATION', async () => att().periods.close(await hr(), period.id));

  setClock('2026-12-02 09:00:00');
  const preview = await att().periods.preview(period.id);
  assert.ok(preview.pending.leaveOnsite >= 1);
  await att().periods.close(await hr(), period.id);
  assert.equal((await lvo().leaves.detail(await hr(), pending.id)).request.status, 'EXPIRED');
  assert.equal(await available(), before + 1);
  await expectCode('MSG-ATT-01', () => att().periods.assertOpen('2026-11-20'));
  await expectCode('MSG-CORE-08', () =>
    c.modules.core.services.employees.createTransfer(SYSTEM_HR, f.staff.id, { departmentId: null, positionId: null, managerId: null, changeManager: false, effectiveDate: '2026-11-10', reason: 'x' }),
  );
  await att().periods.reopen(await hr(), period.id, 'Sửa số liệu');
  await att().periods.assertOpen('2026-11-20');
});

test('BR-ATT-17, 18: bảng công đúng cột, sửa tay không ghi đè và gắn cờ khi dữ liệu nguồn đổi', async () => {
  setClock('2026-11-10 09:00:00');
  await att().timesheet.editCell(await hr(), { employeeId: f.staff.id, date: MONDAY, field: 'WORK', value: 1, reason: 'Duyệt ngoại lệ' });
  const row = (await att().timesheet.list(await hr(), { from: MONDAY, to: MONDAY })).find((r) => r.employeeId === f.staff.id)!;
  assert.equal(row.worked, 1);
  assert.equal(row.standard, 1);
  assert.equal(row.needsReview, false);
  const detail = await att().timesheet.dayDetail(await hr(), f.staff.id, MONDAY);
  assert.equal(detail.edits[0].systemValue, 0.95);
  await att().calendar.updatePeriod(SYSTEM_HR, (await att().calendar.view(2026)).periods.find((p) => p.name === 'Nghỉ lễ thử')!.id, { name: 'Nghỉ lễ thử', type: 'HOLIDAY', fromDate: MONDAY, toDate: '2026-11-04', note: null });
  const flagged = (await att().timesheet.list(await hr(), { from: MONDAY, to: MONDAY })).find((r) => r.employeeId === f.staff.id)!;
  assert.equal(flagged.needsReview, true);
});

test('Đơn đi muộn, về sớm: tạo trước, quản lý duyệt thì ca đó không tính muộn trong số phút đăng ký; chặn quá phút, trùng, hết lượt', async () => {
  const date = '2026-12-03';
  setClock('2026-12-02 09:00:00');
  const morning = (await c.modules.att.api.effectiveShifts(f.staff.id, date)).find((s) => s.startTime === '08:00')!;
  const input = { date, shiftId: morning.id, kind: 'LATE' as const, minutes: 30, reason: 'Đưa con đi khám' };
  await expectCode('VALIDATION', async () => sendLateEarly(c, await staff(), { ...input, minutes: 61 }));
  const request = await sendLateEarly(c, await staff(), input);
  await expectCode('VALIDATION', async () => sendLateEarly(c, await staff(), input));
  assert.deepEqual((await att().lateEarly.trail(await staff(), request.id)).steps.map((s) => s.status), ['CURRENT']);
  await att().lateEarly.approve(await manager(), request.id);

  await punchAt(date, ['08:20', '12:00', '13:00', '17:00']);
  const [am, pm] = await dayResults(date);
  assert.deepEqual([am.status, am.lateMinutes, am.workValue], ['FULL', 0, 0.5]);
  assert.equal(pm.status, 'FULL');

  // Mặc định tối đa 3 đơn mỗi kỳ, tính cả đơn đang chờ.
  setClock('2026-12-02 09:00:00');
  await sendLateEarly(c, await staff(), { ...input, date: '2026-12-04', kind: 'EARLY' });
  await sendLateEarly(c, await staff(), { ...input, date: '2026-12-07' });
  await expectCode('VALIDATION', async () => sendLateEarly(c, await staff(), { ...input, date: '2026-12-08' }));
});

test('Đơn đi muộn, về sớm tạo bằng câu trả lời theo biểu mẫu: thiếu trường báo theo từng trường, nghiệp vụ cũ vẫn chặn sau khi biểu mẫu hợp lệ', async () => {
  const date = '2026-12-10';
  setClock('2026-12-09 09:00:00');
  // Bỏ giới hạn số đơn mỗi kỳ để không dính các đơn của test trên.
  const limit = setting<number>('att.late_early_max');
  await saveSetting('att.late_early_max', 0);
  const types = await c.modules.core.services.workflows.activeTypes('late-early');
  const system = types.find((t) => t.isSystem)!;
  const morning = (await c.modules.att.api.effectiveShifts(f.staff.id, date)).find((s) => s.startTime === '08:00')!;

  // Thiếu số phút và lý do: lỗi theo từng trường, chưa tạo đơn nào.
  const missing = await att().lateEarly.create(await staff(), { requestTypeId: system.id, answers: { date, shiftId: morning.id, kind: 'LATE' } }).catch((e) => e);
  assert.equal(missing.code, 'VALIDATION');
  assert.deepEqual(missing.details.issues.map((i: { field: string }) => i.field), ['minutes', 'reason']);

  // Nghiệp vụ cũ vẫn chặn sau khi form hợp lệ: ca không thuộc ngày đó.
  await expectCode('VALIDATION', async () => sendLateEarly(c, await staff(), { date, shiftId: 99999, kind: 'LATE', minutes: 10, reason: 'Kẹt xe' }));

  const row = await sendLateEarly(c, await staff(), { date, shiftId: morning.id, kind: 'LATE', minutes: 10, reason: 'Kẹt xe' });
  assert.deepEqual([row.date, row.shiftId, row.kind, row.minutes, row.reason], [date, morning.id, 'LATE', 10, 'Kẹt xe']);
  assert.ok(row.requestTypeId);
  await saveSetting('att.late_early_max', limit);
});

test('Đơn đổi ca tạo bằng câu trả lời theo biểu mẫu: thiếu trường báo theo từng trường, nhiều ngày thành một đơn nhiều dòng', async () => {
  const { shiftService, shiftChanges } = att();
  const system = (await c.modules.core.services.workflows.activeTypes('shift-change')).find((t) => t.isSystem)!;
  const dayTemplateId = (await shiftService.listDayTemplates())[0].id;
  setClock('2026-11-02 09:00:00');

  const missing = await shiftChanges.create(await staff(), { requestTypeId: system.id, answers: { dayTemplateId } }).catch((e) => e);
  assert.equal(missing.code, 'VALIDATION');
  assert.deepEqual(missing.details.issues.map((i: { field: string }) => i.field), ['dates', 'reason']);

  const row = await sendShiftChange(c, await staff(), { dates: ['2026-11-24', '2026-11-25'], dayTemplateId, reason: 'Việc nhà' });
  assert.deepEqual((await shiftChanges.list(await staff())).find((r) => r.request.id === row.id)!.dates, ['2026-11-24', '2026-11-25']);
  setClock(`${MONDAY} 19:00:00`);
});

test('Đơn làm thêm giờ tạo bằng câu trả lời theo biểu mẫu: thiếu trường báo theo từng trường, quản lý chọn nhân viên dưới quyền thì duyệt luôn', async () => {
  const system = (await c.modules.core.services.workflows.activeTypes('ot')).find((t) => t.isSystem)!;
  setClock('2026-11-17 09:00:00');
  const missing = await att().ot.create(await staff(), { requestTypeId: system.id, answers: { date: '2026-11-18' } }).catch((e) => e);
  assert.equal(missing.code, 'VALIDATION');
  assert.deepEqual(missing.details.issues.map((i: { field: string }) => i.field), ['startTime', 'endTime', 'reason']);

  const [team] = await sendOt(c, await manager(), { date: '2026-11-18', startTime: '18:00', endTime: '19:00', reason: 'Trực', employeeIds: [f.staff.id] });
  assert.equal(team.status, 'APPROVED');
  setClock(`${MONDAY} 19:00:00`);
});

test('Đơn công tác tạo bằng câu trả lời theo biểu mẫu: thiếu trường báo theo từng trường, khoảng ngày thành từ ngày và đến ngày', async () => {
  const system = (await c.modules.core.services.workflows.activeTypes('onsite')).find((t) => t.isSystem)!;
  const ot = (await c.modules.core.services.workflows.activeTypes('ot')).find((t) => t.isSystem)!;
  const location = (await lvo().locations.list(await hr()))[0];
  setClock('2026-11-24 09:00:00');
  const missing = await lvo().onsite.create(await staff(), { requestTypeId: system.id, answers: { title: 'Gặp khách' } }).catch((e) => e);
  assert.equal(missing.code, 'VALIDATION');
  assert.deepEqual(missing.details.issues.map((i: { field: string }) => i.field), ['kind', 'locationId', 'period', 'purpose']);

  const answers = { title: 'Gặp khách', kind: 'CUSTOMER', locationId: location.id, period: { from: '2026-11-26', to: '2026-11-27' }, purpose: 'Chốt hợp đồng' };
  // Loại đơn của đơn gốc khác thì không dùng được.
  await expectCode('VALIDATION', async () => lvo().onsite.create(await staff(), { requestTypeId: ot.id, answers }));
  const [request] = (await lvo().onsite.create(await staff(), { requestTypeId: system.id, answers })).created;
  assert.deepEqual([request.status, request.fromDate, request.toDate, request.requestTypeId], ['PENDING', '2026-11-26', '2026-11-27', system.id]);
  // Trường gốc lưu ở cột riêng nên không hiện lặp ở phần trường của đơn.
  assert.deepEqual((await lvo().onsite.trail(await manager(), request.id)).fields, []);
  setClock(`${MONDAY} 19:00:00`);
});

test('Làm thêm giờ làm bù: tắt thì không chọn được ngày bù; bật thì phút làm thêm bù vào phút đi muộn của ngày chỉ định, phần đã bù không tính làm thêm giờ; loại đơn ghi đè cấu hình công ty', async () => {
  const late = '2026-12-09';
  const otDay = '2026-12-10';
  const system = (await core().workflows.activeTypes('ot')).find((t) => t.isSystem)!;
  const current = await core().formVersions.current(system.id);
  const withConfig = (effectConfig: Record<string, string>) => core().formVersions.save(SYSTEM_HR, system.id, { form: current!.form, binding: current!.binding, effectConfig });
  await punchAt(late, ['08:40', '12:00', '13:00', '17:00']);
  assert.equal((await dayResults(late))[0].lateMinutes, 40);

  setClock(`${otDay} 09:00:00`);
  const input = { date: otDay, startTime: '17:30', endTime: '18:30', reason: 'Làm bù', makeupDate: late };
  // Công ty mặc định tắt làm bù.
  await expectCode('VALIDATION', async () => sendOt(c, await staff(), input));
  await saveSetting('att.ot_makeup', true);
  // Loại đơn tắt riêng thì vẫn không dùng được dù công ty bật.
  await withConfig({ makeup: 'OFF' });
  await expectCode('VALIDATION', async () => sendOt(c, await staff(), input));
  await withConfig({});
  // Ngày bù phải cùng kỳ công, có phút đi muộn hoặc về sớm; không dùng khi tạo cho Team.
  await expectCode('VALIDATION', async () => sendOt(c, await staff(), { ...input, makeupDate: '2026-11-30' }));
  await expectCode('VALIDATION', async () => sendOt(c, await staff(), { ...input, makeupDate: '2026-12-08' }));
  await expectCode('VALIDATION', async () => sendOt(c, await manager(), { ...input, employeeIds: [f.staff.id] }));

  const [row] = await sendOt(c, await staff(), input);
  assert.equal(row.makeupDate, late);
  await att().ot.approve(await manager(), row.id);
  await punchAt(otDay, ['08:00', '12:00', '13:00', '18:30']);
  assert.deepEqual([(await dayResults(late))[0].status, (await dayResults(late))[0].lateMinutes], ['FULL', 0]);
  assert.equal((await att().ot.list(await hr(), otDay, otDay)).find((r) => r.request.id === row.id)!.actualMinutes, 20);

  // Công ty tắt nhưng loại đơn bật riêng thì vẫn dùng được.
  await saveSetting('att.ot_makeup', false);
  await withConfig({ makeup: 'ON' });
  setClock('2026-12-11 09:00:00');
  await punchAt('2026-12-11', ['08:00', '12:00', '13:00', '16:30']);
  setClock('2026-12-14 09:00:00');
  const [other] = await sendOt(c, await staff(), { date: '2026-12-14', startTime: '17:30', endTime: '18:00', reason: 'Làm bù', makeupDate: '2026-12-11' });
  assert.equal(other.status, 'PENDING');
  await att().ot.cancel(await staff(), other.id);
  await withConfig({});
  setClock(`${MONDAY} 19:00:00`);
});
