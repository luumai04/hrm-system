import 'dotenv/config';
import { createApp } from './app.ts';
import { createContainer } from './container.ts';
import { openDb } from './shared/db.ts';
import { startScheduler } from './shared/scheduler.ts';
import { loadSettings } from './shared/settings.ts';

const port = Number(process.env.PORT) || 3000;

await openDb(process.env.DATABASE_URL || 'pglite://data/pglite');
await loadSettings();

const container = createContainer();
await container.seed();
await startScheduler(container.jobs);
await container.modules.aie.startWorker();

createApp(container).listen(port, () => {
  console.log(`HRM chạy tại http://localhost:${port}`);
});
