import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { deleteUnlessUsed } from '../../../shared/db.ts';
import { fail, notFound } from '../../../shared/errors.ts';
import { saveFile, type UploadedFile } from '../../../shared/files.ts';
import { setting } from '../../../shared/settings.ts';
import * as employees from '../models/employee.repo.ts';
import * as repo from '../models/org.repo.ts';
import type { ActiveStatus } from '../models/schema.ts';

type DepartmentRow = Awaited<ReturnType<typeof repo.listDepartments>>[number];
type DepartmentNode = DepartmentRow & { children: DepartmentNode[] };

export function createOrgService() {
  async function updateCompany(actor: Actor, data: repo.CompanyInput) {
    const before = await repo.getCompany();
    await repo.updateCompany(data);
    await audit(actor, 'Sửa thông tin công ty', 'company', 1, before, data);
    return repo.getCompany();
  }

  async function updateLogo(actor: Actor, file: UploadedFile) {
    await repo.setCompanyLogo(await saveFile(actor, file, 'logo', 1));
    return repo.getCompany();
  }

  async function tree({ includeInactive = false } = {}) {
    const rows = await repo.listDepartments(includeInactive ? undefined : 'ACTIVE');
    const byId = new Map<number, DepartmentNode>(rows.map((r) => [r.id, { ...r, children: [] }]));
    const roots: DepartmentNode[] = [];
    for (const node of byId.values()) {
      const parent = node.parentId ? byId.get(node.parentId) : undefined;
      if (parent) parent.children.push(node);
      else roots.push(node);
    }
    return roots;
  }

  async function ancestors(id: number) {
    const chain: number[] = [];
    for (let current: number | null | undefined = id; current; current = (await repo.findDepartment(current))?.parentId) chain.push(current);
    return chain;
  }

  async function subtreeHeight(id: number): Promise<number> {
    const heights = await Promise.all((await repo.departmentChildren(id)).map(subtreeHeight));
    return 1 + Math.max(0, ...heights);
  }

  async function assertDepartment(data: repo.DepartmentInput, id?: number) {
    if (await repo.departmentNameTaken(data.name, data.parentId, id)) fail('MSG-CORE-01', 'Tên phòng ban đã tồn tại trong phòng ban cha này.');
    if (data.parentId) {
      const chain = await ancestors(data.parentId);
      if (id && chain.includes(id)) fail('VALIDATION', 'Phòng ban cha không được là chính nó hoặc phòng ban con của nó.');
      const maxDepth = setting('core.department_depth');
      if (chain.length + (id ? await subtreeHeight(id) : 1) > maxDepth) fail('VALIDATION', t('Cây phòng ban tối đa {maxDepth} cấp.', { maxDepth }));
    }
    if (data.headEmployeeId) {
      const head = await employees.findLite(data.headEmployeeId);
      if (!head || head.status !== 'ACTIVE' || head.departmentId !== id) {
        fail('VALIDATION', 'Trưởng phòng phải là nhân viên đang làm việc của phòng ban này.');
      }
    }
  }

  async function createDepartment(actor: Actor, data: repo.DepartmentInput & { code: string }) {
    if (await repo.departmentCodeTaken(data.code)) fail('VALIDATION', 'Mã phòng ban đã tồn tại.');
    await assertDepartment({ ...data, headEmployeeId: null });
    const id = await repo.insertDepartment(data);
    await audit(actor, 'Tạo phòng ban', 'department', id, null, data);
    return repo.findDepartmentView(id);
  }

  async function updateDepartment(actor: Actor, id: number, data: repo.DepartmentInput) {
    const before = (await repo.findDepartment(id)) ?? notFound('Phòng ban');
    if (before.status !== 'ACTIVE') fail('VALIDATION', 'Chỉ sửa được phòng ban đang hoạt động.');
    await assertDepartment(data, id);
    await repo.updateDepartment(id, data);
    await audit(actor, 'Sửa phòng ban', 'department', id, before, data);
    return repo.findDepartmentView(id);
  }

  async function setDepartmentStatus(actor: Actor, id: number, status: ActiveStatus) {
    const before = (await repo.findDepartment(id)) ?? notFound('Phòng ban');
    if (status === 'INACTIVE') {
      const staff = await repo.countActiveStaff(id);
      const children = await repo.countActiveChildren(id);
      if (staff || children) fail('MSG-CORE-02', t('Phòng ban còn {staff} nhân viên và {children} phòng ban con đang hoạt động.', { staff, children }));
    }
    await repo.setDepartmentStatus(id, status);
    await audit(actor, 'Đổi trạng thái phòng ban', 'department', id, before.status, status);
    return repo.findDepartmentView(id);
  }

  async function removeDepartment(actor: Actor, id: number) {
    const before = (await repo.findDepartment(id)) ?? notFound('Phòng ban');
    await deleteUnlessUsed(t('Phòng ban đã có nhân viên, phòng con hoặc dữ liệu khác, chỉ ngừng sử dụng được.'), async () => {
      await repo.deleteDepartment(id);
      await audit(actor, 'Xóa phòng ban', 'department', id, before, null);
    });
  }

  async function createPosition(actor: Actor, data: { name: string; description: string | null }) {
    if (await repo.positionNameTaken(data.name)) fail('VALIDATION', 'Tên chức danh đã tồn tại.');
    const id = await repo.insertPosition(data);
    await audit(actor, 'Tạo chức danh', 'position', id, null, data);
    return repo.findPosition(id);
  }

  async function updatePosition(actor: Actor, id: number, data: { name: string; description: string | null }) {
    const before = (await repo.findPosition(id)) ?? notFound('Chức danh');
    if (await repo.positionNameTaken(data.name, id)) fail('VALIDATION', 'Tên chức danh đã tồn tại.');
    await repo.updatePosition(id, data);
    await audit(actor, 'Sửa chức danh', 'position', id, before, data);
    return repo.findPosition(id);
  }

  async function setPositionStatus(actor: Actor, id: number, status: ActiveStatus) {
    const before = (await repo.findPosition(id)) ?? notFound('Chức danh');
    if (status === 'INACTIVE') {
      const staff = await repo.countPositionStaff(id);
      if (staff) fail('VALIDATION', t('Còn {staff} nhân viên giữ chức danh này.', { staff }));
    }
    await repo.setPositionStatus(id, status);
    await audit(actor, 'Đổi trạng thái chức danh', 'position', id, before.status, status);
    return repo.findPosition(id);
  }

  async function removePosition(actor: Actor, id: number) {
    const before = (await repo.findPosition(id)) ?? notFound('Chức danh');
    await deleteUnlessUsed(t('Chức danh đã có nhân viên hoặc dữ liệu khác, chỉ ngừng sử dụng được.'), async () => {
      await repo.deletePosition(id);
      await audit(actor, 'Xóa chức danh', 'position', id, before, null);
    });
  }

  return {
    company: repo.getCompany,
    updateCompany,
    updateLogo,
    tree,
    listDepartments: repo.listDepartments,
    createDepartment,
    updateDepartment,
    setDepartmentStatus,
    removeDepartment,
    listPositions: repo.listPositions,
    createPosition,
    updatePosition,
    setPositionStatus,
    removePosition,
  };
}
