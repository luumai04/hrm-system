import { AlertTriangle } from 'lucide-react';
import { t } from '@i18n';
import { DataBlock, StatusBadge } from '@/components/data/page';
import { fmtDay, weekdayOf } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import { cn } from '@/lib/utils';

interface Impact {
  warn: boolean;
  departments: {
    departmentId: number;
    departmentName: string;
    days: { date: string; shifts: { shiftId: number; code: string; name: string; scheduled: number; remaining: number; min: number | null; warn: boolean; absentNames: string[] }[] }[];
    overlaps: { employeeName: string; label: string; status: string; dates: string[] }[];
  }[];
}

// LVO-05: số người còn làm từng ca của phòng nếu duyệt đơn này (đã trừ đơn đang chờ và đã duyệt) và các đơn trùng ngày.
// Dưới ngưỡng HR đặt thì cảnh báo, không chặn duyệt.
export function StaffingImpact({ kind, id }: { kind: 'leave' | 'onsite' | 'shift-change'; id: number }) {
  const query = useFetch<Impact>(`/lvo/staffing/${kind}/${id}`);
  return (
    <DataBlock query={query} rows={2}>
      {(data) => (
        <div className="space-y-3">
          {data.warn ? (
            <p className="tone-warn flex items-start gap-2 rounded-lg px-3 py-2">
              <AlertTriangle aria-hidden className="mt-0.5 size-4 flex-none" />
              {t('Có ca dưới số người tối thiểu nếu duyệt đơn này. Bạn vẫn duyệt được, hãy cân nhắc.')}
            </p>
          ) : null}
          {data.departments.map((d) => (
            <div key={d.departmentId} className="space-y-2">
              {data.departments.length > 1 ? <p className="font-medium">{d.departmentName}</p> : null}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[420px] text-sm">
                  <thead>
                    <tr className="text-muted-foreground text-xs">
                      <th className="py-1 pr-2 text-left font-normal">{t('Ngày')}</th>
                      <th className="py-1 pr-2 text-left font-normal">{t('Ca')}</th>
                      <th className="py-1 pr-2 text-right font-normal">{t('Còn làm')}</th>
                      <th className="py-1 pr-2 text-right font-normal">{t('Tối thiểu')}</th>
                      <th className="py-1 text-left font-normal">{t('Vắng')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.days.flatMap((day) =>
                      day.shifts.map((s, index) => (
                        <tr key={`${day.date}-${s.shiftId}`} className={cn('border-rule border-t', s.warn && 'tone-warn')}>
                          <td className="num py-1.5 pr-2">{index === 0 ? `${weekdayOf(day.date)} ${fmtDay(day.date)}` : ''}</td>
                          <td className="py-1.5 pr-2">{s.code}</td>
                          <td className="num py-1.5 pr-2 text-right font-medium">
                            {s.warn ? <AlertTriangle aria-label={t('Dưới ngưỡng')} className="mr-1 inline size-3.5" /> : null}
                            {s.remaining}/{s.scheduled}
                          </td>
                          <td className="num py-1.5 pr-2 text-right">{s.min ?? '–'}</td>
                          <td className="text-muted-foreground py-1.5 text-xs">{s.absentNames.join(', ') || '–'}</td>
                        </tr>
                      )),
                    )}
                  </tbody>
                </table>
              </div>
              {d.days.every((day) => !day.shifts.length) ? <p className="text-muted-foreground text-xs">{t('Những ngày này phòng không có ca nào.')}</p> : null}
              {d.overlaps.length ? (
                <div className="space-y-1">
                  <p className="text-muted-foreground text-xs">{t('Đơn khác trùng ngày trong phòng')}</p>
                  <ul className="space-y-1">
                    {d.overlaps.map((o) => (
                      <li key={`${o.employeeName}-${o.label}-${o.dates[0]}`} className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-medium">{o.employeeName}</span>
                        <span>{o.label}</span>
                        <span className="num text-muted-foreground">{o.dates.map(fmtDay).join(', ')}</span>
                        <StatusBadge code={o.status} />
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </DataBlock>
  );
}
