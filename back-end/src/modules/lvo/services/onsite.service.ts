import { t } from '../../../shared/i18n/index.ts';
import { runInLanguage } from '../../../shared/language.ts';
import { SYSTEM, type Actor } from '../../../shared/actor.ts';
import { buildWorkbook } from '../../../shared/adapters/spreadsheet.ts';
import { audit } from '../../../shared/audit.ts';
import { addDays, addMonths, dm, dmy, eachDay, fromMin, nowStr, nowTime, toMin, today } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { AppError, fail, forbidden, notFound } from '../../../shared/errors.ts';
import type { EventBus } from '../../../shared/events.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { firstViolation, type Rule, type Violation } from '../../../shared/rules.ts';
import { claimOnce } from '../../../shared/scheduler.ts';
import { setting } from '../../../shared/settings.ts';
import { windowOf, type AttApi } from '../../att/index.ts';
import { answersFromParams, assignedRequestIds, createApprovalFlow, editForm as editFormOf, prepareEdit, employeeIdOf, actsAsHr, requestTypeFor, scopeIds, scopeWhere, startSubmission, type CoreApi, type RequestStatus } from '../../core/index.ts';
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
    title: 'Đơn công tác',
    find: repo.findOnsite,
    setStatus: repo.setOnsiteStatus,
    assertOpen: (r) => att.assertOpen(eachDay(r.fromDate, r.toDate)),
    pending: async (ids) =>
      (await repo.pendingOnsiteFor(ids)).map((r) => ({
        id: r.onsite.id,
        employeeId: r.onsite.employeeId,
        code: r.onsite.code,
        employeeName: r.employeeName,
        title: t('Công tác: {title}', { title: r.onsite.title }),
        detail: t('{fromDate} đến {toDate}, {locationName}', { fromDate: dmy(r.onsite.fromDate), toDate: dmy(r.onsite.toDate), locationName: r.locationName }),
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
      await notifier.toEmployees([r.employeeId, ...members], () => ({ code: 'NTF-LVO-06', title: t('Đơn công tác {code} đã được duyệt', { code: r.code }), link: '/onsite', email: true }));
    },
    async afterReject(r, _actor, reason) {
      await notifier.toEmployees([r.employeeId, ...(await repo.memberIds(r.id))], () => ({ code: 'NTF-LVO-06', title: t('Đơn công tác {code} bị từ chối', { code: r.code }), body: reason, link: '/onsite', email: true }));
    },
    async afterCancel(r) {
      const members = await repo.memberIds(r.id);
      await events.emit('onsite.changed', { employeeIds: members, dates: eachDay(r.fromDate, r.toDate) });
      await notifier.toEmployees([r.employeeId, ...members], () => ({ code: 'NTF-LVO-06', title: t('Đơn công tác {code} đã bị hủy', { code: r.code }), link: '/onsite', email: true }));
    },
  }, notifier);

  // BR-LVO-11.
  async function assertMember(employeeId: number, fromDate: string, toDate: string, exceptId?: number) {
    const employee = (await core.employee(employeeId)) ?? notFound('Nhân viên');
    if (employee.status !== 'ACTIVE') fail('VALIDATION', t('{fullName} không ở trạng thái đang làm việc.', { fullName: employee.fullName }));
    const trip = await repo.activeForMember(employeeId, fromDate, toDate, exceptId);
    if (trip) fail('MSG-LVO-03', t('Ngày {fromDate} đã có lịch công tác {code} đang chờ duyệt hoặc đã duyệt.', { fromDate: dm(trip.fromDate > fromDate ? trip.fromDate : fromDate), code: trip.code }));
    const leave = (await leaves.activeDaysInRange(employeeId, fromDate, toDate)).find((d) => d.session === 'ALL');
    if (leave) fail('MSG-LVO-03', t('Ngày {date} đã có đơn nghỉ {code} đang chờ duyệt hoặc đã duyệt.', { date: dm(leave.date), code: leave.code }));
  }

  // BR-LVO-10.
  async function assertInput(input: Omit<OnsiteInput, 'memberIds'>) {
    if (input.fromDate > input.toDate) fail('VALIDATION', 'Từ ngày phải trước hoặc bằng Đến ngày.');
    const days = eachDay(input.fromDate, input.toDate);
    if (days.length > 31) fail('VALIDATION', 'Đơn công tác tối đa 31 ngày.');
    if (input.fromDate < addDays(today(), setting('lvo.onsite_deadline'))) fail('VALIDATION', t('Đơn công tác phải tạo trước tối thiểu {n} ngày.', { n: setting('lvo.onsite_deadline') }));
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
    const sent = await startSubmission(actor, 'onsite', form, NATIVE);
    const input = inputOf(sent.params);
    await assertInput(input);
    const chosen = [...new Set(input.memberIds.length ? input.memberIds : [self])];
    for (const id of chosen) if (id !== self && (await core.employee(id))?.managerId !== self) forbidden('Chỉ chọn nhân viên dưới quyền của bạn.');
    const { kept: memberIds, skipped } = await splitMembers(chosen, input.fromDate, input.toDate);
    const team = memberIds.filter((id) => id !== self);
    const { memberIds: _ignored, ...rest } = input;
    const fields = { ...rest, employeeId: self, requestTypeId: sent.requestTypeId };
    return tx(async () => {
      const created: OnsiteRequest[] = [];
      if (team.length) {
        created.push(await flow.record(sent, 'OS', (code) => repo.insertOnsite({ ...fields, code, status: 'APPROVED', deciderId: self, decidedAt: nowStr() }, team)));
        await events.emit('onsite.changed', { employeeIds: team, dates: eachDay(input.fromDate, input.toDate) });
        await notifier.toEmployees(team, () => ({ code: 'NTF-LVO-06', title: t('Bạn được phân công công tác: {title}', { title: input.title }), link: '/onsite', email: true }));
      }
      if (memberIds.includes(self)) {
        created.push(
          await flow.submit(actor, sent, {
            prefix: 'OS',
            insert: (code) => repo.insertOnsite({ ...fields, code, status: 'PENDING' }, [self]),
            notice: (row) => () => ({ code: 'NTF-LVO-05', title: t('Có đơn công tác chờ duyệt'), body: `${actor.name}: ${row.code}`, link: '/don-tu', email: true }),
          }),
        );
      }
      await audit(actor, 'Tạo đơn công tác', 'lvo.onsite', created[0].id, null, { ...input, memberIds, skipped: skipped.map((s) => s.employeeId) });
      return { created, skipped };
    });
  }

  // Dữ liệu mẫu gửi bằng loại hệ thống, câu trả lời dựng từ giá trị đã biết.
  async function createDefault(actor: Actor, input: OnsiteInput) {
    const requestTypeId = (await requestTypeFor('onsite', null)) ?? fail('VALIDATION', 'Chưa có loại đơn công tác.');
    const { fromDate, toDate, ...rest } = input;
    return create(actor, { requestTypeId, answers: await answersFromParams(requestTypeId, { ...rest, period: { from: fromDate, to: toDate } }) });
  }

  // F07.2: người gửi sửa yêu cầu đang chờ theo form lúc gửi, kể cả trường HR thêm; người đi cùng đổi ở Người tham gia.
  async function editable(actor: Actor, id: number) {
    const row = (await repo.findOnsite(id)) ?? notFound('Đơn công tác');
    if (row.employeeId !== actor.employeeId) forbidden();
    if (row.status !== 'PENDING') fail('VALIDATION', 'Chỉ sửa được yêu cầu đang chờ duyệt.');
    const requestTypeId = (await requestTypeFor('onsite', row.requestTypeId)) ?? fail('VALIDATION', 'Chưa có loại đơn công tác.');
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
      await audit(actor, 'Sửa đơn công tác', 'lvo.onsite', id, row, input);
      return repo.findOnsite(id);
    });
  }

  // F08.1.
  async function changeMember(actor: Actor, id: number, employeeId: number, add: boolean) {
    const row = (await repo.findOnsite(id)) ?? notFound('Đơn công tác');
    if ((await core.employee(employeeId))?.managerId !== actor.employeeId) forbidden('Chỉ chọn nhân viên dưới quyền của bạn.');
    const open = row.status === 'PENDING' || (row.status === 'APPROVED' && row.fromDate > today());
    if (!open) fail('VALIDATION', 'Không thể thay đổi người tham gia ở trạng thái hiện tại.');
    await tx(async () => {
      if (add) {
        await assertMember(employeeId, row.fromDate, row.toDate, id);
        await repo.addMember(id, employeeId);
      } else await repo.removeMember(id, employeeId);
      await events.emit('onsite.changed', { employeeIds: [employeeId], dates: eachDay(row.fromDate, row.toDate) });
      await audit(actor, add ? 'Thêm người đi công tác' : 'Bớt người đi công tác', 'lvo.onsite', id, null, { employeeId });
      await notifier.toEmployees([employeeId], () => ({ code: 'NTF-LVO-06', title: add ? t('Bạn được thêm vào đơn công tác {code}', { code: row.code }) : t('Bạn được bớt khỏi đơn công tác {code}', { code: row.code }), link: '/onsite', email: true }));
    });
  }

  const violation = (code: string, message: string): Violation => ({ code, message });

  // BR-LVO-14: đủ 6 điều kiện theo đúng thứ tự, dừng ở điều kiện đầu tiên không đạt.
  const gpsRules: Rule<GpsContext>[] = [
    () => (att.gpsEnabled() ? null : violation('VALIDATION', t('Chấm công GPS đang tắt.'))),
    (c) => (c.onsite?.status === 'APPROVED' && c.isMember ? null : violation('VALIDATION', t('Bạn không có lịch công tác được duyệt này.'))),
    (c) => (c.onsite && c.onsite.fromDate <= today() && c.onsite.toDate >= today() ? null : violation('VALIDATION', t('Hôm nay không nằm trong thời gian công tác.'))),
    async (c) => {
      const shifts = await att.effectiveShifts(c.employeeId, today());
      if (!shifts.length) return violation('MSG-LVO-07', t('Hôm nay bạn không có ca làm việc.'));
      const windows = shifts.map(windowOf);
      const minute = toMin(nowTime());
      if (windows.some((w) => minute >= w.from && minute <= w.to)) return null;
      return violation('MSG-LVO-07', t('Ngoài thời gian chấm công của ca hôm nay ({x}–{x2})', { x: fromMin(Math.min(...windows.map((w) => w.from))), x2: fromMin(Math.max(...windows.map((w) => w.to))) }));
    },
    (c) => (c.accuracy <= setting<number>('lvo.gps_accuracy') ? null : violation('MSG-LVO-06', t('Tín hiệu GPS chưa đủ chính xác (±{accuracy} m). Hãy ra khu vực thoáng và thử lại.', { accuracy: Math.round(c.accuracy) }))),
    (c) =>
      c.distance !== null && c.location && c.distance <= c.location.radius
        ? null
        : violation('MSG-LVO-05', t('Bạn cách địa điểm {name} {distance}, vượt bán kính cho phép {radius} m.', { name: c.location?.name, distance: formatDistance(c.distance ?? 0), radius: c.location?.radius })),
  ];

  // F12.2: bằng chứng lưu mỗi lần bấm, kể cả không hợp lệ (BR-LVO-15).
  async function gpsCheck(actor: Actor, input: GpsInput) {
    const employeeId = employeeIdOf(actor);
    const onsite = await repo.findOnsite(input.onsiteId);
    const location = onsite ? await repo.findLocation(onsite.locationId) : undefined;
    const isMember = onsite ? (await repo.memberIds(onsite.id)).includes(employeeId) : false;
    const distance = location ? haversine(input.lat, input.lng, location.lat, location.lng) : null;
    const check = () => firstViolation(gpsRules, { ...input, employeeId, onsite, location, isMember, distance });
    const failed = await check();
    // Bằng chứng để HR và quản lý đọc nên luôn lưu câu tiếng Việt.
    const reason = failed ? (await runInLanguage('vi', check))?.message : null;
    const at = nowStr();
    return tx(async () => {
      const evidence = await repo.insertEvidence({ ...input, employeeId, at, distance, valid: !failed, reason: reason ?? null, onsiteId: onsite?.id ?? null });
      if (!failed) await events.emit('punch.gps', { employeeId, at, lat: input.lat, lng: input.lng, evidenceId: evidence.id });
      return { valid: !failed, message: failed?.message ?? t('Chấm công thành công lúc {at}', { at: at.slice(11, 16) }), code: failed?.code ?? null, time: at.slice(11, 16), distance: distance === null ? null : Math.round(distance) };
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
    const onsite = (await repo.findOnsite(onsiteId)) ?? notFound('Đơn công tác');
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
    return buildWorkbook(t('Tham gia công tác'), [t('Nhân viên'), t('Ngày'), t('Giờ vào'), t('Giờ ra'), t('Trạng thái')], rows.map((r) => [r.employeeName ?? '', r.date, r.checkIn, r.checkOut, t(r.status)]));
  }

  const evidence = async (actor: Actor, onsiteId?: number) => repo.evidenceList(await scopeWhere(actor, 'lvo.gps', employees.id), onsiteId);

  async function list(actor: Actor, status?: RequestStatus) {
    const scope = await scopeIds(actor, 'lvo.onsite');
    return repo.listOnsite(scope, status, scope ? await assignedRequestIds(actor, 'onsite') : []);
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
      await audit(SYSTEM, 'Bớt người đi công tác', 'lvo.onsite', r.id, null, { employeeId, reason: 'Nhân viên đã nghỉ việc' });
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
      await notifier.toEmployees([trip.employeeId], () => ({ code: 'NTF-LVO-07', title: t('Nhắc chấm công khi đi công tác {code}', { code: trip.code }), link: '/cham-cong?che-do=onsite' }));
    }
  }

  // Cùng thời hạn với vị trí chấm công (att.retention_months); giờ vào, ra và khoảng cách tới địa điểm vẫn giữ.
  const purgeLocations = async (employeeId?: number) => {
    await repo.clearLocations(employeeId ? nowStr() : `${addMonths(today(), -setting<number>('att.retention_months'))} 00:00:00`, employeeId);
  };

  return { ...flow, purgeLocations, runCheckinReminders, create, createDefault, editForm, update, changeMember, gpsCheck, myToday, tracking, exportTracking, evidence, list, leaveAfterResignation, runDailyJobs };
}
