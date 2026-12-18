import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkAnswers, evaluate, pruneHidden, visibleKeys, type Field, type FormSchema } from '../src/shared/form/index.ts';

// Điều kiện hiện/ẩn trường (chủ dự án chốt 18/12/2026): chỉ hiện/ẩn, cú pháp json-logic, chỉ trỏ trường đứng trước.
const field = (key: string, type: Field['type'], more: Partial<Field> = {}): Field => ({ key, type, label: `Trường ${key}`, required: false, ...more });
const pick = (...values: string[]) => values.map((v) => ({ value: v, label: `Chọn ${v}` }));
const v = (key: string) => ({ var: key });

test('So sánh bằng và khác: giá trị từ ô nhập là chuỗi vẫn so đúng với số, Có/Không và lựa chọn', () => {
  assert.equal(evaluate({ '==': [v('kind'), 'SICK'] }, { kind: 'SICK' }), true);
  assert.equal(evaluate({ '!=': [v('kind'), 'SICK'] }, { kind: 'SICK' }), false);
  assert.equal(evaluate({ '==': [v('days'), 3] }, { days: '3' }), true);
  assert.equal(evaluate({ '==': [v('urgent'), true] }, { urgent: true }), true);
  assert.equal(evaluate({ '==': [v('urgent'), true] }, { urgent: 'true' }), true);
  assert.equal(evaluate({ '==': [v('urgent'), true] }, { urgent: false }), false);
});

test('Trường chưa có giá trị: so bằng với giá trị nào cũng sai, so khác thì đúng, so lớn nhỏ luôn sai', () => {
  for (const empty of [{}, { x: '' }, { x: null }, { x: [] }]) {
    assert.equal(evaluate({ '==': [v('x'), 'A'] }, empty), false);
    assert.equal(evaluate({ '!=': [v('x'), 'A'] }, empty), true);
    assert.equal(evaluate({ '>': [v('x'), 0] }, empty), false);
    assert.equal(evaluate({ '<': [v('x'), 10] }, empty), false);
  }
});

test('Lớn hơn, nhỏ hơn so theo số, kể cả khi giá trị là chuỗi', () => {
  assert.equal(evaluate({ '>': [v('amount'), 20000000] }, { amount: '25000000' }), true);
  assert.equal(evaluate({ '>=': [v('amount'), 20000000] }, { amount: 20000000 }), true);
  assert.equal(evaluate({ '<': [v('amount'), 20000000] }, { amount: '9' }), true);
  assert.equal(evaluate({ '<=': [v('amount'), 5] }, { amount: '6' }), false);
  assert.equal(evaluate({ '>': [v('amount'), 5] }, { amount: 'abc' }), false);
});

test('in: ô chọn nhiều có chứa giá trị, hoặc giá trị nằm trong danh sách', () => {
  assert.equal(evaluate({ in: ['B', v('multi')] }, { multi: ['A', 'B'] }), true);
  assert.equal(evaluate({ in: ['C', v('multi')] }, { multi: ['A', 'B'] }), false);
  assert.equal(evaluate({ in: [v('kind'), ['A', 'B']] }, { kind: 'B' }), true);
  assert.equal(evaluate({ in: [v('kind'), ['A', 'B']] }, {}), false);
});

test('and, or, ! kết hợp các điều kiện', () => {
  const answers = { a: 'X', b: 5 };
  assert.equal(evaluate({ and: [{ '==': [v('a'), 'X'] }, { '>': [v('b'), 3] }] }, answers), true);
  assert.equal(evaluate({ and: [{ '==': [v('a'), 'X'] }, { '>': [v('b'), 9] }] }, answers), false);
  assert.equal(evaluate({ or: [{ '==': [v('a'), 'Y'] }, { '>': [v('b'), 3] }] }, answers), true);
  assert.equal(evaluate({ '!': { '==': [v('a'), 'X'] } }, answers), false);
  assert.equal(evaluate({ '!': [{ '==': [v('a'), 'Y'] }] }, answers), true);
});

test('Điều kiện ngoài danh sách cho phép không bao giờ cho hiện trường', () => {
  assert.equal(evaluate({ if: [true, 1, 2] }, {}), false);
  assert.equal(evaluate({ '==': [v('a')] }, { a: 1 }), false);
  assert.equal(evaluate({ '==': [{ cat: ['a'] }, 'a'] }, {}), false);
});

const FORM: FormSchema = {
  fields: [
    field('kind', 'select', { options: pick('SICK', 'OTHER'), required: true }),
    field('sickDays', 'number', { required: true, visibleWhen: { '==': [v('kind'), 'SICK'] } }),
    field('proof', 'file', { required: true, visibleWhen: { '>': [v('sickDays'), 2] } }),
    field('reason', 'text', { required: true }),
  ],
};

test('visibleKeys: trường không có điều kiện luôn hiện, trường có điều kiện hiện theo giá trị', () => {
  assert.deepEqual([...visibleKeys(FORM, { kind: 'OTHER' })], ['kind', 'reason']);
  assert.deepEqual([...visibleKeys(FORM, { kind: 'SICK', sickDays: 1 })], ['kind', 'sickDays', 'reason']);
  assert.deepEqual([...visibleKeys(FORM, { kind: 'SICK', sickDays: '3' })], ['kind', 'sickDays', 'proof', 'reason']);
});

test('visibleKeys: trường phụ thuộc trường đang ẩn thì cũng ẩn, dù trường ẩn còn giá trị cũ', () => {
  // sickDays còn 3 từ lúc chọn SICK, nhưng đổi sang OTHER thì sickDays ẩn nên proof không được hiện theo.
  assert.deepEqual([...visibleKeys(FORM, { kind: 'OTHER', sickDays: 3 })], ['kind', 'reason']);
});

test('pruneHidden bỏ giá trị của trường đang ẩn, giữ phần còn lại', () => {
  assert.deepEqual(pruneHidden(FORM, { kind: 'OTHER', sickDays: 3, proof: [1], reason: 'r' }), { kind: 'OTHER', reason: 'r' });
});

test('checkAnswers: trường ẩn không bị đòi nhập, trường hiện thì vẫn bị đòi', () => {
  assert.deepEqual(checkAnswers(FORM, { kind: 'OTHER', reason: 'r' }), []);
  assert.deepEqual(checkAnswers(FORM, { kind: 'SICK', reason: 'r' }).map((i) => i.field), ['sickDays']);
  assert.deepEqual(checkAnswers(FORM, { kind: 'SICK', sickDays: 3, reason: 'r' }).map((i) => i.field), ['proof']);
});

test('checkAnswers: giá trị sai ở trường ẩn không bị báo', () => {
  assert.deepEqual(checkAnswers(FORM, { kind: 'OTHER', reason: 'r', proof: ['không phải mã'] }), []);
});
