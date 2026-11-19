import { AlertTriangle, Cake, CalendarHeart, CheckCircle2, ChevronRight, FileClock, KeyRound, ListTodo, Lock, Megaphone, Paperclip, Pin, ShieldCheck, Sparkles, UserPlus, UserX } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { DataBlock, KpiStrip, Panel, PersonAvatar, StatusBadge } from '@/components/data/page';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime, fmtMonth, todayText } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { cn } from '@/lib/utils';
import { Attachments, LinkedText, type AttachedFile } from './Attachments';

export function MoreLink({ to, label = 'Xem tất cả' }: { to: string; label?: string }) {
  return (
    <Link className="text-primary inline-flex items-center gap-0.5 text-sm font-medium hover:underline" to={to}>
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

// compact: trang Tổng quan chỉ hiện ảnh đầu tiên để trang không dài; đủ file xem ở Bảng tin.
export function AnnouncementItem({ item, actions, compact }: { item: Announcement; actions?: ReactNode; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const read = useAction(() => api.post(`/announcements/${item.id}/read`), { refresh: '/announcements' });
  const toggle = () => {
    setOpen(!open);
    if (!open && !item.read) read.mutate();
  };
  return (
    <li className="py-2.5 first:pt-0 last:pb-0">
      <button type="button" onClick={toggle} className="flex w-full items-start gap-2 text-left" aria-expanded={open}>
        {item.pinned ? <Pin aria-label="Tin ghim" className="text-primary mt-1 size-3.5 flex-none" /> : <span aria-hidden className={cn('mt-2 size-2 flex-none rounded-full', item.read ? 'bg-transparent' : 'bg-primary')} />}
        <span className="min-w-0 flex-1">
          <span className={cn('block', !item.read && 'font-semibold')}>{item.title}</span>
          <span className="text-muted-foreground block text-xs">
            {item.createdBy}, {fmtDateTime(item.createdAt)}
            {item.departmentIds.length ? ' · gửi một số phòng ban' : ''}
            {item.expired ? ' · đã hết hiển thị' : ''}
            {item.files.length ? <>{' · '}<span className="inline-flex items-center gap-0.5"><Paperclip aria-hidden className="size-3" />{item.files.length} file</span></> : null}
          </span>
        </span>
      </button>
      {open ? (
        <div className="mt-2 ml-5">
          <p className="text-sm break-words whitespace-pre-line"><LinkedText text={item.body} /></p>
          <Attachments files={compact ? item.files.filter((f) => f.mime.startsWith('image/')).slice(0, 1) : item.files} />
          {item.link ? <Link className="text-primary mt-2 inline-flex items-center gap-1 text-sm font-medium hover:underline" to={item.link}>Xem văn bản <ChevronRight aria-hidden className="size-4" /></Link> : null}
          {compact && item.files.length > 1 ? <Link className="text-primary mt-1 inline-block text-xs hover:underline" to="/bang-tin">Xem đủ {item.files.length} file ở Bảng tin</Link> : null}
        </div>
      ) : null}
      {actions ? <div className="mt-1 ml-5 flex flex-wrap gap-2">{actions}</div> : null}
    </li>
  );
}

export function AnnouncementsBlock() {
  const query = useFetch<Announcement[]>('/announcements');
  // Tổng quan chỉ giữ tin còn hiện; tin ghim và chưa đọc lên đầu.
  const items = (query.data ?? []).filter((a) => !a.expired).sort((a, b) => Number(b.pinned) - Number(a.pinned) || Number(a.read) - Number(b.read)).slice(0, 4);
  if (!items.length) return null;
  const unread = (query.data ?? []).filter((a) => !a.expired && !a.read).length;
  return (
    <Panel title={<span className="inline-flex items-center gap-2"><Megaphone aria-hidden className="size-4" />Bảng tin{unread ? <StatusBadge label={`${unread} chưa đọc`} tone="info" /> : null}</span>} actions={<MoreLink to="/bang-tin" />}>
      <ul className="divide-rule divide-y">
        {items.map((a) => <AnnouncementItem key={a.id} item={a} compact />)}
      </ul>
    </Panel>
  );
}

// --- HOME-02: việc cần làm của tôi ------------------------------------------------

interface Todo {
  kind: string;
  title: string;
  detail: string;
  link: string;
}

export function TodosBlock() {
  const query = useFetch<Todo[]>('/home/todos');
  return (
    <Panel title={<span className="inline-flex items-center gap-2"><ListTodo aria-hidden className="size-4" />Việc cần làm của tôi</span>}>
      <DataBlock query={query} rows={2}>
        {(items) =>
          items.length ? (
            <ul className="divide-rule divide-y">
              {items.map((t) => (
                <li key={`${t.kind}-${t.title}`}>
                  <Link to={t.link} className="hover:bg-muted/60 -mx-2 flex items-center gap-3 rounded-md px-2 py-2">
                    <span className="tone-warn flex size-8 flex-none items-center justify-center rounded-full"><AlertTriangle aria-hidden className="size-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{t.title}</span>
                      <span className="text-muted-foreground block truncate text-xs">{t.detail}</span>
                    </span>
                    <ChevronRight aria-hidden className="text-muted-foreground size-4 flex-none" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground flex items-center gap-2 text-sm"><CheckCircle2 aria-hidden className="text-primary size-4" />Không có việc nào đang chờ bạn.</p>
          )
        }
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
interface AbsentToday {
  leave: Person[];
  onsite: Person[];
  away: Person[];
  notIn: Person[];
  late: Person[];
}

const ABSENT_GROUPS: { key: keyof AbsentToday; label: string; tone: 'off' | 'info' | 'bad' | 'warn' }[] = [
  { key: 'notIn', label: 'Chưa chấm công', tone: 'bad' },
  { key: 'late', label: 'Đi muộn', tone: 'warn' },
  { key: 'leave', label: 'Nghỉ', tone: 'off' },
  { key: 'onsite', label: 'Onsite', tone: 'info' },
  { key: 'away', label: 'Làm ngoài văn phòng', tone: 'info' },
];

export function AbsentTodayBlock({ title, link }: { title: string; link?: string }) {
  const query = useFetch<AbsentToday>('/home/absent-today');
  return (
    <Panel title={title} actions={link ? <MoreLink to={link} label="Lịch vắng mặt" /> : undefined}>
      <DataBlock query={query} rows={3}>
        {(data) => {
          const groups = ABSENT_GROUPS.filter((g) => data[g.key].length);
          if (!groups.length) return <p className="text-muted-foreground text-sm">Hôm nay mọi người đều đi làm đúng giờ.</p>;
          return (
            <dl className="space-y-3">
              {groups.map((g) => (
                <div key={g.key} className="grid gap-1.5 sm:grid-cols-[9rem_minmax(0,1fr)]">
                  <dt><StatusBadge label={`${g.label} · ${data[g.key].length}`} tone={g.tone} /></dt>
                  <dd className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
                    {data[g.key].map((p) => (
                      <Link key={p.employeeId} to={`/nhan-vien/${p.employeeId}`} title={p.departmentName} className="hover:text-primary hover:underline">
                        {p.fullName}
                        {g.key === 'late' ? <span className="num text-muted-foreground"> {p.lateMinutes}p</span> : null}
                      </Link>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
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
      {items.length > 8 ? <p className="text-muted-foreground mt-2 text-xs">và {items.length - 8} cảnh báo khác.</p> : null}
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
      {people.length > 6 ? <p className="text-muted-foreground text-xs">và {people.length - 6} người khác</p> : null}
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
        <PeopleList icon={Cake} title="Sinh nhật" people={data.birthdays.map((b) => ({ key: `b${b.id}`, card: b, note: b.isToday ? 'Hôm nay' : dayMonth(b.day), highlight: b.isToday }))} />
        <PeopleList icon={CalendarHeart} title="Kỷ niệm năm làm việc" people={data.anniversaries.map((a) => ({ key: `a${a.id}`, card: a, note: `${a.years} năm, ${dayMonth(a.day)}` }))} />
        <PeopleList icon={UserPlus} title="Chào mừng người mới" people={data.newcomers.map((n) => ({ key: `n${n.id}`, card: n, note: fmtDate(n.joinDate) }))} />
      </div>
    </Panel>
  );
}

// --- Việc của HR ngoài hộp duyệt ---------------------------------------------------

interface HrTasks {
  incompleteProfiles: number;
  resignationsWaiting: number;
  contractsExpiring: number;
  contractsExpired: number;
  profileRequests: number;
  confirmations: { period: { id: number; startDate: string; confirmDeadline: string | null }; total: number; counts: Record<string, number>; openFeedback: number }[];
  offersWaiting: number;
}

export function HrTasksBlock() {
  const query = useFetch<HrTasks>('/home/hr');
  return (
    <Panel title={<span className="inline-flex items-center gap-2"><FileClock aria-hidden className="size-4" />Việc của HR</span>}>
      <DataBlock query={query} rows={3}>
        {(t) => {
          const rows = [
            { show: t.resignationsWaiting > 0, text: `${t.resignationsWaiting} đơn xin nghỉ việc đã duyệt, chờ HR cho nghỉ việc`, to: '/don-tu?xem=tat-ca' },
            { show: t.incompleteProfiles > 0, text: `${t.incompleteProfiles} nhân viên chưa đủ hồ sơ (tài khoản, hợp đồng, lịch làm việc, quản lý)`, to: '/nhan-vien/can-hoan-tat' },
            { show: t.contractsExpiring + t.contractsExpired > 0, text: `${t.contractsExpiring} hợp đồng sắp hết hạn, ${t.contractsExpired} đã hết hạn chưa ký mới`, to: '/hop-dong' },
            { show: t.profileRequests > 0, text: `${t.profileRequests} đề nghị cập nhật hồ sơ chờ duyệt`, to: '/nhan-vien' },
            ...t.confirmations.map((c) => ({
              show: true,
              text: `Xác nhận bảng công ${fmtMonth(c.period.startDate).toLowerCase()}: ${c.counts.CONFIRMED}/${c.total} đã xác nhận${c.openFeedback ? `, ${c.openFeedback} báo sai chờ xử lý` : ''}`,
              to: '/cham-cong/bang-cong?xem=xac-nhan',
            })),
            { show: t.offersWaiting > 0, text: `${t.offersWaiting} thư mời nhận việc chờ ứng viên trả lời`, to: '/tuyen-dung/ung-vien' },
          ].filter((r) => r.show);
          return rows.length ? (
            <ul className="divide-rule divide-y">
              {rows.map((r) => (
                <li key={r.text}>
                  <Link to={r.to} className="hover:bg-muted/60 -mx-2 flex items-center justify-between gap-3 rounded-md px-2 py-2 text-sm">
                    {r.text}
                    <ChevronRight aria-hidden className="text-muted-foreground size-4 flex-none" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">Không có hợp đồng, đề nghị hay đợt xác nhận nào cần xử lý.</p>
          );
        }}
      </DataBlock>
    </Panel>
  );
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
                { label: 'Tài khoản hoạt động', value: count('ACTIVE'), icon: ShieldCheck, tone: 'good' },
                { label: 'Khóa tạm do sai mật khẩu', value: count('TEMP_LOCKED'), icon: KeyRound, tone: 'warn' },
                { label: 'Đã khóa', value: count('LOCKED'), icon: Lock, tone: 'off' },
                { label: 'Nhân viên chưa có tài khoản', value: data.withoutAccount, icon: UserX, tone: 'info' },
              ]}
            />
            <Panel title="Thao tác gần đây" actions={<MoreLink to="/he-thong/nhat-ky" />}>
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
