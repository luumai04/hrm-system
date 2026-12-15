// Bộ dữ liệu thử AIE với mô hình thật: vị trí Junior Business Analyst + 10 CV hư cấu có mức phù hợp khác nhau.
// JD diễn đạt lại từ tin "Business Analyst – Junior" của Admicro (tuyendung.admicro.vn, hạn 19/02/2025).
// Chạy khi server đang bật: node scripts/demo-ba.ts
import { runDemo, type DemoCv } from './demo-lib.ts';

const JD = {
  title: 'Junior Business Analyst',
  description: [
    '- Thu thập, phân tích yêu cầu nghiệp vụ từ các bên liên quan; đánh giá tính khả thi so với mục tiêu dự án.',
    '- Viết và cập nhật tài liệu đặc tả nghiệp vụ, tài liệu quy trình (BRD, SRS, user story, sơ đồ luồng).',
    '- Làm cầu nối giữa đội phát triển và các bên liên quan, bảo đảm sản phẩm làm ra đúng yêu cầu.',
    '- Hỗ trợ kiểm thử và UAT, theo dõi để phản hồi của người dùng cuối được xử lý.',
    '- Ghi nhận, phân tích và cập nhật các yêu cầu thay đổi (change request).',
  ].join('\n'),
  requirements: [
    '- Có nền tảng CNTT và từ 1 tháng kinh nghiệm BA; hoặc không có nền tảng CNTT nhưng có trên 2 năm kinh nghiệm ở vị trí tương đương.',
    '- Có kiến thức cơ bản về phân tích nghiệp vụ, các kỹ thuật BA và quy trình phát triển phần mềm.',
    '- Hiểu biết về các hệ thống doanh nghiệp như ERP, CRM, HRM.',
    '- Biết truy vấn cơ sở dữ liệu SQL Server.',
    '- Biết dùng công cụ AI (ChatGPT, Gemini, Canva...) để hỗ trợ phân tích và soạn nội dung.',
    '- Giao tiếp, trình bày tốt; tư duy phân tích; làm việc nhóm tốt.',
  ].join('\n'),
  benefits: [
    '- Lương thỏa thuận theo năng lực; thưởng quý, năm theo KPI/OKR; xét điều chỉnh lương theo kết quả.',
    '- Văn phòng và trang thiết bị hiện đại, đội ngũ trẻ, nhiều hoạt động văn hóa, thể thao.',
    '- Bảo hiểm theo luật, du lịch công ty, nghỉ phép theo Bộ luật Lao động, hỗ trợ hiếu hỉ.',
  ].join('\n'),
};



