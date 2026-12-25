import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ModelError } from '../src/shared/adapters/llm.ts';
import { withRetry } from '../src/shared/retry.ts';
import { modelWaitMs } from '../src/modules/aie/services/model-call.ts';

const failing = (times: number) => {
  const attempts: number[] = [];
  const run = async (attempt: number) => {
    attempts.push(attempt);
    if (attempt < times) throw new Error(`lỗi lần ${attempt}`);
    return 'xong';
  };
  return { attempts, run };
};

test('thử lại đến khi được, chờ giữa hai lần', async () => {
  const { attempts, run } = failing(2);
  const waits: number[] = [];
  const startedAt = Date.now();
  const result = await withRetry(run, { retries: 3, waitMs: (_error, attempt) => { waits.push(attempt); return 30; } });
  assert.equal(result, 'xong');
  assert.deepEqual(attempts, [0, 1, 2]);
  assert.deepEqual(waits, [0, 1]);
  assert.ok(Date.now() - startedAt >= 55);
});

test('hết số lần thử thì ném lỗi cuối cùng và không chờ thêm', async () => {
  const { attempts, run } = failing(9);
  await assert.rejects(withRetry(run, { retries: 1, waitMs: () => 0 }), /lỗi lần 1/);
  assert.deepEqual(attempts, [0, 1]);
});

test('lỗi thử lại cũng không khác thì dừng ngay', async () => {
  const { attempts, run } = failing(9);
  await assert.rejects(withRetry(run, { retries: 5, waitMs: () => 0, canRetry: () => false }), /lỗi lần 0/);
  assert.deepEqual(attempts, [0]);
});

test('thời gian chờ mô hình AI: theo dịch vụ báo, không báo thì tăng dần, có người đang chờ thì không quá 5 giây', () => {
  assert.equal(modelWaitMs(new Error('x'), 0), 1000);
  assert.equal(modelWaitMs(new Error('x'), 2), 4000);
  assert.equal(modelWaitMs(new ModelError('HTTP_429', 'x', 37_000), 0), 37_000);
  assert.equal(modelWaitMs(new ModelError('HTTP_429', 'x', 37_000), 0, 5000), 5000);
});
