# Onroll – Phạm vi hệ thống hiện tại

Tài liệu này mô tả phạm vi của hệ thống Onroll (tên sản phẩm chốt 22/12/2026; tên mã nguồn, thư mục và cơ sở dữ liệu vẫn là HRM) sau các điều chỉnh so với bộ tài liệu ban đầu (Đề cương dự án và đặc tả các module CORE, ATT, LVO, REC, AIE). Mục nào khác tài liệu ban đầu đều được đánh dấu **[Thay đổi]** hoặc **[Bổ sung]**. Cập nhật ngày 02/01/2027, gồm cả các chức năng nhóm E (CORE-05, CORE-06, ATT-06, LVO-05, LVO-06, REC-04, REC-06, REC-07, HOME-01 đến HOME-04, SHR-04), AIE-03, AIE-04, AIE-05, và các thay đổi từ 17/12 đến 22/12/2026: chấm công làm từ xa và Hybrid, luồng thư mời nhận việc có duyệt và có lương, đơn từ cấu hình được (rẽ nhánh cấp duyệt, Đơn đề xuất, trình dựng form có phiên bản, mọi loại đơn dùng form HR dựng), nhóm Địa điểm làm việc, Dịch vụ nhân sự, Làm thêm giờ để bù, hủy điều chỉnh công đã duyệt, màn quản lý loại đơn mới, giới hạn phạm vi của Trợ lý AI, yêu cầu tuyển dụng có JD và tiêu chí; các thay đổi từ 24/12/2026 đến 02/01/2027: quy trình duyệt nằm trong từng loại đơn, hỏi báo cáo bằng lời, quy tắc chấm CV, tiếng Anh, bổ sung nghiệp vụ nhân sự và các quy tắc ở mục "Rà soát nghiệp vụ". Từ ngữ theo `Thuật ngữ hệ thống.md`.

---

## 1. Mục tiêu và đối tượng

Hệ thống quản lý nhân sự cho doanh nghiệp vừa và nhỏ tại Việt Nam: quản lý hồ sơ và tổ chức, chấm công, nghỉ phép và công tác, tuyển dụng, có AI hỗ trợ đánh giá ứng viên và trợ lý AI cho nghiệp vụ HR.

### Vai trò người dùng

| Vai trò | Phạm vi sử dụng |
| --- | --- |
| System Admin | **[Thay đổi]** Toàn quyền hệ thống (chốt 13/12/2026): mọi chức năng, toàn công ty, thấy dữ liệu nhạy cảm và làm được mọi việc của HR; quyền này không sửa được. Vẫn không tự duyệt đơn, không tự sửa công và phép của mình. Việc chính là tài khoản, vai trò, cấu hình, mô hình AI |
| HR | Hồ sơ nhân viên, tổ chức, chấm công, nghỉ phép, tuyển dụng, báo cáo. **[Bổ sung]** Hợp đồng lao động, loại đơn kèm quy trình duyệt của từng loại, tạo hộ đơn nghỉ cho nhân viên |
| Manager | Quản lý nhân viên trong team: duyệt đơn, xem tình hình đội, tạo yêu cầu tuyển dụng. **[Bổ sung]** Trưởng phòng đang tuyển chốt kết quả vòng phỏng vấn cùng HR và mặc định là người duyệt thư mời nhận việc. Tạo yêu cầu tuyển dụng kèm JD nháp rồi xác nhận JD và tiêu chí do HR lập |
| Employee | Hồ sơ cá nhân, chấm công, công, tạo đơn. **[Bổ sung]** Quỹ phép của tôi; xem hợp đồng của mình |
| Người phỏng vấn (nhân viên được phân vào vòng, không phải vai trò riêng) | Xem hồ sơ ứng viên được phân công, nhận phiếu đánh giá phỏng vấn HR giao, sửa câu hỏi, chấm và nộp phiếu |
| **Ban giám đốc** **[Bổ sung]** | Vai trò hệ thống thứ 6 (thay quy định "5 vai trò hệ thống"). Xem toàn công ty, chỉ đọc, đọc đủ dữ liệu nhạy cảm như HR. Duyệt đơn của người mình quản lý, là người duyệt khi quy trình chọn vai trò Ban giám đốc, duyệt yêu cầu tuyển dụng cùng HR. Có trang đầu riêng với số liệu theo kỳ công. Chỉ Admin gán được vai trò này |

Phân quyền gồm quyền chức năng (Xem, Tạo, Sửa, Xóa, Duyệt) và phạm vi dữ liệu 4 mức (Cá nhân, Team, Phòng ban, Toàn hệ thống). Thay đổi quyền có hiệu lực ngay ở lần gọi tiếp theo. Một người có nhiều vai trò thì hợp quyền, phạm vi lấy mức rộng nhất.

### Tiến độ hiện tại

| Module | Trạng thái |
| --- | --- |
| CORE – Core HR & Organization | Đã làm, gồm hợp đồng, tự cập nhật hồ sơ (CORE-05), import hồ sơ (CORE-06), Tài liệu công ty |
| ATT – Attendance & Workforce | Đã làm, gồm API thiết bị chấm công và xác nhận bảng công (ATT-06) |
| LVO – Leave & công tác | Đã làm, gồm cảnh báo thiếu người khi duyệt (LVO-05) và lịch vắng mặt của team (LVO-06) |
| Đơn từ cấu hình được **[Bổ sung]** | Đã làm rẽ nhánh cấp duyệt, Đơn đề xuất, trình dựng form có điều kiện hiện/ẩn, phiên bản form, liên kết trường với nghiệp vụ. Mọi đơn gốc đã chuyển sang form HR dựng (trừ Cập nhật hồ sơ và Thư mời nhận việc không có form); cột trường cũ đã bỏ. 22/12 thêm nhóm Địa điểm làm việc cho công tác, đơn gốc Dịch vụ nhân sự, Làm thêm giờ để bù, hủy điều chỉnh công đã duyệt, Công tác cho nhân viên dưới quyền xét từng người, màn quản lý loại đơn mới, sửa công tác đang chờ theo form |
| REC – Recruitment | Đã làm, gồm gợi ý lịch phỏng vấn (REC-04), thư mời phỏng vấn và nhận việc có duyệt (REC-06), email từ chối, báo cáo hiệu quả tuyển dụng (REC-07), yêu cầu tuyển dụng có JD và tiêu chí (22/12). Các bước soạn JD và xác nhận là trạng thái phụ của Chờ duyệt |
| AIE – AI Candidate Evaluation | Đã làm AIE-01 đến AIE-05; không có báo cáo Chất lượng AI và Vận hành. Đã đo chất lượng chấm với Gemini trên bộ 10 CV có đáp án, chưa đo hiệu năng (thời gian xử lý, số lượt gọi) |
| HOME, SHR | Đã làm: Tổng quan điều hành của Ban giám đốc, báo cáo Nhân sự, Chấm công và làm thêm giờ, Phép và vắng mặt (có mục Làm việc ngoài văn phòng, ba chế độ xem Bảng, Biểu đồ, Pivot), Tổng quan theo vai trò, Bảng tin, việc cần làm, ai vắng hôm nay, sinh nhật và kỷ niệm, cảnh báo quá tải (SHR-04) |
| AGT – AI HR Agent | Đã làm AGT-01 đến AGT-03 và hỏi báo cáo bằng lời (mở lại 25/12/2026): trang Trợ lý AI, thẻ xác nhận khi tạo đơn, hỏi đáp nội quy có trích dẫn, nhật ký trợ lý cho Admin. Đã chạy với Gemini (16/12: 16/16 câu nội quy đúng; bộ 33 câu đánh giá đạt 29/33 ở bản lời nhắc agt-3) |

**Chưa làm:** báo cáo Vận hành AI của Admin; định dạng JD và xuất PDF; thử với mô hình tự cài (Ollama, vLLM); trang công khai cho ứng viên tự nộp CV, xác nhận lịch, thương lượng lương (để hướng phát triển).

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
- **[Bổ sung]** Hình thức làm việc của nhân viên (17/12/2026): Tại văn phòng (mặc định), Từ xa, Hybrid; HR sửa trên hồ sơ hoặc nhập bằng file Excel. Cách chấm công của từng chế độ xem mục 2.2.
- Điều chuyển phòng ban, chức danh, quản lý trực tiếp: áp dụng ngay hoặc hẹn ngày hiệu lực, hủy điều chuyển chờ hiệu lực, gán quản lý hàng loạt.
- Đổi trạng thái: Đang làm việc, Tạm nghỉ, Đã nghỉ việc.
- **[Bổ sung]** Vòng đời nhân viên khép kín (chủ dự án chốt 19/11/2026):
  - **Đơn xin nghỉ việc:** nhân viên tự gửi ở Đơn từ (ngày nghỉ dự kiến từ hôm nay, lý do, không ràng buộc báo trước). Mặc định duyệt hai cấp Quản lý trực tiếp rồi HR, đổi được ở tab Quy trình duyệt của loại đơn. Duyệt xong đơn chuyển Đã duyệt và HR nhận thông báo; HR bấm Xác nhận nghỉ việc ở hồ sơ (form điền sẵn ngày và lý do, HR chọn người thay thế theo BR-CORE-12) thì đơn Hoàn thành. HR xác nhận nghỉ việc thẳng khi đơn còn chờ thì đơn tự hủy. Người gửi tự hủy khi đơn còn chờ, đơn đã duyệt chỉ HR hủy.
  - **Khi nghỉ việc có hiệu lực** (đến ngày nghỉ hoặc HR cho nghỉ ngay): tự hủy mọi đơn đang chờ duyệt của người đó (nghỉ phép, làm thêm giờ, công tác, điều chỉnh chấm công, đổi ca), hủy đơn đã duyệt bắt đầu sau ngày nghỉ (đơn nghỉ phép được hoàn phép; công tác đi chung thì chỉ bớt người nghỉ việc khỏi đợt), chấm dứt hợp đồng đang hiệu lực đúng ngày nghỉ. Đơn đã duyệt bắt đầu trước hoặc đúng ngày nghỉ giữ nguyên.
  - **Hồ sơ cần hoàn tất:** trang riêng cho HR (Nhân viên / Hồ sơ cần hoàn tất, kèm dòng trên Việc của HR) liệt kê nhân viên đang làm việc chưa có tài khoản, hợp đồng đang hiệu lực, lịch làm việc từ hôm nay hoặc quản lý trực tiếp (Ban giám đốc không bị tính thiếu quản lý). Không làm: đánh giá thử việc, danh sách việc nhận việc và bàn giao khi nghỉ (chủ dự án chốt 19/11/2026).
