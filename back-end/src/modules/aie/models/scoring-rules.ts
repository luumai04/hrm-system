import { claimedYearsConflict, evidenceOf, experienceDecision, proposedNumbers, settleLevel, workMonths, type ExperiencePeriod, type MatchLevel } from './policy.ts';

// Chốt 28/12/2026 (aie-10): mô hình chỉ tìm bằng chứng và đọc số trên CV, code quyết định mức theo các quy tắc cố định dưới đây.
// Mức bị đổi thì lý do ghi rõ quy tắc đã áp dụng để HR kiểm tra.
export interface ModelDecision {
  level: MatchLevel;
  evidenceLines: number[];
  reason: string;
  requiredMonths: number | null;
  relevantExperience: number[];
  adjacentExperience: number[];
  listItems: { item: string; line: number }[];
  quantity: { value: number; threshold: number; line: number } | null;
  tools: { name: string; line: number }[];
}
interface Criterion {
  name: string;
  groupName: string;
  level: string;
}
interface Context {
  lines: string[];
  experience: (ExperiencePeriod & { description?: string | null })[];
  month: string;
  jd: string;
}
type Section = 'INTRO' | 'WORK' | 'SKILLS' | 'CERT' | 'OTHER';

const RANK: Record<MatchLevel, number> = { NOT_MET: 0, UNKNOWN: 0, PARTIAL: 1, MEETS: 2, EXCEEDS: 3 };
const LABEL: Record<MatchLevel, string> = { EXCEEDS: 'Vượt yêu cầu', MEETS: 'Đáp ứng', PARTIAL: 'Đáp ứng một phần', NOT_MET: 'Không đáp ứng', UNKNOWN: 'Không đủ thông tin' };

const HEADINGS: [Section, RegExp][] = [
  ['INTRO', /^(?:giới thiệu(?: bản thân)?|tóm tắt|mục tiêu(?: nghề nghiệp)?|về tôi|profile|summary|objective|career objective|about(?: me)?)$/iu],
  ['WORK', /^(?:kinh nghiệm(?: làm việc)?|quá trình (?:làm việc|công tác)|dự án(?: tiêu biểu| cá nhân)?|(?:work |professional )?experience|employment(?: history)?|projects?)$/iu],
  ['SKILLS', /^(?:(?:các )?kỹ năng(?: chuyên môn| mềm)?|(?:technical |soft |key )?skills)$/iu],
  ['CERT', /^(?:chứng chỉ|chứng nhận|certifications?|certificates?)$/iu],
  ['OTHER', /^(?:học vấn|trình độ học vấn|education|ngoại ngữ|languages?|giải thưởng|awards?|hoạt động|sở thích|interests|người tham chiếu|references|diễn giả)$/iu],
];
// Dòng trước tiêu đề đầu tiên và CV không có tiêu đề là OTHER: không đủ căn cứ để hạ mức.
export function cvSections(lines: string[]): Section[] {
  let now: Section = 'OTHER';
  return lines.map((line) => {
    now = HEADINGS.find(([, pattern]) => pattern.test(line.trim().replace(/\s*[:：]$/, '')))?.[0] ?? now;
    return now;
  });
}

function tiers(level: string) {
  const part = (label: string) => new RegExp(`${label}:\\s*(.*?)(?=\\s*(?:Vượt|Một phần):|$)`, 'su').exec(level)?.[1] ?? '';
  return { meets: level.split(/(?:Vượt|Một phần):/u)[0], exceeds: part('Vượt') };
}
const LIST = /(\d+)\s+trong\s+(?:số\s+)?(\d+)/iu;
const hasAlternative = (text: string) => /(?<!\p{L})hoặc(?!\p{L})/iu.test(text);
const plain = (text: string) => text.replace(/(?<=\d)[.,\s](?=\d{3}(?!\d))/g, '');
// Mốc số lượng kèm đơn vị; năm, tháng do quy tắc kinh nghiệm tính, "n trong m" do quy tắc danh sách.
const thresholds = (text: string) =>
  [...plain(text).matchAll(/(\d+)\s+(\p{L}+)/gu)].map((m) => ({ n: Number(m[1]), unit: m[2].toLowerCase() })).filter((t) => !['năm', 'tháng', 'trong'].includes(t.unit));

