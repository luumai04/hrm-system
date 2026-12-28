# Thuật ngữ hệ thống Onroll

Bảng thuật ngữ dùng cho giao diện, thông báo, email, file Excel xuất ra và trợ lý AI. Mỗi khái niệm chỉ có một tên. Chốt ngày 28/12/2026.

Khi thêm màn hình hoặc câu thông báo mới, dùng từ ở cột "Dùng". Test `back-end/test/terminology.test.ts` báo lỗi nếu từ cũ xuất hiện lại.

## Chấm công, lịch làm việc

| Dùng | Nghĩa | Không dùng |
|---|---|---|
| Làm thêm giờ (cột số liệu: Làm thêm, Giờ làm thêm) | Thời gian làm ngoài giờ làm việc bình thường | OT |
| Đơn làm thêm giờ | Đơn đăng ký làm thêm giờ | Yêu cầu OT |
| Giờ vào, Giờ ra | Thời điểm chấm công đầu và cuối ca | Check-in, Check-out |
| Công chuẩn | Số công phải làm trong kỳ | Công định mức |
| Số công của ca | Số công được tính khi làm đủ một ca | Định mức công |
| Đơn chấm công | Nhóm đơn: làm thêm giờ, điều chỉnh chấm công, đổi ca, đi muộn, về sớm | Đơn sửa công |
| Mở lại kỳ công | Cho sửa lại kỳ công đã chốt | Mở chốt |
| Vắng không phép | Có ca nhưng không chấm công và không có đơn | Vắng mặt (trạng thái công) |
| Nghỉ hằng tuần | Ngày nghỉ cố định trong tuần | Nghỉ tuần, hàng tuần |
| Mẫu ca trong ngày | Các ca của một ngày làm việc | Mẫu khung giờ |
| Mẫu lịch làm việc | Lịch lặp lại theo tuần hoặc chu kỳ | Lịch mẫu |
| Công bố lịch | Báo lịch làm việc chính thức cho nhân viên | Xuất bản lịch |

## Nhân sự, nghỉ phép

| Dùng | Nghĩa | Không dùng |
|---|---|---|
| Công tác, Đơn công tác | Làm việc tại khách hàng, dự hội nghị, tập huấn | Onsite |
| Loại hình làm việc | Toàn thời gian, bán thời gian | Hình thức làm việc (nghĩa cũ) |
| Hình thức làm việc | Tại văn phòng, từ xa, Hybrid | Chế độ làm việc |
| Xác nhận nghỉ việc | HR hoàn tất thủ tục cho người nghỉ | Cho nghỉ việc |
| Nhân viên dưới quyền | Người do quản lý phụ trách | Team |
| Số nhân sự bình quân | Mẫu số khi tính tỷ lệ nghỉ việc | Quân số bình quân |
| Chờ duyệt, Còn lại | Số ngày phép của đơn đang chờ, số ngày còn dùng được | Tạm giữ, Khả dụng |
| Phép năm trước chuyển sang | Phép chưa dùng được chuyển sang năm nay | Phép năm cũ, Chuyển năm |

## Tuyển dụng

| Dùng | Nghĩa | Không dùng |
|---|---|---|
| Yêu cầu tuyển dụng | Phiếu xin tuyển người, cần được duyệt | Nhu cầu |
| Mời nhận việc | Giai đoạn sau khi đạt phỏng vấn | Đề nghị |
| Thư mời nhận việc | Thư gửi ứng viên | Offer |
| Không trúng tuyển | Hồ sơ công ty không chọn | Loại |
| Ứng viên rút hồ sơ | Ứng viên tự dừng | Rút |
| Phiếu đánh giá phỏng vấn | Phiếu người phỏng vấn chấm và nộp | Phiếu phỏng vấn, Phiếu đánh giá |
| Kết quả sàng lọc | Đạt, Không đạt, Cân nhắc ở bước sàng lọc | Tag kết quả |
| Ngày vào làm | Ngày bắt đầu làm việc | Ngày nhận việc |
| Dẫn chứng | Nội dung trong CV hoặc câu trả lời làm căn cứ chấm | Bằng chứng |

## Từ chung

| Dùng | Không dùng |
|---|---|
| Tệp | File |
| Đường dẫn | Link |
| Biểu mẫu | Form |
| Nhập dữ liệu, Nhập tệp | Import |
| Ngừng sử dụng, Sử dụng lại | Ngừng dùng, Dùng lại |

Giữ nguyên: CV, JD, HR, AI, GPS, Excel, Hybrid, Online.
