import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkAnswers, checkFormVersion, parseForm, type EffectSpec, type Field, type FormSchema, type Issue } from '../src/shared/form/index.ts';

// Schema form đơn từ (chủ dự án chốt 18/12/2026): form chỉ mô tả trường, liên kết trường với effect nằm riêng.
const field = (key: string, type: Field['type'], more: Partial<Field> = {}): Field => ({ key, type, label: `Trường ${key}`, required: true, ...more });
const pick = (...values: string[]) => values.map((v) => ({ value: v, label: `Chọn ${v}` }));

const LATE_EARLY: EffectSpec = {
  params: [
    { name: 'date', label: 'Ngày', types: ['date'], required: true },
    { name: 'shiftId', label: 'Ca', types: ['shift'], required: true },
    { name: 'kind', label: 'Loại', types: ['select'], required: true, values: ['LATE', 'EARLY'] },
    { name: 'minutes', label: 'Số phút', types: ['number'], required: true },
    { name: 'reason', label: 'Lý do', types: ['text', 'textarea'], required: true },
    { name: 'note', label: 'Ghi chú', types: ['text'], required: false },
  ],
};

const FORM: FormSchema = {
  fields: [field('date', 'date'), field('shift', 'shift'), field('kind', 'select', { options: pick('LATE', 'EARLY') }), field('minutes', 'number', { min: 1 }), field('reason', 'textarea')],
};
const BINDING = { date: 'date', shiftId: 'shift', kind: 'kind', minutes: 'minutes', reason: 'reason' };

const check = (form: unknown, binding: Record<string, string> = BINDING, effect: EffectSpec = LATE_EARLY, effectConfig: Record<string, string> = {}) =>
  checkFormVersion({ form, binding, effectConfig }, effect);
const withField = (key: string, more: Partial<Field>): FormSchema => ({ fields: FORM.fields.map((f) => (f.key === key ? { ...f, ...more } : f)) });
const without = (key: string): FormSchema => ({ fields: FORM.fields.filter((f) => f.key !== key) });
const has = (issues: Issue[], key: string, pattern: RegExp) =>
  assert.ok(
    issues.some((i) => i.field === key && pattern.test(i.message)),
    `Thiếu lỗi ${pattern} ở "${key}": ${JSON.stringify(issues)}`,
  );

test('Biểu mẫu và liên kết hợp lệ thì không có lỗi', () => {
  assert.deepEqual(check(FORM), []);
  assert.equal(parseForm(FORM).form?.fields.length, 5);
});

test('Sai hình dạng: thiếu nhãn, kiểu lạ, key lạ, quá 30 trường đều bị chặn', () => {
  for (const fields of [[field('a', 'text', { label: ' ' })], [{ ...field('a', 'text'), type: 'color' }], [field('a b', 'text')], Array.from({ length: 31 }, (_, i) => field(`f${i}`, 'text'))]) {
    const result = parseForm({ fields });
    assert.equal(result.form, null);
    assert.ok(result.issues.length);
  }
});

test('Trùng key, trùng nhãn, hai trường số tiền, ô Có/Không bắt buộc', () => {
  has(parseForm({ fields: [field('a', 'text'), field('a', 'number', { label: 'Khác' })] }).issues, 'a', /key/i);
  has(parseForm({ fields: [field('a', 'text', { label: 'Mã' }), field('b', 'text', { label: 'mã' })] }).issues, 'b', /trùng/);
  has(parseForm({ fields: [field('a', 'money'), field('b', 'money')] }).issues, 'b', /số tiền/);
  has(parseForm({ fields: [field('a', 'boolean')] }).issues, 'a', /bắt buộc/);
});

test('Lựa chọn chỉ dành cho ô chọn, phải có và không trùng; min không lớn hơn max', () => {
  has(parseForm({ fields: [field('a', 'select')] }).issues, 'a', /lựa chọn/);
  has(parseForm({ fields: [field('a', 'select', { options: pick('x', 'x') })] }).issues, 'a', /trùng/);
  has(parseForm({ fields: [field('a', 'text', { options: pick('x') })] }).issues, 'a', /lựa chọn/);
  has(parseForm({ fields: [field('a', 'number', { min: 5, max: 1 })] }).issues, 'a', /nhỏ nhất/);
  has(parseForm({ fields: [field('a', 'text', { min: 1 })] }).issues, 'a', /số/);
});

test('Điều kiện hiện chỉ dùng so sánh và và/hoặc/không, chỉ trỏ tới trường đứng trước', () => {
  const form = (visibleWhen: unknown) => ({ fields: [field('a', 'number'), field('b', 'text', { visibleWhen: visibleWhen as Field['visibleWhen'] }), field('c', 'text')] });
  for (const ok of [{ '>=': [{ var: 'a' }, 3] }, { and: [{ '==': [{ var: 'a' }, 1] }, { '!': { in: [{ var: 'a' }, [2, 3]] } }] }]) assert.deepEqual(parseForm(form(ok)).issues, []);
  has(parseForm(form({ '==': [{ var: 'c' }, 'x'] })).issues, 'b', /đứng trước/);
  has(parseForm(form({ '==': [{ var: 'khong_co' }, 1] })).issues, 'b', /đứng trước/);
  has(parseForm(form({ '+': [{ var: 'a' }, 1] })).issues, 'b', /không hợp lệ/);
  has(parseForm(form({ '==': [1, 1] })).issues, 'b', /không hợp lệ/);
});

