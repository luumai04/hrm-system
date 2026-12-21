import { z } from 'zod';
import { controller, dateStr, id, idParam, parse, queryOf, sendExcel } from '../../../shared/http.ts';
import type { RequestStatus } from '../../core/index.ts';
import type { OnsiteService } from '../services/onsite.service.ts';

const onsiteFields = z.object({
  kind: z.enum(['CUSTOMER', 'CONFERENCE', 'TRAINING']),
  title: z.string().trim().min(1, 'Vui lòng nhập tiêu đề.').max(200),
  locationId: id,
  fromDate: dateStr,
  toDate: dateStr,
  purpose: z.string().trim().min(1, 'Vui lòng nhập mục đích.').max(1000),
});
// Tạo yêu cầu: câu trả lời theo phiên bản form của loại đơn, service kiểm tra theo form.
const onsiteSchema = z.object({ requestTypeId: id, answers: z.record(z.string(), z.unknown()) });
const memberSchema = z.object({ employeeId: id, add: z.boolean() });

const gpsSchema = z.object({
  onsiteId: id,
  type: z.enum(['IN', 'OUT']),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  accuracy: z.coerce.number().min(0),
});

// Onsite: yêu cầu, thành viên, theo dõi, chấm GPS tại địa điểm. Duyệt nằm ở approval.controller.ts.
export function createOnsiteController({ onsite }: { onsite: OnsiteService }) {
  return controller({
    async list(req, res) {
      res.json(await onsite.list(req.user, queryOf(req).status as RequestStatus | undefined));
    },
    async create(req, res) {
      res.status(201).json(await onsite.create(req.user, parse(onsiteSchema, req.body)));
    },
    async update(req, res) {
      res.json(await onsite.update(req.user, idParam(req), parse(onsiteFields, req.body)));
    },
    async changeMember(req, res) {
      const body = parse(memberSchema, req.body);
      await onsite.changeMember(req.user, idParam(req), body.employeeId, body.add);
      res.json({ ok: true });
    },
    async tracking(req, res) {
      res.json(await onsite.tracking(req.user, idParam(req)));
    },
    async exportTracking(req, res) {
      sendExcel(res, 'theo-doi-onsite.xlsx', await onsite.exportTracking(req.user, idParam(req)));
    },

    async gpsToday(req, res) {
      res.json(await onsite.myToday(req.user));
    },
    async gpsCheck(req, res) {
      res.json(await onsite.gpsCheck(req.user, parse(gpsSchema, req.body)));
    },
    async evidence(req, res) {
      res.json(await onsite.evidence(req.user, Number(queryOf(req).onsiteId) || undefined));
    },
  });
}

export type OnsiteController = ReturnType<typeof createOnsiteController>;
