import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { dmy } from '../../../shared/clock.ts';
import { fail } from '../../../shared/errors.ts';
import { checkAnswers, pruneHidden, type Binding, type Field, type FormSchema } from '../../../shared/form/index.ts';
import * as approvals from '../models/approval.repo.ts';
import * as versions from '../models/form-version.repo.ts';
import type { FieldValue, RawValue } from '../models/request-fields.ts';
import * as values from '../models/request-value.repo.ts';
import type { ApprovalType } from '../models/schema.ts';
import { requestTypeFor } from './approval.ts';
import { requestPeople } from './request-form.ts';

const vi = (n: number) => n.toLocaleString('vi-VN');
const ids = (v: unknown) => (Array.isArray(v) ? (v as number[]) : [v as number]);

export interface Submission {
  versionId: number;
  version: number;
  // Giá trị theo tên tham số của effect, để nghiệp vụ của đơn gốc dùng như dữ liệu đã nhập.
  params: Record<string, unknown>;
  // Bản chụp từng trường đang hiện, theo key trường.
  snapshot: Record<string, FieldValue>;
  // Cấu hình effect của phiên bản; bỏ trống mục nào là theo cấu hình công ty.
  effectConfig: Record<string, string>;
  save: (type: ApprovalType, requestId: number) => Promise<void>;
}

// Chữ hiển thị của từng kiểu trường (Strategy theo kiểu); tên nhân viên, tên file tra cứu ở bên dưới.
const TEXT: Partial<Record<Field['type'], (field: Field, value: unknown) => string>> = {
  number: (_f, v) => vi(Number(v)),
  money: (_f, v) => `${vi(Number(v))} đ`,
  date: (_f, v) => dmy(v as string),
  daterange: (_f, v) => `${dmy((v as { from: string }).from)} – ${dmy((v as { to: string }).to)}`,
  dates: (_f, v) => (v as string[]).map(dmy).join(', '),
  select: (f, v) => f.options?.find((o) => o.value === v)?.label ?? String(v),
  multiselect: (f, v) => (v as string[]).map((x) => f.options?.find((o) => o.value === x)?.label ?? x).join(', '),
  boolean: (_f, v) => (v === true || v === 'true' ? t('Có') : t('Không')),
};

const NO_FORM = 'Loại đơn này chưa có biểu mẫu. Hãy báo HR thiết lập biểu mẫu cho loại đơn.';

// Câu trả lời theo form dựng từ giá trị tham số và liên kết của phiên bản.
export const answersOf = (binding: Binding, params: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(binding).flatMap(([param, key]) => (params[param] === undefined || params[param] === null ? [] : [[key, params[param]]])));

// Dựng câu trả lời theo form từ giá trị tham số, cho nơi không có form để điền (trợ lý AI, dữ liệu mẫu).
export async function answersFromParams(requestTypeId: number, params: Record<string, unknown>): Promise<Record<string, unknown>> {
  const row = (await versions.current(requestTypeId)) ?? fail('VALIDATION', NO_FORM);
  return answersOf(row.binding, params);
}

// Người gửi điền form của một loại đơn: loại phải đúng đơn gốc và đang dùng, câu trả lời đúng form.
export async function startSubmission(actor: Actor, type: ApprovalType, input: { requestTypeId?: number | null; answers: Record<string, unknown> }, native: string[]) {
  const requestTypeId = (await requestTypeFor(type, input.requestTypeId)) ?? fail('VALIDATION', 'Loại đơn không đúng.');
  return { requestTypeId, ...(await prepareSubmission(actor, requestTypeId, input.answers, native)) };
}

// Kiểm tra câu trả lời theo phiên bản form hiện hành của loại đơn rồi dựng tham số và bản chụp.
// native: các tham số mà nghiệp vụ của đơn tự lưu vào cột riêng, nên bản chụp đánh dấu để không hiện lặp.
export async function prepareSubmission(actor: Actor, requestTypeId: number, answers: Record<string, unknown>, native: string[] = []): Promise<Submission> {
  const type = await approvals.findRequestType(requestTypeId);
  if (!type || type.status !== 'ACTIVE') fail('VALIDATION', 'Loại đơn không còn được dùng, hãy chọn loại khác.');
  const row = (await versions.current(requestTypeId)) ?? fail('VALIDATION', NO_FORM);
  return submissionOf(actor, row, answers, native, row.id);
}

