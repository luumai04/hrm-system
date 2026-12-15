# HRM – Phạm vi hệ thống hiện tại

Tài liệu này mô tả phạm vi của hệ thống HRM sau các điều chỉnh so với bộ tài liệu ban đầu (Đề cương dự án và đặc tả các module CORE, ATT, LVO, REC, AIE). Mục nào khác tài liệu ban đầu đều được đánh dấu **[Thay đổi]** hoặc **[Bổ sung]**. Cập nhật ngày 18/11/2026, gồm cả các chức năng nhóm E (CORE-05, CORE-06, ATT-06, LVO-05, LVO-06, REC-04, REC-06, REC-07, HOME-01 đến HOME-04, SHR-04) và AIE-03, AIE-04, AIE-05.

---

## 1. Mục tiêu và đối tượng

Hệ thống quản lý nhân sự cho doanh nghiệp vừa và nhỏ tại Việt Nam: quản lý hồ sơ và tổ chức, chấm công, nghỉ phép và Onsite, tuyển dụng, có AI hỗ trợ đánh giá ứng viên và trợ lý AI cho nghiệp vụ HR.

### Vai trò người dùng

| Vai trò | Phạm vi sử dụng |
| --- | --- |
| System Admin | Tài khoản, vai trò, phân quyền, cấu hình hệ thống, mô hình AI. **[Bổ sung]** Xem toàn bộ dữ liệu chấm công của công ty ở chế độ chỉ đọc (bảng công, lượt chấm kèm vị trí và ảnh, xuất Excel); không sửa, không chốt kỳ, không import, không chấm công |
| HR | Hồ sơ nhân viên, tổ chức, chấm công, nghỉ phép, tuyển dụng, báo cáo. **[Bổ sung]** Hợp đồng lao động, danh mục loại đơn và quy trình duyệt, tạo hộ đơn nghỉ cho nhân viên |
| Manager | Quản lý nhân viên trong team: duyệt đơn, xem tình hình đội, tạo nhu cầu tuyển dụng |
| Employee | Hồ sơ cá nhân, chấm công, công, tạo đơn. **[Bổ sung]** Quỹ phép của tôi; xem hợp đồng của mình |
| Interviewer | Xem hồ sơ ứng viên được phân công, nhận phiếu phỏng vấn HR giao, sửa câu hỏi, chấm và nộp phiếu |
| **Ban giám đốc** **[Bổ sung]** | Vai trò hệ thống thứ 6 (thay quy định "5 vai trò hệ thống"). Xem toàn công ty, chỉ đọc, đọc đủ dữ liệu nhạy cảm như HR. Duyệt đơn của người mình quản lý, là người duyệt khi quy trình chọn vai trò Ban giám đốc, duyệt nhu cầu tuyển dụng cùng HR. Có trang đầu riêng với số liệu theo kỳ công. Chỉ Admin gán được vai trò này |

Phân quyền gồm quyền chức năng (Xem, Tạo, Sửa, Xóa, Duyệt) và phạm vi dữ liệu 4 mức (Cá nhân, Team, Phòng ban, Toàn hệ thống). Thay đổi quyền có hiệu lực ngay ở lần gọi tiếp theo. Một người có nhiều vai trò thì hợp quyền, phạm vi lấy mức rộng nhất.

### Tiến độ hiện tại

| Module | Trạng thái |
| --- | --- |
| CORE – Core HR & Organization | Đã làm, gồm hợp đồng, tự cập nhật hồ sơ (CORE-05), import hồ sơ (CORE-06), Tài liệu công ty |
| ATT – Attendance & Workforce | Đã làm, gồm API thiết bị chấm công và xác nhận bảng công (ATT-06) |
| LVO – Leave & Onsite | Đã làm, gồm cảnh báo thiếu người khi duyệt (LVO-05) và lịch vắng mặt của team (LVO-06) |
| REC – Recruitment | Đã làm, gồm gợi ý lịch phỏng vấn (REC-04), thư mời và offer (REC-06), báo cáo hiệu quả tuyển dụng (REC-07) |
| AIE – AI Candidate Evaluation | Đã làm AIE-01 đến AIE-05 và báo cáo Chất lượng AI; chưa có báo cáo Vận hành, chưa đo hiệu năng và chất lượng với mô hình thật |
| HOME, SHR | Đã làm: Tổng quan điều hành của Ban giám đốc, báo cáo Nhân sự, Chấm công và OT, Phép và vắng mặt, Tổng quan theo vai trò, Bảng tin, việc cần làm, ai vắng hôm nay, sinh nhật và kỷ niệm, cảnh báo quá tải (SHR-04) |
| AGT – AI HR Agent | Đã làm AGT-01 đến AGT-03: trang Trợ lý AI, thẻ xác nhận khi tạo đơn, hỏi đáp nội quy có trích dẫn, nhật ký trợ lý cho Admin; chưa thử với mô hình thật |

**Chưa làm:** báo cáo Vận hành AI của Admin; định dạng JD và xuất PDF.

---

## 2. Phạm vi chức năng theo module

### 2.1. CORE – Core HR & Organization

