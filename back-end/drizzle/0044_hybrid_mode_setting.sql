-- att.hybrid_online (mặc định bật: Hybrid chấm Online mọi ngày) đã thay bằng att.hybrid_mode (chốt 25/12/2026).
-- Database đã có người Hybrid giữ nguyên cách chấm cũ: bật (hoặc chưa lưu) thành Tự do mọi ngày, tắt thành Theo lịch và đơn.
INSERT INTO "settings" ("key", "value")
SELECT 'att.hybrid_mode',
  CASE WHEN COALESCE((SELECT "value" FROM "settings" WHERE "key" = 'att.hybrid_online'), 'true'::jsonb) = 'true'::jsonb THEN '"FREE"'::jsonb ELSE '"SCHEDULE"'::jsonb END
WHERE EXISTS (SELECT 1 FROM "employees" WHERE "work_mode" = 'HYBRID')
ON CONFLICT ("key") DO NOTHING;
--> statement-breakpoint
DELETE FROM "settings" WHERE "key" = 'att.hybrid_online';
