# Plan sửa giao diện Onroll

Ngày rà soát: 30/12/2026. Trạng thái: cả 5 giai đoạn đã sửa ngày 30/12/2026.

## 1. Kết luận

Khung chung đã ổn: menu, màu, thẻ, tiêu đề trang đồng nhất, không màn nào sập hay báo lỗi JavaScript. Không cần thiết kế lại. Cần sửa ba nhóm:

1. **Lỗi thật**: một số liệu sai, nút bị khuất, hai trang tràn ngang trên điện thoại.
2. **Bảng**: nhiều bảng mất cột quan trọng ở màn 1440px, nhiều bảng dài không phân trang.
3. **Thiếu nhất quán**: vị trí nút Lưu, kiểu nút trên từng dòng, cách ghi số và ngày.

Đề xuất làm giai đoạn 1 đến 3 trước bảo vệ (23/01/2027). Giai đoạn 4 và 5 làm nếu còn thời gian.

## 2. Đã kiểm tra thế nào

- 209 lượt chụp trang bằng 5 vai trò (HR, Admin, Trưởng phòng, Nhân viên, Ban giám đốc) và trang không cần đăng nhập, ở 3 cỡ màn 1440, 1024, 390px.
- Khoảng 55 trạng thái mở thêm: tab, hộp thoại, cách xem. Không bấm nút lưu nào.
- Chạy trên bản sao database, dữ liệu thật không bị đụng tới. Đối chiếu nguyên nhân trong code.

**Chưa kiểm được:**

- Nội dung trả lời của Trợ lý AI, vì bản sao tắt AI.
- Trang trả lời thư mời nhận việc khi đường dẫn còn hiệu lực, mới xem trường hợp đường dẫn sai.
- Kết quả sau khi bấm lưu ở các biểu mẫu.
- Một phần ảnh cỡ 390 và 1024px chỉ kiểm bằng số đo (tràn ngang, cỡ nút), không xem từng ảnh bằng mắt.

## 3. Những điểm giữ nguyên

- Menu xanh đậm, trang Tổng quan hai cột, menu trái của Cấu hình.
- Đơn từ dạng danh sách và chi tiết cạnh nhau, trang Hợp đồng, phiếu phỏng vấn, trang đăng nhập.
- Các trang danh mục dùng nút ⋯, cấu trúc trang Báo cáo.
- Bảng công: ghim cột tên, tự cuộn tới hôm nay, có chú giải màu. Dùng làm mẫu cho Phân ca.

## 4. Kế hoạch sửa

### Giai đoạn 1. Sửa lỗi thật (đã sửa)

| # | Màn hình | Vấn đề | Cách sửa | Chỗ sửa |
|---|---|---|---|---|
| 1.1 | Cấu hình > Chức danh | "Số nhân viên" hiện 2 ở mọi chức danh. Đúng ra Lập trình viên 48, Chuyên viên kinh doanh 23, Kiểm thử viên 18 | Câu đếm so nhầm với mã nhân viên. Viết test tái hiện trước, rồi ghi rõ bảng `positions` trong câu đếm | `back-end/src/modules/core/models/org.repo.ts:95` |
| 1.2 | Tài khoản | Ở 1440px, các nút Vai trò, Đặt lại mật khẩu, Khóa nằm ngoài mép phải | Gom vào nút ⋯ | `core/AccountsPage.tsx:59` |
| 1.3 | Vị trí tuyển dụng (390px) | Trang rộng 465px, thẻ vị trí bị cắt | Cho lưới co lại theo màn hình | `rec/JobsPage.tsx:184` |
| 1.4 | Tham số chấm công (390px) | Trang rộng 491px do ô chọn có chữ dài | Cho ô chọn co lại, chữ dài thì rút gọn | `components/data/form.tsx`, `components/ui/select.tsx` |
| 1.5 | Công của tôi, Ứng viên, Ca | Số ghi "16.42", "85.4", nơi khác ghi "17,42" | Dùng `fmtNumber` có sẵn ở mọi số lẻ | `att/MyAttendancePage.tsx:83-88`, `rec/PipelineBoard.tsx`, `rec/CandidatesPage.tsx:61-62`, `rec/application/Evaluations.tsx:77,87`, trang Ca |
| 1.6 | Báo cáo nhân sự (390px) | "3người" dính chữ | Thêm khoảng cách | Trang báo cáo nhân sự |
| 1.7 | Tab ở mọi trang | Bấm vào thì tab hiện khung viền hai bên | Kiểm `ring` khi focus trong `TabsTrigger`, chỉ giữ gạch chân khi bấm chuột, vẫn hiện focus khi dùng bàn phím | `components/ui/tabs.tsx` |
| 1.8 | Phiếu phỏng vấn | Không có quyền thì chỉ hiện một dòng chữ đỏ | Dùng khung báo lỗi chung | `rec/ScorecardPage.tsx:146` |

