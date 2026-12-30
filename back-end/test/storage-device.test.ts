import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Response } from 'express';
import { createApp } from '../src/app.ts';
import { S3_FILE_TYPES } from '../src/container.ts';
import { createMemoryStore } from '../src/shared/adapters/object-store.ts';
import { setClock } from '../src/shared/clock.ts';
import { configureObjectStore, deleteFile, moveToObjectStore, readStoredFile, saveFile, sendFile } from '../src/shared/files.ts';
import { saveSetting } from '../src/shared/settings.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture, SYSTEM_HR } from './helpers.ts';

// Chủ dự án chốt 18/11/2026: CV, hợp đồng, ảnh chấm công lưu lên S3 (cấu hình .env); Admin chọn cách thu thập chấm công;
// chế độ máy chấm công nhận File Import và API thiết bị, chế độ chấm trên hệ thống ẩn import.
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
let server: Server;
let base: string;
const store = createMemoryStore();
const upload = (name: string, mime = 'application/pdf') => ({ buffer: Buffer.from(`noi dung ${name}`), originalname: name, mimetype: mime, size: 12 }) as Express.Multer.File;
const att = () => c.modules.att.services;
const OFFICE = { lat: 21.0285, lng: 105.8542, accuracy: 20 };

before(async () => {
  setClock('2026-11-18 08:00:00');
  c = await boot();
  f = await orgFixture(c);
  await c.modules.lvo.services.locations.create(SYSTEM_HR, { name: 'Văn phòng', address: 'Hà Nội', lat: OFFICE.lat, lng: OFFICE.lng, radius: 150, forAttendance: true });
  await new Promise<void>((resolve) => {
    server = createApp(c).listen(0, () => resolve());
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
  configureObjectStore(null, []);
  setClock(null);
  server.close();
  await closeDb();
});

test('S3: CV, hợp đồng, ảnh chấm công lưu lên kho đối tượng; tệp khác vẫn ở ổ đĩa; đọc và xóa đúng nơi', async () => {
  configureObjectStore(store, S3_FILE_TYPES);
  const cvId = await saveFile(SYSTEM_HR, upload('cv.pdf'), 'cv', 1);
  const avatarId = await saveFile(SYSTEM_HR, upload('anh.png', 'image/png'), 'avatar', 1);
  const cv = (await readStoredFile(cvId))!;
  assert.equal(cv.storage, 'S3');
  assert.match(cv.path, /^cv\/2026-11\/.+\.pdf$/);
  assert.equal((await cv.read()).toString(), 'noi dung cv.pdf');
  assert.ok(store.objects.has(cv.path));
  const avatar = (await readStoredFile(avatarId))!;
  assert.equal(avatar.storage, 'LOCAL');
  assert.ok(existsSync(join(process.env.STORAGE_DIR!, avatar.path)));
  await deleteFile(cvId);
  assert.equal(store.objects.has(cv.path), false);
});

test('S3: lệnh chuyển tệp cũ đưa CV, hợp đồng, tài liệu công ty lên kho, giữ bản trên ổ đĩa, chạy lại không chuyển trùng', async () => {
  configureObjectStore(null, []);
  const oldContract = await saveFile(SYSTEM_HR, upload('hd.pdf'), 'contract', 1);
  const oldLeave = await saveFile(SYSTEM_HR, upload('don.pdf'), 'leave', 1);
  const oldDocument = await saveFile(SYSTEM_HR, upload('noi-quy.pdf'), 'company-document', 1);
  configureObjectStore(store, S3_FILE_TYPES);
  const local = (await readStoredFile(oldContract))!.path;
  const first = await moveToObjectStore();
  assert.equal(first.moved, 2);
  assert.equal((await readStoredFile(oldDocument))!.storage, 'S3');
  const moved = (await readStoredFile(oldContract))!;
  assert.equal(moved.storage, 'S3');
  assert.equal((await moved.read()).toString(), 'noi dung hd.pdf');
  assert.ok(existsSync(join(process.env.STORAGE_DIR!, local)));
  assert.equal((await readStoredFile(oldLeave))!.storage, 'LOCAL');
  assert.equal((await moveToObjectStore()).moved, 0);
});

test('Chấm công trên hệ thống (mặc định): có trang Chấm công, ảnh chấm công lên S3, không nhập tệp, thiết bị không gửi được', async () => {
  const staff = await actorOf('staff@test.vn');
  assert.equal((await att().timesheet.myToday(staff)).webPunch, true);
  await saveSetting('att.punch_camera', true);
  const punch = await att().punchService.webPunch(staff, '10.0.0.5', OFFICE, upload('selfie.jpg', 'image/jpeg'));
  assert.equal((await readStoredFile(punch.photoFileId!))!.storage, 'S3');
  await saveSetting('att.punch_camera', false);
  await assert.rejects(async () => att().punchService.previewImport(await actorOf('hr@test.vn'), upload('x.csv', 'text/csv')), /không nhập tệp/);
  await assert.rejects(async () => att().punchService.receiveFromDevice('Máy 1', [{ employeeCode: f.staff.code, time: '2026-11-18 08:05' }]), /không nhận dữ liệu từ thiết bị/);
});

test('Máy chấm công: không chấm trên hệ thống; khóa API do Admin tạo, chỉ hiện một lần, thu hồi được; dòng lỗi bỏ qua', async () => {
  await saveSetting('core.attendance_mode', 'DEVICE');
  const staff = await actorOf('staff@test.vn');
  assert.equal((await att().timesheet.myToday(staff)).webPunch, false);
  await assert.rejects(async () => att().punchService.webPunch(staff, '10.0.0.5', OFFICE), /máy chấm công/);

  const admin = { ...SYSTEM_HR, name: 'Admin kiểm thử', roles: ['ADMIN'] };
  const { key, device } = await att().devices.createKey(admin, 'Máy cổng chính');
  assert.match(key, /^hrm_/);
  assert.equal(device!.prefix, key.slice(0, 10));
  assert.equal(JSON.stringify(await att().devices.listKeys()).includes(key), false);

  const result = await att().devices.receive(key, [
    { employeeCode: f.staff.code, time: '2026-11-18 08:10' },
    { employeeCode: f.staff.code, time: '2026-11-18T08:10:30' },
    { employeeCode: 'NV99999', time: '2026-11-18 08:02' },
    { employeeCode: f.manager.code, time: '18/11/2026 08:03' },
  ]);
  assert.equal(result.accepted, 1);
  assert.deepEqual(result.rejected.map((r) => [r.index, r.error]), [[1, 'Trùng lượt chấm'], [2, 'Mã NV không tồn tại'], [3, 'Sai định dạng thời điểm']]);
  const { rows: punches } = await att().punchService.list(await actorOf('hr@test.vn'), { employeeId: f.staff.id, from: '2026-11-18', to: '2026-11-18', limit: 50, offset: 0 });
  assert.ok(punches.some((p) => p.source === 'DEVICE' && p.device === 'Máy cổng chính'));

  await expectCode('UNAUTHENTICATED', () => att().devices.receive('hrm_sai', [{ employeeCode: f.staff.code, time: '2026-11-18 12:00' }]));
  await att().devices.revokeKey(admin, device!.id);
  await expectCode('UNAUTHENTICATED', () => att().devices.receive(key, [{ employeeCode: f.staff.code, time: '2026-11-18 12:00' }]));
});

test('HTTP: thiết bị gửi bằng Bearer key; /auth/me cho biết cách thu thập chấm công để ẩn hiện menu', async () => {
  const admin = { ...SYSTEM_HR, name: 'Admin kiểm thử', roles: ['ADMIN'] };
  const { key } = await att().devices.createKey(admin, 'Phần mềm ABC');
  const send = (auth: string) =>
    fetch(`${base}/api/device/punches`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: auth }, body: JSON.stringify({ punches: [{ employeeCode: f.manager.code, time: '2026-11-18 17:30' }] }) });
  assert.equal((await send('Bearer hrm_khong_dung')).status, 401);
  const ok = await send(`Bearer ${key}`);
  assert.equal(ok.status, 200);
  assert.equal(((await ok.json()) as { accepted: number }).accepted, 1);

  const { hashPassword } = await import('../src/modules/core/services/auth.service.ts');
  const accounts = await import('../src/modules/core/models/account.repo.ts');
  await accounts.setPassword((await accounts.findUserByEmail('staff@test.vn'))!.id, hashPassword('Test@123'), false);
  const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'staff@test.vn', password: 'Test@123' }) });
  const cookie = login.headers.get('set-cookie')!.split(';')[0];
  const me = (await (await fetch(`${base}/api/auth/me`, { headers: { Cookie: cookie } })).json()) as { attendanceMode: string };
  assert.equal(me.attendanceMode, 'DEVICE');
  await saveSetting('core.attendance_mode', 'SYSTEM');
});

test('Tệp nhập chấm công và tệp kết quả: chỉ người có quyền nhập tải được', async () => {
  configureObjectStore(null, []);
  const source = await saveFile(SYSTEM_HR, upload('cham-cong.csv', 'text/csv'), 'att-import', null);
  const result = await saveFile(SYSTEM_HR, upload('ket-qua.csv', 'text/csv'), 'att-import', 1);
  const download = async (email: string, id: number) => {
    const headers: string[] = [];
    await sendFile(await actorOf(email), id, { setHeader: (name: string) => headers.push(name), send: () => {} } as unknown as Response);
    return headers.length;
  };
  for (const id of [source, result]) {
    await expectCode('FORBIDDEN', () => download('staff@test.vn', id));
    assert.ok(await download('hr@test.vn', id));
  }
});
