import { AlertTriangle, CalendarClock, CircleCheck, MoreHorizontal, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { t } from '@i18n';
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
  limitReason?: string | null;
  fileId: number | null;
  status: string;
  daysLeft: number | null;
}

// Việc cần xử lý lên đầu, trong cùng nhóm thì hợp đồng gần hết hạn trước.
const RANK: Record<string, number> = { EXPIRED: 0, EXPIRING: 1, UPCOMING: 2, ACTIVE: 3, ENDED: 4, TERMINATED: 5 };
const byUrgency = (a: ContractRow, b: ContractRow) => RANK[a.status] - RANK[b.status] || (a.endDate ?? '9999').localeCompare(b.endDate ?? '9999');

const periodOf = (r: ContractRow) => t('{startDate} đến {endDate}', { startDate: fmtDate(r.startDate), endDate: r.endDate ? fmtDate(r.endDate) : t('không thời hạn') });

function remaining(r: ContractRow) {
  if (r.daysLeft === null || r.status === 'TERMINATED' || r.status === 'ENDED' || r.status === 'UPCOMING') return <Dash />;
  return r.daysLeft < 0 ? t('Quá hạn {x} ngày', { x: -r.daysLeft }) : t('Còn {daysLeft} ngày', { daysLeft: r.daysLeft });
}

