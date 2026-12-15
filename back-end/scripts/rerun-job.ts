// Xếp lại hồ sơ đang mở của một vị trí để server chấm lại: node scripts/rerun-job.ts <jobId> [--failed]
import 'dotenv/config';
import { createContainer } from '../src/container.ts';
import { SYSTEM } from '../src/shared/actor.ts';
import { openDb } from '../src/shared/db.ts';
import { loadSettings } from '../src/shared/settings.ts';

await openDb(process.env.DATABASE_URL!);
await loadSettings();
const container = createContainer();
console.log(await container.modules.aie.services.pipeline.rerunJob(SYSTEM, Number(process.argv[2]), process.argv.includes("--failed")));
process.exit(0);
