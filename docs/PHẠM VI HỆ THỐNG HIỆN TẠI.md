# HRM – Phạm vi hệ thống hiện tại

Tài liệu này mô tả phạm vi của hệ thống HRM sau các điều chỉnh so với bộ tài liệu ban đầu (Đề cương dự án và đặc tả các module CORE, ATT, LVO, REC, AIE). Mục nào khác tài liệu ban đầu đều được đánh dấu **[Thay đổi]** hoặc **[Bổ sung]**.

---

## 1. Mục tiêu và đối tượng

Hệ thống quản lý nhân sự cho doanh nghiệp vừa và nhỏ tại Việt Nam: quản lý hồ sơ và tổ chức, chấm công, nghỉ phép và Onsite, tuyển dụng, có AI hỗ trợ đánh giá ứng viên và trợ lý AI cho nghiệp vụ HR.

### Vai trò người dùng

| Vai trò | Phạm vi sử dụng |
| --- | --- |
| System Admin | Tài khoản, vai trò, phân quyền, cấu hình hệ thống, mô hình AI. **[Bổ sung]** Xem toàn bộ dữ liệu chấm công của công ty ở chế độ chỉ đọc (bảng công, lượt chấm kèm vị trí và ảnh, xuất Excel); không sửa, không chốt kỳ, không import, không chấm công |
| HR | Hồ sơ nhân viên, tổ chức, chấm công, nghỉ phép, tuyển dụng, báo cáo. **[Bổ sung]** Hợp đồng lao động, thiết lập chuỗi duyệt, tạo hộ đơn nghỉ cho nhân viên |
| Manager | Quản lý nhân viên trong team: duyệt đơn, xem tình hình đội, tạo nhu cầu tuyển dụng |
| Employee | Hồ sơ cá nhân, chấm công, công, tạo đơn. **[Bổ sung]** Quỹ phép của tôi; xem hợp đồng của mình |
| Interviewer | Xem hồ sơ ứng viên được phân công, nộp phiếu đánh giá |
| **Ban giám đốc** **[Bổ sung]** | Vai trò hệ thống thứ 6 (thay quy định "5 vai trò hệ thống"). Xem toàn công ty, chỉ đọc, đọc đủ dữ liệu nhạy cảm như HR. Duyệt đơn của người mình quản lý, là một cấp trong chuỗi duyệt, duyệt nhu cầu tuyển dụng cùng HR. Có trang đầu riêng với số liệu theo kỳ công. Chỉ Admin gán được vai trò này |

Phân quyền gồm quyền chức năng (Xem, Tạo, Sửa, Xóa, Duyệt) và phạm vi dữ liệu 4 mức (Cá nhân, Team, Phòng ban, Toàn hệ thống). Thay đổi quyền có hiệu lực ngay ở lần gọi tiếp theo. Một người có nhiều vai trò thì hợp quyền, phạm vi lấy mức rộng nhất.

---

## 2. Phạm vi chức năng theo module

### 2.1. CORE – Core HR & Organization

**Tổ chức**
- Thông tin công ty (tên, mã số thuế, địa chỉ, điện thoại, email, logo) và cây tổ chức.
- Phòng ban: cấu trúc cha con, trưởng phòng, ngừng hoạt động và kích hoạt lại.
- Chức danh.

