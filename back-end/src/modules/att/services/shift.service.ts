import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { today } from '../../../shared/clock.ts';
import { deleteUnlessUsed, tx } from '../../../shared/db.ts';
import { fail, notFound } from '../../../shared/errors.ts';
import { saveSetting, setting } from '../../../shared/settings.ts';
import type { ActiveStatus } from '../../core/models/schema.ts';
import { findOverlap, type WorkMode } from '../models/policy.ts';
import * as repo from '../models/shift.repo.ts';

export type ShiftService = ReturnType<typeof createShiftService>;
export type CompanyMode = 'FIXED' | 'SHIFT' | 'MIXED';

export function createShiftService() {
  // BR-ATT-02.
  async function assertShift(data: repo.ShiftInput, id?: number) {
    if (await repo.shiftCodeTaken(data.code, id)) fail('VALIDATION', 'Mã ca đã tồn tại.');
    if (await repo.activeShiftNameTaken(data.name, id)) fail('VALIDATION', 'Tên ca đã tồn tại trong các ca đang hoạt động.');
    if (data.endTime <= data.startTime) fail('VALIDATION', 'Giờ ra phải sau giờ vào.');
    if (data.checkInCount === 0 && data.checkOutCount === 0) fail('VALIDATION', 'Ca phải có ít nhất 1 lần chấm vào hoặc chấm ra.');
    const hasBreak = data.breakStart && data.breakEnd;
    if (hasBreak && (data.breakStart! < data.startTime || data.breakEnd! > data.endTime || data.breakStart! >= data.breakEnd!)) {
      fail('VALIDATION', 'Nghỉ giữa ca phải nằm trong ca.');
    }
  }

  async function createShift(actor: Actor, data: repo.ShiftInput) {
    await assertShift(data);
    const row = await repo.insertShift(data);
    await audit(actor, 'Tạo ca mẫu', 'att.setup', row.id, null, data);
    return row;
  }

  async function updateShift(actor: Actor, id: number, data: repo.ShiftInput) {
    const before = (await repo.findShift(id)) ?? notFound('Ca mẫu');
    await assertShift(data, id);
    await repo.updateShift(id, data);
    await audit(actor, 'Sửa ca mẫu', 'att.setup', id, before, data);
    return repo.findShift(id);
  }

  async function setShiftStatus(actor: Actor, id: number, status: ActiveStatus) {
    const before = (await repo.findShift(id)) ?? notFound('Ca mẫu');
    if (status === 'INACTIVE' && ((await repo.shiftUsedFrom(id, today())) || (await repo.overridesUseShift(id, today())))) {
      fail('VALIDATION', 'Ca còn được dùng trong lịch từ hôm nay trở đi.');
    }
    await repo.updateShift(id, { status });
    await audit(actor, 'Đổi trạng thái ca mẫu', 'att.setup', id, before.status, status);
    return repo.findShift(id);
  }

  async function saveDayTemplate(actor: Actor, id: number | null, input: { name: string; shiftIds: number[] }) {
    if (await repo.dayTemplateNameTaken(input.name, id ?? undefined)) fail('VALIDATION', 'Tên mẫu ca trong ngày đã tồn tại.');
    const shifts = await repo.shiftsByIds(input.shiftIds);
    const clash = findOverlap(shifts);
    if (clash) fail('MSG-ATT-06', t('Ca {code} chồng giờ với ca {code2} (tính cả cửa sổ chấm công).', { code: clash[0].code, code2: clash[1].code }));
    const saved = await tx(() => repo.saveDayTemplate(id, input.name, input.shiftIds));
    await audit(actor, 'Lưu mẫu ca trong ngày', 'att.setup', saved, null, input);
    return repo.findDayTemplate(saved);
  }

  async function saveScheduleTemplate(actor: Actor, id: number | null, input: repo.ScheduleTemplateInput) {
    if (await repo.scheduleTemplateNameTaken(input.name, id ?? undefined)) fail('VALIDATION', 'Tên mẫu lịch làm việc đã tồn tại.');
    const saved = await tx(() => repo.saveScheduleTemplate(id, input));
    await audit(actor, 'Lưu mẫu lịch làm việc', 'att.setup', saved, null, input);
    return repo.findScheduleTemplate(saved);
  }

  // Ca đã nằm trong mẫu khung giờ hoặc đã có lịch, chấm công thì khóa ngoại chặn: chỉ ngừng dùng.
  async function removeShift(actor: Actor, id: number) {
    const before = (await repo.findShift(id)) ?? notFound('Ca mẫu');
    await deleteUnlessUsed(t('Ca đã nằm trong mẫu ca trong ngày hoặc đã có lịch, chấm công, chỉ ngừng sử dụng được.'), async () => {
      await repo.deleteShift(id);
      await audit(actor, 'Xóa ca mẫu', 'att.setup', id, before, null);
    });
  }

  async function removeDayTemplate(actor: Actor, id: number) {
    const before = (await repo.findDayTemplate(id)) ?? notFound('Mẫu ca trong ngày');
    await deleteUnlessUsed(t('Mẫu ca trong ngày đang nằm trong mẫu lịch làm việc hoặc đơn đổi ca, không xóa được.'), async () => {
      await repo.deleteDayTemplate(id);
      await audit(actor, 'Xóa mẫu ca trong ngày', 'att.setup', id, before, null);
    });
  }

  // Lịch mẫu mặc định lưu trong cấu hình, không có khóa ngoại nên kiểm tra tay.
  async function removeScheduleTemplate(actor: Actor, id: number) {
    const before = (await repo.findScheduleTemplate(id)) ?? notFound('Mẫu lịch làm việc');
    if (setting<number | null>('att.default_schedule') === id) fail('IN_USE', 'Đây là mẫu lịch làm việc mặc định của công ty, hãy chọn mẫu mặc định khác trước khi xóa.');
    await deleteUnlessUsed(t('Mẫu lịch làm việc đang được dùng, không xóa được.'), async () => {
      await repo.deleteScheduleTemplate(id);
      await audit(actor, 'Xóa mẫu lịch làm việc', 'att.setup', id, before, null);
    });
  }

  async function modeOf(employeeId: number, cached?: Map<number, WorkMode>): Promise<WorkMode> {
    const company = setting<CompanyMode>('att.work_mode');
    if (company !== 'MIXED') return company;
    return (cached ?? (await repo.employeeModes())).get(employeeId) ?? 'FIXED';
  }

  async function workModeView() {
    return {
      companyMode: setting<CompanyMode>('att.work_mode'),
      defaultScheduleId: setting<number | null>('att.default_schedule'),
      employeeModes: Object.fromEntries(await repo.employeeModes()),
    };
  }

  async function setCompanyMode(actor: Actor, input: { companyMode: CompanyMode; defaultScheduleId: number | null }) {
    const before = await workModeView();
    await saveSetting('att.work_mode', input.companyMode);
    await saveSetting('att.default_schedule', input.defaultScheduleId);
    await audit(actor, 'Đổi cách xếp lịch', 'att.setup', null, before, input);
  }

  async function setEmployeeMode(actor: Actor, employeeId: number, mode: WorkMode) {
    await repo.setEmployeeMode(employeeId, mode);
    await audit(actor, 'Gán cách xếp lịch', 'att.setup', employeeId, null, mode);
  }

  return {
    listShifts: repo.listShifts,
    createShift,
    updateShift,
    setShiftStatus,
    removeShift,
    removeDayTemplate,
    removeScheduleTemplate,
    listDayTemplates: repo.listDayTemplates,
    saveDayTemplate,
    setDayTemplateStatus: repo.setDayTemplateStatus,
    listScheduleTemplates: repo.listScheduleTemplates,
    saveScheduleTemplate,
    modeOf,
    workModeView,
    setCompanyMode,
    setEmployeeMode,
    employeeModes: repo.employeeModes,
  };
}
