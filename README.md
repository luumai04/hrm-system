# HRM

Hệ thống quản lý nhân sự cho doanh nghiệp vừa và nhỏ tại Việt Nam. Đã có 5 module: Core HR (CORE), Chấm công (ATT), Nghỉ phép và Onsite (LVO), Tuyển dụng (REC), AI đánh giá ứng viên (AIE, tiêu chí chấp nhận ở `docs/AIE-AC.md`). AI HR Agent (AGT) làm sau, phạm vi còn AGT-01 đến AGT-03 (đã bỏ AGT-04, AGT-05).

Đặc tả nghiệp vụ nằm trong [docs/](docs/), quy tắc viết code ở [.claude/skills/hrm-code/SKILL.md](.claude/skills/hrm-code/SKILL.md), thiết kế giao diện ở [DESIGN.md](DESIGN.md).

## Yêu cầu

- Node.js 24 trở lên (chạy trực tiếp TypeScript, không cần bước biên dịch back-end)
- PostgreSQL 16

## Chạy khi phát triển

```powershell
cd front-end; npm install
cd ../back-end; npm install
Copy-Item .env.example .env   # sửa DATABASE_URL nếu cần
npm run dev
```

Mở `http://localhost:3000`. Chỉ một lệnh, một cổng: back-end chạy luôn giao diện (Vite nằm trong Express, sửa file ở front-end là trình duyệt tự tải lại) nên không cần chạy riêng front-end. Back-end tự áp dụng migration khi khởi động. Muốn chạy riêng giao diện như trước thì `npm run dev` trong `front-end` (cổng 5173, gọi API sang cổng 3000). Lần đầu đăng nhập bằng `admin@hrm.local` / `Admin@123` và đổi mật khẩu.

Dữ liệu mẫu để xem thử (chỉ chạy được khi database chưa có nhân viên):

```powershell
cd back-end
npm run seed:demo
```

Mật khẩu chung `Demo@123`: Ban giám đốc `tung.phan@saomai.vn`, HR `ha.le@saomai.vn`, Manager `bao.tran@saomai.vn`, Employee `anh.nguyen@saomai.vn`. Toàn bộ tên và công ty là giả lập.

## Chạy production

Monolith: chỉ một process, Express phục vụ cả API và giao diện.

```powershell
cd front-end; npm run build
cd ../back-end; npm start     # http://localhost:3000
```

Phải chạy sau HTTPS: trình duyệt chỉ cấp vị trí cho trang HTTPS hoặc `localhost`, mở bằng `http://` qua IP hay tên miền thì nhân viên không chấm công được.

## Thiết lập chấm công

Admin chọn cách thu thập chấm công ở Cấu hình / Cấu hình chung, nhóm Chấm công:

| Cách thu thập | Nhân viên | Lượt chấm vào hệ thống |
| --- | --- | --- |
| Chấm công trên hệ thống (mặc định) | Có trang Chấm công (GPS, có thể bật camera, giới hạn IP) | Nhân viên tự chấm |
| Máy chấm công / thiết bị bên thứ 3 | Không có trang Chấm công, trang đầu ghi "Chấm công tại máy của công ty" | HR nhập file ở Bảng công / Lượt chấm / Import file, hoặc máy gửi qua API bằng khóa Admin tạo ở Cấu hình / Thiết bị chấm công |

Hai cách đều tính công, duyệt điều chỉnh, chốt kỳ như nhau. Đổi cách thu thập thì lượt chấm đã có vẫn giữ nguyên.

Máy hoặc phần mềm bên thứ 3 gửi lượt chấm:

```http
POST /api/device/punches
Authorization: Bearer <khóa API>
Content-Type: application/json

{ "punches": [{ "employeeCode": "NV00001", "time": "2026-11-18 08:01", "deviceCode": "MAY-01" }] }
```

Tối đa 1.000 lượt một lần, giờ Việt Nam. Lượt sai mã NV, sai thời điểm, thuộc kỳ đã chốt hoặc trùng bị bỏ qua, các lượt khác vẫn nhận; kết quả trả về `accepted` và `rejected` kèm lý do. Khóa chỉ hiện một lần khi tạo, thu hồi được.

Với chấm công trên hệ thống, HR làm hai việc trước khi nhân viên chấm công:

1. **Địa điểm làm việc**: thêm văn phòng, công trường, đặt bán kính (50 đến 1000 m), đánh dấu "Dùng để chấm công hằng ngày". Chưa có địa điểm nào thì không ai chấm công được. Nhân viên đứng trong bán kính của bất kỳ địa điểm nào đã đánh dấu đều hợp lệ.
2. **Ca và lịch mẫu**: số ca mỗi ngày đặt ở Mẫu khung giờ, số lần check-in, check-out đặt trên từng ca (0 đến 4, ít nhất 1 lần). Sửa mẫu thì lịch tự động đổi từ ngày mai.

| Cách chấm | Cấu hình | Nghỉ nửa ngày |
| --- | --- | --- |
| 2 ca, chấm 4 lần (mặc định) | Mỗi ca 1 vào, 1 ra | Được |
| 2 ca, chấm 2 lần | Ca sáng 1 vào, 0 ra; ca chiều 0 vào, 1 ra | Được |
| 1 ca cả ngày, chấm 2 lần | 1 ca 1 vào, 1 ra | Không |
| 1 ca cả ngày, chấm 4 lần | 1 ca 2 vào, 2 ra | Không |

## Kiểm thử

```powershell
cd back-end
npm test                      # PGlite trong bộ nhớ, không cần PostgreSQL
npm run typecheck

# Chạy trên PostgreSQL thật, chỉ chấp nhận database có đuôi _test
$env:TEST_DATABASE_URL = "postgres://postgres:postgres@localhost:5432/hrm_test"
npm test
```

Các file test chạy lần lượt vì khi dùng PostgreSQL thật chúng dùng chung một database.

