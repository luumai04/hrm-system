import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { addDays, diffDays, dm, eachDay, today, weekday } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, notFound } from '../../../shared/errors.ts';
import type { EventBus } from '../../../shared/events.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { setting } from '../../../shared/settings.ts';
import { assertInScope, departmentTree, scopeIds, type CoreApi } from '../../core/index.ts';
import type { AbsencePort } from '../ports.ts';
import type { CalendarService } from './calendar.service.ts';
import type { PeriodService } from './period.service.ts';
import { findOverlap, type DayType, type WorkMode } from '../models/policy.ts';
import type { ProcessingService } from './processing.service.ts';
import * as repo from '../models/schedule.repo.ts';
import type { Shift } from '../models/schema.ts';
import * as shifts from '../models/shift.repo.ts';
import type { CompanyMode, ShiftService } from './shift.service.ts';

const HORIZON_DAYS = 45;

type ScheduleTemplate = NonNullable<Awaited<ReturnType<typeof shifts.findScheduleTemplate>>>;

export interface PunchModeBulkInput {
  from: string;
  to: string;
  weekdays: number[];
  employeeIds: number[];
  departmentIds: number[];
  online: boolean;
}

export interface BulkInput {
  scheduleTemplateId: number | null;
  dayTemplateId: number | null;
  weekdays: number[];
  employeeIds: number[];
  departmentIds: number[];
  from: string;
  to: string;
  onConflict: 'OVERWRITE' | 'SKIP';
}

interface Deps {
  core: CoreApi;
  absence: AbsencePort;
  calendar: CalendarService;
  periods: PeriodService;
  processing: ProcessingService;
  shiftService: ShiftService;
  events: EventBus;
  notifier: Notifier;
}

export type ScheduleService = ReturnType<typeof createScheduleService>;

