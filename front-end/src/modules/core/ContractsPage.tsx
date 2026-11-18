import { AlertTriangle, CalendarClock, CircleCheck, MoreHorizontal, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ConfirmDialog, FilterSelect, FormDialog, toFormData, type Field, type FormValues } from '@/components/data/form';
import { DataBlock, Dash, KpiStrip, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable, type Column } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { api, fileUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate, fold, shiftDate, todayText } from '@/lib/format';
import { useAction, useEmployeeOptions, useFetch } from '@/lib/hooks';
import { CONTRACT_STATUSES, CONTRACT_TYPES, toOptions } from '@/lib/labels';

interface ContractRow {
  id: number;
  employeeId: number;
  employeeCode: string;
  fullName: string;
  departmentName: string;
  number: string;
  type: string;
  signedDate: string;
  startDate: string;
  endDate: string | null;
  terminatedDate: string | null;
  terminationReason: string | null;
  note: string | null;
  fileId: number | null;
  status: string;
  daysLeft: number | null;
}

// Việc cần xử lý lên đầu, trong cùng nhóm thì hợp đồng gần hết hạn trước.
const RANK: Record<string, number> = { EXPIRED: 0, EXPIRING: 1, UPCOMING: 2, ACTIVE: 3, ENDED: 4, TERMINATED: 5 };
const byUrgency = (a: ContractRow, b: ContractRow) => RANK[a.status] - RANK[b.status] || (a.endDate ?? '9999').localeCompare(b.endDate ?? '9999');

const periodOf = (r: ContractRow) => `${fmtDate(r.startDate)} đến ${r.endDate ? fmtDate(r.endDate) : 'không thời hạn'}`;

function remaining(r: ContractRow) {
  if (r.daysLeft === null || r.status === 'TERMINATED' || r.status === 'ENDED' || r.status === 'UPCOMING') return <Dash />;
  return r.daysLeft < 0 ? `Quá hạn ${-r.daysLeft} ngày` : `Còn ${r.daysLeft} ngày`;
}

const noteOf = (r: ContractRow) => (r.terminatedDate ? `Chấm dứt ${fmtDate(r.terminatedDate)}: ${r.terminationReason}` : r.note);

