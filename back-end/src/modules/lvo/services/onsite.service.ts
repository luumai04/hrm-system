import { SYSTEM, type Actor } from '../../../shared/actor.ts';
import { buildWorkbook } from '../../../shared/adapters/spreadsheet.ts';
import { audit } from '../../../shared/audit.ts';
import { addDays, dm, dmy, eachDay, fromMin, nowStr, nowTime, toMin, today } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { AppError, fail, forbidden, notFound } from '../../../shared/errors.ts';
import type { EventBus } from '../../../shared/events.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { firstViolation, type Rule, type Violation } from '../../../shared/rules.ts';
import { claimOnce } from '../../../shared/scheduler.ts';
import { requestCode } from '../../../shared/sequence.ts';
import { setting } from '../../../shared/settings.ts';
import { windowOf, type AttApi } from '../../att/index.ts';
import { answersFromParams, createApprovalFlow, editForm as editFormOf, prepareEdit, employeeIdOf, actsAsHr, prepareSubmission, requestTypeFor, scopeIds, scopeWhere, workflowOfType, type CoreApi, type RequestStatus } from '../../core/index.ts';
import { employees } from '../../core/models/schema.ts';
import * as leaves from '../models/leave.repo.ts';
import * as repo from '../models/onsite.repo.ts';
import { formatDistance, haversine, type OnsiteKind } from '../models/policy.ts';
import type { OnsiteRequest, WorkLocation } from '../models/schema.ts';

export type OnsiteInput = {
  kind: OnsiteKind;
  title: string;
  locationId: number;
  fromDate: string;
  toDate: string;
  purpose: string;
  memberIds: number[];
};

// Loại, tiêu đề, địa điểm, khoảng ngày, mục đích và người đi cùng lưu ở cột riêng; trường HR thêm nằm trong bản chụp theo phiên bản form.
const NATIVE = ['kind', 'title', 'locationId', 'period', 'purpose', 'memberIds'];

const inputOf = (params: Record<string, unknown>): OnsiteInput => {
  const period = params.period as { from: string; to: string };
  return {
    kind: params.kind as OnsiteKind,
    title: String(params.title).trim(),
    locationId: Number(params.locationId),
    fromDate: period.from,
    toDate: period.to,
    purpose: String(params.purpose).trim(),
    memberIds: ((params.memberIds as unknown[] | undefined) ?? []).map(Number),
  };
};

interface GpsInput {
  onsiteId: number;
  type: 'IN' | 'OUT';
  lat: number;
  lng: number;
  accuracy: number;
}

interface GpsContext extends GpsInput {
  employeeId: number;
  onsite: OnsiteRequest | undefined;
  location: WorkLocation | undefined;
  isMember: boolean;
  distance: number | null;
}

interface Deps {
  core: CoreApi;
  att: AttApi;
  events: EventBus;
  notifier: Notifier;
}

export type OnsiteService = ReturnType<typeof createOnsiteService>;

