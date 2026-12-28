import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { and, eq } from 'drizzle-orm';
import { findUserByEmail, has } from '../src/modules/core/index.ts';
import { celebrations } from '../src/modules/core/models/policy.ts';
import { presenceOf } from '../src/modules/att/models/policy.ts';
import { overloadAlerts, workStreak } from '../src/modules/home/models/policy.ts';
import { setClock } from '../src/shared/clock.ts';
import { db } from '../src/shared/db.ts';
import { files, notifications } from '../src/shared/schema.ts';
import { runDailyJobs } from '../src/shared/scheduler.ts';
import { saveSetting } from '../src/shared/settings.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture, sendAdjustment, SYSTEM_HR } from './helpers.ts';

// HOME-01..04 và SHR-04 (chủ dự án chốt 17/11/2026: HR đăng tin, sinh nhật toàn công ty, cảnh báo quá tải hiện trên Tổng quan và báo một lần).
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
const home = () => c.modules.home.services.home;
const news = () => c.modules.core.services.announcements;
const staff = () => actorOf('staff@test.vn');
const manager = () => actorOf('manager@test.vn');
const hr = () => actorOf('hr@test.vn');
const OFFICE = { lat: 21.0285, lng: 105.8542, accuracy: 20 };
const notices = async (email: string) => (await db().select().from(notifications).where(eq(notifications.userId, (await findUserByEmail(email))!.id))).map((n) => n.title);

async function punch(date: string, times: string[]) {
  for (const time of times) {
    setClock(`${date} ${time}:00`);
    await c.modules.att.services.punchService.webPunch(await staff(), '10.0.0.5', OFFICE);
  }
  setClock(`${date} 19:00:00`);
  await c.modules.att.services.processing.processDay(f.staff.id, date);
}

before(async () => {
  setClock('2026-11-02 08:00:00');
  c = await boot();
  f = await orgFixture(c);
  await c.modules.lvo.services.locations.create(SYSTEM_HR, { name: 'Văn phòng', address: 'Hà Nội', lat: OFFICE.lat, lng: OFFICE.lng, radius: 150, forAttendance: true });
});
after(async () => {
  setClock(null);
  await closeDb();
});

test('SHR-04: chuỗi ngày đi làm liền, ngưỡng làm thêm giờ theo phần trăm giới hạn, phép năm trước sắp hết hạn', () => {
  const dates = new Set(['2026-11-03', '2026-11-04', '2026-11-05']);
  assert.deepEqual(workStreak(dates, '2026-11-05'), { length: 3, start: '2026-11-03' });
  assert.deepEqual(workStreak(dates, '2026-11-06'), { length: 3, start: '2026-11-03' });
  assert.equal(workStreak(dates, '2026-11-08').length, 0);
  const alerts = overloadAlerts({
    employeeIds: [1, 2],
    today: '2026-11-05',
    otMonth: new Map([[1, 32 * 60], [2, 31 * 60]]),
    otYear: new Map(),
    limits: { month: 40, year: 200, percent: 80 },
    workedDates: new Map([[2, dates]]),
    streakDays: 3,
    carry: [{ employeeId: 1, remaining: 2.5, expiry: '2026-11-30' }, { employeeId: 9, remaining: 1, expiry: '2026-11-30' }],
  });
  assert.deepEqual(
    alerts.map((a) => [a.employeeId, a.kind, a.text()]),
    [
      [1, 'OT_MONTH', 'Làm thêm tháng này 32/40 giờ'],
      [2, 'STREAK', 'Đã làm 3 ngày liền không nghỉ'],
      [1, 'CARRY', 'Còn 2.5 ngày phép năm trước, hết hạn 30/11/2026'],
    ],
  );
});

test('HOME-04: sinh nhật, kỷ niệm trong tháng và người mới; không lộ năm sinh', () => {
  const person = (id: number, birthDate: string, joinDate: string) => ({ id, fullName: `NV ${id}`, departmentName: 'KT', avatarFileId: null, birthDate, joinDate });
  const result = celebrations([person(1, '1990-11-20', '2020-11-10'), person(2, '1995-11-05', '2026-10-25'), person(3, '1992-03-01', '2024-01-01')], '2026-11-05');
  assert.deepEqual(result.birthdays.map((b) => [b.id, b.day, b.isToday]), [[2, '11-05', true], [1, '11-20', false]]);
  assert.equal(JSON.stringify(result.birthdays).includes('1990'), false);
  assert.deepEqual(result.anniversaries.map((a) => [a.id, a.years]), [[1, 6]]);
  assert.deepEqual(result.newcomers.map((n) => n.id), [2]);
});