Đổi schema: sửa `src/modules/<x>/schema.ts` rồi chạy `npm run db:generate` để sinh migration mới. Không xóa migration đã áp dụng.

## Kiến trúc

Một repo, một process, một database. Phụ thuộc giữa các module đi một chiều:

```
shared ← core ← att ← lvo
         core ← rec
home đọc từ tất cả
```

Chiều ngược lại đi qua port do tầng dưới khai báo (`AttendancePort`, `AbsencePort`, `LocationPort`, `AvailabilityPort`) và event trong process (`leave.changed`, `calendar.changed`...). `back-end/src/container.ts` là nơi duy nhất nối các module.

Bên trong mỗi module là MVC, View là front-end React (`front-end/src/modules/<module>`):

```
back-end/src/modules/att/
  index.ts        Facade: dựng service, controller, router; khai báo cấu hình, job; công khai api
  routes.ts       URL -> quyền (can) -> hàm của controller, không có logic
  ports.ts        interface cho phụ thuộc ngược chiều giữa các module
  controllers/    Controller: kiểm tra dữ liệu gửi lên (zod), gọi service, trả JSON
  services/       nghiệp vụ, transaction, audit, thông báo
  models/         Model: schema.ts (bảng Drizzle), *.repo.ts (truy vấn), policy.ts (công thức thuần)
```

Chiều gọi: `routes.ts` → `controllers/` → `services/` → `models/`. Controller không gọi repo; service, model không biết Express; model không gọi service. Mỗi controller ứng với một service cùng tên (`punch.controller.ts` → `punch.service.ts` → `punch.repo.ts`). Middleware chung (`session`, `requireLogin`, `can`) ở `core/controllers/middleware.ts`.

## Cấu hình

Xem `back-end/.env.example`. Không đặt `SMTP_HOST` thì email không gửi thật mà lưu ở bảng `email_outbox` và in ra console; khi đó màn hình hiện mật khẩu tạm và link đặt lại mật khẩu cho HR chuyển tay. Chuyển địa chỉ thành tọa độ dùng OpenStreetMap Nominatim; không có mạng hoặc không tìm thấy thì người dùng đặt ghim trên bản đồ.

Lưu file trên S3: đặt `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`; dịch vụ tương thích S3 (Cloudflare R2, MinIO, Viettel, FPT...) đặt thêm `S3_ENDPOINT`, MinIO đặt `S3_FORCE_PATH_STYLE=true`. Khi đó CV ứng viên, file hợp đồng, ảnh chấm công và file Tài liệu công ty (nội quy, quy chế) lưu lên bucket, các file khác (ảnh đại diện, đính kèm đơn, đính kèm Bảng tin) vẫn ở `STORAGE_DIR`. Không đặt `S3_BUCKET` thì mọi file ở ổ đĩa như trước. File cũ đã nằm trên ổ đĩa chuyển lên bằng:

```powershell
cd back-end; npm run storage:migrate   # chạy lại không chuyển trùng, bản trên ổ đĩa được giữ để tự xóa sau khi kiểm tra
```

## Quyết định khác với tài liệu

