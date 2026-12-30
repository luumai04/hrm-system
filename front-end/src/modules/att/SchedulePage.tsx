import { Clock3, GripVertical, House, PanelRight, Search, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { toast } from 'sonner';
import { t } from '@i18n';
import { MonthNav } from '@/components/data/calendar';
import { FilterSelect, FormDialog, type FormValues } from '@/components/data/form';
import { DataBlock, PageHeader, PersonAvatar, StatusBadge } from '@/components/data/page';
import { RowActions } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDay, fmtNumber, LONG_WEEKDAYS, monthRange, todayText, weekdayOf } from '@/lib/format';
import { useAction, useEmployeeOptions, useFetch, useOptions } from '@/lib/hooks';
import { cn } from '@/lib/utils';

interface Cell {
  shiftId: number;
  code: string;
  name: string;
  startTime: string;
  endTime: string;
  color: string | null;
  status: 'DRAFT' | 'PUBLISHED';
  override: boolean;
}

interface Employee {
  id: number;
  code: string;
  fullName: string;
  departmentName: string;
  mode: 'FIXED' | 'SHIFT';
}

interface Matrix {
  employees: Employee[];
  days: { date: string; type: string }[];
  cells: Record<string, Cell[]>;
  // Ô "Hình thức chấm: Online", khóa `nhân viên:ngày`.
  online: string[];
}

interface ShiftOption {
  id: number;
  code: string;
  name: string;
  startTime: string;
  endTime: string;
  workValue: number;
  status: string;
}

interface DayTemplate {
  id: number;
  name: string;
  status: string;
  shifts: ShiftOption[];
}

type DragPayload = { kind: 'template'; id: number; label: string } | { kind: 'shift'; id: number; label: string } | { kind: 'cell'; employeeId: number; date: string; draft: boolean; shiftIds: number[] };

// Ô cần lưu; draft = ô chưa có ca đã xuất bản, còn lại là ngày đã xuất bản.
interface Target {
  employeeId: number;
  date: string;
  draft: boolean;
}
// online: chỉ gửi kèm khi sửa ngày đã xuất bản, để đổi ca và hình thức chấm thành một thông báo.
type DayInput = { dayTemplateId?: number; shiftIds?: number[]; online?: boolean };
type Warned = { warnings?: string[] };

// Đặt Online cho ngày đã có đơn làm việc từ xa: đơn vẫn giữ, chỉ nhắc HR.
function warnRemote(result?: Warned) {
  const warnings = result?.warnings ?? [];
  if (warnings.length) toast.warning(t('{n} ngày đã có đơn làm việc từ xa', { n: warnings.length }), { description: warnings.join(' ') });
}

const AUTO_REASON = t('Sửa trên ma trận phân ca');
const PUNCH_MODES = [{ value: 'DEFAULT', label: t('Theo hình thức làm việc trên hồ sơ') }, { value: 'ONLINE', label: 'Online' }];

interface BulkSummary {
  created: number;
  replaced: number;
  skipped: { employeeId: number; date: string; reason: string }[];
  warning: boolean;
}

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7].map((value) => ({ value: String(value), label: LONG_WEEKDAYS[value % 7] }));
const PANEL_KEY = 'hrm.schedule.templates';
const firstOfMonth = (date: string) => `${date.slice(0, 7)}-01`;
const timeOf = (s: { startTime: string; endTime: string }) => `${s.startTime}–${s.endTime}`;

function ShiftChip({ cell }: { cell: Cell }) {
  return (
    <div
      title={`${cell.name} ${timeOf(cell)}${cell.status === 'DRAFT' ? t(', bản nháp') : ''}`}
      className={cn(
        'num truncate rounded px-1 py-0.5 text-center text-[11px] leading-tight font-medium',
        cell.status === 'DRAFT' ? 'border-primary/60 text-primary bg-card border border-dashed' : 'bg-slate-100 text-slate-700',
        cell.override && 'tone-warn border-transparent',
      )}
    >
      {timeOf(cell)}
    </div>
  );
}