// Như trên với một phiên bản đưa vào. linkVersion: mã phiên bản ghi kèm giá trị đơn; phiên bản ở bảng của module khác (loại nghỉ) thì null, module đó tự lưu.
export async function submissionOf(actor: Actor, row: { id: number; version: number; form: FormSchema; binding: Binding; effectConfig?: Record<string, string> }, answers: Record<string, unknown>, native: string[], linkVersion: number | null): Promise<Submission> {
  const { form, binding } = row;

  const issues = checkAnswers(form, answers);
  if (issues.length) fail('VALIDATION', issues[0]!.message, 422, { issues });
  // Chữ nhập tay bỏ khoảng trắng thừa ở hai đầu trước khi lưu.
  const given = Object.fromEntries(
    Object.entries(pruneHidden(form, answers)).map(([key, value]) => {
      const type = form.fields.find((f) => f.key === key)?.type;
      return [key, (type === 'text' || type === 'textarea') && typeof value === 'string' ? value.trim() : value];
    }),
  );

  const paramOf = new Map(Object.entries(binding).map(([param, key]) => [key, param]));
  const params = Object.fromEntries(Object.entries(binding).flatMap(([param, key]) => (given[key] === undefined ? [] : [[param, given[key]]])));

  const people = new Map((await requestPeople(actor)).map((p) => [p.id, p.fullName]));
  const snapshot: Record<string, FieldValue> = {};
  for (const field of form.fields) {
    const value = given[field.key];
    if (value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length)) continue;
    const entry: FieldValue = { key: field.key, label: field.label, type: field.type, value: value as RawValue, text: TEXT[field.type]?.(field, value) ?? String(value) };
    if (field.type === 'employee' || field.type === 'employees') {
      const names = ids(value).map((id) => people.get(id));
      if (names.some((n) => !n)) fail('VALIDATION', t('{label}: hãy chọn nhân viên trong danh sách.', { label: field.label }));
      entry.text = names.join(', ');
    }
    if (field.type === 'file') {
      const rows = await values.uploadsOf(actor.id, ids(value));
      if (rows.length !== ids(value).length) fail('VALIDATION', t('{label}: tệp đính kèm không hợp lệ, hãy tải lại.', { label: field.label }));
      entry.files = rows;
      entry.text = rows.map((r) => r.name).join(', ');
    }
    const param = paramOf.get(field.key);
    if (param && native.includes(param)) entry.param = param;
    snapshot[field.key] = entry;
  }

  return {
    versionId: row.id,
    version: row.version,
    params,
    snapshot,
    effectConfig: row.effectConfig ?? {},
    // Gọi trong transaction tạo đơn, ngay sau khi có mã đơn và trước khi báo người duyệt.
    save: async (base, requestId) => void (await values.insert(base, requestId, Object.values(snapshot), linkVersion)),
  };
}

// Sửa đơn đang chờ (chủ dự án chốt 22/12/2026): dùng đúng phiên bản form lúc gửi, đơn gửi trước khi có phiên bản thì dùng bản hiện hành.
// exclude: tham số đổi ở nơi khác (vd. người đi cùng Onsite đổi ở Người tham gia) nên bỏ trường đó khỏi hộp sửa.
async function editableVersion(type: ApprovalType, requestId: number, requestTypeId: number, exclude: string[]) {
  const stored = await values.rowOf(type, requestId);
  const row = (stored?.versionId ? await versions.findById(stored.versionId) : undefined) ?? (await versions.current(requestTypeId)) ?? fail('VALIDATION', NO_FORM);
  const hidden = exclude.map((param) => row.binding[param]);
  return { row: { ...row, form: { ...row.form, fields: row.form.fields.filter((f) => !hidden.includes(f.key)) } }, fields: stored?.fields ?? [] };
}

// Form và câu trả lời hiện có để mở hộp sửa; native: giá trị cột riêng của đơn theo tên tham số, mới hơn bản chụp.
export async function editForm(type: ApprovalType, requestId: number, requestTypeId: number, native: Record<string, unknown>, exclude: string[] = []) {
  const { row, fields } = await editableVersion(type, requestId, requestTypeId, exclude);
  const all = { ...Object.fromEntries(fields.map((v) => [v.key, v.value])), ...answersOf(row.binding, native) };
  const answers = Object.fromEntries(row.form.fields.flatMap((f) => (all[f.key] === undefined ? [] : [[f.key, all[f.key]]])));
  return { version: row.version, form: row.form, binding: row.binding, answers };
}

// Kiểm tra câu trả lời đã sửa như khi gửi; lưu thì thay bản chụp cũ của đơn.
export async function prepareEdit(actor: Actor, type: ApprovalType, requestId: number, requestTypeId: number, answers: Record<string, unknown>, native: string[], exclude: string[] = []): Promise<Submission> {
  const { row } = await editableVersion(type, requestId, requestTypeId, exclude);
  const sent = await submissionOf(actor, row, answers, native, row.id);
  return {
    ...sent,
    save: async () => {
      await values.remove(type, requestId);
      await sent.save(type, requestId);
    },
  };
}
