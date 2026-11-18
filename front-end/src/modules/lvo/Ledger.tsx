import { useState } from 'react';
import { FilterSelect } from '@/components/data/form';
import { DataBlock, Dash } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { fmtDate, fmtNumber } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import { LEDGER_KINDS, toOptions } from '@/lib/labels';

interface LedgerRow {
  id: number;
  at: string;
  kind: string;
  delta: number;
  balanceAfter: number;
  reference: string | null;
  note: string | null;
}

// F03.2: lịch sử biến động quỹ phép, dùng chung cho nhân viên và HR. Không truyền employeeId là của chính mình.
export function Ledger({ employeeId, year }: { employeeId?: number; year: number }) {
  const [kind, setKind] = useState('');
  const query = useFetch<LedgerRow[]>('/lvo/ledger', { employeeId, year });
  return (
    <div className="space-y-3">
      <FilterSelect value={kind} onChange={setKind} options={toOptions(LEDGER_KINDS)} placeholder="Mọi biến động" className="w-48" />
      <DataBlock query={query}>
        {(rows) => (
          <DataTable
            rows={rows.filter((r) => !kind || r.kind === kind)}
            rowKey={(r) => r.id}
            empty="Chưa có biến động."
            columns={[
              { header: 'Ngày', cell: (r) => <span className="num">{fmtDate(r.at.slice(0, 10))}</span> },
              { header: 'Biến động', cell: (r) => LEDGER_KINDS[r.kind], primary: true },
              { header: 'Nội dung', cell: (r) => r.reference ?? r.note ?? <Dash /> },
              { header: 'Thay đổi', cell: (r) => <span className="num">{`${r.delta > 0 ? '+' : ''}${fmtNumber(r.delta, 1)}`}</span>, align: 'right' },
              // Trên điện thoại bảng thành danh sách, không còn tiêu đề cột nên cần chữ "còn".
              { header: 'Số dư sau', cell: (r) => <span className="num"><span className="sm:hidden">còn </span>{fmtNumber(r.balanceAfter, 1)}</span>, align: 'right' },
            ]}
          />
        )}
      </DataBlock>
    </div>
  );
}