**Tổ chức**
- Thông tin công ty (tên, mã số thuế, địa chỉ, điện thoại, email, logo) và cây tổ chức.
- Phòng ban: cấu trúc cha con, trưởng phòng, ngừng hoạt động và kích hoạt lại.
- Chức danh.

**Nhân viên**
- Hồ sơ, tìm kiếm, lọc, hiển thị dạng danh sách, thẻ, cây phòng ban và sơ đồ tổ chức.
- **[Bổ sung]** Các trường thêm vào hồ sơ, đều không bắt buộc: ngày chính thức, Toàn thời gian / Bán thời gian, nơi sinh, quê quán, quốc tịch, dân tộc, tình trạng hôn nhân, ngày và nơi cấp CCCD, địa chỉ thường trú, liên hệ khẩn cấp, trình độ, chuyên ngành, trường.
- **[Bổ sung]** Thâm niên (từ ngày vào làm đến hôm nay hoặc ngày nghỉ việc) và mức hoàn thiện hồ sơ (chỉ HR thấy).
- Điều chuyển phòng ban, chức danh, quản lý trực tiếp: áp dụng ngay hoặc hẹn ngày hiệu lực, hủy điều chuyển chờ hiệu lực, gán quản lý hàng loạt.
- Đổi trạng thái: Đang làm việc, Tạm nghỉ, Đã nghỉ việc.
- **[Bổ sung]** Vòng đời nhân viên khép kín (chủ dự án chốt 19/11/2026):
  - **Đơn xin nghỉ việc:** nhân viên tự gửi ở Đơn từ (ngày nghỉ dự kiến từ hôm nay, lý do, không ràng buộc báo trước). Mặc định duyệt hai cấp Quản lý trực tiếp rồi HR, đổi được ở Quy trình duyệt. Duyệt xong đơn chuyển Đã duyệt và HR nhận thông báo; HR bấm Cho nghỉ việc ở hồ sơ (form điền sẵn ngày và lý do, HR chọn người thay thế theo BR-CORE-12) thì đơn Hoàn thành. HR cho nghỉ việc thẳng khi đơn còn chờ thì đơn tự hủy. Người gửi tự hủy khi đơn còn chờ, đơn đã duyệt chỉ HR hủy.
  - **Khi nghỉ việc có hiệu lực** (đến ngày nghỉ hoặc HR cho nghỉ ngay): tự hủy mọi đơn đang chờ duyệt của người đó (nghỉ phép, OT, Onsite, điều chỉnh chấm công, đổi ca), hủy đơn đã duyệt bắt đầu sau ngày nghỉ (đơn nghỉ phép được hoàn phép; Onsite đi chung thì chỉ bớt người nghỉ việc khỏi đợt), chấm dứt hợp đồng đang hiệu lực đúng ngày nghỉ. Đơn đã duyệt bắt đầu trước hoặc đúng ngày nghỉ giữ nguyên.
  - **Hồ sơ cần hoàn tất:** trang riêng cho HR (Nhân viên / Hồ sơ cần hoàn tất, kèm dòng trên Việc của HR) liệt kê nhân viên đang làm việc chưa có tài khoản, hợp đồng đang hiệu lực, lịch làm việc từ hôm nay hoặc quản lý trực tiếp (Ban giám đốc không bị tính thiếu quản lý). Không làm: đánh giá thử việc, danh sách việc nhận việc và bàn giao khi nghỉ (chủ dự án chốt 19/11/2026).
- Lịch sử thay đổi của nhân viên (chỉ thêm, không sửa, không xóa).
- Không có lương, thuế, bảo hiểm.

**Hợp đồng lao động [Bổ sung]** (tài liệu ban đầu ghi là ngoài phạm vi)
- 3 loại cố định: Thử việc, Xác định thời hạn, Không xác định thời hạn.
- Thông tin: số hợp đồng, ngày ký, hiệu lực, hết hạn, ghi chú nội bộ, file scan. Không có lương.
- Một người không có hai hợp đồng trùng thời gian; ký tiếp là tạo hợp đồng mới.
- HR thêm, sửa, xóa, chấm dứt. Nhân viên chỉ đọc hợp đồng của mình, không thấy ghi chú. Ban giám đốc đọc được. Manager và Admin không xem.
- Nhắc HR một lần trước 30 ngày (cấu hình được) và một lần khi đã hết hạn; chỉ cảnh báo, không tự cho nghỉ việc.
- Hợp đồng không phải thử việc có hiệu lực thì hồ sơ tự thành Chính thức, ngày chính thức theo ngày hiệu lực.

**Nhân viên tự cập nhật hồ sơ (CORE-05) [Bổ sung]**
- Nhân viên đề nghị sửa các trường Cá nhân, Liên hệ, Học vấn, kèm tối đa 3 file minh chứng; trường Công việc vẫn chỉ HR sửa.
- Đề nghị là loại đơn "Cập nhật hồ sơ" thuộc nhóm Đơn nhân sự, duyệt theo Quy trình duyệt (mặc định một cấp HR, HR đổi được); hiện ở Đơn từ và trang hồ sơ. Duyệt xong cấp cuối mới ghi vào hồ sơ và lịch sử, từ chối phải có lý do. Mỗi người chỉ có một đề nghị chờ duyệt.