Đã kiểm các câu đếm tương tự ở tuyển dụng, công tác, đổi ca và tài khoản: không mắc lỗi 1.1.

**Xong khi:** test 1.1 xanh; số nhân viên khớp dữ liệu; mọi trang ở 390px không tràn ngang.

### Giai đoạn 2. Bảng (đã sửa)

**2.1. Cột quan trọng phải thấy được ở 1440px**

| Bảng | Đang bị khuất | Cách sửa |
|---|---|---|
| Nhân viên | Trạng thái (bảng cần 945px, chỉ có 838px) | Bỏ bớt hoặc gộp cột phụ, cho thu gọn cây phòng ban |
| Công tác | Trạng thái và nút | Gộp ngày đi và về một cột, nút vào ⋯ |
| Ứng viên (danh sách) | Các cột bên phải (1434/1102px) | Gộp email và điện thoại dưới tên, ẩn cột phụ |
| Nhật ký trợ lý | Các cột cuối | Cho xuống dòng, bỏ mã kỹ thuật |
| Ma trận quyền của vai trò | Cột Phạm vi | Thu hẹp cột tích |
| Bảng tổng hợp ứng viên | 3150px, cuộn ngang thì mất tên | Ghim cột tên |
| Tổng hợp đánh giá ở hồ sơ ứng viên | Nhận xét dài nằm trên một dòng | Cho xuống dòng |

Ở 1024px, Tài liệu, Quỹ phép, Hợp đồng, Ca, Loại đơn, Lịch làm việc, Địa điểm cũng bị cắt. Sửa chung trong `components/data/table.tsx`: bảng còn phần bị che thì hiện bóng mờ ở mép, cột nút luôn ghim bên phải.

**2.2. Phân trang**

| Bảng | Chiều cao trang ở 1440px | Việc làm |
|---|---|---|
| Lượt chấm | 22.400px | Phân trang ở máy chủ (trước đây chỉ lấy 500 lượt mới nhất, tháng 12 có 8.565 lượt), thêm lọc ngày và phòng ban |
| Phân ca | 7.800px | Khung cuộn riêng như Bảng công (làm ở 4.1) |
| Hợp đồng | 7.000px | Phân trang |
| Quỹ phép | 6.100px | Phân trang, thêm lọc phòng ban |

Dùng lại `Pager` đang có ở Nhân viên. Tiêu đề cột "Phép năm trước chuyển sang" ở Quỹ phép xuống 5 dòng, rút thành "Phép chuyển sang".

**2.3. Bảng trên điện thoại**

Dưới 640px, bảng bỏ tiêu đề cột nên chỉ còn dãy số không hiểu được, ví dụ "13 0 2 0 0 15". Sửa `DataTable`: mỗi giá trị đi kèm tên cột, nút ⋯ nằm góc phải trên. Sửa một chỗ, mọi bảng được lợi.

**2.4. Chữ kỹ thuật trong bảng**

- Nhật ký thao tác: "user #8", "rec.pipeline #50" đổi thành tên loại và tên đối tượng. Tên cụ thể có ở nhân viên, tài khoản, phòng ban, chức danh, vai trò, hợp đồng; đối tượng của tuyển dụng, đơn từ hiện số, ví dụ "Hồ sơ ứng viên số 50".
- Nhật ký trợ lý: mã công cụ và mã quyền đổi thành tên tiếng Việt.
- Mô hình AI: địa chỉ giống nhau lặp ở mọi dòng, rút gọn một dòng.

**Xong khi:** ở 1440px mọi bảng thấy cột trạng thái và nút mà không phải cuộn, trừ ma trận theo ngày và bảng tổng hợp; không trang danh sách nào dài quá khoảng 3 màn hình.

### Giai đoạn 3. Nút, biểu mẫu, câu chữ (đã sửa)