**Nhân viên**
- Hồ sơ, tìm kiếm, lọc, hiển thị dạng danh sách, thẻ, cây phòng ban và sơ đồ tổ chức.
- **[Bổ sung]** Các trường thêm vào hồ sơ, đều không bắt buộc: ngày chính thức, Full-time / Part-time, nơi sinh, quê quán, quốc tịch, dân tộc, tình trạng hôn nhân, ngày và nơi cấp CCCD, địa chỉ thường trú, liên hệ khẩn cấp, trình độ, chuyên ngành, trường.
- **[Bổ sung]** Thâm niên (từ ngày vào làm đến hôm nay hoặc ngày nghỉ việc) và mức hoàn thiện hồ sơ (chỉ HR thấy).
- Điều chuyển phòng ban, chức danh, quản lý trực tiếp: áp dụng ngay hoặc hẹn ngày hiệu lực, hủy điều chuyển chờ hiệu lực, gán quản lý hàng loạt.
- Đổi trạng thái: Đang làm việc, Tạm nghỉ, Đã nghỉ việc.
- Lịch sử thay đổi của nhân viên (chỉ thêm, không sửa, không xóa).
- Không có lương, thuế, bảo hiểm.

**Hợp đồng lao động [Bổ sung]** (tài liệu ban đầu ghi là ngoài phạm vi)
- 3 loại cố định: Thử việc, Xác định thời hạn, Không xác định thời hạn.
- Thông tin: số hợp đồng, ngày ký, hiệu lực, hết hạn, ghi chú nội bộ, file scan. Không có lương.
- Một người không có hai hợp đồng trùng thời gian; ký tiếp là tạo hợp đồng mới.
- HR thêm, sửa, xóa, chấm dứt. Nhân viên chỉ đọc hợp đồng của mình, không thấy ghi chú. Ban giám đốc đọc được. Manager và Admin không xem.
- Nhắc HR một lần trước 30 ngày (cấu hình được) và một lần khi đã hết hạn; chỉ cảnh báo, không tự cho nghỉ việc.
- Hợp đồng không phải thử việc có hiệu lực thì hồ sơ tự thành Chính thức, ngày chính thức theo ngày hiệu lực.

**Tài khoản và phân quyền**
- Đăng nhập bằng email công ty, đăng xuất, đổi mật khẩu, quên mật khẩu, HR hoặc Admin đặt lại mật khẩu, khóa và mở khóa tài khoản, khóa tạm khi sai mật khẩu nhiều lần.
- Vai trò: tạo, sửa, xóa vai trò tự tạo, gán và gỡ vai trò. **[Thay đổi]** 6 vai trò hệ thống, thêm Ban giám đốc.
- Phân quyền chức năng và phạm vi dữ liệu theo từng vai trò.
- Không cấu hình email gửi đi thì mật khẩu tạm và link đặt lại hiện trên màn hình để HR chuyển tay.

### 2.2. ATT – Attendance & Workforce

**Lịch làm việc**
- Working Calendar: ngày nghỉ hàng tuần, khởi tạo ngày lễ theo năm, kỳ nghỉ lễ, nghỉ đặc biệt, làm bù.
- **[Thay đổi]** Ngày lễ ở chế độ Cố định vẫn sinh ca, công bằng định mức, không cần chấm công. Nghỉ đặc biệt vẫn không sinh ca.
- Chế độ làm việc của công ty: Cố định, Theo ca hoặc Kết hợp (gán chế độ cho từng nhân viên).
- Ca mẫu, mẫu khung giờ, lịch mẫu (theo tuần hoặc chu kỳ N ngày).
- **[Bổ sung]** Số ca mỗi ngày đặt ở mẫu khung giờ; số lần check-in và check-out (0 đến 4, ít nhất 1 lần) đặt trên từng ca. Cách chấm công cấu hình được: ví dụ 2 ca chấm 4 lần, 2 ca chấm 2 lần (vẫn nghỉ nửa ngày được), 1 ca chấm 2 hoặc 4 lần (không nghỉ nửa ngày được).
- **[Thay đổi]** Ca Hành chính mặc định có cửa sổ chấm công 60/30 (ca sáng) và 30/60 (ca chiều) để hai ca không chồng nhau.
- **[Thay đổi]** Sửa mẫu khung giờ hoặc lịch mẫu thì lịch tự động sinh lại từ ngày mai.

