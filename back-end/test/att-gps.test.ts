import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setClock } from '../src/shared/clock.ts';
import { filesOf, type UploadedFile } from '../src/shared/files.ts';
import { saveSetting } from '../src/shared/settings.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture, SYSTEM_HR } from './helpers.ts';

// Quyết định của chủ dự án: số ca, số lần vào, ra do doanh nghiệp cấu hình; chấm công hằng ngày xác thực GPS theo bán kính.
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
const att = () => c.modules.att.services;
const lvo = () => c.modules.lvo.services;

const MONDAY = '2026-11-02';
const OFFICE = { lat: 21.0285, lng: 105.8542, accuracy: 20 };
const SITE = { name: 'Văn phòng chính', address: '1 Tràng Tiền, Hà Nội', lat: OFFICE.lat, lng: OFFICE.lng, radius: 150 };

before(async () => {
  setClock(`${MONDAY} 07:00:00`);
  c = await boot();
  f = await orgFixture(c);
});
after(async () => {
  setClock(null);
  await closeDb();
});

const staff = () => actorOf('staff@test.vn');
const hr = () => actorOf('hr@test.vn');
const manager = () => actorOf('manager@test.vn');
const webPunch = async (position = OFFICE) => att().punchService.webPunch(await staff(), '10.0.0.5', position);
const shifts = async (date: string) => (await att().scheduleService.effectiveShifts(f.staff.id, date)).map((s) => s.code);
const dayResults = async (date: string) => (await att().timesheet.dayDetail(await hr(), f.staff.id, date)).shifts;
const punchedOn = async (date: string) => (await att().punchService.list(await hr(), { employeeId: f.staff.id, from: date, to: date, limit: 50, offset: 0 })).rows;

async function punchAt(date: string, times: string[]) {
  for (const time of times) {
    setClock(`${date} ${time}:00`);
    await webPunch();
  }
  setClock(`${date} 18:30:00`);
}

async function setCounts(code: string, checkInCount: number, checkOutCount: number) {
  const shift = (await att().shiftService.listShifts()).find((s) => s.code === code)!;
  await att().shiftService.updateShift(SYSTEM_HR, shift.id, { ...shift, checkInCount, checkOutCount });
}

test('Địa điểm: chưa khai báo thì không chấm được; chỉ HR bật được địa điểm chấm công hằng ngày', async () => {
  await assert.rejects(() => webPunch(), /chưa khai báo địa điểm chấm công/);
  const site = await lvo().locations.create(await manager(), { ...SITE, forAttendance: true });
  assert.equal(site.forAttendance, false);
  await assert.rejects(() => webPunch(), /chưa khai báo địa điểm chấm công/);
  assert.equal((await lvo().locations.update(await hr(), site.id, { ...SITE, forAttendance: true }))!.forAttendance, true);
  assert.equal((await lvo().locations.update(await manager(), site.id, { ...SITE, radius: 150, forAttendance: false }))!.forAttendance, true);
});

test('GPS: trong bán kính hợp lệ và lưu vị trí; ngoài bán kính, tín hiệu kém thì báo lỗi và không lưu lượt', async () => {
  setClock(`${MONDAY} 08:00:00`);
  const result = await webPunch({ ...OFFICE, lat: 21.0294 });
  assert.equal(result.place, SITE.name);
  assert.ok(Math.abs(result.distance! - 100) <= 1);
  const [punch] = await punchedOn(MONDAY);
  assert.deepEqual([punch.source, punch.place, punch.distance, punch.lat], ['WEB', SITE.name, result.distance, 21.0294]);

  setClock(`${MONDAY} 08:10:00`);
  await expectCode('MSG-LVO-05', () => webPunch({ ...OFFICE, lat: 21.0305 }));
  await assert.rejects(() => webPunch({ ...OFFICE, lat: 21.0305 }), /Bạn cách địa điểm Văn phòng chính 222 m, vượt bán kính cho phép 150 m/);
  await expectCode('MSG-LVO-06', () => webPunch({ ...OFFICE, accuracy: 300 }));
  assert.equal((await punchedOn(MONDAY)).length, 1);
  setClock(`${MONDAY} 18:30:00`);
});