**Import hồ sơ nhân viên (CORE-06) [Bổ sung]**
- HR nhập từ file .xlsx hoặc .csv theo file mẫu, tối đa 1.000 dòng, 5 MB; xem trước báo lỗi từng dòng, dòng lỗi bỏ qua, dòng hợp lệ vẫn nhập.
- Mặc định tạo luôn tài khoản Employee; chưa cấu hình email thì mật khẩu tạm chỉ hiện một lần cho HR tải về, không lưu trên máy chủ.

**Tài liệu công ty [Bổ sung]** (nguồn văn bản cho AGT-03)
- HR đăng nội quy, quy chế dạng PDF hoặc Word (tối đa 20 MB), có loại, số hiệu, mô tả, ngày hiệu lực. Sửa đổi là thêm phiên bản mới, bản cũ vẫn xem được; HR ngừng áp dụng thì nhân viên không thấy.
- Đăng văn bản hoặc phiên bản mới thì tự đăng một tin trên Bảng tin. Không yêu cầu nhân viên xác nhận đã đọc.

**Tài khoản và phân quyền**
- Đăng nhập bằng email công ty, đăng xuất, đổi mật khẩu, quên mật khẩu, HR hoặc Admin đặt lại mật khẩu, khóa và mở khóa tài khoản, khóa tạm khi sai mật khẩu nhiều lần.
- Vai trò: tạo, sửa, xóa vai trò tự tạo, gán và gỡ vai trò. **[Thay đổi]** 6 vai trò hệ thống, thêm Ban giám đốc.
- Phân quyền chức năng và phạm vi dữ liệu theo từng vai trò.
- Không cấu hình email gửi đi thì mật khẩu tạm và link đặt lại hiện trên màn hình để HR chuyển tay.

### 2.2. ATT – Attendance & Workforce

**Lịch làm việc**
- Working Calendar: ngày nghỉ hàng tuần, khởi tạo ngày lễ theo năm, kỳ nghỉ lễ, nghỉ đặc biệt, làm bù.
- **[Thay đổi]** Ngày lễ ở chế độ Cố định vẫn sinh ca, công bằng định mức, không cần chấm công (nhân viên bán thời gian không được phủ công lễ). Nghỉ đặc biệt vẫn không sinh ca.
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
- **[Thay đổi]** Admin chọn một trong hai cách thu thập chấm công ở Cấu hình chung: chấm công trên hệ thống (nhân viên có trang Chấm công, ẩn tab Import file) hoặc máy chấm công, thiết bị bên thứ 3 (ẩn trang Chấm công, dữ liệu vào bằng File Import hoặc API thiết bị). Onsite vẫn chấm GPS ở cả hai cách.
- **[Bổ sung]** API thiết bị chấm công: máy hoặc phần mềm bên thứ 3 gửi lượt chấm bằng khóa API do Admin tạo, thu hồi; lượt lỗi bị bỏ qua từng dòng.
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

**Xác nhận bảng công (ATT-06) [Bổ sung]**
- HR mở đợt xác nhận cho kỳ đã qua ngày cuối và chưa chốt, đặt hạn (mặc định 3 ngày), nhắc người chưa xác nhận.
- Nhân viên xem số công rồi bấm Xác nhận đúng hoặc Báo ngày sai; HR xử lý và trả lời. Không chặn chốt kỳ, quá hạn không xác nhận thì coi như đồng ý. Trong đợt này nhân viên tạo được đơn điều chỉnh cho ngày của kỳ dù đã quá hạn.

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

**Hỗ trợ duyệt và lịch team [Bổ sung]**
- Cảnh báo thiếu người khi duyệt (LVO-05): HR đặt ngưỡng số người tối thiểu theo phòng ban, cho mọi ca hoặc từng ca. Khi duyệt đơn nghỉ, Onsite, đổi ca, người duyệt thấy từng ngày số người còn làm, ai vắng, đơn khác trùng ngày. Chỉ cảnh báo, không chặn duyệt.
- Lịch vắng mặt của team (LVO-06): lịch tháng gộp nghỉ phép, Onsite và đơn đang chờ. Employee thấy phòng mình, Manager thấy team, HR và Ban giám đốc thấy cả công ty. Đồng nghiệp chỉ thấy loại vắng mặt, không thấy lý do. Form tạo đơn hiện ai đã vắng trong các ngày chọn.

**Địa điểm làm việc**
- Quản lý địa điểm (tên, địa chỉ, tọa độ, bán kính 50 đến 1000 m); chuyển địa chỉ thành tọa độ bằng OpenStreetMap Nominatim; kiểm tra và xác nhận trên bản đồ, đặt ghim tay khi không có mạng.
- **[Bổ sung]** Đánh dấu địa điểm "Dùng để chấm công hằng ngày".

**Onsite và GPS**
- Yêu cầu Onsite (thời gian, địa điểm, mục đích, nhiều người tham gia), sửa, hủy, thêm bớt người, duyệt hoặc từ chối.
- GPS Check-in / Check-out tại địa điểm Onsite đã duyệt; xác thực tọa độ, khoảng cách, thời gian, độ chính xác; lưu bằng chứng GPS cả khi không hợp lệ; nhắc check-in trước giờ vào ca.
- Theo dõi tham gia Onsite của từng người theo ngày, xuất Excel.

