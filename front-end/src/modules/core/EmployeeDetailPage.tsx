import { Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { t } from '@i18n';
import { FormDialog, toFormData, type Field, type FormValues } from '@/components/data/form';
import { DataBlock, Dash, EmptyBlock, KeyValues, PageHeader, Panel, PersonAvatar, StatusBadge } from '@/components/data/page';
import { DataTable, RowActions } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate, fmtDateTime, fmtSeniority, monthRange, todayText } from '@/lib/format';
import { useAction, useEmployeeOptions, useFetch, useOptions } from '@/lib/hooks';
import { EDUCATION_LEVELS, EMPLOYEE_TYPES, MARITAL_STATUSES, WORK_PLACES, WORK_TYPES } from '@/lib/labels';
import { AttendanceStrip, type CalendarDay } from '@/modules/att/shared';
import { EmployeeContracts } from './ContractsPage';
import { employeeFields } from './EmployeesPage';
import { ProfileRequestDialog, ProfileRequestPanel, type ProfileRequest } from './ProfileRequests';
import { EmployeeStatus } from './EmployeeStatus';
import { LeaveLeft, OffboardingNotices, ResignationSummary } from './OffboardingNotices';

// Trường có dấu ? chỉ có khi người xem được xem đầy đủ (CORE mục 2.3).
interface EmployeeDetail {
  id: number;
  code: string;
  fullName: string;
  gender?: string;
  birthDate?: string;
  nationalId?: string | null;
  phone?: string;
  workEmail: string;
  personalEmail?: string | null;
  address?: string | null;
  joinDate?: string;
  employeeType?: string;
  officialDate?: string | null;
  workType?: string;
  workMode?: string;
  birthPlace?: string | null;
  hometown?: string | null;
  nationality?: string | null;
  ethnicity?: string | null;
  maritalStatus?: string | null;
  nationalIdDate?: string | null;
  nationalIdPlace?: string | null;
  permanentAddress?: string | null;
  emergencyName?: string | null;
  emergencyRelation?: string | null;
  emergencyPhone?: string | null;
  educationLevel?: string | null;
  major?: string | null;
  school?: string | null;
  seniority: { years: number; months: number } | null;
  profileGaps: string[] | null;
  departmentId: number;
  avatarFileId?: number | null;
  departmentName: string;
  positionName: string;
  managerName?: string | null;
  status: string;
  resignDate?: string | null;
  leaveFrom?: string | null;
  leaveTo?: string | null;
  retentionExpired?: boolean | null;
  anonymizedAt?: string | null;
  account: { id: number; status: string } | null;
  pendingTransfers: { id: number; effectiveDate: string; reason: string; departmentName: string | null; positionName: string | null; managerName: string | null }[];
}

interface HistoryRow {
  id: number;
  at: string;
  actorName: string;
  field: string;
  oldValue: string | null;
  newValue: string | null;
  effectiveDate: string | null;
  note: string | null;
}

type DialogName = 'edit' | 'transfer' | 'suspend' | 'resign' | 'rehire' | 'account' | null;

// Đơn xin nghỉ việc đã duyệt của nhân viên; HR cho nghỉ việc thì ngày và lý do điền sẵn từ đơn.
interface ApprovedResignation {
  request: { id: number; code: string; lastDate: string; reason: string };
}