test('Địa điểm ngừng hoạt động thì không còn được chấm công', async () => {
  const site = (await lvo().locations.list(await hr())).find((l) => l.name === SITE.name)!;
  await lvo().locations.setStatus(await hr(), site.id, 'INACTIVE');
  await assert.rejects(() => webPunch(), /chưa khai báo địa điểm chấm công/);
  await lvo().locations.setStatus(await hr(), site.id, 'ACTIVE');
});

const photo = (overrides: Partial<UploadedFile> = {}) => ({ buffer: Buffer.from('anh'), originalname: 'cham-cong.jpg', mimetype: 'image/jpeg', size: 3, ...overrides }) as UploadedFile;
const punchWith = async (file?: UploadedFile, position = OFFICE) => att().punchService.webPunch(await staff(), '10.0.0.5', position, file);

test('Camera tắt: không cần ảnh và không giữ ảnh gửi kèm', async () => {
  const date = '2026-11-02';
  setClock(`${date} 12:00:00`);
  assert.equal((await att().timesheet.myToday(await staff())).camera, false);
  const result = await punchWith(photo());
  assert.equal(result.photoFileId, null);
  assert.equal((await filesOf('att-punch', f.staff.id)).length, 0);
});

test('Camera bật: bắt buộc ảnh JPG tối đa 2 MB; lượt bị chặn không để lại ảnh; ảnh hợp lệ gắn với lượt chấm', async () => {
  const date = '2026-11-02';
  await saveSetting('att.punch_camera', true);
  setClock(`${date} 12:10:00`);
  assert.equal((await att().timesheet.myToday(await staff())).camera, true);
  const before = (await punchedOn(date)).length;

  await assert.rejects(() => punchWith(), /Hãy chụp ảnh để chấm công/);
  await expectCode('FILE', () => punchWith(photo({ mimetype: 'application/pdf' })));
  await expectCode('FILE', () => punchWith(photo({ size: 3 * 1024 * 1024 })));
  await expectCode('MSG-LVO-05', () => punchWith(photo(), { ...OFFICE, lat: 21.0305 }));
  assert.equal((await punchedOn(date)).length, before);
  assert.equal((await filesOf('att-punch', f.staff.id)).length, 0);

  const result = await punchWith(photo());
  const [saved] = await filesOf('att-punch', f.staff.id);
  assert.equal(result.photoFileId, saved.id);
  assert.equal((await punchedOn(date))[0].photoFileId, saved.id);
  assert.equal((await att().timesheet.dayDetail(await manager(), f.staff.id, date)).punches.at(-1)?.photoFileId, saved.id);
  await saveSetting('att.punch_camera', false);
  setClock(`${MONDAY} 18:30:00`);
});

test('Admin chọn máy chấm công: không chấm được trên hệ thống; chọn lại chấm trên hệ thống thì được', async () => {
  await saveSetting('core.attendance_mode', 'DEVICE');
  assert.equal((await att().timesheet.myToday(await staff())).webPunch, false);
  await assert.rejects(() => punchWith(), /Công ty đang dùng máy chấm công/);
  await saveSetting('core.attendance_mode', 'SYSTEM');
  assert.equal((await att().timesheet.myToday(await staff())).webPunch, true);
});

test('Ca phải có ít nhất 1 lần chấm công', async () => {
  await expectCode('VALIDATION', () => setCounts('SA', 0, 0));
});

test('Cấu hình 2 ca, 2 lần chấm: sáng chỉ vào, chiều chỉ ra thì đủ 1 công và báo đúng số lượt cần chấm', async () => {
  const date = '2026-11-03';
  await setCounts('SA', 1, 0);
  await setCounts('CH', 0, 1);
  setClock(`${date} 07:30:00`);
  assert.equal((await att().timesheet.myToday(await staff())).required, 2);
  await punchAt(date, ['07:55', '17:02']);
  const results = await dayResults(date);
  assert.deepEqual(results.map((r) => [r.status, r.checkIn, r.checkOut]), [['FULL', '07:55', null], ['FULL', null, '17:02']]);
  assert.equal(results.reduce((sum, r) => sum + r.workValue, 0), 1);
  await setCounts('SA', 1, 1);
  await setCounts('CH', 1, 1);
});

