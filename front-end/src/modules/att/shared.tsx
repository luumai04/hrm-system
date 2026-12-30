import { useState } from 'react';
import { t } from '@i18n';
import { FormDialog, type Field, type FormValues } from '@/components/data/form';
import { Dash, StatusBadge } from '@/components/data/page';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { fileUrl } from '@/lib/api';
import { fmtDate, fmtDateTime, fmtNumber, fmtTime, weekdayOf } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import { DAY_TYPES, PUNCH_SOURCES, statusLabel, type Tone } from '@/lib/labels';
import { cn } from '@/lib/utils';

export interface CalendarDay {
  date: string;
  type: string;
  future: boolean;
  plannedShifts: string[];
  // Từ đầu ca sớm nhất đến cuối ca muộn nhất theo lịch đã công bố.
  plannedTime: { start: string; end: string } | null;
  shifts: { code: string; checkIn: string | null; checkOut: string | null; status: string; final: boolean; onsite: boolean; adjusted: boolean; leaveCode: string | null }[];
  workValue: number;
  unit: 'WORK' | 'SHIFT';
  edited: boolean;
  otHours: number;
  tone: DayTone;
}

// 5 trạng thái ngày công theo F17.2, thêm 'pending' là có ca nhưng chưa tính; 'info' chỉ dùng cho giao diện, không phải trạng thái công.
export type DayTone = Exclude<Tone, 'info'> | 'pending';
export const toneLabels: Record<DayTone, string> = { good: t('Đủ công'), warn: t('Đi muộn, về sớm'), bad: t('Thiếu chấm công, vắng'), off: t('Nghỉ phép, lễ'), none: t('Không có ca'), pending: t('Chưa tính công') };

