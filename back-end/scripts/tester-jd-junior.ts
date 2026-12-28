// Luồng Tester: sau lượt chấm đầu chỉ 1/30 CV đạt 70 điểm vì JD đòi tối thiểu 4 năm (mức Senior), người dùng chọn hạ JD xuống
// Junior – Middle (28/12/2026). HR sửa JD của vị trí đang tuyển (hệ thống báo người tạo nhu cầu, không duyệt lại), cho AI gợi ý
// lại tiêu chí từ JD mới rồi lưu; lưu tiêu chí thì AIE tự chấm lại mọi hồ sơ đang xử lý. Chạy: node scripts/tester-jd-junior.ts <jobId>
import { log, signIn } from './tester-api.ts';

const jobId = Number(process.argv[2]);
const JD = {
  title: 'Kiểm thử viên phần mềm (Junior – Middle)',
  experience: '1–3 năm',
  description: [
    '- Đọc và phân tích tài liệu yêu cầu (BRD, SRS, User Story), đặt câu hỏi khi yêu cầu chưa rõ.',
    '- Viết test case, test checklist cho chức năng được giao, gồm cả trường hợp lỗi và giá trị biên.',
    '- Thực hiện kiểm thử Functional, Integration, Regression; hỗ trợ UAT với người dùng.',
    '- Ghi nhận, theo dõi lỗi trên Jira và kiểm tra lại sau khi sửa.',
    '- Phối hợp với BA, Developer trong các sprint; báo cáo kết quả kiểm thử cho trưởng nhóm.',
  ].join('\n'),
  requirements: [
    '- Tốt nghiệp Cao đẳng/Đại học chuyên ngành CNTT, Hệ thống thông tin hoặc ngành gần.',
    '- Có từ 1 đến 3 năm kinh nghiệm kiểm thử phần mềm (Manual Testing).',
    '- Hiểu quy trình phát triển phần mềm (SDLC, STLC), đã làm việc theo Agile/Scrum.',
    '- Biết các kỹ thuật thiết kế test case cơ bản: phân vùng tương đương, giá trị biên.',
    '- Đã dùng Jira hoặc công cụ quản lý lỗi, test case tương tự.',
    '- Biết kiểm thử API cơ bản bằng Postman và viết câu truy vấn SQL đơn giản để kiểm tra dữ liệu.',
    '- Cẩn thận, chủ động, giao tiếp và làm việc nhóm tốt.',
    '- Ưu tiên: có kinh nghiệm kiểm thử sản phẩm ngân hàng, ví điện tử, tích điểm hoặc ứng dụng di động.',
    '- Ưu tiên: có chứng chỉ ISTQB Foundation Level.',
  ].join('\n'),
};

const hr = await signIn('ha.le@future.vn');
const job = await hr.get<Record<string, any>>(`/rec/jobs/${jobId}`);
const keep = ['departmentId', 'positionId', 'quantity', 'benefits', 'deadline', 'ownerId', 'requestId', 'workType', 'workplace', 'salaryMin', 'salaryMax', 'educationLevel'];
await hr.put(`/rec/jobs/${jobId}`, { ...Object.fromEntries(keep.map((k) => [k, job[k] ?? null])), ...JD, salaryMin: 15_000_000, salaryMax: 22_000_000 });
log(`HR đã sửa JD vị trí #${jobId}: ${JD.title}, kinh nghiệm ${JD.experience}, lương 15–22 triệu`);

const suggested = await hr.post<{ name: string; groupName: string; level: string; weight: number; kind: string }[]>(`/aie/jobs/${jobId}/suggest-criteria`);
console.log('Tiêu chí AI gợi ý từ JD mới:');
for (const c of suggested) console.log(`  - [${c.kind === 'REQUIRED' ? 'Bắt buộc' : 'Ưu tiên'}] ${c.name} (${c.groupName}) ${c.weight}%: ${c.level}`);
const total = suggested.reduce((s, c) => s + c.weight, 0);
if (total !== 100) throw new Error(`Tổng trọng số ${total}%, cần chỉnh tay trước khi lưu.`);
await hr.put(`/rec/jobs/${jobId}/criteria`, suggested.map((c) => ({ ...c, interviewOnly: false })));
log('HR đã lưu bộ tiêu chí mới, AI chấm lại các hồ sơ');
