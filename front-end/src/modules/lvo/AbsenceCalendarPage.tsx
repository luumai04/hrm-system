import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { FilterSelect } from '@/components/data/form';
import { DataBlock, EmptyBlock, PageHeader, Panel } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';
import { daysBetween, fmtDay, fmtMonth, isWeekend, monthRange, shiftDate, shiftMonth, todayText, weekdayOf } from '@/lib/format';
import { useFetch, useOptions } from '@/lib/hooks';
import { cn } from '@/lib/utils';

// LVO-06: lịch vắng mặt của team. Đồng nghiệp chỉ thấy loại vắng mặt (Nghỉ, Onsite, làm từ xa...), không thấy loại nghỉ cụ thể hay lý do.
interface AbsenceData {
  employees: { id: number; fullName: string; departmentName: string }[];
  items: { employeeId: number; date: string; kind: 'LEAVE' | 'AWAY' | 'ONSITE'; session: string; status: string; label: string }[];
}
type Item = AbsenceData['items'][number] & { name: string };

const WEEK_HEADERS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const MAX_DAYS = 62;

const daysOf = (from: string, to: string) => Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => shiftDate(from, i));
function byDay(data: AbsenceData) {
  const names = new Map(data.employees.map((e) => [e.id, e.fullName]));
  const groups = new Map<string, Item[]>();
  for (const item of data.items) groups.set(item.date, [...(groups.get(item.date) ?? []), { ...item, name: names.get(item.employeeId) ?? '' }]);
  return groups;
}

function Chip({ item, compact }: { item: Item; compact?: boolean }) {
  const pending = item.status === 'PENDING';
  return (
    <span
      title={`${item.name}: ${item.label}${pending ? ' (chờ duyệt)' : ''}`}
      className={cn('block truncate rounded px-1.5 py-0.5 text-xs', item.kind === 'LEAVE' ? 'tone-off' : 'tone-info', pending && 'border border-dashed border-current bg-transparent')}
    >
      <span className="font-medium">{compact ? item.name.split(' ').at(-1) : item.name}</span> · {item.label}
    </span>
  );
}

function Legend() {
  return (
    <div className="text-muted-foreground flex flex-wrap gap-3 text-xs">
      <span className="flex items-center gap-1.5"><span className="tone-off size-3 rounded" /> Nghỉ</span>
      <span className="flex items-center gap-1.5"><span className="tone-info size-3 rounded" /> Onsite, làm việc ngoài văn phòng</span>
      <span className="flex items-center gap-1.5"><span className="size-3 rounded border border-dashed border-current" /> Đơn đang chờ duyệt</span>
    </div>
  );
}

function MonthGrid({ from, to, data }: { from: string; to: string; data: AbsenceData }) {
  const groups = byDay(data);
  const days = daysOf(from, to);
  const offset = (new Date(`${from}T00:00:00`).getDay() + 6) % 7;
  return (
    <>
      <div className="hidden grid-cols-7 gap-px sm:grid">
        {WEEK_HEADERS.map((d) => (
          <div key={d} className="text-muted-foreground pb-1 text-center text-xs">{d}</div>
        ))}
        {Array.from({ length: offset }, (_, i) => <div key={`blank-${i}`} />)}
        {days.map((date) => {
          const items = groups.get(date) ?? [];
          return (
            <div key={date} className={cn('min-h-24 space-y-1 rounded border p-1.5', isWeekend(date) && 'bg-muted/50', date === todayText() && 'border-primary')}>
              <div className="num flex justify-between text-xs font-medium">
                {Number(date.slice(8, 10))}
                {items.length ? <span className="text-muted-foreground">{items.length} vắng</span> : null}
              </div>
              {items.slice(0, 4).map((i) => <Chip key={`${i.employeeId}-${i.label}`} item={i} compact />)}
              {items.length > 4 ? <span className="text-muted-foreground block text-xs">và {items.length - 4} người khác</span> : null}
            </div>
          );
        })}
      </div>
      {/* Điện thoại: danh sách theo ngày, chỉ những ngày có người vắng. */}
      <ul className="divide-rule divide-y sm:hidden">
        {days
          .filter((date) => groups.has(date))
          .map((date) => (
            <li key={date} className="space-y-1.5 py-2">
              <p className="num font-medium">{weekdayOf(date)} {fmtDay(date)}</p>
              {groups.get(date)!.map((i) => <Chip key={`${i.employeeId}-${i.label}`} item={i} />)}
            </li>
          ))}
      </ul>
      {!data.items.length ? <EmptyBlock>Không ai vắng trong tháng này.</EmptyBlock> : null}
    </>
  );
}

export function AbsenceCalendarPage() {
  const { me } = useAuth();
  const [month, setMonth] = useState(todayText());
  const [departmentId, setDepartmentId] = useState('');
  const range = monthRange(month);
  const companyWide = me?.perms['lvo.leave']?.scope === 'ALL';
  const departments = useOptions('/departments', { status: 'ACTIVE' });
  const query = useFetch<AbsenceData>('/lvo/absence-calendar', { ...range, departmentId });
  return (
    <>
      <PageHeader
        title="Lịch vắng mặt"
        note={companyWide ? 'Nghỉ phép, Onsite và đơn đang chờ duyệt của toàn công ty.' : 'Nghỉ phép, Onsite và đơn đang chờ duyệt của phòng bạn. Xem trước khi tạo đơn để tránh trùng ngày.'}
        actions={
          <>
            {companyWide ? <FilterSelect value={departmentId} onChange={setDepartmentId} options={departments} placeholder="Tất cả phòng ban" /> : null}
            <Button variant="outline" size="icon" aria-label="Tháng trước" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft /></Button>
            <span className="num w-28 text-center font-medium">{fmtMonth(month)}</span>
            <Button variant="outline" size="icon" aria-label="Tháng sau" onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight /></Button>
          </>
        }
      />
      <Panel>
        <div className="space-y-3">
          <Legend />
          <DataBlock query={query} rows={6}>{(data) => <MonthGrid from={range.from} to={range.to} data={data} />}</DataBlock>
        </div>
      </Panel>
    </>
  );
}

// Gợi ý khi tạo đơn nghỉ: trong những ngày đã chọn, đồng nghiệp nào cũng vắng.
export function TeamAbsenceHint({ from, to, excludeId }: { from: string; to: string; excludeId?: number | null }) {
  const valid = from <= to && daysBetween(from, to) < MAX_DAYS;
  const query = useFetch<AbsenceData>(valid ? '/lvo/absence-calendar' : null, { from, to });
  if (!query.data) return null;
  const items = [...byDay({ ...query.data, items: query.data.items.filter((i) => i.employeeId !== excludeId) }).entries()].sort(([a], [b]) => a.localeCompare(b));
  return (
    <div className="bg-muted rounded-lg px-3 py-2 text-sm">
      {items.length ? (
        <>
          <p className="mb-1">Những ngày này đã có người vắng:</p>
          <ul className="space-y-0.5 text-xs">
            {items.map(([date, list]) => (
              <li key={date}>
                <span className="num font-medium">{fmtDay(date)}</span>: {list.map((i) => `${i.name} (${i.label}${i.status === 'PENDING' ? ', chờ duyệt' : ''})`).join(', ')}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-muted-foreground">Trong những ngày này phòng bạn chưa ai vắng.</p>
      )}
    </div>
  );
}
