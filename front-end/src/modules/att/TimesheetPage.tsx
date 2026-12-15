import { CalendarCheck, CalendarDays, Clock, Hash, Table2, Timer, UserCheck, UserX } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ConfirmDialog, FilterSelect, FormDialog, ReasonDialog, type FormValues } from '@/components/data/form';
import { DataBlock, KpiStrip, PageHeader, Panel, StatusBadge, ViewSwitch } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { api, withQuery } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate, fmtNumber, fold, monthRange, todayText } from '@/lib/format';
import { useAction, useFetch, useOptions } from '@/lib/hooks';
import { toOptions, WORK_TYPES } from '@/lib/labels';
import { ConfirmationReview, type ConfirmPeriod } from './Confirmation';
import { MonthCalendar } from './MyAttendancePage';
import { AdjustmentDialog, DayDetailDialog, ToneLegend, type CalendarDay, type DayDetail } from './shared';
import { TimesheetMatrix, type MatrixData, type MatrixMode } from './TimesheetMatrix';

type Period = ConfirmPeriod;

interface SheetRow {
  employeeId: number;
  code: string;
  fullName: string;
  departmentName: string;
  workType: 'FULL_TIME' | 'PART_TIME';
  // Bán thời gian tính theo ca: ca chuẩn theo lịch trừ ngày lễ, ca thực tế là ca có chấm công. Các cột công của họ bằng 0.
  standardShifts: number;
  workedShifts: number;
  standard: number;
  worked: number;
  holiday: number;
  paidLeave: number;
  unpaidLeave: number;
  actual: number;
  lateCount: number;
  lateMinutes: number;
  earlyCount: number;
  earlyMinutes: number;
  missing: number;
  absent: number;
  ot: { WORKDAY: number; WEEKEND: number; HOLIDAY: number };
  needsReview: boolean;
}

interface Preview {
  pending: { shiftChanges: number; adjustments: number; ot: number; leaveOnsite: number };
  missingShifts: number;
  confirmation: { opened: boolean; total: number; counts: Record<'CONFIRMED' | 'FEEDBACK' | 'WAITING' | 'AUTO', number>; openFeedback: number };
}

const HEADERS = ['Chuẩn', 'Làm việc', 'Lễ', 'Nghỉ có lương', 'Không lương', 'Thực tế', 'Muộn', 'Sớm', 'Thiếu', 'Vắng', 'OT (giờ)'];

type View = MatrixMode | 'SUMMARY';
const VIEWS = [
  { value: 'TIME', label: 'Giờ chấm công', icon: Clock },
  { value: 'SHIFT', label: 'Ca', icon: CalendarDays },
  { value: 'WORK', label: 'Công ngày', icon: Hash },
  { value: 'SUMMARY', label: 'Tổng hợp', icon: Table2 },
];

// F17.3, F17.4: chi tiết một ngày kèm thao tác sửa của HR, mở từ bảng chấm công hoặc lịch của nhân viên.
function TimesheetDay({ employeeId, date, onClose }: { employeeId: number; date: string | null; onClose: () => void }) {
  const { can } = useAuth();
  const [editing, setEditing] = useState(false);
  const [adjusting, setAdjusting] = useState<DayDetail | null>(null);
  const edit = useAction((values: FormValues) => api.put('/att/timesheet/cell', { ...values, employeeId, date }), {
    refresh: '/att/timesheet',
    success: 'Đã sửa ô bảng công.',
    onDone: () => setEditing(false),
  });
  const direct = useAction((values: FormValues) => api.post('/att/adjustments/direct', { ...values, employeeId, date: adjusting?.date }), {
    refresh: '/att',
    success: 'Đã điều chỉnh chấm công.',
    onDone: () => setAdjusting(null),
  });
  return (
    <>
      <DayDetailDialog
        employeeId={employeeId}
        date={date}
        onClose={onClose}
        actions={(detail) =>
          can('att.timesheet', 'update') ? (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={() => setEditing(true)}>Sửa ô bảng công</Button>
              {can('att.adjustment', 'update') && detail.shifts.length ? <Button variant="outline" onClick={() => setAdjusting(detail)}>Điều chỉnh trực tiếp</Button> : null}
            </div>
          ) : null
        }
      />
      <AdjustmentDialog detail={adjusting} title="HR điều chỉnh trực tiếp" description="Tạo lượt chấm nguồn Điều chỉnh, lượt chấm thô không bị sửa." busy={direct.isPending} onClose={() => setAdjusting(null)} onSubmit={(v) => direct.mutate(v)} />
      <FormDialog
        open={editing}
        onOpenChange={setEditing}
        title="Sửa ô bảng công"
        description="Giá trị hệ thống vẫn được giữ lại để đối chiếu."
        busy={edit.isPending}
        initial={{ field: 'WORK' }}
        fields={[
          { name: 'field', label: 'Ô', type: 'select', required: true, options: [{ value: 'WORK', label: 'Công ngày' }, { value: 'OT', label: 'OT (giờ)' }] },
          { name: 'value', label: 'Giá trị mới', type: 'number', step: '0.01', required: true },
          { name: 'reason', label: 'Lý do', type: 'textarea', required: true },
        ]}
        onSubmit={(v) => edit.mutate(v)}
      />
    </>
  );
}

