import assert from 'node:assert/strict';
import { test } from 'node:test';
import { availableBalance, firstGrantMonth, fullYearGrant, GRANT_STRATEGIES, formatDistance, haversine, nearestSite, proratedTotal, sessionsClash } from '../src/modules/lvo/models/policy.ts';

test('BR-LVO-02: phép cả năm cộng thâm niên +1 ngày mỗi đủ 5 năm tính tại 01/01', () => {
  assert.equal(fullYearGrant('2022-03-01', 2026, 12, 1, 5), 12);
  assert.equal(fullYearGrant('2021-01-01', 2026, 12, 1, 5), 13);
  assert.equal(fullYearGrant('2021-01-02', 2026, 12, 1, 5), 12);
  assert.equal(fullYearGrant('2011-01-01', 2026, 12, 1, 5), 15);
});

test('BR-LVO-02: cộng dồn tháng làm tròn 0,5, phần lẻ dồn vào tháng 12', () => {
  const monthly = GRANT_STRATEGIES.MONTHLY;
  assert.equal(monthly(12, 1, 1), 1);
  assert.equal(monthly(12, 1, 6), 6);
  assert.equal(monthly(13, 1, 11), 11);
  assert.equal(monthly(13, 1, 12), 13);
  assert.equal(GRANT_STRATEGIES.YEARLY(12, 1, 1), 12);
});

test('Vào giữa năm tính theo tỷ lệ, trước ngày 15 tính đủ tháng', () => {
  assert.equal(firstGrantMonth('2026-07-10', 2026), 7);
  assert.equal(firstGrantMonth('2026-07-20', 2026), 8);
  assert.equal(firstGrantMonth('2025-07-20', 2026), 1);
  assert.equal(proratedTotal(12, 7), 6);
  assert.equal(GRANT_STRATEGIES.MONTHLY(6, 7, 6), 0);
  assert.equal(GRANT_STRATEGIES.MONTHLY(6, 7, 9), 3);
});

test('BR-LVO-04: còn lại tính cả phép năm trước chuyển sang còn hạn, trừ chờ duyệt', () => {
  const b = { granted: 6, carry: 3, carryUsed: 1, carryExpired: 0, carryExpiry: '2026-06-30', adjusted: 1, used: 2 };
  assert.equal(availableBalance(b, 1, '2026-06-01'), 6);
  assert.equal(availableBalance(b, 1, '2026-07-01'), 4);
});

test('BR-LVO-14: Haversine khoảng 111 km cho 1 độ vĩ, khoảng cách ngắn đúng cỡ mét', () => {
  assert.ok(Math.abs(haversine(21, 105.8, 22, 105.8) - 111195) < 10);
  assert.ok(Math.abs(haversine(21.0285, 105.8542, 21.0294, 105.8542) - 100) < 1);
});

test('Chấm công hằng ngày: lấy địa điểm phủ được vị trí, ngoài mọi bán kính trả địa điểm gần nhất', () => {
  const small = { name: 'Nhỏ', lat: 21.0285, lng: 105.8542, radius: 50 };
  const wide = { name: 'Rộng', lat: 21.0294, lng: 105.8542, radius: 200 };
  assert.equal(nearestSite([wide, small], 21.0285, 105.8542).site.name, 'Nhỏ');
  const coveredByFarther = nearestSite([small, wide], 21.028, 105.8542);
  assert.equal(coveredByFarther.site.name, 'Rộng');
  assert.ok(coveredByFarther.distance <= wide.radius);
  const outside = nearestSite([small, wide], 21.05, 105.8542);
  assert.equal(outside.site.name, 'Rộng');
  assert.ok(outside.distance > wide.radius);
});

test('Trùng buổi: cả ngày trùng mọi buổi, sáng không trùng chiều', () => {
  assert.equal(sessionsClash('ALL', 'PM'), true);
  assert.equal(sessionsClash('AM', 'AM'), true);
  assert.equal(sessionsClash('AM', 'PM'), false);
});

test('Khoảng cách trong thông báo: dưới 1.000 m ghi mét, từ 1.000 m ghi km một chữ số thập phân', () => {
  assert.equal(formatDistance(222.4), '222 m');
  assert.equal(formatDistance(999.4), '999 m');
  assert.equal(formatDistance(999.6), '1,0 km');
  assert.equal(formatDistance(1144355), '1144,4 km');
});
