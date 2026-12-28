import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { dmy, today } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { fail, notFound } from '../../../shared/errors.ts';
import { checkFiles, deleteFile, filesOf, saveFile, type FileRule, type UploadedFile } from '../../../shared/files.ts';
import { setting } from '../../../shared/settings.ts';
import { has } from './access.ts';
import * as repo from '../models/document.repo.ts';
import { versionStates } from '../models/policy.ts';
import type { ActiveStatus, CompanyDocument, CompanyDocumentVersion } from '../models/schema.ts';
import type { AnnouncementService } from './announcement.service.ts';

const FN = 'core.document';
const FILE_TYPE = 'company-document';
// Chủ dự án chốt 18/11/2026: PDF, Word để trợ lý AI đọc được chữ.
const DOCUMENT_FILE: FileRule = { types: ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'], maxMb: 20, maxFiles: 1 };
const FILE_MESSAGE = 'Văn bản phải là tệp PDF hoặc Word (.docx), tối đa 20 MB.';

export interface VersionInput {
  effectiveDate: string;
  note: string | null;
}

type FileMeta = Awaited<ReturnType<typeof filesOf>>[number];

export type DocumentService = ReturnType<typeof createDocumentService>;

// Tài liệu công ty: HR tải nội quy, quy chế... lên, mọi người xem. Sửa đổi là thêm phiên bản; mỗi lần đăng văn bản hoặc
// phiên bản mới tự đăng một tin trên Bảng tin dẫn tới văn bản (chủ dự án chốt 18/11/2026).
export function createDocumentService({ announcements }: { announcements: AnnouncementService }) {
  const manages = (actor: Actor) => has(actor, FN, 'create');

  function view(versions: CompanyDocumentVersion[], files: FileMeta[]) {
    return versionStates(versions, today()).map((v) => ({ id: v.id, version: v.version, effectiveDate: v.effectiveDate, note: v.note, uploadedBy: v.uploadedBy, createdAt: v.createdAt, state: v.state, file: files.find((f) => f.id === v.fileId) ?? null }));
  }

  async function summary(doc: CompanyDocument, versions: CompanyDocumentVersion[]) {
    const all = view(versions, await filesOf(FILE_TYPE, doc.id));
    return { ...doc, current: all.find((v) => v.state === 'CURRENT') ?? null, upcoming: all.find((v) => v.state === 'UPCOMING') ?? null, versionCount: all.length };
  }

  // Người xem chỉ thấy văn bản đang áp dụng; HR thấy cả văn bản đã ngừng.
  async function list(actor: Actor, filter: { category: string | null; q: string | null }) {
    const q = filter.q?.trim().toLocaleLowerCase('vi');
    const docs = (await repo.listAll()).filter(
      (d) => (d.status === 'ACTIVE' || manages(actor)) && (!filter.category || d.category === filter.category) && (!q || `${d.title} ${d.number ?? ''}`.toLocaleLowerCase('vi').includes(q)),
    );
    const versions = await repo.versionsOfMany(docs.map((d) => d.id));
    return Promise.all(docs.map((d) => summary(d, versions.filter((v) => v.documentId === d.id))));
  }

  async function visibleDocument(actor: Actor, id: number) {
    const doc = await repo.find(id);
    if (!doc || (doc.status !== 'ACTIVE' && !manages(actor))) notFound('Văn bản');
    return doc!;
  }

  async function detail(actor: Actor, id: number) {
    const doc = await visibleDocument(actor, id);
    const versions = view(await repo.versionsOf(id), await filesOf(FILE_TYPE, id));
    return { ...(await summary(doc, await repo.versionsOf(id))), versions };
  }

  function assertInput(input: repo.DocumentInput) {
    if (!setting<string[]>('document.categories').includes(input.category)) fail('VALIDATION', 'Hãy chọn loại văn bản trong danh sách.');
  }

  function assertFile(file: UploadedFile | undefined): asserts file is UploadedFile {
    if (!file) fail('VALIDATION', 'Vui lòng đính kèm tệp văn bản.');
    checkFiles([file!], DOCUMENT_FILE, FILE_MESSAGE);
  }

  // Tin trên Bảng tin gửi cả công ty, dẫn về văn bản.
  async function announce(actor: Actor, doc: CompanyDocument, version: CompanyDocumentVersion) {
    const first = version.version === 1;
    const lines = [
      `${doc.category}${doc.number ? ` số ${doc.number}` : ''}${first ? '' : `, phiên bản ${version.version}`}, hiệu lực từ ${dmy(version.effectiveDate)}.`,
      first && doc.description ? doc.description : null,
      version.note ? `Nội dung sửa đổi: ${version.note}` : null,
      'Xem và tải văn bản ở mục Tài liệu.',
    ];
    await announcements.create(actor, {
      title: `${first ? 'Văn bản mới' : 'Cập nhật văn bản'}: ${doc.title}`,
      body: lines.filter(Boolean).join('\n'),
      pinned: false,
      departmentIds: [],
      visibleUntil: null,
      link: `/tai-lieu?van-ban=${doc.id}`,
    });
  }

  async function create(actor: Actor, input: repo.DocumentInput & VersionInput, file: UploadedFile | undefined) {
    assertInput(input);
    assertFile(file);
    return tx(async () => {
      const doc = await repo.insert({ title: input.title, category: input.category, number: input.number, description: input.description }, actor.name);
      const fileId = await saveFile(actor, file, FILE_TYPE, doc.id);
      const version = await repo.insertVersion({ documentId: doc.id, version: 1, fileId, effectiveDate: input.effectiveDate, note: input.note, uploadedBy: actor.name });
      await audit(actor, 'Đăng văn bản', FN, doc.id, null, { ...input, file: file.originalname });
      await announce(actor, doc, version);
      return detail(actor, doc.id);
    });
  }

  // Phiên bản mới không được hiệu lực trước phiên bản gần nhất, để thứ tự phiên bản luôn khớp thứ tự thời gian.
  async function addVersion(actor: Actor, id: number, input: VersionInput, file: UploadedFile | undefined) {
    const doc = (await repo.find(id)) ?? notFound('Văn bản');
    if (doc.status !== 'ACTIVE') fail('VALIDATION', 'Văn bản đã ngừng áp dụng. Hãy áp dụng lại trước khi thêm phiên bản.');
    assertFile(file);
    const [latest] = await repo.versionsOf(id);
    if (latest && input.effectiveDate < latest.effectiveDate) fail('VALIDATION', t('Ngày hiệu lực của phiên bản mới phải từ {effectiveDate} trở đi.', { effectiveDate: dmy(latest.effectiveDate) }));
    return tx(async () => {
      const fileId = await saveFile(actor, file, FILE_TYPE, id);
      const version = await repo.insertVersion({ documentId: id, version: (latest?.version ?? 0) + 1, fileId, effectiveDate: input.effectiveDate, note: input.note, uploadedBy: actor.name });
      await audit(actor, 'Thêm phiên bản văn bản', FN, id, null, { version: version.version, ...input, file: file.originalname });
      await announce(actor, doc, version);
      return detail(actor, id);
    });
  }

  // Sửa thông tin (tên, loại, số hiệu, mô tả) không đăng tin.
  async function update(actor: Actor, id: number, input: repo.DocumentInput) {
    const before = (await repo.find(id)) ?? notFound('Văn bản');
    assertInput(input);
    await repo.update(id, input);
    await audit(actor, 'Sửa thông tin văn bản', FN, id, before, input);
    return detail(actor, id);
  }

  async function setStatus(actor: Actor, id: number, status: ActiveStatus) {
    const before = (await repo.find(id)) ?? notFound('Văn bản');
    await repo.update(id, { status });
    await audit(actor, status === 'ACTIVE' ? 'Áp dụng lại văn bản' : 'Ngừng áp dụng văn bản', FN, id, before.status, status);
    return detail(actor, id);
  }

  async function remove(actor: Actor, id: number) {
    const before = (await repo.find(id)) ?? notFound('Văn bản');
    await tx(async () => {
      for (const file of await filesOf(FILE_TYPE, id)) await deleteFile(file.id);
      await repo.remove(id);
      await audit(actor, 'Xóa văn bản', FN, id, before);
    });
  }

  // File của văn bản đang áp dụng ai đăng nhập cũng mở được; văn bản đã ngừng chỉ HR.
  async function canReadFile(actor: Actor, documentId: number) {
    const doc = await repo.find(documentId);
    return Boolean(doc && (doc.status === 'ACTIVE' || manages(actor)));
  }

  // Cho AGT-03: văn bản đang áp dụng kèm phiên bản hiện hành.
  async function currentDocuments() {
    const docs = (await repo.listAll()).filter((d) => d.status === 'ACTIVE');
    const versions = await repo.versionsOfMany(docs.map((d) => d.id));
    return docs.flatMap((d) => {
      const current = versionStates(versions.filter((v) => v.documentId === d.id), today()).find((v) => v.state === 'CURRENT');
      return current ? [{ documentId: d.id, title: d.title, category: d.category, number: d.number, versionId: current.id, version: current.version, effectiveDate: current.effectiveDate, fileId: current.fileId }] : [];
    });
  }

  return { list, detail, create, addVersion, update, setStatus, remove, canReadFile, currentDocuments };
}
