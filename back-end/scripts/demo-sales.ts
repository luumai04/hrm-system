// Bộ dữ liệu thử AIE với mô hình thật: vị trí Nhân viên kinh doanh phần mềm ERP + 10 CV hư cấu có mức phù hợp khác nhau.
// JD diễn đạt lại từ tin "Tuyển 7 Nhân viên Kinh doanh" của BRAVO (bravo.com.vn, hạn 25/12/2026).
// Chạy khi server đang bật: node scripts/demo-sales.ts
import { runDemo, type DemoCv } from './demo-lib.ts';

const JD = {
  title: 'Nhân viên kinh doanh phần mềm ERP',
  description: [
    '- Tìm kiếm và phát triển nguồn khách hàng doanh nghiệp tiềm năng.',
    '- Giới thiệu, tư vấn và thiết kế giải pháp phần mềm ERP phù hợp với nhu cầu khách hàng.',
    '- Đàm phán, ký kết hợp đồng; theo dõi quá trình triển khai phần mềm.',
    '- Chăm sóc, hỗ trợ khách hàng, xử lý vấn đề phát sinh sau triển khai và duy trì quan hệ lâu dài.',
  ].join('\n'),
  requirements: [
    '- Kinh nghiệm từ 0 đến 1 năm trở lên; nhận sinh viên mới tốt nghiệp.',
    '- Tốt nghiệp cao đẳng, đại học khối Kinh tế.',
    '- Ưu tiên đã có kinh nghiệm bán phần mềm, đặc biệt là phần mềm ERP.',
    '- Giao tiếp, trình bày và đàm phán tốt.',
    '- Làm việc độc lập và làm việc nhóm tốt.',
    '- Giải quyết vấn đề nhanh, hiệu quả; chăm sóc khách hàng tốt.',
  ].join('\n'),
  benefits: [
    '- Lương cứng đến 21 triệu/tháng (mới tốt nghiệp từ 11 triệu), xét tăng lương 2 lần/năm theo KPI.',
    '- Thu nhập không giới hạn theo kết quả: thưởng trách nhiệm, thưởng doanh số, thưởng Tết, lương tháng 13.',
    '- CLB bóng đá, cầu lông; khen thưởng nhân viên xuất sắc; du lịch xuân, hè.',
  ].join('\n'),
};

