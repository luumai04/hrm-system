import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { agtConversations, agtToolCalls } from '../src/modules/agt/models/schema.ts';
import { setClock } from '../src/shared/clock.ts';
import { db } from '../src/shared/db.ts';
import { saveSetting } from '../src/shared/settings.ts';
import { actorOf, boot, closeDb, expectCode, orgFixture } from './helpers.ts';
import { makePdf, startFakeLlm, type AgentStep } from './fake-llm.ts';

// AGT-01, 02, 03 và các quyết định của chủ dự án 13/12/2026.
let c: Awaited<ReturnType<typeof boot>>;
let f: Awaited<ReturnType<typeof orgFixture>>;
let fake: Awaited<ReturnType<typeof startFakeLlm>>;
const agt = () => c.modules.agt.services;
const lvo = () => c.modules.lvo.services;
const staff = () => actorOf('staff@test.vn');
const manager = () => actorOf('manager@test.vn');
const hr = () => actorOf('hr@test.vn');
const admin = () => actorOf('admin@test.vn');

const NOW = '2026-11-03 09:00:00';
const call = (name: string, args: Record<string, unknown> = {}): AgentStep => ({ tools: [{ name, args }] });
const say = (content: string): AgentStep => ({ content });
// Nội dung kết quả công cụ mà trợ lý gửi lại cho mô hình ở lượt gần nhất.
const lastToolResult = () => fake.state.agentRequests.at(-1)!.messages.filter((m) => m.role === 'tool').at(-1)!.content!;
const callsOf = async (conversationId: number) => db().select().from(agtToolCalls).where(eq(agtToolCalls.conversationId, conversationId));

async function ask(actor: Awaited<ReturnType<typeof staff>>, text: string, steps: (AgentStep | ((body: never) => AgentStep))[], conversationId?: number) {
  fake.state.agentSteps.push(...(steps as AgentStep[]));
  return agt().chat.send(actor, { conversationId, text });
}

before(async () => {
  setClock('2026-10-05 09:00:00');
  c = await boot();
  f = await orgFixture(c);
  await f.person('admin@test.vn', 'ADMIN');
  setClock(NOW);
  await c.modules.att.services.scheduleService.runDailyJobs();
  await lvo().balance.runDailyJobs();
  await lvo().balance.adjust(await hr(), { employeeId: f.staff.id, year: 2026, delta: 3, reason: 'Số dư đầu kỳ' });
  fake = await startFakeLlm();
  await saveSetting('aie.retries', 0);
});
after(async () => {
  setClock(null);
  await fake.close();
  await closeDb();
});

test('Chưa chọn mô hình thì trang trợ lý báo lý do, gửi câu hỏi bị chặn', async () => {
  assert.match((await agt().chat.state(await staff())).problem ?? '', /Chưa chọn mô hình LLM/);
  await expectCode('VALIDATION', async () => agt().chat.send(await staff(), { text: 'Tôi còn bao nhiêu phép?' }));

  for (const [kind, name] of [['LLM', 'qwen3:8b'], ['EMBEDDING', 'bge-m3']] as const) {
    const model = await c.modules.aie.services.models.create(await admin(), { kind, name, baseUrl: fake.baseUrl, apiKey: null });
    await c.modules.aie.services.models.test(model.id);
    await c.modules.aie.services.models.activate(await admin(), model.id);
  }
  assert.equal((await agt().chat.state(await staff())).problem, null);
});

test('AGT-01: tra cứu đúng quyền của người hỏi; công cụ không có quyền không được đưa cho mô hình', async () => {
  const { available } = await lvo().balance.myBalance(await staff(), f.staff.id, 2026);
  const { reply, conversationId } = await ask(await staff(), 'Tôi còn bao nhiêu ngày phép?', [call('get_leave_balance'), say(`Bạn còn ${available} ngày phép năm.`)]);
  assert.equal(reply.content, `Bạn còn ${available} ngày phép năm.`);
  assert.ok(lastToolResult().includes(`"available":${available}`));

  const [logged] = await callsOf(conversationId);
  assert.deepEqual([logged.tool, logged.kind, logged.functionKey, logged.scope, logged.status, logged.messageId], ['get_leave_balance', 'READ', 'lvo.balance', 'SELF', 'DONE', reply.id]);

  const offered = fake.state.agentRequests.at(-1)!.tools;
  assert.ok(offered.includes('get_leave_balance') && offered.includes('search_company_documents'));
  assert.ok(!offered.includes('list_job_openings') && !offered.includes('get_ranking'), 'Employee không có quyền tuyển dụng, kết quả AI');
  const hrTools = (await ask(await hr(), 'Có vị trí nào đang tuyển?', [say('Chưa có vị trí nào.')]), fake.state.agentRequests.at(-1)!.tools);
  assert.ok(hrTools.includes('list_job_openings'));
  assert.ok(!hrTools.includes('get_headcount_report'), 'Bỏ tool báo cáo số liệu (AGT-04 đã bỏ)');
});

