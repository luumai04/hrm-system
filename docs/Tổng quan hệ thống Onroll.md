# Tổng quan hệ thống Onroll

Cập nhật 02/01/2027, theo mã nguồn nhánh `sua-lo-hong-nghiep-vu`. Bản chi tiết từng chức năng nằm ở `PHẠM VI HỆ THỐNG HIỆN TẠI.md`; từ ngữ theo `Thuật ngữ hệ thống.md`.

## 1. Hệ thống làm gì, cho ai

Onroll là hệ thống quản trị nhân sự trên web cho **một doanh nghiệp vừa và nhỏ tại Việt Nam**. Hệ thống đi theo nhân viên từ lúc tuyển dụng, làm việc, chấm công, xin nghỉ đến khi nghỉ việc. AI hỗ trợ hai việc: đánh giá CV và trả lời, tạo đơn qua trợ lý.

| Mức phù hợp | Doanh nghiệp | Lý do |
| --- | --- | --- |
| Phù hợp nhất | Khối văn phòng, có bộ phận HR, nhiều phòng ban, có người làm từ xa hoặc đi công tác, tuyển dụng thường xuyên | Duyệt nhiều cấp, chấm công GPS, làm từ xa, quy trình tuyển dụng đầy đủ |
| Dùng được nhưng nặng | Công ty rất nhỏ, chưa có HR chuyên trách | Nhiều cấu hình ban đầu, cần người cài đặt máy chủ và HTTPS |
| Chưa phù hợp | Nhà máy, bảo vệ, cửa hàng có ca đêm | Ca và làm thêm giờ không được qua 0 giờ, không tách giờ làm đêm |
| Chưa phù hợp | Cần tính lương, thuế, bảo hiểm trong cùng hệ thống | Ngoài phạm vi; chỉ xuất Excel bảng công để tính lương ở nơi khác |

## 2. Vai trò

| Vai trò | Việc chính | Phạm vi dữ liệu |
| --- | --- | --- |
| System Admin | Tài khoản, phân quyền, cấu hình, nhật ký; có mọi quyền | Toàn công ty |
| Ban giám đốc | Xem báo cáo, duyệt đơn và yêu cầu tuyển dụng, không sửa dữ liệu | Toàn công ty |
| HR | Hồ sơ, hợp đồng, chấm công, phép, tuyển dụng, tài liệu | Toàn công ty |
| Manager | Duyệt đơn, phân ca, theo dõi đội, tạo yêu cầu tuyển dụng | Nhân viên dưới quyền trực tiếp; tuyển dụng theo phòng ban |
| Employee | Chấm công, gửi đơn, xem công, phép và hồ sơ của mình | Bản thân |
| Người phỏng vấn (nhân viên được phân vào vòng) | Phỏng vấn, nộp phiếu đánh giá | Hồ sơ được giao |

Một người có thể giữ nhiều vai trò. Doanh nghiệp tạo thêm vai trò và chỉnh quyền được, riêng quyền của System Admin bị khóa.

## 3. Chức năng

| Phân hệ | Nội dung |
| --- | --- |
| Nhân sự (CORE) | Cơ cấu tổ chức, hồ sơ, nhập Excel, điều chuyển, tạm nghỉ, hợp đồng, tự cập nhật hồ sơ, tài liệu công ty, phân quyền, nhật ký |
| Chấm công (ATT) | Ca và lịch làm việc, phân ca, chấm công trên web có GPS hoặc từ máy chấm công, điều chỉnh công, đổi ca, đi muộn và về sớm, làm thêm giờ, xác nhận bảng công, chốt kỳ |
| Nghỉ phép và công tác (LVO) | Loại nghỉ, quỹ phép, đơn nghỉ, làm việc từ xa, công tác có chấm công tại địa điểm, lịch vắng mặt, cảnh báo thiếu người |
| Đơn từ | Một trang cho mọi loại đơn; HR tự dựng form và quy trình duyệt cho từng loại |
| Tuyển dụng (REC) | Yêu cầu tuyển dụng, vị trí, ứng viên, phỏng vấn, phiếu đánh giá, thư mời nhận việc, báo cáo |
| Đánh giá CV bằng AI (AIE) | Đọc CV, chấm theo tiêu chí kèm bằng chứng, xếp hạng, gợi ý câu hỏi, tóm tắt phỏng vấn, tìm lại hồ sơ cũ |
| Trợ lý AI (AGT) | Hỏi dữ liệu nhân sự trong quyền của mình, hỏi nội quy có trích dẫn, tạo 3 loại đơn |
| Trang chung | Tổng quan theo vai trò, Bảng tin, việc cần làm, báo cáo, tìm nhanh, tiếng Việt và tiếng Anh |

## 4. Luồng nghiệp vụ chính

### 4.1. Đơn từ và phê duyệt

Mọi đơn dùng chung một bộ duyệt:

