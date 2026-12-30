// Sự kiện nghiệp vụ giữa các module.
export interface DomainEvents {
  // from: thay đổi có hiệu lực từ ngày này, sớm hơn kỳ công hiện tại thì tính lại công từ đó.
  'employee.changed': { employeeId: number; from?: string };
  // Tiếp nhận lại người đã nghỉ việc: thâm niên và phép tính lại từ ngày vào làm mới.
  'employee.rehired': { employeeId: number };
  'employee.anonymized': { employeeId: number };
  // Nghỉ việc đã có hiệu lực: date là ngày nghỉ cuối cùng; module khác dọn các đơn của người đó.
  'employee.resigned': { employeeId: number; date: string };
  'calendar.changed': { dates: string[] };
  'schedule.changed': { employeeId: number; dates: string[] };
  'leave.changed': { employeeId: number; dates: string[] };
  'onsite.changed': { employeeIds: number[]; dates: string[] };
  'punch.gps': { employeeId: number; at: string; lat: number; lng: number; evidenceId: number };
  'rec.cv.added': { applicationId: number; confirming: boolean };
  'rec.application.confirmed': { applicationId: number };
  'rec.criteria.changed': { jobId: number };
  'rec.application.anonymized': { applicationId: number };
  'rec.scorecard.changed': { applicationId: number };
}

type Handler<K extends keyof DomainEvents> = (payload: DomainEvents[K]) => Promise<void>;

export interface EventBus {
  on<K extends keyof DomainEvents>(name: K, handler: Handler<K>): void;
  emit<K extends keyof DomainEvents>(name: K, payload: DomainEvents[K]): Promise<void>;
}

// Observer trong process. Handler chạy tuần tự trong cùng transaction với bên phát,
// nên một handler lỗi sẽ rollback cả thao tác và dữ liệu giữa các module luôn khớp nhau.
export function createEventBus(): EventBus {
  const handlers = new Map<string, Handler<never>[]>();
  return {
    on(name, handler) {
      handlers.set(name, [...(handlers.get(name) ?? []), handler as Handler<never>]);
    },
    async emit(name, payload) {
      for (const handler of handlers.get(name) ?? []) await handler(payload as never);
    },
  };
}
