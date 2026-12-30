import { ArrowDownToLine, ArrowUpFromLine, CircleCheck, MessageSquareText } from 'lucide-react';
import { useState } from 'react';
import { t } from '@i18n';
import { FilterBar, FilterSelect } from '@/components/data/form';
import { Dash, DataBlock, KpiStrip, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable, Pager } from '@/components/data/table';
import { DateRangeFilter } from '@/components/data/pickers';
import { fmtDateTime, fmtNumber, shiftDate, todayText } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import { AGT_CALL_STATUSES, AGT_TOOLS, SCOPES } from '@/lib/labels';

interface LogRow {
  id: number;
  createdAt: string;
  userEmail: string;
  employeeName: string | null;
  tool: string;
  kind: 'READ' | 'WRITE';
  functionName: string | null;
  action: string | null;
  scope: string | null;
  status: string;
  resultRef: string | null;
  error: string | null;
}

interface LogPage {
  rows: LogRow[];
  total: number;
  statuses: { status: string; n: number }[];
  usage: { answers: number; inputTokens: number; outputTokens: number };
}

// AGT-02: Admin xem trợ lý đã gọi công cụ nào cho ai, có quyền gì. Không có tham số công cụ và nội dung chat.
export function AssistantLogPage() {
  const [from, setFrom] = useState(shiftDate(todayText(), -6));
  const [to, setTo] = useState(todayText());
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const query = useFetch<LogPage>(from && to && from <= to ? '/agt/log' : null, { from, to, status, page });
  const resetPage = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(1);
  };

  return (
    <>
      <PageHeader title={t('Nhật ký trợ lý AI')} note={t('Nội dung hội thoại không hiển thị ở đây.')} />
      <FilterBar>
        <DateRangeFilter from={from} to={to} onFrom={resetPage(setFrom)} onTo={resetPage(setTo)} />
        <FilterSelect
          value={status}
          onChange={resetPage(setStatus)}
          options={Object.entries(AGT_CALL_STATUSES).map(([value, s]) => ({ value, label: s.label }))}
          placeholder={t('Mọi trạng thái')}
          className="w-48"
        />
      </FilterBar>
      <DataBlock query={query} rows={6}>
        {(data) => {
          const n = (code: string) => data.statuses.find((s) => s.status === code)?.n ?? 0;
          return (
            <div className="space-y-4">
              <KpiStrip
                items={[
                  { label: t('Câu trả lời của trợ lý'), value: data.usage.answers, icon: MessageSquareText },
                  { label: t('Lượt gọi thành công'), value: n('DONE'), note: t('{n} lượt bị từ chối vì quyền, {n2} lượt lỗi', { n: n('DENIED'), n2: n('FAILED') }), icon: CircleCheck, tone: 'good' },
                  { label: t('Token đầu vào'), value: fmtNumber(data.usage.inputTokens, 0), icon: ArrowUpFromLine, tone: 'none' },
                  { label: t('Token đầu ra'), value: fmtNumber(data.usage.outputTokens, 0), icon: ArrowDownToLine, tone: 'none' },
                ]}
              />
              <Panel>
                <DataTable
                  rows={data.rows}
                  rowKey={(r) => r.id}
                  empty={t('Trợ lý chưa gọi công cụ nào trong khoảng này.')}
                  columns={[
                    { header: t('Thời điểm'), cell: (r) => <span className="num">{fmtDateTime(r.createdAt)}</span>, width: '140px' },
                    { header: t('Người dùng'), cell: (r) => r.employeeName ?? r.userEmail, primary: true },
                    {
                      header: t('Công cụ, quyền'),
                      wrap: true,
                      cell: (r) => (
                        <>
                          <span className="block" title={r.tool}>{AGT_TOOLS[r.tool] ?? r.tool}</span>
                          {r.functionName ? (
                            <span className="text-muted-foreground block text-xs">
                              {r.functionName}: {(r.kind === 'WRITE' ? t('Ghi') : t('Đọc')).toLowerCase()}{r.scope ? `, ${(SCOPES[r.scope] ?? r.scope).toLowerCase()}` : ''}
                            </span>
                          ) : null}
                        </>
                      ),
                    },
                    { header: t('Trạng thái'), cell: (r) => <StatusBadge tone={AGT_CALL_STATUSES[r.status]?.tone} label={AGT_CALL_STATUSES[r.status]?.label ?? r.status} /> },
                    { header: t('Kết quả'), cell: (r) => (r.resultRef ? <span className="font-mono">{r.resultRef}</span> : r.error ?? <Dash />), wrap: true },
                  ]}
                />
                <Pager page={page} size={50} total={data.total} onPage={setPage} />
              </Panel>
            </div>
          );
        }}
      </DataBlock>
    </>
  );
}
