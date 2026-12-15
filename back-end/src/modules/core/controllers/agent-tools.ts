import { z } from 'zod';
import { defineTool } from '../../../shared/agent-tool.ts';
import { id } from '../../../shared/http.ts';
import { employeeIdOf } from '../services/access.ts';
import type { EmployeeService } from '../services/employee.service.ts';
import type { createOrgService } from '../services/org.service.ts';

// CORE mục 9.1: chỉ mở tool Đọc. get_headcount_report thuộc phần hỏi số liệu (AGT-04) đã bỏ (chủ dự án chốt 13/12/2026).
// Các hàm service tự cắt trường theo vai trò và tự kiểm tra phạm vi, nên tool trả đúng những gì người hỏi xem được trên màn hình.
export function createCoreTools({ employees, org }: { employees: EmployeeService; org: ReturnType<typeof createOrgService> }) {
  return [
    defineTool({
      name: 'get_my_profile',
      description: 'Hồ sơ của chính người đang hỏi: phòng ban, chức danh, quản lý, ngày vào làm, thâm niên, liên hệ.',
      kind: 'READ',
      fn: 'core.employee',
      action: 'view',
      input: z.object({}),
      run: (actor) => employees.detail(actor, employeeIdOf(actor)),
    }),
    defineTool({
      name: 'search_employees',
      description: 'Tìm nhân viên theo tên, mã NV hoặc email, có thể lọc theo phòng ban (departmentId lấy từ get_org_structure). Trả tối đa 20 người kèm id để tra tiếp.',
      kind: 'READ',
      fn: 'core.employee',
      action: 'view',
      input: z.object({ q: z.string().trim().max(100).optional(), departmentId: id.optional() }),
      run: (actor, input) => employees.list(actor, { ...input, status: 'ACTIVE', limit: 20, offset: 0 }),
    }),
    defineTool({
      name: 'get_employee_detail',
      description: 'Hồ sơ một nhân viên theo id (lấy từ search_employees).',
      kind: 'READ',
      fn: 'core.employee',
      action: 'view',
      input: z.object({ employeeId: id }),
      run: (actor, { employeeId }) => employees.detail(actor, employeeId),
    }),
    defineTool({
      name: 'get_org_structure',
      description: 'Cây phòng ban đang hoạt động: tên, mã, trưởng phòng, số nhân viên, phòng con.',
      kind: 'READ',
      fn: 'core.org',
      action: 'view',
      input: z.object({}),
      run: () => org.tree(),
    }),
    defineTool({
      name: 'get_employee_history',
      description: 'Lịch sử thay đổi của một nhân viên (phòng ban, chức danh, quản lý, trạng thái) theo id.',
      kind: 'READ',
      fn: 'core.history',
      action: 'view',
      input: z.object({ employeeId: id }),
      run: (actor, { employeeId }) => employees.history(actor, employeeId),
    }),
  ];
}
