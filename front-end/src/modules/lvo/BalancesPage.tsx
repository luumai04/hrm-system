import { useState } from 'react';
import { FormDialog, type FormValues } from '@/components/data/form';
import { DataBlock, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtNumber, fold, seniorityText, todayText } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { Ledger } from './Ledger';

interface BalanceRow {
  balance: { employeeId: number; granted: number; carryValid: number; used: number; held: number; available: number; adjusted: number };
  code: string;
  fullName: string;
  joinDate: string;
  departmentName: string;
}

function Balances() {
  const { can } = useAuth();
  const year = Number(todayText().slice(0, 4));
  const [adjusting, setAdjusting] = useState<BalanceRow | null>(null);
  const [history, setHistory] = useState<BalanceRow | null>(null);
  const [q, setQ] = useState('');
  const query = useFetch<BalanceRow[]>('/lvo/balances', { year });
  const adjust = useAction((v: FormValues) => api.post('/lvo/balance/adjust', { ...v, employeeId: adjusting?.balance.employeeId, year }), { refresh: '/lvo', success: 'Đã điều chỉnh số dư.', onDone: () => setAdjusting(null) });
  return (
    <Panel title={`Số dư phép năm ${year}`} actions={<Input className="h-8 w-44 sm:w-60" placeholder="Tìm theo tên, mã" aria-label="Tìm nhân viên" value={q} onChange={(e) => setQ(e.target.value)} />}>
      <DataBlock query={query}>
        {(rows) => (
          <DataTable
            rows={rows.filter((r) => fold(`${r.code} ${r.fullName}`).includes(fold(q.trim())))}
            rowKey={(r) => r.balance.employeeId}
            empty="Chưa có số dư. Hệ thống tạo khi cấp phép đầu tháng."
            columns={[
              { header: 'Mã NV', cell: (r) => <span className="code">{r.code}</span>, width: '96px' },
              { header: 'Nhân viên', cell: (r) => r.fullName, primary: true },
              { header: 'Phòng ban', cell: (r) => r.departmentName },
              { header: 'Thâm niên', cell: (r) => seniorityText(r.joinDate) },
              { header: 'Được cấp', cell: (r) => fmtNumber(r.balance.granted, 1), align: 'right' },
              { header: 'Chuyển năm', cell: (r) => fmtNumber(r.balance.carryValid, 1), align: 'right' },
              { header: 'Điều chỉnh', cell: (r) => fmtNumber(r.balance.adjusted, 1), align: 'right' },
              { header: 'Đã dùng', cell: (r) => fmtNumber(r.balance.used, 1), align: 'right' },
              { header: 'Tạm giữ', cell: (r) => fmtNumber(r.balance.held, 1), align: 'right' },
              { header: 'Khả dụng', cell: (r) => <b>{fmtNumber(r.balance.available, 1)}</b>, align: 'right' },
            ]}
            actions={(r) => (
              <>
                <Button size="sm" variant="ghost" onClick={() => setHistory(r)}>Lịch sử</Button>
                {can('lvo.balance', 'update') ? <Button size="sm" variant="ghost" onClick={() => setAdjusting(r)}>Điều chỉnh</Button> : null}
              </>
            )}
          />
        )}
      </DataBlock>
      <Dialog open={Boolean(history)} onOpenChange={() => setHistory(null)}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Lịch sử quỹ phép: {history?.fullName}</DialogTitle>
            <DialogDescription>Năm {year}: cấp phép, chuyển năm, duyệt và hủy đơn, HR điều chỉnh.</DialogDescription>
          </DialogHeader>
          {history ? <Ledger employeeId={history.balance.employeeId} year={year} /> : null}
        </DialogContent>
      </Dialog>
      <FormDialog
        open={Boolean(adjusting)}
        onOpenChange={() => setAdjusting(null)}
        title={`Điều chỉnh số dư: ${adjusting?.fullName ?? ''}`}
        busy={adjust.isPending}
        fields={[
          { name: 'delta', label: 'Số ngày (+ hoặc -)', type: 'number', step: '0.5', required: true, help: 'Theo bước 0,5 ngày' },
          { name: 'reason', label: 'Lý do', type: 'textarea', required: true },
        ]}
        onSubmit={(v) => adjust.mutate(v)}
      />
    </Panel>
  );
}

export function BalancesPage() {
  return (
    <>
      <PageHeader title="Quỹ phép" note="Số dư phép năm của nhân viên. Chính sách cấp phép cấu hình ở mục Cấu hình chung." />
      <Balances />
    </>
  );
}