test('Ngoài phạm vi dữ liệu thì trả "Không có quyền", không trả một phần (CORE mục 9.1)', async () => {
  const { conversationId } = await ask(await staff(), 'Phép của sếp tôi còn bao nhiêu?', [call('get_leave_balance', { employeeId: f.manager.id }), say('Bạn không có quyền xem.')]);
  assert.equal(lastToolResult(), 'Không có quyền.');
  const [denied] = await callsOf(conversationId);
  assert.equal(denied.status, 'DENIED');

  // Mô hình gọi công cụ không được đưa: vẫn bị chặn theo quyền chức năng.
  const second = await ask(await staff(), 'Có vị trí nào đang tuyển?', [call('list_job_openings'), say('Bạn không có quyền xem tuyển dụng.')]);
  const [blocked] = await callsOf(second.conversationId);
  assert.deepEqual([blocked.status, blocked.error], ['DENIED', 'Không có quyền chức năng']);
});

test('Không trả lý do nghỉ của người khác, kể cả cho người duyệt (LVO mục 9.1)', async () => {
  const typeId = (await lvo().leaves.types()).find((t) => t.code === 'P')!.id;
  const leave = { typeId, fromDate: '2026-11-16', toDate: '2026-11-16', firstSession: 'ALL' as const, lastSession: 'ALL' as const, reason: 'Việc gia đình riêng tư' };
  await lvo().leaves.create(await staff(), leave, []);
  await ask(await manager(), 'Đơn nghỉ nào đang chờ tôi duyệt?', [call('get_leave_requests', { status: 'PENDING' }), say('Có 1 đơn.')]);
  const result = lastToolResult();
  assert.match(result, /"waitingForMe":true/);
  assert.doesNotMatch(result, /riêng tư/);

  await ask(await staff(), 'Đơn nghỉ của tôi?', [call('get_leave_requests'), say('Bạn có 1 đơn.')]);
  assert.match(lastToolResult(), /riêng tư/, 'Chính người nghỉ vẫn thấy lý do của mình');
});

test('AGT-02: tạo đơn nghỉ chỉ hiện thẻ xác nhận; bấm Xác nhận mới gửi và kiểm tra lại BR', async () => {
  const countLeaves = async () => (await lvo().leaves.list(await hr(), { year: 2026 })).length;
  const before = await countLeaves();
  const { available } = await lvo().balance.myBalance(await staff(), f.staff.id, 2026);
  const { reply, conversationId, toolCalls } = await ask(await staff(), 'Tạo giúp tôi đơn nghỉ phép năm ngày 20/11', [
    call('create_leave_request', { leaveType: 'P', fromDate: '2026-11-20', toDate: '2026-11-20', reason: 'Về quê' }),
    say('Đã gửi đơn rồi nhé!'),
  ]);
  assert.match(reply.content, /bấm Xác nhận để gửi/, 'Câu trả lời cố định, mô hình không được nói là đã gửi');
  assert.equal(fake.state.agentSteps.length, 1, 'Có thẻ xác nhận thì không hỏi mô hình thêm lượt nào');
  fake.state.agentSteps.length = 0;
  assert.equal(await countLeaves(), before);

  const [proposal] = reply.data!.proposals!;
  const fields = Object.fromEntries(proposal.card.fields.map((x) => [x.label, x.value]));
  assert.equal(fields['Từ ngày'], '20/11/2026');
  assert.equal(fields['Số ngày nghỉ'], '1 ngày');
  assert.equal(fields['Phép năm còn lại sau khi nghỉ'], `${available - 1} ngày`);
  assert.equal(fields['Người duyệt'], f.manager.fullName);
  assert.deepEqual(toolCalls.map((t) => t.status), ['PROPOSED']);

  await expectCode('FORBIDDEN', async () => agt().chat.confirm(await manager(), proposal.toolCallId));
  const done = await agt().chat.confirm(await staff(), proposal.toolCallId);
  assert.equal(done.toolCall?.status, 'DONE');
  assert.match(done.toolCall!.resultRef!, /^NP/);
  assert.equal(done.message?.content, `Đã gửi đơn nghỉ ${done.toolCall!.resultRef}. Bạn theo dõi trạng thái ở mục Đơn từ.`);
  assert.equal(await countLeaves(), before + 1);
  await expectCode('INVALID_STATE', async () => agt().chat.confirm(await staff(), proposal.toolCallId));

  const detail = await agt().chat.detail(await staff(), conversationId);
  assert.deepEqual(detail.messages.map((m) => m.role), ['USER', 'ASSISTANT', 'ASSISTANT'], 'Kết quả công cụ không hiện cho người dùng');
  await expectCode('FORBIDDEN', async () => agt().chat.detail(await manager(), conversationId));
});

