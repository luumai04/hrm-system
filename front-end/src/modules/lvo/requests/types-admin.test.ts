import { describe, expect, it } from 'vitest';
import { filterRows, tagOf, typePath, typeRows, type LeaveType, type RequestType } from './types-admin';

const GROUPS = [
  { label: 'Đơn vắng mặt', kinds: ['leave'] },
  { label: 'Đơn sửa công', kinds: ['ot', 'adjustment'] },
];
const leave = (id: number, code: string, name: string, isSystem = false): LeaveType =>
  ({ id, code, name, isSystem, deletable: !isSystem, status: 'ACTIVE', workflowId: null }) as LeaveType;
const other = (id: number, code: string, name: string, base: RequestType['base'], isSystem = false, status = 'ACTIVE'): RequestType =>
  ({ id, code, name, base, isSystem, deletable: !isSystem, status, workflowId: 1, workflowName: 'Quản lý duyệt', description: null }) as RequestType;

const rows = typeRows(
  [leave(2, 'OM', 'Nghỉ ốm'), leave(1, 'P', 'Nghỉ phép năm', true)],
  [other(5, 'OTL', 'OT ngày lễ', 'ot'), other(3, 'DC', 'Điều chỉnh chấm công', 'adjustment', true), other(4, 'OT', 'Làm thêm giờ', 'ot', true), other(6, 'OTC', 'OT cũ', 'ot', false, 'INACTIVE')],
  [],
  GROUPS,
);

describe('typeRows', () => {
  it('gộp loại nghỉ và loại đơn, xếp theo nhóm, đơn gốc trong nhóm, loại gốc đứng đầu đơn gốc của nó', () => {
    expect(rows.map((r) => r.code)).toEqual(['P', 'OM', 'OT', 'OTC', 'OTL', 'DC']);
    expect(rows.map((r) => r.group)).toEqual(['Đơn vắng mặt', 'Đơn vắng mặt', 'Đơn sửa công', 'Đơn sửa công', 'Đơn sửa công', 'Đơn sửa công']);
  });

  it('loại nghỉ không chọn quy trình thì ghi quy trình mặc định', () => {
    expect(rows[0]!.workflow).toBe('Quy trình mặc định');
  });
});

describe('tagOf và typePath', () => {
  it('loại gốc có tag Đơn gốc, loại HR tạo ghi đơn gốc của nó', () => {
    expect(tagOf(rows[0]!)).toBe('Đơn gốc');
    expect(tagOf(rows.find((r) => r.code === 'OTL')!)).toBe('Theo đơn gốc: Làm thêm giờ');
  });

  it('loại nghỉ và loại đơn mở trang chi tiết theo bảng của mình', () => {
    expect(typePath(rows[0]!)).toBe('/don-tu/loai-don/nghi/1');
    expect(typePath(rows.find((r) => r.code === 'OTL')!)).toBe('/don-tu/loai-don/don/5');
  });
});

describe('filterRows', () => {
  it('lọc theo nhóm, đơn gốc, trạng thái và tìm theo mã hoặc tên không phân biệt hoa thường', () => {
    expect(filterRows(rows, { group: 'Đơn vắng mặt' }).map((r) => r.code)).toEqual(['P', 'OM']);
    expect(filterRows(rows, { base: 'ot' }).map((r) => r.code)).toEqual(['OT', 'OTC', 'OTL']);
    expect(filterRows(rows, { status: 'INACTIVE' }).map((r) => r.code)).toEqual(['OTC']);
    expect(filterRows(rows, { q: 'ngày lễ' }).map((r) => r.code)).toEqual(['OTL']);
    expect(filterRows(rows, { q: 'om' }).map((r) => r.code)).toEqual(['OM']);
  });
});
