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

test('Sinh tiêu chí từ JD của nhu cầu: tối đa 10, tổng trọng số 100, chưa lưu; HR chọn rồi lưu mới thành tiêu chí', async () => {
  const row = await hiring().createRequest(await manager(), input());
  fake.state.suggestion = Array.from({ length: 12 }, (_, i) => ({ name: `Tiêu chí ${i}`, groupName: 'Kỹ năng chuyên môn', level: 'Khá', kind: 'PREFERRED', weight: 15 }));
  const items = await hiring().suggestRequestCriteria(await hr(), row.id);
  assert.equal(items.length, 10);
  assert.equal(items.reduce((sum, i) => sum + i.weight, 0), 100);
  assert.equal((await hiring().requestDetail(await hr(), row.id)).criteria.length, 0);
  await expectCode('FORBIDDEN', async () => hiring().suggestRequestCriteria(await manager(), row.id));
  await hiring().saveRequestCriteria(await hr(), row.id, items.map((i) => ({ ...i, interviewOnly: false })));
  assert.equal((await hiring().requestDetail(await hr(), row.id)).criteria.length, 10);
});

test('Mô hình lỗi thì báo MSG-AIE-04, nhu cầu giữ nguyên để HR tự soạn tay', async () => {
  const row = await hiring().createRequest(await manager(), input());
  fake.state.failNext = 5;
  await expectCode('MSG-AIE-04', async () => hiring().clarifyRequestJd(await hr(), row.id));
  assert.equal((await hiring().requestDetail(await hr(), row.id)).requirements, jd.requirements);
});
