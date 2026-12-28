import { useEffect, useState } from 'react';
import { t } from '@i18n';
import { FieldRow, type Field } from '@/components/data/form';
import { DataBlock, PageHeader, Panel } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { WorkflowPanel } from '@/modules/lvo/requests/WorkflowEditor';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAction, useFetch } from '@/lib/hooks';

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
  type: row.type === 'list' ? 'textarea' : row.type === 'text' ? undefined : row.type,
  options: row.options?.map((o) => ({ value: String(o.value), label: o.label })),
  help: row.help,
  required: row.type === 'select',
  // Mẫu email nhiều dòng chiếm cả chiều ngang.
  full: row.type === 'textarea',
});

const toFormValue = (row: SettingRow) => {
  if (row.type === 'list') return (row.value as string[]).join('\n');
  if (row.type === 'multi') return (row.value as unknown[]).map(String);
  return row.value;
};

const fromFormValue = (row: SettingRow, value: unknown) => {
  if (row.type === 'list') return String(value ?? '').split('\n').map((v) => v.trim()).filter(Boolean);
  if (row.type === 'multi') return (value as string[]).map(Number);
  if (row.options && typeof row.options[0]?.value === 'number') return Number(value);
  return value;
};

function ModuleSettings({ module, only }: { module: string; only?: (row: SettingRow) => boolean }) {
  const query = useFetch<SettingRow[]>(`/settings/${module}`);
  const [values, setValues] = useState<Record<string, unknown>>({});
  useEffect(() => {
    if (query.data) setValues(Object.fromEntries(query.data.map((row) => [row.key, toFormValue(row)])));
  }, [query.data]);
  const save = useAction(() => api.put(`/settings/${module}`, Object.fromEntries((query.data ?? []).map((row) => [row.key, fromFormValue(row, values[row.key])]))), {
    // Trang Chấm công và menu vẽ theo cấu hình nên phải tải lại ngay.
    // 'me' vì cách thu thập chấm công quyết định menu Chấm công.
    refresh: [`/settings/${module}`, '/att', '/home', 'me'],
    success: t('Đã lưu cấu hình.'),
  });
  return (
    <DataBlock query={query}>
      {(rows) => {
        const shown = only ? rows.filter(only) : rows;
        const groups = [...new Set(shown.map((r) => r.group ?? ''))];
        return (
          <div className="space-y-4">
            {groups.map((group) => (
              <Panel key={group} title={group || undefined}>
                <div className="grid gap-4 sm:grid-cols-2">
                  {shown.filter((r) => (r.group ?? '') === group).map((row) => (
                    <FieldRow key={row.key} field={toField(row)} value={values[row.key]} onChange={(value) => setValues((v) => ({ ...v, [row.key]: value }))} />
                  ))}
                </div>
              </Panel>
            ))}
            <Button disabled={save.isPending} onClick={() => save.mutate()}>{t('Lưu')}</Button>
          </div>
        );
      }}
    </DataBlock>
  );
}

// Quy trình duyệt của nhu cầu tuyển dụng và thư mời nhận việc (chủ dự án chốt 24/12/2026): không thuộc loại đơn nào nên sửa ở đây.
function RecWorkflows() {
  const { can } = useAuth();
  if (!can('core.approval')) return null;
  return (
    <div className="mt-4 grid gap-4 xl:grid-cols-2">
      <Panel title={t('Quy trình duyệt yêu cầu tuyển dụng')}>
        <WorkflowPanel path="/approval-workflows/recruitment/hiring-request" canEdit={can('core.approval', 'update')} />
      </Panel>
      <Panel title={t('Quy trình duyệt thư mời nhận việc')}>
        <WorkflowPanel path="/approval-workflows/recruitment/offer" canEdit={can('core.approval', 'update')} />
      </Panel>
    </div>
  );
}

export interface SettingsPart {
  module: string;
  only?: (row: SettingRow) => boolean;
}

// Trang tham số của một mảng trong Cấu hình: tham số khai báo ở back-end, module nào không có quyền thì ẩn.
export function SettingsPage({ title, parts, recWorkflows }: { title: string; parts: SettingsPart[]; recWorkflows?: boolean }) {
  const { can } = useAuth();
  const visible = parts.filter((p) => can(`${p.module}.settings`, 'update'));
  return (
    <>
      <PageHeader title={title} />
      <div className="space-y-6">
        {visible.map((p) => (
          <ModuleSettings key={p.module} module={p.module} only={p.only} />
        ))}
      </div>
      {recWorkflows ? <RecWorkflows /> : null}
    </>
  );
}