- Lịch sử thay đổi của nhân viên (chỉ thêm, không sửa, không xóa).
- Không có lương, thuế, bảo hiểm.

**Hợp đồng lao động [Bổ sung]** (tài liệu ban đầu ghi là ngoài phạm vi)
- 3 loại cố định: Thử việc, Xác định thời hạn, Không xác định thời hạn.
- Thông tin: số hợp đồng, ngày ký, hiệu lực, hết hạn, ghi chú nội bộ, file scan. Không có lương.
- Một người không có hai hợp đồng trùng thời gian; ký tiếp là tạo hợp đồng mới.
- HR thêm, sửa, xóa, chấm dứt. Nhân viên chỉ đọc hợp đồng của mình, không thấy ghi chú. Ban giám đốc đọc được. Admin làm được như HR, Manager không xem.
- Nhắc HR một lần trước 30 ngày (cấu hình được) và một lần khi đã hết hạn; chỉ cảnh báo, không tự xác nhận nghỉ việc.
- Hợp đồng không phải thử việc có hiệu lực thì hồ sơ tự thành Chính thức, ngày chính thức theo ngày hiệu lực.

**Nhân viên tự cập nhật hồ sơ (CORE-05) [Bổ sung]**
- Nhân viên đề nghị sửa các trường Cá nhân, Liên hệ, Học vấn, kèm tối đa 3 file minh chứng; trường Công việc vẫn chỉ HR sửa.
- Đề nghị là loại đơn "Cập nhật hồ sơ" thuộc nhóm Đơn nhân sự, duyệt theo quy trình của loại đơn (mặc định một cấp HR, HR đổi được); hiện ở Đơn từ và trang hồ sơ. Duyệt xong cấp cuối mới ghi vào hồ sơ và lịch sử, từ chối phải có lý do. Mỗi người chỉ có một đề nghị chờ duyệt.

**Import hồ sơ nhân viên (CORE-06) [Bổ sung]**
- HR nhập từ file .xlsx hoặc .csv theo file mẫu, tối đa 1.000 dòng, 5 MB; xem trước báo lỗi từng dòng, dòng lỗi bỏ qua, dòng hợp lệ vẫn nhập.
- Mặc định tạo luôn tài khoản Employee; chưa cấu hình email thì mật khẩu tạm chỉ hiện một lần cho HR tải về, không lưu trên máy chủ.

**Tài liệu công ty [Bổ sung]** (nguồn văn bản cho AGT-03)
- HR đăng nội quy, quy chế dạng PDF hoặc Word (tối đa 20 MB), có loại, số hiệu, mô tả, ngày hiệu lực. Sửa đổi là thêm phiên bản mới, bản cũ vẫn xem được; HR ngừng áp dụng thì nhân viên không thấy.
- Đăng văn bản hoặc phiên bản mới thì tự đăng một tin trên Bảng tin. Không yêu cầu nhân viên xác nhận đã đọc.

**Tài khoản và phân quyền**
- Đăng nhập bằng email công ty, đăng xuất, đổi mật khẩu, quên mật khẩu, HR hoặc Admin đặt lại mật khẩu, khóa và mở khóa tài khoản, khóa tạm khi sai mật khẩu nhiều lần.
- Vai trò: tạo, sửa, xóa vai trò tự tạo, gán và gỡ vai trò. **[Thay đổi]** 5 vai trò hệ thống: thêm Ban giám đốc, bỏ Interviewer (02/01/2027).
- Phân quyền chức năng và phạm vi dữ liệu theo từng vai trò.
- Không cấu hình email gửi đi thì mật khẩu tạm và link đặt lại hiện trên màn hình để HR chuyển tay.

### 2.2. ATT – Attendance & Workforce

**Lịch làm việc**
- Working Calendar: ngày nghỉ hàng tuần, khởi tạo ngày lễ theo năm, kỳ nghỉ lễ, nghỉ đặc biệt, làm bù.
- **[Thay đổi]** Ngày lễ ở chế độ Cố định vẫn sinh ca, công bằng định mức, không cần chấm công (kể cả nhân viên bán thời gian). Bộ ngày lễ có 24/11 từ năm 2026 và 27/7 từ năm 2027. Ngày lễ trùng ngày nghỉ hằng tuần thì trang Ngày lễ báo ngày nghỉ bù còn thiếu, HR bấm một nút để thêm. Nghỉ đặc biệt vẫn không sinh ca.
- Cách xếp lịch của công ty (Cấu hình / Cách xếp lịch): Cố định, Theo ca hoặc Kết hợp (gán cách xếp lịch cho từng nhân viên). Khác với Hình thức làm việc trên hồ sơ (Tại văn phòng, Từ xa, Hybrid).
- Ca mẫu, mẫu ca trong ngày, mẫu lịch làm việc (theo tuần hoặc chu kỳ N ngày).
- **[Bổ sung]** Số ca mỗi ngày đặt ở mẫu ca trong ngày; số lần check-in và check-out (0 đến 4, ít nhất 1 lần) đặt trên từng ca. Cách chấm công cấu hình được: ví dụ 2 ca chấm 4 lần, 2 ca chấm 2 lần (vẫn nghỉ nửa ngày được), 1 ca chấm 2 hoặc 4 lần (không nghỉ nửa ngày được).
- **[Thay đổi]** Ca Hành chính mặc định có cửa sổ chấm công 60/30 (ca sáng) và 30/60 (ca chiều) để hai ca không chồng nhau.
- **[Thay đổi]** Sửa mẫu ca trong ngày hoặc mẫu lịch làm việc thì lịch tự động sinh lại từ ngày mai.

**Phân ca**
- Ma trận nhân viên × ngày: kéo thả, di chuyển, sao chép, xóa ca; phân ca hàng loạt có xem trước; công bố lịch; xem lịch.
- **[Thay đổi]** Sửa ca ngày đã công bố bằng kéo thả hoặc chọn ca trên ma trận, lưu ngay, không mở form, lý do mặc định "Sửa trên ma trận phân ca". Vẫn tính lại công và gửi thông báo.
- **[Thay đổi]** Ô chưa có ca đã công bố thì ca kéo vào luôn là Nháp, kể cả nhân viên chế độ Cố định, và chỉ có hiệu lực khi công bố.

**Nguồn dữ liệu chấm công**
- **[Thay đổi]** Chấm công hằng ngày bắt buộc GPS: lấy tọa độ lúc bấm, tính khoảng cách tới các địa điểm đã đánh dấu "Dùng để chấm công hằng ngày"; ngoài bán kính thì báo lỗi và không lưu lượt. Giới hạn IP vẫn áp dụng nếu HR cấu hình.
- **[Bổ sung] Chấm công Online (17/12/2026):** không xét bán kính, dùng cho người chế độ Từ xa (luôn chấm Online), ngày HR đặt hình thức chấm Online trên bảng phân ca và ngày có đơn Làm việc từ xa đã duyệt. Nhân viên Hybrid làm từ xa "Theo lịch và đơn" (mặc định) hoặc "Tự do mọi ngày" như người Từ xa. HR giới hạn được số ngày làm từ xa tự đăng ký: theo tuần với Hybrid, theo tháng với người Tại văn phòng (chốt 25/12/2026). Người luôn chấm Online không cần đơn Làm việc từ xa: Tạo đơn từ không hiện loại đó, HR tạo hộ bị chặn kèm giải thích.
- **[Thay đổi]** Admin chọn một trong hai cách thu thập chấm công ở Cấu hình chung: chấm công trên hệ thống (nhân viên có trang Chấm công, ẩn tab Import file) hoặc máy chấm công, thiết bị bên thứ 3 (ẩn trang Chấm công, dữ liệu vào bằng File Import hoặc API thiết bị). Công tác vẫn chấm GPS ở cả hai cách.
- **[Bổ sung]** API thiết bị chấm công: máy hoặc phần mềm bên thứ 3 gửi lượt chấm bằng khóa API do Admin tạo, thu hồi; lượt lỗi bị bỏ qua từng dòng.
- **[Bổ sung]** Camera do từng doanh nghiệp bật hoặc tắt (mặc định tắt). Bật thì phải có ảnh JPG tối đa 2 MB mới chấm được; ảnh chỉ để đối chiếu, không nhận diện khuôn mặt; chỉ áp dụng trang Chấm công.
- **[Thay đổi]** Ngày có công tác thì chặn chấm công trang Chấm công và hướng dẫn dùng GPS khi đi công tác.
- File Import: tải file mẫu, upload, xem trước, xác nhận, tải file kết quả có lỗi từng dòng.
- Lượt GPS hợp lệ từ công tác được nhận vào chấm công.
- Bỏ lượt chấm trùng theo khoảng thời gian cấu hình.

**Xử lý và kết quả chấm công**
- Ghép lượt chấm vào ca, tính phút muộn và sớm, công ca, công ngày, trạng thái (đúng giờ, đi muộn, về sớm, thiếu chấm công, vắng mặt).
- **[Thay đổi]** Chưa đủ số lần chấm cấu hình thì tính thiếu chấm công, 0 công.
- Điều chỉnh chấm công: nhân viên tạo yêu cầu, người duyệt xử lý, HR điều chỉnh trực tiếp, lưu lịch sử điều chỉnh.
- **[Bổ sung] Hủy đơn điều chỉnh đã duyệt (22/12/2026):** người đã duyệt hoặc HR hủy được khi kỳ công chưa chốt, bắt buộc nhập lý do; hệ thống gỡ giờ đã bổ sung, tính lại công của ngày đó và báo người gửi. Đơn đang chờ vẫn do người gửi hủy.