// Bảng bên phải: mẫu khung giờ và ca để kéo vào lịch, kéo ô nháp vào thùng rác để xóa.
function TemplatePanel({ templates, shifts, onDragStart, onTrash }: { templates: DayTemplate[]; shifts: ShiftOption[]; onDragStart: (e: DragEvent, p: DragPayload) => void; onTrash: (p: DragPayload) => void }) {
  const [q, setQ] = useState('');
  const [overTrash, setOverTrash] = useState(false);
  const match = (text: string) => text.toLowerCase().includes(q.trim().toLowerCase());
  const activeTemplates = templates.filter((item) => item.status === 'ACTIVE' && (match(item.name) || item.shifts.some((s) => match(timeOf(s)))));
  const activeShifts = shifts.filter((s) => s.status === 'ACTIVE' && (match(s.name) || match(s.code) || match(timeOf(s))));
  const card = 'bg-card hover:border-primary/50 group flex cursor-grab items-start gap-2 rounded-lg border p-2.5 shadow-xs transition-[border-color,box-shadow] duration-150 hover:shadow-md active:cursor-grabbing';
  return (
    <aside className="bg-card hidden flex-col rounded-xl border shadow-xs lg:flex lg:max-h-[calc(100dvh-14.5rem)]" aria-label={t('Ca mẫu để kéo vào lịch')}>
      <div className="border-b p-3">
        <div className="mb-2 flex items-baseline justify-between">
          <h2>{t('Ca mẫu')}</h2>
          <span className="text-muted-foreground text-xs">{t('{n} mẫu', { n: activeTemplates.length + activeShifts.length })}</span>
        </div>
        <div className="relative">
          <Search aria-hidden className="text-muted-foreground absolute top-2 left-2.5 size-4" />
          <Input className="h-8 pl-8" placeholder={t('Tìm theo tên, mã, giờ')} aria-label={t('Tìm ca mẫu')} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto p-3">
        {activeTemplates.length ? (
          <section>
            <h3 className="text-muted-foreground mb-1.5 text-xs font-semibold">{t('Mẫu ca trong ngày')}</h3>
            <ul className="space-y-1.5">
              {activeTemplates.map((item) => (
                <li key={`t${item.id}`} draggable onDragStart={(e) => onDragStart(e, { kind: 'template', id: item.id, label: item.name })} className={card}>
                  <GripVertical aria-hidden className="text-muted-foreground group-hover:text-primary mt-0.5 size-4 flex-none" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{item.name}</span>
                    <span className="num text-muted-foreground block text-xs">{item.shifts.map(timeOf).join(', ') || t('Không có ca')}</span>
                  </span>
                  <span className="num text-muted-foreground text-xs">{t('{shifts} công', { shifts: fmtNumber(item.shifts.reduce((sum, s) => sum + s.workValue, 0), 2) })}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {activeShifts.length ? (
          <section>
            <h3 className="text-muted-foreground mb-1.5 text-xs font-semibold">{t('Ca lẻ')}</h3>
            <ul className="space-y-1.5">
              {activeShifts.map((s) => (
                <li key={`s${s.id}`} draggable onDragStart={(e) => onDragStart(e, { kind: 'shift', id: s.id, label: `${s.name} ${timeOf(s)}` })} className={card}>
                  <Clock3 aria-hidden className="text-muted-foreground group-hover:text-primary mt-0.5 size-4 flex-none" />
                  <span className="min-w-0 flex-1">
                    <span className="num block text-sm font-semibold">{timeOf(s)}</span>
                    <span className="text-muted-foreground block truncate text-xs">
                      {s.name} <span className="code">{s.code}</span>
                    </span>
                  </span>
                  <span className="num text-muted-foreground text-xs">{t('{workValue} công', { workValue: fmtNumber(s.workValue, 2) })}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {!activeTemplates.length && !activeShifts.length ? <p className="text-muted-foreground text-sm">{t('Không có mẫu phù hợp. Tạo ca ở Cấu hình, Thiết lập chấm công.')}</p> : null}
      </div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOverTrash(true);
        }}
        onDragLeave={() => setOverTrash(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOverTrash(false);
          onTrash(JSON.parse(e.dataTransfer.getData('application/json')) as DragPayload);
        }}
        className={cn('m-3 flex items-center justify-center gap-2 rounded-lg border border-dashed p-3 text-sm transition-colors duration-150', overTrash ? 'tone-bad border-destructive' : 'text-muted-foreground')}
      >
        <Trash2 aria-hidden className="size-4" />
        {t('Kéo ca vào đây để xóa')}
      </div>
    </aside>
  );
}

export function SchedulePage() {
  const { can } = useAuth();
  const canAssign = can('att.assign', 'create');
  const canEditDay = can('att.assign', 'update');
  const [month, setMonth] = useState(firstOfMonth(todayText()));
  const [departmentId, setDepartmentId] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [preview, setPreview] = useState<{ input: FormValues; summary: BulkSummary } | null>(null);
  const [picking, setPicking] = useState<(Target & { name: string; shiftIds: number[]; online: boolean }) | null>(null);
  const [punchModeOpen, setPunchModeOpen] = useState(false);
  const [overCell, setOverCell] = useState<string | null>(null);
  const { from, to } = monthRange(month);
  const query = useFetch<Matrix>('/att/schedule', { from, to, departmentId });
  // Ca mẫu chỉ cần khi kéo thả; mặc định mở ở màn hình rộng, sau đó nhớ lựa chọn của người dùng.
  const [panelOpen, setPanelOpen] = useState(() => (localStorage.getItem(PANEL_KEY) ?? (window.innerWidth >= 1536 ? '1' : '0')) === '1');
  const togglePanel = () => {
    localStorage.setItem(PANEL_KEY, panelOpen ? '0' : '1');
    setPanelOpen(!panelOpen);
  };
  const showPanel = canAssign && panelOpen;
  // Mở trang là thấy hôm nay. Chỉ cuộn khi đổi tháng hoặc bề rộng lịch đổi, không cuộn khi lưu một ô.
  const frame = useRef<HTMLDivElement>(null);
  const shownMonth = query.data?.days[0]?.date;
  useEffect(() => {
    const box = frame.current;
    const column = box?.querySelector<HTMLElement>('[data-today]');
    if (!box) return;
    const pinned = box.querySelector('th')?.clientWidth ?? 0;
    box.scrollLeft = column ? column.offsetLeft - pinned - (box.clientWidth - pinned) / 3 : 0;
  }, [shownMonth, showPanel]);
  const templates = useFetch<DayTemplate[]>('/att/day-templates');
  const shifts = useFetch<ShiftOption[]>(canAssign ? '/att/shifts' : null);
  const departments = useOptions('/departments', { status: 'ACTIVE' });
  const people = useEmployeeOptions();
  const { data: scheduleTemplates } = useFetch<{ id: number; name: string }[]>('/att/schedule-templates');
  const templateOptions = (templates.data ?? []).filter((item) => item.status === 'ACTIVE').map((item) => ({ value: String(item.id), label: `${item.name} (${item.shifts.map(timeOf).join(', ')})` }));
  const idsKey = (ids: number[]) => [...ids].sort((a, b) => a - b).join();
  // Ô đang có nhiều ca thì chọn sẵn mẫu khung giờ khớp, để chỉ đổi hình thức chấm không làm mất ca.
  const templateOf = (ids: number[]) => (ids.length > 1 ? (templates.data ?? []).find((item) => idsKey(item.shifts.map((s) => s.id)) === idsKey(ids)) : undefined);
  const shiftOptions = (shifts.data ?? []).filter((s) => s.status === 'ACTIVE').map((s) => ({ value: String(s.id), label: `${s.name} ${timeOf(s)}` }));

  const refresh = '/att/schedule';
  // Ô nháp lưu thẳng (F05.1). Ngày đã xuất bản hoặc nhân viên Cố định đi qua Sửa ca một ngày (F05.5)
  // với lý do mặc định, để kéo thả không phải điền form từng ngày (README, Quyết định khác với tài liệu).
  const save = useAction(
    ({ employeeId, date, draft, ...input }: Target & DayInput) =>
      draft ? api.put('/att/schedule/cell', { employeeId, date, ...input }) : api.put('/att/schedule/day', { employeeId, date, ...input, reason: AUTO_REASON }),
    {
      refresh,
      onDone: (r: Warned) => {
        warnRemote(r);
        setPicking(null);
      },
    },
  );
  const punchMode = useAction((input: { employeeId: number; date: string; online: boolean }) => api.put<Warned>('/att/schedule/punch-mode', input), {
    refresh,
    onDone: (r: Warned) => {
      warnRemote(r);
      setPicking(null);
    },
  });
  const bulkPunchMode = useAction((input: FormValues) => api.post<{ count: number } & Warned>('/att/schedule/punch-mode/bulk', input), {
    refresh,
    onDone: (r: { count: number } & Warned) => {
      setPunchModeOpen(false);
      toast.success(t('Đã đặt hình thức chấm cho {count} ngày.', { count: r.count }));
      warnRemote(r);
    },
  });
  const publish = useAction(() => api.post<{ count: number }>('/att/schedule/publish', { from, to, departmentId: departmentId || null }), {
    refresh,
    onDone: (r: { count: number }) => toast.success(t('Đã công bố {count} ca.', { count: r.count })),
  });
  const bulkPreview = useAction((input: FormValues) => api.post<BulkSummary>('/att/schedule/bulk', { ...input, commit: false }).then((summary) => ({ input, summary })), {
    onDone: (result: { input: FormValues; summary: BulkSummary }) => {
      setBulkOpen(false);
      setPreview(result);
    },
  });
  const bulkCommit = useAction(() => api.post('/att/schedule/bulk', { ...preview?.input, commit: true }), { refresh, success: t('Đã phân ca thành lịch nháp.'), onDone: () => setPreview(null) });
  const dragStart = (event: DragEvent, payload: DragPayload) => {
    event.dataTransfer.setData('application/json', JSON.stringify(payload));
    event.dataTransfer.effectAllowed = 'copyMove';
  };

  // Ô chưa có ca đã xuất bản (kể cả vừa xóa) thì ca kéo vào là Nháp, chỉ thành chính thức khi Xuất bản.
  const isDraftCell = (cells: Cell[]) => !cells.some((c) => c.status === 'PUBLISHED');
  const mayEdit = (draft: boolean) => (draft ? canAssign : canEditDay);

  async function drop(event: DragEvent, employee: Employee, date: string, cells: Cell[]) {
    event.preventDefault();
    setOverCell(null);
    const payload = JSON.parse(event.dataTransfer.getData('application/json')) as DragPayload;
    if (payload.kind === 'cell' && payload.employeeId === employee.id && payload.date === date) return;
    const target = { employeeId: employee.id, date, draft: isDraftCell(cells) };
    if (!mayEdit(target.draft)) return toast.error(t('Bạn không có quyền sửa ca đã công bố.'));
    if (payload.kind === 'template') save.mutate({ ...target, dayTemplateId: payload.id });
    if (payload.kind === 'shift') save.mutate({ ...target, shiftIds: [...new Set([...cells.map((c) => c.shiftId), payload.id])] });
    if (payload.kind === 'cell') {
      await save.mutateAsync({ ...target, shiftIds: payload.shiftIds });
      // Ctrl + kéo là sao chép, kéo thường là di chuyển (F05.1).
      if (!event.ctrlKey) save.mutate({ employeeId: payload.employeeId, date: payload.date, draft: payload.draft, shiftIds: [] });
    }
  }

  function trash(payload: DragPayload) {
    if (payload.kind === 'cell') save.mutate({ employeeId: payload.employeeId, date: payload.date, draft: payload.draft, shiftIds: [] });
  }

  // Bấm ô thay cho kéo thả (dùng được trên điện thoại và bàn phím).
  function openCell(employee: Employee, date: string, cells: Cell[], online: boolean) {
    const draft = isDraftCell(cells);
    if (mayEdit(draft)) setPicking({ employeeId: employee.id, date, draft, name: employee.fullName, shiftIds: cells.map((c) => c.shiftId), online });
  }

  return (
    <>
      <PageHeader
        title={t('Phân ca')}
        actions={
          canAssign ? (
            <>
              <Button variant="outline" onClick={() => setBulkOpen(true)}>{t('Phân ca hàng loạt')}</Button>
              <Button disabled={publish.isPending} onClick={() => publish.mutate()}>{t('Công bố tháng này')}</Button>
            </>
          ) : null
        }
        more={canAssign && canEditDay ? <RowActions header label={t('Thao tác khác với lịch')} items={[{ label: t('Đặt hình thức chấm'), onSelect: () => setPunchModeOpen(true) }]} /> : null}
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <MonthNav month={month} onChange={setMonth} />
        <FilterSelect value={departmentId} onChange={setDepartmentId} options={departments} placeholder={t('Tất cả phòng ban')} />
        <div className="text-muted-foreground ml-auto flex flex-wrap items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5"><span className="border-primary/60 inline-block h-3 w-5 rounded-sm border border-dashed" />{t('Bản nháp')}</span>
          <span className="inline-flex items-center gap-1.5"><span className="inline-block h-3 w-5 rounded-sm border border-slate-300 bg-slate-100" />{t('Đã công bố')}</span>
          <span className="inline-flex items-center gap-1.5"><span className="tone-warn inline-block h-3 w-5 rounded-sm" />{t('Đã sửa riêng')}</span>
          <span className="inline-flex items-center gap-1.5"><House aria-hidden className="size-3.5" />{t('Chấm Online')}</span>
        </div>
        {canAssign ? (
          <Button variant="outline" size="sm" aria-pressed={panelOpen} onClick={togglePanel} className={cn('hidden lg:inline-flex', panelOpen && 'border-primary bg-primary-soft text-primary')}><PanelRight />{t('Ca mẫu')}</Button>
        ) : null}
      </div>
      <div className={cn('grid grid-cols-[minmax(0,1fr)] items-start gap-4', showPanel && 'lg:grid-cols-[minmax(0,1fr)_280px]')}>
        <DataBlock query={query} rows={8}>
          {(matrix) => {
            const groups = [...new Set(matrix.employees.map((e) => e.departmentName))].map((name) => ({ name, people: matrix.employees.filter((e) => e.departmentName === name) }));
            return (
              <div ref={frame} className="bg-card max-h-[calc(100dvh-13rem)] overflow-auto md:max-h-[calc(100dvh-14.5rem)] rounded-xl border shadow-xs">
                <table className="w-full border-separate border-spacing-0 text-sm">
                  <thead>
                    <tr>
                      <th className="bg-muted sticky top-0 left-0 z-30 min-w-40 md:min-w-56 border-r border-b px-3 py-2 text-left text-xs font-semibold">{t('Nhân viên')}</th>
                      {matrix.days.map((d) => {
                        const today = d.date === todayText();
                        return (
                          <th key={d.date} data-today={today || undefined} className={cn('sticky top-0 z-20 min-w-[84px] border-b px-1 py-1.5 text-center text-xs font-medium', today ? 'bg-primary-soft text-primary' : d.type === 'WORK' ? 'bg-muted' : 'bg-muted text-destructive/80')}>
                            <div className="num text-sm font-semibold">{Number(d.date.slice(8, 10))}</div>
                            <div>{weekdayOf(d.date)}</div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {groups.map((group) => (
                      <GroupRows
                        key={group.name}
                        name={group.name}
                        people={group.people}
                        matrix={matrix}
                        overCell={overCell}
                        canDrop={canAssign || canEditDay}
                        isDraftCell={isDraftCell}
                        onOver={setOverCell}
                        onDrop={drop}
                        onDragStart={dragStart}
                        onOpen={openCell}
                      />
                    ))}
                  </tbody>
                </table>
                {!matrix.employees.length ? <p className="text-muted-foreground p-6 text-center">{t('Không có nhân viên trong phạm vi đang xem.')}</p> : null}
              </div>
            );
          }}
        </DataBlock>
        {showPanel ? <TemplatePanel templates={templates.data ?? []} shifts={shifts.data ?? []} onDragStart={dragStart} onTrash={trash} /> : null}
      </div>

      <FormDialog
        open={Boolean(picking)}
        onOpenChange={() => setPicking(null)}
        title={t('Phân ca ngày {date}', { date: picking ? fmtDay(picking.date) : '' })}
        description={`${picking?.name ?? ''}. ${picking?.draft ? t('Bỏ trống để xóa ca nháp.') : t('Ngày đã công bố: lưu là áp dụng ngay và báo cho nhân viên. Bỏ trống để đặt ngày nghỉ.')}`}
        busy={save.isPending || punchMode.isPending}
        initial={{
          ...(picking?.shiftIds.length === 1 ? { shiftId: String(picking.shiftIds[0]) } : {}),
          ...(picking && templateOf(picking.shiftIds) ? { dayTemplateId: String(templateOf(picking.shiftIds)!.id) } : {}),
          punchMode: picking?.online ? 'ONLINE' : 'DEFAULT',
        }}
        fields={[
          { name: 'dayTemplateId', label: t('Mẫu ca trong ngày'), type: 'select', options: templateOptions },
          { name: 'shiftId', label: t('Hoặc một ca'), type: 'select', options: shiftOptions, when: (v) => !v.dayTemplateId },
          ...(canEditDay ? [{ name: 'punchMode', label: t('Hình thức chấm'), type: 'select' as const, required: true, options: PUNCH_MODES, help: t('Online: ngày này chấm Online, không cần đơn Làm việc từ xa') }] : []),
        ]}
        onSubmit={async (v) => {
          if (!picking) return;
          const { employeeId, date, draft } = picking;
          const online = v.punchMode === 'ONLINE';
          // Chỉ đổi hình thức chấm thì không lưu lại ca, để ngày đã xuất bản không bị tính là sửa ca.
          const shiftIds = v.shiftId ? [Number(v.shiftId)] : [];
          const chosen = v.dayTemplateId ? (templates.data ?? []).find((item) => item.id === Number(v.dayTemplateId))?.shifts.map((s) => s.id) ?? [] : shiftIds;
          // Ô nhiều ca không khớp mẫu nào thì hộp thoại không hiện được ca hiện tại: bỏ trống là giữ nguyên (xóa bằng cách kéo vào thùng rác).
          const unknown = picking.shiftIds.length > 1 && !templateOf(picking.shiftIds) && !v.dayTemplateId && !v.shiftId;
          const sameShifts = unknown || idsKey(chosen) === idsKey(picking.shiftIds);
          const modeChanged = canEditDay && online !== picking.online;
          if (sameShifts) return modeChanged ? punchMode.mutate({ employeeId, date, online }) : setPicking(null);
          // Ô nháp chưa báo nhân viên nên đặt hình thức chấm riêng; ngày đã xuất bản gửi kèm để chỉ có một thông báo.
          if (modeChanged && draft) await punchMode.mutateAsync({ employeeId, date, online });
          save.mutate({ employeeId, date, draft, ...(modeChanged && !draft ? { online } : {}), ...(v.dayTemplateId ? { dayTemplateId: Number(v.dayTemplateId) } : { shiftIds }) });
        }}
      />
      <FormDialog
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        title={t('Phân ca hàng loạt')}
        wide
        submitLabel={t('Xem trước')}
        busy={bulkPreview.isPending}
        initial={{ from, to, onConflict: 'SKIP', weekdays: [], employeeIds: [], departmentIds: [] }}
        fields={[
          { name: 'scheduleTemplateId', label: t('Mẫu lịch làm việc'), type: 'select', options: (scheduleTemplates ?? []).map((item) => ({ value: String(item.id), label: item.name })) },
          { name: 'dayTemplateId', label: t('Hoặc mẫu ca trong ngày'), type: 'select', options: templateOptions },
          { name: 'from', label: t('Từ ngày'), type: 'date', required: true },
          { name: 'to', label: t('Đến ngày'), type: 'date', required: true },
          { name: 'weekdays', label: t('Các thứ trong tuần'), type: 'multi', options: WEEKDAYS, help: t('Bỏ trống là mọi ngày') },
          { name: 'employeeIds', label: t('Nhân viên@@menu'), type: 'multi', options: people },
          { name: 'departmentIds', label: t('Hoặc cả phòng ban'), type: 'multi', options: departments },
          { name: 'onConflict', label: t('Ngày đã có lịch'), type: 'select', required: true, options: [{ value: 'SKIP', label: t('Bỏ qua') }, { value: 'OVERWRITE', label: t('Ghi đè') }] },
        ]}
        onSubmit={(v) =>
          bulkPreview.mutate({
            ...v,
            weekdays: (v.weekdays as string[]).map(Number),
            employeeIds: (v.employeeIds as string[]).map(Number),
            departmentIds: (v.departmentIds as string[]).map(Number),
          })
        }
      />
      <FormDialog
        open={punchModeOpen}
        onOpenChange={setPunchModeOpen}
        title={t('Đặt hình thức chấm')}
        description={t('Ngày đã chốt công hoặc ngoài thời gian làm việc được bỏ qua.')}
        wide
        submitLabel={t('Áp dụng')}
        busy={bulkPunchMode.isPending}
        initial={{ from, to, weekdays: [], employeeIds: [], departmentIds: [], punchMode: 'ONLINE' }}
        fields={[
          { name: 'punchMode', label: t('Hình thức chấm'), type: 'select', required: true, options: PUNCH_MODES },
          { name: 'from', label: t('Từ ngày'), type: 'date', required: true },
          { name: 'to', label: t('Đến ngày'), type: 'date', required: true },
          { name: 'weekdays', label: t('Các thứ trong tuần'), type: 'multi', options: WEEKDAYS, help: t('Bỏ trống là mọi ngày') },
          { name: 'employeeIds', label: t('Nhân viên@@menu'), type: 'multi', options: people },
          { name: 'departmentIds', label: t('Hoặc cả phòng ban'), type: 'multi', options: departments },
        ]}
        onSubmit={(v) =>
          bulkPunchMode.mutate({
            from: v.from,
            to: v.to,
            online: v.punchMode === 'ONLINE',
            weekdays: (v.weekdays as string[]).map(Number),
            employeeIds: (v.employeeIds as string[]).map(Number),
            departmentIds: (v.departmentIds as string[]).map(Number),
          })
        }
      />
      <FormDialog open={Boolean(preview)} onOpenChange={() => setPreview(null)} title={t('Xem trước phân ca')} fields={[]} submitLabel={t('Xác nhận')} busy={bulkCommit.isPending} onSubmit={() => bulkCommit.mutate()}>
        <p>
          {t('Tạo mới')} <b className="num">{preview?.summary.created}</b> {t('ngày, thay thế')} <b className="num">{preview?.summary.replaced}</b> {t('ngày, bỏ qua')} <b className="num">{preview?.summary.skipped.length}</b> {t('ngày.')}
        </p>
        {preview?.summary.warning ? <StatusBadge tone="warn" label={t('Khoảng ngày dài hơn ngưỡng cảnh báo')} /> : null}
        {preview?.summary.skipped.length ? (
          <ul className="text-muted-foreground max-h-40 overflow-y-auto text-xs">
            {preview.summary.skipped.slice(0, 30).map((s, i) => (
              <li key={i}>{fmtDay(s.date)}: {s.reason}</li>
            ))}
          </ul>
        ) : null}
      </FormDialog>
    </>
  );
}

interface GroupProps {
  name: string;
  people: Employee[];
  matrix: Matrix;
  overCell: string | null;
  canDrop: boolean;
  isDraftCell: (cells: Cell[]) => boolean;
  onOver: (key: string | null) => void;
  onDrop: (event: DragEvent, employee: Employee, date: string, cells: Cell[]) => void;
  onDragStart: (event: DragEvent, payload: DragPayload) => void;
  onOpen: (employee: Employee, date: string, cells: Cell[], online: boolean) => void;
}

// Một phòng ban: dòng tiêu đề kèm số người, rồi mỗi nhân viên một dòng.
function GroupRows({ name, people, matrix, overCell, canDrop, isDraftCell, onOver, onDrop, onDragStart, onOpen }: GroupProps) {
  return (
    <>
      <tr>
        <td colSpan={matrix.days.length + 1} className="bg-muted/60 border-b px-3 py-1.5 text-xs font-semibold">
          <span className="sticky left-3">
            {name} <span className="text-muted-foreground font-normal">{t('· {n} người', { n: people.length })}</span>
          </span>
        </td>
      </tr>
      {people.map((employee) => {
        const shiftDays = matrix.days.filter((d) => (matrix.cells[`${employee.id}:${d.date}`] ?? []).length).length;
        return (
          <tr key={employee.id} className="group/row">
            <td className="bg-card sticky left-0 z-10 border-r border-b px-3 py-2 max-md:max-w-40">
              <div className="flex items-center gap-2.5">
                <PersonAvatar name={employee.fullName} className="size-8 text-xs max-md:hidden" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{employee.fullName}</div>
                  <div className="text-muted-foreground truncate text-xs">
                    <span className="code">{employee.code}</span>, {employee.mode === 'FIXED' ? t('Cố định') : t('Theo ca')}
                  </div>
                </div>
                <span className="num text-muted-foreground text-xs" title={t('Số ngày có ca trong tháng')}>{shiftDays}</span>
              </div>
            </td>
            {matrix.days.map((day) => {
              const key = `${employee.id}:${day.date}`;
              const cells = matrix.cells[key] ?? [];
              const draft = isDraftCell(cells);
              const online = matrix.online.includes(key);
              return (
                <td
                  key={day.date}
                  onDragOver={
                    canDrop
                      ? (e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = e.ctrlKey ? 'copy' : 'move';
                          onOver(key);
                        }
                      : undefined
                  }
                  onDragLeave={() => onOver(null)}
                  onDrop={canDrop ? (e) => onDrop(e, employee, day.date, cells) : undefined}
                  onClick={canDrop ? () => onOpen(employee, day.date, cells, online) : undefined}
                  className={cn(
                    'h-14 border-b border-l p-1 align-middle transition-colors duration-100',
                    day.type !== 'WORK' && 'bg-muted/50',
                    canDrop && 'hover:bg-primary-soft/60 cursor-pointer',
                    overCell === key && 'bg-primary-soft outline-primary outline-2 -outline-offset-2 outline-dashed',
                  )}
                >
                  {online ? (
                    <div className="text-primary mb-0.5 flex items-center justify-center gap-1 text-[11px] leading-none font-medium" title={t('Hình thức chấm: Online')}>
                      <House aria-hidden className="size-3" />Online
                    </div>
                  ) : null}
                  {cells.length ? (
                    <div
                      draggable={canDrop}
                      onDragStart={(e) => onDragStart(e, { kind: 'cell', employeeId: employee.id, date: day.date, draft, shiftIds: cells.map((c) => c.shiftId) })}
                      className={cn('space-y-0.5', canDrop && 'cursor-grab active:cursor-grabbing')}
                    >
                      {cells.map((c) => (
                        <ShiftChip key={c.shiftId} cell={c} />
                      ))}
                    </div>
                  ) : null}
                </td>
              );
            })}
          </tr>
        );
      })}
    </>
  );
}
