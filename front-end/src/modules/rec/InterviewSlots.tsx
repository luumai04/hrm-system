import { Sparkles } from 'lucide-react';
import { t } from '@i18n';
import { useFetch } from '@/lib/hooks';
import { fmtDay, shiftDate, todayText, weekdayOf } from '@/lib/format';
import { cn } from '@/lib/utils';

interface Suggestion {
  slots: { startAt: string; endAt: string }[];
  unavailable: string[];
}

// REC-04: khung giờ cả nhóm interviewer cùng rảnh trong 7 ngày tới, theo ca làm, đơn nghỉ, Onsite và các vòng đã có.
export function InterviewSlots({ interviewerIds, durationMinutes, value, onPick }: { interviewerIds: string[]; durationMinutes: number; value?: string; onPick: (startAt: string) => void }) {
  const ready = interviewerIds.length > 0 && durationMinutes >= 15;
  const query = useFetch<Suggestion>(ready ? '/rec/interviews/suggest' : null, { interviewerIds: interviewerIds.join(','), durationMinutes, from: todayText(), to: shiftDate(todayText(), 6) });
  if (!ready) return <p className="text-muted-foreground text-xs">{t('Chọn người phỏng vấn để xem khung giờ cả nhóm cùng rảnh.')}</p>;
  if (query.isLoading) return <p className="text-muted-foreground text-xs">{t('Đang tìm khung giờ rảnh...')}</p>;
  if (query.error) return <p className="text-destructive text-xs">{query.error.message}</p>;
  const data = query.data!;
  const days = [...new Set(data.slots.map((s) => s.startAt.slice(0, 10)))];
  return (
    <div className="bg-muted/60 space-y-2 rounded-lg p-3">
      <p className="flex items-center gap-1.5 text-xs font-medium">
        <Sparkles aria-hidden className="size-3.5" />
        {t('Gợi ý khung giờ cả nhóm cùng rảnh (theo ca làm, đơn nghỉ, công tác, lịch phỏng vấn khác)')}
      </p>
      {data.unavailable.length ? <p className="tone-warn rounded px-2 py-1 text-xs">{t('Không có giờ làm trong 7 ngày tới: {unavailable}.', { unavailable: data.unavailable.join(', ') })}</p> : null}
      {days.length ? (
        <div className="space-y-1.5">
          {days.map((day) => (
            <div key={day} className="flex flex-wrap items-center gap-1.5">
              <span className="num text-muted-foreground w-20 flex-none text-xs">{weekdayOf(day)} {fmtDay(day)}</span>
              {data.slots
                .filter((s) => s.startAt.startsWith(day))
                .map((s) => {
                  const local = s.startAt.slice(0, 16).replace(' ', 'T');
                  return (
                    <button
                      key={s.startAt}
                      type="button"
                      onClick={() => onPick(local)}
                      className={cn('num bg-card hover:border-primary rounded border px-2 py-0.5 text-xs', value === local && 'border-primary bg-primary text-primary-foreground')}
                    >
                      {s.startAt.slice(11, 16)}
                    </button>
                  );
                })}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-muted-foreground text-xs">{t('Không tìm thấy khung giờ chung trong 7 ngày tới. Thử bớt người hoặc rút ngắn thời lượng.')}</p>
      )}
    </div>
  );
}
