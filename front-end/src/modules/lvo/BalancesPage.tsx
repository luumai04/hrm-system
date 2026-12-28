import { useState } from 'react';
import { t } from '@i18n';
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
  const adjust = useAction((v: FormValues) => api.post('/lvo/balance/adjust', { ...v, employeeId: adjusting?.balance.employeeId, year }), { refresh: '/lvo', success: t('Đã điều chỉnh số dư.'), onDone: () => setAdjusting(null) });
  return (
    <Panel title={t('Số dư phép năm {year}', { year })} actions={<Input className="h-8 w-44 sm:w-60" placeholder={t('Tìm theo tên, mã')} aria-label={t('Tìm nhân viên')} value={q} onChange={(e) => setQ(e.target.value)} />}>
      <DataBlock query={query}>
        {(rows) => (
          <DataTable
            rows={rows.filter((r) => fold(`${r.code} ${r.fullName}`).includes(fold(q.trim())))}
            rowKey={(r) => r.balance.employeeId}
            empty={t('Chưa có số dư. Hệ thống tạo khi cấp phép đầu tháng.')}
            columns={[
              { header: t('Mã NV'), cell: (r) => <span className="code">{r.code}</span>, width: '96px' },
              { header: t('Nhân viên'), cell: (r) => r.fullName, primary: true },
              { header: t('Phòng ban'), cell: (r) => r.departmentName },
              { header: t('Thâm niên'), cell: (r) => seniorityText(r.joinDate) },
              { header: t('Được cấp'), cell: (r) => fmtNumber(r.balance.granted, 1), align: 'right' },
              { header: t('Phép năm trước chuyển sang'), cell: (r) => fmtNumber(r.balance.carryValid, 1), align: 'right' },
              { header: t('Điều chỉnh'), cell: (r) => fmtNumber(r.balance.adjusted, 1), align: 'right' },
              { header: t('Đã dùng'), cell: (r) => fmtNumber(r.balance.used, 1), align: 'right' },
              { header: t('Chờ duyệt'), cell: (r) => fmtNumber(r.balance.held, 1), align: 'right' },
              { header: t('Còn lại'), cell: (r) => <b>{fmtNumber(r.balance.available, 1)}</b>, align: 'right' },
            ]}
            actions={(r) => (
              <>
                <Button size="sm" variant="ghost" onClick={() => setHistory(r)}>{t('Lịch sử')}</Button>
                {can('lvo.balance', 'update') ? <Button size="sm" variant="ghost" onClick={() => setAdjusting(r)}>{t('Điều chỉnh')}</Button> : null}
              </>
            )}
          />
        )}
      </DataBlock>
      <Dialog open={Boolean(history)} onOpenChange={() => setHistory(null)}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('Lịch sử quỹ phép: {fullName}', { fullName: history?.fullName })}</DialogTitle>
            <DialogDescription>{t('Năm {year}: cấp phép, chuyển phép năm trước, duyệt và hủy đơn, HR điều chỉnh.', { year })}</DialogDescription>
          </DialogHeader>
          {history ? <Ledger employeeId={history.balance.employeeId} year={year} /> : null}
        </DialogContent>
      </Dialog>
      <FormDialog
        open={Boolean(adjusting)}
        onOpenChange={() => setAdjusting(null)}
        title={t('Điều chỉnh số dư: {fullName}', { fullName: adjusting?.fullName ?? '' })}
        busy={adjust.isPending}
        fields={[
          { name: 'delta', label: t('Số ngày (+ hoặc -)'), type: 'number', step: '0.5', required: true, help: t('Theo bước 0,5 ngày') },
          { name: 'reason', label: t('Lý do'), type: 'textarea', required: true },
        ]}
        onSubmit={(v) => adjust.mutate(v)}
      />
    </Panel>
  );
}

export function BalancesPage() {
  return (
    <>
      <PageHeader title={t('Quỹ phép')} />
      <Balances />
    </>
  );
}