### 2.4. REC – Recruitment

- Nhu cầu tuyển dụng: tạo, sửa, hủy, duyệt hoặc từ chối. **[Bổ sung]** Ban giám đốc duyệt cùng HR, ai duyệt trước cũng được.
- Vị trí tuyển dụng: mở từ nhu cầu đã duyệt hoặc mở mới, soạn JD, hạn nhận hồ sơ, người phụ trách, trạng thái Nháp, Đang tuyển, Tạm dừng, Đã đóng. **[Bổ sung]** Hình thức Toàn thời gian / Bán thời gian, nơi làm việc, mức lương từ đến (trống là Thỏa thuận), kinh nghiệm, trình độ tối thiểu. JD là văn bản thường, không có định dạng.
- Bộ tiêu chí của vị trí (mức yêu cầu, loại Bắt buộc / Ưu tiên, trọng số), sao chép từ vị trí khác.
- Ứng viên và hồ sơ ứng tuyển: thêm mới, thêm vào vị trí khác, sửa, tìm kiếm và lọc, ẩn danh sau thời hạn lưu dữ liệu. **[Thay đổi]** Hai ô đồng ý: xử lý cho đợt tuyển này (bắt buộc) và lưu hồ sơ cho cơ hội sau (tùy chọn); không đồng ý lưu thì ẩn danh, xóa CV và dữ liệu AI 30 ngày sau khi Loại/Rút (Luật 91/2025/QH15); kho hồ sơ AIE-04 chỉ gồm người đồng ý lưu. **[Bổ sung]** Thêm các trường không bắt buộc: ngày sinh, giới tính, địa chỉ, công ty và chức danh hiện tại, số năm kinh nghiệm, trình độ, trường, chuyên ngành, lương mong muốn, ngày có thể đi làm, link hồ sơ. Ngày sinh, địa chỉ, lương mong muốn, link chỉ HR thấy.
- CV: upload, thay phiên bản mới (giữ bản cũ), xem trực tiếp, upload hàng loạt tối đa 10 file mỗi lần (hồ sơ "Chờ xác nhận", HR kiểm tra rồi xác nhận).
- Phỏng vấn: lịch theo vòng, đổi lịch, đổi người, hủy, lịch tuần, ghi kết quả vòng, đánh dấu vắng, nhắc lịch.
- **[Thay đổi]** Phiếu phỏng vấn 4 phần (Khung năng lực, Câu hỏi chung, Câu hỏi riêng, Kết luận) do HR tạo và giao cho từng người phỏng vấn; người phỏng vấn sửa câu hỏi trước giờ phỏng vấn, chấm 1 đến 5 kèm bằng chứng hoặc "Chưa đánh giá được", nộp thì khóa; mở lại phiếu có lý do; HR chốt vòng khi thiếu phiếu phải ghi lý do; bảng tổng hợp. Người còn phiếu chưa nộp chưa thấy điểm của hồ sơ đó.
- **[Bổ sung]** Câu hỏi chung của vị trí và cờ "Chỉ PV" cho tiêu chí chỉ đánh giá khi phỏng vấn (AI chấm CV bỏ qua).
- **[Bổ sung]** Tag kết quả Đạt / Không đạt / Cân nhắc tách khỏi giai đoạn hồ sơ: ở Phỏng vấn lấy theo kết quả vòng HR chốt, ở Sàng lọc HR tự đặt; chuyển giai đoạn thì xóa; lọc được ở trang Ứng viên.
- Pipeline dạng Kanban hoặc bảng, chuyển giai đoạn, kết luận Loại hoặc Rút, mở lại hồ sơ, chuyển thành nhân viên CORE.
- **[Bổ sung] Gợi ý lịch phỏng vấn (REC-04):** form tạo hoặc đổi lịch gợi ý khung giờ trong 7 ngày tới mà mọi người phỏng vấn cùng rảnh (theo ca, đơn nghỉ, Onsite, các vòng đã lên lịch).
- **[Bổ sung] Thư mời phỏng vấn và thư mời nhận việc (REC-06):** HR xem và sửa từng thư trước khi gửi; thư mời phỏng vấn kèm lịch .ics; thư nhận việc không có lương. Ứng viên mở link không cần đăng nhập để Nhận việc hoặc Từ chối; nhận thì hồ sơ tự sang Đã tuyển.
- **[Bổ sung] Báo cáo hiệu quả tuyển dụng (REC-07):** cho HR và Ban giám đốc, lọc theo khoảng ngày và vị trí: phễu 5 giai đoạn, thời gian tuyển trung bình, tỷ lệ nhận offer, nguồn ứng viên, lý do loại hoặc rút, điểm AI theo kết quả tuyển.

### 2.5. AIE – AI Candidate Evaluation

