# Plan thêm tiếng Anh cho Onroll

Tiếng Việt là ngôn ngữ chính, tiếng Anh là ngôn ngữ thêm. Trạng thái ngày 29/12/2026: **chờ chủ dự án duyệt, chưa code.**

## Đã chốt

- Chỉ thêm tiếng Anh, tiếng Việt vẫn là chính (28/12/2026).
- Thuật ngữ tiếng Việt đã chuẩn hóa ở commit `843d1cc`, bảng ở `docs/Thuật ngữ hệ thống.md`.

## Nguyên tắc (đề xuất)

- Mặc định tiếng Việt cho mọi tài khoản và trang đăng nhập. Ai cần tiếng Anh thì tự đổi.
- Câu tiếng Việt nằm nguyên trong code và làm khóa: `t('Chờ duyệt')`. Tiếng Anh là bộ từ điển đi kèm. Từ trùng chữ khác nghĩa thì kèm ngữ cảnh.
- Thiếu bản dịch thì hiện tiếng Việt, test báo lỗi.

## Hiện trạng code

- Khoảng 5.400 đoạn chữ tiếng Việt viết thẳng trong code: `front-end/src` 3.100, `back-end/src` 2.300 (gồm cả `seed-demo.ts` và lời nhắc AI, không phải dịch hết).
- Chưa có thư viện đa ngôn ngữ. Bảng `users` chưa có cột ngôn ngữ.
- Lỗi: `fail(mã, câu tiếng Việt)` trong `back-end/src/shared/errors.ts`, khoảng 340 chỗ, nhiều chỗ chung mã `VALIDATION` nên không dịch theo mã được.
- Thông báo và email: `back-end/src/shared/notifier.ts` nhận sẵn câu chữ và lưu vào database; một thông báo có thể gửi cho nhiều người khác ngôn ngữ.
- Nhãn, menu khai báo ở cấp module (`front-end/src/lib/labels.ts`, `components/shell/nav.ts`), tính một lần khi nạp trang.
- Dùng chung hai phía: `back-end/src/shared/request-bases.ts`, `back-end/src/shared/form`.

## Các bước

| Bước | Việc làm | Xong khi |
|---|---|---|
| 1. Nền tảng | Hàm dịch nhỏ tự viết, dùng chung hai phía, có số ít, số nhiều; cột ngôn ngữ ở tài khoản; nút Tiếng Việt / English ở menu người dùng và trang đăng nhập; đổi xong thì tải lại trang | Đăng nhập và menu chạy đủ hai ngôn ngữ |
| 2. Thuật ngữ Anh | Thêm cột tiếng Anh vào bảng thuật ngữ (Làm thêm giờ: Overtime, Công tác: Business trip...) | Chủ dự án duyệt, rồi mới dịch hàng loạt |
| 3. Giao diện | Nhân sự, Chấm công, Phép và đơn từ, Tuyển dụng, Báo cáo | Mỗi phần một commit, không vỡ bố cục ở 1440px và 390px |
| 4. Back-end | Lỗi theo ngôn ngữ người gọi; thông báo, email theo người nhận; Excel theo người xuất | Người gửi tiếng Việt, người nhận tiếng Anh vẫn đúng |
| 5. Trợ lý AI | Trả lời theo ngôn ngữ tài khoản | Thử với Gemini thật |
| 6. Kiểm tra cuối | Test quét chữ chưa có bản tiếng Anh; e2e các luồng chính bằng tiếng Anh | Toàn bộ test cũ và mới đạt |

Dừng được sau bất kỳ bước nào từ bước 3, phần chưa dịch vẫn hiện tiếng Việt.

## Giữ nguyên tiếng Việt (đề xuất)

- Dữ liệu người dùng nhập: phòng ban, chức danh, lý do, JD, văn bản công ty.
- Loại đơn HR tự tạo hoặc đã đổi tên. Loại có sẵn của hệ thống có tên tiếng Anh.
- Nhật ký thao tác, thông báo cũ.
- Lời nhắc và nhận xét của AI chấm CV, để không lệch điểm.
- Ngày vẫn là 31/12/2026, tiền vẫn là đồng.

## Còn chờ chốt

- Thư gửi ứng viên (mời phỏng vấn, mời nhận việc, từ chối). Đề xuất: mặc định tiếng Việt, HR chọn tiếng Anh cho từng thư, có bộ mẫu thư tiếng Anh trong Cấu hình. Gọn hơn: chỉ tiếng Việt.
