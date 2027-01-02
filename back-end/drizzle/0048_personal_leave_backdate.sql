-- Nghỉ việc riêng có lương: việc tang không gửi trước được (chủ dự án chốt 02/01/2027). Chỉ sửa bản cài còn giữ hai mức mặc định cũ.
UPDATE "leave_types" SET "backdate_days" = 7, "require_attachment" = false WHERE "code" = 'VR' AND "backdate_days" = 0 AND "require_attachment" = true;
