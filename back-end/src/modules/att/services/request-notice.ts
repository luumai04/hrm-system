import type { CoreApi } from '../../core/index.ts';

export const NOTICE_RESULT = 'NTF-ATT-02';

// Báo người duyệt cấp đầu theo quy trình duyệt đã thiết lập (core/approval.ts).
export async function newRequestNotice(core: CoreApi, employeeId: number, title: string) {
  const employee = await core.employee(employeeId);
  return { code: 'NTF-ATT-01', title, body: `${employee?.fullName} vừa gửi yêu cầu.`, link: '/don-tu', email: true };
}

export const resultNotice = (title: string, approved: boolean, reason?: string | null) => ({
  code: NOTICE_RESULT,
  title: `${title} ${approved ? 'được duyệt' : 'bị từ chối'}`,
  body: reason,
  link: '/don-tu',
});
