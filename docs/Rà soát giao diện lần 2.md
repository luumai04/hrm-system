# Rà soát giao diện Onroll lần 2

Ngày: 30/12/2026, sau khi đã sửa xong 5 giai đoạn trong `Plan sửa giao diện.md`. Trạng thái: **đã sửa xong mục 2, 3, 4 và Ctrl+K (31/12/2026). Không làm khung xem nhanh và các bước AI.**

## 1. Kết luận

- Không cần thiết kế lại. Khung chung, màu, menu, bảng, biểu mẫu đã đồng nhất; ở 1440 và 390px không trang nào tràn ngang, không có lỗi JavaScript.
- **Cần đổi bố cục 5 màn:** Hồ sơ ứng viên, Đơn từ (phần duyệt), Phân ca, Vị trí tuyển dụng, menu Cấu hình.
- **Có 4 lỗi thật**, trong đó lỗi A1 làm sai số công, nên sửa trước mọi việc khác.
- Từ lucianlabs: nên dùng 6 mẫu, chủ yếu để thêm thứ đang thiếu. Component cũ thay thế chỉ có ô chọn tệp và thanh Lưu.

## 2. Lỗi thật, sửa trước

| # | Màn hình | Vấn đề | Cách sửa |
|---|---|---|---|
| A1 | Bảng công, Công của tôi, báo cáo | **Máy chủ tắt cả ngày thì công ngày đó không bao giờ được tính.** Ngày 29/12 cả 126 người có ca nhưng không có kết quả, hiện màu xám "Không có ca" thay vì vắng. Ngày 28/12 còn 126 ca chưa chốt. Nguyên nhân: tác vụ chốt công chỉ tìm ca thiếu kết quả của hôm nay, ca chưa chốt của hôm qua và hôm nay | Quét lại từ đầu kỳ công chưa chốt. Viết test "máy chủ nghỉ 2 ngày" trước. `att/services/processing.service.ts:108` |
| A2 | Bảng công, Công của tôi | Ngày có ca mà chưa tính công dùng chung màu và nhãn với "Không có ca" | Thêm trạng thái "Chưa tính công". `att/models/policy.ts`, `att/shared.tsx` |
| A3 | Thông báo | Một ngày thiếu công báo 2 lần giống hệt nhau (mỗi ca một lần): 126 người nhận 252 thông báo | Gộp theo người và ngày. `processing.service.ts:113` |
| A4 | Hồ sơ ứng viên, Đánh giá AI | Nhãn dài ở cột "Điểm yếu" đè sang cột "Chưa đáp ứng" | Cho nhãn xuống dòng trong cột. `aie/AiEvaluation.tsx` |

## 3. Màn cần đổi bố cục

### B1. Hồ sơ ứng viên (ưu tiên cao nhất)

**Chưa ổn:** trang dài 4.600 đến 5.100px ở máy tính, 7.500px ở điện thoại. Một cột chứa 6 khối: vòng phỏng vấn, câu hỏi, tổng hợp đánh giá, tổng hợp phỏng vấn, thông tin, đánh giá AI. Cột phải trống từ khoảng 500px trở xuống. Điểm AI nằm gần cuối trang khi đã vào Phỏng vấn. Câu hỏi bị ép trong cột hẹp vì mỗi dòng có 3 nút chữ.

**Sửa:**
1. Dải tóm tắt ngay dưới tên: điểm AI, điểm phỏng vấn, giai đoạn, email, điện thoại, nút xem CV.
2. Chia 4 tab: **Đánh giá CV**, **Phỏng vấn** (vòng, câu hỏi, phiếu, tổng hợp), **Thông tin**, **Lịch sử**. Mở sẵn tab theo giai đoạn: Mới và Sàng lọc mở Đánh giá CV, từ Phỏng vấn mở tab Phỏng vấn.
3. Thư mời nhận việc giữ ở cột phải. Đổi vòng, Sửa, Bỏ câu hỏi gom vào ⋯.
4. "Điểm phỏng vấn: –" trong khi đã có 2 phiếu 80 và 77, vì vòng chưa bấm hoàn thành: ghi "Chờ hoàn thành vòng 1".

Chỉ sắp lại các khối có sẵn, không đổi nghiệp vụ. `rec/ApplicationPage.tsx`

### B2. Đơn từ, phần Cần duyệt

**Chưa ổn:** phải mở từng đơn để duyệt; Trưởng phòng có 9 đơn, cả công ty có 33 đơn quá hạn. Mỗi thẻ ghi "Chờ duyệt" và "Chờ bạn duyệt", trùng ý. Trên điện thoại, đơn đầu tiên nằm dưới nửa màn hình vì bộ lọc.

