import { useState } from 'react';
import { t } from '@i18n';
import { DataBlock, Dash, PageHeader, Panel } from '@/components/data/page';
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

export function AuditPage() {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const query = useFetch<{ rows: AuditRow[]; total: number }>('/audit', { q, page });
  return (
    <>
      <PageHeader title={t('Nhật ký thao tác')} />
      <Input className="mb-3 h-8 sm:w-72" placeholder={t('Tìm theo thao tác, người thực hiện')} aria-label={t('Tìm nhật ký')} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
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