**Đổi ca và làm thêm giờ**
- Đổi ca: chọn 1 đến 31 ngày trong một yêu cầu, duyệt hoặc từ chối, tự áp dụng lịch ghi đè mà không đổi lịch gốc.
- Làm thêm giờ: cấu hình (duyệt trước, thời lượng tối thiểu, làm tròn, giới hạn theo ngày, tháng, năm), tạo yêu cầu, duyệt, hủy, đối chiếu giờ duyệt với giờ thực tế. Không tính tiền làm thêm giờ.
- **[Thay đổi]** Chế độ không duyệt trước làm thêm giờ thì không tính giờ nghỉ giữa hai ca.
- **[Bổ sung] Làm thêm giờ để bù đi muộn, về sớm (22/12/2026):** không có nghỉ bù. Công ty bật ở Cấu hình chấm công (mặc định tắt), từng loại đơn làm thêm giờ bật hoặc tắt riêng ở màn liên kết (bỏ trống là theo công ty). Đơn làm thêm giờ có thêm ô Làm bù cho ngày: chỉ cho chính người tạo, một ngày đã qua có phút đi muộn hoặc về sớm, cùng kỳ công với ngày làm thêm. Duyệt xong, phút làm thêm thực tế bù vào phút muộn rồi sớm của ngày đó; phần đã bù không tính làm thêm giờ, phần còn lại vẫn là làm thêm giờ.

**Bảng công**
- List View và Calendar View; bấm vào ô để xem ca, lượt chấm, yêu cầu đã áp dụng; HR sửa ô công ngày hoặc làm thêm giờ kèm lý do; xuất Excel.
- **[Bổ sung]** Bảng nhân viên × ngày với 3 chế độ: Giờ chấm công (lượt đầu và cuối đã bỏ lượt trùng), Ca (lịch hiệu lực đã công bố), Công ngày. HR và Admin xem toàn công ty theo quyền Bảng công.
- Chốt kỳ công và mở lại kỳ công (có lý do), kiểm soát điều chỉnh sau khi chốt.

**Xác nhận bảng công (ATT-06) [Bổ sung]**
- HR mở đợt xác nhận cho kỳ đã qua ngày cuối và chưa chốt, đặt hạn (mặc định 3 ngày), nhắc người chưa xác nhận.
- Nhân viên xem số công rồi bấm Xác nhận đúng hoặc Báo ngày sai; HR xử lý và trả lời. Không chặn chốt kỳ, quá hạn không xác nhận thì coi như đồng ý. Trong đợt này nhân viên tạo được đơn điều chỉnh cho ngày của kỳ dù đã quá hạn.

### 2.3. LVO – Leave & công tác

**Loại đơn và chính sách**
- **[Thay đổi]** Loại nghỉ gọi chung là **Loại đơn**. **[Bổ sung]** Thêm tùy chọn "Tính là đi làm": luôn có lương, không trừ phép; đơn được duyệt thì ca đó đủ công như ngày đi làm, không cần chấm công, cộng vào công đi làm; ô bảng công hiện mã loại đơn. Có sẵn WFH (Làm việc từ xa), DT (Đào tạo), HN (Hội nghị, hội thảo); HR thêm được loại khác. Công tác giữ cho trường hợp cần xác thực GPS tại địa điểm.
- **[Bổ sung]** (02/01/2027) Có sẵn loại Nghỉ thai sản (TS): nghỉ dài ngày, không trừ phép năm, không tính công vì bảo hiểm xã hội chi trả, không nghỉ nửa ngày. Nghỉ việc riêng có lương và Nghỉ thai sản gửi lùi được trong 7 ngày, không bắt buộc đính kèm; người duyệt cần giấy tờ thì bấm Yêu cầu bổ sung.
- **[Bổ sung]** (17/12/2026) Mỗi loại đơn có công tắc "Duyệt xong vẫn phải chấm công": Làm việc từ xa mặc định bật (chấm Online, không chấm thì vắng), Đào tạo và Hội nghị mặc định tắt. Công tắc "Là đơn làm việc từ xa" đánh dấu loại đơn làm từ xa. Đơn tạo trước khi đổi công tắc giữ cách tính cũ.
- Chính sách phép năm: số ngày cơ bản, cộng theo thâm niên, cách cấp, dùng phép khi thử việc, dùng vượt số dư, chuyển phép sang năm và hạn dùng. Phần lẻ khi cộng dồn vào tháng 12.

**Quỹ phép**
- Số dư phép: được cấp, chuyển năm, điều chỉnh, đã dùng, tạm giữ, khả dụng; lịch sử biến động; HR điều chỉnh số dư kèm lý do; cấp phép định kỳ và chuyển phép tự động.
- **[Bổ sung]** Trang Quỹ phép của tôi cho nhân viên; bảng của HR thêm mã, thâm niên, tìm kiếm, lịch sử từng người.

**Đơn nghỉ**
- Tạo đơn (hiển thị Working Calendar, ngày lễ, ca, lịch nghỉ của phòng), tính số ngày và số dư sau nghỉ, đính kèm tối đa 3 file, hủy đơn, duyệt hoặc từ chối, danh sách và lịch nghỉ theo tháng, chi tiết và lịch sử xử lý.
- **[Bổ sung]** HR tạo hộ nhân viên và có thể duyệt luôn không qua quy trình (quy trình ghi "HR duyệt thay" ở mọi cấp); tạo hộ không xét hạn báo trước nhưng vẫn chặn khi không đủ số dư hoặc kỳ đã chốt; không tự duyệt đơn của mình. HR hủy được đơn tạo hộ nhầm còn chờ duyệt, bắt buộc lý do.
- **[Thay đổi]** Nghỉ nửa ngày bị chặn nếu ngày có ca trên 0,5 công hoặc không có ca đúng buổi.

**Hỗ trợ duyệt và lịch team [Bổ sung]**
- Cảnh báo thiếu người khi duyệt (LVO-05): HR đặt ngưỡng số người tối thiểu theo phòng ban, cho mọi ca hoặc từng ca. Khi duyệt đơn nghỉ, công tác, đổi ca, người duyệt thấy từng ngày số người còn làm, ai vắng, đơn khác trùng ngày. Chỉ cảnh báo, không chặn duyệt.
- Lịch vắng mặt của team (LVO-06): lịch tháng gộp nghỉ phép, công tác và đơn đang chờ. Employee thấy phòng mình, Manager thấy team, HR và Ban giám đốc thấy cả công ty. Đồng nghiệp chỉ thấy loại vắng mặt, không thấy lý do. Form tạo đơn hiện ai đã vắng trong các ngày chọn.

**Địa điểm làm việc**
- Quản lý địa điểm (tên, địa chỉ, tọa độ, bán kính 50 đến 1000 m); chuyển địa chỉ thành tọa độ bằng OpenStreetMap Nominatim; kiểm tra và xác nhận trên bản đồ, đặt ghim tay khi không có mạng.
- **[Bổ sung]** Đánh dấu địa điểm "Dùng để chấm công hằng ngày".

**Công tác và GPS**
- Đơn công tác (thời gian, địa điểm, mục đích, nhiều người tham gia), sửa, hủy, thêm bớt người, duyệt hoặc từ chối.
- **[Bổ sung] Công tác cho nhân viên dưới quyền (22/12/2026):** xét từng người; người vướng lịch (trùng nghỉ, công tác khác...) bị loại riêng kèm lý do, đơn vẫn tạo cho người còn lại. Ô chọn người đi cùng chỉ gồm bản thân và nhân viên trực tiếp.
- **[Bổ sung]** Sửa yêu cầu đang chờ theo đúng phiên bản form lúc gửi, gồm cả trường HR thêm, kiểm tra như khi gửi; ô File để trống là giữ file đã gửi. Người đi cùng vẫn đổi ở nút Người tham gia.
- GPS Check-in / Check-out tại địa điểm công tác đã duyệt; xác thực tọa độ, khoảng cách, thời gian, độ chính xác; lưu bằng chứng GPS cả khi không hợp lệ; nhắc check-in trước giờ vào ca.
- Theo dõi tham gia công tác của từng người theo ngày, xuất Excel.

### 2.4. REC – Recruitment

- Yêu cầu tuyển dụng: tạo, sửa, hủy, duyệt hoặc từ chối. **[Bổ sung]** Ban giám đốc duyệt cùng HR, ai duyệt trước cũng được.
- **[Thay đổi] Yêu cầu tuyển dụng có JD và tiêu chí (chủ dự án chốt 22/12/2026):**
  - **Luồng:** Trưởng phòng tạo yêu cầu tuyển dụng kèm JD nháp, HR làm rõ JD bằng AI rồi lập tiêu chí và trọng số, gửi người tạo xác nhận; người tạo xác nhận hoặc trả lại HR kèm lý do; sau đó người duyệt duyệt. Xác nhận trọng số không thay bước duyệt. HR hoặc Ban giám đốc tạo thì duyệt ngay, HR soạn JD và tiêu chí trên yêu cầu tuyển dụng đó đến khi mở vị trí đầu tiên.
  - **Trạng thái:** giữ các trạng thái chung (Chờ duyệt, Đã duyệt, Từ chối, Đã hủy, Hoàn thành). Hai bước trước khi tới người duyệt (Chờ HR soạn JD, Chờ người tạo xác nhận) là trạng thái phụ, chỉ có khi yêu cầu tuyển dụng đang Chờ duyệt và hiện dưới nhãn trạng thái; xác nhận xong thì chỉ còn Chờ duyệt.
  - **Duyệt:** dùng bộ duyệt chung của Đơn từ (loại "Yêu cầu tuyển dụng"), mặc định HR hoặc Ban giám đốc, cấu hình ở Cấu hình / Tuyển dụng.
  - **AI:** Làm rõ JD và gợi ý tiêu chí chỉ trả bản gợi ý, HR chọn mới lưu; dùng chung mô hình và cờ gửi ra ngoài của AIE.
  - **Mở vị trí:** JD và tiêu chí chép sang vị trí, phần HR nhập riêng ở vị trí được giữ. HR sửa JD hoặc tiêu chí của vị trí đã mở thì báo người tạo yêu cầu tuyển dụng, không duyệt lại. Yêu cầu tuyển dụng cũ chưa có JD mở vị trí như trước.
  - JD ở đây là tài liệu nội bộ để sinh tiêu chí; viết bài đăng tuyển trên mạng xã hội nằm ngoài phạm vi.