test('Trợ lý hỏi sinh nhật, kỷ niệm của tháng khác: tính theo tháng được hỏi', () => {
  const person = (id: number, birthDate: string, joinDate: string) => ({ id, fullName: `NV ${id}`, departmentName: 'KT', avatarFileId: null, birthDate, joinDate });
  const result = celebrations([person(1, '1990-01-20', '2020-01-10'), person(2, '1995-12-05', '2026-10-25')], '2026-12-25', '2027-01');
  assert.deepEqual(result.birthdays.map((b) => [b.id, b.day, b.isToday]), [[1, '01-20', false]]);
  assert.deepEqual(result.anniversaries.map((a) => [a.id, a.years]), [[1, 7]]);
});

test('HOME-01: HR đăng tin cả công ty hoặc theo phòng ban; người ngoài phòng không thấy; HR biết ai chưa đọc', async () => {
  const all = await news().create(await hr(), { title: 'Lịch nghỉ Tết', body: 'Nghỉ từ 14/02', pinned: true, departmentIds: [], visibleUntil: null });
  const other = (await c.modules.core.services.org.createDepartment(SYSTEM_HR, { code: 'KD', name: 'Kinh doanh', parentId: null, headEmployeeId: null, description: null }))!;
  await news().create(await hr(), { title: 'Họp phòng Kinh doanh', body: 'Thứ 2', pinned: false, departmentIds: [other.id], visibleUntil: null });
  await assert.rejects(async () => news().create(await hr(), { title: 'Cũ', body: 'x', pinned: false, departmentIds: [], visibleUntil: '2026-11-01' }), /từ hôm nay/);

  const seen = await news().list(await staff());
  assert.deepEqual(seen.map((a) => [a.title, a.read]), [['Lịch nghỉ Tết', false]]);
  assert.ok((await notices('staff@test.vn')).includes('Thông báo mới: Lịch nghỉ Tết'));
  await news().markRead(await staff(), all.id);
  assert.equal((await news().list(await staff()))[0].read, true);

  const hrView = await news().list(await hr());
  assert.equal(hrView.length, 2);
  const readers = await news().readers(all.id);
  assert.equal(readers.find((r) => r.employeeId === f.staff.id)?.readAt !== null, true);
  assert.equal(readers.find((r) => r.employeeId === f.manager.id)?.readAt, null);
});

test('HOME-02: việc cần làm gồm ca thiếu chấm công còn điều chỉnh được và đơn bị yêu cầu bổ sung', async () => {
  await punch('2026-11-02', ['08:00', '13:00', '17:00']);
  setClock('2026-11-03 09:00:00');
  await c.modules.att.services.processing.finalizeDue();
  const todos = await home().todos(await staff());
  const missing = todos.find((t) => t.kind === 'missing');
  assert.equal(missing?.title, '1 ca thiếu chấm công chưa điều chỉnh');
  assert.match(missing!.detail, /02\/11 ca SA/);

  const shiftId = (await c.modules.att.services.timesheet.dayDetail(await hr(), f.staff.id, '2026-11-02')).shifts[0].shiftId;
  const adjustment = await sendAdjustment(c, await staff(), { date: '2026-11-02', shiftId, kind: 'OUT', checkIn: null, checkOut: '12:00', reason: 'Quên chấm' });
  await c.modules.att.services.adjustments.requestInfo(await manager(), adjustment.id, 'Gửi ảnh camera giúp anh');
  const after = await home().todos(await staff());
  assert.equal(after.some((t) => t.kind === 'missing'), false);
  assert.ok(after.some((t) => t.kind === 'supplement' && t.title.includes('cần bổ sung thông tin')));
});

test('HOME-03: Manager, HR thấy danh sách ai vắng, đi muộn hôm nay; nhân viên không xem được', async () => {
  setClock('2026-11-04 08:20:00');
  await c.modules.att.services.punchService.webPunch(await staff(), '10.0.0.5', OFFICE);
  setClock('2026-11-04 10:30:00');
  const today = await home().absentToday(await manager());
  assert.ok(today.late.some((p) => p.employeeId === f.staff.id && p.lateMinutes > 0));
  assert.ok((await home().absentToday(await hr())).late.length >= 1);
  await expectCode('FORBIDDEN', async () => home().absentToday(await staff()));
});

