import { z } from 'zod';
import { controller, id, optionalText, parse, queryOf } from '../../../shared/http.ts';
import { personalSchema } from '../models/employee.validation.ts';
import type { ProfileRequestService } from '../services/profile-request.service.ts';

const listSchema = z.object({ employeeId: id.optional(), status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']).optional() });
const noteSchema = z.object({ note: optionalText(500) });

// CORE-05: nhân viên đề nghị cập nhật thông tin cá nhân; duyệt ở approval.controller.ts theo quy trình duyệt.
export function createProfileRequestController({ requests }: { requests: ProfileRequestService }) {
  return controller({
    async list(req, res) {
      res.json(await requests.list(req.user, parse(listSchema, queryOf(req))));
    },
    // Gửi dạng multipart để kèm file minh chứng.
    async create(req, res) {
      const { note } = parse(noteSchema, req.body);
      res.status(201).json(await requests.create(req.user, parse(personalSchema, req.body), note, (req.files as Express.Multer.File[]) ?? []));
    },
  });
}

export type ProfileRequestController = ReturnType<typeof createProfileRequestController>;
