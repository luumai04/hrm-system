import { FileSpreadsheet, LayoutGrid, List, Network, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FilterSelect, FormDialog, type Field, type FormValues } from '@/components/data/form';
import { DataBlock, Dash, EmptyBlock, PageHeader, Panel, PersonAvatar, StatusBadge, ViewSwitch } from '@/components/data/page';
import { DataTable, Pager, type Column } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate, fmtDateTime, seniorityText } from '@/lib/format';
import { useAction, useEmployeeOptions, useFetch, useOptions } from '@/lib/hooks';
import { EDUCATION_LEVELS, EMPLOYEE_TYPES, GENDERS, MARITAL_STATUSES, STATUS, toOptions, WORK_PLACES, WORK_TYPES } from '@/lib/labels';
import { DepartmentTree } from './DepartmentTree';
import { EmployeeImport } from './EmployeeImport';
import { OrgChart } from './OrgChart';
import type { DepartmentNode } from './OrgPage';
import type { ProfileRequest } from './ProfileRequests';
import { EmployeeStatus } from './EmployeeStatus';

// Trường ngoài "thông tin cơ bản" chỉ có khi API trả đầy đủ (CORE mục 2.3).
export interface EmployeeRow {
  id: number;
  code: string;
  fullName: string;
  workEmail: string;
  departmentId: number;
  departmentName: string;
  positionName: string;
  managerName?: string | null;
  status: string;
  avatarFileId?: number | null;
  joinDate?: string;
  resignDate?: string | null;
  employeeType?: string;
  workType?: string;
}

const STATUS_OPTIONS = ['ACTIVE', 'ON_LEAVE', 'RESIGNED'].map((value) => ({ value, label: STATUS[value as 'ACTIVE'].label }));
const PAGE_SIZE = 20;

const VIEWS = [
  { value: 'list', label: 'Danh sách', icon: List },
  { value: 'cards', label: 'Thẻ', icon: LayoutGrid },
  { value: 'chart', label: 'Sơ đồ tổ chức', icon: Network },
];

type Opt = { value: string; label: string }[];

export function employeeFields(departments: Opt, positions: Opt, managers: Opt): Field[] {
  const job = 'Công việc';
  const personal = 'Cá nhân';
  const contact = 'Liên hệ';
  const education = 'Học vấn';
  return [
    { name: 'fullName', label: 'Họ và tên', required: true, full: true, section: job },
    { name: 'workEmail', label: 'Email công ty', type: 'email', required: true, help: 'Dùng làm tên đăng nhập', section: job },
    { name: 'joinDate', label: 'Ngày vào làm', type: 'date', required: true, section: job },
    { name: 'employeeType', label: 'Loại nhân viên', type: 'select', required: true, options: toOptions(EMPLOYEE_TYPES), section: job },
    { name: 'officialDate', label: 'Ngày chính thức', type: 'date', section: job },
    { name: 'workType', label: 'Loại hình làm việc', type: 'select', required: true, options: toOptions(WORK_TYPES), section: job },
    { name: 'workMode', label: 'Hình thức làm việc', type: 'select', required: true, options: toOptions(WORK_PLACES), help: 'Từ xa chấm Online mọi ngày; Hybrid theo cài đặt Nhân viên Hybrid làm từ xa trong Tham số chấm công', section: job },
    { name: 'departmentId', label: 'Phòng ban', type: 'select', required: true, options: departments, section: job },
    { name: 'positionId', label: 'Chức danh', type: 'select', required: true, options: positions, section: job },
    { name: 'managerId', label: 'Quản lý trực tiếp', type: 'select', options: managers, help: 'Bỏ trống để lấy Trưởng phòng', section: job },
    { name: 'gender', label: 'Giới tính', type: 'select', required: true, options: toOptions(GENDERS), section: personal },
    { name: 'birthDate', label: 'Ngày sinh', type: 'date', required: true, section: personal },
    { name: 'birthPlace', label: 'Nơi sinh', section: personal },
    { name: 'hometown', label: 'Quê quán', section: personal },
    { name: 'nationality', label: 'Quốc tịch', section: personal },
    { name: 'ethnicity', label: 'Dân tộc', section: personal },
    { name: 'maritalStatus', label: 'Tình trạng hôn nhân', type: 'select', options: toOptions(MARITAL_STATUSES), section: personal },
    { name: 'nationalId', label: 'Số CCCD', help: '12 chữ số', section: personal },
    { name: 'nationalIdDate', label: 'Ngày cấp CCCD', type: 'date', section: personal },
    { name: 'nationalIdPlace', label: 'Nơi cấp CCCD', section: personal },
    { name: 'phone', label: 'Số điện thoại', required: true, help: '10 chữ số, bắt đầu bằng 0', section: contact },
    { name: 'personalEmail', label: 'Email cá nhân', type: 'email', section: contact },
    { name: 'address', label: 'Địa chỉ hiện tại', full: true, section: contact },
    { name: 'permanentAddress', label: 'Địa chỉ thường trú', full: true, section: contact },
    { name: 'emergencyName', label: 'Người liên hệ khẩn cấp', section: contact },
    { name: 'emergencyRelation', label: 'Quan hệ', placeholder: 'Bố, mẹ, vợ, chồng...', section: contact },
    { name: 'emergencyPhone', label: 'SĐT liên hệ khẩn cấp', section: contact },
    { name: 'educationLevel', label: 'Trình độ', type: 'select', options: toOptions(EDUCATION_LEVELS), section: education },
    { name: 'major', label: 'Chuyên ngành', section: education },
    { name: 'school', label: 'Trường', full: true, section: education },
  ];
}