- **Đọc và trích xuất CV:** PDF, DOCX sang văn bản, OCR trang scan (tiếng Việt, tiếng Anh) chạy trong máy chủ, trích xuất hồ sơ có cấu trúc (học vấn, kinh nghiệm, kỹ năng, chứng chỉ, ngôn ngữ). **[Thay đổi]** OCR không khai báo như một mô hình riêng; chỉ khai báo mô hình LLM và Embedding.
- **Phân tích JD:** gợi ý bộ tiêu chí từ JD, HR chọn dòng đưa vào bộ tiêu chí. **[Thay đổi]** Vị trí chưa có bộ tiêu chí thì HR tạo từ JD, sửa trọng số rồi Lưu và phân tích.
- **[Bổ sung] Tóm tắt ứng viên:** mỗi CV có bản tóm tắt 3 đến 5 dòng; email, số điện thoại, công ty và chức danh hiện tại, số năm kinh nghiệm, trình độ, trường, chuyên ngành đọc từ CV điền vào ô còn trống của hồ sơ, không ghi đè điều HR đã nhập.
- **[Thay đổi] Thêm ứng viên có AI đọc CV:** một nút Thêm ứng viên; HR chọn CV, AI đọc và điền sẵn form, HR kiểm tra, tích đồng ý rồi lưu, hồ sơ vào cột Mới và AI tự chấm. HR vẫn tự nhập được toàn bộ. Hủy sau khi AI đã đọc thì xóa hẳn hồ sơ tạm và file CV.
- **[Thay đổi] Tự động đánh giá:** mặc định bật, Admin tắt được; khi tắt, HR bấm Phân tích.
- **Đối chiếu và chấm điểm:** kết luận mức đáp ứng từng tiêu chí kèm bằng chứng và lý do, tính điểm tổng theo trọng số, cảnh báo tiêu chí bắt buộc, chạy lại một hồ sơ hoặc cả vị trí. **[Thay đổi]** Mỗi tiêu chí đọc cả CV đã che (CV trên 6.000 từ mới lọc đoạn theo vector); bằng chứng theo số dòng; "Không đáp ứng" phải có dòng chứng minh, CV không nhắc tới là "Không đủ thông tin" (vẫn 0 điểm). **[Bổ sung]** Độ phủ "Có dữ liệu x/y tiêu chí" và cờ "Cần xác minh".
- **[Thay đổi] Bảng tổng hợp ứng viên:** tab Xếp hạng AI tổng hợp mọi hồ sơ của vị trí, mỗi tiêu chí một cột mức đáp ứng, kèm kinh nghiệm, học vấn, công việc hiện tại; lọc giai đoạn, cảnh báo; xuất Excel. So sánh ngay trên bảng; bỏ hộp so sánh 2 đến 4 ứng viên.
- **Giải thích:** tóm tắt, điểm mạnh, điểm yếu, tiêu chí chưa đáp ứng, bằng chứng trong CV.
- **Xem xét của HR:** điều chỉnh mức đáp ứng kèm lý do, xác nhận, mở lại, xem lịch sử các lượt đánh giá. Kết quả chỉ để tham khảo, HR quyết định cuối cùng.
- **[Bổ sung] Câu hỏi phỏng vấn riêng (AIE-03):** HR bấm Tạo câu hỏi; tiêu chí Một phần, Không đáp ứng, Không đủ thông tin được 1 đến 2 câu xác minh. HR chọn, sửa, gán vào vòng phỏng vấn; Interviewer thấy câu hỏi trong phiếu nhưng không biết do AI soạn.
- **[Bổ sung] Gợi ý ứng viên từ kho hồ sơ (AIE-04):** HR bấm Tìm trong kho hồ sơ ở vị trí Đang tuyển; hệ thống lấy tối đa 5 ứng viên đã Loại hoặc Rút ở vị trí khác, chấm nhanh theo tiêu chí vị trí mới. Thêm vào vị trí phải được HR xác nhận ứng viên đồng ý.
- **[Bổ sung] Tổng hợp phiếu phỏng vấn (AIE-05):** HR bấm Tổng hợp theo một vòng hoặc mọi vòng; mô hình chỉ viết đoạn tóm tắt, người phỏng vấn được gọi bằng chữ cái. Tiêu chí chấm lệch nhau và so sánh với điểm AI chấm CV do code tính. Chỉ HR và Ban giám đốc xem.
- **Cấu hình mô hình (Admin):** khai báo mô hình LLM, Embedding theo chuẩn OpenAI (Ollama, vLLM hoặc dịch vụ thương mại), kiểm tra kết nối, chọn mô hình đang dùng, nhật ký xử lý.
- **Bảo vệ dữ liệu:** ẩn thông tin cá nhân trước khi chấm; chỉ gửi CV ra dịch vụ bên ngoài khi Admin cho phép. **[Thay đổi]** Với dịch vụ bên ngoài, code che thông tin cá nhân (cả CCCD) ngay sau khi đọc file, trước bước trích xuất. Xóa dữ liệu AIE khi ứng viên bị ẩn danh.
- **Vận hành:** tự đánh giá khi có CV mới, hàng đợi, số lượt song song, thử lại khi lỗi, thời gian tối đa mỗi lượt, bảng quy đổi mức đáp ứng sang điểm, đều cấu hình được. **[Thay đổi]** Tự đánh giá mặc định tắt: thêm CV chỉ lưu CV, HR bấm Phân tích ở hồ sơ hoặc ở bảng xếp hạng.
- **Báo cáo:** Chất lượng AI (tỷ lệ tiêu chí bị HR điều chỉnh, tỷ lệ "Không đủ thông tin", theo vị trí và theo tiêu chí) cho HR và Ban giám đốc đã có. Báo cáo Vận hành cho Admin chưa làm.

