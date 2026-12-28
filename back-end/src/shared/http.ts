import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { AppError, fail } from './errors.ts';

export function parse<T extends z.ZodType>(schema: T, data: unknown): z.output<T> {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  fail('VALIDATION', issue.message);
}

export type Query = Record<string, string | undefined>;
// Kiểm chung mọi tham số trên đường dẫn: ký tự NUL và ngày không có thật làm PostgreSQL báo lỗi hệ thống.
export function queryOf(req: Request) {
  const query = req.query as Query;
  for (const value of Object.values(query)) if (typeof value === 'string' && value.includes('\0')) fail('VALIDATION', 'Từ khóa có ký tự không hợp lệ.');
  for (const key of ['from', 'to']) if (query[key]) parse(dateStr, query[key]);
  return query;
}

export function pageOf(query: Query, defaultSize = 20) {
  const page = Math.max(1, Number(query.page) || 1);
  const size = Math.min(200, Number(query.size) || defaultSize);
  return { page, size, limit: size, offset: (page - 1) * size };
}

export const id = z.coerce.number().int().positive();
const isRealDate = (value: string) => {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
};
export const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ.').refine(isRealDate, 'Ngày không hợp lệ.');
export const timeStr = z.string().regex(/^\d{2}:\d{2}$/, 'Giờ không hợp lệ.');
// Nội dung trao đổi khi duyệt đơn: yêu cầu bổ sung, bổ sung thông tin.
export const noteSchema = z.object({ note: z.string().trim().min(1, 'Vui lòng nhập nội dung.').max(1000, 'Nội dung tối đa 1000 ký tự.') });
export const reason = z.string().trim().min(1, 'Vui lòng nhập lý do.').max(500, 'Lý do tối đa 500 ký tự.');
export const optionalId = id.nullish().transform((v) => v ?? null);
export const optionalText = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || null);
export const blankToNull = <T extends z.ZodType>(schema: T) => schema.nullish().or(z.literal('')).transform((v) => v || null);

// Giá trị các trường HR thêm cho loại đơn; form multipart gửi dạng chuỗi JSON.
export const extraFields = z
  .preprocess((v) => {
    if (typeof v !== 'string') return v;
    try {
      return JSON.parse(v);
    } catch {
      return v;
    }
  }, z.record(z.string(), z.unknown(), 'Trường của đơn không hợp lệ.').optional())
  .optional();

export const idParam = (req: Request) => parse(id, req.params.id);

// MVC: controller là nhóm hàm xử lý request của một chủ đề; routes.ts nối URL và quyền vào từng hàm.
export type Handler = (req: Request, res: Response) => Promise<void> | void;
export const controller = <T extends Record<string, Handler>>(handlers: T) => handlers;

export function sendExcel(res: Response, fileName: string, file: Buffer) {
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.send(file);
}

export function notFoundApi(_req: Request, res: Response) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Không tìm thấy API.' } });
}

export function errorHandler(error: Error, _req: Request, res: Response, _next: NextFunction) {
  if (error instanceof AppError) {
    res.status(error.status).json({ error: { code: error.code, message: error.message, details: error.details } });
    return;
  }
  if (error.name === 'MulterError') {
    // Gửi nhiều file hơn giới hạn của route thì multer báo LIMIT_UNEXPECTED_FILE, không phải lỗi dung lượng.
    const code = (error as Error & { code?: string }).code;
    if (code === 'LIMIT_UNEXPECTED_FILE' || code === 'LIMIT_FILE_COUNT') {
      res.status(422).json({ error: { code: 'FILE', message: 'Số file vượt quá giới hạn mỗi lần tải, vui lòng chọn bớt.' } });
      return;
    }
    res.status(422).json({ error: { code: 'FILE', message: 'File vượt quá dung lượng cho phép.' } });
    return;
  }
  console.error(error);
  res.status(500).json({ error: { code: 'SERVER', message: 'Hệ thống gặp lỗi, vui lòng thử lại.' } });
}
