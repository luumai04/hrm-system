import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { notifications } from '../src/shared/schema.ts';
import { setClock } from '../src/shared/clock.ts';
import { db } from '../src/shared/db.ts';
import { closePeriod } from '../src/modules/att/models/period.repo.ts';
import { deleteResultsOfDay, scheduledWithoutResult } from '../src/modules/att/models/punch.repo.ts';
import { actorOf, boot, closeDb, orgFixture } from './helpers.ts';

// ATT mục 6.3 bước 4: chốt công cuối ngày, kể cả khi máy chủ không chạy đúng ngày đó.
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
const att = () => c.modules.att.services;

const [MONDAY, TUESDAY, WEDNESDAY, THURSDAY, SUNDAY] = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-08'];
const hr = () => actorOf('hr@test.vn');
const calendar = async () => new Map((await att().timesheet.calendarView(await hr(), f.staff.id, MONDAY, SUNDAY)).map((d) => [d.date, d]));
const noticesOf = async (date: string) => {
  const staff = await actorOf('staff@test.vn');
  return (await db().select().from(notifications).where(eq(notifications.userId, staff.id!))).filter((n) => n.title.includes(date));
};

before(async () => {
  setClock(`${MONDAY} 07:00:00`);
  c = await boot();
  f = await orgFixture(c);
});
after(async () => {
  setClock(null);
  await closeDb();
});

test('Ngày đã qua có ca mà chưa tính công có trạng thái riêng, khác ngày không có ca', async () => {
  setClock(`${THURSDAY} 09:00:00`);
  const days = await calendar();
  assert.equal(days.get(TUESDAY)!.tone, 'pending');
  assert.equal(days.get('2026-11-06')!.tone, 'none', 'ngày chưa tới');
  setClock('2026-11-09 07:00:00');
  assert.equal((await calendar()).get(SUNDAY)!.tone, 'none', 'ngày nghỉ, không có ca');
  const row = (await att().timesheet.matrix(await hr(), { from: MONDAY, to: SUNDAY })).rows.find((r) => r.employeeId === f.staff.id)!;
  assert.deepEqual([row.cells[TUESDAY].tone, row.cells[SUNDAY].tone], ['pending', 'none']);
});

test('Máy chủ nghỉ hai ngày: bật lại thì mọi ngày trong kỳ chưa chốt đều có kết quả đã chốt', async () => {
  setClock(`${THURSDAY} 09:00:00`);
  await att().processing.finalizeDue();
  const days = await calendar();
  for (const date of [MONDAY, TUESDAY, WEDNESDAY]) {
    assert.deepEqual(days.get(date)!.shifts.map((s) => [s.status, s.final]), [['ABSENT', true], ['ABSENT', true]], date);
    assert.equal(days.get(date)!.tone, 'bad', date);
  }
});

test('Một ngày thiếu hai ca chỉ báo một lần, kể cả khi hai ca chốt ở hai thời điểm', async () => {
  assert.equal((await noticesOf('03/11')).length, 1);
  setClock(`${THURSDAY} 14:30:00`);
  await att().processing.finalizeDue();
  assert.equal((await noticesOf('05/11')).length, 1, 'ca sáng chốt trước');
  setClock(`${THURSDAY} 23:00:00`);
  await att().processing.finalizeDue();
  assert.equal((await noticesOf('05/11')).length, 1, 'ca chiều chốt sau');
});

test('Kỳ công đã chốt không bị tính lại; ngày đổi ca không bị tính đi tính lại', async () => {
  const { periods, scheduleService } = att();
  setClock('2026-12-02 09:00:00');
  const [shift] = await scheduleService.effectiveShifts(f.staff.id, '2026-12-01');
  await scheduleService.editDay(await hr(), { employeeId: f.staff.id, date: '2026-12-01', shiftIds: [shift.id], reason: 'Chỉ làm ca sáng' });
  await att().processing.finalizeDue();
  assert.deepEqual(await scheduledWithoutResult('2026-12-02'), []);

  await closePeriod((await periods.ensurePeriod(MONDAY)).id, 'HR');
  await deleteResultsOfDay(f.staff.id, WEDNESDAY);
  await att().processing.finalizeDue();
  assert.equal((await calendar()).get(WEDNESDAY)!.shifts.length, 0);
});
