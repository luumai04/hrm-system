import { fail } from '../../../shared/errors.ts';
import { setting } from '../../../shared/settings.ts';
import { EVALUATION_ERRORS, type ScoreMap } from '../models/policy.ts';
import type { ModelService } from './ai-model.service.ts';

// Các thao tác AI HR bấm và chờ kết quả (AIE-03, 05): thử lại và giới hạn thời gian theo cấu hình như lượt chấm (AIE mục 4).
export async function askModel<T>(run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const retries = setting<number>('aie.retries');
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await run(AbortSignal.timeout(setting<number>('aie.timeout_seconds') * 1000));
    } catch (error) {
      if (attempt >= retries) throw error;
    }
  }
}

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
  return state.problem === null ? state : fail('VALIDATION', `Chưa chạy được AI: ${state.problem}`);
}
