import { useEffect, useState } from 'react';
import { t } from '@i18n';
import type { Field, FormValues, Option } from '@/components/data/form';
import type { Binding, FormSchema } from '@form';
import { api, fileUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate, fmtDay, fmtNumber, shiftDate, todayText } from '@/lib/format';
import { useAction, useFetch, type EmployeePick } from '@/lib/hooks';
import { TeamAbsenceHint } from '../../AbsenceCalendarPage';
import { answerOf } from '../form/create-form';
import { StaffingImpact } from '../StaffingImpact';
import { Section } from './section';
import { type CreateContext, type CreateForm, type DetailProps, type RequestGroup, type Selection, byBinding } from './types';

// Đơn vắng mặt: đơn nghỉ theo loại nghỉ.
interface LeaveDetail {
  days: { date: string; session: string; value: number }[];
  history: { id: number; at: string; actorName: string; action: string; reason: string | null }[];
  files: { id: number; name: string }[];
}

interface LeaveType {
  id: number;
  name: string;
  allowHalfDay: boolean;
  requireAttachment: boolean;
  remoteWork: boolean;
  description: string | null;
  status: string;
  // Form hiện hành của loại nghỉ; null khi loại chưa có form.
  form: FormSchema | null;
  binding: Binding | null;
}

// Một kỳ thì giữ "trong tuần / trong tháng"; nhiều kỳ thì ghi rõ tuần từ ngày nào, tháng nào.
const quotaPeriodLabel = (period: 'WEEK' | 'MONTH', start: string, several: boolean) =>
  !several ? (period === 'WEEK' ? t('trong tuần') : t('trong tháng')) : period === 'WEEK' ? t('tuần từ {start}/{start2}', { start: start.slice(8, 10), start2: start.slice(5, 7) }) : t('tháng {start}/{start2}', { start: start.slice(5, 7), start2: start.slice(0, 4) });

interface Preview {
  total: number;
  available: number;
  afterLeave: number;
  // Đơn vắt năm: ngày của năm nào trừ phép năm đó. Đơn một năm thì rỗng.
  byYear: { year: number; days: number; afterLeave: number }[];
  // Lịch làm việc mới có đến ngày này, phần sau của đơn được tính khi có lịch.
  scheduledUntil: string | null;
  // Quỹ làm từ xa của từng tuần hoặc tháng mà đơn chạm tới; null khi không giới hạn.
  remoteQuota: { period: 'WEEK' | 'MONTH'; max: number; periods: { start: string; used: number }[] } | null;
  approvers: string[];
}

const SELF = 'self';
const SESSION: Record<string, string> = { ALL: '', AM: t(' sáng'), PM: t(' chiều') };

function Detail({ item, showImpact, children }: DetailProps) {
  const leave = useFetch<LeaveDetail>(item.path);
  return children({
    cancelNeedsReason: true,
    history: leave.data?.history.map((h) => ({ key: `h${h.id}`, at: h.at, text: `${t(h.action)}, ${t(h.actorName)}`, note: h.reason && t(h.reason) })),
    after: (
      <>
        {showImpact ? (
          <Section title={t('Người còn làm nếu duyệt')}>
            <StaffingImpact kind="leave" id={item.id} />
          </Section>
        ) : null}
        {leave.data ? (
          <Section title={t('Ngày tính phép ({days})', { days: fmtNumber(leave.data.days.reduce((s, d) => s + d.value, 0), 1) })}>
            <p className="num">{leave.data.days.map((d) => `${fmtDay(d.date)}${SESSION[d.session] ?? ''}`).join(', ') || t('Không có ngày làm việc nào bị trừ')}</p>
            {leave.data.files.map((f) => (
              <a key={f.id} className="text-primary mt-1 block font-medium hover:underline" href={fileUrl(f.id)} target="_blank" rel="noreferrer">{f.name}</a>
            ))}
          </Section>
        ) : null}
      </>
    ),
  });
}