// Dải công: yếu tố riêng của sản phẩm, nhìn một giây biết tháng này ổn hay không (DESIGN.md). Khung hẹp thì xếp hai, ba hàng để luôn thấy đủ tháng.
export function AttendanceStrip({ days, onPick }: { days: CalendarDay[]; onPick?: (date: string) => void }) {
  return (
    <div className="@container">
      <div className="grid grid-cols-11 gap-0.5 pb-1 @2xs:grid-cols-16 @xl:flex" role="list" aria-label={t('Dải công trong kỳ')}>
        {days.map((day) => (
          <button
            key={day.date}
            type="button"
            role="listitem"
            title={`${weekdayOf(day.date)} ${fmtDate(day.date)}: ${day.future ? t('Chưa tới') : toneLabels[day.tone]}`}
            onClick={() => onPick?.(day.date)}
            className={cn('flex h-9 min-w-0 flex-1 flex-col items-center justify-center rounded-md text-[11px] leading-none', `tone-${day.tone}`, day.future && 'opacity-50')}
          >
            <span className="num">{Number(day.date.slice(8, 10))}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function ToneLegend() {
  return (
    <ul className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs">
      {(Object.keys(toneLabels) as DayTone[]).map((tone) => (
        <li key={tone} className="flex items-center gap-1">
          <span className={cn('size-3 rounded-sm', tone !== 'pending' && 'border-foreground/25 border', `tone-${tone}`)} />
          {toneLabels[tone]}
        </li>
      ))}
    </ul>
  );
}

interface DayDetail {
  date: string;
  type: string;
  shifts: { id: number; shiftId: number; shiftCode: string; shiftName: string; startTime: string; endTime: string; checkInCount: number; checkOutCount: number; checkIn: string | null; checkOut: string | null; lateMinutes: number; earlyMinutes: number; workValue: number; status: string; final: boolean; onsite: boolean; adjusted: boolean }[];
  // Ca theo lịch của ngày, có cả ngày chưa tới.
  scheduled: { id: number; code: string; name: string; startTime: string; endTime: string }[];
  punches: { id: number; at: string; source: string; ip: string | null; place: string | null; photoFileId: number | null }[];
  requests: { type: string; code: string; status: string }[];
  edits: { field: string; systemValue: number; value: number; actorName: string; reason: string; needsReview: boolean }[];
  adjustments: { request: { id: number; code: string; checkIn: string | null; checkOut: string | null; reason: string; status: string; createdBy: string }; shiftCode: string }[];
}

// Bấm ảnh thu nhỏ để xem nhanh, không rời trang đang xem.
export function PunchPhoto({ fileId, label }: { fileId: number; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-label={t('Xem ảnh chấm công {label}', { label })} onClick={() => setOpen(true)} className="flex-none cursor-pointer overflow-hidden rounded-md transition-opacity duration-150 hover:opacity-80">
        <img src={fileUrl(fileId)} alt="" loading="lazy" className="size-10 object-cover" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('Ảnh chấm công')}</DialogTitle>
            <DialogDescription>{label}</DialogDescription>
          </DialogHeader>
          <img src={fileUrl(fileId)} alt={t('Ảnh chấm công {label}', { label })} className="w-full rounded-lg" />
        </DialogContent>
      </Dialog>
    </>
  );
}

// F12.2, F17.3: giải thích một ngày công. Dùng chung cho nhân viên và HR.
export function DayDetailDialog({ employeeId, date, onClose, actions }: { employeeId: number; date: string | null; onClose: () => void; actions?: (detail: DayDetail) => React.ReactNode }) {
  const { data } = useFetch<DayDetail>(date ? `/att/timesheet/day/${employeeId}` : null, { date: date ?? undefined });
  return (
    <Dialog open={Boolean(date)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {date ? `${weekdayOf(date)}, ${fmtDate(date)}` : ''}
          </DialogTitle>
          <DialogDescription>{data ? DAY_TYPES[data.type] : ''}</DialogDescription>
        </DialogHeader>
        {data ? (
          <div className="space-y-4">
            <section>
              <h3 className="mb-1 font-medium">{t('Ca làm việc@@menu')}</h3>
              {data.shifts.length ? (
                <ul className="divide-rule divide-y">
                  {data.shifts.map((s) => (
                    <li key={s.id} className="py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span>
                          {s.shiftName} <span className="text-muted-foreground">{s.startTime}–{s.endTime}</span>
                        </span>
                        <StatusBadge code={s.status} label={s.final || s.status === 'HOLIDAY' ? undefined : t('Tạm tính: {status}', { status: statusLabel(s.status) })} />
                      </div>
                      <div className="text-muted-foreground num mt-0.5 text-xs">
                        {t('Vào')} {s.checkIn ?? '–'}{t(', ra')} {s.checkOut ?? '–'}{t(', công {workValue}', { workValue: fmtNumber(s.workValue) })}
                        {s.lateMinutes ? t(', muộn {lateMinutes} phút', { lateMinutes: s.lateMinutes }) : ''}
                        {s.earlyMinutes ? t(', sớm {earlyMinutes} phút', { earlyMinutes: s.earlyMinutes }) : ''}
                        {s.onsite ? t(', công tác') : ''}
                        {s.adjusted ? t(', đã điều chỉnh') : ''}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">{t('Không có ca.')}</p>
              )}
            </section>
            <section>
              <h3 className="mb-1 font-medium">{t('Lượt chấm ({n})', { n: data.punches.length })}</h3>
              {data.punches.length ? (
                <ul className="num flex flex-wrap gap-x-4 gap-y-1">
                  {data.punches.map((p) => (
                    <li key={p.id} className="flex items-center gap-2">
                      {p.photoFileId ? <PunchPhoto fileId={p.photoFileId} label={fmtDateTime(p.at)} /> : null}
                      <span>
                        {fmtTime(p.at)} <span className="text-muted-foreground text-xs">{p.place ?? PUNCH_SOURCES[p.source]}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">{t('Chưa có lượt chấm.')}</p>
              )}
            </section>
            {data.requests.length ? (
              <section>
                <h3 className="mb-1 font-medium">{t('Yêu cầu liên quan')}</h3>
                <ul>
                  {data.requests.map((r) => (
                    <li key={r.code} className="flex items-center gap-2">
                      {r.type} <span className="code">{r.code}</span> <StatusBadge code={r.status} />
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {data.adjustments.length ? (
              <section>
                <h3 className="mb-1 font-medium">{t('Lịch sử điều chỉnh')}</h3>
                <ul className="space-y-1">
                  {data.adjustments.map(({ request: r, shiftCode }) => (
                    <li key={r.id} className="flex flex-wrap items-center gap-2">
                      <span className="code">{shiftCode}</span>
                      <span className="num">{r.checkIn ?? '–'} / {r.checkOut ?? '–'}</span>
                      <StatusBadge code={r.status} />
                      <span className="text-muted-foreground text-xs">{r.createdBy}: {r.reason}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {data.edits.length ? (
              <section>
                <h3 className="mb-1 font-medium">{t('HR đã sửa')}</h3>
                {data.edits.map((e) => (
                  <p key={e.field} className="text-muted-foreground">
                    {e.field === 'WORK' ? t('Công ngày') : t('Làm thêm giờ')}{t(': {systemValue} thành {value}, {actorName}. {reason}', { systemValue: fmtNumber(e.systemValue), value: fmtNumber(e.value), actorName: e.actorName, reason: e.reason })}
                    {e.needsReview ? t(' Cần xem lại vì dữ liệu gốc đã đổi.') : ''}
                  </p>
                ))}
              </section>
            ) : null}
            {actions?.(data)}
          </div>
        ) : (
          <Dash />
        )}
      </DialogContent>
    </Dialog>
  );
}

const NEEDS_ADJUSTING = ['MISSING_IN', 'MISSING_OUT', 'ABSENT', 'LATE', 'EARLY', 'LATE_EARLY'];

// Mặc định theo lượt bị thiếu (ATT F13.1); ca chỉ yêu cầu một chiều thì chỉ điều chỉnh chiều đó.
function adjustmentKind(shift?: DayDetail['shifts'][number]) {
  if (shift?.status === 'MISSING_IN' || shift?.checkOutCount === 0) return 'IN';
  if (shift?.status === 'MISSING_OUT' || shift?.checkInCount === 0) return 'OUT';
  return 'BOTH';
}

// Giá trị điền sẵn cho đơn điều chỉnh của một ngày: ca có vấn đề, loại cần bổ sung và giờ của ca đó (tên theo tham số của đơn).
export function adjustmentParams(detail: DayDetail) {
  const shift = detail.shifts.find((s) => NEEDS_ADJUSTING.includes(s.status)) ?? detail.shifts[0];
  return { date: detail.date, shiftId: shift?.shiftId, kind: adjustmentKind(shift), checkIn: shift?.startTime, checkOut: shift?.endTime };
}

// HR điều chỉnh trực tiếp một ca, điền sẵn ca có vấn đề và giờ của ca đó. Nhân viên đề xuất thì dùng form Tạo đơn từ.
export function AdjustmentDialog({ detail, title, description, submitLabel, busy, onClose, onSubmit }: { detail: DayDetail | null; title: string; description?: string; submitLabel?: string; busy?: boolean; onClose: () => void; onSubmit: (values: FormValues) => void }) {
  const shift = detail?.shifts.find((s) => NEEDS_ADJUSTING.includes(s.status)) ?? detail?.shifts[0];
  const system: Field[] = [
    { name: 'shiftId', label: t('Ca'), type: 'select', required: true, options: detail?.shifts.map((s) => ({ value: String(s.shiftId), label: `${s.shiftName} ${s.startTime}–${s.endTime}` })) },
    { name: 'kind', label: t('Loại'), type: 'select', required: true, options: [{ value: 'IN', label: t('Giờ vào') }, { value: 'OUT', label: t('Giờ ra') }, { value: 'BOTH', label: t('Cả hai') }] },
    { name: 'checkIn', label: t('Giờ vào'), type: 'time', when: (v) => v.kind !== 'OUT' },
    { name: 'checkOut', label: t('Giờ ra'), type: 'time', when: (v) => v.kind !== 'IN' },
    { name: 'reason', label: t('Lý do'), type: 'textarea', required: true },
  ];
  return (
    <FormDialog
      open={Boolean(detail)}
      onOpenChange={onClose}
      title={title}
      description={description}
      submitLabel={submitLabel}
      busy={busy}
      initial={{
        shiftId: shift ? String(shift.shiftId) : undefined,
        kind: adjustmentKind(shift),
        checkIn: shift?.startTime,
        checkOut: shift?.endTime,
      }}
      fields={system}
      onSubmit={(v) => onSubmit({ ...v, checkIn: v.kind === 'OUT' ? null : v.checkIn, checkOut: v.kind === 'IN' ? null : v.checkOut })}
    />
  );
}

export type { DayDetail };
