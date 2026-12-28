import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { dm, eachDay, weekday } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, notFound } from '../../../shared/errors.ts';
import type { EventBus } from '../../../shared/events.ts';
import { saveSetting, setting } from '../../../shared/settings.ts';
import * as repo from '../models/calendar.repo.ts';
import { defaultHolidays, type DayType } from '../models/policy.ts';

export type CalendarService = ReturnType<typeof createCalendarService>;

export function createCalendarService({ events }: { events: EventBus }) {
  const weeklyOff = () => setting<number[]>('att.weekly_off');

  // Trả về hàm tra loại ngày, để các vòng lặp nhiều ngày không truy vấn lại từng ngày.
  async function resolver(from: string, to: string) {
    const periods = await repo.periodsOverlapping(from, to);
    const off = weeklyOff();
    return (date: string): DayType => {
      const period = periods.find((p) => p.fromDate <= date && p.toDate >= date);
      if (period) return period.type;
      return off.includes(weekday(date)) ? 'WEEKLY_OFF' : 'WORK';
    };
  }

  const dayType = async (date: string) => (await resolver(date, date))(date);

  // BR-ATT-01.
  async function assertPeriod(data: repo.CalendarPeriodInput, id?: number) {
    if (data.fromDate > data.toDate) fail('VALIDATION', 'Từ ngày phải trước hoặc bằng Đến ngày.');
    const clash = await repo.firstOverlap(data.fromDate, data.toDate, id);
    if (clash) fail('MSG-ATT-07', t('Khoảng ngày trùng với {name} ({fromDate}–{toDate}).', { name: clash.name, fromDate: dm(clash.fromDate), toDate: dm(clash.toDate) }));
    if (data.type === 'MAKEUP' && eachDay(data.fromDate, data.toDate).some((d) => !weeklyOff().includes(weekday(d)))) {
      fail('VALIDATION', 'Ngày làm bù chỉ đặt vào ngày nghỉ hằng tuần.');
    }
  }

  const changed = (from: string, to: string) => events.emit('calendar.changed', { dates: eachDay(from, to) });

  function createPeriod(actor: Actor, data: repo.CalendarPeriodInput) {
    return tx(async () => {
      await assertPeriod(data);
      const row = await repo.insertPeriod(data);
      await audit(actor, 'Thêm kỳ nghỉ', 'att.calendar', row.id, null, data);
      await changed(data.fromDate, data.toDate);
      return row;
    });
  }

  function updatePeriod(actor: Actor, id: number, data: repo.CalendarPeriodInput) {
    return tx(async () => {
      const before = (await repo.findPeriod(id)) ?? notFound('Kỳ nghỉ');
      await assertPeriod(data, id);
      await repo.updatePeriod(id, data);
      await audit(actor, 'Sửa kỳ nghỉ', 'att.calendar', id, before, data);
      await changed(before.fromDate < data.fromDate ? before.fromDate : data.fromDate, before.toDate > data.toDate ? before.toDate : data.toDate);
    });
  }

  function deletePeriod(actor: Actor, id: number) {
    return tx(async () => {
      const before = (await repo.findPeriod(id)) ?? notFound('Kỳ nghỉ');
      await repo.deletePeriod(id);
      await audit(actor, 'Xóa kỳ nghỉ', 'att.calendar', id, before);
      await changed(before.fromDate, before.toDate);
    });
  }

  // BR-ATT-01: mỗi năm chỉ khởi tạo bộ ngày lễ mặc định một lần.
  function initYear(actor: Actor, year: number) {
    return tx(async () => {
      const done = setting<number[]>('att.holiday_years') ?? [];
      if (done.includes(year)) fail('VALIDATION', t('Năm {year} đã khởi tạo bộ ngày lễ.', { year }));
      for (const holiday of defaultHolidays(year)) await createPeriod(actor, { ...holiday, type: 'HOLIDAY', note: null });
      await saveSetting('att.holiday_years', [...done, year]);
      return repo.periodsOverlapping(`${year}-01-01`, `${year}-12-31`);
    });
  }

  async function view(year: number) {
    return {
      weeklyOff: weeklyOff(),
      initialized: (setting<number[]>('att.holiday_years') ?? []).includes(year),
      periods: await repo.periodsOverlapping(`${year}-01-01`, `${year}-12-31`),
    };
  }

  return { resolver, dayType, view, createPeriod, updatePeriod, deletePeriod, initYear };
}
