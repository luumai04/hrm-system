import { Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { FormDialog, useRemoveDialog, type Field, type FormValues } from '@/components/data/form';
import { DataBlock, Dash, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable, RowActions } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAction, useFetch } from '@/lib/hooks';
import { toOptions, WORK_MODES } from '@/lib/labels';

interface ShiftRow {
  id: number;
  code: string;
  name: string;
  startTime: string;
  endTime: string;
  breakStart: string | null;
  breakEnd: string | null;
  workValue: number;
  flexMinutes: number;
  earlyWindow: number;
  lateWindow: number;
  checkInCount: number;
  checkOutCount: number;
  status: string;
}

interface DayTemplate {
  id: number;
  name: string;
  status: string;
  shifts: ShiftRow[];
}

interface ScheduleTemplate {
  id: number;
  name: string;
  kind: 'WEEK' | 'CYCLE';
  cycleDays: number;
  days: { dayIndex: number; dayTemplateId: number | null }[];
}

const shiftFields: Field[] = [
  { name: 'code', label: 'Mã ca', required: true },
  { name: 'name', label: 'Tên ca', required: true },
  { name: 'startTime', label: 'Giờ vào', type: 'time', required: true },
  { name: 'endTime', label: 'Giờ ra', type: 'time', required: true, help: 'Không hỗ trợ ca qua đêm' },
  { name: 'breakStart', label: 'Nghỉ giữa ca từ', type: 'time' },
  { name: 'breakEnd', label: 'Nghỉ giữa ca đến', type: 'time' },
  { name: 'workValue', label: 'Số công của ca', type: 'number', step: '0.01', required: true },
  { name: 'flexMinutes', label: 'Thời gian linh hoạt (phút)', type: 'number', required: true },
  { name: 'earlyWindow', label: 'Nhận chấm trước ca (phút)', type: 'number', required: true },
  { name: 'lateWindow', label: 'Nhận chấm sau ca (phút)', type: 'number', required: true },
  { name: 'checkInCount', label: 'Số lần chấm vào', type: 'number', required: true, help: '0 là ca này không cần chấm vào' },
  { name: 'checkOutCount', label: 'Số lần chấm ra', type: 'number', required: true, help: '0 là ca này không cần chấm ra' },
];

const SHIFT_HELP = 'Muốn chấm 2 lần mỗi ngày mà vẫn cho nghỉ nửa ngày: ca sáng đặt 1 lần chấm vào, 0 lần chấm ra; ca chiều đặt 0 lần chấm vào, 1 lần chấm ra.';

const sum = (shifts: ShiftRow[], pick: (s: ShiftRow) => number) => shifts.reduce((total, s) => total + pick(s), 0);