| Nội dung | Tài liệu | Hệ thống |
| --- | --- | --- |
| Ngày Lễ ở chế độ Cố định (BR-ATT-05) | Không sinh ca | Vẫn sinh ca, tính đủ định mức công, không cần chấm công (quyết định của chủ dự án). Nghỉ đặc biệt vẫn không sinh ca |
| Cửa sổ chấm công của ca Hành chính | Mặc định 60/60 phút | Ca sáng 60/30, ca chiều 30/60, vì 60/60 làm hai ca chồng nhau, vi phạm BR-ATT-03 |
| Chế độ không duyệt trước OT (BR-ATT-16) | Thời gian có mặt ngoài giờ ca | Không tính giờ nghỉ giữa hai ca |
| Web Check-in ngày có Onsite | Nhận lượt nhưng không tính | Chặn và hướng dẫn dùng GPS, để nhân viên không tưởng đã chấm công |
| Chấm công hằng ngày (ATT mục 10 câu 3) | Chỉ giới hạn IP, GPS chỉ dùng cho Onsite | Bắt buộc GPS, tính khoảng cách Haversine tới địa điểm đã đánh dấu, ngoài bán kính thì báo lỗi và không lưu lượt (quyết định của chủ dự án). Giới hạn IP vẫn áp dụng nếu HR cấu hình. Lượt chấm giữ nguồn Web |
| Cách thu thập chấm công (ATT F09, F10.1) | Một nút "Chấm công", nguồn Web và File Import bật / tắt riêng | Admin chọn một trong hai ở Cấu hình chung (`core.attendance_mode`), thay cho hai cấu hình nguồn Web, File của HR. Chấm công trên hệ thống: nhân viên có trang Của tôi / Chấm công, tab Import file bị ẩn và API từ chối. Máy chấm công / thiết bị bên thứ 3: trang, mục menu, nút chấm ở trang đầu đều ẩn, hệ thống chỉ quản lý thông tin chấm công, dữ liệu vào bằng File Import hoặc API thiết bị (quyết định của chủ dự án). Bản cài cũ đã tắt nguồn Web tự chuyển sang máy chấm công. Onsite vẫn chấm GPS ở cả hai cách |
| API thiết bị chấm công | Không có (chỉ File Import) | Máy hoặc phần mềm bên thứ 3 gửi `POST /api/device/punches` với khóa API trong header `Authorization: Bearer`. Admin tạo, thu hồi khóa ở Cấu hình / Thiết bị chấm công (quyền `att.device`); khóa chỉ hiện một lần, hệ thống lưu mã băm SHA-256 và thời điểm gửi gần nhất. Lượt nhận có nguồn "Máy chấm công (API)", qua cùng kiểm tra với File Import; lượt lỗi bị bỏ qua từng dòng, không hủy cả lần gửi (quyết định của chủ dự án) |
| Lưu file | Không nêu | CV ứng viên, file hợp đồng, ảnh chấm công, file Tài liệu công ty lưu trên S3 hoặc dịch vụ tương thích, cấu hình trong `.env`; các file khác vẫn ở ổ đĩa máy chủ. Không cấu hình S3 thì tất cả ở ổ đĩa. Bảng `files` ghi nơi lưu từng file nên file cũ ở ổ đĩa vẫn đọc được; `npm run storage:migrate` chuyển file cũ lên S3 (quyết định của chủ dự án) |
| Ảnh khi chấm công (ATT v1.2 đã bỏ selfie) | Không có | HR bật / tắt "Bắt buộc chụp ảnh khi chấm công", mặc định tắt (quyết định của chủ dự án). Bật thì phải có ảnh JPG tối đa 2 MB mới chấm được; lượt bị chặn không lưu ảnh. Ảnh chỉ để đối chiếu, không nhận diện khuôn mặt (ATT mục 1.3); ai xem được lượt chấm của nhân viên thì mới mở được ảnh. Chỉ áp dụng trang Chấm công, không áp dụng GPS Onsite |
| Bảng chấm công toàn công ty (ATT F17) | List View và lịch từng người | Thêm bảng nhân viên × ngày trong Bảng công, 3 chế độ: Giờ chấm công (lượt đầu, cuối đã khử trùng, không gồm lượt Điều chỉnh), Ca (lịch hiệu lực đã xuất bản), Công ngày. Ý tưởng từ Tài liệu nghiệp vụ, phạm vi theo quyền Bảng công. Không làm lọc theo văn phòng, khu vực, nút Đổi / Chuyển / Trả ca, xuất Excel theo ngày và cuộn ảo |
| Xác nhận bảng công (ATT-06) | Không có | HR mở đợt xác nhận cho kỳ đã qua ngày cuối và chưa chốt, chọn hạn (mặc định 3 ngày), đổi hạn được, có nút nhắc người chưa xác nhận. Nhân viên có lịch trong kỳ xem số công rồi bấm Xác nhận đúng hoặc Báo ngày sai (chọn ngày, ghi nội dung gửi HR); còn phản hồi chờ HR thì chưa xác nhận được. HR sửa ô công / điều chỉnh trực tiếp nếu cần rồi trả lời, đánh dấu đã xử lý. Không chặn chốt kỳ, bước xem trước chốt kỳ hiện số người đã xác nhận và phản hồi chưa xử lý; quá hạn mà chưa xác nhận thì coi như đồng ý. Trong đợt xác nhận, nhân viên tạo được đơn điều chỉnh cho ngày của kỳ đó dù đã quá hạn BR-ATT-14, vẫn tính giới hạn số lần mỗi kỳ (quyết định của chủ dự án). Thông báo NTF-ATT-07 (mở, nhắc), NTF-ATT-08 (báo sai tới HR), NTF-ATT-09 (HR đã xử lý) |
| Quyền của System Admin trong ATT (mục 2.1) | Không có quyền nghiệp vụ | Admin xem được toàn công ty: bảng công, kết quả, lượt chấm gồm vị trí và ảnh, xuất Excel (quyết định của chủ dự án). Chỉ đọc: không sửa ô, không điều chỉnh, không chốt kỳ, không import, không chấm công |
| Tạo đơn nghỉ (LVO F04.1, F04.3) | HR chỉ tạo cho mình; HR chỉ hủy đơn đã duyệt | HR tạo hộ nhân viên, có thể duyệt luôn không qua quy trình (ý tưởng từ Tài liệu nghiệp vụ). Tạo hộ không xét hạn báo trước, vẫn chặn khi không đủ số dư hoặc kỳ đã chốt; không tự duyệt đơn của mình. Duyệt luôn thì quy trình ghi HR duyệt thay ở mọi cấp. HR hủy được cả đơn chờ duyệt để sửa đơn tạo nhầm |
| Quỹ phép (LVO F03) | Bảng số dư | Thêm trang Quỹ phép của tôi; bảng của HR thêm mã, thâm niên, tìm kiếm, lịch sử từng người (ý tưởng từ Tài liệu nghiệp vụ). Không làm quỹ Online theo thâm niên, nhóm phép, nghỉ theo giờ. Phần lẻ khi cộng dồn vẫn vào tháng 12 theo BR-LVO-02, không theo tháng 1 của tài liệu tham khảo |
| Hợp đồng lao động (CORE mục 1.3) | Ngoài phạm vi | Có quản lý hợp đồng (quyết định của chủ dự án): 3 loại Thử việc, Xác định thời hạn, Không xác định thời hạn; số, ngày ký, hiệu lực, hết hạn, ghi chú nội bộ, file scan. Không có lương. Một người không có hai hợp đồng trùng thời gian; ký tiếp là tạo hợp đồng mới. HR thêm, sửa, xóa, chấm dứt; nhân viên chỉ đọc của mình, không thấy ghi chú; Manager, Admin không xem. Mặc định báo HR một lần trước 30 ngày (HR đổi ở Cấu hình chung) và một lần khi đã hết hạn, chỉ cảnh báo, không tự cho nghỉ việc. Hợp đồng không phải thử việc có hiệu lực thì hồ sơ tự thành Chính thức, ngày chính thức theo ngày hiệu lực; xóa hợp đồng không tự đổi ngược hồ sơ |
| Vai trò Ban giám đốc (BR-CORE-19) | 5 vai trò hệ thống | Thêm vai trò hệ thống thứ 6 (quyết định của chủ dự án): xem toàn công ty, chỉ đọc, không đổi cấu hình; đọc đủ dữ liệu nhạy cảm như HR (hồ sơ, hợp đồng kèm ghi chú, lý do nghỉ, ảnh và vị trí chấm công, ứng viên, CV, điểm AI). Duyệt đơn của người mình quản lý, cấp Ban giám đốc trong Thiết lập duyệt và nhu cầu tuyển dụng (cùng HR, ai duyệt trước cũng được). Chỉ Admin gán được vai trò này. Trang đầu là trang số liệu riêng, theo kỳ công, so kỳ trước, chia phòng ban; chỉ Ban giám đốc thấy |
| Số lần chấm công (BR-ATT-11) | Mỗi ca 1 vào, 1 ra | HR đặt theo từng ca (quyết định của chủ dự án). Chưa đủ số lần thì tính thiếu chấm công, 0 công |
| Nghỉ nửa ngày (LVO mục 1.4) | Buổi nghỉ phủ các ca theo giờ vào | Chặn nếu ngày có ca trên 0,5 công hoặc không có ca đúng buổi, vì ca cả ngày không chia đôi được |
| Sửa mẫu khung giờ, lịch mẫu | Không nêu | Lịch tự động sinh lại từ ngày mai, để ca cũ và ca mới không chồng nhau |
| Hồ sơ nhân viên (CORE F04.3) | 15 trường | Thêm, đều không bắt buộc: ngày chính thức (≥ ngày vào làm), Full-time / Part-time, nơi sinh, quê quán, quốc tịch, dân tộc, tình trạng hôn nhân, ngày và nơi cấp CCCD, địa chỉ thường trú, liên hệ khẩn cấp, trình độ, chuyên ngành, trường. Không có lương, thuế, bảo hiểm (CORE mục 1.3). Các trường mới ngoài "thông tin cơ bản" nên Admin không thấy |
| Nhân viên tự cập nhật hồ sơ (CORE-05; CORE mục 10 câu 1) | Không, chỉ HR sửa | Nhân viên đề nghị sửa mọi trường Cá nhân, Liên hệ, Học vấn (kể cả họ tên, ngày sinh, CCCD), kèm tối đa 3 file minh chứng; trường Công việc vẫn chỉ HR sửa. HR duyệt 1 cấp, không qua chuỗi duyệt Đơn từ, Manager không tham gia; duyệt mới ghi vào hồ sơ và lịch sử (ghi chú "Theo đề nghị của nhân viên"), từ chối phải có lý do (quyết định của chủ dự án). Mỗi người chỉ có 1 đề nghị chờ duyệt, người gửi tự hủy được. Đề nghị hiện ở "Cần bạn duyệt" của HR và đầu trang Nhân viên, không tính vào số đơn của Đơn từ. Báo HR NTF-CORE-06, báo kết quả NTF-CORE-07 |
| Import hồ sơ nhân viên (CORE-06; CORE mục 10 câu 2) | Không trong phiên bản này | HR nhập từ file .xlsx / .csv theo file mẫu (29 cột, sheet Danh mục có mã phòng ban và chức danh), tối đa 1.000 dòng, 5 MB. Xem trước báo lỗi từng dòng; như BR-ATT-09, dòng lỗi bỏ qua, dòng hợp lệ vẫn nhập, mỗi dòng một transaction. Mặc định tạo luôn tài khoản vai trò Employee; chưa cấu hình email thì mật khẩu tạm chỉ hiện một lần cho HR tải về máy, không lưu trên máy chủ (quyết định của chủ dự án). Ô ngày nhận dd/mm/yyyy hoặc ô ngày của Excel; SĐT, CCCD bị Excel bỏ số 0 đầu thì tự bù |
| Thâm niên, mức hoàn thiện hồ sơ | Không nêu | Thâm niên tính từ ngày vào làm đến hôm nay hoặc ngày nghỉ việc. Hồ sơ "hoàn thiện" khi có đủ CCCD, ngày cấp, nơi cấp, địa chỉ hiện tại, địa chỉ thường trú, người và SĐT liên hệ khẩn cấp, trình độ, ảnh đại diện; chỉ HR thấy |
| Gợi ý lịch phỏng vấn (REC-04) | Không có | Form tạo / đổi lịch phỏng vấn gợi ý khung giờ trong 7 ngày tới mà mọi người phỏng vấn cùng rảnh: nằm trọn trong ca đã xuất bản (trừ giờ nghỉ giữa ca), không trùng đơn nghỉ theo buổi hay Onsite (kể cả đơn đang chờ, quyết định của chủ dự án) và các vòng đã lên lịch; bước 30 phút, tối đa 24 khung, bấm để điền giờ. REC khai báo AvailabilityPort, LVO cài đặt, container.ts nối |
| Thư mời phỏng vấn, thư mời nhận việc (REC-06) | Không có | Hai mẫu thư (tiêu đề, nội dung có biến {ung_vien}, {vi_tri}, {thoi_gian}, {link_phan_hoi}...) ở Cấu hình / Tuyển dụng; HR xem và sửa từng thư trước khi gửi. Thư mời phỏng vấn chỉ gửi khi HR bấm ở từng vòng, kèm lịch hẹn .ics (giờ UTC). Thư mời nhận việc chỉ gửi ở giai đoạn Đề nghị: ngày nhận việc, hợp đồng đầu tiên, nơi làm việc, hạn phản hồi, ghi chú; không có lương. Ứng viên mở link (token, không cần đăng nhập) để Nhận việc hoặc Từ chối kèm lời nhắn; nhận thì hồ sơ tự sang Đã tuyển và ngày vào làm khi chuyển thành nhân viên lấy theo offer; từ chối thì hồ sơ vẫn ở Đề nghị để HR quyết (quyết định của chủ dự án). Mỗi hồ sơ chỉ một thư đang chờ; quá hạn thì tự Hết hạn. Chưa cấu hình email thì màn hình hiện link / file .ics để HR gửi tay. Báo HR NTF-REC-07 (ứng viên phản hồi), NTF-REC-08 (hết hạn) |
| Báo cáo hiệu quả tuyển dụng (REC-07) | Mục 8.4 chưa làm | Tuyển dụng / Báo cáo cho HR, Ban giám đốc, tính theo hồ sơ nộp trong khoảng ngày (lọc theo vị trí): phễu 5 giai đoạn (hồ sơ bị loại, rút vẫn tính ở các bước đã qua), thời gian tuyển trung bình, tỷ lệ nhận offer (trên thư đã có kết quả), nguồn ứng viên, lý do loại / rút, điểm AI đã xác nhận theo kết quả tuyển, bảng theo vị trí |
| Vị trí tuyển dụng (REC F02.2) | JD, hạn, người phụ trách | Thêm hình thức Full-time / Part-time, nơi làm việc, mức lương từ – đến (trống là Thỏa thuận), kinh nghiệm, trình độ tối thiểu |
| Ứng viên (REC F04.1) | 7 trường | Thêm, đều không bắt buộc: ngày sinh, giới tính, địa chỉ, công ty và chức danh hiện tại, số năm kinh nghiệm, trình độ, trường, chuyên ngành, lương mong muốn, ngày có thể đi làm, link hồ sơ. Ngày sinh, địa chỉ, lương mong muốn, link chỉ HR thấy; ẩn danh (BR-REC-15) xóa cả các trường cá nhân này |
| Sửa ca ngày đã xuất bản (ATT F05.5) | Bắt buộc nhập lý do | Kéo thả hoặc chọn ca trên ma trận lưu ngay, không mở form; lý do ghi mặc định "Sửa trên ma trận phân ca" (quyết định của chủ dự án). Vẫn tính lại công và gửi NTF-ATT-05. Nhân viên chế độ Cố định cũng sửa được theo cách này |
| Phân ca vào ô trống (ATT F05.1) | Nháp chỉ cho nhân viên Theo ca | Ô chưa có ca đã xuất bản (kể cả ngày vừa xóa ca) thì ca kéo vào luôn là Nháp, cả với nhân viên Cố định; chỉ có hiệu lực khi bấm Xuất bản (quyết định của chủ dự án). Lịch tự động hằng ngày không chèn vào ô đã có lịch |
| Trang Tổng quan theo vai trò | Trang đầu chung theo quyền; Ban giám đốc có trang số liệu riêng | Mỗi vai trò một phần riêng: Ban giám đốc (số liệu công ty theo kỳ), HR (hôm nay, ai vắng, việc của HR, tuyển dụng), Manager (duyệt đơn, team hôm nay, cảnh báo quá tải trong team), Interviewer (lịch phỏng vấn), Của tôi (chấm công, việc cần làm, công tháng), System Admin (tài khoản, nhật ký). Người giữ nhiều vai trò thấy các phần gộp trên một trang, sắp theo Ban giám đốc > HR > Manager > Interviewer > Của tôi > Admin; khối dùng chung (Cần bạn duyệt, ai vắng hôm nay, cảnh báo) chỉ hiện một lần (quyết định của chủ dự án). Bảng tin và sinh nhật, kỷ niệm ở mọi vai trò |
| Bảng tin nội bộ (HOME-01) | Không có | HR đăng, sửa, gỡ, ghim tin; gửi cả công ty hoặc một số phòng ban (gồm phòng con); đặt ngày hết hiển thị; người nhận được báo NTF-CORE-08. Tin nằm đầu trang Tổng quan và trang Bảng tin; mở tin là đánh dấu đã đọc; HR xem ai chưa đọc, ai chưa có tài khoản. Tin đính kèm được ảnh JPG, PNG và PDF, Word, Excel, tối đa 5 file mỗi tin, mỗi file 10 MB; ảnh hiện dạng lưới nhỏ, bấm phóng to, trang Tổng quan chỉ hiện ảnh đầu; link dán trong nội dung tự bấm được (chỉ http, https). Chỉ người nhận tin còn hạn và HR mở được file; gỡ tin xóa luôn file (quyết định của chủ dự án 18/11/2026). Bảng thuộc CORE (home không có bảng) |
| Tài liệu công ty (nguồn cho AGT-03) | Văn bản nội quy là bảng agt_documents của AGT | Mục Tài liệu ở menu mọi vai trò, bảng thuộc CORE (company_documents, company_document_versions) để dùng được khi chưa có AI; AGT sau này chỉ đọc văn bản đang áp dụng qua core.api.currentDocuments và giữ đoạn văn, vector. HR đăng văn bản PDF hoặc Word (.docx), tối đa 20 MB, kèm loại (HR sửa danh sách ở Cấu hình / Tài liệu), số hiệu, mô tả, ngày hiệu lực. Sửa đổi là thêm phiên bản mới, không sớm hơn ngày hiệu lực của bản trước; bản hiện hành là bản mới nhất đã tới ngày hiệu lực, bản cũ vẫn xem được. Đăng văn bản hoặc phiên bản mới tự đăng một tin trên Bảng tin cho cả công ty, có nút Xem văn bản. Không cần nhân viên xác nhận đã đọc. HR ngừng áp dụng thì nhân viên không thấy, không mở được file (quyết định của chủ dự án 18/11/2026) |
| Việc cần làm, ai vắng hôm nay, sinh nhật (HOME-02, 03, 04) | Không có | Việc cần làm: ca thiếu chấm công còn điều chỉnh được (trong hạn BR-ATT-14 hoặc đợt xác nhận), bảng công chờ xác nhận, đơn bị yêu cầu bổ sung, phiếu phỏng vấn chưa nộp. Ai vắng hôm nay: danh sách tên chưa chấm công, đi muộn (tính từ giờ vào so với giờ bắt đầu ca), nghỉ, Onsite, làm ngoài văn phòng, trong phạm vi Kết quả chấm công (Manager team, HR, Ban giám đốc, Admin cả công ty). Sinh nhật, kỷ niệm năm làm việc trong tháng và người mới 30 ngày, toàn công ty, chỉ ngày-tháng sinh (quyết định của chủ dự án) |
| Cảnh báo quá tải (SHR-04) | Không có | Theo quy tắc, không AI: OT tháng hoặc năm đạt % giới hạn (mặc định 80%), làm liền không nghỉ (mặc định 7 ngày), phép năm trước còn dư sắp hết hạn (mặc định 30 ngày); HR đổi ngưỡng ở Cấu hình / Cảnh báo quá tải. Hiện trên Tổng quan theo phạm vi; job hằng ngày báo nhân viên và quản lý trực tiếp một lần cho mỗi lần chạm ngưỡng (bảng alert_log), mã NTF-SHR-04 (quyết định của chủ dự án) |
| Menu | Không nêu | Menu cây drill-down; trang cùng chủ đề gộp thành tab (Bảng công, Tuyển dụng, Thiết lập chấm công, Thiết lập đơn từ, Tài khoản và phân quyền). Nhân viên gồm cây phòng ban và sơ đồ tổ chức drill-down |
| Người duyệt (ATT, LVO mục 2.3; CORE "không có Workflow Builder") | Một cấp: Quản lý trực tiếp, không có thì HR | HR thiết lập chuỗi duyệt cố định cho từng loại đơn (nghỉ, OT, điều chỉnh công, đổi ca, Onsite), 1 đến 5 cấp, mỗi cấp là Quản lý trực tiếp, Trưởng phòng, HR hoặc một người cụ thể. Mặc định 1 cấp Quản lý trực tiếp như tài liệu. Cấp rơi vào người gửi tự bỏ qua; thiếu quản lý / trưởng phòng thì HR duyệt. Thêm "Yêu cầu bổ sung": đơn vẫn Chờ duyệt, gắn nhãn Chờ bổ sung cho tới khi người gửi bổ sung. Không phải công cụ dựng quy trình: không rẽ nhánh, không duyệt song song, không SLA |
| Module Đơn từ | Đơn nghỉ (LVO), điều chỉnh công, đổi ca, OT (ATT), Onsite (LVO) là các màn riêng | Một module Đơn từ gồm Đơn từ, OT, Onsite, Quỹ phép; Loại đơn và Thiết lập duyệt nằm ở Cấu hình, mục Thiết lập đơn từ. Nghỉ phép, Điều chỉnh chấm công, Đổi ca là các loại đơn chung một danh sách và một nút Tạo đơn từ (ý tưởng từ Tài liệu nghiệp vụ HRM). Chỉ gộp ở giao diện: dữ liệu và quy tắc vẫn thuộc LVO, ATT. Duyệt đơn nằm trong module này (tab Cần duyệt). Không làm người theo dõi, thảo luận, SLA, làm bù của tài liệu tham khảo |
| Cảnh báo thiếu người khi duyệt (LVO-05) | Không có | HR đặt ngưỡng ở Cấu hình / Thiết lập đơn từ / Ngưỡng nhân sự: theo phòng ban, cho mọi ca hoặc một ca (ngưỡng theo ca ưu tiên), bật / tắt được. Khi duyệt đơn nghỉ, Onsite, đổi ca, người duyệt (và HR) thấy từng ngày, từng ca của phòng người vắng: số người còn làm / có lịch, ngưỡng, ai vắng, và các đơn khác trùng ngày. Tính khi mở đơn, không lưu: lịch hiệu lực trừ người có đơn nghỉ (theo buổi), Onsite (cả ngày), đổi ca đang chờ; đơn đang chờ cũng tính là vắng. Dưới ngưỡng thì cảnh báo ở chi tiết đơn và ở hộp Cần bạn duyệt, không chặn duyệt. Chỉ đếm nhân viên đúng phòng ban đó, không gồm phòng con, người Tạm nghỉ không tính |
| Lịch vắng mặt của team (LVO-06) | Không có | Mục Đơn từ / Lịch vắng mặt: lịch tháng gộp nghỉ phép, Onsite, đơn đang chờ (viền nét đứt). Employee thấy phòng mình, Manager thêm team, HR và Ban giám đốc cả công ty và lọc theo phòng ban. Đồng nghiệp chỉ thấy loại vắng mặt (Nghỉ, Nghỉ sáng / chiều, Onsite, tên loại "Tính là đi làm" như Làm việc từ xa), không thấy loại nghỉ cụ thể hay lý do. Form tạo đơn nghỉ hiện luôn ai đã vắng trong những ngày đã chọn. Điện thoại hiện danh sách theo ngày |
| Loại đơn tính là đi làm (LVO chỉ có loại nghỉ và Onsite) | Hội nghị, tập huấn đi qua Onsite, bắt GPS | Loại đơn có thêm tùy chọn "Tính là đi làm" (luôn có lương, không trừ phép). Đơn được duyệt thì ca đó đủ công như ngày đi làm, không cần chấm công, cộng vào công đi làm chứ không cộng vào nghỉ có lương, ô bảng công hiện mã loại đơn. Có sẵn WFH (Làm việc từ xa), DT (Đào tạo), HN (Hội nghị, hội thảo); HR thêm được loại khác. Onsite vẫn giữ cho trường hợp cần xác thực GPS tại địa điểm (quyết định của chủ dự án) |
| Kích hoạt đánh giá AI (AIE mục 4) | "Tự động đánh giá khi có CV mới" mặc định Có | Mặc định Không: thêm CV chỉ lưu CV, HR bấm Phân tích ở hồ sơ hoặc "Phân tích N hồ sơ mới" ở bảng xếp hạng. Vị trí chưa có bộ tiêu chí thì hộp thoại tạo bộ tiêu chí từ JD, HR sửa trọng số rồi "Lưu và phân tích". Hồ sơ upload hàng loạt vẫn trích xuất ngay để điền họ tên, email, SĐT (quyết định của chủ dự án) |
| Tóm tắt ứng viên, điền liên hệ từ CV (AIE F01.2) | Chỉ gửi họ tên, email, SĐT cho hồ sơ upload hàng loạt | Mỗi CV có thêm bản tóm tắt 3–5 dòng (học vấn, kinh nghiệm, kỹ năng), sinh từ hồ sơ trích xuất đã bỏ họ tên và liên hệ. Email, SĐT trên CV điền vào ô còn trống của mọi hồ sơ, không ghi đè điều HR đã nhập, để thư mời và offer có địa chỉ gửi. Đoạn giải thích và lý do từng tiêu chí luôn được lọc thông tin cá nhân trước khi lưu (BR-AIE-12) |
| Câu hỏi phỏng vấn riêng (AIE-03) | Chưa có đặc tả chi tiết | HR bấm Tạo câu hỏi: mỗi tiêu chí Một phần, Không đáp ứng, Không đủ thông tin (sau điều chỉnh của HR) được 1–2 câu, tối đa 10 tiêu chí; một lần gọi mô hình cho cả hồ sơ, gửi học vấn, kinh nghiệm, kỹ năng trích từ CV (đã bỏ họ tên, email, SĐT) để câu hỏi bám vào nền tảng của ứng viên, không gửi nguyên văn CV. Hồ sơ có đúng một vòng đã lên lịch thì tự gán, nhiều vòng thì HR chọn; tối đa 10 câu mỗi vòng; HR tự thêm, sửa, bỏ. Interviewer chỉ thấy tên tiêu chí, câu hỏi, ý cần nghe trong phiếu, không thấy mức, lý do hay biết câu hỏi do AI soạn; ghi câu trả lời ở ô ghi chú của tiêu chí. Chạy lại đánh giá thì câu gợi ý cũ ẩn, câu đã gán giữ nguyên (quyết định của chủ dự án) |
| Gợi ý ứng viên từ kho hồ sơ (AIE-04) | Chưa có đặc tả chi tiết | HR bấm Tìm trong kho hồ sơ ở vị trí Đang tuyển có bộ tiêu chí hợp lệ. Kho là ứng viên chưa ẩn danh đã Loại hoặc Rút ở vị trí khác, không có hồ sơ ở vị trí này và không còn hồ sơ đang xử lý. Lọc 5 người có vector hồ sơ gần vector JD nhất, chấm nhanh nền mỗi người 1 lần gọi mô hình cho cả bộ tiêu chí (cùng quy tắc bằng chứng, số năm kinh nghiệm, bảng điểm). Thêm vào vị trí bắt buộc HR xác nhận ứng viên đã đồng ý; hệ thống tạo hồ sơ Mới, sao CV cũ thành file riêng. Người đã thêm hoặc bỏ qua không được gợi ý lại. Worker chấm từng người một để không lấn lượt đánh giá CV (quyết định của chủ dự án) |
| Tổng hợp phiếu phỏng vấn (AIE-05) | Chưa có đặc tả chi tiết | HR bấm Tổng hợp theo một vòng hoặc mọi vòng. Mô hình chỉ viết đoạn tóm tắt, người phỏng vấn được gọi bằng chữ cái; tiêu chí lệch (từ 2 phiếu, chênh từ 2 điểm), đếm đề xuất và bảng AI chấm CV so với điểm phỏng vấn do code tính. Phiếu mới nộp hoặc mở lại thì bản tổng hợp hiện cần làm lại, không tự gọi mô hình. Chỉ HR và Ban giám đốc xem |
| Báo cáo Chất lượng AI (AIE mục 8.4) | Mục 8.4 chưa làm | Tuyển dụng / Chất lượng AI cho HR, Ban giám đốc: tỷ lệ tiêu chí HR đổi mức và tỷ lệ Không đủ thông tin, theo vị trí và theo tiêu chí (tiêu chí có từ 5 lượt chấm), lọc khoảng ngày, vị trí |
| Tổng quan điều hành của Ban giám đốc (SHR-02) | Trang số liệu theo kỳ công: tổng nhân sự, nghỉ việc, công, OT, vắng, hợp đồng | 8 chỉ số, 5 chỉ số đầu so với kỳ trước (tổng nhân sự, tỷ lệ nghỉ việc, công / định mức, OT bình quân giờ mỗi người, tỷ lệ vắng; vị trí đang mở, hợp đồng hết hạn trong 90 ngày, đơn chờ duyệt quá 2 ngày làm việc là tình trạng hiện tại nên không có số kỳ trước) và bảng phòng ban × 8 chỉ số. Tỷ lệ nghỉ việc = số nghỉ trong kỳ / quân số bình quân (đầu kỳ + cuối kỳ) / 2. Tỷ lệ vắng = (vắng không phép + nghỉ không lương + nghỉ phép có lương) / công định mức, loại đơn "Tính là đi làm" không tính là vắng (quyết định của chủ dự án 18/11/2026). Kỳ đang chạy thì công tính từ đầu kỳ đến hết hôm qua và so với cùng số ngày đầu kỳ trước, nên khác số công chuẩn cả kỳ của Bảng công. Quân số: cuối kỳ = đầu kỳ + vào − nghỉ, người nghỉ việc tính từ ngày sau ngày làm việc cuối |
| Chế độ xem của báo cáo (SHR-02) | Mỗi báo cáo một cách xem | Báo cáo Nhân sự, Chấm công và OT, Phép và vắng mặt có 3 chế độ: **Bảng** (bảng chi tiết sẵn có), **Biểu đồ** (cột, cột chồng khi chỉ số cộng được, đường theo thời gian, thanh ngang xếp hạng cho chiều khác; chọn trục, chia theo, chỉ số) và **Pivot** (chọn dòng, cột, chỉ số, Tổng hoặc Trung bình; có cột và dòng Tổng; xuất Excel đúng bảng đang xem). Tổng quan điều hành có Bảng và Biểu đồ. Pivot tự viết, không thêm thư viện (quyết định của chủ dự án 18/11/2026). Nhân sự và Chấm công chọn từ kỳ đến kỳ, tối đa 12, có chiều Tháng hoặc Kỳ công; Phép theo năm có đủ 12 tháng. Lựa chọn chế độ, chiều, chỉ số nhớ theo trình duyệt. Không làm biểu đồ tròn vì khó đọc khi quá 4 đến 5 phần |
| Vòng đời nhân viên: đơn xin nghỉ việc, hậu quả khi nghỉ việc, hồ sơ cần hoàn tất (CORE) | Chưa có | Chủ dự án chốt 19/11/2026. Đơn xin nghỉ việc là loại đơn thứ 6 trong Đơn từ, nhân viên tự gửi, mặc định duyệt Quản lý trực tiếp rồi HR, không ràng buộc báo trước; duyệt xong HR bấm Cho nghỉ việc ở hồ sơ (điền sẵn ngày, lý do; vẫn phải chọn người thay thế theo BR-CORE-12) thì đơn Hoàn thành, báo HR NTF-CORE-09. Nghỉ việc có hiệu lực thì hệ thống tự hủy đơn đang chờ duyệt của người đó, hủy đơn đã duyệt bắt đầu sau ngày nghỉ (hoàn phép; Onsite đi chung thì chỉ bớt người đó), chấm dứt hợp đồng đang hiệu lực đúng ngày nghỉ; không gửi thông báo tóm tắt. Trang Hồ sơ cần hoàn tất cho HR liệt kê nhân viên chưa có tài khoản, hợp đồng đang hiệu lực, lịch làm việc hoặc quản lý trực tiếp (Ban giám đốc không bị tính thiếu quản lý). Quyền core.resignation. Không làm đánh giá thử việc (chủ dự án chốt 19/11/2026): hết thử việc chỉ cảnh báo hợp đồng, HR tự ký hợp đồng mới |
| Báo cáo Nhân sự (CORE mục 8.4) | Mục 8.4 chưa làm | Báo cáo / Nhân sự cho HR, Ban giám đốc (quyền core.report; Manager không xem vì có hợp đồng): theo kỳ công, số người đầu kỳ, cuối kỳ, vào, nghỉ, điều chuyển và tỷ lệ nghỉ việc theo phòng; cơ cấu theo phòng, Full-time / Part-time, thâm niên (dưới 1 năm, 1 đến dưới 3, 3 đến dưới 5, từ 5 năm); danh sách người vào, người nghỉ; hợp đồng và thử việc hết hạn trong 90 ngày, kể cả hợp đồng đã hết hạn chưa ký tiếp. Phòng ban của từng người lùi theo lịch sử điều chuyển, nên kỳ đã qua không bị tính theo phòng hiện tại |
| Báo cáo Chấm công và OT (ATT mục 8.4) | Mục 8.4 chưa làm | Báo cáo / Chấm công và OT (quyền att.report: HR, Ban giám đốc cả công ty, Manager team): mỗi người một dòng gồm công định mức, công thực tế, đi muộn, về sớm, thiếu chấm công, vắng, công theo từng loại đơn, giờ OT đã duyệt và thực tế, OT tháng và năm lũy kế so với giới hạn trong Cấu hình chung. Từ ngưỡng cảnh báo quá tải (mặc định 80%) ô tô màu và hiện "Gần chạm giới hạn", từ 100% là "Vượt giới hạn". Có dòng tổng theo phòng và xuất Excel. Kỳ đang chạy thì công tính đến hết hôm qua. OT lũy kế tính tháng của ngày cuối kỳ và cả năm đến ngày đó |
| Báo cáo Phép và vắng mặt (LVO mục 8.4) | Mục 8.4 chưa làm | Báo cáo / Phép và vắng mặt theo năm (quyền lvo.report, phạm vi như trên): số dư từng người (được cấp gồm điều chỉnh, chuyển năm, đã dùng, chờ duyệt, còn lại, phép chuyển năm sắp hết hạn theo ngưỡng cảnh báo quá tải) và biểu đồ cột chồng số ngày nghỉ đã duyệt theo tháng, chia theo loại đơn. Onsite tính theo ngày làm việc của từng người tham gia (loại ngày theo Working Calendar). Mỗi loại đơn một màu cố định, loại do HR thêm gom vào "Loại khác"; có dạng bảng đi kèm |
| Lịch phỏng vấn của Manager (REC mục 2.2) | Phòng ban; của mình | Trước đây Manager chỉ thấy vòng của phòng mình nên không thấy vòng được phân công ở phòng khác; đã sửa thành phòng ban hoặc vòng mình được phân công |

## Chưa làm

- Báo cáo mục 8.4 đã có cho CORE (Nhân sự), ATT (Chấm công và OT), LVO (Phép và vắng mặt) và REC (REC-07); chưa có báo cáo Vận hành AI của Admin.
- AIE: chưa đo hiệu năng và chất lượng với mô hình thật (AIE mục 9.3, AC-M.23, M.24); tool cho AGT (mục 9.4) làm cùng AGT.
- JD dạng văn bản thường, chưa có định dạng; chưa xuất PDF.

## Giới hạn đã biết

- Tọa độ do trình duyệt gửi lên nên ứng dụng giả vị trí có thể qua mặt, máy chủ không phát hiện được. Muốn chặt hơn thì HR bật thêm giới hạn IP.
- Sửa ca mẫu (giờ, số lần chấm) không lưu theo lịch sử: ngày đã tính được giữ kết quả cũ, nhưng nếu ngày đó bị tính lại (ví dụ duyệt điều chỉnh) thì dùng cấu hình mới. Chốt kỳ công trước khi đổi cấu hình lớn.