### 2.6. AGT – AI HR Agent

**Trạng thái: đã làm (13/12/2026).** Trợ lý AI tương tác bằng ngôn ngữ tự nhiên, giữ nguyên phạm vi của đề cương. **[Thay đổi]** Phạm vi rút xuống còn 3 chức năng (chủ dự án chốt 18/11/2026): bỏ AGT-04 (hỏi số liệu bằng lời) và AGT-05 (tin tóm tắt chủ động). Số liệu đã có ở các báo cáo và trang Tổng quan; việc cần làm đã có ở Tổng quan, hộp việc cần duyệt và cảnh báo quá tải. Danh sách chức năng:

| Mã | Chức năng | Mô tả ngắn |
| --- | --- | --- |
| AGT-01 | Hội thoại và tra cứu theo quyền | Hỏi bằng tiếng Việt, giữ ngữ cảnh; tra nhân viên, công, phép, OT, Onsite, tuyển dụng trong phạm vi được cấp |
| AGT-02 | Thực hiện nghiệp vụ có xác nhận | Tạo đơn nghỉ, OT, điều chỉnh chấm công sau khi người dùng xác nhận; Admin xem nhật ký trợ lý |
| AGT-03 | Hỏi đáp nội quy công ty | Trả lời kèm trích dẫn mục văn bản, lấy từ Tài liệu công ty ở CORE; nối sang tạo đơn |

Tính chất chung:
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

- **Loại đơn (13/12/2026):** chia 3 nhóm: Đơn vắng mặt (nghỉ phép, Onsite), Đơn sửa công (điều chỉnh chấm công, đổi ca, OT, đi muộn / về sớm), Đơn nhân sự (xin nghỉ việc, cập nhật hồ sơ). HR tạo loại đơn mới ở cả 3 nhóm; mỗi loại dựa trên một loại gốc (khi duyệt xử lý như loại gốc) và chọn một quy trình duyệt. Loại nghỉ vẫn có thuộc tính riêng (có lương, trừ phép...). Mỗi loại gốc có một loại hệ thống luôn dùng được.
- **Quy trình duyệt (13/12/2026):** danh mục quy trình có tên do HR tạo, từ 1 đến 5 cấp đi lần lượt. Mỗi cấp có một hoặc nhiều người duyệt: Quản lý trực tiếp, Quản lý cấp trên, Trưởng phòng, một vai trò (ai có vai trò đó duyệt cũng được) hoặc một người cụ thể; cấp nhiều người chọn "Một người duyệt là đủ" hoặc "Tất cả cùng duyệt" (một người từ chối là đơn bị từ chối ngay). Mỗi loại gốc có quy trình mặc định: 1 cấp Quản lý trực tiếp; riêng xin nghỉ việc 2 cấp Quản lý trực tiếp, HR; cập nhật hồ sơ 1 cấp HR.
- Người duyệt là chính người gửi thì bỏ qua; thiếu quản lý hoặc trưởng phòng, người cụ thể đã nghỉ việc, vai trò chưa ai giữ thì HR duyệt.
- **Yêu cầu bổ sung:** đơn vẫn ở trạng thái Chờ duyệt, gắn nhãn "Chờ bổ sung" cho tới khi người gửi bổ sung.
- Từ chối bắt buộc có lý do. Đơn chờ duyệt quá 2 ngày làm việc thì nhắc người duyệt.
- **Đơn đi muộn, về sớm [Bổ sung] (13/12/2026):** nhân viên chọn ngày, ca, đi muộn hoặc về sớm và số phút; tạo trước được, tạo sau theo hạn tạo yêu cầu điều chỉnh. HR cấu hình số đơn tối đa mỗi kỳ (mặc định 3) và số phút tối đa mỗi đơn (mặc định 60). Đơn được duyệt thì số phút đăng ký không bị tính muộn / sớm, không trừ công; muộn hơn số phút đăng ký thì phần dư vẫn tính.
- Mọi loại đơn đi qua cùng một bộ duyệt: đơn quản lý tạo OT cho nhân viên, HR điều chỉnh chấm công trực tiếp, HR tạo đơn nghỉ hộ được duyệt luôn và ghi vào lịch sử duyệt. Nút Hủy đơn theo chính sách hủy của từng loại gốc. Chốt kỳ công thì mọi đơn còn chờ duyệt trong kỳ chuyển Hết hạn.
- **Phép năm:** tạo đơn nghỉ trừ phép năm thì số ngày được tạm giữ ngay; duyệt thì trừ hẳn, từ chối hoặc hủy thì hoàn lại. Phép khả dụng đã trừ phần tạm giữ, nên khi các đơn chờ duyệt đã giữ hết phép thì không gửi được đơn mới.
- **Giao diện [Thay đổi]:** một module **Đơn từ** gồm Đơn từ (mọi loại đơn của 3 nhóm chung một danh sách và một nút Tạo đơn từ), OT, Onsite, Quỹ phép; Loại đơn và Quy trình duyệt nằm ở Cấu hình. Duyệt đơn ở tab "Cần tôi duyệt". Chỉ gộp ở giao diện; dữ liệu và quy tắc vẫn thuộc LVO và ATT.
- Không làm: rẽ nhánh theo điều kiện, SLA, người theo dõi, thảo luận.

