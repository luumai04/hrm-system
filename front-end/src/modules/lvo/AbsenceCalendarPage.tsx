import { useState } from 'react';
import { t } from '@i18n';
import { EventCalendar, MonthNav } from '@/components/data/calendar';
import { FilterSelect } from '@/components/data/form';
import { DataBlock, PageHeader, Panel } from '@/components/data/page';
import { useAuth } from '@/lib/auth';
import { daysBetween, fmtDay, monthRange, todayText } from '@/lib/format';
import { useFetch, useOptions } from '@/lib/hooks';
import { cn } from '@/lib/utils';

// LVO-06: lịch vắng mặt của team. Đồng nghiệp chỉ thấy loại vắng mặt (Nghỉ, Onsite, làm từ xa...), không thấy loại nghỉ cụ thể hay lý do.
interface AbsenceData {
  employees: { id: number; fullName: string; departmentName: string }[];
  items: { employeeId: number; date: string; kind: 'LEAVE' | 'AWAY' | 'ONSITE'; session: string; status: string; label: string }[];
}
type Item = AbsenceData['items'][number] & { name: string };

const MAX_DAYS = 62;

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
      title={`${item.name}: ${item.label}${pending ? t(' (chờ duyệt)') : ''}`}
      className={cn('block truncate rounded px-1.5 py-0.5 text-xs', item.kind === 'LEAVE' ? 'tone-off' : 'tone-info', pending && 'border border-dashed border-current bg-transparent')}
    >
      <span className="font-medium">{compact ? item.name.split(' ').at(-1) : item.name}</span> · {item.label}
    </span>
  );
}

function Legend() {
  return (
    <div className="text-muted-foreground flex flex-wrap gap-3 text-xs">
      <span className="flex items-center gap-1.5"><span className="tone-off size-3 rounded" /> {t('Nghỉ')}</span>
      <span className="flex items-center gap-1.5"><span className="tone-info size-3 rounded" /> {t('Công tác, làm việc ngoài văn phòng')}</span>
      <span className="flex items-center gap-1.5"><span className="size-3 rounded border border-dashed border-current" /> {t('Đơn đang chờ duyệt')}</span>
    </div>
  );
}

function AbsenceCalendar({ month, data }: { month: string; data: AbsenceData }) {
  const groups = byDay(data);
  return (
    <EventCalendar
      month={month}
      itemsOf={(date) => groups.get(date) ?? []}
      render={(item, compact) => <Chip key={`${item.employeeId}-${item.label}`} item={item} compact={compact} />}
      moreLabel={(n) => t('và {n} người khác', { n })}
      empty={t('Không ai vắng trong tháng này.')}
    />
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
        title={t('Lịch vắng mặt')}
        actions={
          <>
            {companyWide ? <FilterSelect value={departmentId} onChange={setDepartmentId} options={departments} placeholder={t('Tất cả phòng ban')} /> : null}
            <MonthNav month={month} onChange={setMonth} />
          </>
        }
      />
      <Panel>
        <div className="space-y-3">
          <Legend />
          <DataBlock query={query} rows={6}>{(data) => <AbsenceCalendar month={month} data={data} />}</DataBlock>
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
          <p className="mb-1">{t('Những ngày này đã có người vắng:')}</p>
          <ul className="space-y-0.5 text-xs">
            {items.map(([date, list]) => (
              <li key={date}>
                <span className="num font-medium">{fmtDay(date)}</span>: {list.map((i) => `${i.name} (${i.label}${i.status === 'PENDING' ? t(', chờ duyệt') : ''})`).join(', ')}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-muted-foreground">{t('Trong những ngày này phòng bạn chưa ai vắng.')}</p>
      )}
    </div>
  );
}
