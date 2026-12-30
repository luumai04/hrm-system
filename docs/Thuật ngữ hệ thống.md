# Thuật ngữ hệ thống Onroll

Bảng thuật ngữ dùng cho giao diện, thông báo, email, file Excel xuất ra và trợ lý AI. Mỗi khái niệm chỉ có một tên. Cột tiếng Việt chốt ngày 28/12/2026; cột tiếng Anh chủ dự án tạm đồng ý ngày 29/12/2026.

Khi thêm màn hình hoặc câu thông báo mới, dùng từ ở cột "Dùng". Test `back-end/test/terminology.test.ts` báo lỗi nếu từ cũ xuất hiện lại.

## Chấm công, lịch làm việc

| Dùng | Tiếng Anh | Nghĩa | Không dùng |
|---|---|---|---|
| Làm thêm giờ (cột số liệu: Làm thêm, Giờ làm thêm) | Overtime (cột số liệu: Overtime, Overtime hours) | Thời gian làm ngoài giờ làm việc bình thường | OT |
| Đơn làm thêm giờ | Overtime request | Đơn đăng ký làm thêm giờ | Yêu cầu OT |
| Giờ vào, Giờ ra | Clock-in, Clock-out | Thời điểm chấm công đầu và cuối ca | Check-in, Check-out |
| Công chuẩn | Standard workdays | Số công phải làm trong kỳ | Công định mức |
| Số công của ca | Shift workday value | Số công được tính khi làm đủ một ca | Định mức công |
| Đơn chấm công | Attendance requests | Nhóm đơn: làm thêm giờ, điều chỉnh chấm công, đổi ca, đi muộn, về sớm | Đơn sửa công |
| Mở lại kỳ công | Reopen the timesheet period | Cho sửa lại kỳ công đã chốt | Mở chốt |
| Vắng không phép | Unexcused absence | Có ca nhưng không chấm công và không có đơn | Vắng mặt (trạng thái công) |
| Nghỉ hằng tuần | Weekly day off | Ngày nghỉ cố định trong tuần | Nghỉ tuần, hàng tuần |
| Mẫu ca trong ngày | Daily shift template | Các ca của một ngày làm việc | Mẫu khung giờ |
| Mẫu lịch làm việc | Work schedule template | Lịch lặp lại theo tuần hoặc chu kỳ | Lịch mẫu |
| Ngày lễ, ngày làm bù | Holidays, make-up workdays | Trang cấu hình ngày lễ, nghỉ đặc biệt và ngày làm bù trong năm | Lịch làm việc (tên trang) |
| Công bố lịch | Publish the schedule | Báo lịch làm việc chính thức cho nhân viên | Xuất bản lịch |

## Nhân sự, nghỉ phép

| Dùng | Tiếng Anh | Nghĩa | Không dùng |
|---|---|---|---|
| Công tác, Đơn công tác | Business trip, Business trip request | Làm việc tại khách hàng, dự hội nghị, tập huấn | Onsite |
| Loại hình làm việc | Employment type | Toàn thời gian, bán thời gian | Hình thức làm việc (nghĩa cũ) |
| Hình thức làm việc | Work arrangement | Tại văn phòng, từ xa, Hybrid | Chế độ làm việc |
| Xác nhận nghỉ việc | Confirm resignation | HR hoàn tất thủ tục cho người nghỉ | Cho nghỉ việc |
| Nhân viên dưới quyền | Direct reports | Người do quản lý phụ trách | Team |
| Số nhân sự bình quân | Average headcount | Mẫu số khi tính tỷ lệ nghỉ việc | Quân số bình quân |
| Chờ duyệt, Còn lại | Pending, Remaining | Số ngày phép của đơn đang chờ, số ngày còn dùng được | Tạm giữ, Khả dụng |
| Phép năm trước chuyển sang | Leave carried over | Phép chưa dùng được chuyển sang năm nay | Phép năm cũ, Chuyển năm |

## Tuyển dụng

| Dùng | Tiếng Anh | Nghĩa | Không dùng |
|---|---|---|---|
| Yêu cầu tuyển dụng | Hiring request | Phiếu xin tuyển người, cần được duyệt | Nhu cầu |
| Mời nhận việc | Offer | Giai đoạn sau khi đạt phỏng vấn | Đề nghị |
| Thư mời nhận việc | Offer letter | Thư gửi ứng viên | Offer |
| Không trúng tuyển | Not selected | Hồ sơ công ty không chọn | Loại |
| Ứng viên rút hồ sơ | Withdrawn by candidate | Ứng viên tự dừng | Rút |
| Phiếu đánh giá phỏng vấn | Interview scorecard | Phiếu người phỏng vấn chấm và nộp | Phiếu phỏng vấn, Phiếu đánh giá |
| Kết quả sàng lọc | Screening result | Đạt, Không đạt, Cân nhắc ở bước sàng lọc | Tag kết quả |
| Ngày vào làm | Start date | Ngày bắt đầu làm việc | Ngày nhận việc |
| Dẫn chứng | Evidence | Nội dung trong CV hoặc câu trả lời làm căn cứ chấm | Bằng chứng |

## Từ chung

| Dùng | Tiếng Anh | Không dùng |
|---|---|---|
| Tệp | File | File |
| Đường dẫn | Link | Link |
| Biểu mẫu | Form | Form |
| Nhập dữ liệu, Nhập tệp | Import data, Import file | Import |
| Ngừng sử dụng, Sử dụng lại | Deactivate, Reactivate | Ngừng dùng, Dùng lại |

## Tiếng Anh: từ dễ nhầm

| Tiếng Việt | Tiếng Anh | Lưu ý |
|---|---|---|
| Công tác | Business trip | Không dùng Onsite. Business trip là cả chuyến đi: gặp khách hàng, hội nghị, tập huấn |
| Làm việc tại khách hàng | Onsite at client | Chỉ là một loại trong Công tác, nơi duy nhất dùng chữ Onsite |
| Tại văn phòng | At the office | Không dùng Onsite |
| Đơn, Đơn từ | Request, Requests | Không dùng Application, để khỏi nhầm với hồ sơ ứng tuyển |
| Hồ sơ ứng tuyển | Application | |
| Vị trí (tuyển dụng) | Job | Chức danh là Job title |
| Vị trí (GPS) | Location | |
| Công | Workday | Đơn vị tính công, có thể lẻ: 0.5 workday |
| Bảng công, Kỳ công | Timesheet, Timesheet period | |
| Lượt chấm | Punch | |
| Phép, Quỹ phép | Leave, Leave balance | |
| Ngưỡng nhân sự | Staffing limit | |
| Giai đoạn (tuyển dụng) | Stage | |

Câu tiếng Anh viết hoa chữ đầu câu, không viết hoa từng từ. Bản dịch nằm ở `back-end/src/shared/i18n/en`.

Giữ nguyên: CV, JD, HR, AI, GPS, Excel, Hybrid, Online.
