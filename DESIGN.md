# Design

Bản chốt giao diện Onroll, rút từ skill `ui-ux-pro-max` (`.claude/skills/ui-ux-pro-max`): style **Minimalism & Swiss**, palette **Professional blue** (nhóm "CRM & Client Management"), mật độ dày cho dashboard, chuyển động nhẹ. Component lấy từ shadcn; file này quyết định chúng trông thế nào.

## Hướng đi

Công cụ làm việc hằng ngày cho doanh nghiệp vừa và nhỏ: sáng, sạch, dày thông tin nhưng dễ quét. Màu xanh dương đánh dấu chỗ bấm được và vị trí hiện tại; màu trạng thái (xanh lá, vàng, đỏ, tím) chỉ dùng để nói về dữ liệu. Nhìn vào màn hình phải biết ngay: đang ở đâu, việc gì cần làm, bấm vào đâu.

**Yếu tố riêng của sản phẩm: dải công.** Mỗi ngày trong kỳ là một ô nhỏ tô màu theo trạng thái công (ATT F17.2). Dải công xuất hiện ở trang đầu nhân viên, hồ sơ nhân viên và bảng công. Trang Công của tôi không có dải vì lịch tháng ngay bên dưới đã đủ (chốt 30/12/2026).

## Màu

| Token | Giá trị | Dùng cho |
| --- | --- | --- |
| `--background` | `#f8fafc` | Nền ứng dụng |
| `--card` | `#ffffff` | Thẻ, dialog |
| `--foreground` | `#0f172a` | Chữ chính |
| `--muted-foreground` | `#475569` | Chữ phụ, đạt 7:1 trên trắng |
| `--muted` | `#f1f5f9` | Vùng phụ, đầu bảng, ô KPI |
| `--border` | `#e2e8f0` | Viền thẻ, bảng |
| `--rule` | `#eef2f6` | Kẻ hàng |
| `--input` | `#cbd5e1` | Viền ô nhập |
| `--primary` | `#2563eb` | Nút chính, liên kết, mục menu đang chọn, focus |
| `--primary-soft` | `#eff6ff` | Nền mục đang chọn, hàng hover, ô icon |
| `--accent-data` | `#2563eb` | Dữ liệu chính, hôm nay, gạch chân tab |
| `--destructive` | `#dc2626` | Xóa, lỗi, số thông báo |
| `--rail` | `#1e3a8a` | Nền thanh menu |
| `--rail-raised` | `#2a4899` | Hộp mục con, ô tài khoản, mục hover trên thanh menu |
| `--rail-on` | `#3b5bb0` | Mục con đang chọn |
| `--rail-foreground` / `--rail-muted` | `#e4edff` / `#bfd3fb` | Chữ menu / nhãn nhóm, chữ phụ trên thanh menu |

Trạng thái ngày công theo spec F17.2, cặp nền nhạt và chữ đậm (giữ nguyên):

| Trạng thái | Nền | Chữ |
| --- | --- | --- |
| Đủ công (xanh lá) | `#dcfae5` | `#04250e` |
| Đi muộn / về sớm (vàng) | `#fff4cc` | `#7a4a00` |
| Thiếu chấm công, vắng (đỏ) | `#ffedea` | `#831c1e` |
| Nghỉ phép, lễ (tím, do spec quy định) | `#f0e9f7` | `#54307a` |
| Không có ca (xám) | `#eef0f1` | `#55585a` |
| Chưa tính công (nền thẻ, viền đứt; ngoài spec) | `#ffffff` | `#55585a` |

Không gradient trang trí, không glass, không chế độ tối. Không đặt mã màu cứng trong component: dùng token.

## Chữ

- **Be Vietnam Pro** (thiết kế cho tiếng Việt) cho toàn bộ giao diện, tự host qua `@fontsource`. Skill không có font khớp "tiếng Việt + dashboard" nên chọn thủ công.
- **IBM Plex Mono** chỉ cho mã (`NV00001`, mã ca, mã đơn).
- Cỡ: tiêu đề trang 22px/700, tiêu đề khối 15px/600, chữ thường 14px, nhãn và meta 12px (không nhỏ hơn). Số KPI 28px/600.
- Mọi cột số dùng `tabular-nums` và căn phải.

