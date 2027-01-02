import { CalendarDays, FileText, List, ListFilter, Plus, Search, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { t } from '@i18n';
import { EventCalendar, MonthNav } from '@/components/data/calendar';
import { FilterSelect } from '@/components/data/form';
import { DataBlock, EmptyBlock, PageHeader, Panel, PersonAvatar, StatusBadge, ViewSwitch } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/lib/auth';
import { fmtDateTime, fmtNumber, fold, monthRange, todayText } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import { REQUEST_STATUSES, STATUS, toOptions, type StatusCode } from '@/lib/labels';
import { cn } from '@/lib/utils';
import { isRequestItem, type InboxItem } from '@/modules/home/inbox';
import { REQUEST_BASES } from '@request-bases';
import { CreateRequest } from './CreateRequest';
import { GROUPS, groupOf } from './groups';
import { keyOf, useRequests, type RequestItem, type RequestKind } from './model';
import { RequestPane, useTrail } from './RequestDetail';

const VIEWS = [
  { value: 'list', label: t('Danh sách'), icon: List },
  { value: 'calendar', label: t('Lịch biểu'), icon: CalendarDays },
];
const GROUP_FILTER = GROUPS.map((g) => ({ value: g.label, label: g.label }));

// Người duyệt ngoài phạm vi xem dữ liệu (quản lý cấp trên, người cụ thể, vai trò trong quy trình) vẫn thấy đơn chờ mình duyệt: dựng từ hàng đợi.
function fromInbox(i: InboxItem): RequestItem {
  const kind = i.type as RequestKind;
  return { kind, id: i.id, code: i.code, title: i.title, group: groupOf(kind).label, employeeId: i.employeeId, employeeName: i.employeeName, dates: [], when: i.detail, status: 'PENDING', reason: i.reason, decisionReason: null, createdAt: i.createdAt, path: `${REQUEST_BASES[i.type].path}/${i.id}` };
}

// Dòng quỹ phép gọn ở đầu danh sách; chi tiết và lịch sử ở trang Quỹ phép của tôi.
function QuotaLine() {
  const year = Number(todayText().slice(0, 4));
  const balance = useFetch<{ available: number; held: number; used: number }>('/lvo/balance', { year });
  if (!balance.data) return null;
  return (
    <div className="bg-primary-soft flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm">
      <span>
        {t('Phép năm còn')} <b className="num text-primary">{fmtNumber(balance.data.available, 1)}</b> {t('ngày')}
        <span className="text-muted-foreground">{t(', chờ duyệt {held}', { held: fmtNumber(balance.data.held, 1) })}</span>
      </span>
      <Link className="text-primary font-medium hover:underline" to="/phep-cua-toi">{t('Chi tiết')}</Link>
    </div>
  );
}

// Một đơn trong danh sách trái; đơn của mình đang chờ thì hỏi thêm quy trình để hiện nhãn Chờ bổ sung.
// hideStatus: tab Cần duyệt chỉ có đơn chờ mình duyệt nên nhãn trạng thái là thừa.
function ItemCard({ item, inbox, selected, mine, hideStatus, onPick }: { item: RequestItem; inbox?: InboxItem; selected: boolean; mine: boolean; hideStatus: boolean; onPick: () => void }) {
  const trail = useTrail(mine && item.status === 'PENDING' && !inbox ? item : null);
  const needsInfo = inbox?.needsInfo ?? trail.data?.needsInfo;
  const level = inbox?.level ?? trail.data?.level;
  const levels = inbox?.levels ?? trail.data?.levels;
  return (
    <button
      type="button"
      onClick={onPick}
      aria-current={selected}
      className={cn('relative flex w-full gap-3 border-b px-3 py-3 text-left transition-colors duration-150 last:border-b-0', selected ? 'bg-primary-soft before:bg-primary before:absolute before:inset-y-0 before:left-0 before:w-[3px]' : 'hover:bg-muted/60')}
    >
      <PersonAvatar name={item.employeeName} className="size-9 text-xs" />
      <span className="min-w-0 flex-1">
        <span className="flex items-start justify-between gap-2">
          <span className="truncate font-medium">{item.title}</span>
          {hideStatus ? null : inbox ? <StatusBadge tone="info" label={t('Chờ bạn duyệt')} /> : <StatusBadge code={item.status} />}
        </span>
        <span className="text-muted-foreground block truncate text-xs">{item.employeeName}, {item.when}</span>
        <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="code text-muted-foreground">{item.code}</span>
          {needsInfo ? <span className="tone-warn rounded-full px-2 py-0.5 font-medium">{t('Chờ bổ sung')}</span> : null}
          {levels && levels > 1 && item.status === 'PENDING' ? <span className="text-muted-foreground">{t('Cấp {level}/{levels}', { level, levels })}</span> : null}
          <span className="text-muted-foreground ml-auto">{fmtDateTime(item.createdAt).slice(0, 10)}</span>
        </span>
      </span>
    </button>
  );
}

function RequestCalendar({ items, onOpen }: { items: RequestItem[]; onOpen: (item: RequestItem) => void }) {
  const [month, setMonth] = useState(monthRange(todayText()).from);
  return (
    <Panel>
      <div className="space-y-3">
        <MonthNav month={month} onChange={setMonth} />
        <EventCalendar
          month={month}
          itemsOf={(date) => items.filter((i) => i.dates.includes(date))}
          render={(i, compact) => (
            <button key={keyOf(i)} type="button" onClick={() => onOpen(i)} title={`${i.employeeName}: ${i.title}`} className={cn('block w-full truncate rounded px-1.5 py-0.5 text-left text-xs max-md:min-h-11 max-md:px-3 max-md:text-sm', `tone-${STATUS[i.status as StatusCode]?.tone ?? 'none'}`)}>
              <span className="font-medium">{compact ? i.employeeName.split(' ').at(-1) : i.employeeName}</span> · {i.title}
            </button>
          )}
          moreLabel={(n) => t('+{n} đơn khác', { n })}
          empty={t('Không có đơn nào trong tháng này.')}
        />
      </div>
    </Panel>
  );
}

// Module Đơn từ: trái là danh sách mọi loại đơn (nghỉ, chấm công, OT, Onsite), giữa là nội dung và thao tác duyệt.
export function RequestsCenterPage() {
  const { me, can } = useAuth();
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(params.get('tao') === '1');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState(params.get('trang-thai') ?? '');
  const [group, setGroup] = useState('');
  const [view, setView] = useState('list');
  const [filtering, setFiltering] = useState(false);
  const query = useRequests();
  const inbox = useFetch<InboxItem[]>('/home/inbox');
  const inboxOf = new Map((inbox.data ?? []).map((i) => [`${i.type}-${i.id}`, i]));
  const findInbox = (i: RequestItem) => inboxOf.get(keyOf(i));
  const seesOthers = ['lvo.leave', 'att.adjustment', 'att.ot', 'lvo.onsite', 'core.resignation'].some((fn) => me?.perms[fn]?.scope && me.perms[fn].scope !== 'SELF');
  // Người được chỉ định trong quy trình xem lại được đơn mình đã duyệt dù không quản lý ai.
  const hasOthers = seesOthers || Boolean(query.data?.some((i) => i.employeeId !== me?.employeeId));
  const todoCount = inbox.data?.filter(isRequestItem).length ?? 0;
  const tabs = [
    // Nhân viên không duyệt đơn của ai thì không có tab này; người được chỉ định trong quy trình thấy khi có đơn chờ.
    ...(seesOthers || todoCount ? [{ value: 'can-duyet', label: t('Cần duyệt'), count: todoCount }] : []),
    { value: 'cua-toi', label: t('Của tôi@@lọc'), count: 0 },
    ...(hasOthers ? [{ value: 'tat-ca', label: t('Tất cả'), count: 0 }] : []),
  ];
  const tab = tabs.some((item) => item.value === params.get('xem')) ? params.get('xem')! : todoCount ? 'can-duyet' : 'cua-toi';
  const selectedKey = params.get('don');
  const canCreate = can('lvo.leave', 'update') || (Boolean(me?.employeeId) && ['lvo.leave', 'lvo.onsite', 'att.adjustment', 'att.shift_change', 'att.ot', 'att.late_early', 'core.resignation'].some((fn) => can(fn, 'create')));
  const setParam = (patch: Record<string, string | null>) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(patch)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      return next;
    }, { replace: true });

  const needle = fold(q.trim());
  const filter = (items: RequestItem[]) =>
    items.filter(
      (i) =>
        (tab === 'can-duyet' ? Boolean(findInbox(i)) : tab === 'cua-toi' ? i.employeeId === me?.employeeId : true) &&
        (tab === 'can-duyet' || !status || i.status === status) &&
        (!group || i.group === group) &&
        (!needle || fold(`${i.code} ${i.title} ${i.employeeName}`).includes(needle)),
    );
  const filterCount = [q.trim(), tab === 'can-duyet' ? '' : status, group].filter(Boolean).length;
  const openCreate = (open: boolean) => {
    setCreating(open);
    if (!open && params.get('tao')) setParam({ tao: null });
  };

  return (
    <>
      <PageHeader
        title={t('Đơn từ')}
        actions={
          <>
            <ViewSwitch value={view} onChange={setView} options={VIEWS} />
            {can('lvo.leave_type', 'update') || can('core.approval', 'update') ? <Button variant="outline" asChild><Link to="/cau-hinh/loai-don"><SlidersHorizontal />{t('Loại đơn@@menu')}</Link></Button> : null}
            {canCreate ? <Button onClick={() => openCreate(true)}><Plus />{t('Tạo đơn từ')}</Button> : null}
          </>
        }
      />
      <DataBlock query={query} rows={8}>
        {(listed) => {
          const known = new Set(listed.map(keyOf));
          const all = [...listed, ...(inbox.data ?? []).filter((i) => isRequestItem(i) && !known.has(`${i.type}-${i.id}`)).map(fromInbox)];
          const rows = filter(all);
          const selected = all.find((i) => keyOf(i) === selectedKey) ?? null;
          // Chưa chọn đơn thì máy tính mở sẵn đơn trên cùng; điện thoại vẫn thấy danh sách trước.
          const opened = selected ?? rows[0] ?? null;
          const openNext = () => {
            // Đơn kế tiếp còn chờ mình duyệt; tới cuối danh sách thì quay lại các đơn phía trên, hết thì về danh sách.
            const at = rows.findIndex((i) => keyOf(i) === keyOf(opened!));
            const next = [...rows.slice(at + 1), ...rows.slice(0, Math.max(at, 0))].find(findInbox);
            setParam({ don: next ? keyOf(next) : null });
          };
          if (view === 'calendar') {
            return (
              <RequestCalendar
                items={rows}
                onOpen={(i) => {
                  setView('list');
                  setParam({ don: keyOf(i) });
                }}
              />
            );
          }
          return (
            <div className="grid items-start gap-4 lg:grid-cols-[380px_minmax(0,1fr)]">
              <section className={cn('bg-card flex flex-col overflow-hidden rounded-xl border shadow-xs lg:sticky lg:top-0 lg:max-h-[calc(100dvh-11rem)]', selected && 'hidden lg:flex')} aria-label={t('Danh sách đơn')}>
                <div className="space-y-2 border-b p-3">
                  {tab === 'cua-toi' && me?.employeeId && can('lvo.balance') ? <QuotaLine /> : null}
                  <div className="flex gap-2">
                    {tabs.length > 1 ? (
                      <div className="bg-muted flex min-w-0 flex-1 rounded-lg p-1" role="tablist" aria-label={t('Lọc theo vai trò')}>
                        {tabs.map((item) => (
                          <button
                            key={item.value}
                            type="button"
                            role="tab"
                            aria-selected={tab === item.value}
                            onClick={() => setParam({ xem: item.value })}
                            className={cn('flex flex-auto items-center justify-center gap-1.5 rounded-md px-1.5 py-1.5 text-sm whitespace-nowrap font-medium transition-colors duration-150', tab === item.value ? 'bg-card text-primary shadow-xs' : 'text-muted-foreground hover:text-foreground')}
                          >
                            {item.label}
                            {item.count ? <span className="num bg-destructive min-w-5 rounded-full px-1.5 text-[11px] text-white">{item.count}</span> : null}
                          </button>
                        ))}
                      </div>
                    ) : null}
                    {/* Điện thoại: ô tìm và bộ lọc gập sau nút Lọc để thấy ngay đơn đầu tiên. */}
                    <Button variant="outline" aria-expanded={filtering} onClick={() => setFiltering(!filtering)} className="max-md:h-11 md:hidden"><ListFilter />{t('Lọc')}{filterCount ? <span className="num">({filterCount})</span> : null}</Button>
                  </div>
                  <div className={cn('space-y-2', !filtering && 'max-md:hidden')}>
                    <div className="relative">
                      <Search aria-hidden className="text-muted-foreground absolute top-2 left-2.5 size-4" />
                      <Input className="h-8 pl-8" placeholder={t('Tìm theo mã, loại đơn, người gửi')} aria-label={t('Tìm đơn')} value={q} onChange={(e) => setQ(e.target.value)} />
                    </div>
                    <div className="flex gap-2">
                      {tab === 'can-duyet' ? null : <FilterSelect value={status} onChange={setStatus} options={toOptions(REQUEST_STATUSES)} placeholder={t('Mọi trạng thái')} className="w-full flex-1" />}
                      <FilterSelect value={group} onChange={setGroup} options={GROUP_FILTER} placeholder={t('Mọi nhóm đơn')} className="w-full flex-1" />
                    </div>
                  </div>
                </div>
                <div className="min-h-40 flex-1 overflow-y-auto">
                  {rows.length ? (
                    rows.map((i) => <ItemCard key={keyOf(i)} item={i} inbox={findInbox(i)} mine={i.employeeId === me?.employeeId} hideStatus={tab === 'can-duyet'} selected={opened !== null && keyOf(i) === keyOf(opened)} onPick={() => setParam({ don: keyOf(i) })} />)
                  ) : (
                    <p className="text-muted-foreground p-6 text-center text-sm">{tab === 'can-duyet' ? t('Không có đơn nào chờ bạn duyệt.') : t('Không có đơn phù hợp.')}</p>
                  )}
                </div>
              </section>
              <div className={cn('min-w-0', !selected && 'hidden lg:block')}>
                {opened ? (
                  <RequestPane key={keyOf(opened)} item={opened} onBack={() => setParam({ don: null })} onDecided={openNext} />
                ) : (
                  <EmptyBlock icon={FileText}>{t('Chưa chọn đơn.')}</EmptyBlock>
                )}
              </div>
            </div>
          );
        }}
      </DataBlock>
      <CreateRequest open={creating} onOpenChange={openCreate} />
    </>
  );
}