---

### Hình thức làm việc [Bổ sung] (13/12/2026)

- Hồ sơ có trường Hình thức làm việc: Toàn thời gian hoặc Bán thời gian (HR sửa, áp dụng theo giá trị hiện tại).
- Bán thời gian làm theo lịch được thiết lập, vẫn đổi ca, OT, gửi đơn như thường nhưng **tính theo ca**: chỉ ca có chấm công mới tính 1 ca; mọi loại nghỉ là 0 ca; ca chuẩn theo lịch trừ ngày lễ.
- Bán thời gian: ngày lễ không được phủ công (có chấm thì tính như ngày thường); không trừ công đi muộn, về sớm; không có phép năm (chuyển từ toàn thời gian sang thì số dư bị khóa); giới hạn OT tháng, năm riêng.
- Bảng công và báo cáo hiện ca cho bán thời gian, công cho toàn thời gian, dòng tổng tách riêng; có lọc theo hình thức. Tổng quan điều hành chỉ tính công của toàn thời gian.

## 4. Tính năng dùng chung

| Tính năng | Phạm vi |
| --- | --- |
| Thông báo | Trong ứng dụng và email, theo các mã NTF của từng module. **[Bổ sung]** Thông báo của chuỗi duyệt (NTF-APPROVAL). Không cấu hình SMTP thì thư lưu ở bảng `email_outbox` và in ra console. NTF-REC-07 gốc được thay bằng NTF-AIE-01 và NTF-AIE-02; mã NTF-REC-07 và NTF-REC-08 nay dùng cho thư offer (ứng viên phản hồi, hết hạn). Các mã mới của nhóm E: NTF-CORE-06 đến NTF-CORE-08, NTF-ATT-07 đến NTF-ATT-09, NTF-SHR-04. NTF-REC-09: được giao phiếu phỏng vấn hoặc phiếu được HR mở lại |
| Nhật ký thao tác | Ghi người thực hiện, thời điểm, IP, đối tượng, giá trị cũ và mới cho các thao tác quan trọng; có màn hình xem |
| Quản lý file | Ảnh đại diện, logo, CV nhiều phiên bản, file import và kết quả, file scan hợp đồng, ảnh chấm công, đính kèm đơn nghỉ |
| Cấu hình chung | Trang Cấu hình chung theo nhóm cho từng module |
| Trang Tổng quan theo vai trò **[Bổ sung]** | Mỗi vai trò một phần riêng: Ban giám đốc (Tổng quan điều hành: 8 chỉ số gồm tổng nhân sự, tỷ lệ nghỉ việc, công / định mức, OT bình quân, tỷ lệ vắng, vị trí đang mở, hợp đồng hết hạn trong 90 ngày, đơn chờ duyệt quá hạn; so với kỳ trước và bảng phòng ban × chỉ số), HR (hôm nay, ai vắng, việc của HR, tuyển dụng), Manager (duyệt đơn, team hôm nay, cảnh báo quá tải), Interviewer (lịch phỏng vấn), Của tôi (chấm công, việc cần làm, công tháng), Admin (tài khoản, nhật ký). Người nhiều vai trò thấy các phần gộp trên một trang, sắp theo vai trò chính; khối dùng chung chỉ hiện một lần |
| Bảng tin nội bộ (HOME-01) **[Bổ sung]** | HR đăng, sửa, gỡ, ghim tin; gửi cả công ty hoặc một số phòng ban; đặt ngày hết hiển thị; HR xem ai chưa đọc. Đính kèm ảnh, PDF, Word, Excel (tối đa 5 file, mỗi file 10 MB). Không xác nhận đã đọc từng người, không gửi riêng từng cá nhân |
| Việc cần làm, ai vắng hôm nay, sinh nhật (HOME-02, 03, 04) **[Bổ sung]** | Việc cần làm của chính mình (ngày thiếu chấm công, đơn bị yêu cầu bổ sung, bảng công chờ xác nhận, phiếu phỏng vấn chưa nộp). Ai vắng hôm nay theo phạm vi quyền. Sinh nhật, kỷ niệm năm làm việc, người mới 30 ngày, toàn công ty. Đều chạy bằng quy tắc, không dùng AI |
| Cảnh báo quá tải (SHR-04) **[Bổ sung]** | OT gần chạm giới hạn, làm liên tục nhiều ngày, phép năm trước sắp hết hạn; ngưỡng HR cấu hình. Hiện trên Tổng quan và báo nhân viên, quản lý trực tiếp một lần mỗi lần chạm ngưỡng |
| Hộp việc cần duyệt **[Bổ sung]** | Gom đơn chờ duyệt và nhu cầu tuyển dụng theo đúng người duyệt, hiện số đơn cạnh tên mục menu |
| Báo cáo **[Bổ sung]** | Mục Báo cáo trên menu có 3 tab, tính theo kỳ công (Phép theo năm), phạm vi theo quyền: **Nhân sự** (HR, Ban giám đốc): quân số đầu kỳ, cuối kỳ, vào, nghỉ, điều chuyển, tỷ lệ nghỉ việc theo phòng, cơ cấu phòng ban, Toàn thời gian / Bán thời gian, thâm niên, danh sách người vào và nghỉ, hợp đồng và thử việc hết hạn trong 90 ngày. **Chấm công và OT** (HR, Ban giám đốc, Manager team): mỗi người một dòng gồm công định mức, thực tế, muộn, sớm, thiếu chấm công, vắng, công theo loại đơn, OT đã duyệt và thực tế, OT lũy kế so với giới hạn, tô màu người gần chạm giới hạn, dòng tổng theo phòng, xuất Excel. **Phép và vắng mặt** (như trên): số dư từng người, phép chuyển năm sắp hết hạn, biểu đồ ngày nghỉ theo tháng và loại đơn kể cả Onsite. Báo cáo tuyển dụng (REC-07) và Chất lượng AI nằm ở menu Tuyển dụng. Chưa có báo cáo vận hành AI |

