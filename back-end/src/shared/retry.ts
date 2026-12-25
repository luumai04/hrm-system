import { setTimeout as sleep } from 'node:timers/promises';

interface RetryOptions {
  // Số lần thử thêm sau lần đầu.
  retries: number;
  // Chờ bao lâu trước lần thử kế tiếp; attempt tính từ 0.
  waitMs: (error: unknown, attempt: number) => number;
  canRetry?: (error: unknown) => boolean;
}

// Decorator cho lời gọi dịch vụ ngoài hay lỗi tạm thời: nơi gọi chỉ viết một lần thử.
export async function withRetry<T>(run: (attempt: number) => Promise<T>, { retries, waitMs, canRetry = () => true }: RetryOptions): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await run(attempt);
    } catch (error) {
      if (attempt >= retries || !canRetry(error)) throw error;
      await sleep(waitMs(error, attempt));
    }
  }
}
