import { z } from 'zod';
import { blankToNull, controller, dateStr, idParam, parse, queryOf } from '../../../shared/http.ts';
import type { DocumentService } from '../services/document.service.ts';

const text = (max: number) => blankToNull(z.string().trim().max(max, `Tối đa ${max} ký tự.`));
const infoSchema = z.object({
  title: z.string().trim().min(1, 'Vui lòng nhập tên văn bản.').max(200, 'Tên văn bản tối đa 200 ký tự.'),
  category: z.string().trim().min(1, 'Hãy chọn loại văn bản.'),
  number: text(50),
  description: text(1000),
});
const versionSchema = z.object({ effectiveDate: dateStr, note: text(1000) });
const filterSchema = z.object({ category: blankToNull(z.string()), q: blankToNull(z.string()) });

// Tài liệu công ty: mọi người xem; HR đăng, thêm phiên bản, sửa, ngừng áp dụng, xóa.
export function createDocumentController({ documents }: { documents: DocumentService }) {
  return controller({
    async list(req, res) {
      res.json(await documents.list(req.user, parse(filterSchema, queryOf(req))));
    },
    async detail(req, res) {
      res.json(await documents.detail(req.user, idParam(req)));
    },
    async create(req, res) {
      res.status(201).json(await documents.create(req.user, { ...parse(infoSchema, req.body), ...parse(versionSchema, req.body) }, req.file));
    },
    async addVersion(req, res) {
      res.status(201).json(await documents.addVersion(req.user, idParam(req), parse(versionSchema, req.body), req.file));
    },
    async update(req, res) {
      res.json(await documents.update(req.user, idParam(req), parse(infoSchema, req.body)));
    },
    async setStatus(req, res) {
      res.json(await documents.setStatus(req.user, idParam(req), parse(z.object({ status: z.enum(['ACTIVE', 'INACTIVE']) }), req.body).status));
    },
    async remove(req, res) {
      await documents.remove(req.user, idParam(req));
      res.json({ ok: true });
    },
  });
}

export type DocumentController = ReturnType<typeof createDocumentController>;
