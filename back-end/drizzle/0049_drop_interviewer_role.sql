-- Bỏ vai trò Interviewer (chủ dự án chốt 02/01/2027): người phỏng vấn là nhân viên được phân vào vòng, quyền nằm ở vai trò Employee.
INSERT INTO "user_roles" ("user_id", "role_id")
SELECT ur."user_id", e."id" FROM "user_roles" ur JOIN "roles" i ON i."id" = ur."role_id" AND i."code" = 'INTERVIEWER' CROSS JOIN "roles" e WHERE e."code" = 'EMPLOYEE'
ON CONFLICT DO NOTHING;--> statement-breakpoint
DELETE FROM "user_roles" WHERE "role_id" IN (SELECT "id" FROM "roles" WHERE "code" = 'INTERVIEWER');--> statement-breakpoint
DELETE FROM "roles" WHERE "code" = 'INTERVIEWER';
