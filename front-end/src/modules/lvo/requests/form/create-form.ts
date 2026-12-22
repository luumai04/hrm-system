import type { Field, FormValues } from '@/components/data/form';
import { api } from '@/lib/api';
import { checkValues, toAnswers, toFields, type Lookups } from './schema-fields';
import { visibleKeys, type FormSchema } from '@form';

// Trong form Tạo đơn từ, ô chọn loại đơn tên "type" nên trường của loại đơn có tiền tố để không đụng tên.
const PREFIX = 'f_';

// Giá trị của một trường trong ô nhập của form Tạo đơn từ.
export const answerOf = (values: FormValues, key: string) => values[PREFIX + key];

export const stripPrefix = (values: FormValues): FormValues =>
  Object.fromEntries(Object.entries(values).filter(([name]) => name.startsWith(PREFIX)).map(([name, value]) => [name.slice(PREFIX.length), value]));

// Các ô của form loại đơn, mỗi ô tự ẩn hiện theo điều kiện HR đặt.
export const formFields = (form: FormSchema, lookups: Lookups): Field[] =>
  toFields(form, lookups).map((field) => ({ ...field, name: PREFIX + field.name, when: (values) => visibleKeys(form, stripPrefix(values)).has(field.name) }));

const uploadFiles = async (files: File[]) => {
  const body = new FormData();
  for (const file of files) body.append('files', file);
  return (await api.post<{ id: number }[]>('/request-files', body)).map((f) => f.id);
};

// Kiểm tra trên form rồi tải file, gom câu trả lời đúng dạng server nhận.
export async function answersOf(form: FormSchema, values: FormValues) {
  const plain = stripPrefix(values);
  const issue = checkValues(form, plain)[0];
  if (issue) throw new Error(issue.message);
  return toAnswers(form, plain, uploadFiles);
}

// Hộp sửa đơn: ô File để trống thì giữ file đã gửi, các ô khác kiểm tra như khi gửi.
export async function editedAnswersOf(form: FormSchema, values: FormValues, previous: Record<string, unknown>) {
  const kept = form.fields.filter((f) => f.type === 'file' && previous[f.key] !== undefined && !(answerOf(values, f.key) as unknown[] | undefined)?.length).map((f) => f.key);
  const answers = await answersOf({ ...form, fields: form.fields.filter((f) => !kept.includes(f.key)) }, values);
  for (const key of kept) answers[key] = previous[key];
  return answers;
}

// Giá trị ô nhập của hộp sửa từ câu trả lời đã lưu, đặt tiền tố như form Tạo đơn từ.
export const editValues = (values: FormValues): FormValues => Object.fromEntries(Object.entries(values).map(([key, value]) => [PREFIX + key, value]));
