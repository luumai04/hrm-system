import { Building2, BriefcaseBusiness, CalendarCheck, CalendarClock, CalendarOff, CalendarPlus, Clock, ClipboardList, FileSpreadsheet, Fingerprint, MapPin, ShieldCheck, UserCheck, UserPlus, UserRound, Users, UsersRound, UserX, type LucideIcon } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DataBlock, KpiStrip, PageHeader, Panel } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';
import { fmtDay, fmtLongDate, fmtNumber, fmtTime, monthRange, todayText } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import { TodaySummary, usePunch, type TodayPunch } from '@/modules/att/punch';
import { AttendanceStrip, ToneLegend, type CalendarDay } from '@/modules/att/shared';
import { AbsentTodayBlock, AdminBlock, AlertsBlock, AnnouncementsBlock, CelebrationsBlock, HrTasksBlock, MoreLink, TodosBlock } from './blocks';
import { BoardFigures } from './BoardPage';
import { InboxList, isRequestItem, type InboxItem } from './InboxPage';

interface HomeData {
  today: string;
  me: TodayPunch | null;
  balance: { available: number; carryValid: number; carryExpiry: string | null; held: number } | null;
  attendance: { scheduled: number; present: number; late: number; notIn: number; leave: number; onsite: number } | null;
  inboxCount: number;
  interviews: { id: number; name: string; startAt: string; fullName: string; jobTitle: string }[];
  jobs: { id: number; title: string; quantity: number; stageCounts: Record<string, number> }[];
}

const PUNCH_BUTTON = 'h-12 w-full px-6 sm:w-auto';

// Nút theo cấu hình công ty: Onsite chấm ở màn GPS, có máy thì không có nút, bật camera thì sang trang Chấm công để chụp.
function PunchAction({ data }: { data: TodayPunch }) {
  const punch = usePunch();
  if (data.onsite) {
    return (
      <Button asChild size="lg" className={PUNCH_BUTTON}>
        <Link to="/cham-cong?che-do=onsite">
          <MapPin />
          Chấm công Onsite
        </Link>
      </Button>
    );
  }
  if (!data.webPunch) return <p className="text-muted-foreground text-sm">Chấm công tại máy của công ty.</p>;
  if (data.camera) {
    return (
      <Button asChild size="lg" className={PUNCH_BUTTON}>
        <Link to="/cham-cong">
          <Fingerprint />
          Chấm công
        </Link>
      </Button>
    );
  }
  return (
    <Button size="lg" className={PUNCH_BUTTON} disabled={punch.isPending} onClick={() => punch.mutate()}>
      <Fingerprint />
      {punch.isPending ? 'Đang lấy vị trí' : 'Chấm công'}
    </Button>
  );
}

// Việc chính của nhân viên mỗi ngày: nút lớn, ngay đầu trang (hrm-code mục 6).
function PunchPanel({ data }: { data: TodayPunch }) {
  const done = data.required > 0 && data.punches.length >= data.required;
  return (
    <section className="bg-card flex flex-col gap-4 rounded-xl border p-5 shadow-xs sm:flex-row sm:items-center">
      <span className={`flex size-12 flex-none items-center justify-center rounded-full ${done ? 'tone-good' : 'tone-info'}`}>
        <Fingerprint aria-hidden className="size-6" />
      </span>
      <div className="min-w-0 flex-1"><TodaySummary data={data} /></div>
      <PunchAction data={data} />
    </section>
  );
}

