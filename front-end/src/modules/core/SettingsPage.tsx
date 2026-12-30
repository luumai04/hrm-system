import { useEffect, useState, type ReactNode } from 'react';
import { t } from '@i18n';
import { FieldRow, type Field } from '@/components/data/form';
import { DataBlock, PageHeader, Panel, SaveBar } from '@/components/data/page';
import { WorkflowPanel } from '@/modules/lvo/requests/WorkflowEditor';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAction, useFetch } from '@/lib/hooks';
import { countChanges } from '@/lib/unsaved';
import { cn } from '@/lib/utils';

export interface SettingRow {
  key: string;
  label: string;
  type: 'number' | 'bool' | 'select' | 'multi' | 'list' | 'text' | 'textarea';
  group?: string;
  unit?: string;
  help?: string;
  options?: { value: string | number; label: string }[];
  value: unknown;
}

// Màn cấu hình dựng từ khai báo của từng module ở back-end, thêm tham số không cần sửa màn hình.
const toField = (row: SettingRow): Field => ({
  name: row.key,
  label: row.unit ? `${row.label} (${row.unit})` : row.label,
  type: row.type === 'text' ? undefined : row.type,
  options: row.options?.map((o) => ({ value: String(o.value), label: o.label })),
  help: row.help,
  required: row.type === 'select',
  // Mẫu email nhiều dòng chiếm cả chiều ngang.
  full: row.type === 'textarea',
  rows: row.type === 'textarea' ? 9 : undefined,
});

const toFormValue = (row: SettingRow) => {
  if (row.type === 'multi') return (row.value as unknown[]).map(String);
  return row.value;
};

const fromFormValue = (row: SettingRow, value: unknown) => {
  if (row.type === 'list') return [...new Set((value as string[]).map((v) => v.trim()).filter(Boolean))];
  if (row.type === 'multi') return (value as string[]).map(Number);
  if (row.options && typeof row.options[0]?.value === 'number') return Number(value);
  return value;
};

// Phần đang sửa của trang: đường dẫn API, nội dung sẽ lưu và số mục khác bản đã lưu.
type OnDraft = (path: string, body: unknown, changes: number) => void;

function ModuleSettings({ module, only, onDraft }: { module: string; only?: (row: SettingRow) => boolean; onDraft: OnDraft }) {
  const query = useFetch<SettingRow[]>(`/settings/${module}`);
  const [values, setValues] = useState<Record<string, unknown>>({});
  useEffect(() => {
    if (query.data) setValues(Object.fromEntries(query.data.map((row) => [row.key, toFormValue(row)])));
  }, [query.data]);
  const change = (key: string, value: unknown) => {
    const next = { ...values, [key]: value };
    setValues(next);
    onDraft(`/settings/${module}`, Object.fromEntries((query.data ?? []).map((row) => [row.key, fromFormValue(row, next[row.key])])), countChanges(next, Object.fromEntries((query.data ?? []).map((row) => [row.key, toFormValue(row)]))));
  };
  return (
    <DataBlock query={query}>
      {(rows) => {
        const shown = only ? rows.filter(only) : rows;
        const groups = [...new Set(shown.map((r) => r.group ?? ''))];
        return (
          <div className="space-y-4">
            {groups.map((group) => {
              const fields = shown.filter((r) => (r.group ?? '') === group);
              return (
                <Panel key={group} title={group || undefined}>
                  <div className={cn('grid items-start gap-4 sm:grid-cols-2', fields.length > 2 && fields.every((r) => r.type === 'list') && 'xl:grid-cols-3')}>
                    {fields.map((row) => (
                      <FieldRow key={row.key} field={toField(row)} value={values[row.key]} onChange={(value) => change(row.key, value)} />
                    ))}
                  </div>
                </Panel>
              );
            })}
          </div>
        );
      }}
    </DataBlock>
  );
}

// Quy trình duyệt của nhu cầu tuyển dụng và thư mời nhận việc (chủ dự án chốt 24/12/2026): không thuộc loại đơn nào nên sửa ở đây.
function RecWorkflows({ onDraft }: { onDraft: OnDraft }) {
  const { can } = useAuth();
  if (!can('core.approval')) return null;
  const flows = [
    { path: '/approval-workflows/recruitment/hiring-request', title: t('Quy trình duyệt yêu cầu tuyển dụng') },
    { path: '/approval-workflows/recruitment/offer', title: t('Quy trình duyệt thư mời nhận việc') },
  ];
  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      {flows.map((flow) => (
        <WorkflowPanel key={flow.path} {...flow} canEdit={can('core.approval', 'update')} onDraft={(levels, changed) => onDraft(flow.path, { levels }, Number(changed))} />
      ))}
    </div>
  );
}

export interface SettingsPart {
  module: string;
  only?: (row: SettingRow) => boolean;
}

// Trang tham số của một mảng trong Cấu hình: tham số khai báo ở back-end, module nào không có quyền thì ẩn.
export function SettingsPage({ title, parts, recWorkflows, toolbar }: { title: string; parts: SettingsPart[]; recWorkflows?: boolean; toolbar?: ReactNode }) {
  const { can } = useAuth();
  const visible = parts.filter((p) => can(`${p.module}.settings`, 'update'));
  // Mỗi phần của trang lưu ở một API riêng nhưng người dùng chỉ thấy một nút Lưu; chỉ gửi phần đã sửa.
  const [drafts, setDrafts] = useState<Record<string, { body: unknown; changes: number }>>({});
  // Sửa rồi trả về như cũ thì không còn gì để lưu.
  const onDraft: OnDraft = (path, body, changes) =>
    setDrafts(({ [path]: _old, ...rest }) => (changes ? { ...rest, [path]: { body, changes } } : rest));
  // Bỏ thay đổi: dựng lại các phần từ giá trị đã lưu.
  const [version, setVersion] = useState(0);
  const reset = () => {
    setDrafts({});
    setVersion((v) => v + 1);
  };
  const save = useAction(
    async () => {
      for (const [path, { body }] of Object.entries(drafts)) await api.put(path, body);
    },
    {
      // Trang Chấm công và menu vẽ theo cấu hình nên phải tải lại ngay.
      // 'me' vì cách thu thập chấm công quyết định menu Chấm công.
      refresh: [...Object.keys(drafts), '/att', '/home', 'me'],
      success: t('Đã lưu cấu hình.'),
      onDone: () => setDrafts({}),
    },
  );
  return (
    <>
      <PageHeader title={title} />
      {toolbar}
      <div key={version} className="space-y-4">
        {visible.map((p) => (
          <ModuleSettings key={p.module} module={p.module} only={p.only} onDraft={onDraft} />
        ))}
        {recWorkflows ? <RecWorkflows onDraft={onDraft} /> : null}
      </div>
      <SaveBar changes={Object.values(drafts).reduce((sum, d) => sum + d.changes, 0)} busy={save.isPending} onSave={() => save.mutate()} onReset={reset} />
    </>
  );
}
