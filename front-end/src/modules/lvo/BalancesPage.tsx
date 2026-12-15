import { Plus } from 'lucide-react';
import { useState } from 'react';
import { FormDialog, type FormValues, type Option } from '@/components/data/form';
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

interface LeaveType {
  id: number;
  code: string;
  name: string;
  paid: boolean;
  deductAnnual: boolean;
  countsAsWork: boolean;
  allowHalfDay: boolean;
  noticeDays: number;
  backdateDays: number;
  maxDays: number | null;
  requireAttachment: boolean;
  description: string | null;
  status: string;
  isSystem: boolean;
  workflowId: number | null;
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

// Loại nghỉ thuộc nhóm Đơn vắng mặt; mỗi loại chọn quy trình duyệt, bỏ trống là dùng quy trình mặc định của đơn nghỉ.
export function LeaveTypes({ workflows, defaultWorkflow }: { workflows: Option[]; defaultWorkflow: string }) {
  const [editing, setEditing] = useState<Partial<LeaveType> | null>(null);
  const query = useFetch<LeaveType[]>('/lvo/types');
  const close = () => setEditing(null);
  const save = useAction((v: FormValues) => (editing?.id ? api.put(`/lvo/types/${editing.id}`, v) : api.post('/lvo/types', v)), { refresh: '/lvo/types', success: 'Đã lưu loại nghỉ.', onDone: close });
  const toggle = useAction((r: LeaveType) => api.post(`/lvo/types/${r.id}/status`, { status: r.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' }), { refresh: '/lvo/types' });
  return (
    <Panel title="Loại nghỉ" actions={<Button size="sm" onClick={() => setEditing({ paid: true, deductAnnual: false, allowHalfDay: true, noticeDays: 1, backdateDays: 0 })}><Plus />Thêm loại nghỉ</Button>}>
      <DataBlock query={query}>
        {(rows) => (
          <DataTable
            rows={rows}
            rowKey={(r) => r.id}
            columns={[
              { header: 'Mã', cell: (r) => <span className="code">{r.code}</span>, width: '64px' },
              { header: 'Tên', cell: (r) => r.name, primary: true },
              { header: 'Có lương', cell: (r) => (r.paid ? 'Có' : 'Không') },
              { header: 'Trừ phép năm', cell: (r) => (r.deductAnnual ? 'Có' : 'Không') },
              { header: 'Tính là đi làm', cell: (r) => (r.countsAsWork ? 'Có' : 'Không') },
              { header: 'Báo trước', cell: (r) => `${r.noticeDays} ngày`, align: 'right' },
              { header: 'Quy trình duyệt', cell: (r) => workflows.find((w) => w.value === String(r.workflowId))?.label ?? defaultWorkflow, hideOnMobile: true },
              { header: 'Trạng thái', cell: (r) => <StatusBadge code={r.status} label={r.status === 'ACTIVE' ? 'Hoạt động' : undefined} /> },
            ]}
            actions={(r) => (
              <>
                <Button size="sm" variant="ghost" onClick={() => setEditing(r)}>Sửa</Button>
                <Button size="sm" variant="ghost" onClick={() => toggle.mutate(r)}>{r.status === 'ACTIVE' ? 'Ngừng' : 'Kích hoạt'}</Button>
              </>
            )}
          />
        )}
      </DataBlock>
      <FormDialog
        open={Boolean(editing)}
        onOpenChange={close}
        title={editing?.id ? 'Sửa loại nghỉ' : 'Thêm loại nghỉ'}
        wide
        busy={save.isPending}
        initial={{ ...editing, workflowId: editing?.workflowId ? String(editing.workflowId) : undefined } as FormValues}
        fields={[
          { name: 'code', label: 'Mã ký hiệu', required: true, help: 'Hiển thị trên bảng công' },
          { name: 'name', label: 'Tên loại nghỉ', required: true },
          { name: 'workflowId', label: 'Quy trình duyệt', type: 'select', options: workflows, placeholder: defaultWorkflow, help: 'Bỏ trống là dùng quy trình mặc định của đơn nghỉ' },
          { name: 'countsAsWork', label: 'Tính là đi làm', type: 'bool', help: 'WFH, đào tạo, hội nghị: đủ công như ngày đi làm, không cần chấm công, không trừ phép' },
          { name: 'paid', label: 'Có lương', type: 'bool', when: (v) => !v.countsAsWork },
          { name: 'deductAnnual', label: 'Trừ phép năm', type: 'bool', when: (v) => Boolean(v.paid) && !v.countsAsWork },
          { name: 'allowHalfDay', label: 'Cho phép nửa ngày', type: 'bool' },
          { name: 'requireAttachment', label: 'Bắt buộc đính kèm', type: 'bool' },
          { name: 'noticeDays', label: 'Báo trước tối thiểu (ngày)', type: 'number' },
          { name: 'backdateDays', label: 'Đăng ký ngày đã qua (ngày)', type: 'number', help: '0 là không cho' },
          { name: 'maxDays', label: 'Số ngày tối đa mỗi đơn', type: 'number', step: '0.5', help: 'Bỏ trống là không giới hạn' },
          { name: 'description', label: 'Mô tả', type: 'textarea', full: true },
        ]}
        onSubmit={(v) => {
          const work = Boolean(v.countsAsWork);
          const paid = work || Boolean(v.paid);
          save.mutate({ ...v, countsAsWork: work, paid, deductAnnual: paid && !work ? Boolean(v.deductAnnual) : false, maxDays: v.maxDays === '' ? null : v.maxDays, workflowId: v.workflowId ? Number(v.workflowId) : null });
        }}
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