**Phân ca**
- Ma trận nhân viên × ngày: kéo thả, di chuyển, sao chép, xóa ca; phân ca hàng loạt có xem trước; xuất bản lịch; xem lịch.
- **[Thay đổi]** Sửa ca ngày đã xuất bản bằng kéo thả hoặc chọn ca trên ma trận, lưu ngay, không mở form, lý do mặc định "Sửa trên ma trận phân ca". Vẫn tính lại công và gửi thông báo.
- **[Thay đổi]** Ô chưa có ca đã xuất bản thì ca kéo vào luôn là Nháp, kể cả nhân viên chế độ Cố định, và chỉ có hiệu lực khi xuất bản.

**Nguồn dữ liệu chấm công**
- **[Thay đổi]** Chấm công hằng ngày bắt buộc GPS: lấy tọa độ lúc bấm, tính khoảng cách tới các địa điểm đã đánh dấu "Dùng để chấm công hằng ngày"; ngoài bán kính thì báo lỗi và không lưu lượt. Giới hạn IP vẫn áp dụng nếu HR cấu hình.
- **[Bổ sung]** Trang Chấm công riêng, chỉ có ở công ty không có máy chấm công (HR bật "Dùng trang Chấm công"). Công ty có máy thì tắt, dữ liệu vào bằng File Import.
- **[Bổ sung]** Camera do từng doanh nghiệp bật hoặc tắt (mặc định tắt). Bật thì phải có ảnh JPG tối đa 2 MB mới chấm được; ảnh chỉ để đối chiếu, không nhận diện khuôn mặt; chỉ áp dụng trang Chấm công.
- **[Thay đổi]** Ngày có Onsite thì chặn chấm công trang Chấm công và hướng dẫn dùng GPS Onsite.
- File Import: tải file mẫu, upload, xem trước, xác nhận, tải file kết quả có lỗi từng dòng.
- Lượt GPS hợp lệ từ Onsite được nhận vào chấm công.
- Khử trùng lượt chấm theo khoảng thời gian cấu hình.

**Xử lý và kết quả chấm công**
- Ghép lượt chấm vào ca, tính phút muộn và sớm, công ca, công ngày, trạng thái (đúng giờ, đi muộn, về sớm, thiếu chấm công, vắng mặt).
- **[Thay đổi]** Chưa đủ số lần chấm cấu hình thì tính thiếu chấm công, 0 công.
- Điều chỉnh chấm công: nhân viên tạo yêu cầu, người duyệt xử lý, HR điều chỉnh trực tiếp, lưu lịch sử điều chỉnh.

**Đổi ca và OT**
- Đổi ca: chọn 1 đến 31 ngày trong một yêu cầu, duyệt hoặc từ chối, tự áp dụng lịch ghi đè mà không đổi lịch gốc.
- OT: cấu hình (duyệt trước, thời lượng tối thiểu, làm tròn, giới hạn theo ngày, tháng, năm), tạo yêu cầu, duyệt, hủy, đối chiếu giờ duyệt với giờ thực tế. Không tính tiền OT.
- **[Thay đổi]** Chế độ không duyệt trước OT thì không tính giờ nghỉ giữa hai ca.

**Bảng công**
- List View và Calendar View; bấm vào ô để xem ca, lượt chấm, yêu cầu đã áp dụng; HR sửa ô công ngày hoặc OT kèm lý do; xuất Excel.
- **[Bổ sung]** Bảng nhân viên × ngày với 3 chế độ: Giờ chấm công (lượt đầu và cuối đã khử trùng), Ca (lịch hiệu lực đã xuất bản), Công ngày. HR và Admin xem toàn công ty theo quyền Bảng công.
- Chốt kỳ công và mở chốt (có lý do), kiểm soát điều chỉnh sau khi chốt.

### 2.3. LVO – Leave & Onsite

