import { AlertTriangle, Cake, CalendarHeart, ChevronRight, KeyRound, Lock, Paperclip, Pin, ShieldCheck, Sparkles, UserPlus, UserX } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { t } from '@i18n';
import { DataBlock, ErrorBlock, KpiStrip, Panel, PersonAvatar, StatusBadge } from '@/components/data/page';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime, fmtMonth, todayText } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { cn } from '@/lib/utils';
import { Attachments, LinkedText, type AttachedFile } from './Attachments';

export function MoreLink({ to, label = t('Xem tất cả') }: { to: string; label?: string }) {
  return (
    <Link className="text-primary inline-flex flex-none items-center gap-0.5 text-sm font-medium whitespace-nowrap hover:underline" to={to}>
      {label} <ChevronRight aria-hidden className="size-4" />
    </Link>
  );
}

// --- HOME-01: bảng tin nội bộ ----------------------------------------------------

export interface Announcement {
  id: number;
  title: string;
  body: string;
  pinned: boolean;
  departmentIds: number[];
  visibleUntil: string | null;
  createdBy: string;
  createdAt: string;
  expired: boolean;
  read: boolean;
  readCount?: number;
  recipientCount?: number;
  files: AttachedFile[];
  link: string | null;
}

// compact: trang Tổng quan chỉ hiện ngày đăng và ảnh đầu tiên để trang không dài; đủ file xem ở Bảng tin.
export function AnnouncementItem({ item, actions, compact }: { item: Announcement; actions?: ReactNode; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  // Tin cũ không nhắc đọc và không còn ghim.
  const unread = !item.read && !item.expired;
  const read = useAction(() => api.post(`/announcements/${item.id}/read`), { refresh: '/announcements' });
  const toggle = () => {
    setOpen(!open);
    if (!open && !item.read) read.mutate();
  };
  return (
    <li className="py-2.5 first:pt-0 last:pb-0">
      <div className="flex items-start gap-2">
      <button type="button" onClick={toggle} className="flex min-w-0 flex-1 items-start gap-2 text-left max-md:min-h-11" aria-expanded={open}>
        {item.pinned && !item.expired ? <Pin aria-label={t('Tin ghim')} className="text-primary mt-1 size-3.5 flex-none" /> : <span aria-hidden className={cn('mt-2 size-2 flex-none rounded-full', unread ? 'bg-primary' : 'bg-transparent')} />}
        <span className="min-w-0 flex-1">
          <span className={cn('block', unread && 'font-semibold')}>{item.title}</span>
          <span className="text-muted-foreground block text-xs">
            {compact ? fmtDate(item.createdAt.slice(0, 10)) : (
              <>
                {item.createdBy}, {fmtDateTime(item.createdAt)}
                {item.departmentIds.length ? t(' · gửi một số phòng ban') : ''}
                {item.expired ? t(' · tin cũ') : ''}
                {item.files.length ? <>{' · '}<span className="inline-flex items-center gap-0.5"><Paperclip aria-hidden className="size-3" />{t('{n} file', { n: item.files.length })}</span></> : null}
              </>
            )}
          </span>
        </span>
      </button>
      {actions ? <div className="flex flex-none items-center gap-1">{actions}</div> : null}
      </div>
      {open ? (
        <div className="mt-2 ml-5">
          <p className="text-sm break-words whitespace-pre-line"><LinkedText text={item.body} /></p>
          <Attachments files={compact ? item.files.filter((f) => f.mime.startsWith('image/')).slice(0, 1) : item.files} />
          {item.link ? <Link className="text-primary mt-2 inline-flex items-center gap-1 text-sm font-medium hover:underline" to={item.link}>{t('Xem văn bản')} <ChevronRight aria-hidden className="size-4" /></Link> : null}
          {compact && item.files.length > 1 ? <Link className="text-primary mt-1 inline-block text-xs hover:underline" to="/bang-tin">{t('Xem đủ {n} tệp ở Bảng tin', { n: item.files.length })}</Link> : null}
        </div>
      ) : null}
    </li>
  );
}

export function AnnouncementsBlock() {
  const query = useFetch<Announcement[]>('/announcements');
  // Tổng quan chỉ giữ tin còn hiện; tin ghim và chưa đọc lên đầu.
  const items = (query.data ?? []).filter((a) => !a.expired).sort((a, b) => Number(b.pinned) - Number(a.pinned) || Number(a.read) - Number(b.read)).slice(0, 2);
  const unread = (query.data ?? []).filter((a) => !a.expired && !a.read).length;
  return (
    <Panel title={<span className="inline-flex items-center gap-2">{t('Bảng tin')}{unread ? <StatusBadge label={t('{unread} mới', { unread })} tone="info" /> : null}</span>} actions={<MoreLink to="/bang-tin" />}>
      <DataBlock query={query} rows={2}>
        {() =>
          items.length ? (
            <ul className="divide-rule divide-y">
              {items.map((a) => <AnnouncementItem key={a.id} item={a} compact />)}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">{t('Chưa có tin nào đang hiển thị.')}</p>
          )
        }
      </DataBlock>
    </Panel>
  );
}

// --- HOME-02: việc cần làm ------------------------------------------------

export interface Task {
  title: string;
  detail: string;
  to: string;
}

// Một danh sách cho mọi việc đang chờ người dùng: duyệt đơn, việc của HR, rồi việc của chính mình.
export function TasksPanel({ approvals, hr }: { approvals: Task[]; hr: boolean }) {
  const todos = useFetch<{ title: string; detail: string; link: string }[]>('/home/todos');
  const hrTasks = useFetch<HrTasks>(hr ? '/home/hr' : null);
  return (
    <Panel title={t('Việc cần làm')}>
      <DataBlock query={todos} rows={2}>
        {(mine) => {
          const tasks = [...approvals, ...(hrTasks.data ? hrTaskList(hrTasks.data) : []), ...mine.map((item) => ({ title: item.title, detail: item.detail, to: item.link }))];
          if (!tasks.length && !hrTasks.error) return <p className="text-muted-foreground text-sm">{t('Không có việc nào đang chờ bạn.')}</p>;
          return (
            <>
              {hrTasks.error ? <ErrorBlock message={hrTasks.error.message} onRetry={() => hrTasks.refetch()} /> : null}
              <ul className="divide-rule -my-2 divide-y">
                {tasks.map((item, i) => (
                  <li key={`${i}-${item.title}`}>
                    <Link to={item.to} className="group flex items-center gap-3 py-2.5">
                      <span className="min-w-0 flex-1">
                        <span className="group-hover:text-primary block text-sm font-medium transition-colors duration-150">{item.title}</span>
                        {item.detail ? <span className="text-muted-foreground block text-xs">{item.detail}</span> : null}
                      </span>
                      <ChevronRight aria-hidden className="text-muted-foreground size-4 flex-none" />
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          );
        }}
      </DataBlock>
    </Panel>
  );
}

// --- HOME-03: ai vắng hôm nay -----------------------------------------------------

interface Person {
  employeeId: number;
  fullName: string;
  departmentName: string;
  lateMinutes: number;
}
type AbsentGroup = 'leave' | 'onsite' | 'away' | 'notIn' | 'late';
type AbsentToday = { working: number } & Record<AbsentGroup, Person[]>;

const ABSENT_GROUPS: { key: AbsentGroup; label: string; tone: 'off' | 'info' | 'bad' | 'warn' }[] = [
  { key: 'notIn', label: t('Chưa chấm công'), tone: 'bad' },
  { key: 'late', label: t('Đi muộn'), tone: 'warn' },
  { key: 'leave', label: t('Nghỉ'), tone: 'off' },
  { key: 'onsite', label: t('Công tác'), tone: 'info' },
  { key: 'away', label: t('Làm ngoài văn phòng'), tone: 'info' },
];

// Nhóm đông người chỉ hiện vài tên đầu để khung không kéo dài trang.
const NAMES_SHOWN = 8;

export function AbsentTodayBlock({ title, link }: { title: string; link?: string }) {
  const [expanded, setExpanded] = useState<AbsentGroup | null>(null);
  const query = useFetch<AbsentToday>('/home/absent-today');
  return (
    <Panel title={title} actions={link ? <MoreLink to={link} label={t('Lịch vắng mặt')} /> : undefined}>
      <DataBlock query={query} rows={3}>
        {(data) => {
          const groups = ABSENT_GROUPS.filter((g) => data[g.key].length);
          if (!groups.length) return <p className="text-muted-foreground text-sm">{data.working ? t('Hôm nay mọi người đều đi làm đúng giờ.') : t('Hôm nay không có ca làm việc.')}</p>;
          return (
            <div className="@container">
            <dl className="space-y-3">
              {groups.map((g) => (
                <div key={g.key} className="grid gap-1.5 @md:grid-cols-[10rem_minmax(0,1fr)]">
                  <dt><StatusBadge label={`${g.label} · ${data[g.key].length}`} tone={g.tone} /></dt>
                  <dd className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
                    {data[g.key].slice(0, expanded === g.key ? undefined : NAMES_SHOWN).map((p) => (
                      <Link key={p.employeeId} to={`/nhan-vien/${p.employeeId}`} title={p.departmentName} className="hover:text-primary hover:underline">
                        {p.fullName}
                        {g.key === 'late' ? <span className="num text-muted-foreground"> {p.lateMinutes}p</span> : null}
                      </Link>
                    ))}
                    {data[g.key].length > NAMES_SHOWN && expanded !== g.key ? (
                      <button type="button" className="text-primary font-medium hover:underline" onClick={() => setExpanded(g.key)}>{t('và {n} người khác', { n: data[g.key].length - NAMES_SHOWN })}</button>
                    ) : null}
                  </dd>
                </div>
              ))}
            </dl>
            </div>
          );
        }}
      </DataBlock>
    </Panel>
  );
}

// --- SHR-04: cảnh báo quá tải -----------------------------------------------------

interface Alert {
  employeeId: number;
  fullName: string;
  departmentName: string;
  kind: 'OT_MONTH' | 'OT_YEAR' | 'STREAK' | 'CARRY';
  text: string;
}

// mineOnly: phần Của tôi chỉ hiện cảnh báo của chính người dùng; phần quản lý hiện cả phạm vi.
export function AlertsBlock({ title, mineOnly, employeeId }: { title: string; mineOnly?: boolean; employeeId?: number | null }) {
  const query = useFetch<Alert[]>('/home/alerts');
  const items = (query.data ?? []).filter((a) => (mineOnly ? a.employeeId === employeeId : true));
  if (!items.length) return null;
  return (
    <Panel title={<span className="inline-flex items-center gap-2"><AlertTriangle aria-hidden className="size-4" />{title}</span>}>
      <ul className="space-y-1.5">
        {items.slice(0, 8).map((a) => (
          <li key={`${a.employeeId}-${a.kind}`} className="tone-warn flex flex-wrap items-center gap-x-2 rounded-md px-3 py-1.5 text-sm">
            {mineOnly ? null : <Link to={`/nhan-vien/${a.employeeId}`} className="font-medium hover:underline">{a.fullName}</Link>}
            <span>{a.text}</span>
          </li>
        ))}
      </ul>
      {items.length > 8 ? <p className="text-muted-foreground mt-2 text-xs">{t('và {n} cảnh báo khác.', { n: items.length - 8 })}</p> : null}
    </Panel>
  );
}

// --- HOME-04: sinh nhật, kỷ niệm, người mới ---------------------------------------

interface Card {
  id: number;
  fullName: string;
  departmentName: string;
  avatarFileId: number | null;
}
interface Celebrations {
  birthdays: (Card & { day: string; isToday: boolean })[];
  anniversaries: (Card & { day: string; years: number })[];
  newcomers: (Card & { joinDate: string })[];
}

const dayMonth = (mmdd: string) => `${mmdd.slice(3, 5)}/${mmdd.slice(0, 2)}`;

function PeopleList({ icon: Icon, title, people }: { icon: typeof Cake; title: string; people: { key: string; card: Card; note: string; highlight?: boolean }[] }) {
  if (!people.length) return null;
  return (
    <div className="space-y-2">
      <p className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium"><Icon aria-hidden className="size-3.5" />{title}</p>
      <ul className="space-y-2">
        {people.slice(0, 6).map((p) => (
          <li key={p.key} className={cn('flex items-center gap-2.5 rounded-md', p.highlight && 'tone-good -mx-1.5 px-1.5 py-1')}>
            <PersonAvatar name={p.card.fullName} fileId={p.card.avatarFileId} className="size-8 text-xs" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{p.card.fullName}</span>
              <span className="text-muted-foreground block truncate text-xs">{p.card.departmentName}</span>
            </span>
            <span className="num text-muted-foreground flex-none text-xs">{p.note}</span>
          </li>
        ))}
      </ul>
      {people.length > 6 ? <p className="text-muted-foreground text-xs">{t('và {n} người khác', { n: people.length - 6 })}</p> : null}
    </div>
  );
}

export function CelebrationsBlock() {
  const query = useFetch<Celebrations>('/home/celebrations');
  const data = query.data;
  if (!data || (!data.birthdays.length && !data.anniversaries.length && !data.newcomers.length)) return null;
  return (
    <Panel title={<span className="inline-flex items-center gap-2"><Sparkles aria-hidden className="size-4" />{fmtMonth(todayText())}</span>}>
      <div className="space-y-4">
        <PeopleList icon={Cake} title={t('Sinh nhật')} people={data.birthdays.map((b) => ({ key: `b${b.id}`, card: b, note: b.isToday ? t('Hôm nay') : dayMonth(b.day), highlight: b.isToday }))} />
        <PeopleList icon={CalendarHeart} title={t('Kỷ niệm năm làm việc')} people={data.anniversaries.map((a) => ({ key: `a${a.id}`, card: a, note: t('{years} năm, {day}', { years: a.years, day: dayMonth(a.day) }) }))} />
        <PeopleList icon={UserPlus} title={t('Chào mừng người mới')} people={data.newcomers.map((n) => ({ key: `n${n.id}`, card: n, note: fmtDate(n.joinDate) }))} />
      </div>
    </Panel>
  );
}

// --- Việc của HR ngoài hộp duyệt ---------------------------------------------------

interface HrTasks {
  headcount: number;
  openJobs: number;
  pendingRequests: number;
  incompleteProfiles: number;
  resignationsWaiting: number;
  contractsExpiring: number;
  contractsExpired: number;
  profileRequests: number;
  confirmations: { period: { id: number; startDate: string; confirmDeadline: string | null }; total: number; counts: Record<string, number>; openFeedback: number }[];
  offersWaiting: number;
}

// Dải số liệu của HR: một khung ngăn bằng kẻ mảnh như Số liệu công ty của Ban giám đốc, bấm vào số thì sang danh sách tương ứng.
export function HrFigures() {
  const query = useFetch<HrTasks>('/home/hr');
  return (
    <section aria-label={t('Số liệu nhân sự')} className="bg-card @container overflow-hidden rounded-xl border shadow-xs">
      <DataBlock query={query} rows={1}>
        {(item) => (
          <ul className="bg-rule grid grid-cols-2 gap-px @md:grid-cols-4">
            {[
              { label: t('Tổng nhân sự'), value: item.headcount, to: '/nhan-vien' },
              { label: t('Hợp đồng sắp hết hạn'), value: item.contractsExpiring, to: '/hop-dong' },
              { label: t('Vị trí đang tuyển'), value: item.openJobs, to: '/tuyen-dung/vi-tri?status=OPEN' },
              { label: t('Đơn chờ duyệt'), value: item.pendingRequests, to: '/don-tu?xem=tat-ca&trang-thai=PENDING' },
            ].map((i) => (
              <li key={i.label} className="bg-card">
                <Link to={i.to} className="group focus-visible:ring-ring flex h-full flex-col px-4 py-3 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset">
                  <span className="text-muted-foreground group-hover:text-primary text-xs font-medium transition-colors duration-150">{i.label}</span>
                  <span className="num mt-1.5 text-[22px] leading-none font-semibold">{i.value}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </DataBlock>
    </section>
  );
}

function hrTaskList(item: HrTasks): Task[] {
  const contracts = [item.contractsExpiring ? t('{contractsExpiring} sắp hết hạn', { contractsExpiring: item.contractsExpiring }) : '', item.contractsExpired ? t('{contractsExpired} đã hết hạn chưa ký mới', { contractsExpired: item.contractsExpired }) : ''].filter(Boolean);
  return [
    ...(item.resignationsWaiting ? [{ title: t('{resignationsWaiting} đơn xin nghỉ việc đã duyệt', { resignationsWaiting: item.resignationsWaiting }), detail: t('Chờ HR xác nhận nghỉ việc'), to: '/don-tu?xem=tat-ca' }] : []),
    ...(item.incompleteProfiles ? [{ title: t('{incompleteProfiles} nhân viên chưa đủ hồ sơ', { incompleteProfiles: item.incompleteProfiles }), detail: t('Tài khoản, hợp đồng, lịch làm việc hoặc quản lý'), to: '/nhan-vien/can-hoan-tat' }] : []),
    ...(contracts.length ? [{ title: t('{contractsExpiring} hợp đồng cần xử lý', { contractsExpiring: item.contractsExpiring + item.contractsExpired }), detail: contracts.join(', '), to: '/hop-dong' }] : []),
    ...(item.profileRequests ? [{ title: t('{profileRequests} đề nghị cập nhật hồ sơ', { profileRequests: item.profileRequests }), detail: t('Chờ duyệt'), to: '/nhan-vien' }] : []),
    ...item.confirmations.map((c) => ({
      title: t('Xác nhận bảng công {startDate}', { startDate: fmtMonth(c.period.startDate).toLowerCase() }),
      detail: t('{CONFIRMED}/{total} đã xác nhận{x}', { CONFIRMED: c.counts.CONFIRMED, total: c.total, x: c.openFeedback ? t(', {openFeedback} báo sai chờ xử lý', { openFeedback: c.openFeedback }) : '' }),
      to: '/cham-cong/bang-cong?xem=xac-nhan',
    })),
    ...(item.offersWaiting ? [{ title: t('{offersWaiting} thư mời nhận việc', { offersWaiting: item.offersWaiting }), detail: t('Chờ ứng viên trả lời'), to: '/tuyen-dung/ung-vien' }] : []),
  ];
}

// --- System Admin ------------------------------------------------------------------

interface AdminOverview {
  accounts: { status: 'ACTIVE' | 'TEMP_LOCKED' | 'LOCKED'; n: number }[];
  withoutAccount: number;
  audit: { id: number; at: string; actorName: string; action: string; objectType: string }[];
}

export function AdminBlock() {
  const query = useFetch<AdminOverview>('/home/admin');
  return (
    <DataBlock query={query} rows={4}>
      {(data) => {
        const count = (status: string) => data.accounts.find((a) => a.status === status)?.n ?? 0;
        return (
          <div className="space-y-4">
            <KpiStrip
              items={[
                { label: t('Tài khoản hoạt động'), value: count('ACTIVE'), icon: ShieldCheck, tone: 'good' },
                { label: t('Khóa tạm do sai mật khẩu'), value: count('TEMP_LOCKED'), icon: KeyRound, tone: 'warn' },
                { label: t('Đã khóa'), value: count('LOCKED'), icon: Lock, tone: 'off' },
                { label: t('Nhân viên chưa có tài khoản'), value: data.withoutAccount, icon: UserX, tone: 'info' },
              ]}
            />
            <Panel title={t('Thao tác gần đây')} actions={<MoreLink to="/cau-hinh/nhat-ky" />}>
              <ul className="divide-rule divide-y text-sm">
                {data.audit.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5">
                    <span><span className="font-medium">{a.actorName}</span> {a.action.toLowerCase()}</span>
                    <span className="num text-muted-foreground text-xs">{fmtDateTime(a.at)}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>
        );
      }}
    </DataBlock>
  );
}
