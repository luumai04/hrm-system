import { useState } from 'react';
import type { Field, FormValues, Option } from '@/components/data/form';
import { api } from './api';
import { useFetch } from './hooks';

// Trường HR thêm cho loại đơn và thứ tự hiển thị (chủ dự án chốt 18/12/2026).
export type FieldType = 'text' | 'textarea' | 'number' | 'money' | 'date' | 'select' | 'multiselect' | 'employee' | 'boolean' | 'file';

export interface CustomField {
  key: string;
  label: string;
  type: FieldType;
  required: boolean;
  options?: string[];
}
export type LayoutItem = CustomField | { system: string };

export interface FieldValue {
  key: string;
  label: string;
  type: FieldType;
  text: string;
  files?: { id: number; name: string }[];
}

export const FIELD_TYPE_LABELS: Record<FieldType, string> = {
  text: 'Chữ',
  textarea: 'Đoạn văn',
  number: 'Số',
  money: 'Số tiền',
  date: 'Ngày',
  select: 'Chọn một',
  multiselect: 'Chọn nhiều',
  employee: 'Chọn nhân viên',
  boolean: 'Có / Không',
  file: 'File đính kèm',
};

interface SystemItem {
  key: string;
  label: string;
  // Tên các ô trên form tạo đơn; các ô phụ thuộc nhau (ngày rồi mới chọn ca) đi cùng một cụm.
  fields: string[];
}
const item = (key: string, label: string, ...fields: string[]): SystemItem => ({ key, label, fields: fields.length ? fields : [key] });
const REASON = item('reason', 'Lý do');

// Trường hệ thống của từng đơn gốc: nghiệp vụ cần nên HR chỉ đổi được vị trí, không bỏ được.
export const SYSTEM_ITEMS: Record<string, SystemItem[]> = {
  leave: [item('period', 'Thời gian nghỉ', 'fromDate', 'toDate', 'firstSession', 'lastSession'), REASON, item('files', 'Đính kèm')],
  onsite: [item('title', 'Tiêu đề'), item('kind', 'Loại onsite'), item('locationId', 'Địa điểm'), item('period', 'Từ ngày, đến ngày', 'fromDate', 'toDate'), item('purpose', 'Mục đích'), item('memberIds', 'Nhân viên tham gia')],
  ot: [item('date', 'Ngày'), item('time', 'Giờ bắt đầu, kết thúc', 'startTime', 'endTime'), REASON, item('employeeIds', 'Nhân viên làm thêm')],
  adjustment: [item('day', 'Ngày và ca', 'date', 'shiftId'), item('punch', 'Giờ bổ sung', 'kind', 'checkIn', 'checkOut'), REASON],
  'shift-change': [item('dates', 'Các ngày đổi'), item('dayTemplateId', 'Mẫu khung giờ mới'), REASON],
  'late-early': [item('day', 'Ngày và ca', 'date', 'shiftId'), item('lateKind', 'Đi muộn hay về sớm'), item('minutes', 'Số phút'), REASON],
  resignation: [item('lastDate', 'Ngày nghỉ việc dự kiến'), REASON],
  proposal: [item('title', 'Tiêu đề'), item('reason', 'Nội dung')],
};

export const SUGGESTED_FIELDS: CustomField[] = [
  { key: 'handover', label: 'Người bàn giao công việc', type: 'employee', required: false },
  { key: 'phone', label: 'Số điện thoại liên hệ', type: 'text', required: false },
  { key: 'destination', label: 'Nơi đến', type: 'text', required: false },
  { key: 'project', label: 'Mã dự án', type: 'text', required: false },
  { key: 'amount', label: 'Số tiền dự kiến', type: 'money', required: false },
  { key: 'attachment', label: 'Tài liệu kèm theo', type: 'file', required: false },
  { key: 'note', label: 'Ghi chú thêm', type: 'textarea', required: false },
];

// Đủ trường hệ thống của đơn gốc theo thứ tự HR đã xếp; trường hệ thống chưa được xếp đứng theo thứ tự mặc định.
export function normaliseLayout(base: string, layout: LayoutItem[] = []): LayoutItem[] {
  const system = SYSTEM_ITEMS[base] ?? [];
  const kept = layout.filter((l) => !('system' in l) || system.some((s) => s.key === l.system));
  const placed = new Set(kept.flatMap((l) => ('system' in l ? [l.system] : [])));
  const missing = system.filter((s) => !placed.has(s.key)).map((s) => ({ system: s.key }));
  // Loại đơn chưa xếp lần nào: trường hệ thống đứng trước, trường thêm đứng sau.
  return placed.size ? [...kept, ...missing] : [...missing, ...kept];
}

const inputName = (field: CustomField) => `x_${field.key}`;