**Loại đơn và chính sách**
- **[Thay đổi]** Loại nghỉ gọi chung là **Loại đơn**. **[Bổ sung]** Thêm tùy chọn "Tính là đi làm": luôn có lương, không trừ phép; đơn được duyệt thì ca đó đủ công như ngày đi làm, không cần chấm công, cộng vào công đi làm; ô bảng công hiện mã loại đơn. Có sẵn WFH (Làm việc từ xa), DT (Đào tạo), HN (Hội nghị, hội thảo); HR thêm được loại khác. Onsite giữ cho trường hợp cần xác thực GPS tại địa điểm.
- Chính sách phép năm: số ngày cơ bản, cộng theo thâm niên, cách cấp, dùng phép khi thử việc, dùng vượt số dư, chuyển phép sang năm và hạn dùng. Phần lẻ khi cộng dồn vào tháng 12.

**Quỹ phép**
- Số dư phép: được cấp, chuyển năm, điều chỉnh, đã dùng, tạm giữ, khả dụng; lịch sử biến động; HR điều chỉnh số dư kèm lý do; cấp phép định kỳ và chuyển phép tự động.
- **[Bổ sung]** Trang Quỹ phép của tôi cho nhân viên; bảng của HR thêm mã, thâm niên, tìm kiếm, lịch sử từng người.

**Đơn nghỉ**
- Tạo đơn (hiển thị Working Calendar, ngày lễ, ca, lịch nghỉ của phòng), tính số ngày và số dư sau nghỉ, đính kèm tối đa 3 file, hủy đơn, duyệt hoặc từ chối, danh sách và lịch nghỉ theo tháng, chi tiết và lịch sử xử lý.
- **[Bổ sung]** HR tạo hộ nhân viên và có thể duyệt luôn không qua quy trình (quy trình ghi "HR duyệt thay" ở mọi cấp); tạo hộ không xét hạn báo trước nhưng vẫn chặn khi không đủ số dư hoặc kỳ đã chốt; không tự duyệt đơn của mình. HR hủy được cả đơn chờ duyệt.
- **[Thay đổi]** Nghỉ nửa ngày bị chặn nếu ngày có ca trên 0,5 công hoặc không có ca đúng buổi.

**Địa điểm làm việc**
- Quản lý địa điểm (tên, địa chỉ, tọa độ, bán kính 50 đến 1000 m); chuyển địa chỉ thành tọa độ bằng OpenStreetMap Nominatim; kiểm tra và xác nhận trên bản đồ, đặt ghim tay khi không có mạng.
- **[Bổ sung]** Đánh dấu địa điểm "Dùng để chấm công hằng ngày".

**Onsite và GPS**
- Yêu cầu Onsite (thời gian, địa điểm, mục đích, nhiều người tham gia), sửa, hủy, thêm bớt người, duyệt hoặc từ chối.
- GPS Check-in / Check-out tại địa điểm Onsite đã duyệt; xác thực tọa độ, khoảng cách, thời gian, độ chính xác; lưu bằng chứng GPS cả khi không hợp lệ; nhắc check-in trước giờ vào ca.
- Theo dõi tham gia Onsite của từng người theo ngày, xuất Excel.

### 2.4. REC – Recruitment