const CVS: DemoCv[] = [
  {
    name: 'Phạm Ngọc Anh', email: 'ngocanh.pham@example.com',
    lines: [
      '#Nhân viên kinh doanh phần mềm B2B', 'Hà Nội · ngocanh.pham@example.com',
      '##KINH NGHIỆM', '*2024 – nay: Nhân viên kinh doanh, công ty phần mềm kế toán và ERP cho SME',
      '• Tự tìm khách hàng qua LinkedIn, hội chợ, gọi điện; quản lý 80+ khách hàng tiềm năng trên CRM.',
      '• Demo phần mềm, khảo sát quy trình kho – bán hàng để đề xuất gói phù hợp.',
      '• Ký 26 hợp đồng năm 2025, đạt 125% chỉ tiêu doanh số; phối hợp đội triển khai khi go-live.',
      '• Chăm sóc sau bán, tỷ lệ gia hạn bản quyền 92%.',
      '##HỌC VẤN', 'Cử nhân Quản trị kinh doanh, Đại học Kinh tế Quốc dân, 2024.',
      '##KỸ NĂNG', 'Đàm phán, thuyết trình, HubSpot CRM, Excel. Tiếng Anh giao tiếp.',
    ],
  },
  {
    name: 'Nguyễn Đức Mạnh', email: 'ducmanh.nguyen@example.com',
    lines: [
      '#Sinh viên mới tốt nghiệp', 'Hà Nội · ducmanh.nguyen@example.com',
      '##HỌC VẤN', 'Cử nhân Marketing, Đại học Thương mại, 2026, GPA 3.2/4.',
      '##KINH NGHIỆM', '*01/2026 – 06/2026: Thực tập sinh kinh doanh, công ty phân phối thiết bị văn phòng',
      '• Gọi điện, gửi báo giá cho khách hàng doanh nghiệp; hỗ trợ chốt 5 đơn hàng.',
      '• Cập nhật thông tin khách hàng lên CRM, chuẩn bị tài liệu cho buổi gặp khách.',
      '##HOẠT ĐỘNG', 'Trưởng ban đối ngoại CLB Kinh doanh, tìm nhà tài trợ cho 3 sự kiện.',
      '##KỸ NĂNG', 'Giao tiếp, thuyết trình, làm việc nhóm. Excel, Canva.',
    ],
  },
  {
    name: 'Trần Thu Trang', email: 'thutrang.tran@example.com',
    lines: [
      '#Chuyên viên tư vấn bảo hiểm', 'Hà Nội · thutrang.tran@example.com',
      '##KINH NGHIỆM', '*2023 – nay: Chuyên viên tư vấn, công ty bảo hiểm nhân thọ',
      '• Tư vấn và bán hợp đồng bảo hiểm cho khách hàng cá nhân; top 5 doanh số chi nhánh 2025.',
      '• Tự xây dựng nguồn khách qua giới thiệu và mạng xã hội; chăm sóc 200+ khách hàng.',
      '*2022 – 2023: Nhân viên bán hàng, chuỗi cửa hàng điện máy',
      '##HỌC VẤN', 'Cử nhân Tài chính – Ngân hàng, Học viện Ngân hàng, 2022.',
      '##KỸ NĂNG', 'Thuyết phục, đàm phán, chăm sóc khách hàng.',
    ],
  },
  {
    name: 'Lê Văn Hùng', email: 'vanhung.le@example.com',
    lines: [
      '#Nhân viên telesales', 'Hà Nội · vanhung.le@example.com',
      '##KINH NGHIỆM', '*2025 – nay: Telesales, trung tâm tiếng Anh',
      '• Gọi 100 cuộc/ngày cho học viên tiềm năng, đặt lịch học thử; đạt 90% chỉ tiêu.',
      '##HỌC VẤN', 'Cao đẳng Quản trị kinh doanh, Cao đẳng Thương mại và Du lịch Hà Nội, 2024.',
      '##KỸ NĂNG', 'Giao tiếp qua điện thoại, chịu áp lực.',
    ],
  },
  {
    name: 'Đinh Thị Hằng', email: 'thihang.dinh@example.com',
    lines: [
      '#Chuyên viên triển khai ERP', 'Hà Nội · thihang.dinh@example.com',
      '##KINH NGHIỆM', '*2023 – nay: Chuyên viên triển khai, công ty giải pháp ERP',
      '• Khảo sát nghiệp vụ, cấu hình và đào tạo phân hệ Kế toán, Kho cho 9 doanh nghiệp sản xuất.',
      '• Hỗ trợ đội kinh doanh demo sản phẩm và trả lời câu hỏi nghiệp vụ của khách.',
      '• Xử lý sự cố sau go-live, duy trì quan hệ với kế toán trưởng phía khách hàng.',
      '##HỌC VẤN', 'Cử nhân Kế toán, Học viện Tài chính, 2023.',
      '##KỸ NĂNG', 'Hiểu quy trình kế toán, kho, mua hàng; trình bày, đào tạo người dùng.',
    ],
  },
  {
    name: 'Vũ Minh Quân', email: 'minhquan.vu@example.com',
    lines: [
      '#Kỹ sư giải pháp (Presales)', 'Hà Nội · minhquan.vu@example.com',
      '##KINH NGHIỆM', '*2025 – nay: Kỹ sư presales, công ty phần mềm quản lý bệnh viện',
      '• Demo sản phẩm, viết tài liệu giải pháp và hồ sơ thầu cùng đội kinh doanh.',
      '• Tham gia 12 buổi thuyết trình với khách hàng, 4 dự án ký hợp đồng.',
      '##HỌC VẤN', 'Kỹ sư Công nghệ thông tin, Đại học Bách khoa Hà Nội, 2025.',
      '##KỸ NĂNG', 'SQL, kiến trúc phần mềm, thuyết trình kỹ thuật. Tiếng Anh TOEIC 780.',
    ],
  },
  {
    name: 'Mai Phương Linh', email: 'phuonglinh.mai@example.com',
    lines: [
      '#Chuyên viên chăm sóc khách hàng', 'Hà Nội · phuonglinh.mai@example.com',
      '##KINH NGHIỆM', '*2023 – nay: Giao dịch viên kiêm chăm sóc khách hàng, ngân hàng thương mại',
      '• Giải đáp, xử lý khiếu nại khách hàng doanh nghiệp nhỏ; bán chéo thẻ và gói tài khoản.',
      '• Đạt mức hài lòng khách hàng 4,8/5 trong 2 năm.',
      '##HỌC VẤN', 'Cử nhân Kinh tế quốc tế, Đại học Ngoại thương, 2023.',
      '##KỸ NĂNG', 'Chăm sóc khách hàng, xử lý tình huống, làm việc nhóm. Tiếng Anh IELTS 6.5.',
    ],
  },
  {
    name: 'Nguyễn Hữu Thắng', email: 'huuthang.nguyen@example.com',
    lines: [
      '#Trưởng phòng kinh doanh SaaS', 'Hà Nội · huuthang.nguyen@example.com',
      '##KINH NGHIỆM', '*2020 – nay: Trưởng phòng kinh doanh, công ty phần mềm SaaS quản lý bán hàng',
      '• Quản lý đội 12 nhân viên kinh doanh, doanh số đội 35 tỷ/năm.',
      '• Trực tiếp đàm phán hợp đồng ERP/CRM với khách hàng doanh nghiệp lớn.',
      '*2017 – 2020: Nhân viên rồi trưởng nhóm kinh doanh phần mềm ERP',
      '##HỌC VẤN', 'Thạc sĩ Quản trị kinh doanh (MBA), 2022. Cử nhân Kinh tế, 2017.',
      '##KỸ NĂNG', 'Đàm phán cấp cao, xây dựng đội nhóm, lập kế hoạch kinh doanh.',
    ],
  },
  {
    name: 'Dương Gia Bảo', email: 'giabao.duong@example.com',
    lines: [
      '#B2B Sales Executive', 'Hanoi · giabao.duong@example.com',
      '##EXPERIENCE', '*2024 – present: Sales Executive, logistics company',
      '• Prospected manufacturing companies for warehousing and freight contracts; managed pipeline in Salesforce.',
      '• Negotiated and closed 18 annual contracts, 110% of target in 2025.',
      '• Coordinated with operations team to onboard new customers and resolve service issues.',
      '##EDUCATION', 'Bachelor of Business Administration, RMIT University Vietnam, 2024.',
      '##SKILLS', 'B2B prospecting, negotiation, Salesforce. English: fluent.',
    ],
  },
  {
    name: 'Hà Văn Phúc', email: 'vanphuc.ha@example.com',
    lines: [
      '#Nhân viên kho', 'vanphuc.ha@example.com',
      '##KINH NGHIỆM', 'Làm kho ở công ty thực phẩm 2 năm, xuất nhập hàng.',
      '##HỌC VẤN', 'Tốt nghiệp THPT.',
    ],
  },
];

await runDemo({
  position: 'Chuyên viên kinh doanh',
  job: { ...JD, departmentId: 7, quantity: 7, workplace: 'Hà Nội', salaryMin: 11_000_000, salaryMax: 21_000_000, experience: 'Từ 0 đến 1 năm', educationLevel: 'COLLEGE' },
  cvs: CVS,
});
