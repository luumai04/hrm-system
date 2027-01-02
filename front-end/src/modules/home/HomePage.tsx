import { BriefcaseBusiness, CalendarClock, CalendarPlus, ClipboardList, FileSpreadsheet, Fingerprint, MapPin, UserPlus, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { t } from '@i18n';
import { DataBlock, PageHeader, Panel } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';
import { fmtDay, fmtLongDate, fmtNumber, fmtTime, todayText } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import { cn } from '@/lib/utils';
import { usePunch, type TodayPunch } from '@/modules/att/punch';
import { AttendancePanel } from './AttendancePanel';
import { AbsentTodayBlock, AdminBlock, AlertsBlock, AnnouncementsBlock, CelebrationsBlock, HrFigures, MoreLink, TasksPanel, type Task } from './blocks';
import { MonthPanel, MyMonthPanel, MyRequestsPanel, UpcomingPanel } from './MyWork';
import { BoardFigures } from './BoardPage';
import { isRequestItem, type InboxItem } from './inbox';

interface HomeData {
  today: string;
  me: TodayPunch | null;
  balance: { available: number; carryValid: number; carryExpiry: string | null; held: number } | null;
  attendance: { scheduled: number; present: number; late: number; notIn: number; leave: number; onsite: number } | null;
  inboxCount: number;
  interviews: { id: number; name: string; startAt: string; fullName: string; jobTitle: string }[];
  jobs: { id: number; title: string; quantity: number; stageCounts: Record<string, number> }[];
}

const PUNCH_BUTTON = 'h-12 w-full px-6 sm:w-auto lg:max-xl:h-10 lg:max-xl:px-4';

// Mọi hàng hai cột của trang dùng chung một tỷ lệ để các khung thẳng cột. Màn 1024–1279px vẫn giữ hai cột, cột phụ cố định 17rem.
const TWO_COLUMNS = 'grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]';

// Nút theo cấu hình công ty: Onsite chấm ở màn GPS, có máy thì không có nút, bật camera thì sang trang Chấm công để chụp.
function PunchAction({ data }: { data: TodayPunch }) {
  const punch = usePunch();
  if (data.onsite) {
    return (
      <Button asChild size="lg" className={PUNCH_BUTTON}>
        <Link to="/cham-cong?che-do=onsite">
          <MapPin />
          {t('Chấm công khi đi công tác')}
        </Link>
      </Button>
    );
  }
  if (!data.webPunch) return <p className="text-muted-foreground text-sm">{t('Chấm công tại máy của công ty.')}</p>;
  if (data.camera) {
    return (
      <Button asChild size="lg" className={PUNCH_BUTTON}>
        <Link to="/cham-cong">
          <Fingerprint />
          {t('Chấm công@@nút')}
        </Link>
      </Button>
    );
  }
  return (
    <Button size="lg" className={PUNCH_BUTTON} disabled={punch.isPending} onClick={() => punch.mutate()}>
      <Fingerprint />
      {punch.isPending ? t('Đang lấy vị trí') : t('Chấm công@@nút')}
    </Button>
  );
}

// Khung đầu trang, giống nhau ở mọi vai trò: chấm công, phép năm và lối tắt gộp một khung. Ca, giờ đã chấm và chi tiết phép xem ở trang riêng.
function MyDay({ punch, balance }: { punch: TodayPunch | null; balance: HomeData['balance'] }) {
  const shortcuts = useShortcuts();
  if (!punch && !balance && !shortcuts.length) return null;
  return (
    <section aria-label={t('Hôm nay của tôi')} className="bg-card divide-rule flex flex-col divide-y rounded-xl border shadow-xs">
      {punch || balance ? (
        <div className="flex flex-1 flex-col gap-4 p-5 lg:flex-row lg:items-center xl:gap-6">
          {punch ? (
            <div className="flex min-w-0 flex-1 flex-col gap-4 sm:flex-row sm:items-center">
              <h2 className="min-w-0 flex-1">{t('Chấm công hôm nay')}</h2>
              <PunchAction data={punch} />
            </div>
          ) : null}
          {balance ? (
            <Link to="/phep-cua-toi" className="group flex flex-none items-baseline gap-2 lg:block lg:border-l lg:pl-4 lg:max-xl:w-20 xl:pl-6">
              <span className="num text-[28px] leading-none font-semibold">{fmtNumber(balance.available, 1)}</span>
              <span className="group-hover:text-primary block text-xs font-medium lg:mt-1">{t('ngày phép còn lại')}</span>
            </Link>
          ) : null}
        </div>
      ) : null}
      {shortcuts.length ? (
        <nav aria-label={t('Lối tắt trang đầu')} className="grid grid-cols-2 gap-1 px-3 py-2 sm:flex sm:flex-wrap">
          {shortcuts.map((s) => (
            <Link key={s.to} to={s.to} className="hover:bg-primary-soft hover:text-primary flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-medium transition-colors duration-150 md:min-h-9">
              <s.icon aria-hidden className="text-primary size-4 flex-none" />
              {s.label}
            </Link>
          ))}
        </nav>
      ) : null}
    </section>
  );
}

interface Shortcut {
  label: string;
  to: string;
  icon: LucideIcon;
  fn: string;
  action?: 'view' | 'create' | 'update' | 'approve';
  needsEmployee?: boolean;
}

// Lối tắt theo quyền: không có quyền thì không hiện.
const SHORTCUTS: Shortcut[] = [
  { label: t('Tạo đơn từ'), to: '/don-tu?tao=1', icon: CalendarPlus, fn: 'lvo.leave', action: 'create', needsEmployee: true },
  { label: t('Đơn làm thêm giờ'), to: '/don-tu/ot', icon: ClipboardList, fn: 'att.ot', action: 'create', needsEmployee: true },
  { label: t('Thêm nhân viên'), to: '/nhan-vien?tao=1', icon: UserPlus, fn: 'core.employee', action: 'create' },
  { label: t('Phân ca'), to: '/cham-cong/phan-ca', icon: CalendarClock, fn: 'att.assign', action: 'create' },
  { label: t('Bảng công'), to: '/cham-cong/bang-cong', icon: FileSpreadsheet, fn: 'att.export' },
  { label: t('Mở vị trí tuyển'), to: '/tuyen-dung/vi-tri', icon: BriefcaseBusiness, fn: 'rec.job', action: 'create' },
];

function useShortcuts() {
  const { can, me } = useAuth();
  return SHORTCUTS.filter((s) => can(s.fn, s.action) && (!s.needsEmployee || Boolean(me?.employeeId)));
}

// Tổng quan chỉ báo có việc chờ duyệt; xem và duyệt ở trang Đơn từ, việc tuyển dụng ở trang của nó.
function approvalTasks(items: InboxItem[]): Task[] {
  const requests = items.filter(isRequestItem);
  const senders = [...new Set(requests.map((i) => i.employeeName))];
  return [
    ...(requests.length
      ? [{ to: '/don-tu?xem=can-duyet', title: t('{n} đơn đang chờ bạn duyệt', { n: requests.length }), detail: `${senders.slice(0, 3).join(', ')}${senders.length > 3 ? t(' và {n} người khác', { n: senders.length - 3 }) : ''}` }]
      : []),
    ...items.filter((i) => !isRequestItem(i)).map((i) => ({ to: i.link ?? '/tuyen-dung/vi-tri', title: t('{title} chờ bạn duyệt', { title: i.title }), detail: i.employeeName })),
  ];
}

function InterviewsPanel({ items, title }: { items: HomeData['interviews']; title: string }) {
  return (
    <Panel title={title} actions={<MoreLink to="/tuyen-dung/phong-van" />}>
      {items.length ? (
        <ul className="space-y-2">
          {items.map((i) => (
            <li key={i.id} className="flex items-center gap-3">
              <span className="tone-info flex w-12 flex-none flex-col items-center rounded-lg py-1 leading-tight">
                <span className="num text-sm font-semibold">{fmtDay(i.startAt.slice(0, 10))}</span>
                <span className="num text-xs">{fmtTime(i.startAt)}</span>
              </span>
              <span className="min-w-0">
                <span className="block truncate font-medium">{i.fullName}</span>
                <span className="text-muted-foreground block truncate text-xs">{i.jobTitle}, {i.name}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm">{t('Không có vòng phỏng vấn nào trong 7 ngày tới.')}</p>
      )}
    </Panel>
  );
}

function JobsPanel({ jobs }: { jobs: HomeData['jobs'] }) {
  if (!jobs.length) return null;
  return (
    <Panel title={t('Vị trí đang tuyển')} actions={<MoreLink to="/tuyen-dung/vi-tri" />}>
      <ul className="space-y-3">
        {jobs.map((job) => {
          const hired = job.stageCounts.HIRED ?? 0;
          return (
            <li key={job.id}>
              <Link to={`/tuyen-dung/vi-tri/${job.id}`} className="group block">
                <span className="flex justify-between gap-2 text-sm">
                  <span className="group-hover:text-primary truncate font-medium">{job.title}</span>
                  <span className="num text-muted-foreground flex-none">{hired}/{job.quantity}</span>
                </span>
                <span className="bg-muted mt-1.5 block h-1.5 overflow-hidden rounded-full">
                  <span className="bg-primary block h-full" style={{ width: `${Math.min(100, (hired / job.quantity) * 100)}%` }} />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

// Hai cột bất đối xứng, mỗi cột xếp liền từ trên xuống, không ép bằng nhau; riêng biểu đồ cao thêm khi cột phụ dài hơn.
// Trên điện thoại hai cột nhập một, bốn khung đầu theo thứ tự: của tôi, bảng tin, số liệu, việc cần làm.
function Columns({ mine, news, figures, tasks, main, side }: Record<'mine' | 'news' | 'figures' | 'tasks' | 'main' | 'side', ReactNode>) {
  const column = 'flex min-w-0 flex-col gap-4 max-lg:contents';
  return (
    <div className={TWO_COLUMNS}>
      <div className={column}>
        <div className="min-w-0 empty:hidden max-lg:-order-4">{mine}</div>
        <div className="min-w-0 empty:hidden max-lg:-order-2">{figures}</div>
        {main}
      </div>
      <div className={column}>
        <div className="min-w-0 max-lg:-order-3">{news}</div>
        <div className="min-w-0 max-lg:-order-1">{tasks}</div>
        {side}
      </div>
    </div>
  );
}

// Vai trò quản lý cao nhất quyết định phần đầu trang; người giữ nhiều vai trò thấy các phần gộp trên một trang (quyết định của chủ dự án).
const ABSENT_TITLE = { BOARD: t('Toàn công ty hôm nay'), HR: t('Ai vắng hôm nay'), MANAGER: t('Nhân viên dưới quyền hôm nay') };

// Thứ tự trang: cột chính là khung của tôi, số liệu, chấm công; cột phụ là bảng tin, việc cần làm rồi khối của riêng mình.
export function HomePage() {
  const { me, can, hasRole } = useAuth();
  const query = useFetch<HomeData>('/home');
  const inbox = useFetch<InboxItem[]>('/home/inbox');
  const firstName = me?.name.trim().split(/\s+/).at(-1);
  const isHr = hasRole('HR');
  const leader = can('home.board') ? 'BOARD' : isHr ? 'HR' : hasRole('MANAGER') ? 'MANAGER' : null;

  return (
    <>
      <PageHeader title={firstName ? t('Xin chào, {firstName}', { firstName }) : t('Tổng quan')} note={fmtLongDate(todayText())} />
      <DataBlock query={query} rows={6}>
        {(data) => {
          const month = me?.employeeId ? <MonthPanel employeeId={me.employeeId} /> : null;
          // Nhân viên không có khối quản lý nên xem đủ công, lịch và đơn của chính mình.
          const personal = leader ? null : me?.employeeId;
          const absent = leader ? <AbsentTodayBlock title={ABSENT_TITLE[leader]} link="/don-tu/lich-vang" /> : null;
          const columns = (figures: ReactNode) => (
            <Columns
              mine={<MyDay punch={data.me} balance={data.balance} />}
              news={<AnnouncementsBlock />}
              figures={figures}
              tasks={<TasksPanel approvals={approvalTasks(inbox.data ?? [])} hr={isHr} />}
              main={
                <>
                  {leader && data.attendance ? <AttendancePanel /> : personal ? <MyMonthPanel employeeId={personal} /> : null}
                  {leader && leader !== 'BOARD' ? absent : null}
                  {leader ? (
                    <AlertsBlock title={leader === 'MANAGER' ? t('Cảnh báo quá tải của nhân viên dưới quyền') : t('Cảnh báo quá tải')} />
                  ) : personal ? (
                    <AlertsBlock title={t('Cảnh báo của tôi')} mineOnly employeeId={personal} />
                  ) : null}
                  {hasRole('ADMIN') ? <AdminBlock /> : null}
                </>
              }
              side={
                <>
                  {personal ? <MyRequestsPanel /> : month}
                  {leader === 'BOARD' ? absent : null}
                  {me?.employeeId && (personal || leader === 'BOARD') ? <UpcomingPanel employeeId={me.employeeId} /> : null}
                  {isHr || data.interviews.length ? <InterviewsPanel items={data.interviews} title={t('Phỏng vấn 7 ngày tới')} /> : null}
                  {isHr ? <JobsPanel jobs={data.jobs} /> : null}
                  <CelebrationsBlock />
                </>
              }
            />
          );
          if (leader !== 'BOARD') return columns(leader === 'HR' ? <HrFigures /> : null);
          return (
            <BoardFigures>
              {columns}
            </BoardFigures>
          );
        }}
      </DataBlock>
    </>
  );
}