function ActionDialogs({ employee, dialog, setDialog, resignation }: { employee: EmployeeDetail; dialog: DialogName; setDialog: (d: DialogName) => void; resignation?: ApprovedResignation['request'] }) {
  const departments = useOptions('/departments', { status: 'ACTIVE' });
  const positions = useOptions('/positions', { status: 'ACTIVE' });
  const people = useEmployeeOptions();
  const { data: roles } = useFetch<{ id: number; name: string; code: string | null }[]>('/roles');
  const refresh = ['/employees', '/accounts'];
  const close = () => setDialog(null);
  const update = useAction((values: FormValues) => api.put(`/employees/${employee.id}`, values), { refresh, success: t('Đã lưu hồ sơ.'), onDone: close });
  const transfer = useAction((values: FormValues) => api.post(`/employees/${employee.id}/transfers`, { ...values, changeManager: Boolean(values.managerId) }), { refresh, success: t('Đã ghi nhận điều chuyển.'), onDone: close });
  const changeStatus = useAction((values: FormValues) => api.post(`/employees/${employee.id}/status`, values), { refresh, success: t('Đã đổi trạng thái.'), onDone: close });
  const [temp, setTemp] = useState<string | null>(null);
  const [resignOn, setResignOn] = useState<string>();
  const createAccount = useAction((values: FormValues) => api.post<{ tempPassword?: string }>('/accounts', { employeeId: employee.id, roleIds: (values.roleIds as string[]).map(Number) }), {
    refresh,
    success: t('Đã tạo tài khoản.'),
    onDone: (result: { tempPassword?: string }) => {
      close();
      if (result.tempPassword) setTemp(result.tempPassword);
    },
  });

  const profileFields = employeeFields([], [], []).filter((f) => !['departmentId', 'positionId', 'managerId'].includes(f.name));
  const transferFields: Field[] = [
    { name: 'departmentId', label: t('Phòng ban mới'), type: 'select', options: departments },
    { name: 'positionId', label: t('Chức danh mới'), type: 'select', options: positions },
    { name: 'managerId', label: t('Quản lý mới'), type: 'select', options: people },
    { name: 'effectiveDate', label: t('Ngày hiệu lực'), type: 'date', required: true },
    { name: 'reason', label: t('Lý do'), type: 'textarea', required: true },
  ];
  const resignFields: Field[] = [
    { name: 'date', label: t('Ngày nghỉ việc'), type: 'date', required: true },
    { name: 'reason', label: t('Lý do'), type: 'textarea', required: true },
    { name: 'headReplacementId', label: t('Người thay vai trò Trưởng phòng'), type: 'select', options: people, help: t('Bắt buộc nếu nhân viên đang là Trưởng phòng') },
    { name: 'managerReplacementId', label: t('Người thay vai trò Quản lý trực tiếp'), type: 'select', options: people, help: t('Bắt buộc nếu nhân viên đang quản lý người khác') },
  ];

  return (
    <>
      <FormDialog open={dialog === 'edit'} onOpenChange={close} title={t('Sửa hồ sơ')} wide fields={profileFields} initial={employee as unknown as FormValues} busy={update.isPending} onSubmit={(v) => update.mutate(v)} />
      <FormDialog open={dialog === 'transfer'} onOpenChange={close} title={t('Điều chuyển')} description={t('Ngày hiệu lực trong tương lai sẽ được áp dụng tự động.')} fields={transferFields} initial={{ effectiveDate: todayText() }} busy={transfer.isPending} onSubmit={(v) => transfer.mutate(v)} />
      <FormDialog open={dialog === 'suspend'} onOpenChange={close} title={t('Tạm nghỉ@@nút')} fields={[{ name: 'from', label: t('Từ ngày'), type: 'date', required: true }, { name: 'to', label: t('Đến ngày'), type: 'date', required: true }, { name: 'reason', label: t('Lý do'), type: 'textarea', required: true }]} busy={changeStatus.isPending} onSubmit={(v) => changeStatus.mutate({ ...v, action: 'SUSPEND' })} />
      <FormDialog open={dialog === 'resign'} onOpenChange={close} title={t('Xác nhận nghỉ việc')} description={t('Tài khoản sẽ bị khóa sau ngày nghỉ việc.')} fields={resignFields} initial={resignation ? { date: resignation.lastDate, reason: resignation.reason } : undefined} busy={changeStatus.isPending} onSubmit={(v) => changeStatus.mutate({ ...v, action: 'RESIGN' })} onChange={(v) => setResignOn(v.date as string | undefined)} submitLabel={t('Xác nhận nghỉ việc')} danger>
        <ResignationSummary employeeId={employee.id} date={dialog === 'resign' ? (resignOn ?? resignation?.lastDate) : undefined} />
      </FormDialog>
      <FormDialog open={dialog === 'rehire'} onOpenChange={close} title={t('Tiếp nhận lại')} description={t('Giữ nguyên mã nhân viên cũ, mở lại tài khoản. Thâm niên và phép tính lại từ ngày vào làm mới.')} initial={{ joinDate: todayText() }} fields={[{ name: 'joinDate', label: t('Ngày vào làm mới'), type: 'date', required: true }, { name: 'reason', label: t('Lý do'), type: 'textarea', required: true }]} busy={changeStatus.isPending} onSubmit={(v) => changeStatus.mutate({ ...v, action: 'REHIRE' })} />
      <FormDialog open={dialog === 'account'} onOpenChange={close} title={t('Tạo tài khoản')} description={t('Tên đăng nhập: {workEmail}', { workEmail: employee.workEmail })} fields={[{ name: 'roleIds', label: t('Vai trò'), type: 'multi', required: true, options: (roles ?? []).filter((r) => r.code !== 'ADMIN' && r.code !== 'BOARD').map((r) => ({ value: String(r.id), label: r.name })) }]} initial={{ roleIds: (roles ?? []).filter((r) => r.code === 'EMPLOYEE').map((r) => String(r.id)) }} busy={createAccount.isPending} onSubmit={(v) => createAccount.mutate(v)} />
      <FormDialog open={Boolean(temp)} onOpenChange={() => setTemp(null)} title={t('Mật khẩu tạm')} description={t('Chưa cấu hình email nên hãy chuyển mật khẩu này cho nhân viên. Mật khẩu chỉ hiện một lần.')} fields={[]} submitLabel={t('Đã ghi lại')} onSubmit={() => setTemp(null)}>
        <p className="code rounded bg-muted p-2 text-center text-base">{temp}</p>
      </FormDialog>
    </>
  );
}

