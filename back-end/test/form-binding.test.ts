import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkAnswers, candidates, suggestBinding, type EffectSpec, type Field, type FormSchema } from '../src/shared/form/index.ts';

// Gợi ý và lọc trường khi gắn với tham số effect (chủ dự án chốt 18/12/2026).
const field = (key: string, type: Field['type'], more: Partial<Field> = {}): Field => ({ key, type, label: `Trường ${key}`, required: true, ...more });
const kind = (...values: string[]) => values.map((v) => ({ value: v, label: v }));

const SPEC: EffectSpec = {
  params: [
    { name: 'date', label: 'Ngày', types: ['date'], required: true },
    { name: 'kind', label: 'Loại', types: ['select'], required: true, values: ['LATE', 'EARLY'] },
    { name: 'minutes', label: 'Số phút', types: ['number'], required: true },
    { name: 'reason', label: 'Lý do', types: ['text', 'textarea'], required: true },
    { name: 'note', label: 'Ghi chú', types: ['text', 'textarea'], required: false },
  ],
};
const FORM: FormSchema = {
  fields: [
    field('when', 'date'),
    field('type', 'select', { options: kind('LATE', 'EARLY') }),
    field('other', 'select', { options: kind('A', 'B') }),
    field('mins', 'number'),
    field('why', 'textarea', { label: 'Lý do' }),
    field('extra', 'text', { label: 'Việc khác', required: false }),
  ],
};
const param = (name: string) => SPEC.params.find((p) => p.name === name)!;
const keys = (fields: Field[]) => fields.map((f) => f.key);

test('candidates: đúng kiểu; ô chọn có giá trị cố định chỉ nhận trường giữ đúng các giá trị đó', () => {
  assert.deepEqual(keys(candidates(FORM, param('date'), {})), ['when']);
  assert.deepEqual(keys(candidates(FORM, param('kind'), {})), ['type']);
  assert.deepEqual(keys(candidates(FORM, param('reason'), {})), ['why', 'extra']);
});

test('candidates: trường đã gắn cho tham số khác thì không hiện, trường đang gắn cho chính tham số này vẫn hiện', () => {
  assert.deepEqual(keys(candidates(FORM, param('note'), { reason: 'why' })), ['extra']);
  assert.deepEqual(keys(candidates(FORM, param('reason'), { reason: 'why' })), ['why', 'extra']);
});

test('suggestBinding: chỉ một trường hợp thì gắn; nhiều trường hợp thì ưu tiên trùng tên; còn mơ hồ thì để trống', () => {
  assert.deepEqual(suggestBinding(FORM, SPEC, {}), { date: 'when', kind: 'type', minutes: 'mins', reason: 'why' });
});

test('suggestBinding: giữ liên kết đã có, không gắn đè, không gắn một trường hai lần', () => {
  const kept = suggestBinding(FORM, SPEC, { reason: 'extra' });
  assert.equal(kept.reason, 'extra');
  assert.notEqual(kept.note, 'extra');
  assert.equal(Object.values(kept).length, new Set(Object.values(kept)).size);
});

test('suggestBinding: liên kết trỏ tới trường không còn thì bỏ qua và gắn lại', () => {
  assert.equal(suggestBinding(FORM, SPEC, { date: 'khong-con' }).date, 'when');
});

test('Kiểu Nhiều ngày và Mẫu ca trong ngày: câu trả lời đúng và sai', () => {
  const form: FormSchema = { fields: [field('ds', 'dates'), field('dt', 'dayTemplate')] };
  assert.deepEqual(checkAnswers(form, { ds: ['2026-12-18', '2026-12-21'], dt: '3' }), []);
  const bad = checkAnswers(form, { ds: ['2026-12-18', '2026-12-18'], dt: 0 });
  assert.deepEqual(bad.map((i) => i.field), ['ds', 'dt']);
  assert.equal(checkAnswers(form, { ds: ['2026-02-31'], dt: 1 })[0]?.field, 'ds');
  assert.equal(checkAnswers(form, { ds: Array.from({ length: 32 }, (_, i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10)), dt: 1 })[0]?.field, 'ds');
});
