import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import * as versions from '../src/modules/core/models/form-version.repo.ts';
import { setClock } from '../src/shared/clock.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture, sendOt } from './helpers.ts';

// Màn quản lý loại đơn (chủ dự án chốt 22/12/2026): loại gốc không ngừng, không xóa; loại HR tạo chỉ xóa khi chưa có đơn.
let c: Awaited<ReturnType<typeof boot>>;

const core = () => c.modules.core.services;
const lvo = () => c.modules.lvo.services;
const hr = () => actorOf('hr@test.vn');
const staff = () => actorOf('staff@test.vn');

const LEAVE = { paid: false, deductAnnual: false, countsAsWork: false, remoteWork: false, requirePunch: false, allowHalfDay: true, noticeDays: 0, backdateDays: 0, maxDays: null, requireAttachment: false, workflowId: null, description: null };

before(async () => {
  setClock('2026-12-14 09:00:00');
  c = await boot();
  await orgFixture(c);
});

after(async () => {
  setClock(null);
  await closeDb();
});

const otSystem = async () => (await core().workflows.listTypes()).find((t) => t.base === 'ot' && t.isSystem)!;
const otType = async (code: string) => {
  const system = await otSystem();
  return core().workflows.saveType(await hr(), null, { code, name: `OT ${code}`, base: 'ot', workflowId: system.workflowId, description: null, status: 'ACTIVE' });
};

test('Loại gốc của đơn gốc không xóa được; loại HR tạo chưa có đơn thì xóa hẳn, kể cả phiên bản form', async () => {
  const system = await otSystem();
  await expectCode('VALIDATION', async () => core().workflows.deleteType(await hr(), system.id));

  const type = await otType('OTX');
  assert.equal((await core().workflows.listTypes()).find((t) => t.id === type.id)!.deletable, true);
  await core().workflows.deleteType(await hr(), type.id);
  assert.equal((await core().workflows.listTypes()).some((t) => t.id === type.id), false);
  assert.deepEqual(await versions.list(type.id), []);
});

test('Loại HR tạo đã có đơn thì không xóa được, chỉ ngừng dùng', async () => {
  const type = await otType('OTY');
  await sendOt(c, await staff(), { date: '2026-12-15', startTime: '18:00', endTime: '19:00', reason: 'Gấp' }, type.id);
  assert.equal((await core().workflows.listTypes()).find((t) => t.id === type.id)!.deletable, false);
  await expectCode('VALIDATION', async () => core().workflows.deleteType(await hr(), type.id));
  const system = await otSystem();
  const stopped = await core().workflows.saveType(await hr(), type.id, { code: 'OTY', name: 'OT OTY', base: 'ot', workflowId: system.workflowId, description: null, status: 'INACTIVE' });
  assert.equal(stopped.status, 'INACTIVE');
});

test('Đơn nghỉ: Nghỉ phép năm là loại gốc, không ngừng, không xóa; loại nghỉ khác chưa có đơn thì xóa được, có đơn thì không', async () => {
  const types = await lvo().types.list(await hr());
  assert.deepEqual(types.filter((t) => t.isSystem).map((t) => t.code), ['P']);
  const annual = types.find((t) => t.code === 'P')!;
  await expectCode('VALIDATION', async () => lvo().types.setStatus(await hr(), annual.id, 'INACTIVE'));
  await expectCode('VALIDATION', async () => lvo().types.remove(await hr(), annual.id));

  const empty = await lvo().types.create(await hr(), { ...LEAVE, code: 'XA', name: 'Nghỉ thử xóa' });
  assert.equal((await lvo().types.list(await hr())).find((t) => t.id === empty.id)!.deletable, true);
  await lvo().types.remove(await hr(), empty.id);
  assert.equal((await lvo().types.list(await hr())).some((t) => t.id === empty.id), false);

  const used = await lvo().types.create(await hr(), { ...LEAVE, code: 'XB', name: 'Nghỉ đã dùng' });
  await lvo().leaves.createDefault(await staff(), { typeId: used.id, fromDate: '2026-12-21', toDate: '2026-12-21', firstSession: 'ALL', lastSession: 'ALL', reason: 'Việc riêng' });
  assert.equal((await lvo().types.list(await hr())).find((t) => t.id === used.id)!.deletable, false);
  await expectCode('VALIDATION', async () => lvo().types.remove(await hr(), used.id));
});