test('HOME-03: ô số Đi muộn hôm nay khớp danh sách đi muộn dù ngày công chưa chốt', async () => {
  const summary = await home().summary(await manager());
  assert.equal(summary.attendance!.late, (await home().absentToday(await manager())).late.length);
  assert.ok(summary.attendance!.late >= 1);
});

test('Tổng quan: chấm công 14 ngày gần nhất, mỗi người mỗi ngày thuộc đúng một nhóm; nhân viên không xem được', async () => {
  const days = await home().attendanceTrend(await manager());
  assert.equal(days.length, 14);
  assert.deepEqual([days[0].date, days.at(-1)!.date], ['2026-10-22', '2026-11-04']);
  const last = days.at(-1)!;
  const { attendance } = await home().summary(await manager());
  assert.deepEqual([last.late, last.notIn], [attendance!.late, attendance!.notIn]);
  assert.equal(last.onTime + last.outside + last.leave + last.late + last.notIn, attendance!.scheduled);
  await expectCode('FORBIDDEN', async () => home().attendanceTrend(await staff()));
});

test('Nhóm chấm công trong ngày: muộn trước, rồi chưa chấm, nghỉ, ngoài văn phòng, đúng giờ; ngày lễ không tính', () => {
  const row = (over: object) => ({ status: 'FULL' as const, checkIn: '08:00', lateMinutes: 0, leaveCode: null, onsite: false, ...over });
  assert.equal(presenceOf([row({})]), 'onTime');
  assert.equal(presenceOf([row({ lateMinutes: 10 }), row({ status: 'LEAVE', checkIn: null, leaveCode: 'AL' })]), 'late');
  assert.equal(presenceOf([row({ status: 'MISSING_IN', checkIn: null })]), 'notIn');
  assert.equal(presenceOf([row({}), row({ status: 'LEAVE', checkIn: null, leaveCode: 'AL' })]), 'leave');
  assert.equal(presenceOf([row({ onsite: true })]), 'outside');
  assert.equal(presenceOf([row({ checkIn: null, leaveCode: 'WFH' })]), 'outside');
  assert.equal(presenceOf([row({ status: 'HOLIDAY', checkIn: null })]), null);
});

test('SHR-04: làm liền quá ngưỡng thì hiện trên Tổng quan theo phạm vi và chỉ báo một lần', async () => {
  await saveSetting('alerts.streak_days', 3);
  // 04/11 đi muộn (vẫn là ngày đi làm), 05 và 06/11 đủ công: chuỗi 3 ngày.
  await punch('2026-11-04', ['12:00', '13:00', '17:00']);
  for (const date of ['2026-11-05', '2026-11-06']) await punch(date, ['08:00', '12:00', '13:00', '17:00']);
  setClock('2026-11-06 19:30:00');
  const mine = await home().alerts(await staff());
  assert.ok(mine.some((a) => a.kind === 'STREAK' && a.employeeId === f.staff.id));
  assert.ok((await home().alerts(await manager())).some((a) => a.employeeId === f.staff.id));
  assert.equal((await home().alerts(await staff())).every((a) => a.employeeId === f.staff.id), true);

  await home().runAlerts();
  await home().runAlerts();
  const staffNotices = (await notices('staff@test.vn')).filter((t) => t.startsWith('Cảnh báo: Đã làm'));
  assert.equal(staffNotices.length, 1);
  assert.equal((await notices('manager@test.vn')).filter((t) => t.includes('ngày liền không nghỉ')).length, 1);
});

test('Tổng quan của HR: dải số liệu khớp số của Ban giám đốc; đơn chờ duyệt tính cả công ty dù không chờ HR', async () => {
  const figures = await home().hrTasks(await hr());
  const board = await home().board(await hr(), '2026-11-01', '2026-11-30');
  assert.equal(figures.headcount, board.company.headcount);
  assert.ok(figures.headcount! > 0);
  assert.equal(figures.openJobs, board.company.openJobs);
  // Đơn điều chỉnh công ở test HOME-02 đang chờ quản lý, không nằm trong hộp duyệt của HR.
  assert.equal((await home().inbox(await hr())).length, 0);
  assert.equal(figures.pendingRequests, 1);
});

test('Trang Tổng quan của HR và System Admin', async () => {
  const tasks = await home().hrTasks(await hr());
  assert.equal(typeof tasks.contractsExpiring, 'number');
  assert.deepEqual(tasks.confirmations, []);
  const admin = await home().adminOverview();
  assert.ok(admin.accounts.some((a) => a.status === 'ACTIVE'));
  assert.ok(admin.audit.length > 0);
});