- Nhu cầu tuyển dụng: tạo, sửa, hủy, duyệt hoặc từ chối. **[Bổ sung]** Ban giám đốc duyệt cùng HR, ai duyệt trước cũng được.
- Vị trí tuyển dụng: mở từ nhu cầu đã duyệt hoặc mở mới, soạn JD, hạn nhận hồ sơ, người phụ trách, trạng thái Nháp, Đang tuyển, Tạm dừng, Đã đóng. **[Bổ sung]** Hình thức Full-time / Part-time, nơi làm việc, mức lương từ đến (trống là Thỏa thuận), kinh nghiệm, trình độ tối thiểu. JD là văn bản thường, không có định dạng.
- Bộ tiêu chí của vị trí (mức yêu cầu, loại Bắt buộc / Ưu tiên, trọng số), sao chép từ vị trí khác.
- Ứng viên và hồ sơ ứng tuyển: thêm mới, thêm vào vị trí khác, sửa, tìm kiếm và lọc, ẩn danh sau thời hạn lưu dữ liệu. **[Bổ sung]** Thêm các trường không bắt buộc: ngày sinh, giới tính, địa chỉ, công ty và chức danh hiện tại, số năm kinh nghiệm, trình độ, trường, chuyên ngành, lương mong muốn, ngày có thể đi làm, link hồ sơ. Ngày sinh, địa chỉ, lương mong muốn, link chỉ HR thấy.
- CV: upload, thay phiên bản mới (giữ bản cũ), xem trực tiếp, upload hàng loạt tối đa 50 file mỗi lần (hồ sơ "Chờ xác nhận", HR kiểm tra rồi xác nhận).
- Phỏng vấn: lịch theo vòng, đổi lịch, đổi người, hủy, lịch tuần, ghi kết quả vòng, đánh dấu vắng, nhắc lịch.
- Phiếu đánh giá của người phỏng vấn (điểm 1 đến 5 theo tiêu chí, nhận xét, đề xuất), mở lại phiếu, bảng tổng hợp.
- Pipeline dạng Kanban hoặc bảng, chuyển giai đoạn, kết luận Loại hoặc Rút, mở lại hồ sơ, chuyển thành nhân viên CORE.

### 2.5. AIE – AI Candidate Evaluation

- **Đọc và trích xuất CV:** PDF, DOCX sang văn bản, OCR trang scan (tiếng Việt, tiếng Anh) chạy trong máy chủ, trích xuất hồ sơ có cấu trúc (học vấn, kinh nghiệm, kỹ năng, chứng chỉ, ngôn ngữ). **[Thay đổi]** OCR không khai báo như một mô hình riêng; chỉ khai báo mô hình LLM và Embedding.
- **Phân tích JD:** gợi ý bộ tiêu chí từ JD, HR chọn dòng đưa vào bộ tiêu chí.
- **Đối chiếu và chấm điểm:** tìm đoạn CV liên quan cho từng tiêu chí, kết luận mức đáp ứng kèm bằng chứng và lý do, tính điểm tổng theo trọng số, cảnh báo tiêu chí bắt buộc, chạy lại một hồ sơ hoặc cả vị trí.
- **Xếp hạng và so sánh:** bảng xếp hạng theo vị trí, so sánh 2 đến 4 ứng viên.
- **Giải thích:** tóm tắt, điểm mạnh, điểm yếu, tiêu chí chưa đáp ứng, bằng chứng trong CV.
- **Xem xét của HR:** điều chỉnh mức đáp ứng kèm lý do, xác nhận, mở lại, xem lịch sử các lượt đánh giá. Kết quả chỉ để tham khảo, HR quyết định cuối cùng.
- **Cấu hình mô hình (Admin):** khai báo mô hình LLM, Embedding theo chuẩn OpenAI (Ollama, vLLM hoặc dịch vụ thương mại), kiểm tra kết nối, chọn mô hình đang dùng, nhật ký xử lý.
- **Bảo vệ dữ liệu:** ẩn thông tin cá nhân trước khi chấm; chỉ gửi CV ra dịch vụ bên ngoài khi Admin cho phép và khi đó luôn ẩn thông tin cá nhân; xóa dữ liệu AIE khi ứng viên bị ẩn danh.
- **Vận hành:** tự đánh giá khi có CV mới, hàng đợi, số lượt song song, thử lại khi lỗi, thời gian tối đa mỗi lượt, bảng quy đổi mức đáp ứng sang điểm, đều cấu hình được.
- **Báo cáo:** Chất lượng AI (tỷ lệ tiêu chí bị HR điều chỉnh, tỷ lệ "Không đủ thông tin") cho HR; Vận hành cho Admin.

