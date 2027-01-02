import { useState } from 'react';
import { toast } from 'sonner';
import { t } from '@i18n';
import { toFormData, type FormValues } from '@/components/data/form';
import { api, type ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAction, useFetch } from '@/lib/hooks';
import type { Evaluation, Interview } from './types';

// Mỗi lúc chỉ mở một hộp thoại, nên một trạng thái là đủ và không có hai hộp cùng mở.
export type ApplicationDialog =
  | { kind: 'edit' | 'confirm' | 'interview' | 'reject' | 'withdraw' | 'reopen' | 'convert' | 'back' | 'consider' | 'hire' | 'tag' | 'rejectionMail' }
  | { kind: 'result' | 'reschedule' | 'cancelRound'; interview: Interview }
  | { kind: 'invite'; interviewId: number };

interface ScheduleInput {
  values: FormValues;
  sendInvite: boolean;
}

export type ApplicationActions = ReturnType<typeof useApplicationActions>;

export function useApplicationActions(applicationId: number) {
  const [dialog, setDialog] = useState<ApplicationDialog | null>(null);
  // Đã báo trùng lịch thì lần Lưu kế tiếp trong cùng hộp thoại là chấp nhận trùng.
  const [clashSeen, setClashSeen] = useState(false);
  const refresh = '/rec';
  const close = () => {
    setDialog(null);
    setClashSeen(false);
  };
  const post = (path: string) => (v: FormValues = {}) => api.post(`/rec/applications/${applicationId}/${path}`, v);
  return {
    dialog,
    open: setDialog,
    close,
    move: useAction(post('move'), { refresh, success: t('Đã chuyển giai đoạn.'), onDone: close }),
    conclude: useAction(post('conclude'), { refresh, success: t('Đã kết luận hồ sơ.'), onDone: close }),
    reopen: useAction(post('reopen'), { refresh, success: t('Đã mở lại hồ sơ.'), onDone: close }),
    confirm: useAction(post('confirm'), { refresh, success: t('Đã xác nhận hồ sơ.'), onDone: close }),
    convert: useAction(post('convert'), { refresh: [refresh, '/employees'], success: t('Đã tạo nhân viên.'), onDone: close }),
    // Tạo lịch xong mở luôn thư mời để HR xem và gửi, khỏi quay lại dòng của vòng.
    schedule: useAction(async ({ values, sendInvite }: ScheduleInput) => ({ row: await api.post<{ id: number }>(`/rec/applications/${applicationId}/interviews`, { ...values, force: clashSeen }), sendInvite }), {
      refresh,
      success: t('Đã tạo lịch phỏng vấn.'),
      onDone: ({ row, sendInvite }: { row: { id: number }; sendInvite: boolean }) => {
        close();
        if (sendInvite) setDialog({ kind: 'invite', interviewId: row.id });
      },
      onError: (error: ApiError) => {
        if (error.code !== 'MSG-REC-07') return false;
        toast.warning(t('{message} Bấm Lưu lần nữa để vẫn lưu.', { message: error.message }));
        setClashSeen(true);
        return true;
      },
    }),
    result: useAction(({ interviewId, ...v }: FormValues & { interviewId: number }) => api.post(`/rec/interviews/${interviewId}/result`, v), { refresh: [refresh, '/aie'], success: t('Đã chốt kết quả vòng.'), onDone: close }),
    assign: useAction((interviewId: number) => api.post<{ assigned: number }>(`/rec/interviews/${interviewId}/scorecards`), { refresh, onDone: (r: { assigned: number }) => toast.success(t('Đã giao {assigned} phiếu đánh giá phỏng vấn.', { assigned: r.assigned })) }),
    tag: useAction((v: FormValues) => post('outcome')({ outcome: v.outcome || null }), { refresh, success: t('Đã cập nhật kết quả sàng lọc.'), onDone: close }),
    reschedule: useAction(({ interviewId, ...v }: FormValues & { interviewId: number }) => api.put(`/rec/interviews/${interviewId}`, v), { refresh, success: t('Đã đổi lịch.'), onDone: close }),
    cancelRound: useAction(({ interviewId, reason }: { interviewId: number; reason: string }) => api.post(`/rec/interviews/${interviewId}/cancel`, { reason }), { refresh, success: t('Đã hủy vòng phỏng vấn.'), onDone: close }),
    noShow: useAction((id: number) => api.post(`/rec/interviews/${id}/no-show`), { refresh, success: t('Đã đánh dấu ứng viên vắng.') }),
    updateCandidate: useAction(({ candidateId, values }: { candidateId: number; values: FormValues }) => api.put(`/rec/candidates/${candidateId}`, values), { refresh, success: t('Đã lưu thông tin ứng viên.'), onDone: close }),
    uploadCv: useAction((file: File) => api.post(`/rec/applications/${applicationId}/cv`, toFormData({ cv: file })), { refresh, success: t('Đã thay CV.') }),
  };
}

// Tình trạng phiếu của từng người phỏng vấn theo vòng; chỉ người được xem đánh giá mới tải.
export function useSeesCards() {
  const { hasRole, actsAsHr } = useAuth();
  return actsAsHr || hasRole('BOARD') || hasRole('MANAGER');
}

export function useRoundCards(applicationId: number) {
  const seesCards = useSeesCards();
  const { data } = useFetch<Evaluation>(seesCards ? `/rec/applications/${applicationId}/evaluations` : null);
  return (interviewId: number) => data?.rounds.find((r) => r.interviewId === interviewId)?.cards;
}