---

## 5. Giao diện

**[Bổ sung]** Menu dạng cây drill-down; các trang cùng chủ đề gộp thành tab (Bảng công, Tuyển dụng, Thiết lập chấm công, Thiết lập đơn từ, Tài khoản và phân quyền). Mục "Của tôi" gom việc cá nhân: Chấm công (chỉ khi dùng chấm công trên hệ thống), Công của tôi, Quỹ phép của tôi, Hồ sơ của tôi. Mọi vai trò có thêm Bảng tin và Tài liệu. Mục "Chấm công" trên menu dành cho quản lý thông tin chấm công. Giao diện tiếng Việt, dùng được trên điện thoại; thanh đáy gồm 4 việc nhân viên làm nhiều nhất (Tổng quan, Công, Đơn từ, Onsite).

---

## 6. Ngoài phạm vi

| Hạng mục | Ghi chú |
| --- | --- |
| Lương, thuế, bảo hiểm, phiếu lương, tiền OT | Đề cương mục 3.3. Hồ sơ nhân viên và hợp đồng đều không có lương |
| Phần cứng chấm công, nhận diện khuôn mặt, vân tay, tích hợp trực tiếp nhiều dòng máy | Máy chấm công vào hệ thống qua File Import |
| Theo dõi vị trí liên tục | Chỉ xác thực lúc bấm Check-in hoặc Check-out |
| Workflow Builder, Rule Engine tổng quát | Chỉ có danh mục quy trình duyệt nhiều cấp, mỗi loại đơn chọn một quy trình; không rẽ nhánh theo điều kiện |
| AI tự quyết định tuyển dụng | AIE chỉ tham khảo; AGT chỉ làm các nghiệp vụ và nhóm dữ liệu xác định trước |
| Chấm công Online ngoài bán kính, quỹ phép Online theo thâm niên, nhóm phép, làm bù, nghỉ theo giờ | Có trong "Tài liệu nghiệp vụ HRM" nhưng không lấy |
| Người theo dõi, thảo luận, SLA trên đơn | Như trên |
| Bảng công: lọc theo văn phòng, khu vực; nút Đổi, Chuyển, Trả ca; xuất Excel theo ngày; cuộn ảo | Như trên |
| Xác nhận đã đọc văn bản và tin, gửi tin Bảng tin riêng từng người | Bảng tin chỉ gửi cả công ty hoặc theo phòng ban; HR chỉ xem ai chưa đọc tin |
| Ứng dụng di động riêng | Chỉ web responsive |

---

## 7. Ràng buộc và giả định

- Tọa độ chấm công do trình duyệt gửi lên nên không phát hiện được ứng dụng giả vị trí; muốn chặt hơn thì HR bật thêm giới hạn IP.
- Trình duyệt chỉ cấp vị trí cho trang HTTPS hoặc `localhost`, nên khi vận hành thật phải đặt hệ thống sau HTTPS.
- Sửa cấu hình ca (giờ, số lần chấm) không lưu theo lịch sử: ngày đã tính giữ kết quả cũ, nhưng nếu ngày đó bị tính lại thì dùng cấu hình mới. Nên chốt kỳ công trước khi đổi cấu hình lớn.
- Chất lượng đánh giá của AIE và trả lời của AGT phụ thuộc mô hình AI do quản trị viên cấu hình.

---

## 8. Kiến trúc tóm tắt

Monolith TypeScript: một repo, một process, một database PostgreSQL. Back-end Express 5, Drizzle ORM; front-end React 19, Vite, shadcn/ui. Các module `core`, `att`, `lvo`, `rec`, `aie`, `home` phụ thuộc một chiều (`shared ← core ← att ← lvo`, `core ← rec ← aie`, `home` đọc từ tất cả); chiều ngược lại đi qua port và event trong process. AGT là module tầng trên: mỗi module khai báo công cụ của mình, AGT gọi các công cụ đó với quyền của người đang chat.
