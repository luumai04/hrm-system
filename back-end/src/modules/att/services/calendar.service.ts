import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { addDays, dm, eachDay, today, weekday } from '../../../shared/clock.ts';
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

  // Ngày lễ mặc định chưa có trong lịch của năm; ngày đã có kỳ nghỉ nào khác thì coi như HR đã sắp xếp.
  async function missingHolidays(year: number) {
    const existing = await repo.periodsOverlapping(`${year}-01-01`, `${year}-12-31`);
    return defaultHolidays(year).filter((h) => !existing.some((p) => p.fromDate <= h.toDate && p.toDate >= h.fromDate));
  }

  // BR-ATT-01, sửa 30/12/2026: năm đã khởi tạo thì tạo lại được, chỉ thêm ngày còn thiếu (vd. ngày lễ luật mới bổ sung).
  function initYear(actor: Actor, year: number) {
    return tx(async () => {
      const done = setting<number[]>('att.holiday_years') ?? [];
      const missing = await missingHolidays(year);
      if (done.includes(year) && !missing.length) fail('VALIDATION', t('Năm {year} đã có đủ bộ ngày lễ.', { year }));
      for (const holiday of missing) await createPeriod(actor, { ...holiday, type: 'HOLIDAY', note: null });
      if (!done.includes(year)) await saveSetting('att.holiday_years', [...done, year]);
      return repo.periodsOverlapping(`${year}-01-01`, `${year}-12-31`);
    });
  }

  // Ngày lễ trùng ngày nghỉ hằng tuần được nghỉ bù vào ngày làm việc kế tiếp. Ngày Nghỉ đặc biệt HR đã đặt ngay sau lễ được coi là nghỉ bù.
  async function missingCompensations(year: number) {
    const all = await repo.periodsOverlapping(`${year}-01-01`, `${year + 1}-01-31`);
    const off = weeklyOff();
    if (off.length === 7) return [];
    const claimed = new Set<string>();
    const missing: { holiday: string; fromDate: string; toDate: string }[] = [];
    for (const holiday of all.filter((p) => p.type === 'HOLIDAY').sort((a, b) => a.fromDate.localeCompare(b.fromDate))) {
      const dates = [];
      for (const lost of eachDay(holiday.fromDate, holiday.toDate).filter((d) => d.startsWith(String(year)) && off.includes(weekday(d)))) {
        let date = lost;
        let type: DayType;
        do {
          date = addDays(date, 1);
          type = all.find((p) => p.fromDate <= date && p.toDate >= date)?.type ?? (off.includes(weekday(date)) ? 'WEEKLY_OFF' : 'WORK');
        } while (claimed.has(date) || (type !== 'WORK' && type !== 'SPECIAL_OFF'));
        claimed.add(date);
        if (type === 'WORK' && date > today()) dates.push(date);
      }
      for (const date of dates) {
        const last = missing.at(-1);
        if (last?.holiday === holiday.name && addDays(last.toDate, 1) === date) last.toDate = date;
        else missing.push({ holiday: holiday.name, fromDate: date, toDate: date });
      }
    }
    return missing;
  }

  function addCompensations(actor: Actor, year: number) {
    return tx(async () => {
      const missing = await missingCompensations(year);
      if (!missing.length) fail('VALIDATION', t('Năm {year} không còn ngày nghỉ bù nào cần thêm.', { year }));
      for (const { holiday, fromDate, toDate } of missing) await createPeriod(actor, { name: `Nghỉ bù ${holiday}`.slice(0, 100), type: 'SPECIAL_OFF', fromDate, toDate, note: null });
    });
  }

  async function view(year: number) {
    return {
      weeklyOff: weeklyOff(),
      initialized: (setting<number[]>('att.holiday_years') ?? []).includes(year),
      periods: await repo.periodsOverlapping(`${year}-01-01`, `${year}-12-31`),
      missing: (await missingHolidays(year)).map((h) => h.name),
      compensations: await missingCompensations(year),
    };
  }

  return { resolver, dayType, view, createPeriod, updatePeriod, deletePeriod, initYear, addCompensations };
}