### 2.6. AGT – AI HR Agent

Trợ lý AI tương tác bằng ngôn ngữ tự nhiên, giữ nguyên phạm vi của đề cương:
- Tương tác ngôn ngữ tự nhiên với hệ thống HRM.
- Tra cứu thông tin nhân viên, chấm công, nghỉ phép, OT, Onsite, tuyển dụng theo quyền được cấp.
- Tool Calling: AI chọn công cụ hoặc API nghiệp vụ phù hợp.
- Thực hiện một số nghiệp vụ xác định trước (ví dụ tạo đơn nghỉ) sau khi người dùng xác nhận.
- Kiểm tra quyền chức năng và phạm vi dữ liệu trước khi truy vấn hoặc thực hiện.
- Duy trì ngữ cảnh hội thoại.
- Không xây dựng agent tự xử lý mọi nghiệp vụ HRM.

---

## 3. Quy trình duyệt và module Đơn từ

**[Thay đổi]** Tài liệu ban đầu: một cấp duyệt (Quản lý trực tiếp, không có thì HR), không có Workflow Builder.

- HR thiết lập chuỗi duyệt cố định cho từng loại đơn (nghỉ phép, OT, điều chỉnh chấm công, đổi ca, Onsite), từ 1 đến 5 cấp. Mỗi cấp là Quản lý trực tiếp, Trưởng phòng, HR, Ban giám đốc hoặc một người cụ thể. Mặc định 1 cấp Quản lý trực tiếp.
- Cấp rơi vào chính người gửi thì tự bỏ qua; thiếu quản lý hoặc trưởng phòng thì HR duyệt.
- **Yêu cầu bổ sung:** đơn vẫn ở trạng thái Chờ duyệt, gắn nhãn "Chờ bổ sung" cho tới khi người gửi bổ sung.
- Từ chối bắt buộc có lý do. Đơn chờ duyệt quá 2 ngày làm việc thì nhắc người duyệt.
- **Giao diện [Thay đổi]:** một module **Đơn từ** gồm Đơn từ (nghỉ phép, điều chỉnh chấm công, đổi ca chung một danh sách và một nút Tạo đơn từ), OT, Onsite, Quỹ phép; Loại đơn và Thiết lập duyệt nằm ở Cấu hình. Duyệt đơn ở tab "Cần tôi duyệt". Chỉ gộp ở giao diện; dữ liệu và quy tắc vẫn thuộc LVO và ATT.
- Không làm: rẽ nhánh, duyệt song song, SLA, người theo dõi, thảo luận.

---

## 4. Tính năng dùng chung

| Tính năng | Phạm vi |
| --- | --- |
| Thông báo | Trong ứng dụng và email, theo các mã NTF của từng module. **[Bổ sung]** Thông báo của chuỗi duyệt (NTF-APPROVAL). Không cấu hình SMTP thì thư lưu ở bảng `email_outbox` và in ra console. NTF-REC-07 được thay bằng NTF-AIE-01 và NTF-AIE-02 |
| Nhật ký thao tác | Ghi người thực hiện, thời điểm, IP, đối tượng, giá trị cũ và mới cho các thao tác quan trọng; có màn hình xem |
| Quản lý file | Ảnh đại diện, logo, CV nhiều phiên bản, file import và kết quả, file scan hợp đồng, ảnh chấm công, đính kèm đơn nghỉ |
| Cấu hình chung | Trang Cấu hình chung theo nhóm cho từng module |
| Trang đầu theo vai trò **[Bổ sung]** | Nhân viên: chấm công, công, phép. HR và Manager: tình hình hôm nay, việc cần duyệt, phỏng vấn, vị trí đang tuyển. Ban giám đốc: trang số liệu riêng theo kỳ công, so với kỳ trước, chia theo phòng ban |
| Hộp việc cần duyệt **[Bổ sung]** | Gom đơn chờ duyệt và nhu cầu tuyển dụng theo đúng người duyệt, hiện số đơn cạnh tên mục menu |
| Báo cáo | Theo mục 8.4 từng module: tổng nhân sự, biến động nhân sự; chấm công hôm nay, đi muộn và về sớm, OT theo kỳ; sử dụng phép, nghỉ theo loại, thống kê Onsite; tiến độ, phễu, nguồn, lý do loại trong tuyển dụng; chất lượng và vận hành AI |