// Bảng và các hộp thoại dùng chung cho trang Hợp đồng và tab Hợp đồng trong hồ sơ.
// Chỉ HR có nút thao tác; nhân viên xem của mình thì bảng chỉ đọc.
function ContractTable({ rows, showEmployee, fixedEmployeeId, addSignal }: { rows: ContractRow[]; showEmployee: boolean; fixedEmployeeId?: number; addSignal: { adding: boolean; stop: () => void } }) {
  const { can } = useAuth();
  const manage = can('core.contract', 'update');
  const [editing, setEditing] = useState<Partial<ContractRow> | null>(null);
  const [ending, setEnding] = useState<ContractRow | null>(null);
  const [removing, setRemoving] = useState<ContractRow | null>(null);
  const people = useEmployeeOptions();
  const open = addSignal.adding || Boolean(editing);
  const initial: Partial<ContractRow> = editing ?? { employeeId: fixedEmployeeId, type: 'FIXED_TERM', signedDate: todayText(), startDate: todayText() };
  const editingId = editing?.id;

  const close = () => {
    setEditing(null);
    addSignal.stop();
  };
  const refresh = ['/contracts', '/employees'];
  const save = useAction(
    (v: FormValues) => {
      const form = toFormData({ employeeId: v.employeeId, number: v.number, type: v.type, signedDate: v.signedDate, startDate: v.startDate, endDate: v.type === 'INDEFINITE' ? '' : v.endDate, note: v.note, file: v.file });
      return editingId ? api.put(`/contracts/${editingId}`, form) : api.post('/contracts', form);
    },
    { refresh, success: 'Đã lưu hợp đồng.', onDone: close },
  );
  const terminate = useAction((v: FormValues) => api.post(`/contracts/${ending?.id}/terminate`, v), { refresh, success: 'Đã chấm dứt hợp đồng.', onDone: () => setEnding(null) });
  const remove = useAction(() => api.delete(`/contracts/${removing?.id}`), { refresh, success: 'Đã xóa hợp đồng.', onDone: () => setRemoving(null) });

  // Ký tiếp nối liền hợp đồng cũ; hợp đồng sau thử việc mặc định là xác định thời hạn.
  const renew = (r: ContractRow) =>
    setEditing({ employeeId: r.employeeId, fullName: r.fullName, type: r.type === 'PROBATION' ? 'FIXED_TERM' : r.type, signedDate: todayText(), startDate: r.endDate ? shiftDate(r.endDate, 1) : todayText() });

  const fields: Field[] = [
    { name: 'employeeId', label: 'Nhân viên', type: 'select', required: true, options: people, placeholder: 'Chọn nhân viên', when: () => !editingId && !editing?.employeeId && !fixedEmployeeId },
    { name: 'number', label: 'Số hợp đồng', required: true },
    { name: 'type', label: 'Loại hợp đồng', type: 'select', required: true, options: toOptions(CONTRACT_TYPES) },
    { name: 'signedDate', label: 'Ngày ký', type: 'date', required: true },
    { name: 'startDate', label: 'Ngày hiệu lực', type: 'date', required: true },
    { name: 'endDate', label: 'Ngày hết hạn', type: 'date', required: true, when: (v) => v.type !== 'INDEFINITE' },
    { name: 'note', label: 'Ghi chú', type: 'textarea', full: true, help: 'Nội bộ HR, nhân viên không thấy' },
    { name: 'file', label: 'File scan', type: 'file', accept: 'image/jpeg,image/png,application/pdf', full: true, help: editing?.fileId ? 'Chọn file mới sẽ thay file đang có. JPG, PNG, PDF, tối đa 10 MB.' : 'JPG, PNG, PDF, tối đa 10 MB.' },
  ];

  // Trang danh sách phải vừa màn hình để thấy ngay nút Ký tiếp, nên ghi chú chỉ hiện ở hồ sơ từng người.
  const columns: Column<ContractRow>[] = [
    ...(showEmployee
      ? [
          {
            header: 'Nhân viên',
            primary: true,
            cell: (r: ContractRow) => (
              <Link className="hover:text-primary" to={`/nhan-vien/${r.employeeId}`}>
                <span className="block">{r.fullName}</span>
                <span className="code text-muted-foreground block text-xs">{r.employeeCode}</span>
              </Link>
            ),
          },
        ]
      : []),
    {
      header: 'Hợp đồng',
      primary: !showEmployee,
      cell: (r) => (
        <>
          <span className="block">{CONTRACT_TYPES[r.type]}</span>
          <span className="code text-muted-foreground block text-xs">{r.number}</span>
        </>
      ),
    },
    { header: 'Thời hạn', cell: (r) => <span className="num">{periodOf(r)}</span> },
    { header: 'Còn lại', cell: (r) => <span className="num">{remaining(r)}</span> },
    { header: 'Trạng thái', cell: (r) => <StatusBadge {...CONTRACT_STATUSES[r.status]} /> },
    { header: 'File', cell: (r) => (r.fileId ? <a className="text-primary font-medium hover:underline" href={fileUrl(r.fileId)} target="_blank" rel="noreferrer">Xem</a> : <Dash />) },
    ...(showEmployee ? [] : [{ header: 'Ghi chú', wrap: true, hideOnMobile: true, cell: (r: ContractRow) => noteOf(r) ?? <Dash /> }]),
  ];

  const canEnd = (r: ContractRow) => !r.terminatedDate && (r.status === 'ACTIVE' || r.status === 'EXPIRING');

  return (
    <>
      <DataTable
        rows={rows}
        rowKey={(r) => r.id}
        columns={columns}
        empty={manage ? 'Chưa có hợp đồng phù hợp. Bấm Thêm hợp đồng để nhập.' : 'Chưa có hợp đồng nào.'}
        actions={
          manage
            ? (r) => (
                <>
                  {r.status === 'EXPIRING' || r.status === 'EXPIRED' ? <Button size="sm" variant="ghost" onClick={() => renew(r)}>Ký tiếp</Button> : null}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="icon" variant="ghost" className="size-8" aria-label={`Thao tác với hợp đồng ${r.number}`}><MoreHorizontal /></Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => setEditing(r)}>Sửa</DropdownMenuItem>
                      {canEnd(r) ? <DropdownMenuItem onSelect={() => setEnding(r)}>Chấm dứt trước hạn</DropdownMenuItem> : null}
                      <DropdownMenuItem onSelect={() => setRemoving(r)}>Xóa</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </>
              )
            : undefined
        }
      />
      <FormDialog
        open={open}
        onOpenChange={close}
        title={editingId ? 'Sửa hợp đồng' : editing ? `Ký tiếp hợp đồng: ${editing.fullName}` : 'Thêm hợp đồng'}
        wide
        busy={save.isPending}
        initial={initial as FormValues}
        fields={fields}
        onSubmit={(v) => save.mutate({ ...v, employeeId: v.employeeId ?? initial.employeeId })}
      />
      <FormDialog
        open={Boolean(ending)}
        onOpenChange={() => setEnding(null)}
        title={`Chấm dứt hợp đồng ${ending?.number ?? ''}`}
        submitLabel="Chấm dứt"
        busy={terminate.isPending}
        initial={{ date: todayText() }}
        fields={[
          { name: 'date', label: 'Ngày chấm dứt', type: 'date', required: true },
          { name: 'reason', label: 'Lý do', type: 'textarea', required: true },
        ]}
        onSubmit={(v) => terminate.mutate(v)}
      />
      <ConfirmDialog open={Boolean(removing)} onOpenChange={() => setRemoving(null)} title="Xóa hợp đồng" description={`Xóa hợp đồng ${removing?.number ?? ''} và file đính kèm. Chỉ dùng khi nhập nhầm, hợp đồng kết thúc sớm thì chọn Chấm dứt trước hạn.`} confirmLabel="Xóa" busy={remove.isPending} onConfirm={() => remove.mutate()} />
    </>
  );
}