**Sửa:** vẫn duyệt từng đơn (đã chốt, không duyệt nhiều đơn một lúc). Duyệt hoặc từ chối xong thì tự mở đơn kế tiếp. Tab Cần duyệt bỏ nhãn "Chờ duyệt". Điện thoại gom bộ lọc vào một nút Lọc.

### B3. Phân ca

**Chưa ổn:** 126 người gần như cùng một lịch nhưng mỗi ô vẽ 2 khối xanh đen, cả màn hình đặc, không nhìn ra ai khác lịch. Đây là màn nặng mắt nhất.

**Sửa:** vẫn hiện giờ của từng ca (đã chốt, vì có thể có nhiều ca khác nhau). Ca đã công bố đổi từ khối xanh đen sang nền nhạt chữ đậm; ngày sửa riêng giữ nền vàng, bản nháp giữ viền nét đứt để nổi lên. `att/SchedulePage.tsx`

### B4. Vị trí tuyển dụng

**Chưa ổn:** khối "Yêu cầu tuyển dụng" đứng trên cùng kể cả khi trống, đẩy danh sách vị trí xuống. Tên vị trí bị cắt dù thẻ còn chỗ.

**Sửa:** không có yêu cầu chờ thì thu thành một dòng. Tên vị trí được 2 dòng. `rec/JobsPage.tsx`

### B5. Cấu hình

**Chưa ổn:** 28 mục, menu cao hơn màn hình 900px nên nhóm Hệ thống bị khuất. Khung chứa nút Lưu là một thẻ trắng trống, kể cả khi chưa sửa gì. Đổi trang khi chưa lưu thì mất thay đổi, không cảnh báo.

**Sửa:** ô tìm ở đầu menu; menu có thanh cuộn riêng. Thanh Lưu chỉ hiện khi có thay đổi, ghi số mục đã sửa, có nút Bỏ thay đổi; rời trang thì hỏi lại.

## 4. Màn chỉ cần chỉnh nhỏ

| Màn hình | Chưa ổn | Sửa |
|---|---|---|
| Tổng quan (HR, Trưởng phòng, Ban giám đốc) | Biểu đồ chấm công cao gần 500px, lấn át phần còn lại; ngày thiếu công thành cột đỏ kín | Giới hạn cao khoảng 280px |
| Nhân viên | Cây phòng ban ghi Ban Giám đốc 3 người, Sơ đồ tổ chức ghi 129 người. Bộ lọc và nút đổi cách xem chiếm 2 hàng | Cây đếm cả phòng con. Đưa nút đổi cách xem lên cạnh tiêu đề |
| Bảng công | Cũng 2 hàng công cụ | Xuất Excel vào ⋯ |
| Ứng viên, chi tiết vị trí (Kanban) | "Sắp xếp theo điểm AI" chiếm riêng một hàng; tên người bị cắt | Đưa lên hàng lọc; tên được 2 dòng |
| Công của tôi | Dải ngày và lịch tháng ngay dưới cùng một thông tin | Bỏ dải ngày ở máy tính |
| Bảng tin | Mỗi tin 3 dòng, bên phải trống | "Đã đọc" và ⋯ sang phải, còn 2 dòng |
| Hợp đồng | Ba ô số không bấm được, trong khi có bộ lọc trạng thái tương ứng | Bấm ô số thì lọc danh sách |
| Báo cáo | Ba kiểu chọn thời gian. Xuất Excel chỉ thấy ở báo cáo chấm công | Thống nhất cách chọn kỳ. Thêm Xuất Excel ở Nhân sự, Phép |
| Báo cáo phép | Liệt kê từng người, không có tổng theo phòng | Gom theo phòng như báo cáo chấm công |
| Chất lượng AI | Bảng tiêu chí 50 dòng | Hiện 10 dòng, có Xem thêm |
| Nhật ký thao tác | Chỉ có ô tìm, đăng nhập lấn át thao tác khác | Lọc theo ngày và loại thao tác |
| Mô hình AI | "32.5", "HTTP_402: 13", cột địa chỉ lặp lại | Ghi 32,5; đổi mã lỗi thành chữ; bỏ cột địa chỉ |
| Vai trò | "Working Calendar", "Cấu hình CORE" chưa dịch | Lịch làm việc, Tham số hệ thống |
| Mẫu thư ứng viên | 6 mẫu nối nhau, 2.460px | Tab theo loại thư, bên trong chọn ngôn ngữ |
| Tham số tuyển dụng | Ba danh sách dài lẫn với ô số, để hở một khoảng lớn | Tách thẻ Danh mục và thẻ Thời hạn |
| Chú thích màu công | "Nghỉ phép, lễ" và "Không có ca" gần giống nhau ở ô nhỏ | Thêm viền cho ô chú thích |
| Tiêu đề trên điện thoại | Nút ⋯ rơi xuống một hàng riêng (Phân ca, Hồ sơ ứng viên) | Đặt ⋯ cạnh tên |

