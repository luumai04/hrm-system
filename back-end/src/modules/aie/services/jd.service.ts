import { t } from '../../../shared/i18n/index.ts';
import { chatJson } from '../../../shared/adapters/llm.ts';
import { fail } from '../../../shared/errors.ts';
import { setting } from '../../../shared/settings.ts';
import { biasedSentences, capWeights, composeLevel, dropBiased, explicitKind, isBiased, jdLines, proposedNumbers, requiredFirst, rigidReasons, uncoveredLines } from '../models/policy.ts';
import type { ModelService, UsableModel } from './ai-model.service.ts';
import { askModel, modelFailed } from './model-call.ts';
import { clarifyPrompt, clarifySchema, revisePrompt, revisionSchema, suggestionSchema, suggestPrompt, supplementPrompt, type JdText } from './prompts.ts';

const SUGGESTION_MAX = 15;

// JD của vị trí hoặc của nhu cầu tuyển dụng: AI chỉ gợi ý, người dùng chọn rồi mới lưu (BR-AIE-04).
export function createJdService({ models }: { models: ModelService }) {
  async function ask<T>(run: (llm: UsableModel, signal: AbortSignal) => Promise<T>) {
    const state = await models.usable();
    if (state.problem !== null) fail('VALIDATION', t('Chưa dùng được AI: {problem}', { problem: t(state.problem) }));
    return askModel((signal) => run(state.llm, signal)).catch(modelFailed);
  }

  // BR-AIE-15 chặn ở model.service; F02.1 chỉ là gợi ý, HR chọn dòng mới lưu (BR-AIE-04).
  async function suggestCriteria(jd: JdText) {
    if (!jd.description?.trim() && !jd.requirements?.trim()) fail('VALIDATION', 'Chưa có JD để gợi ý.');
    const groups = setting<string[]>('rec.criteria_groups');
    const lines = jdLines(jd.description, jd.requirements);
    const { criteria } = await ask((llm, signal) => chatJson(llm, suggestPrompt(jd.title, lines, groups), suggestionSchema, signal));
    const missing = uncoveredLines(lines, criteria.map((c) => c.sources));
    const extra = missing.length && criteria.length < SUGGESTION_MAX ? (await ask((llm, signal) => chatJson(llm, supplementPrompt(jd.title, lines, missing, criteria, groups), suggestionSchema, signal))).criteria : [];
    const seen = new Set<string>();
    const items = [...criteria, ...extra].filter((c) => c.name.trim() && !seen.has(c.name.trim().toLowerCase()) && seen.add(c.name.trim().toLowerCase())).slice(0, SUGGESTION_MAX);
    if (!items.length) return modelFailed();
    const source = `${jd.title}\n${jd.description ?? ''}\n${jd.requirements ?? ''}`;
    const rigid = items.flatMap((c, i) => {
      const reasons = rigidReasons(c, source);
      return reasons.length ? [{ ...c, number: i + 1, reasons }] : [];
    });
    if (rigid.length) {
      const revised = await ask((llm, signal) => chatJson(llm, revisePrompt(jd.title, rigid), revisionSchema, signal));
      for (const r of revised.criteria) if (r.meets.trim() && rigid.some((c) => c.number === r.number)) Object.assign(items[r.number - 1], { meets: r.meets, exceeds: r.exceeds, partial: r.partial });
    }
    const textOf = new Map(lines.map((l) => [l.number, l.text]));
    const kinds = items.map((c) => (c.sources.some((n) => explicitKind(c.kind, textOf.get(n) ?? '') === 'REQUIRED') ? 'REQUIRED' as const : 'PREFERRED' as const));
    const weights = requiredFirst(capWeights(items.map((c) => c.weight)), kinds);
    // Phải còn tiêu chí chấm được từ CV (criteriaProblem), nên AI đánh hết là Chỉ PV thì bỏ cờ.
    const allInterview = items.every((c) => c.interviewOnly);
    return items.map((c, i) => {
      const level = composeLevel(c);
      return { name: c.name.trim().slice(0, 100), groupName: groups.includes(c.groupName) ? c.groupName : groups[0], level, kind: kinds[i], weight: weights[i], interviewOnly: c.interviewOnly && !allInterview, proposed: proposedNumbers(level, source) };
    });
  }

  // Làm rõ JD Trưởng phòng viết nháp để tiêu chí sinh ra đo được; không viết bài đăng tuyển (ngoài phạm vi, chốt 22/12/2026).
  async function clarify(jd: JdText & { benefits: string | null }) {
    if (!jd.description?.trim() && !jd.requirements?.trim()) fail('VALIDATION', 'Chưa có JD để làm rõ.');
    const reply = await ask((llm, signal) => chatJson(llm, clarifyPrompt(jd), clarifySchema, signal));
    const parts = { description: dropBiased(reply.description.trim()), requirements: dropBiased(reply.requirements.trim()), benefits: dropBiased(reply.benefits.trim()) };
    const issues = reply.issues.map((i) => i.trim()).filter(Boolean).slice(0, 9);
    // Báo HR câu đã bỏ (lấy câu của bản nháp), trừ khi AI đã tự báo.
    const dropped = [...new Set([jd.description, jd.requirements, jd.benefits].flatMap((item) => biasedSentences(item ?? '')))];
    const removed = dropped.length ? dropped : Object.values(parts).flatMap((p) => p.removed);
    if (removed.length && !issues.some(isBiased)) issues.push(t('Đã bỏ khỏi JD: {removed} vì không được dùng tuổi, giới tính, ngoại hình, hôn nhân, quê quán để chọn ứng viên.', { removed: removed.map((r) => `"${r}"`).join('; ') }));
    return { description: parts.description.text, requirements: parts.requirements.text, benefits: parts.benefits.text, issues };
  }

  return { suggestCriteria, clarify };
}

export type JdService = ReturnType<typeof createJdService>;