| # | Quy tắc thống nhất | Áp dụng cho |
|---|---|---|
| 3.1 | Dòng có từ 2 thao tác trở lên thì dùng ⋯ | Tài liệu (5 nút chữ mỗi dòng), Bảng tin, Quỹ phép, Công tác |
| 3.2 | Nút Lưu ở góc phải dưới; trang dài thì ghim cuối màn hình, mỗi trang một nút | Tham số chấm công (2 nút Lưu), Tham số tuyển dụng (3 nút, trang dài 2.800px), Vai trò, Loại đơn, Cách xếp lịch, Thiết lập vị trí |
| 3.3 | Chân hộp thoại luôn nhìn thấy, chỉ phần giữa cuộn; nút trên điện thoại cách nhau 8px | `FormDialog`: Thêm nhân viên, Sửa hồ sơ, Mở vị trí, Đăng tin |
| 3.4 | Nút chính của trang ở góc phải tiêu đề, có icon + khi tạo mới, cùng cỡ | Công tác, Quỹ phép của tôi, hồ sơ nhân viên, vị trí, hồ sơ ứng viên |
| 3.5 | Nút xác nhận việc khó hoàn tác thì màu đỏ | Nghỉ việc, Không trúng tuyển. Chốt kỳ giữ màu xanh vì mở lại được, nhưng hộp xác nhận nêu rõ hậu quả |
| 3.6 | Tiêu đề trang tối đa 2 nút, còn lại vào ⋯ | Nhân viên (4 nút, thành 4 dòng trên điện thoại) |
| 3.7 | Thứ bấm được phải trông như nút, nhãn thì không | "Đã đọc 0/129", "Sắp xếp theo điểm AI", nhãn "Đơn gốc" đang giống nút chính |
| 3.8 | Trên điện thoại, vùng bấm cao ít nhất 44px | Nút, nút đổi cách xem (đang 28px), ô tích. Sửa ở component chung |
| 3.9 | Ngày luôn hiện dd/mm/yyyy, giờ 24h, nút chọn tệp bằng tiếng Việt | Ô ngày, giờ, tệp đang theo ngôn ngữ trình duyệt: trình duyệt tiếng Anh hiện mm/dd/yyyy và "Choose File". Làm ô dùng chung trong `components/data/form.tsx`, thay ở 3 trang đang dùng ô riêng |
| 3.10 | Ô chọn nhân viên có tìm kiếm | Gán quản lý hàng loạt, Phân ca hàng loạt, Đặt hình thức chấm, Công tác và các ô chọn một người (danh sách 129 người) |
| 3.11 | Không có câu mô tả trang | Chất lượng AI, Báo cáo tuyển dụng, Báo cáo phép, Hồ sơ cần hoàn tất, Công tác, chú thích dài ở báo cáo và hộp thoại phân ca |
| 3.12 | Thông báo hạn chế không dùng màu xanh lá | Loại đơn |

**Xong khi:** đi hết danh sách trên thấy đúng quy tắc, ở cả 1440px và 390px, cả tiếng Việt và tiếng Anh.

### Giai đoạn 4. Bố cục từng màn (đã sửa)

| # | Màn hình | Vấn đề | Đề xuất |
|---|---|---|---|
| 4.1 | Phân ca | 1440px chỉ thấy 6 trên 31 ngày, luôn mở ở ngày 1; bảng Ca mẫu chiếm 280px | Tự cuộn tới hôm nay, cho thu gọn Ca mẫu, khung cuộn riêng |
| 4.2 | Công của tôi (390px) | Lịch tuần cuộn ngang, giờ bị cắt "SA 07:52–…". Đây là màn nhân viên dùng trên điện thoại nhiều nhất | Danh sách theo ngày, bấm để xem chi tiết |
| 4.3 | Kanban ứng viên | Cột trống vẫn rộng bằng cột có người, cột Đã tuyển bị cắt; cột Mới có 50 thẻ; tên vị trí bị cắt | Thu hẹp cột trống, mỗi cột cuộn riêng, tên được 2 dòng |
| 4.4 | Lượt chấm | Tên trang lặp 4 lần, có tab dù chỉ một mục | Ẩn tab khi chỉ có một |
| 4.5 | Bộ lọc trên điện thoại | Mỗi bộ lọc một dòng, chiếm 4 đến 5 dòng | Xếp 2 cột |
| 4.6 | Lịch vắng mặt, Đơn từ > Lịch biểu | Hai kiểu lịch tháng khác nhau; nút chuyển tháng vỡ dòng ở 390px | Dùng chung một kiểu lịch |
| 4.7 | Vai trò | Khung phải trống khi mới mở | Chọn sẵn vai trò đầu tiên |
| 4.8 | Chất lượng AI | Khung trái kéo dài, trống lớn | Khung cao theo nội dung |
| 4.9 | Trạng thái trống | Khung nét đứt nằm trong khung thẻ | Bỏ viền nét đứt khi đã ở trong thẻ |
| 4.10 | Đường dẫn trang | Hồ sơ nhân viên, hồ sơ ứng viên, loại đơn không có tên cấp cuối | Thêm tên đang xem |
| 4.11 | Đơn từ của nhân viên | Có tab "Cần duyệt" dù không bao giờ duyệt | Ẩn khi không có quyền duyệt |
| 4.12 | Hồ sơ của chính mình | Hiện nút Tạm nghỉ, Nghỉ việc cho bản thân | Ẩn (câu hỏi 2) |

