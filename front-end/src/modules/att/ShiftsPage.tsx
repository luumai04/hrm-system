import { Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { t } from '@i18n';
import { FormDialog, useRemoveDialog, type Field, type FormValues } from '@/components/data/form';
import { DataBlock, Dash, PageHeader, Panel, StatusBadge, SaveBar } from '@/components/data/page';
import { DataTable, RowActions } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtNumber } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { toOptions, WORK_MODES } from '@/lib/labels';
import { countChanges } from '@/lib/unsaved';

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
  { name: 'code', label: t('Mã ca'), required: true },
  { name: 'name', label: t('Tên ca'), required: true },
  { name: 'startTime', label: t('Giờ vào'), type: 'time', required: true },
  { name: 'endTime', label: t('Giờ ra'), type: 'time', required: true, help: t('Không hỗ trợ ca qua đêm') },
  { name: 'breakStart', label: t('Nghỉ giữa ca từ'), type: 'time' },
  { name: 'breakEnd', label: t('Nghỉ giữa ca đến'), type: 'time' },
  { name: 'workValue', label: t('Số công của ca'), type: 'number', step: '0.01', required: true },
  { name: 'flexMinutes', label: t('Thời gian linh hoạt (phút)'), type: 'number', required: true },
  { name: 'earlyWindow', label: t('Nhận chấm trước ca (phút)'), type: 'number', required: true },
  { name: 'lateWindow', label: t('Nhận chấm sau ca (phút)'), type: 'number', required: true },
  { name: 'checkInCount', label: t('Số lần chấm vào'), type: 'number', required: true, help: t('0 là ca này không cần chấm vào') },
  { name: 'checkOutCount', label: t('Số lần chấm ra'), type: 'number', required: true, help: t('0 là ca này không cần chấm ra') },
];

const SHIFT_HELP = t('Muốn chấm 2 lần mỗi ngày mà vẫn cho nghỉ nửa ngày: ca sáng đặt 1 lần chấm vào, 0 lần chấm ra; ca chiều đặt 0 lần chấm vào, 1 lần chấm ra.');

const sum = (shifts: ShiftRow[], pick: (s: ShiftRow) => number) => shifts.reduce((total, s) => total + pick(s), 0);