test('AGT-02: vi phạm BR thì không có thẻ, mô hình nhận nguyên văn thông báo lỗi', async () => {
  // Còn khoảng 13 ngày phép: xin nghỉ hết tháng 12 là vượt số dư.
  const { reply, conversationId } = await ask(await staff(), 'Xin nghỉ hết tháng 12', [
    call('create_leave_request', { leaveType: 'P', fromDate: '2026-12-01', toDate: '2026-12-18', reason: 'Du lịch' }),
    say('Số dư phép không đủ.'),
  ]);
  assert.match(lastToolResult(), /^Lỗi: Số dư phép năm không đủ/);
  assert.equal(reply.data?.proposals?.length, 0);
  const [failed] = await callsOf(conversationId);
  assert.deepEqual([failed.status, failed.kind], ['FAILED', 'WRITE']);

  await ask(await staff(), 'OT tối nay', [call('create_ot_request', { date: '2026-11-03', startTime: '20:00', endTime: '19:00', reason: 'Gấp' }), say('Giờ không hợp lệ.')]);
  assert.equal(lastToolResult(), 'Lỗi: Giờ kết thúc phải sau giờ bắt đầu.');
});

test('AGT-02: điều chỉnh chấm công và OT; hủy thẻ, thẻ quá 30 phút thì hết hạn', async () => {
  const adjust = await ask(await staff(), 'Hôm qua tôi quên chấm vào lúc 8h', [call('create_attendance_adjustment', { date: '2026-11-02', kind: 'IN', checkIn: '08:00', reason: 'Quên chấm' }), say('-')]);
  const adjustCard = adjust.reply.data!.proposals![0];
  assert.equal(adjustCard.card.title, 'Yêu cầu điều chỉnh chấm công');
  const done = await agt().chat.confirm(await staff(), adjustCard.toolCallId);
  assert.match(done.toolCall!.resultRef!, /^DCC/);
  fake.state.agentSteps.length = 0;

  const ot = await ask(await staff(), 'Đăng ký OT tối nay 18h30 tới 20h', [call('create_ot_request', { date: '2026-11-03', startTime: '18:30', endTime: '20:00', reason: 'Phát hành bản mới' }), say('-')]);
  const otCard = ot.reply.data!.proposals![0];
  assert.match(otCard.card.fields.find((x) => x.label === 'Thời gian')!.value, /1\.5 giờ/);
  assert.equal((await agt().chat.cancel(await staff(), otCard.toolCallId))?.status, 'CANCELLED');
  await expectCode('INVALID_STATE', async () => agt().chat.confirm(await staff(), otCard.toolCallId));
  fake.state.agentSteps.length = 0;

  const again = await ask(await staff(), 'Đăng ký lại OT đó', [call('create_ot_request', { date: '2026-11-03', startTime: '18:30', endTime: '20:00', reason: 'Phát hành bản mới' }), say('-')]);
  fake.state.agentSteps.length = 0;
  setClock('2026-11-03 09:31:00');
  await expectCode('VALIDATION', async () => agt().chat.confirm(await staff(), again.reply.data!.proposals![0].toolCallId));
  const [expired] = (await callsOf(again.conversationId)).filter((x) => x.kind === 'WRITE');
  assert.equal(expired.status, 'EXPIRED');
  setClock(NOW);
});

test('AGT-03: trả lời theo nội quy đang áp dụng, kèm trích dẫn mục; văn bản ngừng áp dụng thì không dùng', async () => {
  const pdf = makePdf([['Dieu 5. Nghi phep nam', 'Nhan vien duoc nghi 12 ngay phep nam moi nam.', 'Dieu 6. Nghi ket hon', 'Nhan vien ket hon duoc nghi 3 ngay huong nguyen luong.']]);
  const file = { buffer: pdf, originalname: 'noi-quy.pdf', mimetype: 'application/pdf', size: pdf.length } as Express.Multer.File;
  const doc = await c.modules.core.services.documents.create(await hr(), { title: 'Nội quy lao động', category: 'Nội quy lao động', number: null, description: null, effectiveDate: '2026-11-01', note: null }, file);

  const answer = (body: { messages: { role: string; content: string | null }[] }) => {
    const found = body.messages.filter((m) => m.role === 'tool').at(-1)!.content!;
    return say(found.includes('ket hon') ? 'Bạn được nghỉ 3 ngày hưởng nguyên lương khi kết hôn [1]. Mình tạo đơn nghỉ giúp bạn nhé?' : 'Chưa có quy định.');
  };
  const { reply } = await ask(await staff(), 'Nghỉ cưới được mấy ngày?', [call('search_company_documents', { query: 'nghi ket hon' }), answer as never]);
  assert.match(reply.content, /3 ngày/);
  const [citation] = reply.data!.citations!;
  assert.deepEqual([citation.n, citation.documentId, citation.title, citation.version], [1, doc.id, 'Nội quy lao động', 1]);
  assert.match(citation.section, /^Dieu [56]/);
  assert.deepEqual((await agt().knowledge.status()).map((d) => [d.title, d.status]), [['Nội quy lao động', 'READY']]);

  await c.modules.core.services.documents.setStatus(await hr(), doc.id, 'INACTIVE');
  const after = await ask(await staff(), 'Nghỉ cưới được mấy ngày?', [call('search_company_documents', { query: 'nghi ket hon' }), answer as never]);
  assert.equal(lastToolResult(), 'Không tìm thấy đoạn nào trong tài liệu công ty đang áp dụng.');
  assert.deepEqual(after.reply.data!.citations, []);
});

