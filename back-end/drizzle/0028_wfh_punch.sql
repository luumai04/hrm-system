-- Đơn Làm việc từ xa đã có: được chấm Online và phải chấm mới có công. Đơn đã gửi trước đó giữ cách tính cũ (leave_requests.require_punch = false).
UPDATE "leave_types" SET "remote_work" = true, "require_punch" = true WHERE "code" = 'WFH' AND "counts_as_work";