## Bố cục

- Thanh menu 256px (224px khi màn hẹp hơn 1280px) nền xanh đậm một màu (`--rail`, không gradient); vùng trang gồm top bar chiếm hết phần còn lại, cao hết màn hình, không khung, không bo góc (chốt 25/12/2026, lấy ý tưởng thanh menu từ Midone Rubick).
- Menu dạng cây drill-down, chia nhóm Cá nhân, Quản lý, Hệ thống (`group` trong `nav.ts`): mục cấp 1 có icon, bấm để mở mục con trong hộp `--rail-raised`; mục chứa trang đang xem mở sẵn, đóng/mở được nhớ lại. Mục cấp 1 đang chọn là viên sáng nối liền vào khung trang, chữ xanh; mục con đang chọn nền `--rail-on`, chữ trắng.
- Thanh menu thu gọn được còn 72px bằng nút đầu top bar; mặc định mở rộng, trình duyệt nhớ lựa chọn. Khi thu gọn: chỉ còn icon, rê chuột hiện tên mục, mục có mục con mở hộp bên cạnh, nhãn nhóm thay bằng đường kẻ, số đơn chờ duyệt nằm ở góc icon.
- Tài khoản (hồ sơ, đổi mật khẩu, đăng xuất) ở chân thanh menu.
- Trang chi tiết (mở từ một danh sách) có mũi tên quay lại bên trái tiêu đề, khai báo bằng `back` của `PageHeader`: về trang trước, mở thẳng bằng đường link thì về danh sách gốc. Trang mở từ menu không có mũi tên.
- Các trang cùng chủ đề gộp vào một mục menu (khai báo `tabs` trong `nav.ts`) và hiện thanh tab gạch chân phía trên trang; không thêm mục menu mới cho trang chỉ là một góc nhìn khác của cùng dữ liệu.
- Cấu hình là một mục menu, bên trong có menu trái 208px theo mảng (Tổ chức, Chấm công, Đơn từ, Tuyển dụng, AI, Hệ thống; khai báo trong `settings-nav.ts`), nhãn nhóm chữ in hoa 11px, mục đang chọn nền `--primary-soft` chữ xanh; điện thoại thay bằng ô chọn ở đầu trang. Mỗi danh mục hoặc nhóm tham số là một trang: tiêu đề, nút Thêm bên phải tiêu đề, rồi bảng; không lồng tab trong tab (chốt 25/12/2026).
- Thao tác trên một dòng bảng gom vào nút ⋯ cuối dòng: thao tác thường trước, Xóa và Thu hồi tách bằng đường kẻ, chữ đỏ, hỏi lại bằng hộp xác nhận có nút đỏ.
- Top bar 56px cùng nền khung trang, viền dưới: đường dẫn Mục cha / Mục / Tab, trang chi tiết thêm tên đang xem ở cấp cuối (điện thoại không hiện vì tên ở ngay tiêu đề), thông báo.
- Hàng lọc dùng `FilterBar`: điện thoại xếp hai cột, ô tìm kiếm chiếm cả hàng. Thanh tab chỉ có một tab thì ẩn. Danh sách rỗng nằm trong thẻ thì không có viền nét đứt.
- Màn theo tháng dùng chung `MonthNav` (tháng trước, tháng sau, Tháng này) và `EventCalendar`; điện thoại hiện danh sách theo ngày, không cuộn ngang. Lịch dài như Phân ca mở ra là thấy hôm nay.
- Trục biểu đồ dùng `axisTicks`: 3 đến 5 khoảng tròn số, đỉnh trục sát số lớn nhất. Kỳ trước không có dữ liệu thì ghi "chưa có số kỳ trước", không so với 0. Báo cáo mở ở chế độ Bảng.
- Danh sách giá trị trong Cấu hình (nguồn ứng viên, loại văn bản...) sửa từng dòng bằng `ListInput`, không nhập nhiều dòng trong một ô chữ.
- Kanban: cột trống thu hẹp, mỗi cột cuộn riêng, tên vị trí 1 dòng (rê chuột xem đủ).
- Thẻ (ứng viên, vị trí, nhân viên): tag có màu chỉ cho trạng thái, điểm và điều cần chú ý; thông tin thường là chữ, có icon khi cần phân biệt; mục trống thì ẩn, không hiện "–"; trạng thái bình thường (Đang làm việc, Chính thức) không gắn tag. Điểm AI một màu xanh dương cho mọi mức, chuyển vàng khi cần đánh giá lại (chốt 02/01/2027).
- Sơ đồ tổ chức drill-down: mỗi lần một cấp, thẻ phòng ban bấm để đi sâu, breadcrumb để quay lên.
- Không có dòng phụ hướng dẫn hay tả trang ("Bấm vào... để...", "Dùng để...") dưới tiêu đề, trong hộp thoại và khi danh sách rỗng (chốt 25/12/2026). Chỉ giữ dòng phụ mang thông tin: số liệu, kỳ, trạng thái, giới hạn nhập liệu, hệ quả trước khi xác nhận.
- Lề trang 24px (16px trên điện thoại), khoảng cách khối 16–24px theo nhịp 4/8px.
- Bo: thẻ 12px, nút và ô nhập 8px, nhãn trạng thái tròn hẳn.
- Thẻ có bóng rất nhẹ (`shadow-sm`) để tách khỏi nền; không bóng đậm.
- Chiều cao: ô lọc và nút trong thanh công cụ 32px, ô nhập trong form 36px, hàng bảng 44px.
- KPI là các thẻ riêng: hàng trên là icon trong ô tròn màu nhạt và nhãn, giữa là số lớn (28px, 22px trên điện thoại), dưới là ghi chú; số của các thẻ cùng hàng luôn thẳng nhau.
- Tiêu đề trang tối đa 2 nút cùng cỡ 36px, nút chính đứng sau cùng (tạo mới thì có icon +), việc ít dùng vào ⋯. Nút Xuất Excel theo bộ lọc đứng cùng thanh lọc.
- Mỗi trang (hoặc mỗi thẻ) một thanh Lưu (`SaveBar`), kể cả khi trang lưu vào nhiều API. Thanh chỉ hiện khi có thay đổi, ghim ở đáy, có nút Bỏ thay đổi; rời trang khi chưa lưu thì hỏi lại (`useUnsaved`).
- Nút ⋯ của trang khai báo bằng `more` của `PageHeader`: máy tính đứng cuối hàng nút, điện thoại đứng cạnh tiêu đề. Nút đổi cách xem (`ViewSwitch`) nằm cạnh tiêu đề để bộ lọc còn một hàng.
- Ô số có bộ lọc tương ứng thì bấm được để lọc (`onClick` của `KpiStrip`).
- Báo cáo chọn thời gian bằng `usePeriodRange`: Kỳ này, Kỳ trước, 3, 6, 12 kỳ gần nhất, hoặc chọn ngày. Riêng báo cáo phép chọn theo năm.
- Phân ca luôn hiện giờ từng ca. Ca đã công bố nền nhạt chữ đậm, ngày sửa riêng nền vàng, bản nháp viền nét đứt.
- Tìm nhanh (`QuickSearch`, Ctrl+K) chỉ liệt kê trang trong menu của người dùng; nhân viên và ứng viên chỉ tìm khi có trang tương ứng.
- Hộp thoại: tiêu đề và hàng nút luôn nhìn thấy, chỉ phần giữa cuộn. Việc khó hoàn tác (nghỉ việc, loại hồ sơ, hủy, từ chối, xóa) có nút xác nhận đỏ (`danger`).
- Không dùng ô ngày, giờ, tệp của trình duyệt: dùng `DateInput`, `TimeInput`, `FileInput` (kéo thả được, có tiến độ tải lên) (dd/mm/yyyy, 24 giờ, chữ theo ngôn ngữ hệ thống). Danh sách chọn dài hơn 10 mục tự có ô tìm kiếm không dấu.
- Trang Tổng quan ít khung, không lặp số. Hai cột bất đối xứng (2/3 và 1/3), mỗi cột xếp liền từ trên xuống, không tách hàng để không hở khoảng trống giữa các khung; hai cột không cần dài bằng nhau, không kéo khung cho có. (1) Cột chính: khung của tôi (chấm công, phép năm, hàng lối tắt, không có dòng phụ), rồi dải số liệu, rồi Tình hình chấm công (số hôm nay đứng trên và làm luôn chú thích cho biểu đồ cột 14 ngày; biểu đồ cao cố định khoảng 280px), Ai vắng. Dải số liệu: Ban giám đốc 8 chỉ số, HR 4 số bấm được (Tổng nhân sự, Hợp đồng sắp hết hạn, Vị trí đang tuyển, Đơn chờ duyệt), ngăn bằng kẻ mảnh, không tách thẻ. (2) Cột phụ: Bảng tin (luôn hiện, 2 tin, chỉ ghi ngày đăng, tin ghim và chưa đọc trước), Việc cần làm (gộp đơn chờ duyệt, việc của HR, việc của tôi; bấm vào mới sang trang xử lý, không duyệt tại đây), Công tháng này, các khối của riêng vai trò. (3) Nhân viên: Công tháng này lên cột chính (4 số, dải ngày công, cột giờ có mặt 14 ngày), cột phụ có Đơn của tôi và Lịch 7 ngày tới. (4) Bảng rộng (Theo phòng ban) nằm dưới cùng, rộng cả trang. Từ 1024px trở lên giữ nguyên hai cột, màn hẹp thì co nội dung chứ không xếp lại; dưới 1024px mới về một cột: khung của tôi, bảng tin, số liệu, việc cần làm, biểu đồ. Màu biểu đồ lấy từ `--series-1` đến `--series-8` trong index.css, xanh dương của hệ thống dẫn đầu, dùng chung cho Tổng quan và Báo cáo. Nhóm chấm công cố định, giống nhau ở biểu đồ của quản lý và của nhân viên: đúng giờ `--series-1`, ngoài văn phòng `--series-2`, đi muộn `--series-3`, nghỉ `--series-4`, chưa chấm hoặc thiếu chấm `--series-8`.
- Trang báo cáo đi từ tổng quát tới chi tiết: KPI, so sánh giữa các phòng ban bằng thanh ngang, rồi mới tới bảng. Bảng từng người gom theo phòng, mở ra khi cần. Số 0 in màu nhạt hơn để số khác 0 nổi lên.
- Nhãn trạng thái là viên tròn có chấm màu phía trước, để không chỉ dựa vào màu.