// Buổi nghỉ hợp lệ theo vị trí ngày (LVO F02.2): một ngày thì sáng, chiều hoặc cả ngày; nhiều ngày thì ngày đầu nghỉ từ chiều, ngày cuối nghỉ đến trưa.
const SESSIONS_OF: Record<'single' | 'first' | 'last', string[]> = { single: ['ALL', 'AM', 'PM'], first: ['ALL', 'PM'], last: ['ALL', 'AM'] };

// Form của loại nghỉ theo loại và khoảng ngày đang chọn: loại không cho nửa ngày thì bỏ ô buổi, nghỉ một ngày thì bỏ ô buổi cuối.
function leaveForm(type: LeaveType, single: boolean): FormSchema {
  const binding = type.binding ?? {};
  const fields = type.form!.fields.flatMap((field) => {
    const session = field.key === binding.firstSession ? (single ? 'single' : 'first') : field.key === binding.lastSession ? 'last' : null;
    if (!session) return [field];
    if (!type.allowHalfDay || (session === 'last' && single)) return [];
    return [{ ...field, options: field.options?.filter((o) => SESSIONS_OF[session].includes(o.value)) }];
  });
  return { ...type.form!, fields };
}

function useCreate({ open, draft }: CreateContext): CreateForm {
  const { me, can } = useAuth();
  const [computed, setComputed] = useState<Preview | null>(null);
  const { data: leaveTypes, isLoading: loading } = useFetch<LeaveType[]>(open && can('lvo.leave', 'create') ? '/lvo/types' : null);
  // HR tạo hộ cho nhân viên không tự gửi được; chỉ áp dụng cho đơn nghỉ.
  const canProxy = can('lvo.leave', 'update');
  const staff = useFetch<EmployeePick[]>(open && canProxy ? '/employees/pick' : null, { status: 'ACTIVE' });

  const type = String(draft.type ?? '');
  const isLeave = (v: FormValues) => String(v.type ?? '').startsWith('leave:');
  const leaveType = leaveTypes?.find((item) => `leave:${item.id}` === type && item.form);
  const targetId = draft.employeeId && draft.employeeId !== SELF ? String(draft.employeeId) : undefined;
  const autoApprove = Boolean(targetId && draft.autoApprove);

  // Ngày và buổi lấy từ các trường đã gắn tham số của form loại nghỉ.
  const binding = leaveType?.binding ?? {};
  const period = (binding.period ? answerOf(draft, binding.period) : undefined) as { from?: string; to?: string } | undefined;
  const fromDate = period?.from ?? '';
  const toDate = period?.to ?? '';
  const sessionOf = (param: string) => String((binding[param] && answerOf(draft, binding[param])) || 'ALL');
  const firstSession = sessionOf('firstSession');
  const lastSession = sessionOf('lastSession');

  // Tính thử số ngày nghỉ và số dư sau nghỉ mỗi khi đổi loại, ngày hoặc buổi (LVO F02.2).
  const check = useAction((v: FormValues) => api.post<Preview>('/lvo/leave/preview', v), { onDone: (r: Preview) => setComputed(r), onError: () => { setComputed(null); return true; } });
  const leaveReady = Boolean(leaveType && fromDate && toDate && fromDate <= toDate);
  useEffect(() => {
    setComputed(null);
    if (open && leaveReady) check.mutate({ typeId: leaveType!.id, fromDate, toDate, firstSession, lastSession, employeeId: targetId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, leaveReady, type, targetId, fromDate, toDate, firstSession, lastSession]);

  const people: Option[] = [
    ...(me?.employeeId ? [{ value: SELF, label: t('Chính tôi') }] : []),
    ...(staff.data ?? []).filter((e) => e.id !== me?.employeeId).map((e) => ({ value: String(e.id), label: `${e.fullName} (${e.code})` })),
  ];
  const fields: Field[] = [
    { name: 'employeeId', label: t('Người nghỉ'), type: 'select', required: true, options: people, placeholder: t('Chọn nhân viên'), help: t('Tạo hộ khi nhân viên không tự gửi được, không xét hạn báo trước'), when: (v) => isLeave(v) && canProxy },
    { name: 'autoApprove', label: t('Duyệt luôn, không qua quy trình duyệt'), type: 'bool', when: (v) => isLeave(v) && Boolean(v.employeeId) && v.employeeId !== SELF },
  ];

  let selected: Selection | null = null;
  if (leaveType) {
    selected = {
      form: leaveForm(leaveType, Boolean(fromDate) && fromDate === toDate),
      note: leaveType.description,
      // Mặc định nghỉ cả ngày mai; đổi loại nghỉ thì ngày đã nhập vẫn giữ.
      defaults: byBinding(binding, { period: { from: shiftDate(todayText(), 1), to: shiftDate(todayText(), 1) }, firstSession: 'ALL', lastSession: 'ALL' }),
      success: autoApprove ? t('Đã tạo và duyệt đơn nghỉ.') : undefined,
      extra: (
        <>
          {computed ? (
            <p className="bg-muted rounded-lg px-3 py-2 text-sm">
              {t('Số ngày nghỉ:')} <b className="num">{fmtNumber(computed.total, 1)}</b>{computed.byYear.length ? '.' : <>{t('. Số dư phép sau khi nghỉ:')} <b className="num">{fmtNumber(computed.afterLeave, 1)}</b> {t('ngày.')}</>}
              {computed.byYear.map((y) => (
                <span key={y.year} className="num block">{t('Năm {year}: nghỉ {days} ngày, phép còn {left} ngày.', { year: y.year, days: fmtNumber(y.days, 1), left: fmtNumber(y.afterLeave, 1) })}</span>
              ))}
              {computed.scheduledUntil ? <span className="block">{t('Lịch làm việc mới có đến {date}, các ngày sau được tính thêm khi có lịch.', { date: fmtDate(computed.scheduledUntil) })}</span> : null}
              {computed.remoteQuota
                ? computed.remoteQuota.periods.map((q) => (
                    <span key={q.start} className="block">
                      {t('Làm từ xa {period}: đã đăng ký', { period: quotaPeriodLabel(computed.remoteQuota!.period, q.start, computed.remoteQuota!.periods.length > 1) })} <b className="num">{fmtNumber(q.used, 1)}</b>/<span className="num">{computed.remoteQuota!.max}</span> {t('ngày.')}
                    </span>
                  ))
                : null}
              {autoApprove ? null : <span className="text-muted-foreground block">{t('Người duyệt: {approvers}', { approvers: computed.approvers.join(t(', sau đó ')) })}</span>}
            </p>
          ) : null}
          {leaveReady && !targetId ? <TeamAbsenceHint from={fromDate} to={toDate} excludeId={me?.employeeId} /> : null}
        </>
      ),
      submit: (answers: Record<string, unknown>) => api.post('/lvo/leave', { typeId: leaveType.id, answers, employeeId: targetId ? Number(targetId) : undefined, autoApprove }),
    };
  }

  return {
    loading,
    options: [
      // Người đã chấm Online không cần đơn làm từ xa; HR vẫn thấy để tạo hộ người khác, tạo cho mình thì API chặn.
      ...(leaveTypes ?? []).filter((item) => item.status === 'ACTIVE' && item.form && !(item.remoteWork && me?.punch.alwaysOnline && !canProxy)).map((item) => ({ value: `leave:${item.id}`, label: t(item.name), group: t('Đơn vắng mặt') })),
    ],
    initial: { employeeId: me?.employeeId ? SELF : undefined },
    fields,
    selected,
  };
}

export const absenceGroup: RequestGroup = { label: t('Đơn vắng mặt'), kinds: ['leave'], Detail, useCreate };
