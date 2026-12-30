import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { buildCsv, readRows } from '../../../shared/adapters/spreadsheet.ts';
import { audit } from '../../../shared/audit.ts';
import { addMonths, nowStr, today } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, notFound } from '../../../shared/errors.ts';
import { checkFiles, deleteFile, readStoredFile, saveFile, type UploadedFile } from '../../../shared/files.ts';
import { setting } from '../../../shared/settings.ts';
import { assertInScope, departmentTree, employeeIdOf, scopeIds, type CoreApi } from '../../core/index.ts';
import type { OnlineService } from './online.service.ts';
import type { PeriodService } from './period.service.ts';
import * as imports from '../models/period.repo.ts';
import { dedupePunches, deviceSourcesOn, ipAllowed, webPunchOn } from '../models/policy.ts';
import type { AbsencePort, GeoPosition, LocationPort } from '../ports.ts';
import type { ProcessingService } from './processing.service.ts';
import * as repo from '../models/punch.repo.ts';

const MAX_ROWS = 50_000;
const MAX_MB = 10;
const TIME_FORMAT = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})(?::(\d{2}))?$/;
const PUNCH_PHOTO = { types: ['image/jpeg'], maxMb: 2 };

interface PunchFilter {
  employeeId?: number;
  departmentId?: number;
  from: string;
  to: string;
  limit: number;
  offset: number;
}

// Ảnh chỉ để đối chiếu, không nhận diện khuôn mặt (ATT mục 1.3). Camera tắt thì không giữ ảnh của nhân viên.
function requiredPhoto(photo?: UploadedFile) {
  if (!setting<boolean>('att.punch_camera')) return null;
  if (!photo) fail('VALIDATION', 'Hãy chụp ảnh để chấm công.');
  checkFiles([photo], PUNCH_PHOTO, t('Ảnh chấm công phải là JPG, tối đa {maxMb} MB.', { maxMb: PUNCH_PHOTO.maxMb }));
  return photo;
}

interface ParsedRow {
  line: number;
  code: string;
  at: string | null;
  device: string | null;
  employeeId: number | null;
  error: string | null;
}

interface Deps {
  core: CoreApi;
  absence: AbsencePort;
  location: LocationPort;
  periods: PeriodService;
  processing: ProcessingService;
  online: OnlineService;
}

export type PunchService = ReturnType<typeof createPunchService>;