function Attendance({ employeeId }: { employeeId: number }) {
  const query = useFetch<CalendarDay[]>(`/att/timesheet/calendar/${employeeId}`, monthRange(todayText()));
  return <DataBlock query={query} rows={1}>{(days) => <AttendanceStrip days={days} />}</DataBlock>;
}

function EmployeeView({ id, own }: { id: number; own?: boolean }) {
  const { can, me } = useAuth();
  const [dialog, setDialog] = useState<DialogName>(null);
  const [requesting, setRequesting] = useState(false);
  const query = useFetch<EmployeeDetail>(`/employees/${id}`);
  const mine = id === me?.employeeId;
  // Cùng khóa với khối đề nghị bên dưới nên không tải hai lần.
  const myRequests = useFetch<ProfileRequest[]>(mine && can('core.profile_request', 'create') ? '/profile-requests' : null, { employeeId: id, status: undefined });
  const hasPending = Boolean(myRequests.data?.some((r) => r.status === 'PENDING'));
  const history = useFetch<HistoryRow[]>(can('core.history') ? `/employees/${id}/history` : null);
  const cancelTransfer = useAction((transferId: number) => api.post(`/transfers/${transferId}/cancel`), { refresh: '/employees', success: t('Đã hủy điều chuyển.') });
  const manage = can('core.employee', 'update');
  const [params, setParams] = useSearchParams();
  const approvedResignation = useFetch<ApprovedResignation[]>(manage && can('core.resignation') ? '/resignations' : null, { employeeId: id, status: 'APPROVED' });
  const resignation = approvedResignation.data?.[0]?.request;
  // Từ đơn xin nghỉ việc đã duyệt, HR bấm Cho nghỉ việc thì mở sẵn form ở đây, đợi đơn tải xong để điền sẵn ngày và lý do.
  useEffect(() => {
    if (params.get('nghi-viec') !== '1' || approvedResignation.isLoading) return;
    if (manage) setDialog('resign');
    setParams({}, { replace: true });
  }, [params, manage, approvedResignation.isLoading, setParams]);
  // Ảnh của chính mình thì tự đổi, lưu ngay không qua duyệt; HR đổi được cho mọi người.
  const changesAvatar = manage || mine;
  const avatar = useAction((file: File) => api.post(manage ? `/employees/${id}/avatar` : '/me/avatar', toFormData({ file })), { refresh: '/employees', success: t('Đã cập nhật ảnh đại diện.') });
  // API chỉ trả ngày sinh khi người xem được xem đầy đủ hồ sơ.
  const full = Boolean(query.data && 'birthDate' in query.data);
  // HR, Ban giám đốc xem mọi hồ sơ, còn lại chỉ xem hợp đồng của chính mình; Manager mở hồ sơ nhân viên Team thì không có tab này.
  const seesContracts = can('core.contract', 'create') || can('home.board') || id === me?.employeeId;

  const needsAccount = can('core.account', 'create') && Boolean(query.data) && !query.data?.account && query.data?.status !== 'RESIGNED';

  return (
    <DataBlock query={query} rows={8}>
      {(e) => (
        <>
          <PageHeader
            title={own ? t('Hồ sơ của tôi') : e.fullName}
            back={own ? undefined : '/nhan-vien'}
            note={
              <span className="flex flex-wrap items-center gap-2">
                <span className="code">{e.code}</span> {e.positionName}, {e.departmentName} <EmployeeStatus status={e.status} joinDate={e.joinDate} />
                {e.employeeType ? <StatusBadge label={EMPLOYEE_TYPES[e.employeeType]} tone={e.employeeType === 'OFFICIAL' ? 'good' : 'warn'} /> : null}
                {e.profileGaps ? <StatusBadge label={e.profileGaps.length ? t('Hồ sơ chưa hoàn thiện') : t('Hồ sơ đã hoàn thiện')} tone={e.profileGaps.length ? 'warn' : 'good'} /> : null}
              </span>
            }
            actions={
              manage ? (
                <>
                  {e.status !== 'RESIGNED' ? <Button variant={needsAccount ? 'outline' : 'default'} onClick={() => setDialog('edit')}>{t('Sửa hồ sơ')}</Button> : e.anonymizedAt ? null : <Button onClick={() => setDialog('rehire')}>{t('Tiếp nhận lại')}</Button>}
                  {needsAccount ? <Button onClick={() => setDialog('account')}><Plus />{t('Tạo tài khoản')}</Button> : null}
                  <RowActions
                    header
                    label={t('Thao tác khác với nhân viên')}
                    items={
                      e.status === 'RESIGNED'
                        ? []
                        : [
                            can('core.assignment', 'update') && { label: t('Điều chuyển'), onSelect: () => setDialog('transfer') },
                            // Xin nghỉ của chính mình thì gửi đơn như mọi người, không tự đổi trạng thái.
                            !mine && e.status === 'ACTIVE' && !e.leaveFrom && { label: t('Tạm nghỉ@@nút'), onSelect: () => setDialog('suspend') },
                            !mine && { label: t('Nghỉ việc@@nút'), danger: true, onSelect: () => setDialog('resign') },
                          ]
                    }
                  />
                </>
              ) : mine && can('core.profile_request', 'create') && e.status !== 'RESIGNED' ? (
                <Button disabled={hasPending} title={hasPending ? t('Bạn đang có một đề nghị chờ HR duyệt') : undefined} onClick={() => setRequesting(true)}>
                  {hasPending ? t('Đề nghị đang chờ duyệt') : t('Đề nghị cập nhật')}
                </Button>
              ) : null
            }
          />
          {manage ? <OffboardingNotices employee={e} /> : null}
          {manage && resignation && e.status !== 'RESIGNED' && !e.resignDate ? (
            <div className="tone-info mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg px-4 py-3">
              <p>
                {t('Đơn xin nghỉ việc {code} đã duyệt: nghỉ từ', { code: resignation.code })} <b className="num">{fmtDate(resignation.lastDate)}</b>{t('. Lý do: {reason}', { reason: resignation.reason })}
              </p>
              <Button size="sm" onClick={() => setDialog('resign')}>{t('Xác nhận nghỉ việc')}</Button>
            </div>
          ) : null}
          <Tabs defaultValue="profile">
            <TabsList className="max-w-full overflow-x-auto">
              <TabsTrigger value="profile">{t('Tổng quan')}</TabsTrigger>
              {full ? (
                <>
                  <TabsTrigger value="personal">{t('Cá nhân')}</TabsTrigger>
                  <TabsTrigger value="contact">{t('Liên hệ')}</TabsTrigger>
                  <TabsTrigger value="education">{t('Học vấn')}</TabsTrigger>
                </>
              ) : null}
              {seesContracts ? <TabsTrigger value="contracts">{t('Hợp đồng@@menu')}</TabsTrigger> : null}
              {can('core.history') ? <TabsTrigger value="history">{t('Lịch sử')}</TabsTrigger> : null}
            </TabsList>
            <TabsContent value="profile" className="space-y-4">
              {/* Người gửi, HR và người đang đến lượt duyệt thấy đề nghị; người khác nhận danh sách rỗng nên khối này tự ẩn. */}
              {can('core.profile_request') ? <ProfileRequestPanel employeeId={e.id} own={mine} /> : null}
              {e.profileGaps?.length ? (
                <p className="tone-warn rounded-lg px-4 py-3">
                  {t('Hồ sơ còn thiếu: {profileGaps}.', { profileGaps: e.profileGaps.join(', ') })}
                </p>
              ) : null}
              <Panel
                title={t('Công việc')}
                actions={
                  changesAvatar && !e.anonymizedAt ? (
                    <label className="text-primary cursor-pointer text-xs font-medium hover:underline">
                      {t('Đổi ảnh đại diện')}
                      <input type="file" accept="image/jpeg,image/png" className="sr-only" onChange={(event) => event.target.files?.[0] && avatar.mutate(event.target.files[0])} />
                    </label>
                  ) : null
                }
              >
                <div className="flex flex-col gap-4 sm:flex-row">
                  <PersonAvatar name={e.fullName} fileId={e.avatarFileId} className="size-20 text-xl" />
                  <div className="min-w-0 flex-1">
                    <KeyValues
                      items={[
                        { label: t('Email công ty'), value: e.workEmail },
                        { label: t('Phòng ban'), value: e.departmentName },
                        { label: t('Chức danh'), value: e.positionName },
                        ...(full
                          ? [
                              { label: t('Quản lý trực tiếp'), value: e.managerName },
                              { label: t('Ngày vào làm'), value: fmtDate(e.joinDate) },
                              { label: t('Ngày chính thức'), value: fmtDate(e.officialDate) },
                              { label: t('Thâm niên'), value: fmtSeniority(e.seniority) },
                              { label: t('Loại hình làm việc'), value: e.workType ? WORK_TYPES[e.workType] : null },
                              { label: t('Hình thức làm việc'), value: e.workMode ? WORK_PLACES[e.workMode] : null },
                              { label: t('Ngày nghỉ việc'), value: fmtDate(e.resignDate) },
                              ...(manage && e.resignDate ? [{ label: t('Phép khi nghỉ việc'), value: <LeaveLeft employeeId={e.id} date={e.resignDate} /> }] : []),
                            ]
                          : []),
                      ]}
                    />
                  </div>
                </div>
              </Panel>
              <Panel title={t('Công tháng này@@nhân viên')}>
                {can('att.timesheet') ? <Attendance employeeId={e.id} /> : <Dash />}
              </Panel>
              {e.pendingTransfers.length ? (
                <Panel title={t('Điều chuyển chờ hiệu lực')}>
                  <ul className="divide-rule divide-y">
                    {e.pendingTransfers.map((item) => (
                      <li key={item.id} className="flex items-center justify-between gap-3 py-2">
                        <span>
                          {t('Từ {effectiveDate}: {Boolean}', { effectiveDate: fmtDate(item.effectiveDate), Boolean: [item.departmentName, item.positionName, item.managerName].filter(Boolean).join(', ') })}
                        </span>
                        <Button size="sm" variant="outline" onClick={() => cancelTransfer.mutate(item.id)}>{t('Hủy')}</Button>
                      </li>
                    ))}
                  </ul>
                </Panel>
              ) : null}
            </TabsContent>
            <TabsContent value="personal">
              <Panel>
                <KeyValues
                  items={[
                    { label: t('Giới tính'), value: e.gender },
                    { label: t('Ngày sinh'), value: fmtDate(e.birthDate) },
                    { label: t('Nơi sinh'), value: e.birthPlace },
                    { label: t('Quê quán'), value: e.hometown },
                    { label: t('Quốc tịch'), value: e.nationality },
                    { label: t('Dân tộc'), value: e.ethnicity },
                    { label: t('Tình trạng hôn nhân'), value: e.maritalStatus ? MARITAL_STATUSES[e.maritalStatus] : null },
                    { label: t('Số CCCD'), value: e.nationalId },
                    { label: t('Ngày cấp CCCD'), value: fmtDate(e.nationalIdDate) },
                    { label: t('Nơi cấp CCCD'), value: e.nationalIdPlace },
                  ]}
                />
              </Panel>
            </TabsContent>
            <TabsContent value="contact" className="space-y-4">
              <Panel>
                <KeyValues
                  items={[
                    { label: t('Số điện thoại'), value: e.phone },
                    { label: t('Email cá nhân'), value: e.personalEmail },
                    { label: t('Địa chỉ hiện tại'), value: e.address },
                    { label: t('Địa chỉ thường trú'), value: e.permanentAddress },
                  ]}
                />
              </Panel>
              <Panel title={t('Liên hệ khẩn cấp')}>
                <KeyValues
                  items={[
                    { label: t('Họ tên'), value: e.emergencyName },
                    { label: t('Quan hệ'), value: e.emergencyRelation },
                    { label: t('Số điện thoại'), value: e.emergencyPhone },
                  ]}
                />
              </Panel>
            </TabsContent>
            <TabsContent value="education">
              <Panel>
                <KeyValues
                  items={[
                    { label: t('Trình độ'), value: e.educationLevel ? EDUCATION_LEVELS[e.educationLevel] : null },
                    { label: t('Chuyên ngành'), value: e.major },
                    { label: t('Trường'), value: e.school },
                  ]}
                />
              </Panel>
            </TabsContent>
            {seesContracts ? <TabsContent value="contracts"><EmployeeContracts employeeId={e.id} /></TabsContent> : null}
            <TabsContent value="history">
              <Panel>
                <DataBlock query={history}>
                  {(rows) => (
                    <DataTable
                      rows={rows}
                      rowKey={(r) => r.id}
                      columns={[
                        { header: t('Thời điểm'), cell: (r) => <span className="num">{fmtDateTime(r.at)}</span> },
                        { header: t('Trường'), cell: (r) => t(r.field), primary: true },
                        { header: t('Cũ'), wrap: true, cell: (r) => (r.oldValue ? t(r.oldValue) : <Dash />) },
                        { header: t('Mới'), wrap: true, cell: (r) => (r.newValue ? t(r.newValue) : <Dash />) },
                        { header: t('Hiệu lực'), cell: (r) => fmtDate(r.effectiveDate) || <Dash /> },
                        { header: t('Người sửa'), cell: (r) => r.actorName },
                      ]}
                    />
                  )}
                </DataBlock>
              </Panel>
            </TabsContent>
          </Tabs>
          {manage ? <ActionDialogs employee={e} dialog={dialog} setDialog={setDialog} resignation={resignation} /> : null}
          {mine ? <ProfileRequestDialog open={requesting} onOpenChange={setRequesting} profile={e as unknown as Record<string, unknown>} /> : null}
        </>
      )}
    </DataBlock>
  );
}

export function EmployeeDetailPage() {
  const { id } = useParams();
  return <EmployeeView id={Number(id)} />;
}

export function MyProfilePage() {
  const { me } = useAuth();
  if (me?.employeeId) return <EmployeeView id={me.employeeId} own />;
  return (
    <>
      <PageHeader title={t('Hồ sơ của tôi')} />
      <EmptyBlock>{t('Tài khoản này không gắn với nhân viên nên không có hồ sơ cá nhân.')}</EmptyBlock>
    </>
  );
}