const QUALIFICATION = /chứng chỉ|chứng nhận|bằng cấp|tốt nghiệp|ngoại ngữ|tiếng (?:anh|nhật|hàn|trung|pháp|đức)|certificat|degree/iu;
const LEADERSHIP = /dẫn dắt|dẫn nhóm|quản lý|trưởng nhóm|trưởng phòng|điều phối|hướng dẫn|đào tạo|kèm cặp|rà soát|đầu mối|(?<!\p{L})(?:led|lead|leading|managed|manager|mentor\w*|trained|coordinated|supervised)(?!\p{L})/iu;
const DATES = /(?:\d{1,2}\/)?(?:19|20)\d{2}/g;
const hasFigure = (line: string) => /\d/.test(line.replace(DATES, ''));
// Dòng chỉ liệt kê tên ("HP ALM, Oracle"), không tả việc đã làm.
const isNameList = (line: string) => !hasFigure(line) && line.split(/[,;|·•/]/).every((part) => part.trim().split(/\s+/).length <= 3);
// Công cụ dùng cho nhiều việc khác nhau: có tên trên CV chưa cho biết đã dùng vào việc tiêu chí hỏi.
const GENERAL_TOOLS = /^(?:(?:ms|microsoft|google)\s+)?(?:oracle(?: database| db)?|mysql|postgres(?:ql)?|sql server|mongodb|redis|excel|word|powerpoint|office|outlook|sheets|docs|windows|linux|java|python|javascript|power bi|kubernetes|docker|git)$/iu;

