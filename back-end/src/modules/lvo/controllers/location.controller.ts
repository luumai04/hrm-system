import { z } from 'zod';
import type { Geocoder } from '../../../shared/adapters/geocoder.ts';
import { controller, idParam, parse, queryOf } from '../../../shared/http.ts';
import type { createLocationService } from '../services/location.service.ts';

const locationSchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên địa điểm.').max(200),
  address: z.string().trim().min(1, 'Vui lòng nhập địa chỉ.').max(500),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radius: z.coerce.number().int(),
  forAttendance: z.boolean().default(false),
});
const statusSchema = z.object({ status: z.enum(['ACTIVE', 'INACTIVE']) });

interface Deps {
  locations: ReturnType<typeof createLocationService>;
  geocoder: Geocoder;
}

// Địa điểm làm việc (chấm công hằng ngày, Onsite) và tìm tọa độ theo địa chỉ.
export function createLocationController({ locations, geocoder }: Deps) {
  return controller({
    async list(req, res) {
      res.json(await locations.list(req.user, queryOf(req).q));
    },
    async create(req, res) {
      res.status(201).json(await locations.create(req.user, parse(locationSchema, req.body)));
    },
    async update(req, res) {
      res.json(await locations.update(req.user, idParam(req), parse(locationSchema, req.body)));
    },
    async setStatus(req, res) {
      res.json(await locations.setStatus(req.user, idParam(req), parse(statusSchema, req.body).status));
    },
    async remove(req, res) {
      await locations.remove(req.user, idParam(req));
      res.status(204).end();
    },
    async geocode(req, res) {
      res.json(await geocoder.search(queryOf(req).q ?? ''));
    },
  });
}

export type LocationController = ReturnType<typeof createLocationController>;