- Mỗi loại đơn có 1 đến 5 cấp, mỗi cấp 1 đến 10 người. Cách duyệt trong cấp: tất cả lần lượt, một trong số đó, hoặc song song. Có thể thêm cấp khi vượt một ngưỡng số ngày hoặc số tiền.
- Không ai tự duyệt đơn của mình. Người duyệt không có hoặc đang tạm nghỉ thì chuyển HR, không còn HR thì chuyển Ban giám đốc.
- Người duyệt có thể duyệt, từ chối kèm lý do hoặc yêu cầu bổ sung.
- Đơn chạm vào ngày thuộc kỳ công đã chốt thì không tạo, duyệt hay hủy được.
- HR hủy được đơn nghỉ, điều chỉnh công và đơn xin nghỉ việc đã duyệt của nhân viên, và đơn nghỉ tạo hộ nhầm còn chờ duyệt; bắt buộc ghi lý do.
- Người duyệt không quản lý người gửi chỉ thấy đúng đơn giao cho mình.

| Loại đơn | Người duyệt mặc định |
| --- | --- |
| Nghỉ, công tác, điều chỉnh công, đổi ca, đi muộn và về sớm, làm thêm giờ | Quản lý trực tiếp |
| Xin nghỉ việc | Quản lý trực tiếp, rồi HR |
| Cập nhật hồ sơ, dịch vụ nhân sự | HR |
| Đề xuất | Quản lý trực tiếp; từ 20 triệu đồng thêm Ban giám đốc |
| Yêu cầu tuyển dụng | HR hoặc Ban giám đốc |
| Thư mời nhận việc | Trưởng phòng đang tuyển |

### 4.2. Chấm công đến chốt kỳ

Xếp lịch (cố định hoặc theo ca) → chấm công → hệ thống tính công từng ngày → xử lý ngày thiếu bằng đơn → nhân viên xác nhận bảng công → HR chốt kỳ và xuất Excel.

- Chấm trên web bắt buộc có vị trí. Người làm từ xa không bị xét khoảng cách.
- Ngày lễ rơi vào lịch làm việc vẫn tính đủ công. HR có nút thêm ngày nghỉ bù khi lễ trùng ngày nghỉ hằng tuần.
- Xác nhận bảng công không chặn chốt kỳ; quá hạn coi như đồng ý.
- Làm thêm giờ tính theo phần giao giữa giờ được duyệt và giờ chấm thực tế, trừ nghỉ trưa vào ngày nghỉ, ngày lễ.

### 4.3. Nghỉ phép

- 12 ngày mỗi năm, thêm 1 ngày cho mỗi 5 năm làm việc, cộng dần theo tháng. Nhân viên bán thời gian hưởng như toàn thời gian.
- Gửi đơn thì phép được giữ chỗ, duyệt thì trừ, từ chối hoặc hủy thì hoàn lại.
- Phép năm trước chuyển sang tối đa 5 ngày, dùng đến 30/06, xét theo ngày nghỉ chứ không theo ngày gửi đơn.
- Nghỉ việc riêng có lương và nghỉ thai sản gửi lùi được trong 7 ngày.
- Lịch hoặc ngày lễ thay đổi thì số ngày của đơn tự tính lại.

### 4.4. Tuyển dụng

1. Trưởng phòng tạo yêu cầu tuyển dụng kèm JD nháp.
2. HR làm rõ JD, lập tiêu chí; trưởng phòng xác nhận; người có quyền duyệt.
3. HR mở vị trí và nhận CV. AI chấm, HR xem lại rồi xác nhận.
4. Hồ sơ đi qua Mới → Sàng lọc → Phỏng vấn → Mời nhận việc → Đã tuyển.
5. Thư mời được duyệt rồi gửi. Ứng viên nhận lời thì chuyển Đã tuyển; chuyển khi chưa có thư được nhận phải ghi lý do.
6. HR tạo hồ sơ nhân viên từ ứng viên, không nhập lại.

Người phỏng vấn chưa nộp phiếu thì chưa thấy điểm AI và điểm phỏng vấn. Phải đóng hết vị trí mới hủy được yêu cầu tuyển dụng.

### 4.5. Nghỉ việc

Nhân viên gửi đơn → quản lý và HR duyệt → HR xác nhận ngày nghỉ và người thay thế. Đến ngày, hệ thống hủy các đơn còn chờ và đơn sau ngày nghỉ, hoàn phép, chấm dứt hợp đồng, khóa tài khoản. Không cho nghỉ lùi vào kỳ công đã chốt.

## 5. Giá trị mặc định cần biết

Các mức dưới đây HR hoặc Admin đổi được ở trang Cấu hình.