// Trang của HR: nhìn vào là biết hợp đồng nào cần xử lý.
export function ContractsPage() {
  const { can } = useAuth();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [adding, setAdding] = useState(false);
  const query = useFetch<ContractRow[]>('/contracts');
  const statusOptions = Object.entries(CONTRACT_STATUSES).map(([value, s]) => ({ value, label: s.label }));
  return (
    <>
      <PageHeader title="Hợp đồng" note="Việc cần xử lý hiện trước: hợp đồng đã hết hạn, sắp hết hạn." actions={can('core.contract', 'create') ? <Button onClick={() => setAdding(true)}><Plus />Thêm hợp đồng</Button> : null} />
      <DataBlock query={query} rows={8}>
        {(all) => {
          const count = (...codes: string[]) => all.filter((r) => codes.includes(r.status)).length;
          const needle = fold(q.trim());
          const rows = all.filter((r) => (!status || r.status === status) && fold(`${r.employeeCode} ${r.fullName} ${r.number}`).includes(needle)).sort(byUrgency);
          return (
            <div className="space-y-4">
              <KpiStrip
                items={[
                  { label: 'Đang hiệu lực', value: count('ACTIVE', 'EXPIRING'), icon: CircleCheck, tone: 'good' },
                  { label: 'Sắp hết hạn', value: count('EXPIRING'), icon: CalendarClock, tone: 'warn' },
                  { label: 'Đã hết hạn', note: 'chưa ký mới', value: count('EXPIRED'), icon: AlertTriangle, tone: 'bad' },
                ]}
              />
              <Panel
                title="Danh sách hợp đồng"
                actions={
                  <span className="flex flex-wrap justify-end gap-2">
                    <FilterSelect value={status} onChange={setStatus} options={statusOptions} placeholder="Mọi trạng thái" />
                    <Input className="h-8 w-full sm:w-72" placeholder="Tìm theo tên, mã, số hợp đồng" aria-label="Tìm hợp đồng" value={q} onChange={(e) => setQ(e.target.value)} />
                  </span>
                }
              >
                <ContractTable rows={rows} showEmployee addSignal={{ adding, stop: () => setAdding(false) }} />
              </Panel>
            </div>
          );
        }}
      </DataBlock>
    </>
  );
}

// Tab Hợp đồng trong hồ sơ: HR quản lý tại chỗ, nhân viên xem của mình.
export function EmployeeContracts({ employeeId }: { employeeId: number }) {
  const { can } = useAuth();
  const [adding, setAdding] = useState(false);
  const query = useFetch<ContractRow[]>(`/employees/${employeeId}/contracts`);
  return (
    <Panel title="Hợp đồng lao động" actions={can('core.contract', 'create') ? <Button size="sm" onClick={() => setAdding(true)}><Plus />Thêm hợp đồng</Button> : null}>
      <DataBlock query={query}>
        {(rows) => <ContractTable rows={[...rows].sort(byUrgency)} showEmployee={false} fixedEmployeeId={employeeId} addSignal={{ adding, stop: () => setAdding(false) }} />}
      </DataBlock>
    </Panel>
  );
}