- Vị trí tuyển dụng: mở từ yêu cầu tuyển dụng đã duyệt hoặc mở mới, soạn JD, hạn nhận hồ sơ, người phụ trách, trạng thái Nháp, Đang tuyển, Tạm dừng, Đã đóng. **[Bổ sung]** Hình thức Toàn thời gian / Bán thời gian, nơi làm việc, mức lương từ đến (trống là Thỏa thuận), kinh nghiệm, trình độ tối thiểu. JD là văn bản thường, không có định dạng.
- Bộ tiêu chí của vị trí (mức yêu cầu, loại Bắt buộc / Ưu tiên, trọng số), sao chép từ vị trí khác.
- Ứng viên và hồ sơ ứng tuyển: thêm mới, thêm vào vị trí khác, sửa, tìm kiếm và lọc, ẩn danh sau thời hạn lưu dữ liệu. **[Thay đổi]** Hai ô đồng ý: xử lý cho đợt tuyển này (bắt buộc) và lưu hồ sơ cho cơ hội sau (tùy chọn); không đồng ý lưu thì ẩn danh, xóa CV và dữ liệu AI 30 ngày sau khi Loại/Rút (Luật 91/2025/QH15); kho hồ sơ AIE-04 chỉ gồm người đồng ý lưu. **[Bổ sung]** Thêm các trường không bắt buộc: ngày sinh, giới tính, địa chỉ, công ty và chức danh hiện tại, số năm kinh nghiệm, trình độ, trường, chuyên ngành, lương mong muốn, ngày có thể đi làm, link hồ sơ. Ngày sinh, địa chỉ, lương mong muốn, link chỉ HR thấy.
- CV: upload, thay phiên bản mới (giữ bản cũ), xem trực tiếp, upload hàng loạt tối đa 10 file mỗi lần (hồ sơ "Chờ xác nhận", HR kiểm tra rồi xác nhận).
- Phỏng vấn: lịch theo vòng, đổi lịch, đổi người, hủy, lịch tuần, ghi kết quả vòng, đánh dấu vắng, nhắc lịch.
- **[Thay đổi]** Phiếu đánh giá phỏng vấn 4 phần (Khung năng lực, Câu hỏi chung, Câu hỏi riêng, Kết luận) do HR tạo và giao cho từng người phỏng vấn; người phỏng vấn sửa câu hỏi trước giờ phỏng vấn, chấm 1 đến 5 kèm bằng chứng hoặc "Chưa đánh giá được", nộp thì khóa; mở lại phiếu có lý do; HR chốt vòng khi thiếu phiếu phải ghi lý do; bảng tổng hợp. Người còn phiếu chưa nộp chưa thấy điểm của hồ sơ đó.
- **[Bổ sung]** Câu hỏi chung của vị trí và cờ "Chỉ PV" cho tiêu chí chỉ đánh giá khi phỏng vấn (AI chấm CV bỏ qua).
- **[Bổ sung]** Tag kết quả Đạt / Không đạt / Cân nhắc tách khỏi giai đoạn hồ sơ: ở Phỏng vấn lấy theo kết quả vòng HR chốt, ở Sàng lọc HR tự đặt; chuyển giai đoạn thì xóa; lọc được ở trang Ứng viên.
- Pipeline dạng Kanban hoặc bảng, chuyển giai đoạn, kết luận Loại hoặc Rút, mở lại hồ sơ, chuyển thành nhân viên CORE.
- **[Bổ sung] Gợi ý lịch phỏng vấn (REC-04):** form tạo hoặc đổi lịch gợi ý khung giờ trong 7 ngày tới mà mọi người phỏng vấn cùng rảnh (theo ca, đơn nghỉ, công tác, các vòng đã lên lịch).
- **[Bổ sung] Thư mời phỏng vấn và thư mời nhận việc (REC-06):** HR xem và sửa từng thư trước khi gửi; thư mời phỏng vấn kèm lịch .ics. Ứng viên mở link không cần đăng nhập để Nhận việc hoặc Từ chối; nhận thì hồ sơ tự sang Đã tuyển.
- **[Thay đổi] Thư mời nhận việc có duyệt và có lương (17/12/2026):** HR soạn rồi Gửi duyệt, duyệt xong mới gửi ứng viên. Dùng chung bộ duyệt của Đơn từ, quy trình mặc định là Trưởng phòng của phòng đang tuyển, sửa được ở Cấu hình / Tuyển dụng; không ai duyệt thư do mình soạn; trả lại phải có lý do. Thư bắt buộc ghi lương chính thức, thêm lương thử việc khi hợp đồng đầu là Thử việc (gross theo tháng); người phỏng vấn không thấy lương; lương không lưu vào hồ sơ nhân viên hay hợp đồng. Hồ sơ rời giai đoạn Mời nhận việc thì thư còn chờ tự hủy.
- **[Bổ sung] Chốt vòng, từ chối, không đến nhận việc (17/12/2026):** HR hoặc Trưởng phòng đang tuyển chốt kết quả vòng. Sang Mời nhận việc xét vòng hoàn thành mới nhất: Đạt thì chuyển, Cân nhắc hỏi lại, Không đạt thì chặn. Hồ sơ đã Loại thì HR gửi email từ chối theo mẫu (xem và sửa trước, không kèm điểm AI, không gửi tự động). Hồ sơ Đã tuyển chưa chuyển thành nhân viên mà không đến thì HR Loại hoặc ghi Rút, chỉ tiêu được trả lại.
- **[Bổ sung] Báo cáo hiệu quả tuyển dụng (REC-07):** cho HR và Ban giám đốc, lọc theo khoảng ngày và vị trí: phễu 5 giai đoạn, thời gian tuyển trung bình, tỷ lệ nhận việc, nguồn ứng viên, lý do loại hoặc rút, điểm AI theo kết quả tuyển.

### 2.5. AIE – AI Candidate Evaluation

