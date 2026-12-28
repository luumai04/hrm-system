import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { setClock } from '../src/shared/clock.ts';
import { saveSetting } from '../src/shared/settings.ts';
import { startFakeLlm } from './fake-llm.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture } from './helpers.ts';

process.env.APP_SECRET = 'bi-mat-kiem-thu';

// HR dùng AI làm rõ JD và sinh tiêu chí cho nhu cầu (chốt 22/12/2026); kết quả chỉ là gợi ý, HR chọn mới lưu.
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
let fake: Awaited<ReturnType<typeof startFakeLlm>>;

const hiring = () => c.modules.rec.services.hiring;
const hr = () => actorOf('hr@test.vn');
const manager = () => actorOf('manager@test.vn');

const jd = { description: 'Làm backend cho hệ thống nhân sự', requirements: 'Có kinh nghiệm Node.js, giỏi tiếng Anh', benefits: 'Thưởng, bảo hiểm' };
const input = (overrides = {}) => ({ departmentId: f.department.id, positionId: f.position.id, quantity: 1, reason: 'NEW' as const, replacedEmployeeId: null, neededBy: '2026-12-31', summary: 'Cần 1 lập trình viên', ...jd, ...overrides });

before(async () => {
  setClock('2026-11-02 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  await f.person('admin@test.vn', 'ADMIN');
  fake = await startFakeLlm();
  await saveSetting('aie.retries', 0);
  const admin = await actorOf('admin@test.vn');
  for (const [kind, name] of [['LLM', 'qwen3:8b'], ['EMBEDDING', 'bge-m3']] as const) {
    const model = await c.modules.aie.services.models.create(admin, { kind, name, baseUrl: fake.baseUrl, apiKey: null });
    await c.modules.aie.services.models.test(model.id);
    await c.modules.aie.services.models.activate(admin, model.id);
  }
});
after(async () => {
  await fake.close();
  setClock(null);
  await closeDb();
});
beforeEach(() => {
  fake.reset();
  fake.state.clarified = {
    description: 'Xây dựng và bảo trì API cho hệ thống nhân sự bằng Node.js.',
    requirements: 'Tối thiểu 2 năm kinh nghiệm Node.js; đọc hiểu tài liệu tiếng Anh kỹ thuật.',
    benefits: 'Thưởng quý, bảo hiểm đầy đủ.',
    issues: ['"Giỏi tiếng Anh" chưa nói mức nào: đọc tài liệu hay giao tiếp với khách hàng?'],
  };
});

test('HR bấm Làm rõ JD: nhận bản viết lại và các điểm còn mơ hồ, chưa lưu gì; lời nhắc coi JD là dữ liệu', async () => {
  const row = await hiring().createRequest(await manager(), input());
  const result = await hiring().clarifyRequestJd(await hr(), row.id);
  assert.equal(result.requirements, fake.state.clarified.requirements);
  assert.equal(result.issues.length, 1);
  const stored = await hiring().requestDetail(await hr(), row.id);
  assert.equal(stored.requirements, jd.requirements);
  const call = fake.state.requests.find((r) => r.system.includes('làm rõ mô tả công việc'))!;
  assert.ok(call.user.includes('<jd>') && call.user.includes(jd.requirements));
  assert.ok(call.system.includes('dữ liệu'));
});

test('Làm rõ JD: chỉ HR, chỉ khi đang soạn JD, và JD phải có nội dung', async () => {
  const row = await hiring().createRequest(await manager(), input());
  await expectCode('FORBIDDEN', async () => hiring().clarifyRequestJd(await manager(), row.id));
  const empty = await hiring().createRequest(await manager(), input({ description: null, requirements: null, benefits: null }));
  await expectCode('VALIDATION', async () => hiring().clarifyRequestJd(await hr(), empty.id));
  await hiring().cancelRequest(await manager(), row.id);
  await expectCode('VALIDATION', async () => hiring().clarifyRequestJd(await hr(), row.id));
});

test('Sinh tiêu chí từ JD của yêu cầu tuyển dụng: tối đa 15, tổng trọng số 100, chưa lưu; HR chọn rồi lưu mới thành tiêu chí', async () => {
  const row = await hiring().createRequest(await manager(), input());
  fake.state.suggestion = Array.from({ length: 17 }, (_, i) => ({ name: `Tiêu chí ${i}`, groupName: 'Kỹ năng chuyên môn', meets: 'Khá', exceeds: '', partial: '', interviewOnly: false, kind: 'PREFERRED', weight: 15, sources: [2] }));
  const items = await hiring().suggestRequestCriteria(await hr(), row.id);
  assert.equal(items.length, 15);
  assert.equal(items.reduce((sum, i) => sum + i.weight, 0), 100);
  assert.equal((await hiring().requestDetail(await hr(), row.id)).criteria.length, 0);
  await expectCode('FORBIDDEN', async () => hiring().suggestRequestCriteria(await manager(), row.id));
  await hiring().saveRequestCriteria(await hr(), row.id, items.map((i) => ({ ...i, interviewOnly: false })));
  assert.equal((await hiring().requestDetail(await hr(), row.id)).criteria.length, 15);
});

// Thử Gemini thật 23/12/2026: mô hình xóa dòng mơ hồ khỏi JD và có lần bỏ yêu cầu phân biệt mà không báo.
test('Lời nhắc Làm rõ JD: giữ dòng mơ hồ trong JD, báo dòng đã bỏ vì phân biệt, hỏi dòng nào bắt buộc', async () => {
  const row = await hiring().createRequest(await manager(), input());
  await hiring().clarifyRequestJd(await hr(), row.id);
  const { system } = fake.state.requests.find((r) => r.system.includes('làm rõ mô tả công việc'))!;
  assert.ok(system.includes('không xóa dòng đó'));
  assert.ok(system.includes('đã bỏ dòng nào'));
  assert.ok(system.includes('bắt buộc'));
});

test('Làm rõ JD: AI để sót yêu cầu phân biệt thì code bỏ dòng đó và báo HR; AI đã bỏ và đã báo thì không báo lặp', async () => {
  const draft = { requirements: 'Nữ dưới 28 tuổi, ngoại hình ưa nhìn. Giỏi tiếng Anh. Có xe máy.' };
  const row = await hiring().createRequest(await manager(), input(draft));
  fake.state.clarified = { description: '- Bán phần mềm', requirements: '- Nữ dưới 28 tuổi, ngoại hình ưa nhìn\n- Giỏi tiếng Anh\n- Có xe máy', benefits: '', issues: ['"Giỏi tiếng Anh" ở mức nào?'] };
  const kept = await hiring().clarifyRequestJd(await hr(), row.id);
  assert.equal(kept.requirements, '- Giỏi tiếng Anh\n- Có xe máy');
  assert.equal(kept.issues.length, 2);
  assert.ok(kept.issues[1].includes('Nữ dưới 28 tuổi, ngoại hình ưa nhìn'));
  // AI bỏ mà không báo: vẫn báo theo câu của bản nháp.
  fake.state.clarified = { ...fake.state.clarified, requirements: '- Giỏi tiếng Anh\n- Có xe máy', issues: [] };
  const silent = await hiring().clarifyRequestJd(await hr(), row.id);
  assert.equal(silent.issues.length, 1);
  assert.ok(silent.issues[0].includes('Nữ dưới 28 tuổi, ngoại hình ưa nhìn'));
  // AI đã bỏ và tự báo: giữ câu của AI, không thêm.
  fake.state.clarified = { ...fake.state.clarified, issues: ['Đã bỏ yêu cầu giới tính, tuổi, ngoại hình.'] };
  assert.deepEqual((await hiring().clarifyRequestJd(await hr(), row.id)).issues, ['Đã bỏ yêu cầu giới tính, tuổi, ngoại hình.']);
});

test('Gợi ý tiêu chí: mô hình đánh Bắt buộc mà dòng JD không ghi rõ thì thành Ưu tiên; Bắt buộc luôn nặng hơn Ưu tiên', async () => {
  const row = await hiring().createRequest(await manager(), input({ requirements: '- Tối thiểu 2 năm kinh nghiệm Node.js\n- Thành thạo TypeScript\n- Ưu tiên tối thiểu 1 năm làm với Docker' }));
  fake.state.suggestion = [
    { name: 'Kinh nghiệm Node.js', groupName: 'Kinh nghiệm', meets: 'Tối thiểu 2 năm', exceeds: '', partial: '', interviewOnly: false, kind: 'REQUIRED', weight: 25, sources: [2] },
    { name: 'TypeScript', groupName: 'Kỹ năng chuyên môn', meets: 'Thành thạo', exceeds: '', partial: '', interviewOnly: false, kind: 'REQUIRED', weight: 30, sources: [3] },
    { name: 'Docker', groupName: 'Kỹ năng chuyên môn', meets: 'Đã dùng', exceeds: '', partial: '', interviewOnly: false, kind: 'REQUIRED', weight: 45, sources: [4] },
  ];
  const items = await hiring().suggestRequestCriteria(await hr(), row.id);
  assert.deepEqual(items.map((i) => i.kind), ['REQUIRED', 'PREFERRED', 'PREFERRED']);
  assert.ok(items[0].weight > Math.max(items[1].weight, items[2].weight));
  assert.equal(items.reduce((sum, i) => sum + i.weight, 0), 100);
  assert.ok(!('sources' in items[0]));
  const { system } = fake.state.requests.find((r) => r.system.includes('lập bộ tiêu chí'))!;
  assert.ok(system.includes('sources'));
});

test('Mô hình lỗi thì báo MSG-AIE-04, yêu cầu tuyển dụng giữ nguyên để HR tự soạn tay', async () => {
  const row = await hiring().createRequest(await manager(), input());
  fake.state.failNext = 5;
  await expectCode('MSG-AIE-04', async () => hiring().clarifyRequestJd(await hr(), row.id));
  assert.equal((await hiring().requestDetail(await hr(), row.id)).requirements, jd.requirements);
});

test('Làm rõ JD và gợi ý tiêu chí: mô hình lỗi tạm thời thì tự thử lại theo cấu hình, HR không phải bấm lại', async () => {
  const row = await hiring().createRequest(await manager(), input());
  await saveSetting('aie.retries', 1);
  try {
    fake.state.badJsonNext = 1;
    const clarified = await hiring().clarifyRequestJd(await hr(), row.id);
    assert.equal(clarified.requirements, fake.state.clarified.requirements);
    fake.state.badJsonNext = 1;
    assert.ok((await hiring().suggestRequestCriteria(await hr(), row.id)).length);
  } finally {
    await saveSetting('aie.retries', 0);
  }
});

test('aie-9: gợi ý tả đủ ba mức, đánh Chỉ PV cho điều CV không chứng minh được, báo số AI đề xuất', async () => {
  const row = await hiring().createRequest(await manager(), input());
  const base = { groupName: 'Kỹ năng chuyên môn', kind: 'PREFERRED', sources: [2] };
  fake.state.suggestion = [
    { ...base, name: 'API', meets: 'Từ 57 API', exceeds: 'Từ 99 API', partial: 'Công cụ gần như Bun', interviewOnly: false, weight: 95 },
    { ...base, name: 'Phản biện', meets: 'Phản biện tốt', exceeds: '', partial: '', interviewOnly: true, weight: 5 },
  ];
  const items = await hiring().suggestRequestCriteria(await hr(), row.id);
  assert.deepEqual(items.map((i) => [i.level, i.interviewOnly, i.proposed]), [
    ['Từ 57 API. Vượt: Từ 99 API. Một phần: Công cụ gần như Bun.', false, ['57', '99']],
    ['Phản biện tốt', true, []],
  ]);
  // Mọi tiêu chí đều Chỉ PV thì không chấm được CV nào, nên bỏ cờ.
  fake.state.suggestion = fake.state.suggestion.slice(1);
  assert.deepEqual((await hiring().suggestRequestCriteria(await hr(), row.id)).map((i) => i.interviewOnly), [false]);
});

test('aie-9: AI không trả tiêu chí nào thì báo MSG-AIE-04, không treo', async () => {
  const row = await hiring().createRequest(await manager(), input());
  fake.state.suggestion = [];
  fake.state.supplement = [];
  await expectCode('MSG-AIE-04', async () => hiring().suggestRequestCriteria(await hr(), row.id));
});

test('aie-9: AI bỏ sót dòng yêu cầu của JD thì được hỏi bổ sung đúng dòng đó một lần; đủ rồi thì không gọi thêm', async () => {
  const row = await hiring().createRequest(await manager(), input({ requirements: '- Có kinh nghiệm Node.js\n- Dùng Jira' }));
  const base = { groupName: 'Kỹ năng chuyên môn', kind: 'PREFERRED', exceeds: '', partial: '', interviewOnly: false, weight: 20 };
  const asked = () => fake.state.requests.filter((r) => r.system.includes('bổ sung tiêu chí'));
  fake.state.suggestion = [{ ...base, name: 'Node.js', meets: 'Đã làm Node.js', sources: [2] }];
  fake.state.supplement = [{ ...base, name: 'Quản lý lỗi', meets: 'Đã dùng Jira', sources: [3] }];
  const items = await hiring().suggestRequestCriteria(await hr(), row.id);
  assert.deepEqual(items.map((i) => i.name), ['Node.js', 'Quản lý lỗi']);
  assert.equal(items.reduce((sum, i) => sum + i.weight, 0), 100);
  assert.equal(asked().length, 1);
  assert.ok(asked()[0].user.includes('[3] Dùng Jira'));

  fake.reset();
  fake.state.suggestion = [{ ...base, name: 'Node.js và Jira', meets: 'Đã làm', sources: [2, 3] }];
  await hiring().suggestRequestCriteria(await hr(), row.id);
  assert.equal(asked().length, 0);
});

test('aie-9: tiêu chí cứng nhắc được AI viết lại một lần, chỉ gửi dòng có vấn đề và chỉ đổi các mức', async () => {
  const row = await hiring().createRequest(await manager(), input());
  const base = { groupName: 'Kỹ năng chuyên môn', kind: 'PREFERRED', exceeds: 'Dẫn dắt nhóm', partial: 'Việc gần', interviewOnly: false, weight: 50, sources: [2] };
  const revised = () => fake.state.requests.filter((r) => r.system.includes('viết lại mức của các tiêu chí'));
  fake.state.suggestion = [{ ...base, name: 'Node.js', meets: 'Đã làm Node.js' }, { ...base, name: 'Jira', meets: 'Thành thạo cả Jira và TestRail' }];
  fake.state.revision = [{ number: 2, meets: 'Đã dùng Jira hoặc TestRail', exceeds: 'Đã dùng hai công cụ', partial: 'Redmine' }, { number: 9, meets: 'Lạ', exceeds: '', partial: '' }];
  const items = await hiring().suggestRequestCriteria(await hr(), row.id);
  assert.deepEqual(items.map((i) => [i.name, i.level]), [
    ['Node.js', 'Đã làm Node.js. Vượt: Dẫn dắt nhóm. Một phần: Việc gần.'],
    ['Jira', 'Đã dùng Jira hoặc TestRail. Vượt: Đã dùng hai công cụ. Một phần: Redmine.'],
  ]);
  assert.equal(revised().length, 1);
  assert.ok(revised()[0].user.includes('2. Jira') && !revised()[0].user.includes('1. Node.js'));

  fake.reset();
  fake.state.suggestion = [{ ...base, name: 'Node.js', meets: 'Đã làm Node.js' }];
  await hiring().suggestRequestCriteria(await hr(), row.id);
  assert.equal(revised().length, 0);
});
