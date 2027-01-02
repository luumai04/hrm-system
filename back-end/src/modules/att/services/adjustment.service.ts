import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { diffDays, dm, dmy, fromMin, toMin, today } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail } from '../../../shared/errors.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { assertRules, type Rule } from '../../../shared/rules.ts';
import { requestCode } from '../../../shared/sequence.ts';
import { setting } from '../../../shared/settings.ts';
import { actsAsHr, answersFromParams, assertInScope, createApprovalFlow, employeeIdOf, pendingPick as pick, prepareSubmission, requestScopeWhere, requestTypeFor, startSubmission, type CoreApi, type RequestStatus } from '../../core/index.ts';
import type { PeriodService } from './period.service.ts';
import { windowOf, type AdjustmentKind } from '../models/policy.ts';
import type { ProcessingService } from './processing.service.ts';
import * as punches from '../models/punch.repo.ts';
import * as repo from '../models/request.repo.ts';
import { attAdjustments, type Adjustment } from '../models/schema.ts';
import { newRequestNotice, NOTICE_RESULT, resultNotice } from './request-notice.ts';
import * as shifts from '../models/shift.repo.ts';

interface Deps {
  core: CoreApi;
  periods: PeriodService;
  processing: ProcessingService;
  notifier: Notifier;
}

export type AdjustmentService = ReturnType<typeof createAdjustmentService>;

