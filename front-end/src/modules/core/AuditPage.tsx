import { useState } from 'react';
import { t } from '@i18n';
import { DataBlock, Dash, PageHeader, Panel } from '@/components/data/page';
import { FilterBar, FilterSelect } from '@/components/data/form';
import { DateRangeFilter } from '@/components/data/pickers';
import { DataTable, Pager } from '@/components/data/table';
import { Input } from '@/components/ui/input';
import { fmtDateTime } from '@/lib/format';
import { useFetch } from '@/lib/hooks';

interface AuditRow {
  id: number;
  at: string;
  actorName: string;
  ip: string | null;
  action: string;
  objectTypeName: string;
  objectName: string | null;
  objectId: string | null;
}

// Khớp AUDIT_GROUPS ở back-end.
const GROUPS = [
  { value: 'login', label: t('Đăng nhập') },
  { value: 'people', label: t('Nhân sự') },
  { value: 'attendance', label: t('Chấm công') },
  { value: 'leave', label: t('Nghỉ phép, công tác') },
  { value: 'recruitment', label: t('Tuyển dụng') },
  { value: 'ai', label: 'AI' },
  { value: 'system', label: t('Tài khoản và cấu hình') },
];

export function AuditPage() {
  const [filter, setFilter] = useState({ q: '', from: '', to: '', group: '' });
  const [page, setPage] = useState(1);
  const set = (patch: Partial<typeof filter>) => {
    setFilter({ ...filter, ...patch });
    setPage(1);
  };
  const query = useFetch<{ rows: AuditRow[]; total: number }>('/audit', { ...filter, page });
  return (
    <>
      <PageHeader title={t('Nhật ký thao tác')} />
      <FilterBar>
        <Input className="h-8 max-sm:col-span-2 sm:w-72" placeholder={t('Tìm theo thao tác, người thực hiện')} aria-label={t('Tìm nhật ký')} value={filter.q} onChange={(e) => set({ q: e.target.value })} />
        <FilterSelect value={filter.group} onChange={(group) => set({ group })} options={GROUPS} placeholder={t('Mọi loại thao tác')} className="max-sm:col-span-2" />
        <DateRangeFilter from={filter.from} to={filter.to} onFrom={(from) => set({ from })} onTo={(to) => set({ to })} />
      </FilterBar>
      <Panel>
        <DataBlock query={query}>
          {(data) => (
            <>
              <DataTable
                rows={data.rows}
                rowKey={(r) => r.id}
                columns={[
                  { header: t('Thời điểm'), cell: (r) => <span className="num">{fmtDateTime(r.at)}</span>, width: '150px' },
                  { header: t('Thao tác'), cell: (r) => r.action, primary: true, wrap: true },
                  { header: t('Người thực hiện'), cell: (r) => r.actorName },
                  { header: t('Đối tượng'), wrap: true, cell: (r) => (r.objectName ? `${r.objectTypeName}: ${r.objectName}` : /^\d+$/.test(r.objectId ?? '') ? t('{type} số {id}', { type: r.objectTypeName, id: r.objectId }) : r.objectTypeName) },
                  { header: 'IP', cell: (r) => r.ip ?? <Dash /> },
                ]}
              />
              <Pager page={page} size={50} total={data.total} onPage={setPage} />
            </>
          )}
        </DataBlock>
      </Panel>
    </>
  );
}