export function createOnsiteService({ core, att, events, notifier }: Deps) {
  const flow = createApprovalFlow<OnsiteRequest>({
    type: 'onsite',
    fn: 'lvo.onsite',
    title: 'Yêu cầu Onsite',
    find: repo.findOnsite,
    workflowOf: (r) => workflowOfType('onsite', r.requestTypeId),
    setStatus: repo.setOnsiteStatus,
    assertOpen: (r) => att.assertOpen(eachDay(r.fromDate, r.toDate)),
    pending: async (ids) =>
      (await repo.pendingOnsiteFor(ids)).map((r) => ({
        id: r.onsite.id,
        employeeId: r.onsite.employeeId,
        code: r.onsite.code,
        employeeName: r.employeeName,
        title: `Onsite: ${r.onsite.title}`,
        detail: `${dmy(r.onsite.fromDate)} đến ${dmy(r.onsite.toDate)}, ${r.locationName}`,
        reason: r.onsite.purpose,
        createdAt: r.onsite.createdAt,
      })),
    pendingInRange: repo.pendingInRange,
    // BR-LVO-18: người tạo hoặc người duyệt, chỉ khi chưa tới ngày bắt đầu.
    async canCancel(actor, r) {
      if (r.fromDate <= today()) return false;
      const employee = await core.employee(r.employeeId);
      return actor.employeeId === r.employeeId || actor.employeeId === employee?.managerId || (!employee?.managerId && actsAsHr(actor));
    },
    async afterApprove(r) {
      const members = await repo.memberIds(r.id);
      await events.emit('onsite.changed', { employeeIds: members, dates: eachDay(r.fromDate, r.toDate) });
      await notifier.toEmployees([r.employeeId, ...members], { code: 'NTF-LVO-06', title: `Onsite ${r.code} đã được duyệt`, link: '/onsite', email: true });
    },
    async afterReject(r, _actor, reason) {
      await notifier.toEmployees([r.employeeId, ...(await repo.memberIds(r.id))], { code: 'NTF-LVO-06', title: `Onsite ${r.code} bị từ chối`, body: reason, link: '/onsite', email: true });
    },
    async afterCancel(r) {
      const members = await repo.memberIds(r.id);
      await events.emit('onsite.changed', { employeeIds: members, dates: eachDay(r.fromDate, r.toDate) });
      await notifier.toEmployees([r.employeeId, ...members], { code: 'NTF-LVO-06', title: `Onsite ${r.code} đã bị hủy`, link: '/onsite', email: true });
    },
  }, notifier);

  // BR-LVO-11.
  async function assertMember(employeeId: number, fromDate: string, toDate: string, exceptId?: number) {
    const employee = (await core.employee(employeeId)) ?? notFound('Nhân viên');
    if (employee.status !== 'ACTIVE') fail('VALIDATION', `${employee.fullName} không ở trạng thái đang làm việc.`);
    const trip = await repo.activeForMember(employeeId, fromDate, toDate, exceptId);
    if (trip) fail('MSG-LVO-03', `Ngày ${dm(trip.fromDate > fromDate ? trip.fromDate : fromDate)} đã có Onsite ${trip.code} đang chờ duyệt hoặc đã duyệt.`);
    const leave = (await leaves.activeDaysInRange(employeeId, fromDate, toDate)).find((d) => d.session === 'ALL');
    if (leave) fail('MSG-LVO-03', `Ngày ${dm(leave.date)} đã có đơn nghỉ ${leave.code} đang chờ duyệt hoặc đã duyệt.`);
  }

  // BR-LVO-10.
  async function assertInput(input: Omit<OnsiteInput, 'memberIds'>) {
    if (input.fromDate > input.toDate) fail('VALIDATION', 'Từ ngày phải trước hoặc bằng Đến ngày.');
    const days = eachDay(input.fromDate, input.toDate);
    if (days.length > 31) fail('VALIDATION', 'Yêu cầu Onsite tối đa 31 ngày.');
    if (input.fromDate < addDays(today(), setting('lvo.onsite_deadline'))) fail('VALIDATION', `Yêu cầu Onsite phải tạo trước tối thiểu ${setting('lvo.onsite_deadline')} ngày.`);
    const location = await repo.findLocation(input.locationId);
    if (location?.status !== 'ACTIVE') fail('VALIDATION', 'Địa điểm không còn hoạt động.');
    await att.assertOpen(days);
  }

  // Người vướng lịch (BR-LVO-11) bị loại riêng, đơn vẫn tạo cho người còn lại (chủ dự án chốt); ai cũng vướng thì báo lỗi đầu tiên.
  async function splitMembers(memberIds: number[], fromDate: string, toDate: string) {
    const kept: number[] = [];
    const skipped: { employeeId: number; name: string; reason: string; error: unknown }[] = [];
    for (const id of memberIds) {
      try {
        await assertMember(id, fromDate, toDate);
        kept.push(id);
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        skipped.push({ employeeId: id, name: (await core.employee(id))?.fullName ?? '', reason: error.message, error });
      }
    }
    if (!kept.length) throw skipped[0]!.error;
    return { kept, skipped: skipped.map(({ error: _error, ...s }) => s) };
  }

  // F07.1 và LVO mục 2.3: phần nhân viên Team duyệt ngay, phần Manager tự đi vẫn chờ cấp trên duyệt,
  // nên tách làm hai yêu cầu riêng.
  async function create(actor: Actor, form: { requestTypeId: number; answers: Record<string, unknown> }) {
    const self = employeeIdOf(actor);
    const requestTypeId = (await requestTypeFor('onsite', form.requestTypeId)) ?? fail('VALIDATION', 'Loại đơn không đúng.');
    const sent = await prepareSubmission(actor, requestTypeId, form.answers, NATIVE);
    const input = inputOf(sent.params);
    await assertInput(input);
    const chosen = [...new Set(input.memberIds.length ? input.memberIds : [self])];
    for (const id of chosen) if (id !== self && (await core.employee(id))?.managerId !== self) forbidden('Chỉ chọn nhân viên trong Team của bạn.');
    const { kept: memberIds, skipped } = await splitMembers(chosen, input.fromDate, input.toDate);
    const team = memberIds.filter((id) => id !== self);
    const { memberIds: _ignored, ...rest } = input;
    const fields = { ...rest, requestTypeId };
    return tx(async () => {
      const created: OnsiteRequest[] = [];
      if (team.length) {
        const row = await repo.insertOnsite({ ...fields, code: await requestCode('OS'), employeeId: self, status: 'APPROVED', deciderId: self, decidedAt: nowStr() }, team);
        created.push(row);
        await sent.save('onsite', row.id);
        await events.emit('onsite.changed', { employeeIds: team, dates: eachDay(input.fromDate, input.toDate) });
        await notifier.toEmployees(team, { code: 'NTF-LVO-06', title: `Bạn được phân công Onsite: ${input.title}`, link: '/onsite', email: true });
      }
      if (memberIds.includes(self)) {
        const row = await repo.insertOnsite({ ...fields, code: await requestCode('OS'), employeeId: self, status: 'PENDING' }, [self]);
        created.push(row);
        await sent.save('onsite', row.id);
        await flow.notifySubmitted(row, { code: 'NTF-LVO-05', title: 'Có yêu cầu Onsite chờ duyệt', body: `${actor.name}: ${row.code}`, link: '/don-tu', email: true });
      }
      await audit(actor, 'Tạo yêu cầu Onsite', 'lvo.onsite', created[0].id, null, { ...input, memberIds, skipped: skipped.map((s) => s.employeeId) });
      return { created, skipped };
    });
  }

  // Dữ liệu mẫu gửi bằng loại hệ thống, câu trả lời dựng từ giá trị đã biết.
  async function createDefault(actor: Actor, input: OnsiteInput) {
    const requestTypeId = (await requestTypeFor('onsite', null)) ?? fail('VALIDATION', 'Chưa có loại đơn Onsite.');
    const { fromDate, toDate, ...rest } = input;
    return create(actor, { requestTypeId, answers: await answersFromParams(requestTypeId, { ...rest, period: { from: fromDate, to: toDate } }) });
  }

  // F07.2: người gửi sửa yêu cầu đang chờ theo form lúc gửi, kể cả trường HR thêm; người đi cùng đổi ở Người tham gia.
  async function editable(actor: Actor, id: number) {
    const row = (await repo.findOnsite(id)) ?? notFound('Yêu cầu Onsite');
    if (row.employeeId !== actor.employeeId) forbidden();
    if (row.status !== 'PENDING') fail('VALIDATION', 'Chỉ sửa được yêu cầu đang chờ duyệt.');
    const requestTypeId = (await requestTypeFor('onsite', row.requestTypeId)) ?? fail('VALIDATION', 'Chưa có loại đơn Onsite.');
    return { row, requestTypeId };
  }

  async function editForm(actor: Actor, id: number) {
    const { row, requestTypeId } = await editable(actor, id);
    const native = { kind: row.kind, title: row.title, locationId: row.locationId, period: { from: row.fromDate, to: row.toDate }, purpose: row.purpose };
    return editFormOf('onsite', id, requestTypeId, native, ['memberIds']);
  }

  async function update(actor: Actor, id: number, answers: Record<string, unknown>) {
    const { row, requestTypeId } = await editable(actor, id);
    const sent = await prepareEdit(actor, 'onsite', id, requestTypeId, answers, NATIVE, ['memberIds']);
    const { memberIds: _members, ...input } = inputOf(sent.params);
    await assertInput(input);
    return tx(async () => {
      await repo.updateOnsite(id, input);
      await sent.save('onsite', id);
      await audit(actor, 'Sửa yêu cầu Onsite', 'lvo.onsite', id, row, input);
      return repo.findOnsite(id);
    });
  }

  // F08.1.
  async function changeMember(actor: Actor, id: number, employeeId: number, add: boolean) {
    const row = (await repo.findOnsite(id)) ?? notFound('Yêu cầu Onsite');
    if ((await core.employee(employeeId))?.managerId !== actor.employeeId) forbidden('Chỉ chọn nhân viên trong Team của bạn.');
    const open = row.status === 'PENDING' || (row.status === 'APPROVED' && row.fromDate > today());
    if (!open) fail('VALIDATION', 'Không thể thay đổi người tham gia ở trạng thái hiện tại.');
    await tx(async () => {
      if (add) {
        await assertMember(employeeId, row.fromDate, row.toDate, id);
        await repo.addMember(id, employeeId);
      } else await repo.removeMember(id, employeeId);
      await events.emit('onsite.changed', { employeeIds: [employeeId], dates: eachDay(row.fromDate, row.toDate) });
      await audit(actor, add ? 'Thêm người tham gia Onsite' : 'Bớt người tham gia Onsite', 'lvo.onsite', id, null, { employeeId });
      await notifier.toEmployees([employeeId], { code: 'NTF-LVO-06', title: add ? `Bạn được thêm vào Onsite ${row.code}` : `Bạn được bớt khỏi Onsite ${row.code}`, link: '/onsite', email: true });
    });
  }

  const violation = (code: string, message: string): Violation => ({ code, message });

  // BR-LVO-14: đủ 6 điều kiện theo đúng thứ tự, dừng ở điều kiện đầu tiên không đạt.
  const gpsRules: Rule<GpsContext>[] = [
    () => (att.gpsEnabled() ? null : violation('VALIDATION', 'Chấm công GPS đang tắt.')),
    (c) => (c.onsite?.status === 'APPROVED' && c.isMember ? null : violation('VALIDATION', 'Bạn không có Onsite được duyệt này.')),
    (c) => (c.onsite && c.onsite.fromDate <= today() && c.onsite.toDate >= today() ? null : violation('VALIDATION', 'Hôm nay không nằm trong thời gian Onsite.')),
    async (c) => {
      const shifts = await att.effectiveShifts(c.employeeId, today());
      if (!shifts.length) return violation('MSG-LVO-07', 'Hôm nay bạn không có ca làm việc.');
      const windows = shifts.map(windowOf);
      const minute = toMin(nowTime());
      if (windows.some((w) => minute >= w.from && minute <= w.to)) return null;
      return violation('MSG-LVO-07', `Ngoài thời gian chấm công của ca hôm nay (${fromMin(Math.min(...windows.map((w) => w.from)))}–${fromMin(Math.max(...windows.map((w) => w.to)))})`);
    },
    (c) => (c.accuracy <= setting<number>('lvo.gps_accuracy') ? null : violation('MSG-LVO-06', `Tín hiệu GPS chưa đủ chính xác (±${Math.round(c.accuracy)} m). Hãy ra khu vực thoáng và thử lại.`)),
    (c) =>
      c.distance !== null && c.location && c.distance <= c.location.radius
        ? null
        : violation('MSG-LVO-05', `Bạn cách địa điểm ${c.location?.name} ${formatDistance(c.distance ?? 0)}, vượt bán kính cho phép ${c.location?.radius} m.`),
  ];

  // F12.2: bằng chứng lưu mỗi lần bấm, kể cả không hợp lệ (BR-LVO-15).
  async function gpsCheck(actor: Actor, input: GpsInput) {
    const employeeId = employeeIdOf(actor);
    const onsite = await repo.findOnsite(input.onsiteId);
    const location = onsite ? await repo.findLocation(onsite.locationId) : undefined;
    const isMember = onsite ? (await repo.memberIds(onsite.id)).includes(employeeId) : false;
    const distance = location ? haversine(input.lat, input.lng, location.lat, location.lng) : null;
    const failed = await firstViolation(gpsRules, { ...input, employeeId, onsite, location, isMember, distance });
    const at = nowStr();
    return tx(async () => {
      const evidence = await repo.insertEvidence({ ...input, employeeId, at, distance, valid: !failed, reason: failed?.message ?? null, onsiteId: onsite?.id ?? null });
      if (!failed) await events.emit('punch.gps', { employeeId, at, lat: input.lat, lng: input.lng, evidenceId: evidence.id });
      return { valid: !failed, message: failed?.message ?? `Chấm công thành công lúc ${at.slice(11, 16)}`, code: failed?.code ?? null, time: at.slice(11, 16), distance: distance === null ? null : Math.round(distance) };
    });
  }

  // F12.1.
  async function myToday(actor: Actor) {
    const employeeId = employeeIdOf(actor);
    const trips = await repo.approvedOnDate(employeeId, today());
    return {
      trips,
      shifts: await att.effectiveShifts(employeeId, today()),
      evidence: await repo.evidenceToday(employeeId, today()),
      maxAccuracy: setting<number>('lvo.gps_accuracy'),
    };
  }

  // F15.1, BR-LVO-17.
  async function tracking(actor: Actor, onsiteId: number) {
    const onsite = (await repo.findOnsite(onsiteId)) ?? notFound('Yêu cầu Onsite');
    const allowed = await scopeIds(actor, 'lvo.gps');
    const members = await repo.memberIds(onsiteId);
    const visible = allowed ? members.filter((m) => allowed.includes(m)) : members;
    // Thông tin đơn (mục đích, địa điểm) cũng phải giữ kín: không có người tham gia nào trong phạm vi thì chỉ người tạo đơn và người duyệt mở được.
    if (allowed && !visible.length && !(await flow.canView(actor, onsite))) forbidden();
    const names = await core.employeeNames(visible);
    const evidence = await repo.validEvidence(onsiteId);
    const rows = visible.flatMap((employeeId) =>
      eachDay(onsite.fromDate, onsite.toDate < today() ? onsite.toDate : today()).map((date) => {
        const today_ = evidence.filter((e) => e.employeeId === employeeId && e.at.startsWith(date));
        const checkIn = today_.find((e) => e.type === 'IN');
        const checkOut = today_.findLast((e) => e.type === 'OUT');
        const status = checkIn && checkOut ? 'Đã tham gia' : checkIn || checkOut ? 'Thiếu chấm công' : 'Không tham gia';
        return { employeeId, employeeName: names.get(employeeId), date, checkIn: checkIn?.at.slice(11, 16) ?? null, checkOut: checkOut?.at.slice(11, 16) ?? null, status };
      }),
    );
    return { onsite, rows };
  }

  async function exportTracking(actor: Actor, onsiteId: number) {
    const { rows } = await tracking(actor, onsiteId);
    return buildWorkbook('Tham gia Onsite', ['Nhân viên', 'Ngày', 'Check-in', 'Check-out', 'Trạng thái'], rows.map((r) => [r.employeeName ?? '', r.date, r.checkIn, r.checkOut, r.status]));
  }

  const evidence = async (actor: Actor, onsiteId?: number) => repo.evidenceList(await scopeWhere(actor, 'lvo.gps', employees.id), onsiteId);

  async function list(actor: Actor, status?: RequestStatus) {
    return repo.listOnsite(await scopeIds(actor, 'lvo.onsite'), status);
  }

  // Người nghỉ việc đi cùng người khác thì chỉ bớt khỏi đợt Onsite; đi một mình thì hủy cả đợt.
  async function leaveAfterResignation(employeeId: number, resignDate: string) {
    for (const r of await repo.toLeaveAfterResignation(employeeId, resignDate)) {
      if ((await repo.memberIds(r.id)).length === 1) {
        await flow.cancelForResignation(r);
        continue;
      }
      await repo.removeMember(r.id, employeeId);
      await events.emit('onsite.changed', { employeeIds: [employeeId], dates: eachDay(r.fromDate, r.toDate) });
      await audit(SYSTEM, 'Bớt người tham gia Onsite', 'lvo.onsite', r.id, null, { employeeId, reason: 'Nhân viên đã nghỉ việc' });
    }
  }

  // BR-LVO-18: tự chuyển Hoàn thành sau ngày kết thúc.
  async function runDailyJobs() {
    for (const r of await repo.approvedEnded(addDays(today(), -1))) await repo.setOnsiteStatus(r.id, 'COMPLETED', {});
  }

  // NTF-LVO-07: nhắc 15 phút trước giờ vào ca nếu chưa Check-in.
  async function runCheckinReminders() {
    const minute = toMin(nowTime());
    for (const trip of await repo.approvedRunningOn(today())) {
      const shifts = await att.effectiveShifts(trip.employeeId, today());
      const start = Math.min(...shifts.map((s) => toMin(s.startTime)));
      if (minute < start - 15 || minute >= start) continue;
      if ((await repo.evidenceToday(trip.employeeId, today())).some((e) => e.valid && e.type === 'IN')) continue;
      if (!(await claimOnce('lvo.checkin-reminder', `${trip.onsiteId}:${trip.employeeId}:${today()}`))) continue;
      await notifier.toEmployees([trip.employeeId], { code: 'NTF-LVO-07', title: `Nhắc Check-in Onsite ${trip.code}`, link: '/cham-cong?che-do=onsite' });
    }
  }

  return { ...flow, runCheckinReminders, create, createDefault, editForm, update, changeMember, gpsCheck, myToday, tracking, exportTracking, evidence, list, leaveAfterResignation, runDailyJobs };
}
