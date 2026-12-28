import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { deleteUnlessUsed } from '../../../shared/db.ts';
import { today } from '../../../shared/clock.ts';
import { fail, forbidden, notFound } from '../../../shared/errors.ts';
import { setting } from '../../../shared/settings.ts';
import type { GeoPosition } from '../../att/index.ts';
import { has, actsAsHr } from '../../core/index.ts';
import type { ActiveStatus } from '../../core/models/schema.ts';
import * as repo from '../models/onsite.repo.ts';
import { formatDistance, nearestSite } from '../models/policy.ts';

export function createLocationService() {
  // BR-LVO-12: bán kính 50 đến 1000 m, tên duy nhất. Tọa độ do người dùng xác nhận trên bản đồ (BR-LVO-13).
  async function assertInput(data: repo.LocationInput, id?: number) {
    if (await repo.locationNameTaken(data.name, id)) fail('VALIDATION', 'Tên địa điểm đã tồn tại.');
    if (data.radius < 50 || data.radius > 1000) fail('VALIDATION', 'Bán kính từ 50 đến 1000 m.');
  }

  const assertEditable = (actor: Actor, createdBy: number | null) => {
    if (!actsAsHr(actor) && createdBy !== actor.employeeId) forbidden('Bạn chỉ sửa được địa điểm do mình tạo.');
  };

  // Chỉ HR quyết định nơi nào được chấm công hằng ngày; Manager tạo địa điểm để đi Onsite.
  const withAttendanceFlag = (actor: Actor, data: repo.LocationInput, current = false) => ({ ...data, forAttendance: actsAsHr(actor) ? Boolean(data.forAttendance) : current });

  async function create(actor: Actor, input: repo.LocationInput) {
    const data = withAttendanceFlag(actor, input);
    await assertInput(data);
    const row = await repo.insertLocation(data, actor.employeeId);
    await audit(actor, 'Tạo địa điểm', 'lvo.location', row.id, null, data);
    return row;
  }

  async function update(actor: Actor, id: number, input: repo.LocationInput) {
    const before = (await repo.findLocation(id)) ?? notFound('Địa điểm');
    assertEditable(actor, before.createdBy);
    const data = withAttendanceFlag(actor, input, before.forAttendance);
    await assertInput(data, id);
    await repo.updateLocation(id, data);
    await audit(actor, 'Sửa địa điểm', 'lvo.location', id, before, data);
    return repo.findLocation(id);
  }

  async function setStatus(actor: Actor, id: number, status: ActiveStatus) {
    const before = (await repo.findLocation(id)) ?? notFound('Địa điểm');
    assertEditable(actor, before.createdBy);
    if (status === 'INACTIVE' && (await repo.openOnsiteAtLocation(id, today()))) fail('VALIDATION', 'Còn đơn công tác chưa kết thúc dùng địa điểm này.');
    await repo.updateLocation(id, { status });
    await audit(actor, 'Đổi trạng thái địa điểm', 'lvo.location', id, before.status, status);
    return repo.findLocation(id);
  }

  async function remove(actor: Actor, id: number) {
    const before = (await repo.findLocation(id)) ?? notFound('Địa điểm');
    assertEditable(actor, before.createdBy);
    await deleteUnlessUsed(t('Địa điểm đã có đơn công tác, chỉ ngừng sử dụng được.'), async () => {
      await repo.deleteLocation(id);
      await audit(actor, 'Xóa địa điểm', 'lvo.location', id, before, null);
    });
  }

  // Employee chỉ thấy địa điểm hoạt động (F09.1).
  const list = (actor: Actor, q?: string) => repo.listLocations(q, has(actor, 'lvo.location', 'create') ? undefined : 'ACTIVE');

  // Chấm công hằng ngày: hợp lệ khi đứng trong bán kính của một địa điểm HR đã bật. Dùng lại MSG-LVO-05, 06 của GPS Onsite.
  async function matchSite({ lat, lng, accuracy }: GeoPosition) {
    const sites = await repo.attendanceLocations();
    if (!sites.length) fail('VALIDATION', 'Công ty chưa khai báo địa điểm chấm công. Hãy báo HR.');
    if (accuracy > setting<number>('lvo.gps_accuracy')) fail('MSG-LVO-06', t('Tín hiệu GPS chưa đủ chính xác (±{accuracy} m). Hãy ra khu vực thoáng và thử lại.', { accuracy: Math.round(accuracy) }));
    const { site, distance } = nearestSite(sites, lat, lng);
    if (distance > site.radius) fail('MSG-LVO-05', t('Bạn cách địa điểm {name} {distance}, vượt bán kính cho phép {radius} m.', { name: site.name, distance: formatDistance(distance), radius: site.radius }));
    return { name: site.name, distance: Math.round(distance) };
  }

  // Chấm Online không chặn theo bán kính: đang ở địa điểm công ty thì ghi tên địa điểm, không thì ghi "Online".
  async function placeOf({ lat, lng }: GeoPosition) {
    const sites = await repo.attendanceLocations();
    const nearest = sites.length ? nearestSite(sites, lat, lng) : null;
    return nearest && nearest.distance <= nearest.site.radius ? { name: nearest.site.name, distance: Math.round(nearest.distance) } : { name: 'Online', distance: null };
  }

  return { list, create, update, setStatus, remove, matchSite, placeOf };
}
