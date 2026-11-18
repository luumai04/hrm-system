import { and, eq } from 'drizzle-orm';
import { nowStr, today } from './clock.ts';
import { db, first } from './db.ts';
import { jobRuns } from './schema.ts';

export interface Job {
  name: string;
  run: () => Promise<void>;
  // Có everyMinutes thì chạy lặp; không có thì chạy mỗi ngày một lần.
  everyMinutes?: number;
}

async function safely(job: Job) {
  try {
    await job.run();
  } catch (error) {
    console.error(`Việc định kỳ ${job.name} lỗi:`, error);
  }
}

// Đánh dấu một việc đã làm; trả về false nếu đã có ai làm trước, để nhắc nhở không gửi lặp.
export async function claimOnce(name: string, runKey: string) {
  const rows = await db().insert(jobRuns).values({ name, runKey, at: nowStr() }).onConflictDoNothing().returning();
  return rows.length > 0;
}

// Việc hằng ngày tự chạy bù khi server khởi động lại sau 00:00.
export async function runDailyJobs(jobs: Job[]) {
  const runKey = today();
  for (const job of jobs.filter((j) => !j.everyMinutes)) {
    const done = await first(db().select().from(jobRuns).where(and(eq(jobRuns.name, job.name), eq(jobRuns.runKey, runKey))));
    if (done) continue;
    await safely(job);
    await db().insert(jobRuns).values({ name: job.name, runKey, at: nowStr() }).onConflictDoNothing();
  }
}

export async function startScheduler(jobs: Job[]) {
  let tick = 0;
  await runDailyJobs(jobs);
  return setInterval(async () => {
    tick += 1;
    await runDailyJobs(jobs);
    for (const job of jobs) {
      if (job.everyMinutes && tick % job.everyMinutes === 0) await safely(job);
    }
  }, 60_000);
}