const GENERIC_TITLE = /(?<!\p{L})(?:kinh nghiệm|làm việc|số năm|tối thiểu|với|các|senior|junior|middle|fresher|kỹ sư|nhân viên|chuyên viên|engineer|specialist|executive|officer|staff|trưởng nhóm|trưởng phòng|trưởng|phó|leader|lead|manager|manual|phần mềm|software)(?!\p{L})/giu;
const titleCore = (text: string) => text.replace(GENERIC_TITLE, ' ').replace(/[^\p{L}\p{N}+#]+/gu, ' ').trim().toLowerCase();
const isAscii = (text: string) => /^[\x20-\x7e]+$/.test(text);
const hasWord = (text: string, phrase: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, ' ')} `.includes(` ${phrase} `);

// Quy tắc 6: tên nghề lấy từ tên tiêu chí và các chức danh trong mức yêu cầu. Mục KN mang tên nghề đó, hoặc có từ nửa số việc
// là việc của nghề, thì tính là đúng nghề dù mô hình bỏ sót. Tiếng Việt đặt tên nghề ở đầu ("Kế toán kho"), tiếng Anh ở cuối.
function sameOccupation(criterion: Criterion, decision: ModelDecision, experience: Context['experience']) {
  const { meets } = tiers(criterion.level);
  if (/chỉ tính|lĩnh vực|mảng|ngành|(?<!\p{L})trong(?!\p{L})/iu.test(`${criterion.name} ${meets}`)) return [];
  const titles = (/(?<!\p{L})làm\s+(.*)$/isu.exec(meets)?.[1] ?? '').split(/[,;/()]|chức danh|(?<!\p{L})hoặc(?!\p{L})/iu);
  const phrases = [...new Set([criterion.name, ...titles].map(titleCore))].filter((p) => p.length >= 2);
  return experience.flatMap((item, i) => {
    if (decision.relevantExperience.includes(i + 1)) return [];
    const core = titleCore(item.title ?? '');
    const named = phrases.some((p) => (isAscii(p) ? hasWord(item.title ?? '', p) : core === p || core.startsWith(`${p} `)));
    const tasks = (item.description ?? '').split(/\n|[.;]\s|•/).map((t) => t.trim()).filter(Boolean);
    const own = tasks.filter((task) => phrases.some((p) => hasWord(task, p))).length;
    return named || (own >= 2 && own * 2 >= tasks.length) ? [i + 1] : [];
  });
}

export function decideCriterion(criterion: Criterion, decision: ModelDecision, { lines, experience, month, jd }: Context): { level: MatchLevel; evidence: string[]; reason: string } {
  const valid = (n: number) => n >= 1 && n <= lines.length;
  if (decision.requiredMonths) {
    const added = sameOccupation(criterion, decision, experience);
    const years = experienceDecision({ ...decision, relevantExperience: [...decision.relevantExperience, ...added], adjacentExperience: decision.adjacentExperience.filter((n) => !added.includes(n)) }, experience, month, criterion.level)!;
    const note = added.length ? ` Quy tắc hệ thống: tính cả ${added.map((n) => `"${experience[n - 1].title}"`).join(', ')} vì cùng nghề với tiêu chí.` : '';
    return { level: years.level, evidence: evidenceOf(decision.evidenceLines, lines), reason: years.reason + note };
  }

  const sections = cvSections(lines);
  const listedOnly = (n: number) => sections[n - 1] === 'SKILLS' || sections[n - 1] === 'INTRO';
  const { meets, exceeds } = tiers(criterion.level);
  const items = [...new Map(decision.listItems.filter((x) => valid(x.line)).map((x) => [x.item.trim().toLowerCase(), x])).values()];
  const tools = decision.tools.filter((t) => valid(t.line) && lines[t.line - 1].toLowerCase().includes(t.name.trim().toLowerCase()));
  const amount = decision.quantity;
  const quantity = amount && valid(amount.line) && new RegExp(`(?<!\\d)${amount.value}(?!\\d)`).test(plain(lines[amount.line - 1])) ? amount : null;
  const cited = [...new Set([...decision.evidenceLines.filter(valid), ...items.map((x) => x.line), ...tools.map((t) => t.line), ...(quantity ? [quantity.line] : [])])];

  let level = settleLevel(decision.level, evidenceOf(cited, lines));
  const notes: string[] = [];
  let proven = false; // Mức đã được chứng minh bằng số đếm được, không cần xét lại căn cứ.
  const raise = (to: MatchLevel, why: string) => {
    if (level === 'NOT_MET' || RANK[level] > RANK[to]) return;
    if (level !== to) notes.push(`${why} nên xếp mức ${LABEL[to]}`);
    level = to;
    proven = true;
  };
  const cap = (to: MatchLevel, why: string) => {
    if (RANK[level] <= RANK[to]) return;
    notes.push(`${why} nên tối đa ${LABEL[to]}`);
    level = to;
  };

  // Quy tắc 1: đếm danh sách. Mục chỉ có ở phần kỹ năng, giới thiệu không được đếm để lên Đáp ứng.
  const list = LIST.exec(meets);
  if (list && items.length) {
    const [need, total] = [Number(list[1]), Number(list[2])];
    const more = Number(LIST.exec(exceeds)?.[1] ?? Infinity);
    const done = items.filter((x) => !listedOnly(x.line)).length;
    if (done >= more) raise('EXCEEDS', `có ${done}/${total} mục trong công việc`);
    else if (done >= need) raise('MEETS', `có ${done}/${total} mục trong công việc`);
    else {
      raise('PARTIAL', `có ${items.length}/${total} mục`);
      proven = false;
      if (!hasAlternative(meets)) cap('PARTIAL', `mới có ${done}/${total} mục trong công việc, cần ${need}`);
    }
  }

  // Quy tắc 2 và 7: so số lượng với mốc; mốc AI đề xuất (JD không nêu) nhận từ 90%.
  const goal = quantity && thresholds(meets).find((t) => t.n === quantity.threshold);
  if (quantity && goal && !listedOnly(quantity.line)) {
    const reached = (n: number) => quantity.value >= n * (proposedNumbers(String(n), plain(jd)).length ? 0.9 : 1);
    const higher = thresholds(exceeds).find((t) => t.unit === goal.unit && t.n > goal.n);
    if (higher && reached(higher.n)) raise('EXCEEDS', `CV ghi ${quantity.value} so với mốc ${higher.n}`);
    else if (reached(goal.n)) raise('MEETS', `CV ghi ${quantity.value} so với mốc ${goal.n}`);
    else if (!hasAlternative(meets)) cap('PARTIAL', `CV ghi ${quantity.value}, chưa tới mốc ${goal.n}`);
  }

  const qualification = criterion.groupName === 'Học vấn' || QUALIFICATION.test(`${criterion.name} ${meets}`);
  // Quy tắc 5: công cụ mô hình nêu phải có thật trên dòng CV; công cụ đa dụng dùng để quy đổi phải kèm việc đã làm.
  if (!proven && !qualification) {
    if (decision.tools.length && !tools.length) cap('PARTIAL', 'không tìm thấy tên công cụ trên CV');
    const converted = tools.length > 0 && tools.every((t) => GENERAL_TOOLS.test(t.name.trim()) && !hasWord(`${criterion.name} ${criterion.level}`, t.name.trim().toLowerCase()));
    if (converted && cited.every((n) => isNameList(lines[n - 1]))) cap('PARTIAL', `${tools.map((t) => t.name).join(', ')} là công cụ đa dụng, CV chưa ghi việc đã làm`);
  }

  // Quy tắc 3: chỉ có ở mục kỹ năng hoặc giới thiệu.
  if (!proven && !qualification && cited.length && cited.every(listedOnly)) cap('PARTIAL', 'chỉ thấy ở mục kỹ năng hoặc giới thiệu, chưa gắn với công việc');

  // Quy tắc 4: căn cứ cho mức Vượt.
  if (level === 'EXCEEDS' && !qualification) {
    const certified = cited.some((n) => sections[n - 1] === 'CERT');
    const working = cited.filter((n) => !listedOnly(n)).map((n) => lines[n - 1]);
    const manyTools = new Set(tools.filter((t) => !listedOnly(t.line)).map((t) => t.name.toLowerCase())).size >= 2;
    // Mức Vượt ghi mốc số năm ("từ 3 năm trong mảng Fintech"): đủ số năm đi làm là căn cứ. Mô hình không chỉ ra mục KN thì cộng mọi mục.
    const years = Number(/(\d+)\s*năm/iu.exec(exceeds)?.[1] ?? Infinity);
    const own = experience.filter((_, i) => !decision.relevantExperience.length || decision.relevantExperience.includes(i + 1));
    const enoughYears = workMonths(own, month) >= years * 12;
    if (!proven && !certified && !manyTools && !enoughYears && !working.some((line) => hasFigure(line) || LEADERSHIP.test(line))) cap('MEETS', 'chưa có số liệu, chứng chỉ, vai trò dẫn dắt hoặc đủ số năm làm căn cứ cho mức Vượt');
    if (!certified && claimedYearsConflict(lines.join('\n'), experience, month)) cap('MEETS', 'số năm kinh nghiệm tự khai dài hơn các mốc thời gian trên CV');
  }

  return { level, evidence: evidenceOf(cited, lines), reason: notes.length ? `${decision.reason} Quy tắc hệ thống: ${notes.join('; ')}.` : decision.reason };
}

// Văn bản JD để biết con số nào trong tiêu chí là do JD nêu.
export const jdText = (job: { title: string; description: string | null; requirements: string | null }) => [job.title, job.description, job.requirements].filter(Boolean).join('\n');