const CVS: DemoCv[] = [
  {
    name: 'Nguyễn Thu Hà', email: 'thuha.nguyen@example.com',
    lines: [
      '#Business Analyst', 'Hà Nội · thuha.nguyen@example.com',
      '##MỤC TIÊU', 'Phát triển thành BA chuyên về hệ thống ERP cho doanh nghiệp sản xuất.',
      '##KINH NGHIỆM', '*06/2025 – nay: Business Analyst, công ty phần mềm ERP (150 nhân viên)',
      '• Phỏng vấn người dùng phân hệ Kho, Mua hàng; viết BRD, SRS và 120+ user story trên Jira.',
      '• Vẽ quy trình bằng BPMN (draw.io), wireframe bằng Figma; điều phối UAT với khách hàng.',
      '• Viết truy vấn SQL Server để đối chiếu dữ liệu tồn kho khi kiểm thử.',
      '• Dùng ChatGPT để soạn nháp tài liệu và tổng hợp biên bản họp.',
      '*01/2025 – 05/2025: Thực tập sinh BA, cùng công ty',
      '##HỌC VẤN', 'Cử nhân Hệ thống thông tin quản lý, Đại học Kinh tế Quốc dân, 2025, GPA 3.4/4.',
      '##CHỨNG CHỈ VÀ NGOẠI NGỮ', 'IIBA ECBA (2025). TOEIC 820.',
    ],
  },
  {
    name: 'Trần Minh Đức', email: 'minhduc.tran@example.com',
    lines: [
      '#Fresher Business Analyst', 'Hà Nội · minhduc.tran@example.com',
      '##HỌC VẤN', 'Kỹ sư Hệ thống thông tin, Học viện Công nghệ Bưu chính Viễn thông, 2026, GPA 3.1/4.',
      '##KINH NGHIỆM', '*03/2026 – 08/2026: Thực tập sinh BA, công ty outsourcing phần mềm',
      '• Viết user story và acceptance criteria cho ứng dụng đặt lịch khám.',
      '• Vẽ use case diagram, sequence diagram; cập nhật tài liệu khi có change request.',
      '• Tham gia viết test case và kiểm thử cùng đội QA.',
      '##DỰ ÁN HỌC TẬP', 'Đồ án tốt nghiệp: hệ thống quản lý nhân sự (HRM) nhỏ, phân tích yêu cầu và thiết kế CSDL SQL Server.',
      '##KỸ NĂNG', 'SQL (SELECT, JOIN, GROUP BY), Jira, Confluence, draw.io, ChatGPT. Tiếng Anh đọc hiểu tài liệu.',
    ],
  },
  {
    name: 'Lê Phương Thảo', email: 'phuongthao.le@example.com',
    lines: [
      '#Chuyên viên kế toán – Key user ERP', 'Hà Nội · phuongthao.le@example.com',
      '##KINH NGHIỆM', '*2022 – nay: Kế toán tổng hợp, công ty phân phối thiết bị điện',
      '• Key user dự án triển khai ERP (phân hệ Tài chính, Mua hàng) trong 8 tháng.',
      '• Mô tả quy trình nghiệp vụ hiện tại cho đội tư vấn, góp ý thiết kế màn hình và báo cáo.',
      '• Tham gia UAT, ghi nhận lỗi và yêu cầu thay đổi; đào tạo lại cho 15 người dùng.',
      '*2020 – 2022: Kế toán viên, công ty thương mại',
      '##HỌC VẤN', 'Cử nhân Kế toán, Học viện Tài chính, 2020.',
      '##KỸ NĂNG', 'Excel nâng cao, hiểu nghiệp vụ tài chính – mua hàng. Đang tự học SQL cơ bản. Tiếng Anh giao tiếp cơ bản.',
    ],
  },
  {
    name: 'Phạm Quốc Bảo', email: 'quocbao.pham@example.com',
    lines: [
      '#Java Developer muốn chuyển sang BA', 'Hà Nội · quocbao.pham@example.com',
      '##KINH NGHIỆM', '*2024 – nay: Lập trình viên Java, công ty fintech',
      '• Phát triển API cho hệ thống CRM nội bộ (Spring Boot, SQL Server).',
      '• Đọc SRS, trao đổi trực tiếp với BA và khách hàng để làm rõ yêu cầu; đôi khi tự viết đặc tả kỹ thuật.',
      '• Viết stored procedure và tối ưu truy vấn SQL Server.',
      '##HỌC VẤN', 'Kỹ sư Khoa học máy tính, Đại học Công nghệ – ĐHQGHN, 2024.',
      '##KỸ NĂNG', 'Java, SQL Server, Git. Tiếng Anh TOEIC 700. Đang học khóa BA cơ bản.',
    ],
  },
  {
    name: 'Hoàng Mai Linh', email: 'mailinh.hoang@example.com',
    lines: [
      '#QA Tester', 'Hà Nội · mailinh.hoang@example.com',
      '##KINH NGHIỆM', '*2023 – nay: Kiểm thử viên, công ty phần mềm HRM',
      '• Viết test case từ SRS, kiểm thử chức năng phân hệ chấm công, tính lương.',
      '• Phối hợp UAT với khách hàng, ghi nhận phản hồi và chuyển thành yêu cầu cho BA.',
      '• Dùng SQL để kiểm tra dữ liệu sau kiểm thử.',
      '##HỌC VẤN', 'Cử nhân Công nghệ thông tin, Đại học Thủy lợi, 2023.',
      '##KỸ NĂNG', 'Test case, Jira, Postman, SQL cơ bản. ISTQB Foundation. Tiếng Anh đọc hiểu.',
    ],
  },
  {
    name: 'Đỗ Tuấn Anh', email: 'tuananh.do@example.com',
    lines: [
      '#Senior Business Analyst', 'Hà Nội · tuananh.do@example.com',
      '##KINH NGHIỆM', '*2019 – nay: Senior BA / BA Lead, ngân hàng thương mại',
      '• Dẫn dắt nhóm 5 BA phân tích yêu cầu cho hệ thống CRM và core banking.',
      '• Viết BRD, FRD; mô hình hóa quy trình bằng BPMN; quản lý backlog với Product Owner.',
      '• Truy vấn SQL Server, Oracle để phân tích dữ liệu khách hàng.',
      '*2017 – 2019: Business Analyst, công ty phần mềm ERP',
      '##HỌC VẤN', 'Thạc sĩ Quản trị kinh doanh, 2021. Cử nhân Hệ thống thông tin, 2017.',
      '##CHỨNG CHỈ', 'IIBA CBAP, PMP. IELTS 7.0.',
    ],
  },
  {
    name: 'Vũ Thị Hồng', email: 'hong.vu@example.com',
    lines: [
      '#Chuyên viên Marketing', 'Hà Nội · hong.vu@example.com',
      '##KINH NGHIỆM', '*2023 – nay: Chuyên viên Digital Marketing, chuỗi bán lẻ mỹ phẩm',
      '• Lên kế hoạch và chạy quảng cáo Facebook, TikTok; theo dõi chỉ số chuyển đổi.',
      '• Viết nội dung bài đăng bằng ChatGPT và thiết kế ảnh bằng Canva.',
      '##HỌC VẤN', 'Cử nhân Marketing, Đại học Thương mại, 2023.',
      '##KỸ NĂNG', 'Facebook Ads, Google Analytics, Canva, ChatGPT. Giao tiếp tốt.',
    ],
  },
  {
    name: 'Bùi Khánh Vy', email: 'khanhvy.bui@example.com',
    lines: [
      '#Junior Business Analyst', 'Hanoi · khanhvy.bui@example.com',
      '##EXPERIENCE', '*10/2025 – present: Junior BA, SaaS company (CRM product)',
      '• Elicited requirements from sales and customer-service teams; wrote user stories and acceptance criteria.',
      '• Configured Salesforce workflows and documented business rules.',
      '• Wrote SQL queries (SQL Server) to validate data migration from the legacy CRM.',
      '• Facilitated sprint reviews and UAT sessions with stakeholders.',
      '##EDUCATION', 'Bachelor of Information Technology, FPT University, 2025.',
      '##SKILLS', 'BPMN, Jira, Confluence, Figma, SQL, Salesforce. English: fluent (IELTS 7.5).',
    ],
  },
  {
    name: 'Ngô Văn Tài', email: 'vantai.ngo@example.com',
    lines: [
      '#Business Analyst', 'vantai.ngo@example.com',
      '##KINH NGHIỆM', 'Làm BA ở một số dự án.',
      '##KỸ NĂNG', 'Chăm chỉ, ham học hỏi.',
    ],
  },
  {
    name: 'Lý Thanh Tâm', email: 'thanhtam.ly@example.com',
    lines: [
      '#Data Analyst', 'Hà Nội · thanhtam.ly@example.com',
      '##KINH NGHIỆM', '*2024 – nay: Data Analyst, công ty thương mại điện tử',
      '• Viết truy vấn SQL Server phức tạp (CTE, window function) phục vụ báo cáo doanh thu.',
      '• Xây dashboard Power BI cho phòng Kinh doanh; phỏng vấn người dùng để chốt chỉ số cần theo dõi.',
      '• Làm sạch dữ liệu bằng Python (pandas).',
      '##HỌC VẤN', 'Cử nhân Toán tin, Đại học Bách khoa Hà Nội, 2024.',
      '##KỸ NĂNG', 'SQL, Power BI, Python, Excel. Tiếng Anh đọc hiểu tốt.',
    ],
  },
];

await runDemo({
  position: 'Chuyên viên phân tích nghiệp vụ',
  job: { ...JD, departmentId: 5, quantity: 2, workplace: 'Hà Nội', salaryMin: null, salaryMax: null, experience: 'Dưới 1 năm', educationLevel: 'BACHELOR' },
  cvs: CVS,
});
