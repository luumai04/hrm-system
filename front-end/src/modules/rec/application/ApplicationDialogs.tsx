import { useState } from 'react';
import { t } from '@i18n';
import { FormDialog, ReasonDialog, type Field, type FormValues } from '@/components/data/form';
import { useAuth } from '@/lib/auth';
import { useEmployeeOptions, useFetch, useOptions } from '@/lib/hooks';
import { INTERVIEW_MODES, OUTCOMES, toOptions } from '@/lib/labels';
import { employeeFields } from '@/modules/core/EmployeesPage';
import { CONSENT_FIELD, candidateProfileFields, RETAIN_FIELD } from '../candidateFields';
import { InterviewSlots } from '../InterviewSlots';
import { InviteDialog, RejectionDialog } from '../Letters';
import { ConsiderDialog, HireDialog } from '../PipelineBoard';
import { NEXT, profileOf, type ApplicationDetail } from './types';
import { useRoundCards, type ApplicationActions } from './useApplicationActions';

export function ApplicationDialogs({ app, actions }: { app: ApplicationDetail; actions: ApplicationActions }) {
  const { can } = useAuth();
  const { dialog, close, move, conclude, reopen, confirm, convert, schedule, result, tag, reschedule, cancelRound, updateCandidate } = actions;
  const roundCards = useRoundCards(app.id);
  // REC-04: giá trị đang nhập của form xếp lịch, để gợi ý khung giờ và điền giờ đã chọn.
  const [draft, setDraft] = useState<FormValues>({});
  const [slot, setSlot] = useState<FormValues | null>(null);
  const slots = <InterviewSlots interviewerIds={(draft.interviewerIds as string[] | undefined) ?? []} durationMinutes={Number(draft.durationMinutes) || 0} value={String(draft.startAt ?? '')} onPick={(startAt) => setSlot({ startAt })} />;
  const people = useEmployeeOptions();
  const { data: interviewers } = useFetch<{ employeeId: number; fullName: string; departmentName: string }[]>(can('rec.interview', 'create') ? '/rec/interviewers' : null);
  const { data: settings } = useFetch<{ key: string; value: string[] }[]>(can('rec.settings') ? '/settings/rec' : null);
  const prefill = useFetch<FormValues>(dialog?.kind === 'convert' ? `/rec/applications/${app.id}/prefill` : null);
  const departments = useOptions('/departments', { status: 'ACTIVE' });
  const positions = useOptions('/positions', { status: 'ACTIVE' });
  const resulting = dialog?.kind === 'result' ? dialog.interview : null;
  const rescheduling = dialog?.kind === 'reschedule' ? dialog.interview : null;
  const cancelling = dialog?.kind === 'cancelRound' ? dialog.interview : null;
  const missing = resulting ? (roundCards(resulting.id) ?? []).filter((c) => c.status !== 'SUBMITTED') : [];

  const interviewFields: Field[] = [
    { name: 'name', label: t('Tên vòng'), required: true },
    { name: 'startAt', label: t('Ngày giờ bắt đầu'), type: 'datetime-local', required: true },
    { name: 'durationMinutes', label: t('Thời lượng (phút)'), type: 'number', required: true },
    { name: 'mode', label: t('Hình thức@@phỏng vấn'), type: 'select', required: true, options: toOptions(INTERVIEW_MODES) },
    { name: 'location', label: t('Địa điểm'), when: (v) => v.mode === 'ONSITE' },
    { name: 'link', label: t('Đường dẫn họp'), when: (v) => v.mode === 'ONLINE' },
    { name: 'interviewerIds', label: t('Người phỏng vấn'), type: 'multi', required: true, options: (interviewers ?? []).map((i) => ({ value: String(i.employeeId), label: `${i.fullName}, ${i.departmentName}` })) },
  ];
  const rejectReasons = (settings?.find((s) => s.key === 'rec.reject_reasons')?.value ?? []).map((value) => ({ value, label: t(value) }));
  const sources = (settings?.find((s) => s.key === 'rec.sources')?.value ?? []).map((value) => ({ value, label: t(value) }));

  return (
    <>
      <FormDialog
        open={dialog?.kind === 'edit'}
        onOpenChange={close}
        title={t('Sửa thông tin ứng viên')}
        wide
        busy={updateCandidate.isPending}
        initial={{ fullName: app.fullName, email: app.email, phone: app.phone, source: app.source, note: app.note, retainConsent: Boolean(app.retainConsentAt), ...profileOf(app) }}
        fields={[
          { name: 'fullName', label: t('Họ và tên'), required: true, full: true, section: t('Liên hệ') },
          { name: 'email', label: 'Email', type: 'email', section: t('Liên hệ') },
          { name: 'phone', label: t('Số điện thoại'), section: t('Liên hệ') },
          { name: 'source', label: t('Nguồn'), type: 'select', required: true, options: sources, section: t('Liên hệ') },
          ...candidateProfileFields,
          { name: 'note', label: t('Ghi chú nội bộ'), type: 'textarea', full: true, section: t('Ghi chú') },
          RETAIN_FIELD,
        ]}
        onSubmit={(v) => updateCandidate.mutate({ candidateId: app.candidateId, values: v })}
      />
      <FormDialog
        open={Boolean(rescheduling)}
        onOpenChange={close}
        title={t('Đổi lịch phỏng vấn')}
        wide
        busy={reschedule.isPending}
        initial={rescheduling ? { ...rescheduling, startAt: rescheduling.startAt.slice(0, 16).replace(' ', 'T'), interviewerIds: [] } : undefined}
        fields={interviewFields}
        onChange={setDraft}
        patch={slot}
        onSubmit={(v) => reschedule.mutate({ interviewId: rescheduling!.id, name: v.name, startAt: v.startAt, durationMinutes: v.durationMinutes, mode: v.mode, location: v.location, link: v.link, interviewerIds: (v.interviewerIds as string[]).map(Number), force: true })}
      >
        {rescheduling ? slots : null}
      </FormDialog>
      <ReasonDialog open={Boolean(cancelling)} onOpenChange={close} title={t('Hủy vòng phỏng vấn')} submitLabel={t('Hủy vòng')} danger busy={cancelRound.isPending} onSubmit={(reason) => cancelRound.mutate({ interviewId: cancelling!.id, reason })} />
      <ConsiderDialog open={dialog?.kind === 'consider'} onClose={close} busy={move.isPending} onConfirm={() => move.mutate({ to: 'OFFER' })} />
      <HireDialog open={dialog?.kind === 'hire'} onClose={close} busy={move.isPending} onSubmit={(reason) => move.mutate({ to: 'HIRED', reason })} />
      <ReasonDialog open={dialog?.kind === 'back'} onOpenChange={close} title={t('Lùi giai đoạn')} busy={move.isPending} onSubmit={(reason) => move.mutate({ to: Object.keys(NEXT).find((k) => NEXT[k] === app.stage), reason })} />
      <FormDialog open={dialog?.kind === 'reject'} onOpenChange={close} title={t('Đánh dấu không trúng tuyển')} submitLabel={t('Không trúng tuyển')} danger busy={conclude.isPending} fields={[{ name: 'reason', label: t('Lý do'), type: 'select', required: true, options: rejectReasons }, { name: 'note', label: t('Ghi chú'), type: 'textarea' }]} onSubmit={(v) => conclude.mutate({ ...v, stage: 'REJECTED' })} />
      <ReasonDialog open={dialog?.kind === 'withdraw'} onOpenChange={close} title={t('Ứng viên rút hồ sơ')} danger busy={conclude.isPending} onSubmit={(reason) => conclude.mutate({ stage: 'WITHDRAWN', reason })} />
      <ReasonDialog open={dialog?.kind === 'reopen'} onOpenChange={close} title={t('Mở lại hồ sơ')} busy={reopen.isPending} onSubmit={(reason) => reopen.mutate({ reason })} />
      <FormDialog
        open={dialog?.kind === 'interview'}
        onOpenChange={close}
        title={t('Tạo lịch phỏng vấn')}
        wide
        busy={schedule.isPending}
        initial={{ mode: 'ONSITE', durationMinutes: 60, interviewerIds: [], sendInvite: true }}
        fields={[...interviewFields, { name: 'sendInvite', label: t('Gửi thư mời cho ứng viên ngay sau khi lưu'), type: 'bool', full: true }]}
        onChange={setDraft}
        patch={slot}
        onSubmit={(v) => {
          const { sendInvite, ...rest } = v;
          schedule.mutate({ values: { ...rest, interviewerIds: (v.interviewerIds as string[]).map(Number) }, sendInvite: Boolean(sendInvite) });
        }}
      >
        {dialog?.kind === 'interview' ? slots : null}
      </FormDialog>
      <FormDialog
        open={dialog?.kind === 'confirm'}
        onOpenChange={close}
        title={t('Xác nhận hồ sơ')}
        wide
        busy={confirm.isPending}
        initial={{ fullName: app.fullName, email: app.email, phone: app.phone, ...profileOf(app) }}
        fields={[
          { name: 'fullName', label: t('Họ và tên'), required: true, full: true, section: t('Liên hệ') },
          { name: 'email', label: 'Email', type: 'email', section: t('Liên hệ') },
          { name: 'phone', label: t('Số điện thoại'), section: t('Liên hệ') },
          { name: 'source', label: t('Nguồn'), type: 'select', required: true, options: sources, section: t('Liên hệ') },
          ...candidateProfileFields,
          CONSENT_FIELD,
          RETAIN_FIELD,
        ]}
        onSubmit={(v) => confirm.mutate(v)}
      />
      <FormDialog
        open={Boolean(resulting)}
        onOpenChange={close}
        title={t('Chốt kết quả {name}', { name: resulting?.name ?? '' })}
        description={missing.length ? t('Còn {n} phiếu chưa nộp: {missing}. Chốt khi thiếu phiếu cần ghi rõ lý do.', { n: missing.length, missing: missing.map((c) => c.name).join(', ') }) : t('Kết quả vòng cũng là kết quả của hồ sơ ở giai đoạn Phỏng vấn.')}
        busy={result.isPending}
        fields={[
          { name: 'result', label: t('Kết quả'), type: 'select', required: true, options: Object.entries(OUTCOMES).map(([value, o]) => ({ value, label: o.label })) },
          { name: 'note', label: t('Nhận xét'), type: 'textarea' },
          ...(missing.length ? [{ name: 'forceReason', label: t('Lý do chốt khi thiếu phiếu'), type: 'textarea' as const, required: true }] : []),
        ]}
        onSubmit={(v) => result.mutate({ ...v, interviewId: resulting!.id, force: missing.length > 0 })}
      />
      <FormDialog
        open={dialog?.kind === 'convert' && Boolean(prefill.data)}
        onOpenChange={close}
        title={t('Chuyển thành nhân viên')}
        wide
        submitLabel={t('Tạo nhân viên')}
        busy={convert.isPending}
        initial={prefill.data ? { ...prefill.data, departmentId: String(prefill.data.departmentId), positionId: String(prefill.data.positionId), employeeType: 'PROBATION' } : undefined}
        fields={employeeFields(departments, positions, people)}
        onSubmit={(v) => convert.mutate(v)}
      />
      {dialog?.kind === 'invite' ? <InviteDialog interviewId={dialog.interviewId} onClose={close} /> : null}
      {dialog?.kind === 'rejectionMail' ? <RejectionDialog applicationId={app.id} onClose={close} /> : null}
      <FormDialog
        open={dialog?.kind === 'tag'}
        onOpenChange={close}
        title={t('Kết quả sàng lọc')}
        description={t('Kết quả gắn với giai đoạn hiện tại và tự xóa khi hồ sơ chuyển giai đoạn.')}
        busy={tag.isPending}
        initial={{ outcome: app.outcome ?? '' }}
        fields={[{ name: 'outcome', label: t('Kết quả'), type: 'select', options: Object.entries(OUTCOMES).map(([value, o]) => ({ value, label: o.label })) }]}
        onSubmit={(v) => tag.mutate(v)}
      />
    </>
  );
}