test('HOME-01: tin đính kèm ảnh, PDF, Word, Excel; tối đa 5 tệp mỗi tệp 10 MB; chỉ người nhận mở được tệp; gỡ tin xóa tệp', async () => {
  const file = (name: string, mimetype: string, size = 1024) => ({ buffer: Buffer.alloc(size, 1), originalname: name, mimetype, size }) as Express.Multer.File;
  const photo = file('su-kien.jpg', 'image/jpeg');
  const rules = file('quy-che.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  const input = { title: 'Tất niên 2026', body: 'Đăng ký tại https://forms.example/tat-nien', pinned: false, departmentIds: [], visibleUntil: null };

  await expectCode('FILE', async () => news().create(await hr(), input, [file('virus.exe', 'application/x-msdownload')]));
  await expectCode('FILE', async () => news().create(await hr(), input, [file('lon.pdf', 'application/pdf', 11 * 1024 * 1024)]));
  await expectCode('FILE', async () => news().create(await hr(), input, Array.from({ length: 6 }, (_, i) => file(`a${i}.png`, 'image/png'))));

  const row = await news().create(await hr(), input, [photo, rules]);
  const listed = (await news().list(await staff())).find((a) => a.id === row.id)!;
  assert.deepEqual(listed.files.map((f) => f.name), ['su-kien.jpg', 'quy-che.docx']);
  assert.equal(await news().canReadFile(await staff(), row.id), true);

  // Tin chỉ gửi một phòng khác thì nhân viên phòng này không mở được file.
  const other = (await c.modules.core.services.org.createDepartment(SYSTEM_HR, { code: 'MKT', name: 'Marketing', parentId: null, headEmployeeId: null, description: null }))!;
  const secret = await news().create(await hr(), { ...input, title: 'Riêng Marketing', departmentIds: [other.id] }, [photo]);
  assert.equal(await news().canReadFile(await staff(), secret.id), false);
  assert.equal(await news().canReadFile(await hr(), secret.id), true);

  // Sửa tin: bỏ file cũ, thêm file mới; tổng không quá 5; id file của tin khác bị bỏ qua.
  const otherFile = (await news().list(await hr())).find((a) => a.id === secret.id)!.files[0].id;
  await expectCode('FILE', async () => news().update(await hr(), row.id, input, Array.from({ length: 4 }, (_, i) => file(`b${i}.png`, 'image/png'))));
  await news().update(await hr(), row.id, input, [file('lich.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')], [listed.files[1].id, otherFile]);
  assert.deepEqual((await news().list(await hr())).find((a) => a.id === row.id)!.files.map((f) => f.name), ['su-kien.jpg', 'lich.xlsx']);
  assert.equal((await news().list(await hr())).find((a) => a.id === secret.id)!.files.length, 1);

  await news().remove(await hr(), row.id);
  assert.equal((await db().select().from(files).where(and(eq(files.ownerType, 'announcement'), eq(files.ownerId, row.id)))).length, 0);
});

test('HOME-01: tin hết hạn vẫn xem lại được, nằm dưới tin còn hạn theo ngày đăng; tin phòng khác vẫn không thấy', async () => {
  setClock('2026-11-04 08:00:00');
  const photo = { buffer: Buffer.alloc(1024, 1), originalname: 'anh.jpg', mimetype: 'image/jpeg', size: 1024 } as Express.Multer.File;
  const post = async (title: string, visibleUntil: string | null, pinned = false, departmentIds: number[] = []) => news().create(await hr(), { title, body: 'x', pinned, departmentIds, visibleUntil }, [photo]);
  const other = (await c.modules.core.services.org.createDepartment(SYSTEM_HR, { code: 'PL', name: 'Pháp lý', parentId: null, headEmployeeId: null, description: null }))!;
  const old = await post('Cũ 1, có ghim', '2026-11-05', true);
  await post('Cũ 2', '2026-11-05');
  const hidden = await post('Cũ của Pháp lý', '2026-11-05', false, [other.id]);
  await post('Còn hạn', null);
  await post('Còn hạn, ghim', '2026-11-30', true);
  setClock('2026-11-06 08:00:00');

  const mine = ['Cũ 1, có ghim', 'Cũ 2', 'Cũ của Pháp lý', 'Còn hạn', 'Còn hạn, ghim'];
  const seen = (await news().list(await staff())).filter((a) => mine.includes(a.title));
  assert.deepEqual(seen.map((a) => [a.title, a.expired]), [['Còn hạn, ghim', false], ['Còn hạn', false], ['Cũ 2', true], ['Cũ 1, có ghim', true]]);
  assert.equal(await news().canReadFile(await staff(), old.id), true);
  assert.equal(await news().canReadFile(await staff(), hidden.id), false);
});

test('Tài liệu công ty: HR đăng PDF, Word; phiên bản mới thay bản hiện hành theo ngày hiệu lực; tự đăng tin; ngừng áp dụng thì nhân viên không thấy', async () => {
  const docs = () => c.modules.core.services.documents;
  const file = (name: string, mimetype: string, size = 2048) => ({ buffer: Buffer.alloc(size, 1), originalname: name, mimetype, size }) as Express.Multer.File;
  const pdf = file('noi-quy.pdf', 'application/pdf');
  const info = { title: 'Nội quy lao động', category: 'Nội quy lao động', number: '01/2026/NQ', description: 'Áp dụng cho toàn công ty.' };

  await expectCode('VALIDATION', async () => docs().create(await hr(), { ...info, effectiveDate: '2026-11-01', note: null }, undefined));
  await expectCode('FILE', async () => docs().create(await hr(), { ...info, effectiveDate: '2026-11-01', note: null }, file('anh.png', 'image/png')));
  await expectCode('VALIDATION', async () => docs().create(await hr(), { ...info, category: 'Không có', effectiveDate: '2026-11-01', note: null }, pdf));

  const created = await docs().create(await hr(), { ...info, effectiveDate: '2026-11-01', note: null }, pdf);
  assert.equal(created.current?.version, 1);
  const post = (await news().list(await staff())).find((a) => a.title === 'Văn bản mới: Nội quy lao động')!;
  assert.equal(post.link, `/tai-lieu?van-ban=${created.id}`);
  assert.match(post.body, /số 01\/2026\/NQ, hiệu lực từ 01\/11\/2026/);

  // Phiên bản 2 hiệu lực sau: bản 1 vẫn là hiện hành tới ngày đó.
  await expectCode('VALIDATION', async () => docs().addVersion(await hr(), created.id, { effectiveDate: '2026-10-01', note: null }, pdf));
  const word = file('noi-quy-sua-doi.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  const updated = await docs().addVersion(await hr(), created.id, { effectiveDate: '2026-12-01', note: 'Sửa giờ làm việc' }, word);
  assert.deepEqual([updated.current?.version, updated.upcoming?.version], [1, 2]);
  assert.ok((await news().list(await staff())).some((a) => a.title === 'Cập nhật văn bản: Nội quy lao động' && a.body.includes('Sửa giờ làm việc')));
  setClock('2026-12-01 08:00:00');
  const later = await docs().detail(await staff(), created.id);
  assert.deepEqual(later.versions.map((v) => [v.version, v.state]), [[2, 'CURRENT'], [1, 'EXPIRED']]);
  assert.equal((await c.modules.core.api.currentDocuments()).find((d) => d.documentId === created.id)?.version, 2);
  setClock('2026-11-02 08:00:00');

  // Nhân viên không sửa được; ngừng áp dụng thì nhân viên không thấy, không mở được file, AGT không dùng.
  assert.equal(has(await staff(), 'core.document', 'create'), false);
  await docs().setStatus(await hr(), created.id, 'INACTIVE');
  assert.equal((await docs().list(await staff(), { category: null, q: null })).some((d) => d.id === created.id), false);
  await expectCode('NOT_FOUND', async () => docs().detail(await staff(), created.id));
  assert.equal(await docs().canReadFile(await staff(), created.id), false);
  assert.equal((await c.modules.core.api.currentDocuments()).some((d) => d.documentId === created.id), false);
  assert.equal((await docs().list(await hr(), { category: null, q: 'nội quy' })).length, 1);

  await docs().remove(await hr(), created.id);
  assert.equal((await db().select().from(files).where(and(eq(files.ownerType, 'company-document'), eq(files.ownerId, created.id)))).length, 0);
});

test('Tổng quan: vừa sang ngày mới đã có số người có ca hôm nay, không đợi nhịp chạy 5 phút; Thứ Bảy thì không ai có ca', async () => {
  setClock('2026-11-10 00:01:00');
  await runDailyJobs(c.modules.att.jobs);
  const { working, notIn } = await home().absentToday(await manager());
  assert.ok(working > 0);
  assert.equal(notIn.length, working);
  assert.equal((await home().attendanceTrend(await manager())).at(-1)!.notIn, working);

  setClock('2026-11-14 00:01:00');
  await runDailyJobs(c.modules.att.jobs);
  assert.equal((await home().absentToday(await manager())).working, 0);
  setClock('2026-11-02 08:00:00');
});
