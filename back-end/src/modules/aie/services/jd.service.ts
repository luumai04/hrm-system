import { chatJson } from '../../../shared/adapters/llm.ts';
import { fail } from '../../../shared/errors.ts';
import { setting } from '../../../shared/settings.ts';
import { biasedSentences, dropBiased, EVALUATION_ERRORS, explicitKind, isBiased, requiredFirst } from '../models/policy.ts';
import type { ModelService, UsableModel } from './ai-model.service.ts';
import { clarifyPrompt, clarifySchema, suggestionSchema, suggestPrompt, type JdText } from './prompts.ts';

// JD của vị trí hoặc của nhu cầu tuyển dụng: AI chỉ gợi ý, người dùng chọn rồi mới lưu (BR-AIE-04).
export function createJdService({ models }: { models: ModelService }) {
  async function ask<T>(run: (llm: UsableModel) => Promise<T>) {
    const state = await models.usable();
    if (state.problem !== null) fail('VALIDATION', `Chưa dùng được AI: ${state.problem}`);
    return run(state.llm).catch(() => fail('MSG-AIE-04', EVALUATION_ERRORS['MSG-AIE-04']));
  }
  const signal = () => AbortSignal.timeout(setting<number>('aie.timeout_seconds') * 1000);

  // BR-AIE-15 chặn ở model.service; F02.1 chỉ là gợi ý, HR chọn dòng mới lưu (BR-AIE-04).
  async function suggestCriteria(jd: JdText) {
    if (!jd.description?.trim() && !jd.requirements?.trim()) fail('VALIDATION', 'Chưa có JD để gợi ý.');
    const groups = setting<string[]>('rec.criteria_groups');
    const reply = await ask((llm) => chatJson(llm, suggestPrompt(jd, groups), suggestionSchema, signal()));
    const seen = new Set<string>();
    const items = reply.criteria.filter((c) => c.name.trim() && !seen.has(c.name.trim().toLowerCase()) && seen.add(c.name.trim().toLowerCase())).slice(0, 10);
    const kinds = items.map((c) => explicitKind(c.kind, c.source));
    const weights = requiredFirst(items.map((c) => c.weight), kinds);
    return items.map((c, i) => ({ name: c.name.trim().slice(0, 100), groupName: groups.includes(c.groupName) ? c.groupName : groups[0], level: c.level.trim().slice(0, 200), kind: kinds[i], weight: weights[i] }));
  }

  // Làm rõ JD Trưởng phòng viết nháp để tiêu chí sinh ra đo được; không viết bài đăng tuyển (ngoài phạm vi, chốt 22/12/2026).
  async function clarify(jd: JdText & { benefits: string | null }) {
    if (!jd.description?.trim() && !jd.requirements?.trim()) fail('VALIDATION', 'Chưa có JD để làm rõ.');
    const reply = await ask((llm) => chatJson(llm, clarifyPrompt(jd), clarifySchema, signal()));
    const parts = { description: dropBiased(reply.description.trim()), requirements: dropBiased(reply.requirements.trim()), benefits: dropBiased(reply.benefits.trim()) };
    const issues = reply.issues.map((i) => i.trim()).filter(Boolean).slice(0, 9);
    // Báo HR câu đã bỏ (lấy câu của bản nháp), trừ khi AI đã tự báo.
    const dropped = [...new Set([jd.description, jd.requirements, jd.benefits].flatMap((t) => biasedSentences(t ?? '')))];
    const removed = dropped.length ? dropped : Object.values(parts).flatMap((p) => p.removed);
    if (removed.length && !issues.some(isBiased)) issues.push(`Đã bỏ khỏi JD: ${removed.map((r) => `"${r}"`).join('; ')} vì không được dùng tuổi, giới tính, ngoại hình, hôn nhân, quê quán để chọn ứng viên.`);
    return { description: parts.description.text, requirements: parts.requirements.text, benefits: parts.benefits.text, issues };
  }

  return { suggestCriteria, clarify };
}

export type JdService = ReturnType<typeof createJdService>;