function MonthPanel({ employeeId }: { employeeId: number }) {
  const navigate = useNavigate();
  const query = useFetch<CalendarDay[]>(`/att/timesheet/calendar/${employeeId}`, monthRange(todayText()));
  return (
    <Panel title="Công tháng này" actions={<MoreLink to="/cham-cong/cua-toi" />}>
      <DataBlock query={query} rows={1}>
        {(days) => (
          <div className="space-y-3">
            <AttendanceStrip days={days} onPick={() => navigate('/cham-cong/cua-toi')} />
            <ToneLegend />
          </div>
        )}
      </DataBlock>
    </Panel>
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
  { label: 'Tạo đơn từ', to: '/don-tu?tao=1', icon: CalendarPlus, fn: 'lvo.leave', action: 'create', needsEmployee: true },
  { label: 'Yêu cầu OT', to: '/don-tu/ot', icon: ClipboardList, fn: 'att.ot', action: 'create', needsEmployee: true },
  { label: 'Thêm nhân viên', to: '/nhan-vien', icon: UserPlus, fn: 'core.employee', action: 'create' },
  { label: 'Phân ca', to: '/cham-cong/phan-ca', icon: CalendarClock, fn: 'att.assign', action: 'create' },
  { label: 'Bảng công', to: '/cham-cong/bang-cong', icon: FileSpreadsheet, fn: 'att.export' },
  { label: 'Mở vị trí tuyển', to: '/tuyen-dung/vi-tri', icon: BriefcaseBusiness, fn: 'rec.job', action: 'create' },
];

function Shortcuts() {
  const { can, me } = useAuth();
  const items = SHORTCUTS.filter((s) => can(s.fn, s.action) && (!s.needsEmployee || Boolean(me?.employeeId)));
  if (!items.length) return null;
  return (
    <Panel title="Lối tắt">
      <ul className="grid grid-cols-2 gap-2">
        {items.map((s) => (
          <li key={s.to}>
            <Link to={s.to} className="hover:border-primary/40 hover:bg-primary-soft flex h-full flex-col items-start gap-2 rounded-lg border p-3 transition-colors duration-150">
              <span className="tone-info flex size-8 items-center justify-center rounded-lg">
                <s.icon aria-hidden className="size-4" />
              </span>
              <span className="text-sm font-medium">{s.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function InboxPanel({ items }: { items: InboxItem[] }) {
  if (!items.length) return null;
  // Việc tuyển dụng không có ở trang Đơn từ nên luôn hiện ở đây; đơn từ chỉ lấp cho đủ 4 dòng.
  const elsewhere = items.filter((i) => !isRequestItem(i));
  const requests = items.filter(isRequestItem).slice(0, Math.max(0, 4 - elsewhere.length));
  return (
    <Panel title={`Cần bạn duyệt (${items.length})`} actions={<MoreLink to="/don-tu?xem=can-duyet" />}>
      <InboxList items={[...elsewhere, ...requests]} />
    </Panel>
  );
}

function TodayKpis({ data }: { data: NonNullable<HomeData['attendance']> }) {
  return (
    <KpiStrip
      items={[
        { label: 'Có lịch hôm nay', value: data.scheduled, icon: CalendarCheck, tone: 'info' },
        { label: 'Có mặt', value: data.present, icon: UserCheck, tone: 'good' },
        { label: 'Đi muộn', value: data.late, icon: Clock, tone: 'warn' },
        { label: 'Chưa chấm', value: data.notIn, icon: UserX, tone: 'bad' },
        { label: 'Nghỉ phép', value: data.leave, icon: CalendarOff, tone: 'off' },
        { label: 'Onsite', value: data.onsite, icon: MapPin, tone: 'info' },
      ]}
    />
  );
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
        <p className="text-muted-foreground text-sm">Không có vòng phỏng vấn nào trong 7 ngày tới.</p>
      )}
    </Panel>
  );
}

function JobsPanel({ jobs }: { jobs: HomeData['jobs'] }) {
  if (!jobs.length) return null;
  return (
    <Panel title="Vị trí đang tuyển" actions={<MoreLink to="/tuyen-dung/vi-tri" />}>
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

// Mỗi vai trò một phần riêng; người giữ nhiều vai trò thấy các phần gộp trên một trang, sắp theo vai trò chính (quyết định của chủ dự án).
function Section({ icon: Icon, title, note, children }: { icon: LucideIcon; title: string; note: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-3">
      <header className="flex flex-wrap items-baseline gap-x-2 border-b pb-2">
        <Icon aria-hidden className="text-primary size-5 self-center" />
        <h2>{title}</h2>
        <span className="text-muted-foreground text-sm">{note}</span>
      </header>
      {children}
    </section>
  );
}

const ROLE_ORDER = ['BOARD', 'HR', 'MANAGER', 'INTERVIEWER', 'EMPLOYEE', 'ADMIN'] as const;
type RoleKey = (typeof ROLE_ORDER)[number];

export function HomePage() {
  const { me, can, hasRole } = useAuth();
  const query = useFetch<HomeData>('/home');
  const inbox = useFetch<InboxItem[]>('/home/inbox');
  const firstName = me?.name.trim().split(/\s+/).at(-1);
  // Phần "Của tôi" dành cho ai có hồ sơ nhân viên; các phần khác theo vai trò hệ thống đang giữ.
  const holds: Record<RoleKey, boolean> = {
    BOARD: can('home.board'),
    HR: hasRole('HR'),
    MANAGER: hasRole('MANAGER'),
    INTERVIEWER: hasRole('INTERVIEWER'),
    EMPLOYEE: Boolean(me?.employeeId),
    ADMIN: hasRole('ADMIN'),
  };
  const sections = ROLE_ORDER.filter((r) => holds[r]);
  // Khối dùng chung chỉ hiện một lần, ở phần đầu tiên cần nó.
  const leader = sections.find((r) => r === 'BOARD' || r === 'HR' || r === 'MANAGER');
  const recruiting = holds.HR ? 'HR' : 'INTERVIEWER';

  return (
    <>
      <PageHeader title={firstName ? `Xin chào, ${firstName}` : 'Tổng quan'} note={fmtLongDate(todayText())} />
      <DataBlock query={query} rows={6}>
        {(data) => {
          const sharedTop = (role: RoleKey, absentTitle: string) =>
            leader === role ? (
              <>
                <InboxPanel items={inbox.data ?? []} />
                {data.attendance ? <TodayKpis data={data.attendance} /> : null}
                <AbsentTodayBlock title={absentTitle} link="/don-tu/lich-vang" />
                <AlertsBlock title={role === 'MANAGER' ? 'Cảnh báo quá tải trong team' : 'Cảnh báo quá tải'} />
              </>
            ) : null;
          const parts: Record<RoleKey, ReactNode> = {
            BOARD: (
              <Section icon={Building2} title="Số liệu công ty" note="Ban giám đốc, chỉ xem">
                {sharedTop('BOARD', 'Toàn công ty hôm nay')}
                <BoardFigures />
              </Section>
            ),
            HR: (
              <Section icon={Users} title="Nhân sự" note="Việc của HR hôm nay">
                {sharedTop('HR', 'Ai vắng hôm nay')}
                <HrTasksBlock />
                <div className="grid gap-4 md:grid-cols-2">
                  <InterviewsPanel items={data.interviews} title="Phỏng vấn 7 ngày tới" />
                  <JobsPanel jobs={data.jobs} />
                </div>
              </Section>
            ),
            MANAGER: (
              <Section icon={UsersRound} title="Team của bạn" note="Duyệt đơn và tình hình team">
                {sharedTop('MANAGER', 'Team hôm nay')}
              </Section>
            ),
            INTERVIEWER:
              recruiting === 'INTERVIEWER' ? (
                <Section icon={BriefcaseBusiness} title="Phỏng vấn" note="Lịch được phân công, phiếu cần nộp nằm ở Việc cần làm">
                  <InterviewsPanel items={data.interviews} title="Lịch phỏng vấn 7 ngày tới" />
                </Section>
              ) : null,
            EMPLOYEE: (
              <Section icon={UserRound} title="Của tôi" note="Chấm công, công, việc cần làm">
                {data.me ? <PunchPanel data={data.me} /> : null}
                {!leader ? <InboxPanel items={inbox.data ?? []} /> : null}
                <TodosBlock />
                {!leader ? <AlertsBlock title="Cảnh báo của tôi" mineOnly employeeId={me?.employeeId} /> : null}
                {me?.employeeId ? <MonthPanel employeeId={me.employeeId} /> : null}
              </Section>
            ),
            ADMIN: (
              <Section icon={ShieldCheck} title="Quản trị hệ thống" note="Tài khoản, phân quyền, nhật ký">
                <AdminBlock />
              </Section>
            ),
          };
          return (
            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <div className="min-w-0 space-y-6">
                <AnnouncementsBlock />
                {sections.map((role) => <Fragment key={role}>{parts[role]}</Fragment>)}
              </div>
              <div className="min-w-0 space-y-4">
                <Shortcuts />
                {data.balance ? (
                <Panel title="Phép năm" actions={<MoreLink to="/phep-cua-toi" />}>
                  <div className="flex items-end gap-2">
                    <span className="num text-primary text-[32px] leading-none font-semibold">{fmtNumber(data.balance.available, 1)}</span>
                    <span className="text-muted-foreground pb-0.5">ngày khả dụng</span>
                  </div>
                  <p className="text-muted-foreground mt-2 text-xs">
                    Tạm giữ {fmtNumber(data.balance.held, 1)} ngày
                    {data.balance.carryValid ? `, phép chuyển năm ${data.balance.carryValid} ngày đến ${data.balance.carryExpiry}` : ''}
                  </p>
                  {can('lvo.leave', 'create') ? (
                    <Button asChild variant="outline" size="sm" className="mt-3 w-full">
                      <Link to="/don-tu?tao=1">Tạo đơn từ</Link>
                    </Button>
                  ) : null}
                </Panel>
                ) : null}
                <CelebrationsBlock />
              </div>
            </div>
          );
        }}
      </DataBlock>
    </>
  );
}