export function createPunchService({ core, absence, location, periods, processing, online }: Deps) {
  const toTimestamp = (text: string) => {
    const m = TIME_FORMAT.exec(text.trim());
    return m ? `${m[3]}-${m[2]}-${m[1]} ${m[4]}:${m[5]}:${m[6] ?? '00'}` : null;
  };

  // F10.1, BR-ATT-08. Lấy GPS theo quyết định của chủ dự án, thay giả định ở ATT mục 10 câu 3; ngoài vùng thì không lưu lượt.
  async function webPunch(actor: Actor, ip: string | null, position: GeoPosition, upload?: UploadedFile) {
    const employeeId = employeeIdOf(actor);
    const isOnline = await online.onlineToday(employeeId);
    if (!isOnline) {
      if (!webPunchOn(setting('core.attendance_mode'))) fail('VALIDATION', 'Công ty đang dùng máy chấm công, không chấm trên hệ thống.');
      if (!ipAllowed(ip, setting<string[]>('att.ip_allow'))) fail('MSG-ATT-02', 'Bạn chỉ được chấm công trên mạng của công ty.');
    }
    await periods.assertOpen(today());
    if (await absence.hasOnsite(employeeId, today())) fail('VALIDATION', 'Hôm nay bạn có lịch công tác, hãy chấm công ở chế độ Công tác.');
    const photo = requiredPhoto(upload);
    const { name, distance } = isOnline ? await location.placeOf(position) : await location.matchSite(position);
    const at = nowStr();
    return tx(async () => {
      const photoFileId = photo ? await saveFile(actor, photo, 'att-punch', employeeId) : null;
      await repo.insertPunch({ employeeId, at, source: 'WEB', ip, lat: position.lat, lng: position.lng, place: name, distance, photoFileId });
      await processing.processDay(employeeId, today());
      return { at, time: at.slice(11, 16), place: name, distance, photoFileId };
    });
  }

  // Ảnh và vị trí chỉ giữ đến thời hạn cấu hình (chủ dự án chốt 30/12/2026); ẩn danh hồ sơ thì xóa hết của người đó. Giờ vào, ra giữ nguyên.
  async function purgeLocations(employeeId?: number) {
    const before = employeeId ? nowStr() : `${addMonths(today(), -setting<number>('att.retention_months'))} 00:00:00`;
    const photos = await tx(() => repo.clearLocations(before, employeeId));
    for (const id of photos) await deleteFile(id);
  }

  async function addGpsPunch(input: { employeeId: number; at: string; lat: number; lng: number; evidenceId: number }) {
    await repo.insertPunch({ employeeId: input.employeeId, at: input.at, source: 'GPS', lat: input.lat, lng: input.lng, refType: 'gps', refId: input.evidenceId });
    await processing.processDay(input.employeeId, input.at.slice(0, 10));
  }

  // BR-ATT-09: dòng lỗi và dòng trùng bị bỏ qua, dòng hợp lệ vẫn nhập. Dùng chung cho File Import và API thiết bị.
  async function checkPunches(items: { line: number; code: string; at: string | null; device: string | null }[]) {
    const parsed: ParsedRow[] = [];
    const seen = new Set<string>();
    for (const item of items) {
      const row: ParsedRow = { ...item, employeeId: null, error: null };
      const employee = row.code ? await core.employeeByCode(row.code) : undefined;
      const minuteKey = `${row.code}|${row.at?.slice(0, 16)}`;
      if (!employee) row.error = t('Mã NV không tồn tại');
      else if (!row.at) row.error = t('Sai định dạng thời điểm');
      else if (await periods.isDateClosed(row.at.slice(0, 10))) row.error = t('Thuộc kỳ công đã chốt');
      else if (seen.has(minuteKey) || (await repo.punchExists(employee.id, row.at))) row.error = t('Trùng lượt chấm');
      else row.employeeId = employee.id;
      seen.add(minuteKey);
      parsed.push(row);
    }
    return parsed;
  }

  async function parseRows(file: { buffer: Buffer; name: string }) {
    const rows = await readRows(file.buffer, file.name);
    if (rows.length > MAX_ROWS) fail('FILE', t('Tệp tối đa {MAX_ROWS} dòng.', { MAX_ROWS }));
    return checkPunches(rows.map(([rawCode, rawAt, device], index) => ({ line: index + 2, code: (rawCode ?? '').trim(), at: toTimestamp(rawAt ?? ''), device: device?.trim().slice(0, 50) || null })));
  }

  // Lưu các lượt hợp lệ rồi tính lại công những ngày bị ảnh hưởng.
  async function insertChecked(rows: ParsedRow[], source: 'FILE' | 'DEVICE') {
    const touched = new Map<number, Set<string>>();
    for (const row of rows) {
      if (!row.employeeId || !row.at) continue;
      await repo.insertPunch({ employeeId: row.employeeId, at: row.at, source, device: row.device });
      if (!touched.has(row.employeeId)) touched.set(row.employeeId, new Set());
      touched.get(row.employeeId)!.add(row.at.slice(0, 10));
    }
    for (const [employeeId, dates] of touched) await processing.processDays(employeeId, [...dates]);
  }

  // API thiết bị (chế độ máy chấm công): thời điểm là giờ Việt Nam 'YYYY-MM-DD HH:mm[:ss]'.
  async function receiveFromDevice(deviceName: string, items: { employeeCode: string; time: string; deviceCode?: string | null }[]) {
    if (!deviceSourcesOn(setting('core.attendance_mode'))) fail('VALIDATION', 'Công ty đang chấm công trên hệ thống nên không nhận dữ liệu từ thiết bị.', 409);
    const rows = await checkPunches(
      items.map((item, index) => {
        const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::(\d{2}))?$/.exec(item.time.trim());
        return { line: index, code: item.employeeCode.trim(), at: m ? `${m[1]} ${m[2]}:${m[3] ?? '00'}` : null, device: (item.deviceCode ?? deviceName).slice(0, 50) };
      }),
    );
    await tx(() => insertChecked(rows, 'DEVICE'));
    return { accepted: rows.filter((r) => !r.error).length, rejected: rows.filter((r) => r.error).map((r) => ({ index: r.line, employeeCode: r.code, error: r.error })) };
  }

  const assertFileImport = () => {
    if (!deviceSourcesOn(setting('core.attendance_mode'))) fail('VALIDATION', 'Công ty đang chấm công trên hệ thống nên không nhập tệp chấm công.');
  };

  async function previewImport(actor: Actor, file: UploadedFile | undefined) {
    assertFileImport();
    if (!file) return fail('FILE', 'Vui lòng chọn tệp.');
    if (!/\.(xlsx|csv)$/i.test(file.originalname) || file.size > MAX_MB * 1024 * 1024) fail('FILE', t('Tệp phải là .xlsx hoặc .csv, tối đa {MAX_MB} MB.', { MAX_MB }));
    const rows = await parseRows({ buffer: file.buffer, name: file.originalname });
    const errors = rows.filter((r) => r.error);
    const fileId = await saveFile(actor, file, 'att-import', null);
    const record = await imports.insertImport({ fileId, fileName: file.originalname, total: rows.length, okCount: rows.length - errors.length, errorCount: errors.length, createdBy: actor.name });
    return { ...record, errors: errors.slice(0, 50) };
  }

  async function confirmImport(actor: Actor, id: number) {
    assertFileImport();
    const record = (await imports.findImport(id)) ?? notFound('Lần nhập');
    if (record.status === 'DONE') fail('VALIDATION', 'Tệp này đã được nhập.');
    const stored = (await readStoredFile(record.fileId)) ?? notFound('File');
    const rows = await parseRows({ buffer: await stored.read(), name: record.fileName });
    return tx(async () => {
      await insertChecked(rows, 'FILE');
      const csv = buildCsv([t('Dòng'), t('Mã NV'), t('Kết quả')], rows.map((r) => [r.line, r.code, r.error ?? t('Đã nhập')]));
      const resultFile = { buffer: csv, originalname: `ket-qua-${record.fileName}.csv`, mimetype: 'text/csv', size: csv.length } as UploadedFile;
      const resultFileId = await saveFile(actor, resultFile, 'att-import', id);
      const ok = rows.filter((r) => !r.error).length;
      await imports.completeImport(id, ok, rows.length - ok, resultFileId);
      await audit(actor, 'Nhập chấm công', 'att.import', id, null, { fileName: record.fileName, ok, errors: rows.length - ok });
      return imports.findImport(id);
    });
  }

  // F10.3: màn xem hiển thị log đã khử trùng.
  async function visibleIds(actor: Actor, { employeeId, departmentId, from }: PunchFilter) {
    if (employeeId) await assertInScope(actor, 'att.punch', employeeId);
    const scope = employeeId ? [employeeId] : await scopeIds(actor, 'att.punch');
    if (!departmentId) return scope;
    const members = await core.employedSince(from, await departmentTree(departmentId));
    return scope ? members.filter((id) => scope.includes(id)) : members;
  }

  // Bỏ lượt trùng trước rồi mới chia trang, để tổng số và từng trang khớp nhau.
  async function list(actor: Actor, filter: PunchFilter) {
    const keys = await repo.punchKeys(await visibleIds(actor, filter), filter.from, filter.to);
    const kept = [...Map.groupBy(keys, (r) => r.employeeId).values()]
      .flatMap((g) => dedupePunches(g, setting('att.dedupe_minutes')))
      .sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id);
    const rows = await repo.punchesByIds(kept.slice(filter.offset, filter.offset + filter.limit).map((r) => r.id));
    const names = await core.employeeNames([...new Set(rows.map((r) => r.employeeId))]);
    return { rows: rows.map((p) => ({ ...p, employeeName: names.get(p.employeeId) })), total: kept.length };
  }

  // Cho menu và màn Đơn từ: hôm nay có gì để chấm trên ứng dụng không, có phải người luôn chấm Online không.
  async function profile(employeeId: number) {
    const app = webPunchOn(setting('core.attendance_mode')) || (await online.onlineToday(employeeId)) || (await absence.hasOnsite(employeeId, today()));
    // otMakeup: công ty cho dùng OT làm bù đi muộn, về sớm, để form OT hiện ô Làm bù cho ngày khi loại đơn theo mặc định.
    return { app, alwaysOnline: await online.alwaysOnline(employeeId), otMakeup: setting<boolean>('att.ot_makeup') };
  }

  return { profile, webPunch, addGpsPunch, purgeLocations, previewImport, confirmImport, receiveFromDevice, list, listImports: imports.listImports, hasAttendanceData: repo.hasPunches };
}
