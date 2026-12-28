import { t } from '../../../../shared/i18n/index.ts';
import { dmy } from '../../../../shared/clock.ts';
import { has, type CoreApi } from '../../../core/index.ts';
import { requestRow, type RequestGroupStrategy } from '../../models/request-center.ts';

// Đơn nhân sự (CORE): xin nghỉ việc, cập nhật hồ sơ, dịch vụ nhân sự.
export function createHrRequests(lists: CoreApi['requestLists']): RequestGroupStrategy {
  return {
    group: 'HR',
    async list(actor) {
      const resignations = has(actor, 'core.resignation') ? await lists.resignations(actor, {}) : [];
      const profiles = has(actor, 'core.profile_request') ? await lists.profiles(actor, {}) : [];
      const services = has(actor, 'core.hr_service') ? await lists.hrServices(actor, {}) : [];
      return [
        ...resignations.map(({ request: r, employeeName }) =>
          requestRow('resignation', r, { code: r.code, title: t('Xin nghỉ việc'), employeeName, dates: [r.lastDate], when: t('Ngày nghỉ việc dự kiến {lastDate}', { lastDate: dmy(r.lastDate) }), reason: r.reason }),
        ),
        ...profiles.map((r) =>
          requestRow('profile', r, {
            code: r.code ?? r.employeeCode,
            title: t('Cập nhật hồ sơ'),
            employeeName: r.employeeName,
            dates: [],
            when: t('Thay đổi: {changes}', { changes: r.changes.map((c) => t(c.label)).join(', ') }),
            reason: r.note,
            profile: { changes: r.changes, files: r.files },
          }),
        ),
        ...services.map(({ request: r, employeeName }) =>
          requestRow('hr-service', r, { code: r.code, title: t('Dịch vụ nhân sự'), employeeName, dates: [], when: r.title, reason: r.reason }),
        ),
      ];
    },
  };
}