- **Đọc và trích xuất CV:** PDF, DOCX sang văn bản, OCR trang scan (tiếng Việt, tiếng Anh) chạy trong máy chủ, trích xuất hồ sơ có cấu trúc (học vấn, kinh nghiệm, kỹ năng, chứng chỉ, ngôn ngữ). **[Thay đổi]** OCR không khai báo như một mô hình riêng; chỉ khai báo mô hình LLM và Embedding.
- **Phân tích JD:** gợi ý bộ tiêu chí từ JD, HR chọn dòng đưa vào bộ tiêu chí. **[Bổ sung]** Dùng cả cho vị trí lẫn yêu cầu tuyển dụng; thêm bước Làm rõ JD (AI viết lại ba phần mô tả công việc, yêu cầu, quyền lợi cho rõ và liệt kê điểm còn thiếu hoặc mơ hồ; HR xem rồi mới lưu). REC gọi AIE qua cổng riêng, không phụ thuộc trực tiếp. **[Thay đổi]** Vị trí chưa có bộ tiêu chí thì HR tạo từ JD, sửa trọng số rồi Lưu và phân tích.
- **[Bổ sung] Tóm tắt ứng viên:** mỗi CV có bản tóm tắt 3 đến 5 dòng; email, số điện thoại, công ty và chức danh hiện tại, số năm kinh nghiệm, trình độ, trường, chuyên ngành đọc từ CV điền vào ô còn trống của hồ sơ, không ghi đè điều HR đã nhập.
- **[Thay đổi] Thêm ứng viên có AI đọc CV:** một nút Thêm ứng viên; HR chọn CV, AI đọc và điền sẵn form, HR kiểm tra, tích đồng ý rồi lưu, hồ sơ vào cột Mới và AI tự chấm. HR vẫn tự nhập được toàn bộ. Hủy sau khi AI đã đọc thì xóa hẳn hồ sơ tạm và file CV.
- **[Thay đổi] Tự động đánh giá:** mặc định bật, Admin tắt được; khi tắt, HR bấm Phân tích.
- **Đối chiếu và chấm điểm:** kết luận mức đáp ứng từng tiêu chí kèm bằng chứng và lý do, tính điểm tổng theo trọng số, cảnh báo tiêu chí bắt buộc, chạy lại một hồ sơ hoặc cả vị trí. **[Thay đổi]** Mỗi tiêu chí đọc cả CV đã che (CV trên 6.000 từ mới lọc đoạn theo vector); bằng chứng theo số dòng; "Không đáp ứng" phải có dòng chứng minh, CV không nhắc tới là "Không đủ thông tin" (vẫn 0 điểm). **[Bổ sung]** Độ phủ "Có dữ liệu x/y tiêu chí" và cờ "Cần xác minh".
- **[Thay đổi] Bảng tổng hợp ứng viên:** tab Xếp hạng AI tổng hợp mọi hồ sơ của vị trí, mỗi tiêu chí một cột mức đáp ứng, kèm kinh nghiệm, học vấn, công việc hiện tại; lọc giai đoạn, cảnh báo; xuất Excel. So sánh ngay trên bảng; bỏ hộp so sánh 2 đến 4 ứng viên.
- **Giải thích:** tóm tắt, điểm mạnh, điểm yếu, tiêu chí chưa đáp ứng, bằng chứng trong CV.
- **Xem xét của HR:** điều chỉnh mức đáp ứng kèm lý do, xác nhận, mở lại, xem lịch sử các lượt đánh giá. Kết quả chỉ để tham khảo, HR quyết định cuối cùng.
- **[Bổ sung] Câu hỏi phỏng vấn riêng (AIE-03):** HR bấm Tạo câu hỏi; tiêu chí Một phần, Không đáp ứng, Không đủ thông tin được 1 đến 2 câu xác minh. HR chọn, sửa, gán vào vòng phỏng vấn; người phỏng vấn thấy câu hỏi trong phiếu nhưng không biết do AI soạn.
- **[Bổ sung] Gợi ý ứng viên từ kho hồ sơ (AIE-04):** HR bấm Tìm trong kho hồ sơ ở vị trí Đang tuyển; hệ thống lấy tối đa 5 ứng viên đã Loại hoặc Rút ở vị trí khác, chấm nhanh theo tiêu chí vị trí mới. Thêm vào vị trí phải được HR xác nhận ứng viên đồng ý.
- **[Bổ sung] Tổng hợp phiếu đánh giá phỏng vấn (AIE-05):** HR bấm Tổng hợp theo một vòng hoặc mọi vòng; mô hình chỉ viết đoạn tóm tắt, người phỏng vấn được gọi bằng chữ cái. Tiêu chí chấm lệch nhau và so sánh với điểm AI chấm CV do code tính. Chỉ HR và Ban giám đốc xem.
- **Cấu hình mô hình (Admin):** khai báo mô hình LLM, Embedding theo chuẩn OpenAI (Ollama, vLLM hoặc dịch vụ thương mại), kiểm tra kết nối, chọn mô hình đang dùng, nhật ký xử lý.
- **Bảo vệ dữ liệu:** ẩn thông tin cá nhân trước khi chấm; chỉ gửi CV ra dịch vụ bên ngoài khi Admin cho phép. **[Thay đổi]** Với dịch vụ bên ngoài, code che thông tin cá nhân (cả CCCD) ngay sau khi đọc file, trước bước trích xuất. Xóa dữ liệu AIE khi ứng viên bị ẩn danh.
- **Vận hành:** tự đánh giá khi có CV mới, hàng đợi, số lượt song song, thử lại khi lỗi, thời gian tối đa mỗi lượt, bảng quy đổi mức đáp ứng sang điểm, đều cấu hình được. **[Thay đổi]** Tự đánh giá mặc định bật và tắt được trong cấu hình; khi tắt, thêm CV chỉ lưu CV, HR bấm Phân tích ở hồ sơ hoặc ở bảng xếp hạng.
- **Báo cáo:** không có báo cáo riêng cho AI. Báo cáo Chất lượng AI đã bỏ ngày 02/01/2027, báo cáo Vận hành cho Admin chưa làm.
- **[Bổ sung] Tinh chỉnh chấm điểm (15/12 đến 16/12/2026), sau khi chạy thật với Gemini và so với bộ đáp án 10 CV:** ngành hoặc vai trò gần tối đa "Một phần"; kỹ năng mềm phải có việc làm cụ thể làm bằng chứng; số năm kinh nghiệm do code cộng từ các mục đúng vai trò, không tính thực tập trừ khi tiêu chí ghi rõ; tiêu chí bắt buộc hoặc trọng số từ 15% chấm riêng, tiêu chí ưu tiên còn lại gộp tối đa 4 tiêu chí một lượt gọi để giảm số lượt; bảng quy đổi mặc định Vượt 100, Đáp ứng 80, Một phần 50; cảnh báo HR khi CV có câu lệnh nhắm vào AI, CV dạng ảnh scan, không thấy họ tên.
- **[Thay đổi] Quy tắc chấm (chủ dự án chốt 28/12/2026), áp dụng cho mọi vị trí:**
  - **AI tìm bằng chứng, hệ thống xếp mức:** AI chỉ ra dòng CV, các mục đã làm, con số và công cụ; hệ thống đếm, so với mốc rồi chốt mức. Lý do ghi rõ khi một quy tắc làm đổi mức.
  - **Bằng chứng:** chỉ có tên trong mục kỹ năng hoặc giới thiệu thì tối đa "Một phần"; "Vượt" phải có số liệu, chứng chỉ, vai trò dẫn dắt, hoặc đủ số năm khi mức Vượt ghi mốc số năm; số năm tự khai dài hơn mốc thời gian trên CV thì không được "Vượt".
  - **Tương đương:** công cụ cùng loại tính như công cụ JD nêu, trừ khi JD bắt buộc đúng công cụ; mọi nhánh chuyên môn của nghề đều tính kinh nghiệm.
  - **Điểm:** "Đáp ứng một phần" là 50 điểm. Mốc số lượng do AI đề xuất được nhận từ 90%, mốc JD ghi rõ thì giữ đúng.
  - **Đổi tiêu chí** không tự chấm lại; HR chọn hồ sơ cần chấm lại.

### 2.6. AGT – AI HR Agent

**Trạng thái: đã làm (13/12/2026).** Trợ lý AI tương tác bằng ngôn ngữ tự nhiên, giữ nguyên phạm vi của đề cương. **[Thay đổi]** Phạm vi gồm 3 chức năng (chủ dự án chốt 18/11/2026) và phần hỏi báo cáo bằng lời của AGT-04 (mở lại 25/12/2026); bỏ AGT-05 (tin tóm tắt chủ động) vì việc cần làm đã có ở Tổng quan, hộp việc cần duyệt và cảnh báo quá tải. Danh sách chức năng:

| Mã | Chức năng | Mô tả ngắn |
| --- | --- | --- |
| AGT-01 | Hội thoại và tra cứu theo quyền | Hỏi bằng tiếng Việt, giữ ngữ cảnh; tra nhân viên, công, phép, làm thêm giờ, công tác, tuyển dụng trong phạm vi được cấp |
| AGT-02 | Thực hiện nghiệp vụ có xác nhận | Tạo đơn nghỉ, làm thêm giờ, điều chỉnh chấm công sau khi người dùng xác nhận; Admin xem nhật ký trợ lý |
| AGT-03 | Hỏi đáp nội quy công ty | Trả lời kèm trích dẫn mục văn bản, lấy từ Tài liệu công ty ở CORE; nối sang tạo đơn |
| AGT-04 (một phần) | Hỏi báo cáo bằng lời | 4 công cụ chỉ đọc: báo cáo Nhân sự, Chấm công và làm thêm giờ, Phép và vắng mặt, Tuyển dụng; lấy số từ đúng trang Báo cáo, cùng quyền. Hỏi thêm được sinh nhật, kỷ niệm theo tháng và ai vắng trong khoảng ngày |

Tính chất chung:
- Tương tác ngôn ngữ tự nhiên với hệ thống HRM.
- Tra cứu thông tin nhân viên, chấm công, nghỉ phép, làm thêm giờ, công tác, tuyển dụng theo quyền được cấp.
- Tool Calling: AI chọn công cụ hoặc API nghiệp vụ phù hợp.
- Thực hiện một số nghiệp vụ xác định trước (ví dụ tạo đơn nghỉ) sau khi người dùng xác nhận.
- Kiểm tra quyền chức năng và phạm vi dữ liệu trước khi truy vấn hoặc thực hiện.
- Duy trì ngữ cảnh hội thoại.
- Không xây dựng agent tự xử lý mọi nghiệp vụ HRM.
- **[Bổ sung]** Chỉ 3 công cụ ghi: tạo đơn nghỉ, làm thêm giờ, điều chỉnh chấm công; mọi lần ghi phải qua thẻ xác nhận (hết hạn sau 30 phút). Loại đơn có trường bắt buộc mà trợ lý không điền được thì thẻ báo ngay, người dùng tạo ở Đơn từ.
- **[Thay đổi] Phạm vi câu hỏi (18/12/2026):** chỉ hỏi đáp, tổng hợp, báo cáo nhanh trong hệ thống và tạo đơn; câu ngoài nghiệp vụ nhân sự (viết code, thời tiết, kiến thức chung) thì từ chối. Câu hỏi về quy định công ty ở mọi chủ đề (CNTT, bảo mật...) vẫn trả lời.
- Hội thoại lưu 90 ngày (Admin đổi được). Nhật ký trợ lý cho Admin ghi người dùng, công cụ, đọc hay ghi, quyền và phạm vi, kết quả, mã đơn; không lộ nội dung chat và tham số. Dùng chung mô hình và cờ "Cho phép gửi dữ liệu ra dịch vụ AI bên ngoài" với AIE.

---

## 3. Quy trình duyệt và module Đơn từ

**[Thay đổi]** Tài liệu ban đầu: một cấp duyệt (Quản lý trực tiếp, không có thì HR), không có Workflow Builder.