---

## 5. Giao diện

**[Bổ sung]** Menu dạng cây drill-down; các trang cùng chủ đề gộp thành tab (Bảng công, Tuyển dụng, Thiết lập chấm công, Thiết lập đơn từ, Tài khoản và phân quyền). Mục "Của tôi" gom việc cá nhân: Chấm công, Công của tôi, Quỹ phép của tôi, Hồ sơ của tôi. Mục "Chấm công" trên menu dành cho quản lý thông tin chấm công. Giao diện tiếng Việt, dùng được trên điện thoại; thanh đáy gồm 4 việc nhân viên làm nhiều nhất (Tổng quan, Công, Đơn từ, Onsite).

---

## 6. Ngoài phạm vi

| Hạng mục | Ghi chú |
| --- | --- |
| Lương, thuế, bảo hiểm, phiếu lương, tiền OT | Đề cương mục 3.3. Hồ sơ nhân viên và hợp đồng đều không có lương |
| Phần cứng chấm công, nhận diện khuôn mặt, vân tay, tích hợp trực tiếp nhiều dòng máy | Máy chấm công vào hệ thống qua File Import |
| Theo dõi vị trí liên tục | Chỉ xác thực lúc bấm Check-in hoặc Check-out |
| Workflow Builder, Rule Engine tổng quát | Chỉ có chuỗi duyệt cố định theo loại đơn |
| AI tự quyết định tuyển dụng | AIE chỉ tham khảo; AGT chỉ làm các nghiệp vụ và nhóm dữ liệu xác định trước |
| Chấm công Online ngoài bán kính, quỹ phép Online theo thâm niên, nhóm phép, làm bù, nghỉ theo giờ | Có trong "Tài liệu nghiệp vụ HRM" nhưng không lấy |
| Người theo dõi, thảo luận, SLA trên đơn | Như trên |
| Bảng công: lọc theo văn phòng, khu vực; nút Đổi, Chuyển, Trả ca; xuất Excel theo ngày; cuộn ảo | Như trên |
| Ứng dụng di động riêng | Chỉ web responsive |

---

## 7. Ràng buộc và giả định

- Tọa độ chấm công do trình duyệt gửi lên nên không phát hiện được ứng dụng giả vị trí; muốn chặt hơn thì HR bật thêm giới hạn IP.
- Trình duyệt chỉ cấp vị trí cho trang HTTPS hoặc `localhost`, nên khi vận hành thật phải đặt hệ thống sau HTTPS.
- Sửa cấu hình ca (giờ, số lần chấm) không lưu theo lịch sử: ngày đã tính giữ kết quả cũ, nhưng nếu ngày đó bị tính lại thì dùng cấu hình mới. Nên chốt kỳ công trước khi đổi cấu hình lớn.
- Chất lượng đánh giá của AIE và trả lời của AGT phụ thuộc mô hình AI do quản trị viên cấu hình.

---

## 8. Kiến trúc tóm tắt

Monolith TypeScript: một repo, một process, một database PostgreSQL. Back-end Express 5, Drizzle ORM; front-end React 19, Vite, shadcn/ui. Các module `core`, `att`, `lvo`, `rec`, `aie`, `home` phụ thuộc một chiều (`shared ← core ← att ← lvo`, `core ← rec ← aie`, `home` đọc từ tất cả); chiều ngược lại đi qua port và event trong process. AGT khi bổ sung sẽ là module tầng trên, gọi qua API của các module.