function EmployeeCalendar({ row, range, onClose }: { row: SheetRow; range: { from: string; to: string }; onClose: () => void }) {
  const [day, setDay] = useState<string | null>(null);
  const query = useFetch<CalendarDay[]>(`/att/timesheet/calendar/${row.employeeId}`, range);
  return (
    <>
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>{row.fullName}</DialogTitle>
            <DialogDescription>{fmtDate(range.from)} đến {fmtDate(range.to)}. Bấm vào ngày để xem giải thích.</DialogDescription>
          </DialogHeader>
          <DataBlock query={query} rows={5}>{(days) => <MonthCalendar days={days} onPick={setDay} />}</DataBlock>
          <ToneLegend />
        </DialogContent>
      </Dialog>
      <TimesheetDay employeeId={row.employeeId} date={day} onClose={() => setDay(null)} />
    </>
  );
}

// F17.1: mỗi nhân viên một dòng, bấm dòng để mở lịch của người đó.
function SummaryTable({ rows, onPick }: { rows: SheetRow[]; onPick: (row: SheetRow) => void }) {
  return (
    <div className="overflow-auto">
      <table className="w-full min-w-[1060px]">
        <thead>
          <tr className="text-muted-foreground text-xs">
            <th className="bg-card sticky left-0 z-10 p-2 text-left font-normal">Nhân viên</th>
            {HEADERS.map((h) => (
              <th key={h} className="p-2 text-right font-normal">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.employeeId} onClick={() => onPick(r)} className="border-rule hover:bg-accent cursor-pointer border-t">
              <td className="bg-card sticky left-0 z-10 p-2">
                <span className="font-medium">{r.fullName}</span> <span className="code text-muted-foreground">{r.code}</span>
                {r.workType === 'PART_TIME' ? <span className="ml-2"><StatusBadge tone="info" label="Bán thời gian" /></span> : null}
                {r.needsReview ? <span className="ml-2"><StatusBadge tone="warn" label="Cần xem lại" /></span> : null}
              </td>
              {r.workType === 'PART_TIME' ? (
                <>
                  <td className="num p-2 text-right">{r.standardShifts} ca</td>
                  <td colSpan={4} className="text-muted-foreground p-2 text-center text-xs">Tính theo ca có chấm công</td>
                  <td className="num p-2 text-right font-medium">{r.workedShifts} ca</td>
                </>
              ) : (
                <>
                  {[r.standard, r.worked, r.holiday, r.paidLeave, r.unpaidLeave].map((v, i) => <td key={i} className="num p-2 text-right">{fmtNumber(v)}</td>)}
                  <td className="num p-2 text-right font-medium">{fmtNumber(r.actual)}</td>
                </>
              )}
              <td className="num p-2 text-right">{r.lateCount} <span className="text-muted-foreground text-xs">{r.lateMinutes}p</span></td>
              <td className="num p-2 text-right">{r.earlyCount} <span className="text-muted-foreground text-xs">{r.earlyMinutes}p</span></td>
              <td className="num p-2 text-right">{r.missing}</td>
              <td className="num p-2 text-right">{r.absent}</td>
              <td className="num p-2 text-right">{fmtNumber(r.ot.WORKDAY + r.ot.WEEKEND + r.ot.HOLIDAY)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TimesheetPage() {
  const { can } = useAuth();
  const [view, setView] = useState<View>('TIME');
  const [periodId, setPeriodId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [workType, setWorkType] = useState('');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<SheetRow | null>(null);
  const [picked, setPicked] = useState<{ employeeId: number; date: string } | null>(null);
  const [closing, setClosing] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [params, setParams] = useSearchParams();
  const [reviewing, setReviewing] = useState(params.get('xem') === 'xac-nhan');
  const periods = useFetch<Period[]>('/att/periods');
  const departments = useOptions('/departments', { status: 'ACTIVE' });
  const period = periods.data?.find((p) => String(p.id) === periodId) ?? periods.data?.find((p) => p.startDate <= todayText() && p.endDate >= todayText()) ?? periods.data?.[0];
  // Link trong thông báo phản hồi mở thẳng đợt xác nhận đang mở, dù đang xem kỳ nào.
  const confirmPeriod = params.get('xem') === 'xac-nhan' ? (periods.data?.find((p) => p.status === 'OPEN' && p.confirmOpenedAt) ?? period) : period;
  const range = period ? { from: period.startDate, to: period.endDate } : monthRange(todayText());
  const query = useFetch<SheetRow[]>('/att/timesheet', { ...range, departmentId, workType });
  const matrix = useFetch<MatrixData>(view === 'SUMMARY' ? null : '/att/timesheet/matrix', { ...range, departmentId, workType });
  const preview = useFetch<Preview>(closing && period ? `/att/periods/${period.id}/preview` : null);
  const refresh = ['/att', '/lvo', '/home'];
  const close = useAction(() => api.post(`/att/periods/${period?.id}/close`), { refresh, success: 'Đã chốt kỳ công.', onDone: () => setClosing(false) });
  const reopen = useAction((reason: string) => api.post(`/att/periods/${period?.id}/reopen`, { reason }), { refresh, success: 'Đã mở chốt kỳ công.', onDone: () => setReopening(false) });

  // Dữ liệu cả kỳ đã có sẵn nên lọc ngay tại chỗ: gõ tới đâu ra tới đó, bảng không nháy và không gọi API mỗi ký tự.
  const keyword = fold(q.trim());
  const matches = (r: { code: string; fullName: string }) => fold(`${r.code} ${r.fullName}`).includes(keyword);
  const rows = (query.data ?? []).filter(matches);
  const sum = (pick: (r: SheetRow) => number) => fmtNumber(rows.reduce((total, r) => total + pick(r), 0));
  const options = (periods.data ?? []).map((p) => ({ value: String(p.id), label: `${fmtDate(p.startDate)} – ${fmtDate(p.endDate)}` }));

  return (
    <>
      <PageHeader
        title="Bảng công"
        note={period ? <span className="flex items-center gap-2">{fmtDate(period.startDate)} đến {fmtDate(period.endDate)} <StatusBadge code={period.status} /></span> : undefined}
        actions={
          <>
            {can('att.export') ? (
              <Button variant="outline" asChild>
                <a href={`/api${withQuery('/att/timesheet/export', { ...range, departmentId, workType, q })}`}>Xuất Excel</a>
              </Button>
            ) : null}
            {can('att.closing', 'update') && period?.status === 'OPEN' && (period.confirmOpenedAt || period.endDate < todayText()) ? (
              <Button variant="outline" onClick={() => setReviewing(true)}>{period.confirmOpenedAt ? 'Theo dõi xác nhận' : 'Mở xác nhận bảng công'}</Button>
            ) : null}
            {can('att.closing', 'update') && period?.status === 'OPEN' ? <Button onClick={() => setClosing(true)}>Chốt kỳ</Button> : null}
            {can('att.closing', 'update') && period?.status === 'CLOSED' ? <Button variant="outline" onClick={() => setReopening(true)}>Mở chốt</Button> : null}
          </>
        }
      />
      <div className="mb-3 flex flex-wrap gap-2">
        <FilterSelect value={periodId} onChange={setPeriodId} options={options} placeholder="Kỳ hiện tại" className="w-60" />
        <FilterSelect value={departmentId} onChange={setDepartmentId} options={departments} placeholder="Tất cả phòng ban" />
        <FilterSelect value={workType} onChange={setWorkType} options={toOptions(WORK_TYPES)} placeholder="Mọi hình thức" />
        <Input className="h-8 w-full sm:w-60" placeholder="Tìm theo tên, mã" aria-label="Tìm nhân viên" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="sm:ml-auto"><ViewSwitch value={view} onChange={(value) => setView(value as View)} options={VIEWS} /></div>
      </div>
      <div className="space-y-4">
        <KpiStrip
          items={[
            { label: 'Công chuẩn', value: sum((r) => r.standard), note: 'toàn thời gian', icon: CalendarCheck, tone: 'info' },
            { label: 'Công thực tế', value: sum((r) => r.actual), note: 'toàn thời gian', icon: UserCheck, tone: 'good' },
            ...(rows.some((r) => r.workType === 'PART_TIME') ? [{ label: 'Ca bán thời gian', value: sum((r) => r.workedShifts), note: `/ ${sum((r) => r.standardShifts)} ca chuẩn`, icon: Hash, tone: 'off' as const }] : []),
            { label: 'Thiếu chấm công', value: sum((r) => r.missing), note: 'ca', icon: UserX, tone: 'bad' },
            { label: 'OT', value: sum((r) => r.ot.WORKDAY + r.ot.WEEKEND + r.ot.HOLIDAY), note: 'giờ', icon: Timer, tone: 'off' },
          ]}
        />
        <Panel className="p-0">
          {view === 'SUMMARY' ? (
            <DataBlock query={query} rows={8}>{() => <SummaryTable rows={rows} onPick={setSelected} />}</DataBlock>
          ) : (
            <DataBlock query={matrix} rows={8}>
              {(data) => <TimesheetMatrix data={{ ...data, rows: data.rows.filter(matches) }} mode={view} onPick={(row, date) => setPicked({ employeeId: row.employeeId, date })} />}
            </DataBlock>
          )}
        </Panel>
      </div>
      {selected ? <EmployeeCalendar row={selected} range={range} onClose={() => setSelected(null)} /> : null}
      <TimesheetDay employeeId={picked?.employeeId ?? 0} date={picked?.date ?? null} onClose={() => setPicked(null)} />
      <ConfirmDialog
        open={closing}
        onOpenChange={setClosing}
        title="Chốt kỳ công"
        confirmLabel="Xác nhận chốt"
        busy={close.isPending}
        onConfirm={() => close.mutate()}
        description={
          preview.data ? (
            <ul className="list-inside list-disc space-y-1">
              <li>{preview.data.pending.shiftChanges + preview.data.pending.adjustments + preview.data.pending.ot + preview.data.pending.leaveOnsite} yêu cầu đang chờ duyệt sẽ chuyển sang Hết hạn.</li>
              <li>{preview.data.missingShifts} ca còn thiếu chấm công hoặc vắng mặt.</li>
              {preview.data.confirmation.opened ? (
                <li>
                  {preview.data.confirmation.counts.CONFIRMED}/{preview.data.confirmation.total} người đã xác nhận bảng công
                  {preview.data.confirmation.openFeedback ? `, còn ${preview.data.confirmation.openFeedback} phản hồi báo sai chưa xử lý` : ''}. Người chưa xác nhận được coi như đồng ý.
                </li>
              ) : (
                <li>Chưa mở xác nhận bảng công cho kỳ này.</li>
              )}
              <li>Sau khi chốt không thể thay đổi dữ liệu trong kỳ.</li>
            </ul>
          ) : (
            'Đang kiểm tra dữ liệu kỳ công.'
          )
        }
      />
      {confirmPeriod && can('att.closing') ? (
        <ConfirmationReview
          period={confirmPeriod}
          open={reviewing}
          onOpenChange={(open) => {
            setReviewing(open);
            if (!open && params.get('xem')) setParams({}, { replace: true });
          }}
          onPickDay={(employeeId, date) => setPicked({ employeeId, date })}
        />
      ) : null}
      <ReasonDialog open={reopening} onOpenChange={setReopening} title="Mở chốt kỳ công" submitLabel="Mở chốt" busy={reopen.isPending} onSubmit={(reason) => reopen.mutate(reason)} />
    </>
  );
}