- **Loại đơn (13/12/2026, thêm nhóm Đơn đề xuất 18/12/2026, tách Địa điểm làm việc 22/12/2026):** chia 5 nhóm: Đơn vắng mặt (nghỉ phép), Địa điểm làm việc (công tác, vì người đi công tác vẫn làm việc), Đơn chấm công (điều chỉnh chấm công, đổi ca, làm thêm giờ, đi muộn / về sớm), Đơn nhân sự (xin nghỉ việc, cập nhật hồ sơ, dịch vụ nhân sự), Đơn đề xuất. HR tạo loại đơn mới ở mọi nhóm; mỗi loại dựa trên một loại gốc (khi duyệt xử lý như loại gốc) và có quy trình duyệt riêng. Loại nghỉ vẫn có thuộc tính riêng (có lương, trừ phép...). Mỗi loại gốc có một loại hệ thống luôn dùng được.
- **[Bổ sung] Đơn đề xuất (18/12/2026):** đơn chỉ để duyệt, có sẵn Mua thiết bị, Công tác phí, Chi phí đào tạo; duyệt xong không theo dõi thanh toán hay tài sản. Mặc định Quản lý trực tiếp, từ 20.000.000 đ thêm cấp Ban giám đốc. Mọi nhân viên tự gửi, chỉ hủy khi còn chờ; nghỉ việc thì đơn còn chờ tự hủy.
- **[Bổ sung] Form của loại đơn do HR dựng (18/12 đến 22/12/2026):**
  - Trình dựng form kéo thả, xem trước cạnh bên. Kiểu trường: chữ ngắn, đoạn văn, số, số tiền, ngày, khoảng ngày, nhiều ngày, giờ, chọn một, chọn nhiều, chọn một / nhiều nhân viên, ca, mẫu ca trong ngày, địa điểm, có/không, file. Trường chọn nhân viên chỉ gồm người cùng phòng và người trong phạm vi dữ liệu.
  - Điều kiện hiện/ẩn: một trường chỉ hiện khi trường chọn, có/không, số hoặc số tiền khác thỏa điều kiện (nối "và"/"hoặc"); trường bị ẩn không bị đòi nhập.
  - Phiên bản: mỗi lần HR lưu form là một phiên bản mới, xem lịch sử và khôi phục bản cũ (khôi phục cũng là phiên bản mới). Đơn ghi lại phiên bản và bản chụp câu trả lời lúc gửi, nên HR sửa form không làm đổi đơn đã gửi.
  - Liên kết với nghiệp vụ: màn riêng gắn trường của form vào tham số mà đơn gốc cần (ví dụ ngày, ca, số phút của đơn đi muộn), có gợi ý tự gắn. Thiếu tham số bắt buộc thì không lưu được phiên bản; trường gắn với nghiệp vụ bị khóa kiểu trong trình dựng. Mọi kiểm tra nghiệp vụ cũ (hạn tạo, trùng đơn, giới hạn làm thêm giờ, số dư phép...) vẫn chạy sau khi form hợp lệ.
  - Mọi đơn gốc dùng form dựng: Đơn đề xuất, Xin nghỉ việc, Đi muộn / về sớm, Điều chỉnh chấm công, Đổi ca (mỗi ngày đổi sang một mẫu ca trong ngày), làm thêm giờ (quản lý chọn nhiều nhân viên trong Team, mỗi người một đơn), công tác, Nghỉ (đính kèm là trường File, phiên bản form của loại nghỉ lưu ở bảng riêng của LVO), Dịch vụ nhân sự. Cập nhật hồ sơ và Thư mời nhận việc không có form. HR điều chỉnh chấm công trực tiếp không đi qua form.
  - Loại chưa có form riêng dùng form mặc định của đơn gốc; 3 loại đề xuất có sẵn thêm Số tiền dự kiến (bắt buộc) và Tài liệu kèm theo. Loại nghỉ bắt buộc đính kèm phải có trường File gắn với Đính kèm mới lưu được form.
  - Cách khai trường cũ (cột fields) đã bỏ hẳn. Nâng cấp từ bản cài trước khi có phiên bản form (chưa tới migration 0032): phải khởi động một lần bằng bản `4e3cd1c` để trường HR đã thêm ở loại đơn, loại nghỉ được chuyển thành phiên bản form 1, rồi mới lên bản mới. Nâng thẳng thì migration 0035 xóa cột `fields` cũ, các loại đó nhận form mặc định và trường HR đã thêm bị mất.
- **[Bổ sung] Dịch vụ nhân sự (22/12/2026):** đơn gốc ở nhóm Đơn nhân sự, HR duyệt là xong (không có bước Hoàn tất hay theo dõi xử lý). Có sẵn 6 loại, mỗi loại một form riêng: giấy xác nhận (đang công tác, thu nhập, bản sao hợp đồng), cấp hoặc trả thiết bị, cấp tài khoản và thẻ ra vào, đăng ký đào tạo, hỗ trợ giấy tờ bảo hiểm, hỗ trợ hành chính khác (đặt xe, phòng họp). Công ty ngừng sử dụng loại nào cũng được.
- **[Bổ sung] Rẽ nhánh cấp duyệt (18/12/2026):** từ cấp 2, mỗi cấp đặt được "chỉ áp dụng khi số ngày nghỉ hoặc số tiền từ X"; cấp 1 luôn áp dụng. Chỉ là một ngưỡng số, không có biểu thức; đơn không có số liệu đó thì vẫn qua cấp ấy.
- **Quy trình duyệt (chốt 24/12/2026, thay danh mục dùng chung ngày 13/12/2026):** mỗi loại đơn có quy trình riêng, sửa ở tab Quy trình duyệt của trang chi tiết loại; loại mới bắt đầu bằng bản chép quy trình của loại gốc. Từ 1 đến 5 cấp đi lần lượt. Mỗi cấp có 1 đến 10 người duyệt: Quản lý trực tiếp, Quản lý cấp trên, Trưởng phòng, một vai trò (ai có vai trò đó duyệt cũng được) hoặc một người cụ thể. Cấp nhiều người chọn "Tất cả" (lần lượt theo thứ tự), "Hoặc" (một người duyệt là đủ) hoặc "Song song" (nhận cùng lúc, phải đủ); ở Tất cả và Song song, một người từ chối là đơn bị từ chối ngay. Ban đầu: 1 cấp Quản lý trực tiếp; xin nghỉ việc thêm cấp HR; cập nhật hồ sơ và dịch vụ nhân sự chỉ HR. Quy trình của yêu cầu tuyển dụng và thư mời nhận việc sửa ở Cấu hình / Tuyển dụng.
- Người duyệt là chính người gửi thì bỏ qua; thiếu quản lý hoặc trưởng phòng, người cụ thể đã nghỉ việc hoặc đang tạm nghỉ, vai trò chưa ai giữ hay mọi người giữ vai trò đều vắng thì HR duyệt. **[Bổ sung]** Không còn ai duyệt được (ví dụ công ty chỉ có một HR và chính người đó gửi đơn) thì chuyển Ban giám đốc.
- **Yêu cầu bổ sung:** đơn vẫn ở trạng thái Chờ duyệt, gắn nhãn "Chờ bổ sung" cho tới khi người gửi bổ sung.
- Từ chối bắt buộc có lý do. Đơn chờ duyệt quá 2 ngày làm việc thì nhắc người duyệt.
- **Đơn đi muộn, về sớm [Bổ sung] (13/12/2026):** nhân viên chọn ngày, ca, đi muộn hoặc về sớm và số phút; tạo trước được, tạo sau theo hạn tạo yêu cầu điều chỉnh. HR cấu hình số đơn tối đa mỗi kỳ (mặc định 3) và số phút tối đa mỗi đơn (mặc định 60). Đơn được duyệt thì số phút đăng ký không bị tính muộn / sớm, không trừ công; muộn hơn số phút đăng ký thì phần dư vẫn tính.
- **[Thay đổi] Màn quản lý loại đơn (22/12/2026):** chỉ HR và Admin. Danh sách là một bảng gồm loại gốc và loại HR tạo theo đơn gốc, phân biệt bằng tag "Đơn gốc" hoặc "Theo đơn gốc: …", lọc theo nhóm, đơn gốc, trạng thái và tìm theo mã, tên. Thêm loại: chọn đơn gốc, nhập mã và tên rồi vào thẳng trang chi tiết (bỏ hộp 4 bước). Trang chi tiết có 4 tab: Thông tin, Form (kèm lịch sử phiên bản và khôi phục), Liên kết, Quy trình duyệt. Nghỉ phép năm là loại gốc của đơn nghỉ. Loại gốc không ngừng sử dụng và không xóa; loại HR tạo xóa được khi chưa có đơn nào (xóa kèm các phiên bản form), đã có đơn thì chỉ ngừng sử dụng.
- Mọi loại đơn đi qua cùng một bộ duyệt: đơn quản lý tạo làm thêm giờ cho nhân viên, HR điều chỉnh chấm công trực tiếp, HR tạo đơn nghỉ hộ được duyệt luôn và ghi vào lịch sử duyệt. Nút Hủy đơn theo chính sách hủy của từng loại gốc (đơn điều chỉnh công đã duyệt hủy được theo mục 2.2). Chốt kỳ công thì mọi đơn còn chờ duyệt trong kỳ chuyển Hết hạn.
- **Phép năm:** tạo đơn nghỉ trừ phép năm thì số ngày được tạm giữ ngay; duyệt thì trừ hẳn, từ chối hoặc hủy thì hoàn lại. Phép khả dụng đã trừ phần tạm giữ, nên khi các đơn chờ duyệt đã giữ hết phép thì không gửi được đơn mới.
- **Giao diện [Thay đổi]:** một module **Đơn từ** gồm Đơn từ (mọi loại đơn của các nhóm chung một danh sách và một nút Tạo đơn từ), làm thêm giờ, công tác, Quỹ phép; Loại đơn (trang chi tiết 4 tab, gồm Quy trình duyệt) nằm ở Cấu hình. Duyệt đơn ở tab "Cần duyệt". Trang làm thêm giờ chỉ còn danh sách, nút tạo mở form Tạo đơn từ chọn sẵn loại làm thêm giờ; Công của tôi mở form điều chỉnh điền sẵn ngày đang xem. Chỉ gộp ở giao diện; dữ liệu và quy tắc vẫn thuộc LVO và ATT.
- Không làm: rẽ nhánh theo biểu thức tùy ý, ghép nhiều tác động trong một đơn, công thức tính giữa các trường, ủy quyền duyệt, lưu nháp, SLA, người theo dõi, thảo luận.

---

### Loại hình làm việc [Bổ sung] (13/12/2026)

- Hồ sơ có trường Loại hình làm việc: Toàn thời gian hoặc Bán thời gian (HR sửa, áp dụng theo giá trị hiện tại).
- Bán thời gian làm theo lịch được thiết lập, vẫn đổi ca, làm thêm giờ, gửi đơn như thường nhưng **tính theo ca**: ca đi làm, ca ngày lễ và ca nghỉ có lương là 1 ca; nghỉ không lương và vắng là 0 ca; ca chuẩn theo lịch.
- Bán thời gian: có công ngày lễ và phép năm như toàn thời gian (từ 30/12/2026); không trừ công đi muộn, về sớm; giới hạn làm thêm giờ tháng, năm riêng.
- Bảng công và báo cáo hiện ca cho bán thời gian, công cho toàn thời gian, dòng tổng tách riêng; có lọc theo hình thức. Tổng quan điều hành chỉ tính công của toàn thời gian.

### Bổ sung nghiệp vụ [Bổ sung] (30/12/2026)

