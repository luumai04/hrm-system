// Luồng Tester (28/12/2026): trả vị trí về JD gốc 4 năm (lấy từ nhật ký lần sửa sang Junior – Middle) và dùng bộ tiêu chí trong
// docs/cv seed/Cham_diem_theo_policy (1).xlsx. Công cụ gần (HP ALM, SoapUI...) chỉ được Đáp ứng một phần (người dùng chốt 28/12/2026). Mức tối đa 200 ký tự.
// Lưu tiêu chí thì AIE xếp chấm lại mọi hồ sơ đang mở. Chạy: node scripts/tester-jd-goc.ts <jobId> <auditId> [--save]
import 'dotenv/config';
import pg from 'pg';
import { log, signIn } from './tester-api.ts';

const [jobId, auditId] = process.argv.slice(2).map(Number);
const KM = 'Kỹ năng chuyên môn';
const criteria = [
  ['Kinh nghiệm kiểm thử phần mềm', 'Kinh nghiệm', 18, 'REQUIRED', 'Tối thiểu 4 năm kiểm thử phần mềm; mọi vai trò kiểm thử (manual, automation, hiệu năng, ERP, nhúng, QA Lead) đều là đúng vai trò'],
  ['Bằng CNTT hoặc ngành liên quan', 'Học vấn', 4, 'REQUIRED', 'Tốt nghiệp Cao đẳng/Đại học CNTT, Hệ thống thông tin, Điện tử viễn thông hoặc ngành liên quan'],
  ['Manual và đa dạng loại kiểm thử', KM, 14, 'REQUIRED', 'Làm manual là chính, từ 3 loại: chức năng, tích hợp, hệ thống, hồi quy, UAT, khả dụng, tương thích. Vượt: từ 5 loại. Một phần: 1–2 loại hoặc chủ yếu automation'],
  ['Thiết kế test case', KM, 8, 'PREFERRED', 'Từ 100 test case, hoặc có nêu kỹ thuật, ma trận ngoại lệ; không cần gọi tên kỹ thuật. Vượt: từ 200 kịch bản xuyên hệ thống. Một phần: có thiết kế, không nêu số'],
  ['Phân tích yêu cầu, Test Plan, ước lượng', KM, 11, 'PREFERRED', 'Có 2 trong 3 mảng: phân tích yêu cầu; test plan hoặc chiến lược; ước lượng, lập kế hoạch. Vượt: đủ 3. Một phần: 1 mảng, hoặc việc gần như tổ chức UAT'],
  ['Quản lý lỗi, nguyên nhân gốc, cải tiến', KM, 6, 'PREFERRED', 'Phân tích lỗi khó hoặc có cải tiến đo được. Vượt: cải tiến đo được gắn nguyên nhân gốc hoặc sau release. Một phần: chỉ phát hiện, ghi nhận lỗi'],
  ['Công cụ quản lý lỗi và test case', KM, 6, 'PREFERRED', 'Dùng Jira và TestRail. Một phần: chỉ một trong hai, hoặc công cụ gần như HP ALM, Azure DevOps, Xray, TestLink, Redmine, Solution Manager'],
  ['API, SQL, log, DevTools', KM, 9, 'PREFERRED', 'Từ 3 trong 4 nhóm: kiểm thử API (Postman, Bruno), SQL, đọc log, DevTools. Một phần: 1–2 nhóm, hoặc chỉ có công cụ gần như SoapUI, Wireshark'],
  ['Lĩnh vực ngân hàng, fintech, loyalty, app lớn', 'Kinh nghiệm', 10, 'PREFERRED', 'Làm trực tiếp ngân hàng, fintech, loyalty, gamification, app lớn. Vượt: từ 3 năm. Một phần: lĩnh vực gần như bảo hiểm, kế toán, app tiêu dùng, game'],
  ['Phối hợp nhóm, Agile', 'Kỹ năng mềm', 4, 'PREFERRED', 'Phối hợp với nhóm khác, khách hàng hoặc làm theo Scrum. Vượt: đầu mối nhiều phòng ban, khách hàng. Một phần: chỉ có dấu hiệu gián tiếp'],
  ['ISTQB Foundation trở lên', KM, 3, 'PREFERRED', 'Có ISTQB Foundation Level. Vượt: Advanced hoặc chuyên sâu'],
  ['Mentoring', 'Kỹ năng mềm', 3, 'PREFERRED', 'Hướng dẫn trực tiếp người mới. Vượt: dẫn dắt nhóm và kèm cặp, có kết quả cụ thể. Một phần: gián tiếp như soạn tài liệu, rà soát việc của người khác'],
  ['Tư duy logic, phản biện', 'Kỹ năng mềm', 2, 'PREFERRED', 'Tư duy logic, phản biện, chủ động giải quyết vấn đề', true],
  ['Làm việc độc lập, chịu áp lực', 'Kỹ năng mềm', 2, 'PREFERRED', 'Làm việc độc lập, làm việc nhóm, thích ứng môi trường áp lực', true],
].map(([name, groupName, weight, kind, level, interviewOnly = false]) => ({ name, groupName, weight, kind, level, interviewOnly }) as { name: string; groupName: string; weight: number; kind: string; level: string; interviewOnly: boolean });

const total = criteria.reduce((s, c) => s + c.weight, 0);
const long = criteria.filter((c) => c.level.length > 200).map((c) => `${c.name}: ${c.level.length}`);
if (total !== 100 || long.length) throw new Error(`Tổng ${total}%, quá dài: ${long.join('; ')}`);

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const old = (await db.query(`select old_value from audit_logs where id=$1 and object_type='rec.job' and object_id=$2`, [auditId, String(jobId)])).rows[0]?.old_value;
await db.end();
if (!old) throw new Error('Không thấy bản JD gốc trong nhật ký.');
console.log(`JD gốc: ${old.title}, ${old.experience}, lương ${old.salaryMin}–${old.salaryMax}`);
if (!process.argv.includes('--save')) process.exit(0);

const hr = await signIn('ha.le@future.vn');
const keys = ['title', 'departmentId', 'positionId', 'quantity', 'description', 'requirements', 'benefits', 'deadline', 'ownerId', 'requestId', 'workType', 'workplace', 'salaryMin', 'salaryMax', 'experience', 'educationLevel'];
await hr.put(`/rec/jobs/${jobId}`, Object.fromEntries(keys.map((k) => [k, old[k] ?? null])));
log('HR đã trả JD về bản gốc');
await hr.put(`/rec/jobs/${jobId}/criteria`, criteria);
log(`HR đã lưu ${criteria.length} tiêu chí`);