export function ShiftsPage() {
  const { can } = useAuth();
  const [editing, setEditing] = useState<Partial<ShiftRow> | null>(null);
  const query = useFetch<ShiftRow[]>('/att/shifts');
  const close = () => setEditing(null);
  const save = useAction((v: FormValues) => (editing?.id ? api.put(`/att/shifts/${editing.id}`, v) : api.post('/att/shifts', v)), { refresh: '/att/shifts', success: 'Đã lưu ca mẫu.', onDone: close });
  const toggle = useAction((r: ShiftRow) => api.post(`/att/shifts/${r.id}/status`, { status: r.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' }), { refresh: '/att/shifts' });
  const removing = useRemoveDialog<ShiftRow>({ noun: 'ca', name: (r) => r.name, path: (r) => `/att/shifts/${r.id}`, refresh: '/att/shifts' });
  return (
    <>
    <PageHeader title="Ca làm việc" actions={can('att.setup', 'create') ? <Button onClick={() => setEditing({ workValue: 1, flexMinutes: 5, earlyWindow: 60, lateWindow: 60, checkInCount: 1, checkOutCount: 1 })}><Plus />Thêm ca</Button> : null} />
    <Panel>
      <DataBlock query={query}>
        {(rows) => (
          <DataTable
            rows={rows}
            rowKey={(r) => r.id}
            columns={[
              { header: 'Mã', cell: (r) => <span className="code">{r.code}</span>, width: '80px' },
              { header: 'Tên ca', cell: (r) => r.name, primary: true },
              { header: 'Giờ', cell: (r) => <span className="num">{r.startTime}–{r.endTime}</span> },
              { header: 'Định mức', cell: (r) => r.workValue, align: 'right' },
              { header: 'Linh hoạt', cell: (r) => `${r.flexMinutes} phút`, align: 'right' },
              { header: 'Cửa sổ chấm', cell: (r) => `${r.earlyWindow}/${r.lateWindow} phút`, align: 'right' },
              { header: 'Số lần chấm', cell: (r) => `${r.checkInCount} vào, ${r.checkOutCount} ra` },
              { header: 'Trạng thái', cell: (r) => <StatusBadge code={r.status} label={r.status === 'ACTIVE' ? 'Hoạt động' : undefined} /> },
            ]}
            actions={can('att.setup', 'update') ? (r) => (
              <RowActions
                label={r.name}
                items={[
                  { label: 'Sửa', onSelect: () => setEditing(r) },
                  { label: r.status === 'ACTIVE' ? 'Ngừng sử dụng' : 'Dùng lại', onSelect: () => toggle.mutate(r) },
                  { label: 'Xóa', danger: true, onSelect: () => removing.ask(r) },
                ]}
              />
            ) : undefined}
          />
        )}
      </DataBlock>
      <FormDialog open={Boolean(editing)} onOpenChange={close} title={editing?.id ? 'Sửa ca mẫu' : 'Thêm ca mẫu'} description={SHIFT_HELP} wide fields={shiftFields} initial={editing as FormValues} busy={save.isPending} onSubmit={(v) => save.mutate(v)} />
    </Panel>
    {removing.dialog}
    </>
  );
}

export function DayTemplatesPage() {
  const { can } = useAuth();
  const [editing, setEditing] = useState<Partial<DayTemplate> | null>(null);
  const query = useFetch<DayTemplate[]>('/att/day-templates');
  const shifts = useFetch<ShiftRow[]>('/att/shifts');
  const close = () => setEditing(null);
  const save = useAction((v: FormValues) => {
    const body = { name: v.name, shiftIds: (v.shiftIds as string[]).map(Number) };
    return editing?.id ? api.put(`/att/day-templates/${editing.id}`, body) : api.post('/att/day-templates', body);
  }, { refresh: '/att/day-templates', success: 'Đã lưu mẫu ca trong ngày.', onDone: close });
  const removing = useRemoveDialog<DayTemplate>({ noun: 'mẫu ca trong ngày', name: (r) => r.name, path: (r) => `/att/day-templates/${r.id}`, refresh: '/att/day-templates' });
  return (
    <>
    <PageHeader title="Mẫu ca trong ngày" actions={can('att.setup', 'create') ? <Button onClick={() => setEditing({})}><Plus />Thêm mẫu</Button> : null} />
    <Panel>
      <DataBlock query={query}>
        {(rows) => (
          <DataTable
            rows={rows}
            rowKey={(r) => r.id}
            columns={[
              { header: 'Tên mẫu', cell: (r) => r.name, primary: true },
              { header: 'Các ca', cell: (r) => r.shifts.map((s) => `${s.code} ${s.startTime}–${s.endTime}`).join(', ') },
              { header: 'Mỗi ngày', cell: (r) => `${r.shifts.length} ca, ${sum(r.shifts, (s) => s.checkInCount)} lần chấm vào, ${sum(r.shifts, (s) => s.checkOutCount)} lần chấm ra` },
            ]}
            actions={can('att.setup', 'update') ? (r) => <RowActions label={r.name} items={[{ label: 'Sửa', onSelect: () => setEditing(r) }, { label: 'Xóa', danger: true, onSelect: () => removing.ask(r) }]} /> : undefined}
          />
        )}
      </DataBlock>
      <FormDialog
        open={Boolean(editing)}
        onOpenChange={close}
        title={editing?.id ? 'Sửa mẫu ca trong ngày' : 'Thêm mẫu ca trong ngày'}
        description="Các ca trong mẫu không được chồng giờ, tính cả cửa sổ chấm công. Sửa mẫu đang dùng thì lịch tự động đổi theo từ ngày mai."
        fields={[
          { name: 'name', label: 'Tên mẫu', required: true },
          { name: 'shiftIds', label: 'Các ca', type: 'multi', required: true, options: (shifts.data ?? []).filter((s) => s.status === 'ACTIVE').map((s) => ({ value: String(s.id), label: `${s.name} ${s.startTime}–${s.endTime}` })) },
        ]}
        initial={{ name: editing?.name, shiftIds: editing?.shifts?.map((s) => String(s.id)) ?? [] }}
        busy={save.isPending}
        onSubmit={(v) => save.mutate(v)}
      />
    </Panel>
    {removing.dialog}
    </>
  );
}

const WEEK_LABELS = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];

export function ScheduleTemplatesPage() {
  const { can } = useAuth();
  const [editing, setEditing] = useState<Partial<ScheduleTemplate> | null>(null);
  const query = useFetch<ScheduleTemplate[]>('/att/schedule-templates');
  const dayTemplates = useFetch<DayTemplate[]>('/att/day-templates');
  const close = () => setEditing(null);
  const dayOptions = (dayTemplates.data ?? []).map((t) => ({ value: String(t.id), label: t.name }));
  const dayCount = (v: FormValues) => (v.kind === 'CYCLE' ? Math.min(31, Number(v.cycleDays) || 2) : 7);
  const save = useAction((v: FormValues) => {
    const days = Array.from({ length: dayCount(v) }, (_, i) => ({ dayIndex: i + 1, dayTemplateId: v[`day${i + 1}`] ? Number(v[`day${i + 1}`]) : null }));
    const body = { name: v.name, kind: v.kind, cycleDays: dayCount(v), days };
    return editing?.id ? api.put(`/att/schedule-templates/${editing.id}`, body) : api.post('/att/schedule-templates', body);
  }, { refresh: '/att/schedule-templates', success: 'Đã lưu mẫu lịch làm việc.', onDone: close });
  const removing = useRemoveDialog<ScheduleTemplate>({ noun: 'mẫu lịch làm việc', name: (r) => r.name, path: (r) => `/att/schedule-templates/${r.id}`, refresh: '/att/schedule-templates' });
  const dayField = (index: number, label: string, kind: 'WEEK' | 'CYCLE'): Field => ({
    name: `day${index + 1}`,
    label,
    type: 'select',
    options: dayOptions,
    placeholder: 'Nghỉ',
    when: (v) => (v.kind ?? 'WEEK') === kind && index < dayCount(v),
  });
  const dayFields = [...WEEK_LABELS.map((label, i) => dayField(i, label, 'WEEK')), ...Array.from({ length: 31 }, (_, i) => dayField(i, `Ngày ${i + 1}`, 'CYCLE'))];
  const initial = editing
    ? { name: editing.name, kind: editing.kind ?? 'WEEK', cycleDays: editing.cycleDays ?? 7, ...Object.fromEntries((editing.days ?? []).map((d) => [`day${d.dayIndex}`, d.dayTemplateId ? String(d.dayTemplateId) : null])) }
    : undefined;
  return (
    <>
    <PageHeader title="Mẫu lịch làm việc" actions={can('att.setup', 'create') ? <Button onClick={() => setEditing({})}><Plus />Thêm mẫu lịch làm việc</Button> : null} />
    <Panel>
      <DataBlock query={query}>
        {(rows) => (
          <DataTable
            rows={rows}
            rowKey={(r) => r.id}
            columns={[
              { header: 'Tên lịch', cell: (r) => r.name, primary: true },
              { header: 'Kiểu', cell: (r) => (r.kind === 'WEEK' ? 'Theo tuần' : `Chu kỳ ${r.cycleDays} ngày`) },
              { header: 'Số ngày làm', cell: (r) => r.days.filter((d) => d.dayTemplateId).length, align: 'right' },
            ]}
            actions={can('att.setup', 'update') ? (r) => <RowActions label={r.name} items={[{ label: 'Sửa', onSelect: () => setEditing(r) }, { label: 'Xóa', danger: true, onSelect: () => removing.ask(r) }]} /> : undefined}
          />
        )}
      </DataBlock>
      <FormDialog
        open={Boolean(editing)}
        onOpenChange={close}
        title={editing?.id ? 'Sửa mẫu lịch làm việc' : 'Thêm mẫu lịch làm việc'}
        wide
        fields={[
          { name: 'name', label: 'Tên lịch', required: true, full: true },
          { name: 'kind', label: 'Kiểu', type: 'select', required: true, options: [{ value: 'WEEK', label: 'Theo tuần' }, { value: 'CYCLE', label: 'Chu kỳ N ngày' }] },
          { name: 'cycleDays', label: 'Số ngày của chu kỳ', type: 'number', when: (v) => v.kind === 'CYCLE' },
          ...dayFields,
        ]}
        initial={initial}
        busy={save.isPending}
        onSubmit={(v) => save.mutate(v)}
      />
    </Panel>
    {removing.dialog}
    </>
  );
}

function EmployeeModes({ modes }: { modes: Record<string, string> }) {
  const people = useFetch<{ id: number; code: string; fullName: string; departmentName: string }[]>('/employees/pick');
  const change = useAction(({ id, mode }: { id: number; mode: string }) => api.put(`/att/work-mode/${id}`, { mode }), { refresh: '/att', success: 'Đã gán cách xếp lịch.' });
  return (
    <div className="mt-4">
      <h3 className="mb-1 font-medium">Cách xếp lịch của từng nhân viên</h3>
      <DataBlock query={people}>
        {(rows) => (
          <DataTable
            rows={rows}
            rowKey={(r) => r.id}
            columns={[
              { header: 'Nhân viên', cell: (r) => r.fullName, primary: true },
              { header: 'Phòng ban', cell: (r) => r.departmentName },
              {
                header: 'Cách xếp lịch',
                cell: (r) => (
                  <Select value={modes[r.id] ?? 'FIXED'} onValueChange={(mode) => change.mutate({ id: r.id, mode })}>
                    <SelectTrigger className="h-8 w-32" aria-label={`Cách xếp lịch của ${r.fullName}`}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="FIXED">Cố định</SelectItem>
                      <SelectItem value="SHIFT">Theo ca</SelectItem>
                    </SelectContent>
                  </Select>
                ),
              },
            ]}
          />
        )}
      </DataBlock>
    </div>
  );
}

export function WorkModePage() {
  const query = useFetch<{ companyMode: string; defaultScheduleId: number | null; employeeModes: Record<string, string> }>('/att/work-mode');
  const templates = useFetch<ScheduleTemplate[]>('/att/schedule-templates');
  const [mode, setMode] = useState('FIXED');
  const [scheduleId, setScheduleId] = useState('');
  useEffect(() => {
    if (query.data) {
      setMode(query.data.companyMode);
      setScheduleId(String(query.data.defaultScheduleId ?? ''));
    }
  }, [query.data]);
  const save = useAction(() => api.put('/att/work-mode', { companyMode: mode, defaultScheduleId: scheduleId || null }), { refresh: '/att', success: 'Đã lưu cách xếp lịch. Lịch tự động sinh lại từ ngày mai.' });
  return (
    <>
    <PageHeader title="Cách xếp lịch" />
    <Panel>
      <div className="grid max-w-xl gap-3 sm:grid-cols-2">
        <label className="space-y-1.5">
          <span className="font-medium">Cách xếp lịch của công ty</span>
          <Select value={mode} onValueChange={setMode}>
            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{toOptions(WORK_MODES).map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
          </Select>
        </label>
        <label className="space-y-1.5">
          <span className="font-medium">Mẫu lịch làm việc mặc định</span>
          <Select value={scheduleId} onValueChange={setScheduleId}>
            <SelectTrigger className="w-full"><SelectValue placeholder="Chọn mẫu lịch làm việc" /></SelectTrigger>
            <SelectContent>{templates.data?.map((t) => <SelectItem key={t.id} value={String(t.id)}>{t.name}</SelectItem>)}</SelectContent>
          </Select>
        </label>
      </div>
      <p className="text-muted-foreground mt-2">Nhân viên xếp lịch Cố định được sinh lịch tự động theo mẫu lịch làm việc mặc định. {query.data ? null : <Dash />}</p>
      <Button className="mt-3" disabled={save.isPending} onClick={() => save.mutate()}>Lưu</Button>
      {query.data?.companyMode === 'MIXED' ? <EmployeeModes modes={query.data.employeeModes} /> : null}
    </Panel>
    </>
  );
}

