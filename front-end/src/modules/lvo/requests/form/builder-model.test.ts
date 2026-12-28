import { describe, expect, it } from 'vitest';
import { parseForm, type FormSchema } from '@form';
import { addField, addOption, changeType, conditionIssues, conditionSources, fromCondition, moveField, newRule, operatorsFor, removeField, removeOption, renameOption, setCondition, toCondition, updateField, type ConditionDraft } from './builder-model';

const base: FormSchema = {
  fields: [
    { key: 'a', type: 'text', label: 'Một', required: true },
    { key: 'b', type: 'text', label: 'Hai', required: false },
    { key: 'c', type: 'text', label: 'Ba', required: false },
  ],
};
const keys = (f: FormSchema) => f.fields.map((x) => x.key);

describe('addField', () => {
  it('thêm vào cuối với key mới không trùng', () => {
    const next = addField(base, 'date');
    expect(next.fields).toHaveLength(4);
    expect(next.fields[3]).toMatchObject({ type: 'date', label: '', required: false });
    expect(new Set(keys(next)).size).toBe(4);
    expect(next.fields[3]!.key).toMatch(/^f_[a-z0-9]{8}$/);
  });

  it('ô chọn có sẵn một lựa chọn để HR nhập tiếp', () => {
    const field = addField(base, 'select').fields[3]!;
    expect(field.options).toHaveLength(1);
    expect(field.options![0]).toMatchObject({ label: '' });
  });

  it('không sửa biểu mẫu cũ', () => {
    addField(base, 'text');
    expect(base.fields).toHaveLength(3);
  });
});

describe('moveField', () => {
  it('đổi chỗ theo key', () => {
    expect(keys(moveField(base, 'c', 'a'))).toEqual(['c', 'a', 'b']);
    expect(keys(moveField(base, 'a', 'c'))).toEqual(['b', 'c', 'a']);
  });
  it('key lạ hoặc cùng chỗ thì giữ nguyên', () => {
    expect(moveField(base, 'x', 'a')).toBe(base);
    expect(moveField(base, 'a', 'a')).toBe(base);
  });
});

describe('removeField / updateField', () => {
  it('bỏ đúng trường', () => {
    expect(keys(removeField(base, 'b'))).toEqual(['a', 'c']);
  });
  it('sửa đúng trường, giữ key', () => {
    const next = updateField(base, 'b', { label: 'Mới', required: true });
    expect(next.fields[1]).toEqual({ key: 'b', type: 'text', label: 'Mới', required: true });
  });
});

describe('changeType', () => {
  const select = addField(base, 'select').fields[3]!;
  const form = { fields: [select] };

  it('đổi từ ô chọn sang kiểu khác thì bỏ lựa chọn', () => {
    expect(changeType(form, select.key, 'text').fields[0]).not.toHaveProperty('options');
  });
  it('đổi sang ô chọn thì có sẵn một lựa chọn trống', () => {
    expect(changeType(base, 'a', 'multiselect').fields[0]!.options).toHaveLength(1);
  });
  it('đổi giữa hai ô chọn giữ nguyên lựa chọn', () => {
    const typed = changeType(form, select.key, 'multiselect');
    expect(typed.fields[0]!.options).toEqual(select.options);
  });
  it('bỏ giới hạn khi không còn là ô số', () => {
    const num = updateField({ fields: [{ ...base.fields[0]!, type: 'number' }] }, 'a', { min: 1, max: 5 });
    const next = changeType(num, 'a', 'text').fields[0]!;
    expect(next).not.toHaveProperty('min');
    expect(next).not.toHaveProperty('max');
  });
  it('ô Có/Không không bắt buộc', () => {
    expect(changeType(base, 'a', 'boolean').fields[0]!.required).toBe(false);
  });
});

describe('lựa chọn', () => {
  const start = addField(base, 'select');
  const key = start.fields[3]!.key;

  it('thêm lựa chọn có value riêng, đổi tên giữ nguyên value', () => {
    const two = addOption(start, key);
    const [first, second] = two.fields[3]!.options!;
    expect(first!.value).not.toBe(second!.value);
    const renamed = renameOption(two, key, 0, 'Trực tiếp');
    expect(renamed.fields[3]!.options![0]).toEqual({ value: first!.value, label: 'Trực tiếp' });
  });

  it('bỏ lựa chọn theo vị trí, không bỏ được lựa chọn cuối cùng', () => {
    const two = addOption(start, key);
    expect(removeOption(two, key, 0).fields[3]!.options).toHaveLength(1);
    expect(removeOption(start, key, 0)).toBe(start);
  });
});

describe('hợp với luật lưu ở bước 1', () => {
  it('biểu mẫu dựng bằng model rồi điền đủ thì qua parseForm', () => {
    let form = addField(base, 'select');
    const key = form.fields[3]!.key;
    form = renameOption(updateField(form, key, { label: 'Hình thức' }), key, 0, 'Trực tiếp');
    expect(parseForm(form).issues).toEqual([]);
  });
  it('ô chọn chưa đặt tên lựa chọn bị chặn', () => {
    const form = updateField(addField(base, 'select'), 'f_none', {});
    expect(parseForm(form).issues.length).toBeGreaterThan(0);
  });
});