export function ShiftsPage() {
  const { can } = useAuth();
  const [editing, setEditing] = useState<Partial<ShiftRow> | null>(null);
  const query = useFetch<ShiftRow[]>('/att/shifts');
  const close = () => setEditing(null);
  const save = useAction((v: FormValues) => (editing?.id ? api.put(`/att/shifts/${editing.id}`, v) : api.post('/att/shifts', v)), { refresh: '/att/shifts', success: t('Đã lưu ca mẫu.'), onDone: close });
  const toggle = useAction((r: ShiftRow) => api.post(`/att/shifts/${r.id}/status`, { status: r.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' }), { refresh: '/att/shifts' });
  const removing = useRemoveDialog<ShiftRow>({ noun: t('ca@@một'), name: (r) => r.name, path: (r) => `/att/shifts/${r.id}`, refresh: '/att/shifts' });
  return (
    <>
    <PageHeader title={t('Ca làm việc@@menu')} actions={can('att.setup', 'create') ? <Button onClick={() => setEditing({ workValue: 1, flexMinutes: 5, earlyWindow: 60, lateWindow: 60, checkInCount: 1, checkOutCount: 1 })}><Plus />{t('Thêm ca')}</Button> : null} />
    <Panel>
      <DataBlock query={query}>
        {(rows) => (
          <DataTable
            rows={rows}
            rowKey={(r) => r.id}
            columns={[
              { header: t('Mã'), cell: (r) => <span className="code">{r.code}</span>, width: '80px' },
              { header: t('Tên ca'), cell: (r) => r.name, primary: true },
              { header: t('Giờ'), cell: (r) => <span className="num">{r.startTime}–{r.endTime}</span> },
              { header: t('Định mức'), cell: (r) => fmtNumber(r.workValue), align: 'right' },
              { header: t('Linh hoạt'), cell: (r) => t('{flexMinutes} phút', { flexMinutes: r.flexMinutes }), align: 'right' },
              { header: t('Cửa sổ chấm'), cell: (r) => t('{earlyWindow}/{lateWindow} phút', { earlyWindow: r.earlyWindow, lateWindow: r.lateWindow }), align: 'right' },
              { header: t('Số lần chấm'), cell: (r) => t('{checkInCount} vào, {checkOutCount} ra', { checkInCount: r.checkInCount, checkOutCount: r.checkOutCount }) },
              { header: t('Trạng thái'), cell: (r) => <StatusBadge code={r.status} label={r.status === 'ACTIVE' ? t('Hoạt động') : undefined} /> },
            ]}
            actions={can('att.setup', 'update') ? (r) => (
              <RowActions
                label={r.name}
                items={[
                  { label: t('Sửa'), onSelect: () => setEditing(r) },
                  { label: r.status === 'ACTIVE' ? t('Ngừng sử dụng') : t('Dùng lại'), onSelect: () => toggle.mutate(r) },
                  { label: t('Xóa'), danger: true, onSelect: () => removing.ask(r) },
                ]}
              />
            ) : undefined}
          />
        )}
      </DataBlock>
      <FormDialog open={Boolean(editing)} onOpenChange={close} title={editing?.id ? t('Sửa ca mẫu') : t('Thêm ca mẫu')} description={SHIFT_HELP} wide fields={shiftFields} initial={editing as FormValues} busy={save.isPending} onSubmit={(v) => save.mutate(v)} />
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
  }, { refresh: '/att/day-templates', success: t('Đã lưu mẫu ca trong ngày.'), onDone: close });
  const removing = useRemoveDialog<DayTemplate>({ noun: t('mẫu ca trong ngày'), name: (r) => r.name, path: (r) => `/att/day-templates/${r.id}`, refresh: '/att/day-templates' });
  return (
    <>
    <PageHeader title={t('Mẫu ca trong ngày')} actions={can('att.setup', 'create') ? <Button onClick={() => setEditing({})}><Plus />{t('Thêm mẫu')}</Button> : null} />
    <Panel>
      <DataBlock query={query}>
        {(rows) => (
          <DataTable
            rows={rows}
            rowKey={(r) => r.id}
            columns={[
              { header: t('Tên mẫu'), cell: (r) => r.name, primary: true },
              { header: t('Các ca'), cell: (r) => r.shifts.map((s) => `${s.code} ${s.startTime}–${s.endTime}`).join(', ') },
              { header: t('Mỗi ngày'), cell: (r) => t('{n} ca, {shifts} lần chấm vào, {shifts2} lần chấm ra', { n: r.shifts.length, shifts: sum(r.shifts, (s) => s.checkInCount), shifts2: sum(r.shifts, (s) => s.checkOutCount) }) },
            ]}
            actions={can('att.setup', 'update') ? (r) => <RowActions label={r.name} items={[{ label: t('Sửa'), onSelect: () => setEditing(r) }, { label: t('Xóa'), danger: true, onSelect: () => removing.ask(r) }]} /> : undefined}
          />
        )}
      </DataBlock>
      <FormDialog
        open={Boolean(editing)}
        onOpenChange={close}
        title={editing?.id ? t('Sửa mẫu ca trong ngày') : t('Thêm mẫu ca trong ngày')}
        description={t('Các ca trong mẫu không được chồng giờ, tính cả cửa sổ chấm công. Sửa mẫu đang dùng thì lịch tự động đổi theo từ ngày mai.')}
        fields={[
          { name: 'name', label: t('Tên mẫu'), required: true },
          { name: 'shiftIds', label: t('Các ca'), type: 'multi', required: true, options: (shifts.data ?? []).filter((s) => s.status === 'ACTIVE').map((s) => ({ value: String(s.id), label: `${s.name} ${s.startTime}–${s.endTime}` })) },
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

const WEEK_LABELS = [t('Thứ 2'), t('Thứ 3'), t('Thứ 4'), t('Thứ 5'), t('Thứ 6'), t('Thứ 7'), t('Chủ nhật')];

export function ScheduleTemplatesPage() {
  const { can } = useAuth();
  const [editing, setEditing] = useState<Partial<ScheduleTemplate> | null>(null);
  const query = useFetch<ScheduleTemplate[]>('/att/schedule-templates');
  const dayTemplates = useFetch<DayTemplate[]>('/att/day-templates');
  const close = () => setEditing(null);
  const dayOptions = (dayTemplates.data ?? []).map((item) => ({ value: String(item.id), label: item.name }));
  const dayCount = (v: FormValues) => (v.kind === 'CYCLE' ? Math.min(31, Number(v.cycleDays) || 2) : 7);
  const save = useAction((v: FormValues) => {
    const days = Array.from({ length: dayCount(v) }, (_, i) => ({ dayIndex: i + 1, dayTemplateId: v[`day${i + 1}`] ? Number(v[`day${i + 1}`]) : null }));
    const body = { name: v.name, kind: v.kind, cycleDays: dayCount(v), days };
    return editing?.id ? api.put(`/att/schedule-templates/${editing.id}`, body) : api.post('/att/schedule-templates', body);
  }, { refresh: '/att/schedule-templates', success: t('Đã lưu mẫu lịch làm việc.'), onDone: close });
  const removing = useRemoveDialog<ScheduleTemplate>({ noun: t('mẫu lịch làm việc'), name: (r) => r.name, path: (r) => `/att/schedule-templates/${r.id}`, refresh: '/att/schedule-templates' });
  const dayField = (index: number, label: string, kind: 'WEEK' | 'CYCLE'): Field => ({
    name: `day${index + 1}`,
    label,
    type: 'select',
    options: dayOptions,
    placeholder: t('Nghỉ'),
    when: (v) => (v.kind ?? 'WEEK') === kind && index < dayCount(v),
  });
  const dayFields = [...WEEK_LABELS.map((label, i) => dayField(i, label, 'WEEK')), ...Array.from({ length: 31 }, (_, i) => dayField(i, t('Ngày {i}', { i: i + 1 }), 'CYCLE'))];
  const initial = editing
    ? { name: editing.name, kind: editing.kind ?? 'WEEK', cycleDays: editing.cycleDays ?? 7, ...Object.fromEntries((editing.days ?? []).map((d) => [`day${d.dayIndex}`, d.dayTemplateId ? String(d.dayTemplateId) : null])) }
    : undefined;
  return (
    <>
    <PageHeader title={t('Mẫu lịch làm việc')} actions={can('att.setup', 'create') ? <Button onClick={() => setEditing({})}><Plus />{t('Thêm mẫu lịch làm việc')}</Button> : null} />
    <Panel>
      <DataBlock query={query}>
        {(rows) => (
          <DataTable
            rows={rows}
            rowKey={(r) => r.id}
            columns={[
              { header: t('Tên lịch'), cell: (r) => r.name, primary: true },
              { header: t('Kiểu'), cell: (r) => (r.kind === 'WEEK' ? t('Theo tuần') : t('Chu kỳ {cycleDays} ngày', { cycleDays: r.cycleDays })) },
              { header: t('Số ngày làm'), cell: (r) => r.days.filter((d) => d.dayTemplateId).length, align: 'right' },
            ]}
            actions={can('att.setup', 'update') ? (r) => <RowActions label={r.name} items={[{ label: t('Sửa'), onSelect: () => setEditing(r) }, { label: t('Xóa'), danger: true, onSelect: () => removing.ask(r) }]} /> : undefined}
          />
        )}
      </DataBlock>
      <FormDialog
        open={Boolean(editing)}
        onOpenChange={close}
        title={editing?.id ? t('Sửa mẫu lịch làm việc') : t('Thêm mẫu lịch làm việc')}
        wide
        fields={[
          { name: 'name', label: t('Tên lịch'), required: true, full: true },
          { name: 'kind', label: t('Kiểu'), type: 'select', required: true, options: [{ value: 'WEEK', label: t('Theo tuần') }, { value: 'CYCLE', label: t('Chu kỳ N ngày') }] },
          { name: 'cycleDays', label: t('Số ngày của chu kỳ'), type: 'number', when: (v) => v.kind === 'CYCLE' },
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
  const change = useAction(({ id, mode }: { id: number; mode: string }) => api.put(`/att/work-mode/${id}`, { mode }), { refresh: '/att', success: t('Đã gán cách xếp lịch.') });
  return (
    <Panel title={t('Cách xếp lịch của từng nhân viên')}>
      <DataBlock query={people}>
        {(rows) => (
          <DataTable
            rows={rows}
            rowKey={(r) => r.id}
            columns={[
              { header: t('Nhân viên'), cell: (r) => r.fullName, primary: true },
              { header: t('Phòng ban'), cell: (r) => r.departmentName },
              {
                header: t('Cách xếp lịch'),
                cell: (r) => (
                  <Select value={modes[r.id] ?? 'FIXED'} onValueChange={(mode) => change.mutate({ id: r.id, mode })}>
                    <SelectTrigger className="h-8 w-32" aria-label={t('Cách xếp lịch của {fullName}', { fullName: r.fullName })}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="FIXED">{t('Cố định')}</SelectItem>
                      <SelectItem value="SHIFT">{t('Theo ca')}</SelectItem>
                    </SelectContent>
                  </Select>
                ),
              },
            ]}
          />
        )}
      </DataBlock>
    </Panel>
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
  const save = useAction(() => api.put('/att/work-mode', { companyMode: mode, defaultScheduleId: scheduleId || null }), { refresh: '/att', success: t('Đã lưu cách xếp lịch. Lịch tự động sinh lại từ ngày mai.') });
  return (
    <>
    <PageHeader title={t('Cách xếp lịch')} />
    <div className="mb-4">
      <Panel>
        <div className="grid max-w-xl gap-3 sm:grid-cols-2">
          <label className="space-y-1.5">
            <span className="font-medium">{t('Cách xếp lịch của công ty')}</span>
            <Select value={mode} onValueChange={setMode}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{toOptions(WORK_MODES).map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
            </Select>
          </label>
          <label className="space-y-1.5">
            <span className="font-medium">{t('Mẫu lịch làm việc mặc định')}</span>
            <Select value={scheduleId} onValueChange={setScheduleId}>
              <SelectTrigger className="w-full"><SelectValue placeholder={t('Chọn mẫu lịch làm việc')} /></SelectTrigger>
              <SelectContent>{templates.data?.map((item) => <SelectItem key={item.id} value={String(item.id)}>{item.name}</SelectItem>)}</SelectContent>
            </Select>
          </label>
        </div>
        <p className="text-muted-foreground mt-2">{t('Nhân viên xếp lịch Cố định được sinh lịch tự động theo mẫu lịch làm việc mặc định.')} {query.data ? null : <Dash />}</p>
      </Panel>
      <SaveBar
        changes={query.data ? countChanges({ mode, scheduleId }, { mode: query.data.companyMode, scheduleId: String(query.data.defaultScheduleId ?? '') }) : 0}
        busy={save.isPending}
        onSave={() => save.mutate()}
        onReset={() => {
          setMode(query.data!.companyMode);
          setScheduleId(String(query.data!.defaultScheduleId ?? ''));
        }}
      />
    </div>
    {query.data?.companyMode === 'MIXED' ? <EmployeeModes modes={query.data.employeeModes} /> : null}
    </>
  );
}