export function createScheduleService({ core, absence, calendar, periods, processing, shiftService, events, notifier }: Deps) {
  function templateDayIndex(template: ScheduleTemplate, date: string, anchor = template.anchorDate) {
    if (template.kind === 'WEEK') return weekday(date);
    return (((diffDays(anchor, date) % template.cycleDays) + template.cycleDays) % template.cycleDays) + 1;
  }

  async function templateShiftsFor(template: ScheduleTemplate, date: string, type: DayType, anchor?: string): Promise<Shift[]> {
    const day = template.days.find((d) => d.dayIndex === templateDayIndex(template, date, anchor));
    // Ngày làm bù rơi vào ngày nghỉ của lịch mẫu: dùng khung giờ của ngày làm việc đầu tiên.
    const dayTemplateId = day?.dayTemplateId ?? (type === 'MAKEUP' ? template.days.find((d) => d.dayTemplateId)?.dayTemplateId : null);
    return dayTemplateId ? shifts.dayTemplateShifts(dayTemplateId) : [];
  }

  // BR-ATT-05, đã sửa theo quyết định của chủ dự án: ngày Lễ vẫn sinh ca để tính đủ công; Nghỉ đặc biệt không sinh.
  const GENERATED_DAY_TYPES: DayType[] = ['WORK', 'MAKEUP', 'HOLIDAY'];

  async function generateFixed(employeeIds: number[] | null, from: string, to: string) {
    const templateId = setting<number | null>('att.default_schedule');
    const template = templateId ? await shifts.findScheduleTemplate(templateId) : undefined;
    if (!template) return;
    const typeOf = await calendar.resolver(from, to);
    const modes = await shifts.employeeModes();
    const active = await core.activeEmployees();
    for (const employee of active.filter((e) => !employeeIds || employeeIds.includes(e.id))) {
      if ((await shiftService.modeOf(employee.id, modes)) !== 'FIXED') continue;
      const start = from > employee.joinDate ? from : employee.joinDate;
      const end = employee.resignDate && employee.resignDate < to ? employee.resignDate : to;
      // Ô đã có lịch (nháp hoặc HR sửa tay) thì giữ nguyên, không chèn thêm ca tự động đã xuất bản.
      const taken = new Set((await repo.entriesInRange([employee.id], start, end)).map((e) => e.date));
      const rows: repo.ScheduleRow[] = [];
      for (const date of eachDay(start, end)) {
        if (!GENERATED_DAY_TYPES.includes(typeOf(date)) || taken.has(date)) continue;
        for (const shift of await templateShiftsFor(template, date, typeOf(date))) {
          rows.push({ employeeId: employee.id, date, shiftId: shift.id, status: 'PUBLISHED', origin: 'AUTO' });
        }
      }
      await repo.insertEntries(rows);
      // Đơn nghỉ dài hơn phần lịch đã sinh được tính tiếp số ngày theo lịch vừa sinh thêm.
      if (rows.length) await events.emit('schedule.changed', { employeeId: employee.id, dates: [rows[0].date, rows.at(-1)!.date] });
    }
  }

  const horizon = () => addDays(today(), HORIZON_DAYS);

  // Thay đổi chế độ hoặc lịch mẫu có hiệu lực từ ngày hôm sau (ATT mục 4).
  async function regenerateFromTomorrow() {
    const ids = (await core.activeEmployees()).map((e) => e.id);
    const tomorrow = addDays(today(), 1);
    await repo.deleteAutoFrom(ids, tomorrow);
    await generateFixed(ids, tomorrow, horizon());
  }

  // Mẫu khung giờ và lịch mẫu là nguồn của lịch tự động: sửa số ca thì lịch đổi theo, không để ca cũ và ca mới chồng nhau.
  function saveDayTemplate(actor: Actor, id: number | null, input: { name: string; shiftIds: number[] }) {
    return tx(async () => {
      const saved = await shiftService.saveDayTemplate(actor, id, input);
      await regenerateFromTomorrow();
      return saved;
    });
  }

  function saveScheduleTemplate(actor: Actor, id: number | null, input: shifts.ScheduleTemplateInput) {
    return tx(async () => {
      const saved = await shiftService.saveScheduleTemplate(actor, id, input);
      await regenerateFromTomorrow();
      return saved;
    });
  }

  // Đổi cách xếp lịch luôn kéo theo sinh lại lịch, nên hai bước nằm chung một thao tác.
  function changeCompanyMode(actor: Actor, input: { companyMode: CompanyMode; defaultScheduleId: number | null }) {
    return tx(async () => {
      await shiftService.setCompanyMode(actor, input);
      await regenerateFromTomorrow();
    });
  }

  function changeEmployeeMode(actor: Actor, employeeId: number, mode: WorkMode) {
    return tx(async () => {
      await shiftService.setEmployeeMode(actor, employeeId, mode);
      await regenerateFromTomorrow();
    });
  }

  async function onEmployeeChanged(employeeId: number, changedFrom?: string) {
    const employee = await core.employee(employeeId);
    if (!employee) return;
    if (employee.resignDate) await repo.deleteAutoFrom([employeeId], addDays(employee.resignDate, 1));
    const { start } = periods.rangeOf(today());
    await generateFixed([employeeId], employee.joinDate > start ? employee.joinDate : start, horizon());
    const from = [changedFrom && changedFrom < start ? changedFrom : start, employee.joinDate].toSorted().at(-1)!;
    // Có hoặc hủy ngày nghỉ việc, đợt tạm nghỉ thì đơn nghỉ trùng thời gian đó cũng bỏ hoặc thêm lại ngày.
    await events.emit('schedule.changed', { employeeId, dates: [from, '9999-12-31'] });
    await processing.processDays(employeeId, eachDay(from, today()));
  }

  // F01.4: sửa lịch thì sinh lại ca tự động và tính lại các ngày chưa chốt.
  async function onCalendarChanged(dates: string[]) {
    const open: string[] = [];
    for (const date of dates) if (!(await periods.isDateClosed(date))) open.push(date);
    if (!open.length) return;
    const ids = (await core.activeEmployees()).map((e) => e.id);
    await repo.deleteAutoOnDates(ids, open);
    await generateFixed(ids, open[0], open.at(-1)!);
    for (const id of ids) await processing.processDays(id, open);
  }

  async function shiftsFromInput(input: { dayTemplateId?: number | null; shiftIds?: number[] }) {
    if (input.dayTemplateId) return shifts.dayTemplateShifts(input.dayTemplateId);
    return input.shiftIds?.length ? shifts.shiftsByIds(input.shiftIds) : [];
  }

  async function dayViolation(employeeId: number, date: string): Promise<string | null> {
    const employee = (await core.employee(employeeId)) ?? notFound('Nhân viên');
    if (date < employee.joinDate || (employee.resignDate && date > employee.resignDate)) return t('Ngoài thời gian làm việc');
    if (await periods.isDateClosed(date)) return t('Thuộc kỳ công đã chốt');
    return null;
  }

  // BR-ATT-03. Trả lý do thay vì ném lỗi để phân ca hàng loạt liệt kê được từng ngày.
  async function cellViolation(employeeId: number, date: string, next: Shift[]): Promise<string | null> {
    const outside = await dayViolation(employeeId, date);
    if (outside) return outside;
    const clash = findOverlap(next);
    if (clash) return t('Ca {code} chồng giờ với ca {code2} ngày {date}.', { code: clash[0].code, code2: clash[1].code, date: dm(date) });
    return null;
  }

  // F05.1. Ô chưa có ca đã xuất bản luôn lưu thành Nháp, kể cả nhân viên Cố định đã xóa ca của ngày (quyết định của chủ dự án).
  async function setCell(actor: Actor, input: { employeeId: number; date: string; dayTemplateId?: number | null; shiftIds?: number[] }) {
    await assertInScope(actor, 'att.assign', input.employeeId);
    const entries = await repo.cellEntries(input.employeeId, input.date);
    if (entries.some((e) => e.status === 'PUBLISHED')) fail('VALIDATION', 'Ngày đã công bố, hãy dùng chức năng sửa ca một ngày.');
    const next = await shiftsFromInput(input);
    const violation = await cellViolation(input.employeeId, input.date, next);
    if (violation) fail('MSG-ATT-06', violation);
    await tx(async () => {
      await repo.deleteCell(input.employeeId, input.date);
      await repo.insertEntries(next.map((s) => ({ employeeId: input.employeeId, date: input.date, shiftId: s.id, status: 'DRAFT', origin: 'MANUAL' })));
      await audit(actor, 'Phân ca', 'att.assign', input.employeeId, null, input);
    });
  }

  async function bulkTargets(actor: Actor, input: BulkInput) {
    const fromDepartments: number[] = [];
    for (const id of input.departmentIds) fromDepartments.push(...(await core.activeIdsInDepartments(await departmentTree(id))));
    const allowed = await scopeIds(actor, 'att.assign');
    const modes = await shifts.employeeModes();
    const ids: number[] = [];
    for (const id of new Set([...input.employeeIds, ...fromDepartments])) {
      if ((!allowed || allowed.includes(id)) && (await shiftService.modeOf(id, modes)) === 'SHIFT') ids.push(id);
    }
    return ids;
  }

  // F05.2, BR-ATT-04: xem trước và xác nhận dùng chung một luồng, ngày lỗi không chặn ngày hợp lệ.
  async function bulkAssign(actor: Actor, input: BulkInput, commit: boolean) {
    const months = diffDays(input.from, input.to) / 30;
    if (input.from > input.to) fail('VALIDATION', 'Từ ngày phải trước hoặc bằng Đến ngày.');
    if (months > setting('att.bulk_max_months')) fail('VALIDATION', t('Khoảng ngày tối đa {n} tháng.', { n: setting('att.bulk_max_months') }));
    const template = input.scheduleTemplateId ? await shifts.findScheduleTemplate(input.scheduleTemplateId) : undefined;
    const typeOf = await calendar.resolver(input.from, input.to);
    const summary = { created: 0, replaced: 0, skipped: [] as { employeeId: number; date: string; reason: string }[], warning: months > setting('att.bulk_warn_months') };
    const apply = async () => {
      for (const employeeId of await bulkTargets(actor, input)) {
        for (const date of eachDay(input.from, input.to)) {
          if (input.weekdays.length && !input.weekdays.includes(weekday(date))) continue;
          const next = template ? await templateShiftsFor(template, date, typeOf(date), input.from) : await shiftsFromInput(input);
          if (!next.length) continue;
          const violation = await cellViolation(employeeId, date, next);
          if (violation) {
            summary.skipped.push({ employeeId, date, reason: violation });
            continue;
          }
          const entries = await repo.cellEntries(employeeId, date);
          if (entries.length && input.onConflict === 'SKIP') {
            summary.skipped.push({ employeeId, date, reason: t('Đã có lịch') });
            continue;
          }
          summary[entries.length ? 'replaced' : 'created'] += 1;
          if (!commit) continue;
          await repo.deleteCell(employeeId, date);
          await repo.insertEntries(next.map((s) => ({ employeeId, date, shiftId: s.id, status: 'DRAFT', origin: 'MANUAL' })));
        }
      }
    };
    if (commit) await tx(apply);
    else await apply();
    if (commit) await audit(actor, 'Phân ca hàng loạt', 'att.assign', null, null, { ...input, created: summary.created, replaced: summary.replaced });
    return summary;
  }

  // F05.3.
  function publish(actor: Actor, input: { from: string; to: string; employeeIds: number[]; departmentId: number | null }) {
    return tx(async () => {
      const allowed = await scopeIds(actor, 'att.assign');
      const pool = input.departmentId ? await core.activeIdsInDepartments(await departmentTree(input.departmentId)) : input.employeeIds;
      const base = pool.length ? pool : (allowed ?? (await core.activeEmployees()).map((e) => e.id));
      const ids = allowed ? base.filter((id) => allowed.includes(id)) : base;
      const published = await repo.publishRange(ids, input.from, input.to);
      const affected = [...new Set(published.map((p) => p.employeeId))];
      for (const employeeId of affected) {
        const dates = published.filter((p) => p.employeeId === employeeId).map((p) => p.date);
        await processing.processDays(employeeId, dates);
        await events.emit('schedule.changed', { employeeId, dates });
      }
      await audit(actor, 'Công bố lịch', 'att.assign', null, null, { ...input, count: published.length });
      await notifier.toEmployees(affected, () => ({ code: 'NTF-ATT-05', title: t('Lịch làm việc mới đã công bố'), link: '/cham-cong/cua-toi' }));
      return { count: published.length };
    });
  }

  // F05.5: sửa ca một ngày đã xuất bản; không chọn ca nghĩa là đặt Nghỉ.
  // online: đổi luôn hình thức chấm của ô trong cùng thao tác, để nhân viên nhận một thông báo.
  function editDay(actor: Actor, input: { employeeId: number; date: string; dayTemplateId?: number | null; shiftIds?: number[]; reason: string; online?: boolean }) {
    return tx(async () => {
      await assertInScope(actor, 'att.assign', input.employeeId);
      const next = await shiftsFromInput(input);
      const violation = await cellViolation(input.employeeId, input.date, next);
      if (violation) fail('MSG-ATT-06', violation);
      await repo.deleteCell(input.employeeId, input.date);
      await repo.insertEntries(next.map((s) => ({ employeeId: input.employeeId, date: input.date, shiftId: s.id, status: 'PUBLISHED', origin: 'MANUAL' })));
      await processing.processDays(input.employeeId, [input.date]);
      await events.emit('schedule.changed', { employeeId: input.employeeId, dates: [input.date] });
      const modeChanged = input.online !== undefined && input.online !== (await repo.isOnlineDay(input.employeeId, input.date));
      const warnings = modeChanged ? await applyPunchMode(input.employeeId, [input.date], input.online!) : [];
      await audit(actor, 'Sửa ca một ngày', 'att.assign', input.employeeId, null, input);
      const mode = () => (modeChanged ? t(', hình thức chấm: {mode}', { mode: punchModeLabel(input.online!) }) : '');
      await notifier.toEmployees([input.employeeId], () => ({ code: 'NTF-ATT-05', title: t('Ca ngày {date} đã thay đổi{mode}', { date: dm(input.date), mode: mode() }), body: input.reason, link: '/cham-cong/cua-toi' }));
      return { warnings };
    });
  }

  const punchModeLabel = (online: boolean) => (online ? 'Online' : t('Theo hình thức làm việc trên hồ sơ'));

  // Ghi hình thức chấm cho các ngày; đặt Online mà ngày đó đã có đơn làm từ xa thì trả lời nhắc, đơn vẫn giữ nguyên.
  async function applyPunchMode(employeeId: number, dates: string[], online: boolean, name?: string) {
    if (!online) {
      await repo.deleteOnlineDays(employeeId, dates);
      return [];
    }
    await repo.insertOnlineDays(dates.map((date) => ({ employeeId, date })));
    const requests = (await absence.remoteRequestDays(employeeId, dates[0], dates.at(-1)!)).filter((r) => dates.includes(r.date));
    return requests.map((r) => t('{x}Ngày {date} đã có đơn làm việc từ xa {code}, đơn vẫn giữ nguyên.', { x: name ? `${name}: ` : '', date: dm(r.date), code: r.code }));
  }

  // Lịch Hybrid (chốt 25/12/2026): "Hình thức chấm" của một ô, đánh dấu trên ô chứ không thay ca. Có hiệu lực ngay như sửa ca một ngày.
  async function setPunchMode(actor: Actor, input: { employeeId: number; date: string; online: boolean }) {
    await assertInScope(actor, 'att.assign', input.employeeId);
    const violation = await dayViolation(input.employeeId, input.date);
    if (violation) fail('MSG-ATT-06', violation);
    return tx(async () => {
      const warnings = await applyPunchMode(input.employeeId, [input.date], input.online);
      await audit(actor, 'Đặt hình thức chấm', 'att.assign', input.employeeId, null, input);
      await notifier.toEmployees([input.employeeId], () => ({ code: 'NTF-ATT-05', title: t('Hình thức chấm ngày {date}: {online}', { date: dm(input.date), online: punchModeLabel(input.online) }), link: '/cham-cong' }));
      return { warnings };
    });
  }

  // Đánh dấu hàng loạt theo khoảng ngày và thứ; áp cho cả người lịch cố định, ngày ngoài thời gian làm việc hoặc đã chốt thì bỏ qua.
  async function bulkPunchMode(actor: Actor, input: PunchModeBulkInput) {
    if (input.from > input.to) fail('VALIDATION', 'Từ ngày phải trước hoặc bằng Đến ngày.');
    if (diffDays(input.from, input.to) / 30 > setting('att.bulk_max_months')) fail('VALIDATION', t('Khoảng ngày tối đa {n} tháng.', { n: setting('att.bulk_max_months') }));
    const fromDepartments: number[] = [];
    for (const id of input.departmentIds) fromDepartments.push(...(await core.activeIdsInDepartments(await departmentTree(id))));
    const allowed = await scopeIds(actor, 'att.assign');
    const ids = [...new Set([...input.employeeIds, ...fromDepartments])].filter((id) => !allowed || allowed.includes(id));
    if (!ids.length) fail('VALIDATION', 'Chọn ít nhất 1 nhân viên hoặc phòng ban trong phạm vi của bạn.');
    const dates = eachDay(input.from, input.to).filter((d) => !input.weekdays.length || input.weekdays.includes(weekday(d)));
    let count = 0;
    const affected: number[] = [];
    const warnings: string[] = [];
    await tx(async () => {
      for (const employeeId of ids) {
        const valid: string[] = [];
        for (const date of dates) if (!(await dayViolation(employeeId, date))) valid.push(date);
        if (!valid.length) continue;
        warnings.push(...(await applyPunchMode(employeeId, valid, input.online, (await core.employee(employeeId))?.fullName)));
        count += valid.length;
        affected.push(employeeId);
      }
      await audit(actor, 'Đặt hình thức chấm hàng loạt', 'att.assign', null, null, { ...input, count });
      await notifier.toEmployees(affected, () => ({ code: 'NTF-ATT-05', title: t('Hình thức chấm từ {from} đến {to} đã thay đổi', { from: dm(input.from), to: dm(input.to) }), link: '/cham-cong' }));
    });
    return { count, warnings };
  }

  // F05.4: ma trận lịch. Nhân viên thường không thấy bản Nháp.
  async function matrix(actor: Actor, { from, to, departmentId }: { from: string; to: string; departmentId?: number }) {
    const scope = await scopeIds(actor, 'att.schedule');
    const employed = await core.employedSince(from, departmentId ? await departmentTree(departmentId) : undefined);
    const ids = employed.filter((id) => !scope || scope.includes(id));
    const seeDraft = actor.perms['att.assign']?.view;
    const people = await core.employeesByIds(ids);
    const modes = await shifts.employeeModes();
    const entries = (await repo.entriesInRange(ids, from, to)).filter((e) => seeDraft || e.status === 'PUBLISHED');
    const overrides = await repo.overridesInRange(ids, from, to);
    const typeOf = await calendar.resolver(from, to);
    const overridden = new Set(overrides.map((o) => `${o.employeeId}:${o.date}`));
    const cell = (s: Shift, status: string, override: boolean) => ({ shiftId: s.id, code: s.code, name: s.name, startTime: s.startTime, endTime: s.endTime, color: s.color, status, override });
    const cells: Record<string, ReturnType<typeof cell>[]> = {};
    for (const e of entries) {
      const key = `${e.employeeId}:${e.date}`;
      if (!overridden.has(key)) (cells[key] ??= []).push(cell(e.shift, e.status, false));
    }
    for (const o of overrides) (cells[`${o.employeeId}:${o.date}`] ??= []).push(cell(o.shift, 'PUBLISHED', true));
    const employees = await Promise.all(people.map(async (p) => ({ id: p.id, code: p.code, fullName: p.fullName, departmentName: p.departmentName, mode: await shiftService.modeOf(p.id, modes) })));
    const online = (await repo.onlineDaysInRange(ids, from, to)).map((o) => `${o.employeeId}:${o.date}`);
    return { employees, days: eachDay(from, to).map((date) => ({ date, type: typeOf(date) })), cells, online };
  }

  async function runDailyJobs() {
    await generateFixed(null, today(), horizon());
  }

  return { generateFixed, saveDayTemplate, saveScheduleTemplate, changeCompanyMode, changeEmployeeMode, onEmployeeChanged, onCalendarChanged, setCell, bulkAssign, setPunchMode, bulkPunchMode, publish, editDay, matrix, runDailyJobs, shiftsFromInput, effectiveShifts: repo.effectiveShifts };
}