test('Giữ ngữ cảnh: gửi lại tin gần nhất; hội thoại dài thì tóm tắt phần cũ', async () => {
  const first = await ask(await staff(), 'Tôi tên gì?', [say('Bạn là nhân viên Kỹ thuật.')]);
  await ask(await staff(), 'Phòng tôi là phòng nào?', [say('Phòng Kỹ thuật.')], first.conversationId);
  const sent = fake.state.agentRequests.at(-1)!.messages.map((m) => m.content);
  assert.deepEqual(sent.slice(1), ['Tôi tên gì?', 'Bạn là nhân viên Kỹ thuật.', 'Phòng tôi là phòng nào?']);

  for (let i = 0; i < 10; i += 1) await ask(await staff(), `Câu hỏi ${i}`, [say(`Trả lời ${i}`)], first.conversationId);
  const [conversation] = await db().select().from(agtConversations).where(eq(agtConversations.id, first.conversationId));
  assert.ok(conversation.summary && conversation.summarizedUntil > 0);
  await ask(await staff(), 'Tiếp nhé', [say('Ừ.')], first.conversationId);
  const messages = fake.state.agentRequests.at(-1)!.messages;
  assert.match(messages[1].content!, /^Tóm tắt phần trước của hội thoại/);
  assert.ok(messages.length <= 2 + 12 + 1);
});

test('Mô hình lỗi thì trả lời báo thử lại, không làm hỏng hội thoại', async () => {
  fake.state.failNext = 1;
  const { reply } = await ask(await staff(), 'Lịch làm việc tuần này?', []);
  assert.equal(reply.data?.error, true);
  assert.match(reply.content, /không kết nối được mô hình AI/);
});

test('Admin xem nhật ký trợ lý không kèm tham số và nội dung; hết thời hạn lưu thì xóa', async () => {
  const log = await agt().log.list({ from: '2026-11-01', to: '2026-11-30', limit: 200, offset: 0 });
  assert.ok(log.rows.length > 0);
  assert.ok(log.rows.every((r) => !('input' in r)));
  assert.ok(log.rows.some((r) => r.status === 'DENIED' && r.employeeName === f.staff.fullName));
  assert.ok(log.usage.answers > 0 && log.usage.inputTokens > 0);
  assert.equal((await staff()).perms['agt.log'], undefined);
  assert.equal((await admin()).perms['agt.log'].view, true);

  const { conversationId } = await ask(await staff(), 'Xóa giúp', [say('Ok.')]);
  await agt().chat.remove(await staff(), conversationId);
  assert.equal((await agt().chat.state(await staff())).conversations.some((x) => x.id === conversationId), false);

  await agt().log.cleanup(90, '2027-03-01 00:00:00');
  setClock('2027-03-01 00:00:00');
  await agt().log.cleanup(90, '2027-03-01 00:00:00');
  assert.equal((await db().select().from(agtConversations)).length, 0);
  assert.equal((await db().select().from(agtToolCalls)).length, 0);
  setClock(NOW);
});

test('Mỗi module cung cấp đúng bộ tool đã chốt; tham số chuyển được sang JSON schema cho mô hình', async () => {
  const { z } = await import('zod');
  const tools = [...c.modules.core.tools, ...c.modules.att.tools, ...c.modules.lvo.tools, ...c.modules.rec.tools, ...c.modules.aie.tools];
  assert.equal(new Set(tools.map((t) => t.name)).size, tools.length);
  for (const tool of tools) assert.equal((z.toJSONSchema(tool.input, { io: 'input', unrepresentable: 'any' }) as { type: string }).type, 'object', tool.name);
  assert.deepEqual(tools.filter((t) => t.kind === 'WRITE').map((t) => t.name).sort(), ['create_attendance_adjustment', 'create_leave_request', 'create_ot_request']);
  assert.ok(tools.filter((t) => t.kind === 'WRITE').every((t) => t.confirm && t.action === 'create'));
});