| Mục | Mặc định |
| --- | --- |
| Ca làm việc | 08:00–12:00 và 13:00–17:00, Thứ Hai đến Thứ Sáu |
| Linh động đi muộn, về sớm | 5 phút |
| Điều chỉnh công | Trong 3 ngày, tối đa 3 lần mỗi kỳ |
| Đơn đi muộn, về sớm | Tối đa 3 lần mỗi kỳ, 60 phút mỗi lần |
| Giới hạn làm thêm giờ | 4 giờ ngày thường, 12 giờ ngày nghỉ, 40 giờ/tháng, 200 giờ/năm |
| Bán kính chấm công | 200 m |
| Cảnh báo hợp đồng | Hết hạn trong 30 ngày; thử việc quá 60 ngày; xác định thời hạn quá 36 tháng hoặc quá 2 lần |
| Lưu ảnh và vị trí chấm công | 12 tháng |
| Hồ sơ người nghỉ việc | HR được ẩn danh sau 24 tháng |
| Hội thoại với trợ lý AI | 90 ngày |

Cảnh báo về hợp đồng và thiếu người không chặn thao tác; HR hoặc người duyệt tự quyết định.

## 6. AI được làm gì

- **Đánh giá CV chỉ để tham khảo.** AI không tự loại hay tự chuyển ứng viên. Mỗi kết luận phải có dòng bằng chứng trong CV, không có thì ghi "Không đủ thông tin". Hệ thống tự cộng số tháng kinh nghiệm và tính điểm, không giao cho AI.
- **Trợ lý AI chạy bằng quyền của người hỏi.** Chỉ tạo được đơn nghỉ, điều chỉnh công và làm thêm giờ, sau khi người dùng bấm xác nhận trên thẻ.
- **Gửi dữ liệu ra dịch vụ AI bên ngoài mặc định tắt.** Khi bật, thông tin cá nhân trong CV được che trước khi gửi.

## 7. Kỹ thuật

Một ứng dụng TypeScript, một cơ sở dữ liệu PostgreSQL. Back-end Express 5 và Drizzle; front-end React 19 và Vite. Mỗi phân hệ chia theo MVC, chỉ phụ thuộc một chiều. Tìm theo nghĩa dùng pgvector. Tệp nhạy cảm lưu S3 hoặc ổ đĩa. Mô hình AI gọi theo chuẩn API của OpenAI nên đổi được nhà cung cấp; hiện thử với Gemini.

**Ngoài phạm vi:** lương, thuế, bảo hiểm; ca qua đêm; nhận diện khuôn mặt; ứng dụng di động riêng; trang tuyển dụng công khai; nhiều công ty trên một bản cài.

## 8. Kết quả rà soát ngày 02/01/2027

### Đã thống nhất

Trạng thái và quyền duyệt đi qua một bộ duyệt chung. Phép, công và làm thêm giờ cùng đọc một lịch, một kỳ công. Điều chuyển, tạm nghỉ, nghỉ việc đều kéo theo đơn, lịch và hợp đồng. Các quyết định nghiệp vụ gần nhất (HR duyệt thay, hạn phép theo ngày nghỉ, điều kiện Đã tuyển) khớp với mã nguồn.

Kiểm tra tự động: back-end 597/597, front-end 89/89, kiểm thử giao diện 59/59 đều đạt. Đã đi thử kịch bản demo trên bản sao dữ liệu thật với Gemini: hỏi trợ lý AI, tạo đơn nghỉ qua trợ lý, duyệt đơn, chấm lại một CV.

### Đã sửa trong đợt này

- Người duyệt không quản lý trực tiếp người gửi thấy đơn để duyệt và xem lại được đơn đã duyệt. Trước đó họ nhận thông báo nhưng không có chỗ bấm duyệt.
- Hạn dùng phép năm trước chỉ nhận ngày/tháng có thật. Trước đó gõ sai dạng làm dừng việc tính phép đầu năm.
- HR hủy được đơn nghỉ tạo hộ nhầm khi còn chờ duyệt, bắt buộc lý do.
- Nghỉ việc riêng có lương gửi lùi được trong 7 ngày, không bắt buộc đính kèm.
- Ngày sinh và nơi ở không có nhãn ở đầu CV, chung dòng với email hoặc số điện thoại, được che trước khi gửi ra dịch vụ AI. Tên quận, thành phố đứng riêng một dòng vẫn được giữ.
- Có sẵn loại Nghỉ thai sản.
- README và tài liệu phạm vi khớp lại với hệ thống.

### Điểm còn lại

| Điểm | Quyết định |
| --- | --- |
| Tên vai trò lẫn tiếng Anh và tiếng Việt (Manager, Employee, Ban giám đốc) | Đổi sau bảo vệ |
| Excel bảng công không tách cột theo từng loại nghỉ | Không làm; số liệu theo loại xem ở báo cáo Chấm công |
| Lương thử việc không được so với mức 85% lương chính thức | Không làm; HR tự kiểm tra |

### Cần đối chiếu văn bản luật

- Mức làm thêm giờ tháng cho cấu hình tới 60 giờ. Các nguồn tra được không thống nhất về việc mức 60 giờ (Nghị quyết 17/2022/UBTVQH15) còn hiệu lực hay không. Mặc định 40 giờ là an toàn.
- Luật sửa đổi Bộ luật Lao động có hiệu lực từ 01/03/2027. Hệ thống đã có ngày lễ 24/11 và 27/7; chưa đọc được toàn văn để biết có đổi mục nào khác không.