function toField(field: CustomField, people: Option[]): Field {
  const shared = { name: inputName(field), label: field.label, required: field.required };
  const options = (field.options ?? []).map((o) => ({ value: o, label: o }));
  switch (field.type) {
    case 'money':
      return { ...shared, label: `${field.label} (đ)`, type: 'number' };
    case 'select':
      return { ...shared, type: 'select', options };
    case 'multiselect':
      return { ...shared, type: 'multi', options, full: true };
    case 'employee':
      return { ...shared, type: 'select', options: people, placeholder: 'Chọn nhân viên' };
    case 'boolean':
      return { ...shared, type: 'bool' };
    case 'file':
      return { ...shared, type: 'files', accept: 'image/jpeg,image/png,application/pdf', help: 'JPG, PNG, PDF. Tối đa 3 file, mỗi file 5 MB.', full: true };
    case 'textarea':
      return { ...shared, type: 'textarea', full: true };
    default:
      return { ...shared, type: field.type };
  }
}

// Xếp các ô của form theo cấu hình loại đơn. Ô không thuộc cụm nào (loại đơn, người nghỉ) giữ ở đầu form.
export function arrangeFields(base: string, layout: LayoutItem[], fields: Field[], people: Option[]): Field[] {
  const system = SYSTEM_ITEMS[base] ?? [];
  const placed = new Set(system.flatMap((s) => s.fields));
  return [
    ...fields.filter((f) => !placed.has(f.name)),
    ...normaliseLayout(base, layout).flatMap((entry) => {
      if (!('system' in entry)) return [toField(entry, people)];
      const names = system.find((s) => s.key === entry.system)!.fields;
      return fields.filter((f) => names.includes(f.name));
    }),
  ];
}

// Kiểu ô của trường hệ thống, chỉ để vẽ form xem trước ở màn Loại đơn; form thật do từng nhóm đơn dựng.
const PREVIEW_TYPES: Record<string, Field['type']> = {
  period: 'date', reason: 'textarea', files: 'files', title: 'text', kind: 'select', locationId: 'select', purpose: 'textarea', memberIds: 'select',
  date: 'date', time: 'time', employeeIds: 'select', day: 'date', punch: 'time', dates: 'date', dayTemplateId: 'select', lateKind: 'select', minutes: 'number', lastDate: 'date',
};
const OPTIONAL = ['files', 'memberIds', 'employeeIds'];

export const previewFields = (base: string, layout: LayoutItem[]) =>
  arrangeFields(base, layout, (SYSTEM_ITEMS[base] ?? []).map((s) => ({ name: s.fields[0]!, label: s.label, type: PREVIEW_TYPES[s.key], required: !OPTIONAL.includes(s.key) })), []);

export const customFields = (layout: LayoutItem[]) => layout.filter((l): l is CustomField => 'key' in l);

export const usesPeople = (layout: LayoutItem[] = []) => layout.some((l) => 'type' in l && l.type === 'employee');

export const usePeopleOptions = (enabled: boolean): Option[] => {
  const { data } = useFetch<{ id: number; code: string; fullName: string }[]>(enabled ? '/request-people' : null);
  return (data ?? []).map((p) => ({ value: String(p.id), label: `${p.fullName} (${p.code})` }));
};

// Form OT, Onsite, điều chỉnh công: ô chọn loại đơn (chỉ hiện khi HR tạo thêm loại cùng đơn gốc, mặc định loại hệ thống)
// kèm các trường của loại đang chọn.
export function useRequestTypeField(base: string, enabled: boolean) {
  const { data } = useFetch<{ id: number; name: string; isSystem: boolean; fields: LayoutItem[] }[]>(enabled ? '/request-types/active' : null, { base });
  const [chosen, setChosen] = useState('');
  const system = data?.find((t) => t.isSystem);
  const layout = (data?.find((t) => String(t.id) === chosen) ?? system)?.fields ?? [];
  const people = usePeopleOptions(usesPeople(layout));
  const typeFields: Field[] = data && data.length > 1 ? [{ name: 'requestTypeId', label: 'Loại đơn', type: 'select', required: true, full: true, options: data.map((t) => ({ value: String(t.id), label: t.name })) }] : [];
  return {
    initial: system ? String(system.id) : undefined,
    toId: (v: unknown) => (v ? Number(v) : null),
    onChange: (values: FormValues) => setChosen(values.requestTypeId ? String(values.requestTypeId) : ''),
    arrange: (fields: Field[]) => arrangeFields(base, layout, [...typeFields, ...fields], people),
    split: (values: FormValues) => splitValues(layout, values),
  };
}

// Tách giá trị của trường thêm ra khỏi giá trị form; file tải lên trước để gửi kèm mã file.
export async function splitValues(layout: LayoutItem[], values: FormValues) {
  const system = Object.fromEntries(Object.entries(values).filter(([name]) => !name.startsWith('x_')));
  const extra: Record<string, unknown> = {};
  for (const entry of layout) {
    if ('system' in entry) continue;
    const value = values[inputName(entry)];
    if (entry.type !== 'file') extra[entry.key] = entry.type === 'boolean' ? Boolean(value) : value;
    else if (Array.isArray(value) && value.length) {
      const form = new FormData();
      for (const file of value) form.append('files', file as File);
      extra[entry.key] = (await api.post<{ id: number }[]>('/request-files', form)).map((f) => f.id);
    }
  }
  return { values: system, extra };
}