const noteOf = (r: ContractRow) => (r.terminatedDate ? t('Chấm dứt {terminatedDate}: {terminationReason}', { terminatedDate: fmtDate(r.terminatedDate), terminationReason: r.terminationReason }) : [r.limitReason && t('Vượt giới hạn: {reason}', { reason: r.limitReason }), r.note].filter(Boolean).join('. ') || null);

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

  // Hợp đồng vượt giới hạn của luật: server báo thì hiện ô lý do ngay trên form.
  const [warning, setWarning] = useState<string | null>(null);
  const close = () => {
    setWarning(null);
    setEditing(null);
    addSignal.stop();
  };
  const refresh = ['/contracts', '/employees'];
  const save = useAction(
    (v: FormValues) => {
      const form = toFormData({ employeeId: v.employeeId, number: v.number, type: v.type, signedDate: v.signedDate, startDate: v.startDate, endDate: v.type === 'INDEFINITE' ? '' : v.endDate, note: v.note, limitReason: v.limitReason, file: v.file });
      return editingId ? api.put(`/contracts/${editingId}`, form) : api.post('/contracts', form);
    },
    {
      refresh,
      success: t('Đã lưu hợp đồng.'),
      onDone: close,
      onError: (error) => {
        if (error.code !== 'CONTRACT_LIMIT') return false;
        setWarning(error.message);
        return true;
      },
    },
  );
  const terminate = useAction((v: FormValues) => api.post(`/contracts/${ending?.id}/terminate`, v), { refresh, success: t('Đã chấm dứt hợp đồng.'), onDone: () => setEnding(null) });
  const remove = useAction(() => api.delete(`/contracts/${removing?.id}`), { refresh, success: t('Đã xóa hợp đồng.'), onDone: () => setRemoving(null) });

  // Ký tiếp nối liền hợp đồng cũ; hợp đồng sau thử việc mặc định là xác định thời hạn.
  const renew = (r: ContractRow) =>
    setEditing({ employeeId: r.employeeId, fullName: r.fullName, type: r.type === 'PROBATION' ? 'FIXED_TERM' : r.type, signedDate: todayText(), startDate: r.endDate ? shiftDate(r.endDate, 1) : todayText() });

  const fields: Field[] = [
    { name: 'employeeId', label: t('Nhân viên'), type: 'select', required: true, options: people, placeholder: t('Chọn nhân viên'), when: () => !editingId && !editing?.employeeId && !fixedEmployeeId },
    { name: 'number', label: t('Số hợp đồng'), required: true },
    { name: 'type', label: t('Loại hợp đồng'), type: 'select', required: true, options: toOptions(CONTRACT_TYPES) },
    { name: 'signedDate', label: t('Ngày ký'), type: 'date', required: true },
    { name: 'startDate', label: t('Ngày hiệu lực'), type: 'date', required: true },
    { name: 'endDate', label: t('Ngày hết hạn'), type: 'date', required: true, when: (v) => v.type !== 'INDEFINITE' },
    { name: 'note', label: t('Ghi chú'), type: 'textarea', full: true, help: t('Nội bộ HR, nhân viên không thấy') },
    { name: 'limitReason', label: t('Lý do vượt giới hạn'), type: 'textarea', full: true, required: true, when: () => Boolean(warning ?? editing?.limitReason) },
    { name: 'file', label: t('Bản scan hợp đồng'), type: 'file', accept: 'image/jpeg,image/png,application/pdf', full: true, help: editing?.fileId ? t('Chọn tệp mới sẽ thay tệp đang có. JPG, PNG, PDF, tối đa 10 MB.') : t('JPG, PNG, PDF, tối đa 10 MB.') },
  ];

  // Trang danh sách phải vừa màn hình để thấy ngay nút Ký tiếp, nên ghi chú chỉ hiện ở hồ sơ từng người.
  const columns: Column<ContractRow>[] = [
    ...(showEmployee
      ? [
          {
            header: t('Nhân viên'),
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
      header: t('Hợp đồng'),
      primary: !showEmployee,
      cell: (r) => (
        <>
          <span className="block">{CONTRACT_TYPES[r.type]}</span>
          <span className="code text-muted-foreground block text-xs">{r.number}</span>
        </>
      ),
    },
    { header: t('Thời hạn'), cell: (r) => <span className="num">{periodOf(r)}</span> },
    { header: t('Còn lại'), cell: (r) => <span className="num">{remaining(r)}</span> },
    { header: t('Trạng thái'), cell: (r) => <StatusBadge {...CONTRACT_STATUSES[r.status]} /> },
    { header: t('Tệp'), cell: (r) => (r.fileId ? <a className="text-primary font-medium hover:underline" href={fileUrl(r.fileId)} target="_blank" rel="noreferrer">{t('Xem')}</a> : <Dash />) },
    ...(showEmployee ? [] : [{ header: t('Ghi chú'), wrap: true, hideOnMobile: true, cell: (r: ContractRow) => noteOf(r) ?? <Dash /> }]),
  ];

  const canEnd = (r: ContractRow) => !r.terminatedDate && (r.status === 'ACTIVE' || r.status === 'EXPIRING');

  return (
    <>
      <DataTable
        rows={rows}
        rowKey={(r) => r.id}
        pageSize={20}
        columns={columns}
        empty={manage ? t('Chưa có hợp đồng phù hợp.') : t('Chưa có hợp đồng nào.')}
        actions={
          manage
            ? (r) => (
                <>
                  {r.status === 'EXPIRING' || r.status === 'EXPIRED' ? <Button size="sm" variant="ghost" onClick={() => renew(r)}>{t('Ký tiếp')}</Button> : null}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="icon" variant="ghost" className="size-8" aria-label={t('Thao tác với hợp đồng {number}', { number: r.number })}><MoreHorizontal /></Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => setEditing(r)}>{t('Sửa')}</DropdownMenuItem>
                      {canEnd(r) ? <DropdownMenuItem onSelect={() => setEnding(r)}>{t('Chấm dứt trước hạn')}</DropdownMenuItem> : null}
                      <DropdownMenuItem onSelect={() => setRemoving(r)}>{t('Xóa')}</DropdownMenuItem>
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
        title={editingId ? t('Sửa hợp đồng') : editing ? t('Ký tiếp hợp đồng: {fullName}', { fullName: editing.fullName }) : t('Thêm hợp đồng')}
        wide
        busy={save.isPending}
        initial={initial as FormValues}
        fields={fields}
        onSubmit={(v) => save.mutate({ ...v, employeeId: v.employeeId ?? initial.employeeId })}
      >
        {warning ? <p role="alert" className="tone-warn rounded-lg px-3 py-2 text-sm">{warning}</p> : null}
      </FormDialog>
      <FormDialog
        open={Boolean(ending)}
        onOpenChange={() => setEnding(null)}
        title={t('Chấm dứt hợp đồng {number}', { number: ending?.number ?? '' })}
        submitLabel={t('Chấm dứt')}
        busy={terminate.isPending}
        initial={{ date: todayText() }}
        fields={[
          { name: 'date', label: t('Ngày chấm dứt'), type: 'date', required: true },
          { name: 'reason', label: t('Lý do'), type: 'textarea', required: true },
        ]}
        onSubmit={(v) => terminate.mutate(v)}
      />
      <ConfirmDialog danger open={Boolean(removing)} onOpenChange={() => setRemoving(null)} title={t('Xóa hợp đồng')} description={t('Xóa hợp đồng {number} và tệp đính kèm. Chỉ dùng khi nhập nhầm, hợp đồng kết thúc sớm thì chọn Chấm dứt trước hạn.', { number: removing?.number ?? '' })} confirmLabel={t('Xóa')} busy={remove.isPending} onConfirm={() => remove.mutate()} />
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
      <PageHeader title={t('Hợp đồng@@menu')} actions={can('core.contract', 'create') ? <Button onClick={() => setAdding(true)}><Plus />{t('Thêm hợp đồng')}</Button> : null} />
      <DataBlock query={query} rows={8}>
        {(all) => {
          const count = (...codes: string[]) => all.filter((r) => codes.includes(r.status)).length;
          // Hợp đồng sắp hết hạn vẫn đang hiệu lực.
          const inStatus = (r: ContractRow) => !status || r.status === status || (status === 'ACTIVE' && r.status === 'EXPIRING');
          const filterBy = (value: string) => ({ active: status === value, onClick: () => setStatus(status === value ? '' : value) });
          const needle = fold(q.trim());
          const rows = all.filter((r) => inStatus(r) && fold(`${r.employeeCode} ${r.fullName} ${r.number}`).includes(needle)).sort(byUrgency);
          return (
            <div className="space-y-4">
              <KpiStrip
                items={[
                  { label: t('Đang hiệu lực'), value: count('ACTIVE', 'EXPIRING'), icon: CircleCheck, tone: 'good', ...filterBy('ACTIVE') },
                  { label: t('Sắp hết hạn'), value: count('EXPIRING'), icon: CalendarClock, tone: 'warn', ...filterBy('EXPIRING') },
                  { label: t('Đã hết hạn'), note: t('chưa ký mới'), value: count('EXPIRED'), icon: AlertTriangle, tone: 'bad', ...filterBy('EXPIRED') },
                ]}
              />
              <Panel
                title={t('Danh sách hợp đồng')}
                actions={
                  <span className="flex flex-wrap justify-end gap-2">
                    <FilterSelect value={status} onChange={setStatus} options={statusOptions} placeholder={t('Mọi trạng thái')} />
                    <Input className="h-8 w-full sm:w-72" placeholder={t('Tìm theo tên, mã, số hợp đồng')} aria-label={t('Tìm hợp đồng')} value={q} onChange={(e) => setQ(e.target.value)} />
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
    <Panel title={t('Hợp đồng lao động')} actions={can('core.contract', 'create') ? <Button size="sm" onClick={() => setAdding(true)}><Plus />{t('Thêm hợp đồng')}</Button> : null}>
      <DataBlock query={query}>
        {(rows) => <ContractTable rows={[...rows].sort(byUrgency)} showEmployee={false} fixedEmployeeId={employeeId} addSignal={{ adding, stop: () => setAdding(false) }} />}
      </DataBlock>
    </Panel>
  );
}
