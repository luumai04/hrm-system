import { createNominatimGeocoder } from './shared/adapters/geocoder.ts';
import { createMailer } from './shared/adapters/mailer.ts';
import { createS3Store } from './shared/adapters/object-store.ts';
import { configureObjectStore } from './shared/files.ts';
import { createEventBus } from './shared/events.ts';
import { createNotifier } from './shared/notifier.ts';
import { createAgtModule } from './modules/agt/index.ts';
import { createAieModule } from './modules/aie/index.ts';
import { createAttModule, type AbsencePort, type LocationPort } from './modules/att/index.ts';
import { createCoreModule, directory, type AttendancePort, type InterviewPort, type LeavePort, type PunchProfilePort } from './modules/core/index.ts';
import { createHomeModule } from './modules/home/index.ts';
import { createLvoModule } from './modules/lvo/index.ts';
import { createRecModule, type AvailabilityPort, type InterviewQuestionPort, type JdAssistPort } from './modules/rec/index.ts';

// Composition Root: nơi duy nhất biết module nào nối với module nào.
// Phụ thuộc đi một chiều core ← att ← lvo, core ← rec ← aie; home và agt đọc từ tất cả.
// Chiều ngược lại đi qua port (nối ở đây) và event.
// Loại file lưu lên S3 khi .env có S3_BUCKET (quyết định của chủ dự án): CV ứng viên, file scan hợp đồng, ảnh chấm công.
export const S3_FILE_TYPES = ['cv', 'contract', 'att-punch', 'company-document'];

export function createContainer() {
  configureObjectStore(createS3Store(process.env), S3_FILE_TYPES);
  const events = createEventBus();
  const notifier = createNotifier({ mailer: createMailer(process.env), directory });

  // Port được cấp trước, cài đặt thật gán vào sau khi module tầng trên đã dựng xong.
  const attendance = {} as AttendancePort;
  const punching = {} as PunchProfilePort;
  const leave = {} as LeavePort;
  const interviews = {} as InterviewPort;
  const absence = {} as AbsencePort;
  const location = {} as LocationPort;
  const availability = {} as AvailabilityPort;
  const questions = {} as InterviewQuestionPort;
  const jdAssist = {} as JdAssistPort;

  const core = createCoreModule({ attendance, punching, leave, interviews, events, notifier });
  const att = createAttModule({ core: core.api, absence, location, events, notifier });
  const lvo = createLvoModule({ core: core.api, att: att.api, events, notifier, geocoder: createNominatimGeocoder() });

  const rec = createRecModule({ core: core.api, events, notifier, availability, questions, jdAssist });
  const aie = createAieModule({ rec: rec.api, events, notifier });
  const home = createHomeModule({ core: core.api, att: att.api, lvo: lvo.api, rec: rec.api, notifier });
  // AGT: mỗi module cung cấp tool của mình (mục 9 tài liệu module), trợ lý dùng chung mô hình với AIE.
  const agt = createAgtModule({ core: core.api, usableModels: aie.api.usableModels, tools: [...core.tools, ...att.tools, ...lvo.tools, ...rec.tools, ...aie.tools] });

  Object.assign(attendance, att.attendance);
  Object.assign(punching, att.punching);
  Object.assign(absence, lvo.absence);
  Object.assign(leave, lvo.leave);
  Object.assign(interviews, rec.interviewPort);
  Object.assign(location, lvo.location);
  Object.assign(availability, lvo.availability);
  Object.assign(questions, aie.questions);
  Object.assign(jdAssist, aie.jdAssist);

  return {
    events,
    notifier,
    modules: { core, att, lvo, rec, aie, home, agt },
    jobs: [{ name: 'shared.outbox', run: notifier.retryEmails, everyMinutes: 5 }, ...core.jobs, ...att.jobs, ...lvo.jobs, ...rec.jobs, ...aie.jobs, ...home.jobs, ...agt.jobs],
    seed: async () => {
      await core.seed();
      await att.seed();
      await lvo.seed();
      await aie.seed();
    },
  };
}

export type Container = ReturnType<typeof createContainer>;