test('Đổi số ca: sửa mẫu ca trong ngày thành 1 ca có hiệu lực từ ngày mai, job hằng ngày không để ca cũ chồng ca mới', async () => {
  const { shiftService, scheduleService } = att();
  const today = '2026-11-04';
  setClock(`${today} 09:00:00`);
  const allDay = await shiftService.createShift(SYSTEM_HR, { code: 'CN', name: 'Cả ngày', startTime: '08:00', endTime: '17:00', breakStart: '12:00', breakEnd: '13:00', workValue: 1, flexMinutes: 5, earlyWindow: 60, lateWindow: 60, color: null });
  const template = (await shiftService.listDayTemplates()).find((t) => t.name === 'Hành chính')!;
  await scheduleService.saveDayTemplate(await hr(), template.id, { name: template.name, shiftIds: [allDay.id] });
  assert.deepEqual(await shifts(today), ['SA', 'CH']);
  assert.deepEqual(await shifts('2026-11-05'), ['CN']);
  await scheduleService.runDailyJobs();
  assert.deepEqual(await shifts('2026-11-05'), ['CN']);
});

test('Cấu hình 1 ca: 1 vào 1 ra chỉ cần 2 lượt; đổi thành 2 vào 2 ra thì phải đủ 4 lượt', async () => {
  await punchAt('2026-11-05', ['08:00', '17:00']);
  assert.deepEqual((await dayResults('2026-11-05')).map((r) => [r.status, r.workValue]), [['FULL', 1]]);
  await setCounts('CN', 2, 2);
  await punchAt('2026-11-06', ['08:00', '17:00']);
  assert.deepEqual((await dayResults('2026-11-06')).map((r) => [r.status, r.workValue]), [['MISSING_IN', 0]]);
  await punchAt('2026-11-09', ['08:00', '12:00', '13:00', '17:00']);
  assert.deepEqual((await dayResults('2026-11-09')).map((r) => [r.status, r.workValue]), [['FULL', 1]]);
});

test('Nghỉ nửa ngày: ca cả ngày không chia được, buổi không có ca cũng bị chặn; nghỉ cả ngày vẫn được', async () => {
  const typeId = (await lvo().leaves.types()).find((t) => t.code === 'P')!.id;
  const leave = (date: string, session: 'ALL' | 'AM' | 'PM') => ({ typeId, fromDate: date, toDate: date, firstSession: session, lastSession: session, reason: 'Việc riêng' });
  const date = '2026-11-16';
  setClock('2026-11-10 09:00:00');
  await lvo().balance.runDailyJobs();
  await assert.rejects(async () => lvo().leaves.createDefault(await staff(), leave(date, 'AM')), /là ca cả ngày nên không nghỉ nửa ngày được/);
  await assert.rejects(async () => lvo().leaves.createDefault(await staff(), leave(date, 'PM')), /là ca cả ngày nên không nghỉ nửa ngày được/);
  await lvo().leaves.createDefault(await staff(), leave(date, 'ALL'));

  const morningOnly = '2026-11-17';
  const morning = (await att().shiftService.listShifts()).find((s) => s.code === 'SA')!;
  await att().scheduleService.editDay(await hr(), { employeeId: f.staff.id, date: morningOnly, shiftIds: [morning.id], reason: 'Làm nửa ngày' });
  await assert.rejects(async () => lvo().leaves.createDefault(await staff(), leave(morningOnly, 'PM')), /không có ca buổi chiều/);
  assert.equal((await lvo().leaves.createDefault(await staff(), leave(morningOnly, 'AM'))).days, 0.5);
});
