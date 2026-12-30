import { CalendarCheck, CalendarDays, Clock, Download, Hash, Table2, Timer, UserCheck, UserX } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { t } from '@i18n';
import { ConfirmDialog, FilterBar, FilterSelect, FormDialog, ReasonDialog, type FormValues } from '@/components/data/form';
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
  // Bán thời gian tính theo ca: ca chuẩn theo lịch, ca thực tế gồm ca đi làm, ca lễ, ca nghỉ có lương. Các cột công của họ bằng 0.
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

const HEADERS = [t('Chuẩn'), t('Làm việc'), t('Lễ'), t('Nghỉ có lương'), t('Không lương'), t('Thực tế'), t('Muộn'), t('Sớm'), t('Thiếu'), t('Vắng'), t('Làm thêm (giờ)')];

type View = MatrixMode | 'SUMMARY';
const VIEWS = [
  { value: 'TIME', label: t('Giờ chấm công'), icon: Clock },
  { value: 'SHIFT', label: t('Ca'), icon: CalendarDays },
  { value: 'WORK', label: t('Công ngày'), icon: Hash },
  { value: 'SUMMARY', label: t('Tổng hợp'), icon: Table2 },
];

// F17.3, F17.4: chi tiết một ngày kèm thao tác sửa của HR, mở từ bảng chấm công hoặc lịch của nhân viên.
function TimesheetDay({ employeeId, date, onClose }: { employeeId: number; date: string | null; onClose: () => void }) {
  const { can } = useAuth();
  const [editing, setEditing] = useState(false);
  const [adjusting, setAdjusting] = useState<DayDetail | null>(null);
  const edit = useAction((values: FormValues) => api.put('/att/timesheet/cell', { ...values, employeeId, date }), {
    refresh: '/att/timesheet',
    success: t('Đã sửa ô bảng công.'),
    onDone: () => setEditing(false),
  });
  const direct = useAction((values: FormValues) => api.post('/att/adjustments/direct', { ...values, employeeId, date: adjusting?.date }), {
    refresh: '/att',
    success: t('Đã điều chỉnh chấm công.'),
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
              <Button variant="outline" onClick={() => setEditing(true)}>{t('Sửa ô bảng công')}</Button>
              {can('att.adjustment', 'update') && detail.shifts.length ? <Button variant="outline" onClick={() => setAdjusting(detail)}>{t('Điều chỉnh trực tiếp')}</Button> : null}
            </div>
          ) : null
        }
      />
      <AdjustmentDialog detail={adjusting} title={t('HR điều chỉnh trực tiếp')} description={t('Tạo lượt chấm nguồn Điều chỉnh, lượt chấm thô không bị sửa.')} busy={direct.isPending} onClose={() => setAdjusting(null)} onSubmit={(v) => direct.mutate(v)} />
      <FormDialog
        open={editing}
        onOpenChange={setEditing}
        title={t('Sửa ô bảng công')}
        description={t('Giá trị hệ thống vẫn được giữ lại để đối chiếu.')}
        busy={edit.isPending}
        initial={{ field: 'WORK' }}
        fields={[
          { name: 'field', label: t('Ô'), type: 'select', required: true, options: [{ value: 'WORK', label: t('Công ngày') }, { value: 'OT', label: t('Làm thêm (giờ)') }] },
          { name: 'value', label: t('Giá trị mới'), type: 'number', step: '0.01', required: true },
          { name: 'reason', label: t('Lý do'), type: 'textarea', required: true },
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
            <DialogDescription>{t('{from} đến {to}.', { from: fmtDate(range.from), to: fmtDate(range.to) })}</DialogDescription>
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
            <th className="bg-card sticky left-0 z-10 p-2 text-left font-normal">{t('Nhân viên')}</th>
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
                {r.workType === 'PART_TIME' ? <span className="ml-2"><StatusBadge tone="info" label={t('Bán thời gian')} /></span> : null}
                {r.needsReview ? <span className="ml-2"><StatusBadge tone="warn" label={t('Cần xem lại')} /></span> : null}
              </td>
              {r.workType === 'PART_TIME' ? (
                <>
                  <td className="num p-2 text-right">{t('{standardShifts} ca', { standardShifts: r.standardShifts })}</td>
                  <td colSpan={4} className="text-muted-foreground p-2 text-center text-xs">{t('Tính theo ca, gồm ca lễ và nghỉ có lương')}</td>
                  <td className="num p-2 text-right font-medium">{t('{workedShifts} ca', { workedShifts: r.workedShifts })}</td>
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
  const close = useAction(() => api.post(`/att/periods/${period?.id}/close`), { refresh, success: t('Đã chốt kỳ công.'), onDone: () => setClosing(false) });
  const reopen = useAction((reason: string) => api.post(`/att/periods/${period?.id}/reopen`, { reason }), { refresh, success: t('Đã mở lại kỳ công.'), onDone: () => setReopening(false) });

  // Dữ liệu cả kỳ đã có sẵn nên lọc ngay tại chỗ: gõ tới đâu ra tới đó, bảng không nháy và không gọi API mỗi ký tự.
  const keyword = fold(q.trim());
  const matches = (r: { code: string; fullName: string }) => fold(`${r.code} ${r.fullName}`).includes(keyword);
  const rows = (query.data ?? []).filter(matches);
  const sum = (pick: (r: SheetRow) => number) => fmtNumber(rows.reduce((total, r) => total + pick(r), 0));
  const options = (periods.data ?? []).map((p) => ({ value: String(p.id), label: `${fmtDate(p.startDate)} – ${fmtDate(p.endDate)}` }));

  return (
    <>
      <PageHeader
        title={t('Bảng công')}
        note={period ? <span className="flex items-center gap-2">{t('{startDate} đến {endDate}', { startDate: fmtDate(period.startDate), endDate: fmtDate(period.endDate) })} <StatusBadge code={period.status} /></span> : undefined}
        actions={
          <>
            {can('att.closing', 'update') && period?.status === 'OPEN' && (period.confirmOpenedAt || period.endDate < todayText()) ? (
              <Button variant="outline" onClick={() => setReviewing(true)}>{period.confirmOpenedAt ? t('Theo dõi xác nhận') : t('Mở xác nhận bảng công')}</Button>
            ) : null}
            {can('att.closing', 'update') && period?.status === 'OPEN' ? <Button onClick={() => setClosing(true)}>{t('Chốt kỳ')}</Button> : null}
            {can('att.closing', 'update') && period?.status === 'CLOSED' ? <Button variant="outline" onClick={() => setReopening(true)}>{t('Mở lại')}</Button> : null}
          </>
        }
      />
      <FilterBar>
        <FilterSelect value={periodId} onChange={setPeriodId} options={options} placeholder={t('Kỳ hiện tại')} className="w-60" />
        <FilterSelect value={departmentId} onChange={setDepartmentId} options={departments} placeholder={t('Tất cả phòng ban')} />
        <FilterSelect value={workType} onChange={setWorkType} options={toOptions(WORK_TYPES)} placeholder={t('Mọi loại hình')} />
        <Input className="h-8 w-full sm:w-60" placeholder={t('Tìm theo tên, mã')} aria-label={t('Tìm nhân viên')} value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="flex flex-wrap items-center gap-2 max-sm:col-span-2 max-sm:justify-between sm:ml-auto">
          {/* Xuất đúng phần đang lọc nên đứng cùng bộ lọc. */}
          {can('att.export') ? (
            <Button variant="outline" asChild>
              <a href={`/api${withQuery('/att/timesheet/export', { ...range, departmentId, workType, q })}`}><Download />{t('Xuất Excel')}</a>
            </Button>
          ) : null}
          <ViewSwitch value={view} onChange={(value) => setView(value as View)} options={VIEWS} />
        </div>
      </FilterBar>
      <div className="space-y-4">
        <KpiStrip
          items={[
            { label: t('Công chuẩn'), value: sum((r) => r.standard), note: t('toàn thời gian'), icon: CalendarCheck, tone: 'info' },
            { label: t('Công thực tế'), value: sum((r) => r.actual), note: t('toàn thời gian'), icon: UserCheck, tone: 'good' },
            ...(rows.some((r) => r.workType === 'PART_TIME') ? [{ label: t('Ca bán thời gian'), value: sum((r) => r.workedShifts), note: t('/ {sum} ca chuẩn', { sum: sum((r) => r.standardShifts) }), icon: Hash, tone: 'off' as const }] : []),
            { label: t('Thiếu chấm công'), value: sum((r) => r.missing), note: t('ca'), icon: UserX, tone: 'bad' },
            { label: t('Làm thêm giờ'), value: sum((r) => r.ot.WORKDAY + r.ot.WEEKEND + r.ot.HOLIDAY), note: t('giờ'), icon: Timer, tone: 'off' },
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
        title={t('Chốt kỳ công')}
        confirmLabel={t('Xác nhận chốt')}
        busy={close.isPending}
        onConfirm={() => close.mutate()}
        description={
          preview.data ? (
            <ul className="list-outside list-disc space-y-1 pl-5 text-left">
              <li>{t('{shiftChanges} yêu cầu đang chờ duyệt sẽ chuyển sang Hết hạn.', { shiftChanges: preview.data.pending.shiftChanges + preview.data.pending.adjustments + preview.data.pending.ot + preview.data.pending.leaveOnsite })}</li>
              <li>{t('{missingShifts} ca còn thiếu chấm công hoặc vắng mặt.', { missingShifts: preview.data.missingShifts })}</li>
              {preview.data.confirmation.opened ? (
                <li>
                  {t('{CONFIRMED}/{total} người đã xác nhận bảng công', { CONFIRMED: preview.data.confirmation.counts.CONFIRMED, total: preview.data.confirmation.total })}
                  {preview.data.confirmation.openFeedback ? t(', còn {openFeedback} phản hồi báo sai chưa xử lý', { openFeedback: preview.data.confirmation.openFeedback }) : ''}{t('. Người chưa xác nhận được coi như đồng ý.')}
                </li>
              ) : (
                <li>{t('Chưa mở xác nhận bảng công cho kỳ này.')}</li>
              )}
              <li>{t('Sau khi chốt không sửa được dữ liệu trong kỳ. Muốn sửa phải Mở lại kỳ công và ghi lý do.')}</li>
            </ul>
          ) : (
            t('Đang kiểm tra dữ liệu kỳ công.')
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
      <ReasonDialog open={reopening} onOpenChange={setReopening} title={t('Mở lại kỳ công')} submitLabel={t('Mở lại')} busy={reopen.isPending} onSubmit={(reason) => reopen.mutate(reason)} />
    </>
  );
}
