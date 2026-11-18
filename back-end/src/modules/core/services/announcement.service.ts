import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { today } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, notFound } from '../../../shared/errors.ts';
import { checkFiles, deleteFile, filesOf, saveFile, type FileRule, type UploadedFile } from '../../../shared/files.ts';
import type { Notifier } from '../../../shared/notifier.ts';
import { departmentTree, has } from './access.ts';
import * as repo from '../models/announcement.repo.ts';
import * as employees from '../models/employee.repo.ts';
import * as org from '../models/org.repo.ts';
import type { Announcement } from '../models/schema.ts';

const FN = 'core.announcement';
const FILE_TYPE = 'announcement';
// Chủ dự án chốt 18/11/2026: ảnh, PDF, Word, Excel; tối đa 5 file mỗi tin, mỗi file 10 MB. Link dán trong nội dung, không cần lưu riêng.
const ANNOUNCEMENT_FILE: FileRule = {
  types: [
    'image/jpeg',
    'image/png',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ],
  maxMb: 10,
  maxFiles: 5,
};
const FILE_MESSAGE = 'File đính kèm là ảnh JPG, PNG hoặc PDF, Word, Excel; mỗi tin tối đa 5 file, mỗi file 10 MB.';

export type AnnouncementService = ReturnType<typeof createAnnouncementService>;

// HOME-01 (chủ dự án chốt: HR đăng): tin gửi cả công ty hoặc một số phòng ban (gồm phòng con); hết hạn thì thôi hiện.
export function createAnnouncementService({ notifier }: { notifier: Notifier }) {
  // Phòng ban nhận tin; null là cả công ty.
  async function targetDepartments(a: Pick<Announcement, 'departmentIds'>) {
    if (!a.departmentIds.length) return null;
    return new Set((await Promise.all(a.departmentIds.map(departmentTree))).flat());
  }

  async function recipients(a: Pick<Announcement, 'departmentIds'>) {
    const targets = await targetDepartments(a);
    const active = await employees.listActive();
    return active.filter((e) => !targets || targets.has(e.departmentId));
  }

  async function assertInput(input: repo.AnnouncementInput) {
    if (input.visibleUntil && input.visibleUntil < today()) fail('VALIDATION', 'Ngày hết hiển thị phải từ hôm nay trở đi.');
    for (const id of input.departmentIds) {
      if ((await org.findDepartment(id))?.status !== 'ACTIVE') fail('VALIDATION', 'Phòng ban nhận tin phải đang hoạt động.');
    }
  }

  // Tin còn hạn và gửi tới phòng của người xem (hoặc cả công ty).
  async function visibleTo(actor: Actor, a: Announcement) {
    if (a.visibleUntil && a.visibleUntil < today()) return false;
    const targets = await targetDepartments(a);
    return !targets || (actor.departmentId !== null && targets.has(actor.departmentId));
  }

  // File đính kèm chỉ người nhận tin và HR mở được.
  async function canReadFile(actor: Actor, announcementId: number) {
    if (has(actor, FN, 'create')) return true;
    const a = await repo.find(announcementId);
    return Boolean(a && (await visibleTo(actor, a)));
  }

  async function saveFiles(actor: Actor, announcementId: number, files: UploadedFile[]) {
    for (const file of files) await saveFile(actor, file, FILE_TYPE, announcementId);
  }

  // Người xem thấy tin còn hạn gửi tới phòng mình; HR thấy mọi tin kèm số người đã đọc.
  async function list(actor: Actor) {
    const manage = has(actor, FN, 'create');
    const read = actor.id ? await repo.readIdsOf(actor.id) : new Set<number>();
    const rows = [];
    for (const a of await repo.listAll()) {
      const expired = Boolean(a.visibleUntil && a.visibleUntil < today());
      const targets = await targetDepartments(a);
      const mine = !targets || (actor.departmentId !== null && targets.has(actor.departmentId));
      if (!manage && (expired || !mine)) continue;
      rows.push({ ...a, expired, read: read.has(a.id), files: await filesOf(FILE_TYPE, a.id) });
    }
    if (!manage) return rows;
    const counts = await repo.readCounts(rows.map((r) => r.id));
    return Promise.all(rows.map(async (r) => ({ ...r, readCount: counts.get(r.id) ?? 0, recipientCount: (await recipients(r)).length })));
  }

  async function create(actor: Actor, input: repo.AnnouncementInput, files: UploadedFile[] = []) {
    await assertInput(input);
    checkFiles(files, ANNOUNCEMENT_FILE, FILE_MESSAGE);
    return tx(async () => {
      const row = await repo.insert(input, actor.name);
      await saveFiles(actor, row.id, files);
      await audit(actor, 'Đăng tin nội bộ', FN, row.id, null, { ...input, files: files.length });
      await notifier.toEmployees(
        (await recipients(row)).map((e) => e.id),
        { code: 'NTF-CORE-08', title: `Thông báo mới: ${row.title}`, link: '/' },
      );
      return row;
    });
  }

  // Sửa tin: giữ file cũ, bỏ các file HR chọn, thêm file mới; tổng không quá 5.
  async function update(actor: Actor, id: number, input: repo.AnnouncementInput, files: UploadedFile[] = [], removeFileIds: number[] = []) {
    const before = (await repo.find(id)) ?? notFound('Tin');
    await assertInput(input);
    checkFiles(files, ANNOUNCEMENT_FILE, FILE_MESSAGE);
    // Chỉ bỏ được file của chính tin này, id lạ bị bỏ qua.
    const current = await filesOf(FILE_TYPE, id);
    const removing = current.filter((f) => removeFileIds.includes(f.id));
    if (current.length - removing.length + files.length > ANNOUNCEMENT_FILE.maxFiles!) fail('FILE', `Mỗi tin tối đa ${ANNOUNCEMENT_FILE.maxFiles} file. Hãy bỏ bớt file cũ trước khi thêm.`);
    return tx(async () => {
      await repo.update(id, input);
      for (const file of removing) await deleteFile(file.id);
      await saveFiles(actor, id, files);
      await audit(actor, 'Sửa tin nội bộ', FN, id, before, { ...input, addedFiles: files.length, removedFiles: removing.map((f) => f.name) });
      return repo.find(id);
    });
  }

  async function remove(actor: Actor, id: number) {
    const before = (await repo.find(id)) ?? notFound('Tin');
    for (const file of await filesOf(FILE_TYPE, id)) await deleteFile(file.id);
    await repo.remove(id);
    await audit(actor, 'Gỡ tin nội bộ', FN, id, before);
  }

  async function markRead(actor: Actor, id: number) {
    if (!(await repo.find(id))) notFound('Tin');
    if (actor.id) await repo.markRead(id, actor.id);
  }

  // HR xem ai chưa đọc để nhắc trực tiếp.
  async function readers(id: number) {
    const announcement = (await repo.find(id)) ?? notFound('Tin');
    const people = await recipients(announcement);
    const userOf = await repo.usersOfEmployees(people.map((p) => p.id));
    const readAt = new Map((await repo.readersOf(id)).map((r) => [r.userId, r.readAt]));
    const named = await employees.listByIds(people.map((p) => p.id));
    return named.map((e) => ({ employeeId: e.id, fullName: e.fullName, departmentName: e.departmentName, hasAccount: userOf.has(e.id), readAt: readAt.get(userOf.get(e.id) ?? -1) ?? null }));
  }

  return { list, create, update, remove, markRead, readers, canReadFile };
}