function EmployeeCards({ rows, onOpen }: { rows: EmployeeRow[]; onOpen: (row: EmployeeRow) => void }) {
  if (!rows.length) return <EmptyBlock>Không có nhân viên phù hợp.</EmptyBlock>;
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {rows.map((r) => (
        <li key={r.id}>
          <button type="button" onClick={() => onOpen(r)} className="bg-card hover:border-primary/40 flex w-full items-start gap-3 rounded-xl border p-3 shadow-xs transition-[border-color,box-shadow] duration-150 hover:shadow-md text-left">
            <PersonAvatar name={r.fullName} fileId={r.avatarFileId} className="size-12" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{r.fullName}</span>
              <span className="text-muted-foreground block truncate text-xs">{r.positionName}, {r.departmentName}</span>
              <span className="text-muted-foreground block truncate text-xs">{r.workEmail}</span>
              <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span className="code text-muted-foreground text-xs">{r.code}</span>
                <EmployeeStatus status={r.status} joinDate={r.joinDate} />
                {r.employeeType ? <StatusBadge label={EMPLOYEE_TYPES[r.employeeType]} tone={r.employeeType === 'OFFICIAL' ? 'good' : 'warn'} /> : null}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

// CORE-05: HR thấy ngay ai đang chờ duyệt cập nhật hồ sơ; bấm để mở hồ sơ, xem file minh chứng và duyệt.
function PendingProfileRequests({ onOpen }: { onOpen: (employeeId: number) => void }) {
  const { me } = useAuth();
  const query = useFetch<ProfileRequest[]>('/profile-requests', { status: 'PENDING' });
  const rows = (query.data ?? []).filter((r) => r.employeeId !== me?.employeeId);
  if (!rows.length) return null;
  return (
    <Panel title={`Đề nghị cập nhật hồ sơ chờ duyệt (${rows.length})`} className="mb-4">
      <ul className="divide-rule divide-y">
        {rows.map((r) => (
          <li key={r.id}>
            <button type="button" onClick={() => onOpen(r.employeeId)} className="hover:bg-muted/60 -mx-2 flex w-[calc(100%+1rem)] flex-wrap items-center gap-x-3 gap-y-0.5 rounded-md px-2 py-2 text-left">
              <span className="font-medium">{r.employeeName}</span>
              <span className="code text-muted-foreground text-xs">{r.employeeCode}</span>
              <span className="text-muted-foreground min-w-0 flex-1 truncate">{r.changes.map((c) => c.label).join(', ')}</span>
              <span className="num text-muted-foreground text-xs">{fmtDateTime(r.createdAt)}</span>
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function EmployeesPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const incomplete = useFetch<{ id: number }[]>(can('core.employee', 'create') ? '/home/incomplete-profiles' : null);
  const [params, setParams] = useSearchParams();
  // Nút Thêm nhân viên ở Tổng quan mở thẳng form (?tao=1).
  const [creating, setCreating] = useState(params.get('tao') === '1');
  const [importing, setImporting] = useState(false);
  const [bulk, setBulk] = useState(false);
  const get = (key: string) => params.get(key) ?? '';
  // Đổi bộ lọc thì về trang 1; trạng thái nằm trên URL để mở hồ sơ rồi quay lại vẫn giữ.
  const set = (patch: Record<string, string>) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries({ page: '', ...patch })) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      return next;
    }, { replace: true });
  const view = VIEWS.some((v) => v.value === get('view')) ? get('view') : 'list';
  const page = Number(get('page')) || 1;
  const departmentId = get('departmentId');

  const tree = useFetch<DepartmentNode[]>('/org/tree');
  const departments = useOptions('/departments', { status: 'ACTIVE' });
  const positions = useOptions('/positions', { status: 'ACTIVE' });
  const managers = useEmployeeOptions();
  // Sơ đồ chỉ cần nhân viên của phòng đang xem, ở gốc công ty thì không tải.
  const query = useFetch<{ rows: EmployeeRow[]; total: number }>(view === 'chart' && !departmentId ? null : '/employees', {
    q: get('q'),
    departmentId,
    status: get('status'),
    employeeType: get('employeeType'),
    workType: get('workType'),
    page,
  });
  const create = useAction((values: FormValues) => api.post<EmployeeRow>('/employees', values), {
    refresh: ['/employees', '/org'],
    success: 'Đã thêm nhân viên.',
    onDone: (row: EmployeeRow) => navigate(`/nhan-vien/${row.id}`),
  });
  const bulkManager = useAction((v: FormValues) => api.post('/employees/bulk-manager', { ...v, employeeIds: (v.employeeIds as string[]).map(Number) }), {
    refresh: '/employees',
    success: 'Đã gán quản lý trực tiếp.',
    onDone: () => setBulk(false),
  });
  const open = (row: EmployeeRow) => navigate(`/nhan-vien/${row.id}`);

  const columns: Column<EmployeeRow>[] = [
    {
      header: 'Nhân viên',
      primary: true,
      cell: (r) => (
        <span className="flex items-center gap-2.5">
          <PersonAvatar name={r.fullName} fileId={r.avatarFileId} className="hidden size-8 text-xs sm:flex" />
          <span className="leading-tight">
            <span className="block font-medium">{r.fullName}</span>
            <span className="code text-muted-foreground block text-xs">{r.code}</span>
          </span>
        </span>
      ),
    },
    {
      header: 'Chức danh, phòng ban',
      cell: (r) => (
        <span className="block leading-tight">
          {r.positionName}
          <span className="text-muted-foreground block text-xs">{r.departmentName}</span>
        </span>
      ),
    },
    { header: 'Quản lý', cell: (r) => r.managerName ?? <Dash />, hideOnMobile: true },
    {
      header: 'Vào làm, thâm niên',
      hideOnMobile: true,
      cell: (r) =>
        r.joinDate ? (
          <span className="block leading-tight">
            <span className="num">{fmtDate(r.joinDate)}</span>
            <span className="text-muted-foreground block text-xs">{seniorityText(r.joinDate, r.resignDate ?? undefined)}</span>
          </span>
        ) : (
          <Dash />
        ),
    },
    { header: 'Loại', cell: (r) => (r.employeeType ? <StatusBadge label={EMPLOYEE_TYPES[r.employeeType]} tone={r.employeeType === 'OFFICIAL' ? 'good' : 'warn'} /> : <Dash />), hideOnMobile: true },
    { header: 'Trạng thái', cell: (r) => <EmployeeStatus status={r.status} joinDate={r.joinDate} /> },
  ];

  return (
    <>
      <PageHeader
        title="Nhân viên"
        note={view !== 'chart' && query.data ? `${query.data.total} người` : undefined}
        actions={
          can('core.employee', 'create') ? (
            <>
              <Button variant="outline" onClick={() => navigate('/nhan-vien/can-hoan-tat')}>Hồ sơ cần hoàn tất{incomplete.data?.length ? ` (${incomplete.data.length})` : ''}</Button>
              <Button variant="outline" onClick={() => setBulk(true)}>Gán quản lý hàng loạt</Button>
              <Button variant="outline" onClick={() => setImporting(true)}><FileSpreadsheet />Nhập từ Excel</Button>
              <Button onClick={() => setCreating(true)}><Plus />Thêm nhân viên</Button>
            </>
          ) : null
        }
      />
      {can('core.profile_request', 'approve') ? <PendingProfileRequests onOpen={(id) => navigate(`/nhan-vien/${id}`)} /> : null}
      <div className="lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-6">
        <aside className="hidden lg:block">
          <Panel>
            <DataBlock query={tree} rows={6}>{(nodes) => <DepartmentTree tree={nodes} value={departmentId} onChange={(id) => set({ departmentId: id })} />}</DataBlock>
          </Panel>
        </aside>
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {view !== 'chart' ? (
              <>
                <div className="relative w-full sm:w-64">
                  <Search className="text-muted-foreground absolute top-2 left-2.5 size-4" />
                  <Input className="h-8 pl-8" placeholder="Tìm theo mã, họ tên, email" aria-label="Tìm nhân viên" value={get('q')} onChange={(e) => set({ q: e.target.value })} />
                </div>
                <FilterSelect value={departmentId} onChange={(id) => set({ departmentId: id })} options={departments} placeholder="Tất cả phòng ban" className="lg:hidden" />
                <FilterSelect value={get('status')} onChange={(status) => set({ status })} options={STATUS_OPTIONS} placeholder="Tất cả trạng thái" />
                <FilterSelect value={get('employeeType')} onChange={(employeeType) => set({ employeeType })} options={toOptions(EMPLOYEE_TYPES)} placeholder="Loại nhân viên" />
                <FilterSelect value={get('workType')} onChange={(workType) => set({ workType })} options={toOptions(WORK_TYPES)} placeholder="Hình thức" />
              </>
            ) : null}
            <div className="ml-auto">
              <ViewSwitch value={view} onChange={(value) => set({ view: value })} options={VIEWS} />
            </div>
          </div>
          {view === 'chart' ? (
            <DataBlock query={tree} rows={6}>{(nodes) => <OrgChart tree={nodes} value={departmentId} onChange={(id) => set({ departmentId: id })} people={query.data?.rows} onShowList={() => set({ view: 'list' })} />}</DataBlock>
          ) : (
            <DataBlock query={query} rows={8}>
              {(data) => (
                <>
                  {view === 'cards' ? (
                    <EmployeeCards rows={data.rows} onOpen={open} />
                  ) : (
                    <Panel>
                      <DataTable rows={data.rows} columns={columns} rowKey={(r) => r.id} onRowClick={open} empty="Không có nhân viên phù hợp." />
                    </Panel>
                  )}
                  <Pager page={page} size={PAGE_SIZE} total={data.total} onPage={(p) => set({ page: String(p) })} />
                </>
              )}
            </DataBlock>
          )}
        </div>
      </div>
      <FormDialog open={creating} onOpenChange={setCreating} title="Thêm nhân viên" wide submitLabel="Thêm nhân viên" busy={create.isPending} fields={employeeFields(departments, positions, managers)} initial={{ employeeType: 'PROBATION', workType: 'FULL_TIME', workMode: 'OFFICE', nationality: 'Việt Nam' }} onSubmit={(values) => create.mutate(values)} />
      {can('core.employee', 'create') ? <EmployeeImport open={importing} onOpenChange={setImporting} /> : null}
      <FormDialog
        open={bulk}
        onOpenChange={setBulk}
        title="Gán quản lý hàng loạt"
        busy={bulkManager.isPending}
        initial={{ employeeIds: [] }}
        fields={[
          { name: 'employeeIds', label: 'Nhân viên', type: 'multi', required: true, options: managers },
          { name: 'managerId', label: 'Quản lý trực tiếp mới', type: 'select', required: true, options: managers },
          { name: 'effectiveDate', label: 'Ngày hiệu lực', type: 'date', required: true },
          { name: 'reason', label: 'Lý do', type: 'textarea', required: true },
        ]}
        onSubmit={(values) => bulkManager.mutate(values)}
      />
    </>
  );
}