## Trên điện thoại

- Dưới 768px: thanh menu thành ngăn kéo cùng màu (có cả ô tài khoản), trang tràn hết màn hình, thanh đáy 4 mục cho Employee, mục đang chọn màu xanh.
- Vùng bấm tối thiểu 44px, chữ ô nhập 16px để iOS không phóng to.
- Bảng dưới 640px thành danh sách: dòng đầu là tên và nút ⋯ ở góc phải, dưới là các giá trị kèm tên cột. Bảng rộng hơn khung thì mép phải có vệt mờ, cột nút luôn ghim bên phải; danh sách dài hơn 50 dòng tự chia trang; ma trận phân ca, Kanban, sơ đồ tổ chức cuộn ngang trong khung riêng.

## Trạng thái

- Đang tải: khung xám phẳng đúng kích thước, không spinner giữa trang.
- Rỗng: icon nhỏ + một câu nói rõ việc nên làm tiếp.
- Lỗi: ngay trong khối bị lỗi, kèm nút Thử lại.
- Số 0 in ra là 0; dữ liệu thiếu là dấu gạch ngang xám.

## Chuyển động

150–200ms cho hover, focus, mở menu và dialog; thu gọn nhóm menu 200ms. Không hiệu ứng vào trang. Tôn trọng `prefers-reduced-motion`.

## Kiểm tra trước khi giao (theo ui-ux-pro-max)

- Không dùng emoji làm icon; mọi icon từ Lucide, cùng nét.
- Mọi thứ bấm được có `cursor-pointer` và trạng thái hover.
- Tương phản chữ ≥ 4.5:1; focus bàn phím nhìn thấy được (vòng xanh 2px).
- Icon chỉ có hình phải có `aria-label`; icon trang trí cạnh chữ để `aria-hidden`.
- Kéo thả luôn có cách thay thế bằng nút.
- Kiểm tra ở 375/390px, 768px, 1024px, 1440px; không tràn ngang ngoài vùng cuộn riêng.