### Giai đoạn 5. Biểu đồ và Cấu hình (đã sửa)

| # | Màn hình | Vấn đề | Đề xuất |
|---|---|---|---|
| 5.1 | Biểu đồ báo cáo | Trục lên 200 khi số lớn nhất là 126 | Chia trục sát số liệu hơn, `components/report/PivotChart.tsx:31` |
| 5.2 | Tổng quan của Ban giám đốc, Admin | "+80,6%" so với kỳ trước bằng 0 | Kỳ trước không có dữ liệu thì ghi "Chưa có kỳ trước" |
| 5.3 | Báo cáo chấm công | Mở biểu đồ ra số liệu toàn 0 | Mặc định chọn Công thực tế |
| 5.4 | Báo cáo phép | Mở ở Biểu đồ, các báo cáo khác mở ở Bảng | Mở ở Bảng như các báo cáo khác |
| 5.5 | Thanh tab Báo cáo (390px) | Tab đang mở nằm ngoài màn hình | Tự cuộn tới tab đang mở |
| 5.6 | Thiếu chấm công | Công của tôi đếm theo ca (1 ca), Tổng quan đếm theo ngày và gồm cả ngày vắng (4 ngày) | Tổng quan đổi nhãn thành "Ngày thiếu chấm công, vắng" |
| 5.7 | Loại văn bản, Nguồn ứng viên, Nhóm tiêu chí, Lý do không trúng tuyển | Nhập nhiều dòng trong một ô chữ, bị cắt ở 3,5 dòng | Đổi thành danh sách thêm, sửa, xóa từng dòng (câu hỏi 3) |
| 5.8 | Tham số tuyển dụng | Trang dài, gồm cả mẫu thư tiếng Việt và tiếng Anh | Tách trang "Mẫu thư" (câu hỏi 4) |
| 5.9 | "Lịch làm việc", "Mẫu lịch làm việc", "Cách xếp lịch" | Tên gần giống nhau, trang đầu thật ra chứa ngày lễ | Đổi "Lịch làm việc" thành "Ngày lễ, ngày làm bù" (câu hỏi 5) |
| 5.10 | Bản đồ công tác, địa điểm | Màu xanh lục ngoài bảng màu | Dùng màu hệ thống, `lvo/map.tsx:8,40,53` |

## 5. Thứ tự và cách kiểm

Giai đoạn 1 → 2 → 3 → 4 → 5. Ở giai đoạn 2 và 3, sửa component chung trước rồi mới tới từng trang.

Sau mỗi giai đoạn:

1. Back-end: `npm run typecheck && npm test`. Front-end: `npm run build`.
2. Chụp lại đúng các màn đã sửa ở 1440px và 390px, so với ảnh trước khi sửa.
3. Chữ mới có đủ tiếng Anh, đúng `docs/Thuật ngữ hệ thống.md`.
4. Commit riêng từng giai đoạn.

Ảnh trong báo cáo đồ án: nên chụp lại một lần sau khi xong các giai đoạn được duyệt.

## 6. Câu hỏi cần chốt

Giai đoạn 1 đến 3 không phụ thuộc các câu này.

| # | Câu hỏi | Đã chốt (30/12/2026) |
|---|---|---|
| 1 | Phân ca có thêm cách xem theo tuần không? | Khong |
| 2 | HR có được tự bấm Nghỉ việc cho chính mình không? | Không. Ẩn nút, dùng đơn xin nghỉ việc như mọi người |
| 3 | Bốn danh sách nhập bằng ô chữ có đổi thành danh sách từng dòng không? | Có. Dễ sửa, không lo xóa nhầm cả danh sách |
| 4 | Có tách mẫu thư ứng viên ra trang riêng không? | Có,   chuyen thanh trang trong cau hinh |
| 5 | Có đổi tên "Lịch làm việc" thành "Ngày lễ, ngày làm bù" không? | Có. Phải sửa thêm bảng thuật ngữ và bản tiếng Anh |

## 7. Ảnh chụp

Ở `back-end/data/ui-audit/` (git bỏ qua): `shots/` là ảnh từng trang, `states/` là ảnh tab và hộp thoại. Giữ để so trước và sau khi sửa.