**Giữ nguyên:** đăng nhập, Chấm công, Quỹ phép, Lịch vắng mặt, Lịch phỏng vấn, Phiếu phỏng vấn, Tài liệu, Hồ sơ nhân viên, Công tác, Làm thêm giờ, các danh mục nhỏ trong Cấu hình.

## 5. Component lucianlabs

Đã mở trang thật và chụp 32 mẫu hợp với phần mềm quản trị. File LICENSE trên GitHub là MIT. Chỉ lấy cách hoạt động, dựng lại bằng component và màu của Onroll; bản gốc bo góc lớn, màu tím đen, không khớp `DESIGN.md`.

| Mẫu | Dùng ở | So với hiện tại |
|---|---|---|
| [250 Thanh thay đổi chưa lưu](https://lucianlabs.dev/en/uxui-prompt/#250) | Cấu hình, Vai trò, Loại đơn, Thiết lập vị trí | **Thay** `SaveBar` |
| [032 Kéo thả tệp](https://lucianlabs.dev/en/uxui-prompt/#032), [075 Tiến độ tải lên](https://lucianlabs.dev/en/uxui-prompt/#075) | Thêm ứng viên, Nhập Excel, hợp đồng, tài liệu | **Thay** `FileInput`: ô hiện tại nhận kéo thả nhưng không ai nhìn ra |
| [046 Bảng lệnh Ctrl+K](https://lucianlabs.dev/en/uxui-prompt/#046) | Thanh trên cùng: tìm trang, nhân viên, ứng viên | Thêm mới, đã có sẵn `CommandDialog` |
| [273 Chi tiết ở khung bên](https://lucianlabs.dev/en/uxui-prompt/#273) | Danh sách Ứng viên: xem nhanh, chuyển người trước, sau | Thêm mới |
| [454 Các bước AI đang làm](https://lucianlabs.dev/en/uxui-prompt/#454) | Đọc CV, chấm CV | Thêm mới; chỉ làm khi máy chủ báo được bước thật, không giả tiến độ |

**Không dùng:** 178 thanh chọn nhiều (không duyệt nhiều đơn một lúc), 224 nguồn trả lời AI (Trợ lý đã liệt kê nguồn), 184 ma trận quyền (bản hiện tại đủ hơn), 074 chuông thông báo, 415 đường dẫn, 417 menu thu gọn, 430 ô chọn người (đã có), 440 màn trống có hình, 043 phân trang co giãn, 099 vòng hoạt động (trang trí).

## 6. Thứ tự đề xuất

1. **Lỗi thật:** A1 đến A4. Đã sửa ngày 30/12/2026.
2. **Màn dùng nhiều nhất:** B1 Hồ sơ ứng viên, B2 Đơn từ.
3. **Component chung:** thanh chưa lưu (B5), ô kéo thả tệp.
4. **Còn lại:** B3, B4, rồi mục 4.
5. **Nếu còn thời gian:** Ctrl+K, khung xem nhanh, các bước AI.

Bước 1 đến 3 nên xong trước khi chụp lại ảnh cho báo cáo đồ án.

## 7. Đã chốt (30/12/2026)

| # | Câu hỏi | Quyết định |
|---|---|---|
| 1 | Hồ sơ ứng viên chia 4 tab như B1? | Đồng ý |
| 2 | Cho duyệt nhiều đơn một lúc? | Không |
| 3 | Phân ca hiện mã ca thay cho giờ? | Không. Phải hiện giờ vì có thể có nhiều ca khác nhau |

## 8. Phạm vi đã kiểm

- 92 lượt trang theo vai trò ở 1440px, 22 ở 390px, 22 hộp thoại và cách xem. Chạy trên bản sao database.
- Chưa kiểm: cỡ 1024px, bản tiếng Anh, kết quả sau khi bấm lưu, câu trả lời thật của Trợ lý AI (bản sao tắt AI), trang thư mời nhận việc còn hiệu lực.
- Ảnh ở `back-end/data/ui-audit/lan-2/` (git bỏ qua): `shots`, `states`, `lucianlabs`.
