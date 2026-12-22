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
          requestRow('resignation', '/resignations', r, { code: r.code, title: 'Xin nghỉ việc', employeeName, dates: [r.lastDate], when: `Ngày nghỉ việc dự kiến ${dmy(r.lastDate)}`, reason: r.reason }),
        ),
        ...profiles.map((r) =>
          requestRow('profile', '/profile-requests', r, {
            code: r.code ?? r.employeeCode,
            title: 'Cập nhật hồ sơ',
            employeeName: r.employeeName,
            dates: [],
            when: `Thay đổi: ${r.changes.map((c) => c.label).join(', ')}`,
            reason: r.note,
            profile: { changes: r.changes, files: r.files },
          }),
        ),
        ...services.map(({ request: r, employeeName }) =>
          requestRow('hr-service', '/hr-services', r, { code: r.code, title: 'Dịch vụ nhân sự', employeeName, dates: [], when: r.title, reason: r.reason }),
        ),
      ];
    },
  };
}