- Nghỉ dài hơn lịch đã sinh: Lịch sinh thêm tới đâu thì đơn nghỉ (chờ duyệt, đã duyệt) được tính tiếp tới đó, phép trừ thêm đúng phần đó; ngày thuộc kỳ công đã chốt giữ nguyên. Chưa có lịch của ngày đầu thì không tạo được đơn.
- Phép vắt năm và chuyển năm (BR-LVO): Ngày của năm nào trừ phép năm đó, hủy thì hoàn đúng năm. Xem số dư năm sau chỉ là số tạm tính; sang năm mới mới chốt phép năm trước chuyển sang.
- Tạm nghỉ (CORE F04): Đúng ngày bắt đầu mới đổi trạng thái; ngày tạm nghỉ ghi nghỉ không lương, không tính vắng; tháng nghỉ trọn không cấp phép. HR hủy được lịch đã hẹn, cho đi làm lại sớm.
- Nghỉ việc và tiếp nhận lại (CORE F04): HR hủy được ngày nghỉ việc đã hẹn. Khi xác nhận nghỉ việc, HR thấy số ngày báo trước còn thiếu so với luật (không chặn) và số ngày phép chưa nghỉ cần thanh toán (chỉ số ngày, không tính tiền). Người nghỉ việc vẫn hiện trong bảng công, báo cáo của kỳ còn làm. Tiếp nhận lại phải nhập ngày vào làm mới: thâm niên, phép tính lại từ ngày đó, tài khoản mở lại, ngày cũ nằm trong lịch sử.
- Giới hạn hợp đồng: Xác định thời hạn quá 36 tháng, ký xác định thời hạn lần thứ ba, thử việc quá 60 ngày (cấu hình được): cảnh báo, HR ghi lý do mới lưu được; nhân viên không thấy lý do.
- Làm thêm giờ ngày lễ: Tạo được đơn trùng ca ngày lễ: công lễ giữ nguyên, giờ làm tính vào làm thêm ngày lễ.
- Thời hạn lưu dữ liệu cá nhân: Ảnh và tọa độ chấm công tự xóa sau 12 tháng, giờ vào ra và công giữ nguyên. Hồ sơ nghỉ việc quá 24 tháng: nhắc HR một lần, HR bấm Ẩn danh hồ sơ (không khôi phục được, không tiếp nhận lại được). Cả hai thời hạn cấu hình được.

### Rà soát nghiệp vụ [Bổ sung] (02/01/2027)

- Bảng công và phép: tổng lấy đúng số HR sửa tay; không ai tự sửa công, phép của mình, kể cả Admin; ngày tạm nghỉ không trừ phép.
- Hạn dùng phép năm trước chuyển sang xét theo ngày nghỉ, không theo ngày duyệt.
- HR hủy được đơn nghỉ, điều chỉnh công, xin nghỉ việc đã duyệt khi kỳ công chưa chốt, bắt buộc lý do. Đơn đang chờ do người duyệt xử lý hoặc người gửi tự hủy; riêng đơn nghỉ HR tạo hộ nhầm thì HR hủy được. Đơn nghỉ của chính mình đã đến ngày nghỉ thì HR và Admin không tự hủy, HR khác hoặc Admin hủy thay.
- Người có tên trong quy trình duyệt thấy đơn, lý do và tệp đính kèm của đơn giao cho mình dù không quản lý người gửi, và xem lại được đơn mình đã duyệt. Hạn dùng phép năm trước chỉ nhận ngày/tháng có thật (dd/mm).
- Làm thêm giờ: không đăng ký được vào ngày nghỉ phép cả ngày hoặc đang tạm nghỉ; ngày lễ trừ giờ nghỉ trưa; giới hạn tối thiểu 1 giờ.
- Nghỉ việc không ghi lùi được vào kỳ công đã chốt.
- Tuyển dụng: đóng hết vị trí mới hủy được yêu cầu tuyển dụng; sang Đã tuyển cần thư mời ứng viên đã nhận, chưa có thì HR ghi lý do.

## 4. Tính năng dùng chung

| Tính năng | Phạm vi |
| --- | --- |
| Thông báo | Trong ứng dụng và email, theo các mã NTF của từng module. **[Bổ sung]** Thông báo của chuỗi duyệt (NTF-APPROVAL). Không cấu hình SMTP thì thư lưu ở bảng `email_outbox` và in ra console. NTF-REC-07 gốc được thay bằng NTF-AIE-01 và NTF-AIE-02; mã NTF-REC-07 và NTF-REC-08 nay dùng cho thư mời nhận việc (ứng viên phản hồi, hết hạn). Các mã mới của nhóm E: NTF-CORE-06 đến NTF-CORE-08, NTF-ATT-07 đến NTF-ATT-09, NTF-SHR-04. NTF-REC-09: được giao phiếu đánh giá phỏng vấn hoặc phiếu được HR mở lại. NTF-REC-10 đến NTF-REC-12: duyệt thư mời nhận việc, kết quả duyệt, đủ phiếu chờ chốt vòng. NTF-REC-13 đến NTF-REC-15: yêu cầu tuyển dụng cần người tạo xác nhận JD, yêu cầu tuyển dụng bị trả lại, vị trí đã sửa JD hoặc tiêu chí |
| Nhật ký thao tác | Ghi người thực hiện, thời điểm, IP, đối tượng, giá trị cũ và mới cho các thao tác quan trọng; có màn hình xem |
| Quản lý file | Ảnh đại diện, logo, CV nhiều phiên bản, file import và kết quả, file scan hợp đồng, ảnh chấm công, đính kèm đơn nghỉ |
| Cấu hình chung | Trang Cấu hình chung theo nhóm cho từng module |
| Trang Tổng quan theo vai trò **[Bổ sung]** | Mỗi vai trò một phần riêng: Ban giám đốc (Tổng quan điều hành: 8 chỉ số gồm tổng nhân sự, tỷ lệ nghỉ việc, công / định mức, làm thêm giờ bình quân, tỷ lệ vắng, vị trí đang mở, hợp đồng hết hạn trong 90 ngày, đơn chờ duyệt quá hạn; so với kỳ trước và bảng phòng ban × chỉ số), HR (hôm nay, ai vắng, việc của HR, tuyển dụng), Manager (duyệt đơn, team hôm nay, cảnh báo quá tải), người được phân phỏng vấn (lịch phỏng vấn của mình), Của tôi (chấm công, việc cần làm, công tháng), Admin (tài khoản, nhật ký). Người nhiều vai trò thấy các phần gộp trên một trang, sắp theo vai trò chính; khối dùng chung chỉ hiện một lần |
| Bảng tin nội bộ (HOME-01) **[Bổ sung]** | HR đăng, sửa, gỡ, ghim tin; gửi cả công ty hoặc một số phòng ban; đặt ngày hết hiển thị; HR xem ai chưa đọc. Đính kèm ảnh, PDF, Word, Excel (tối đa 5 file, mỗi file 10 MB). Không xác nhận đã đọc từng người, không gửi riêng từng cá nhân |
| Việc cần làm, ai vắng hôm nay, sinh nhật (HOME-02, 03, 04) **[Bổ sung]** | Việc cần làm của chính mình (ngày thiếu chấm công, đơn bị yêu cầu bổ sung, bảng công chờ xác nhận, phiếu đánh giá phỏng vấn chưa nộp). Ai vắng hôm nay theo phạm vi quyền. Sinh nhật, kỷ niệm năm làm việc, người mới 30 ngày, toàn công ty. Đều chạy bằng quy tắc, không dùng AI |
| Cảnh báo quá tải (SHR-04) **[Bổ sung]** | Làm thêm giờ gần chạm giới hạn, làm liên tục nhiều ngày, phép năm trước sắp hết hạn; ngưỡng HR cấu hình. Hiện trên Tổng quan và báo nhân viên, quản lý trực tiếp một lần mỗi lần chạm ngưỡng |
| Hộp việc cần duyệt **[Bổ sung]** | Gom đơn chờ duyệt và yêu cầu tuyển dụng theo đúng người duyệt, hiện số đơn cạnh tên mục menu |
| Báo cáo **[Bổ sung]** | Mục Báo cáo trên menu, tính theo kỳ công (Phép theo năm), phạm vi theo quyền: **Nhân sự** (HR, Ban giám đốc): số nhân sự đầu kỳ, cuối kỳ, vào, nghỉ, điều chuyển, tỷ lệ nghỉ việc theo phòng, cơ cấu phòng ban, Toàn thời gian / Bán thời gian, thâm niên, danh sách người vào và nghỉ, hợp đồng và thử việc hết hạn trong 90 ngày. **Chấm công và làm thêm giờ** (HR, Ban giám đốc, Manager team): mỗi người một dòng gồm công chuẩn, thực tế, muộn, sớm, thiếu chấm công, vắng, công theo loại đơn, làm thêm giờ đã duyệt và thực tế, làm thêm giờ lũy kế so với giới hạn, tô màu người gần chạm giới hạn, dòng tổng theo phòng, xuất Excel. **Phép và vắng mặt** (như trên): số dư từng người, phép năm trước chuyển sang sắp hết hạn, biểu đồ ngày nghỉ theo tháng và loại đơn. **[Thay đổi 22/12/2026]** Loại đơn tính là đi làm (làm từ xa, đào tạo, hội nghị) và công tác không cộng vào số ngày nghỉ mà có mục riêng Làm việc ngoài văn phòng (biểu đồ và bảng theo tháng, theo loại). Ba báo cáo và Tổng quan điều hành có chế độ xem: Bảng, Biểu đồ (cột, cột chồng, đường, thanh ngang; không có biểu đồ tròn) và Pivot tự viết (chọn dòng, cột, chỉ số, Tổng hoặc Trung bình, xuất Excel đúng bảng đang xem; Tổng quan điều hành chỉ có Bảng và Biểu đồ). Báo cáo Tuyển dụng (REC-07) cũng nằm ở mục Báo cáo. Chưa có báo cáo vận hành AI |

---

## 5. Giao diện

**[Bổ sung]** Menu chia nhóm Cá nhân, Quản lý, Hệ thống; danh mục và tham số nằm trong một mục Cấu hình có menu riêng (Tổ chức, Chấm công, Đơn từ, Tuyển dụng, AI, Hệ thống). Có tìm nhanh bằng Ctrl+K. Mục "Của tôi" gom việc cá nhân: Chấm công (chỉ khi dùng chấm công trên hệ thống), Công của tôi, Quỹ phép của tôi, Hồ sơ của tôi. Mọi vai trò có thêm Bảng tin và Tài liệu. Mục "Chấm công" trên menu dành cho quản lý thông tin chấm công. Giao diện tiếng Việt, có bản tiếng Anh theo từng tài khoản, dùng được trên điện thoại; thanh đáy gồm 4 việc nhân viên làm nhiều nhất (Tổng quan, Công, Đơn từ, công tác).

