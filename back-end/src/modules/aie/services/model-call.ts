import { t } from '../../../shared/i18n/index.ts';
import { ModelError } from '../../../shared/adapters/llm.ts';
import { fail } from '../../../shared/errors.ts';
import { withRetry } from '../../../shared/retry.ts';
import { setting } from '../../../shared/settings.ts';
import { EVALUATION_ERRORS, type ScoreMap } from '../models/policy.ts';
import type { ModelService } from './ai-model.service.ts';

// HR đang nhìn màn hình chờ nên không chờ đủ thời gian dịch vụ báo (có khi hơn 30 giây).
const INTERACTIVE_WAIT_MS = 5000;

export const modelTimeout = () => AbortSignal.timeout(setting<number>('aie.timeout_seconds') * 1000);

// Dịch vụ báo phải chờ bao lâu (429, 503) thì theo đó, không báo thì chờ tăng dần 1, 2, 4 giây.
export const modelWaitMs = (error: unknown, attempt: number, maxMs = Infinity) => Math.min((error instanceof ModelError && error.retryAfterMs) || 2 ** attempt * 1000, maxMs);

// Các thao tác AI HR bấm và chờ kết quả (AIE-03, 05): thử lại và giới hạn thời gian theo cấu hình như lượt chấm (AIE mục 4).
export const askModel = <T>(run: (signal: AbortSignal) => Promise<T>): Promise<T> =>
  withRetry(() => run(modelTimeout()), { retries: setting<number>('aie.retries'), waitMs: (error, attempt) => modelWaitMs(error, attempt, INTERACTIVE_WAIT_MS) });

// Bảng quy đổi mức sang điểm hiện hành (AIE mục 4).
export const currentScoreMap = (): ScoreMap => ({
  EXCEEDS: setting('aie.score_exceeds'),
  MEETS: setting('aie.score_meets'),
  PARTIAL: setting('aie.score_partial'),
  NOT_MET: setting('aie.score_not_met'),
  UNKNOWN: setting('aie.score_unknown'),
});

export const modelFailed = (): never => fail('MSG-AIE-04', EVALUATION_ERRORS['MSG-AIE-04']);

export async function usableModels(models: ModelService) {
  const state = await models.usable();
  return state.problem === null ? state : fail('VALIDATION', t('Chưa chạy được AI: {problem}', { problem: t(state.problem) }));
}