test('Trường đang gắn effect không xóa, không đổi sang kiểu không hợp, không bỏ bắt buộc, không ẩn theo điều kiện', () => {
  has(check(without('minutes')), 'minutes', /Số phút/);
  has(check(FORM, { ...BINDING, reason: '' }), '', /Lý do/);
  has(check(withField('minutes', { type: 'text', min: undefined })), 'minutes', /kiểu/);
  has(check(withField('minutes', { required: false })), 'minutes', /bắt buộc/);
  has(check(withField('reason', { visibleWhen: { '>': [{ var: 'minutes' }, 30] } })), 'reason', /điều kiện/);
});

test('Effect cần lựa chọn cố định thì HR đổi được nhãn, không đổi được giá trị', () => {
  assert.deepEqual(check(withField('kind', { options: [{ value: 'EARLY', label: 'Về trước giờ' }, { value: 'LATE', label: 'Đến trễ' }] })), []);
  has(check(withField('kind', { options: pick('LATE', 'EARLY', 'OTHER') })), 'kind', /LATE, EARLY/);
  has(check(withField('kind', { options: pick('LATE') })), 'kind', /LATE, EARLY/);
});

test('Liên kết: tham số lạ, một trường cho hai tham số; tham số không bắt buộc được gắn trường không bắt buộc', () => {
  has(check(FORM, { ...BINDING, salary: 'reason' }), '', /salary/);
  has(check(FORM, { ...BINDING, note: 'reason' }), 'reason', /hai tham số/);
  const noted = { fields: [...FORM.fields, field('note', 'text', { required: false })] };
  assert.deepEqual(check(noted, { ...BINDING, note: 'note' }), []);
});

test('Cấu hình effect chỉ nhận khóa và giá trị effect khai báo; bỏ trống là theo mặc định công ty', () => {
  const effect: EffectSpec = { ...LATE_EARLY, config: [{ name: 'compensation', label: 'Cách bù', values: ['PAY', 'LEAVE', 'CHOICE'] }] };
  assert.deepEqual(check(FORM, BINDING, effect), []);
  assert.deepEqual(check(FORM, BINDING, effect, { compensation: 'LEAVE' }), []);
  has(check(FORM, BINDING, effect, { compensation: 'GOLD' }), '', /Cách bù/);
  has(check(FORM, BINDING, effect, { la: 'x' }), '', /la/);
});

test('Câu trả lời: đúng kiểu từng trường, bắt buộc phải có, khóa lạ bỏ qua', () => {
  const form: FormSchema = {
    fields: [
      field('t', 'text'), field('n', 'number', { min: 1, max: 60 }), field('m', 'money'), field('d', 'date'), field('r', 'daterange'), field('ds', 'dates'), field('h', 'time'),
      field('s', 'select', { options: pick('x', 'y') }), field('ms', 'multiselect', { options: pick('x', 'y') }),
      field('e', 'employee'), field('es', 'employees'), field('sh', 'shift'), field('dt', 'dayTemplate'), field('l', 'location'), field('f', 'file'), field('b', 'boolean', { required: false }),
    ],
  };
  const good = { t: 'a', n: '30', m: 1000, d: '2026-12-18', r: { from: '2026-12-18', to: '2026-12-19' }, ds: ['2026-12-18', '2026-12-21'], h: '08:30', s: 'x', ms: ['x', 'y'], e: 3, es: [3, 4], sh: '1', dt: 4, l: 2, f: [10], b: true, thua: 'bo qua' };
  assert.deepEqual(checkAnswers(form, good), []);
  const bad = { t: 'a'.repeat(501), n: 61, m: -5, d: '2026-02-31', r: { from: '2026-12-19', to: '2026-12-18' }, ds: ['2026-12-18', '2026-12-18'], h: '25:00', s: 'z', ms: ['z'], e: 'abc', es: [3, 3], sh: 0, dt: 'x', l: 1.5, f: [1, 2, 3, 4], b: 'co' };
  assert.deepEqual(checkAnswers(form, bad).map((i) => i.field).sort(), Object.keys(bad).sort());
  assert.equal(checkAnswers(form, {}).length, 15);
});

test('Trường đang ẩn không bị đòi nhập', () => {
  const form: FormSchema = { fields: [field('a', 'number'), field('b', 'text')] };
  assert.equal(checkAnswers(form, { a: 1 }).length, 1);
  assert.deepEqual(checkAnswers(form, { a: 1 }, (f) => f.key !== 'b'), []);
});