---

## 6. Ngoài phạm vi

| Hạng mục | Ghi chú |
| --- | --- |
| Lương, thuế, bảo hiểm, phiếu lương, tiền làm thêm giờ | Đề cương mục 3.3. Hồ sơ nhân viên và hợp đồng đều không có lương |
| Phần cứng chấm công, nhận diện khuôn mặt, vân tay, tích hợp trực tiếp nhiều dòng máy | Máy chấm công vào hệ thống qua nhập tệp hoặc API thiết bị |
| Ca qua đêm, tách giờ làm đêm | Giờ ra của ca và giờ kết thúc làm thêm phải sau giờ bắt đầu trong cùng ngày; làm thêm giờ chỉ chia ngày thường, ngày nghỉ, ngày lễ |
| Theo dõi vị trí liên tục | Chỉ xác thực lúc bấm Check-in hoặc Check-out |
| Workflow Builder, Rule Engine tổng quát | Mỗi loại đơn có quy trình duyệt nhiều cấp, rẽ nhánh chỉ bằng một ngưỡng số ngày hoặc số tiền; trình dựng form chỉ thêm trường và điều kiện hiện/ẩn, không tự định nghĩa tác động mới khi duyệt |
| Theo dõi thanh toán, tài sản sau Đơn đề xuất; theo dõi xử lý Dịch vụ nhân sự | Đơn đề xuất và Dịch vụ nhân sự chỉ để duyệt, duyệt xong là xong |
| Nghỉ bù cho giờ làm thêm | Làm thêm giờ để bù chỉ bù vào phút đi muộn, về sớm của một ngày đã qua, không tạo số dư nghỉ bù |
| Viết và đăng JD lên mạng xã hội, trang tin tuyển dụng công khai | JD trong hệ thống là tài liệu nội bộ để sinh tiêu chí chấm |
| AI tự quyết định tuyển dụng | AIE chỉ tham khảo; AGT chỉ làm các nghiệp vụ và nhóm dữ liệu xác định trước |
| Quỹ phép Online theo thâm niên, nhóm phép, làm bù, nghỉ theo giờ | Có trong "Tài liệu nghiệp vụ HRM" nhưng không lấy. Chấm công Online ngoài bán kính đã làm cho người Từ xa, Hybrid và ngày làm việc từ xa (mục 2.2) |
| Người theo dõi, thảo luận, SLA trên đơn | Như trên |
| Bảng công: lọc theo văn phòng, khu vực; nút Đổi, Chuyển, Trả ca; xuất Excel theo ngày; cuộn ảo | Như trên |
| Xác nhận đã đọc văn bản và tin, gửi tin Bảng tin riêng từng người | Bảng tin chỉ gửi cả công ty hoặc theo phòng ban; HR chỉ xem ai chưa đọc tin |
| Ứng dụng di động riêng | Chỉ web responsive |

---

## 7. Ràng buộc và giả định

- Tọa độ chấm công do trình duyệt gửi lên nên không phát hiện được ứng dụng giả vị trí; muốn chặt hơn thì HR bật thêm giới hạn IP.
- Trình duyệt chỉ cấp vị trí cho trang HTTPS hoặc `localhost`, nên khi vận hành thật phải đặt hệ thống sau HTTPS.
- Sửa cấu hình ca (giờ, số lần chấm) không lưu theo lịch sử: ngày đã tính giữ kết quả cũ, nhưng nếu ngày đó bị tính lại thì dùng cấu hình mới. Nên chốt kỳ công trước khi đổi cấu hình lớn.
- Chất lượng đánh giá của AIE và trả lời của AGT phụ thuộc mô hình AI do quản trị viên cấu hình. Khi thử với gói Gemini miễn phí, số lượt gọi mỗi phút bị giới hạn nên AIE chạy một lượt một lúc; kết quả kỹ năng mềm còn dao động giữa các lần chạy.
- Chấm công Online không xét vị trí, nên với người Từ xa và Hybrid hệ thống chỉ ghi nhận giờ bấm.
- Đơn đã gửi giữ bản chụp form lúc gửi; HR đổi form hay liên kết chỉ ảnh hưởng đơn gửi sau.
- Loại làm thêm giờ có sẵn của bản cài cũ chưa có ô Làm bù cho ngày; muốn dùng thì HR thêm trường Ngày và gắn với Làm bù cho ngày.
- Làm rõ JD và gợi ý tiêu chí đã chạy với Gemini (23/12/2026); AI chỉ gợi ý, HR chọn từng dòng trước khi lưu.

---

## 8. Kiến trúc tóm tắt

Monolith TypeScript: một repo, một process, một database PostgreSQL. Back-end Express 5, Drizzle ORM; front-end React 19, Vite, shadcn/ui. Các module `core`, `att`, `lvo`, `rec`, `aie`, `home` phụ thuộc một chiều (`shared ← core ← att ← lvo`, `core ← rec ← aie`, `home` đọc từ tất cả); chiều ngược lại đi qua port và event trong process. AGT là module tầng trên: mỗi module khai báo công cụ của mình, AGT gọi các công cụ đó với quyền của người đang chat.

**Bên trong mỗi module (back-end):** chia theo MVC: `models` (bảng Drizzle và repository), `services` (nghiệp vụ, kiểm tra quyền và phạm vi dữ liệu), `controllers` (kiểm tra dữ liệu vào bằng zod, gọi service). Module khác chỉ dùng phần module đó xuất ra ở `index.ts`. Lược đồ CSDL đổi qua migration của drizzle-kit (hiện tới 0048). Thông báo và email đi qua bộ notifier chung; chưa cấu hình SMTP (nodemailer) thì thư lưu ở `email_outbox`. CV, file scan hợp đồng và ảnh chấm công lưu trên S3 khi cấu hình trong `.env`, file khác lưu ở ổ đĩa. Xuất Excel bằng exceljs.

**Đơn từ cấu hình được:**
- Schema form và bộ kiểm tra câu trả lời nằm ở `back-end/src/shared/form/`, front-end dùng lại đúng mã này, nên trình duyệt và máy chủ kiểm tra cùng một luật. Điều kiện hiện/ẩn là một tập con nhỏ của json-logic do dự án tự viết, chỉ cho phép 11 phép so sánh, không chạy mã tùy ý.
- Phiên bản form lưu ở bảng `request_type_versions` (loại nghỉ của LVO có bảng riêng `leave_type_versions`, dùng chung cách lưu, khôi phục); mỗi đơn ghi mã phiên bản và bản chụp câu trả lời. Khóa theo loại đơn khi lưu để số phiên bản không trùng khi hai người lưu cùng lúc.
- Mỗi module sở hữu đơn gốc tự đăng ký "effect" của mình qua CORE (ATT: đi muộn, điều chỉnh, đổi ca, làm thêm giờ; LVO: nghỉ, công tác; CORE: xin nghỉ việc, đề xuất): danh sách tham số nghiệp vụ, form mặc định và cách áp dụng khi duyệt. Khi gửi đơn, CORE kiểm tra câu trả lời theo phiên bản form, rút ra giá trị tham số theo liên kết rồi chuyển cho service của module; trường HR thêm chỉ nằm trong bản chụp. Nhờ vậy CORE không cần biết nghiệp vụ của ATT, LVO, đúng chiều phụ thuộc ở trên.
- Mỗi đơn gốc có form mặc định; lúc khởi động loại đơn nào chưa có phiên bản thì được tạo phiên bản 1 từ form mặc định. Cột `fields` cũ của loại đơn và loại nghỉ đã bỏ (migration 0035).
- Trình dựng form ở front-end dùng dnd-kit để kéo thả; form Tạo đơn từ vẽ từ schema (SchemaForm).

**Yêu cầu tuyển dụng:** bảng `rec_requests` có cột `status` (trạng thái chung của bộ duyệt) và `sub_status` (HR soạn JD, chờ xác nhận; chỉ có giá trị khi `status` là PENDING). Duyệt, từ chối, hủy đi qua bộ duyệt chung của CORE; REC chỉ quản lý các bước trước khi tới người duyệt bằng một máy trạng thái nhỏ. Loại duyệt `hiring-request` giống `offer`: không tạo quy trình theo loại, chỉ sửa quy trình mặc định.

**AI:**
- AIE và AGT gọi mô hình theo chuẩn API của OpenAI, nên đổi được giữa Ollama, vLLM và dịch vụ thương mại; bản thử dùng Gemini (gemini-3.5-flash-lite, gemini-embedding-001) qua cổng tương thích OpenAI.
- Đọc CV: pdfjs-dist cho PDF, mammoth cho Word, tesseract.js cho trang scan, đều chạy trong máy chủ. Thông tin cá nhân được che bằng code trước khi gửi ra dịch vụ bên ngoài.
- REC không gọi thẳng AIE: yêu cầu tuyển dụng gọi Làm rõ JD và gợi ý tiêu chí qua cổng `JdAssistPort`, phần gọi mô hình gợi ý tiêu chí dùng chung giữa vị trí và yêu cầu tuyển dụng.
- Vector lưu bằng pgvector. AGT-03 tìm đoạn nội quy kiểu lai: kết hợp tìm theo vector và theo từ khóa (BM25), gộp thứ hạng bằng RRF.
- Lời nhắc có đánh số phiên bản (AIE tới aie-10, AGT tới agt-7) để so kết quả giữa các lần sửa. Có script đánh giá chạy với mô hình thật trên CSDL tạm PGlite: `back-end/scripts/eval-cv.ts` so điểm 10 CV với file đáp án, `back-end/scripts/eval-agt.ts` chạy bộ 33 câu hỏi trong `docs/agt-eval.json`.

**Kiểm thử:** back-end dùng `node --test` trên PGlite (PostgreSQL chạy trong bộ nhớ) và một máy chủ LLM giả có kịch bản; front-end dùng vitest cho các hàm thuần (schema form, trình dựng, điều kiện) và Playwright cho kiểm thử giao diện đầu cuối. Tính năng mới viết test trước rồi mới code.
