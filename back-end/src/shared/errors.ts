import { t } from './i18n/index.ts';

export class AppError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: string, message: string, status = 422, details?: unknown) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export function fail(code: string, message: string, status = 422, details?: unknown): never {
  throw new AppError(code, message, status, details);
}

export const notFound = (what = 'Dữ liệu'): never => fail('NOT_FOUND', t('{what} không tồn tại.', { what: t(what) }), 404);
export const forbidden = (message = 'Bạn không có quyền thực hiện thao tác này.'): never => fail('FORBIDDEN', message, 403);