describe('điều kiện hiện của trường', () => {
  const form: FormSchema = {
    fields: [
      { key: 'kind', type: 'select', label: 'Loại', required: true, options: [{ value: 'SICK', label: 'Ốm' }, { value: 'OTHER', label: 'Khác' }] },
      { key: 'tags', type: 'multiselect', label: 'Nhãn', required: false, options: [{ value: 'x', label: 'X' }] },
      { key: 'urgent', type: 'boolean', label: 'Gấp', required: false },
      { key: 'days', type: 'number', label: 'Số ngày', required: false },
      { key: 'note', type: 'text', label: 'Ghi chú', required: false },
      { key: 'proof', type: 'file', label: 'Giấy tờ', required: false },
    ],
  };
  const v = (key: string) => ({ var: key });

  it('chỉ cho chọn trường đứng trước và thuộc kiểu so sánh được', () => {
    expect(conditionSources(form, 'proof').map((f) => f.key)).toEqual(['kind', 'tags', 'urgent', 'days']);
    expect(conditionSources(form, 'urgent').map((f) => f.key)).toEqual(['kind', 'tags']);
    expect(conditionSources(form, 'kind')).toEqual([]);
  });

  it('phép so sánh theo kiểu của trường nguồn', () => {
    expect(operatorsFor('select')).toEqual(['==', '!=']);
    expect(operatorsFor('boolean')).toEqual(['==']);
    expect(operatorsFor('number')).toEqual(['==', '!=', '>', '>=', '<', '<=']);
    expect(operatorsFor('multiselect')).toEqual(['in', 'notin']);
  });

  it('một điều kiện đổi qua lại với json-logic', () => {
    const draft: ConditionDraft = { match: 'and', rules: [{ field: 'kind', op: '==', value: 'SICK' }] };
    const condition = toCondition(draft);
    expect(condition).toEqual({ '==': [v('kind'), 'SICK'] });
    expect(fromCondition(condition!)).toEqual(draft);
  });

  it('nhiều điều kiện nối bằng và / hoặc, ô chọn nhiều dùng in', () => {
    const draft: ConditionDraft = { match: 'or', rules: [{ field: 'days', op: '>', value: 2 }, { field: 'tags', op: 'in', value: 'x' }, { field: 'tags', op: 'notin', value: 'x' }, { field: 'urgent', op: '==', value: true }] };
    const condition = toCondition(draft)!;
    expect(condition).toEqual({ or: [{ '>': [v('days'), 2] }, { in: ['x', v('tags')] }, { '!': { in: ['x', v('tags')] } }, { '==': [v('urgent'), true] }] });
    expect(fromCondition(condition)).toEqual(draft);
  });

  it('không có điều kiện nào thì không đặt điều kiện', () => {
    expect(toCondition({ match: 'and', rules: [] })).toBeUndefined();
  });

  it('điều kiện lạ không đọc được thành ô chọn', () => {
    expect(fromCondition({ if: [true, 1, 2] })).toBeNull();
    expect(fromCondition({ and: [{ '==': [v('a'), 1] }, { or: [] }] })).toBeNull();
  });

  it('điều kiện tạo ra qua được luật lưu ở bước 1', () => {
    const next = setCondition(form, 'proof', { match: 'and', rules: [{ field: 'kind', op: '==', value: 'SICK' }] });
    expect(parseForm(next).issues).toEqual([]);
    expect(next.fields[5]!.visibleWhen).toBeDefined();
    expect(setCondition(next, 'proof', undefined).fields[5]).not.toHaveProperty('visibleWhen');
  });

  it('rule mặc định lấy giá trị đầu của trường nguồn', () => {
    expect(newRule(form.fields[0]!)).toEqual({ field: 'kind', op: '==', value: 'SICK' });
    expect(newRule(form.fields[2]!)).toEqual({ field: 'urgent', op: '==', value: true });
    expect(newRule(form.fields[3]!)).toEqual({ field: 'days', op: '==', value: 0 });
    expect(newRule(form.fields[1]!)).toEqual({ field: 'tags', op: 'in', value: 'x' });
  });

  describe('conditionIssues báo điều kiện đã hỏng sau khi HR sửa biểu mẫu', () => {
    const withRule = (rule: ConditionDraft['rules'][number]) => setCondition(form, 'proof', { match: 'and', rules: [rule] });
    it('điều kiện đúng thì không có lỗi', () => {
      expect(conditionIssues(withRule({ field: 'kind', op: '==', value: 'SICK' }))).toEqual([]);
    });
    it('trường nguồn đổi sang kiểu không so sánh được', () => {
      const broken = changeType(withRule({ field: 'days', op: '>', value: 2 }), 'days', 'text');
      expect(conditionIssues(broken).map((i) => i.field)).toEqual(['proof']);
    });
    it('phép so sánh không còn hợp với kiểu mới', () => {
      const broken = changeType(withRule({ field: 'days', op: '>', value: 2 }), 'days', 'boolean');
      expect(conditionIssues(broken)).toHaveLength(1);
    });
    it('lựa chọn được so sánh đã bị bỏ', () => {
      const broken = removeOption(withRule({ field: 'kind', op: '==', value: 'OTHER' }), 'kind', 1);
      expect(conditionIssues(broken)).toHaveLength(1);
    });
  });
});
