// Kết quả phỏng vấn, lương mời và thông tin nhận việc GIẢ ĐỊNH cho dữ liệu mẫu luồng Tester (28/12/2026), bám theo CV.
// Tuyển 3 người có điểm AI cao nhất trong số đạt ngưỡng 65; ngày sinh, giới tính, email công ty chỉ dùng cho hồ sơ mẫu.
interface PlanRow {
  result: 'PASS' | 'CONSIDER' | 'FAIL';
  shift?: number;
  boost?: Record<string, number>;
  head: string;
  hr: string;
  note: string;
  offer?: { salary: number; note?: string };
}

export const PLAN: Record<string, PlanRow> = {
  'Hoàng Thị Thanh Mai': {
    result: 'PASS',
    boost: { SDLC: 1, 'Phối hợp': 1, 'Phân tích': 1 },
    head: 'Nắm chắc nghiệp vụ ngân hàng lõi, giải thích rõ cách chia 450 kịch bản xuyên hệ thống và cách điều phối UAT với chi nhánh. Cần làm quen thêm DevTools và đọc log.',
    hr: 'Trao đổi rõ ràng, có trách nhiệm, mong muốn gắn bó với sản phẩm tài chính. Mức lương mong muốn nằm trong khung.',
    note: 'Đạt. Phù hợp nhất với sản phẩm ví điện tử và tích điểm.',
    offer: { salary: 27_000_000 },
  },
  'Vũ Đình Trọng': {
    result: 'PASS',
    boost: { 'thiết kế Test Case': 1, 'đa dạng loại': 1 },
    head: 'Kinh nghiệm kế hoạch và chiến lược kiểm thử rất tốt. Đã hỏi kỹ việc quay lại trực tiếp kiểm thử, ứng viên làm được bài thiết kế test case tại chỗ.',
    hr: 'Hiểu rõ đây là vị trí chuyên môn, không quản lý. Chấp nhận mức lương trần của khung.',
    note: 'Đạt. Có thể hỗ trợ hướng dẫn thành viên mới.',
    offer: { salary: 28_000_000 },
  },
  'Trương Vĩnh Khang': {
    result: 'PASS',
    boost: { 'đa dạng loại': 1, 'Phân tích': 1, API: 1 },
    head: 'Kiểm thử theo rủi ro bài bản, có kinh nghiệm nền tảng loyalty. Kể được cách lập kế hoạch kiểm thử cho hệ thống theo dõi hàng hóa.',
    hr: 'Đã về Hà Nội sinh sống, sẵn sàng đi làm ngay. Giao tiếp tốt, tiếng Anh tốt.',
    note: 'Đạt. Kinh nghiệm loyalty sát với sản phẩm tích điểm.',
    offer: { salary: 26_000_000 },
  },
  'Phan Thị Ngọc Diễm': {
    result: 'FAIL',
    shift: -1,
    head: 'Mạnh về quản lý và quy trình, nhưng thời gian gần đây ít trực tiếp thiết kế test case; bài kiểm thử API và SQL tại chỗ chưa đạt.',
    hr: 'Đang ở Đà Nẵng, mong muốn vị trí quản lý hoặc làm từ xa, chưa khớp với nhu cầu làm tại văn phòng Hà Nội.',
    note: 'Không đạt. Hướng phát triển và địa điểm làm việc chưa phù hợp vị trí này.',
  },
};

export const ONBOARD: Record<string, { gender: 'Nam' | 'Nữ'; birthDate: string; phone: string; workEmail: string }> = {
  'Hoàng Thị Thanh Mai': { gender: 'Nữ', birthDate: '1996-01-09', phone: '0900000107', workEmail: 'mai.hoang@future.vn' },
  'Vũ Đình Trọng': { gender: 'Nam', birthDate: '1989-10-03', phone: '0900000115', workEmail: 'trong.vu@future.vn' },
  'Trương Vĩnh Khang': { gender: 'Nam', birthDate: '1995-06-15', phone: '0900000123', workEmail: 'khang.truong@future.vn' },
};
