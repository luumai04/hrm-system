-- Hạn chế trạng thái (chốt 22/12/2026): nhu cầu đã xác nhận không còn trạng thái phụ, chỉ là Chờ duyệt.
UPDATE "rec_requests" SET "sub_status" = NULL WHERE "sub_status" = 'APPROVAL';