export function createAdjustmentService({ core, periods, processing, notifier }: Deps) {
  async function applyPunches(r: Adjustment, actorName: string) {
    const addPunch = (time: string, kind: 'IN' | 'OUT') =>
      punches.insertPunch({ employeeId: r.employeeId, at: `${r.date} ${time}:00`, source: 'ADJUST', kind, refType: 'adjustment', refId: r.id, device: actorName });
    if (r.checkIn) await addPunch(r.checkIn, 'IN');
    if (r.checkOut) await addPunch(r.checkOut, 'OUT');
    await processing.processDays(r.employeeId, [r.date]);
  }

  const flow = createApprovalFlow<Adjustment>({
    type: 'adjustment',
    fn: 'att.adjustment',
    title: 'Yêu cầu điều chỉnh',
    find: repo.findAdjustment,
    setStatus: repo.setAdjustmentStatus,
    assertOpen: (r) => periods.assertOpen(r.date),
    // Đơn đã duyệt: người duyệt hoặc HR hủy khi kỳ công chưa chốt (assertOpen), bắt buộc lý do (chủ dự án chốt 22/12/2026).
    hrCancelsApproved: true,
    canCancel: (actor, r) => (r.status === 'PENDING' ? actor.employeeId === r.employeeId : actsAsHr(actor) || (actor.employeeId !== null && actor.employeeId === r.deciderId)),
    pending: async (ids) =>
      (await repo.pendingAdjustmentsFor(ids)).map((r) => ({
        ...pick(r.request),
        employeeName: r.employeeName,
        title: t('Điều chỉnh chấm công ca {shiftCode}', { shiftCode: r.shiftCode }),
        detail: t('{date}, vào {checkIn}, ra {checkOut}', { date: dmy(r.request.date), checkIn: r.request.checkIn ?? '–', checkOut: r.request.checkOut ?? '–' }),
      })),
    pendingInRange: repo.pendingAdjustmentsInRange,
    async afterApprove(r, actor) {
      await applyPunches(r, actor.name);
      await notifier.toEmployees([r.employeeId], resultNotice('Yêu cầu điều chỉnh', true));
    },
    async afterReject(r, _actor, reason) {
      await notifier.toEmployees([r.employeeId], resultNotice('Yêu cầu điều chỉnh', false, reason));
    },
    async afterCancel(r, _actor, reason) {
      if (r.status !== 'APPROVED') return;
      if (!reason?.trim()) fail('VALIDATION', 'Hủy đơn điều chỉnh đã duyệt bắt buộc nhập lý do.');
      await punches.deletePunchesOf('adjustment', r.id);
      await processing.processDays(r.employeeId, [r.date]);
      await notifier.toEmployees([r.employeeId], () => ({ code: NOTICE_RESULT, title: t('Yêu cầu điều chỉnh đã bị hủy'), body: reason, link: '/don-tu' }));
    },
  }, notifier);

  type AdjustmentInput = {
    date: string;
    shiftId: number;
    kind: AdjustmentKind;
    checkIn: string | null;
    checkOut: string | null;
    reason: string;
    requestTypeId?: number | null;
  };

  // Tham số nghiệp vụ lưu ở cột riêng của đơn; trường HR thêm nằm trong bản chụp theo phiên bản form.
  const NATIVE = ['date', 'shiftId', 'kind', 'checkIn', 'checkOut', 'reason'];
  const inputOf = (p: Record<string, unknown>): AdjustmentInput => ({ date: String(p.date), shiftId: Number(p.shiftId), kind: p.kind as AdjustmentKind, checkIn: (p.checkIn as string | undefined) ?? null, checkOut: (p.checkOut as string | undefined) ?? null, reason: String(p.reason) });

  async function assertTimes(input: AdjustmentInput) {
    const shift = await shifts.findShift(input.shiftId);
    if (!shift) fail('VALIDATION', 'Ca không tồn tại.');
    if (input.kind !== 'OUT' && !input.checkIn) fail('VALIDATION', 'Vui lòng nhập giờ vào.');
    if (input.kind !== 'IN' && !input.checkOut) fail('VALIDATION', 'Vui lòng nhập giờ ra.');
    const { from, to } = windowOf(shift);
    for (const time of [input.checkIn, input.checkOut]) {
      if (time && (toMin(time) < from || toMin(time) > to)) fail('MSG-ATT-03', t('Giờ đề nghị phải trong khoảng {from}–{to}.', { from: fromMin(from), to: fromMin(to) }));
    }
  }

  // BR-ATT-14.
  const limits: Rule<AdjustmentInput & { employeeId: number }>[] = [
    async (c) =>
      diffDays(c.date, today()) > setting<number>('att.adjust_deadline') && !(await periods.inConfirmation(c.date)) ? { code: 'MSG-ATT-03', message: t('Đã quá hạn điều chỉnh ngày {date}', { date: dm(c.date) }) } : null,
    (c) => (c.date > today() ? { code: 'VALIDATION', message: 'Không điều chỉnh cho ngày tương lai.' } : null),
    async (c) => {
      const max = setting('att.adjust_max');
      const { start, end } = periods.rangeOf(c.date);
      return max && (await repo.countAdjustmentsInRange(c.employeeId, start, end)) >= max ? { code: 'MSG-ATT-03', message: t('Bạn đã dùng hết {max} lần điều chỉnh trong kỳ', { max }) } : null;
    },
    async (c) => ((await repo.pendingAdjustmentOfShift(c.employeeId, c.date, c.shiftId)) ? { code: 'VALIDATION', message: 'Ca này đã có yêu cầu điều chỉnh đang chờ duyệt.' } : null),
  ];

  // Dùng chung cho tạo yêu cầu và thẻ xác nhận của trợ lý (AGT-02).
  async function validate(actor: Actor, input: AdjustmentInput) {
    const employeeId = employeeIdOf(actor);
    await periods.assertOpen(input.date);
    await assertRules(limits, { ...input, employeeId });
    await assertTimes(input);
    return employeeId;
  }

  // AGT-02: kiểm tra trước khi trợ lý hiện thẻ xác nhận. Loại hệ thống có trường bắt buộc mà trợ lý không điền được thì báo ngay.
  async function check(actor: Actor, input: AdjustmentInput) {
    const employeeId = await validate(actor, input);
    const requestTypeId = (await requestTypeFor('adjustment', null)) ?? fail('VALIDATION', 'Chưa có loại đơn điều chỉnh chấm công.');
    await prepareSubmission(actor, requestTypeId, await answersFromParams(requestTypeId, input), NATIVE);
    return employeeId;
  }

  // Gửi theo câu trả lời của form loại đơn: form hợp lệ rồi mới xét hạn, số lần, giờ trong cửa sổ ca.
  async function create(actor: Actor, input: { requestTypeId: number; answers: Record<string, unknown> }) {
    const sent = await startSubmission(actor, 'adjustment', input, NATIVE);
    const data = inputOf(sent.params);
    const employeeId = await validate(actor, data);
    const notice = await newRequestNotice(core, employeeId, 'Có yêu cầu điều chỉnh chấm công mới');
    return flow.submit(actor, sent, {
      prefix: 'DCC',
      insert: (code) => repo.insertAdjustment({ ...data, requestTypeId: sent.requestTypeId, code, employeeId, createdBy: actor.name }),
      notice: () => notice,
    });
  }

  // Trợ lý AI và dữ liệu mẫu gửi bằng loại hệ thống, câu trả lời dựng từ giá trị đã biết.
  async function createDefault(actor: Actor, input: AdjustmentInput) {
    const requestTypeId = (await requestTypeFor('adjustment', null)) ?? fail('VALIDATION', 'Chưa có loại đơn điều chỉnh chấm công.');
    return create(actor, { requestTypeId, answers: await answersFromParams(requestTypeId, input) });
  }

  // F13.3: HR điều chỉnh trực tiếp, không bị giới hạn hạn và số lần; ghi duyệt thay ở mọi cấp qua quy trình duyệt.
  async function createDirect(actor: Actor, employeeId: number, input: AdjustmentInput) {
    await periods.assertOpen(input.date);
    await assertTimes(input);
    return tx(async () => {
      const row = await repo.insertAdjustment({ ...input, requestTypeId: await requestTypeFor('adjustment', input.requestTypeId), code: await requestCode('DCC'), employeeId, createdBy: actor.name, direct: true });
      await audit(actor, 'HR điều chỉnh trực tiếp', 'att.adjustment', row.id, null, input);
      return flow.approveOnBehalf(actor, row.id, 'HR điều chỉnh trực tiếp');
    });
  }

  const list = async (actor: Actor, from: string, to?: string, status?: RequestStatus) =>
    repo.listAdjustments(await requestScopeWhere(actor, 'adjustment', attAdjustments.employeeId, attAdjustments.id), from, to, status);

  async function history(actor: Actor, employeeId: number, date: string) {
    await assertInScope(actor, 'att.adjustment', employeeId);
    return repo.adjustmentsOfDay(employeeId, date);
  }

  async function cancelAfterResignation(employeeId: number) {
    for (const r of await repo.pendingAdjustmentsOf(employeeId)) await flow.cancelForResignation(r);
  }

  return { ...flow, check, create, createDefault, createDirect, list, history, cancelAfterResignation };
}
