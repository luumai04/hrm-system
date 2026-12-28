// Gọi API của server đang chạy bằng phiên đăng nhập của từng người, dùng cho các script luồng Tester (scripts/tester-*.ts).
export const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
export const PASSWORD = 'Demo@123';

export class ApiError extends Error {
  status: number;
  body: { code?: string; message?: string; details?: unknown };
  constructor(status: number, body: { code?: string; message?: string; details?: unknown }) {
    super(`${status} ${body.code ?? ''} ${body.message ?? ''}`);
    this.status = status;
    this.body = body;
  }
}

export async function signIn(email: string) {
  const res = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }) });
  if (!res.ok) throw new ApiError(res.status, (await res.json().catch(() => ({}))).error ?? {});
  const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  async function call<T = any>(method: string, path: string, body?: unknown): Promise<T> {
    const r = await fetch(`${BASE}/api${path}`, { method, headers: { cookie, ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new ApiError(r.status, data.error ?? data);
    return data as T;
  }
  return { get: <T = any>(p: string) => call<T>('GET', p), post: <T = any>(p: string, b: unknown = {}) => call<T>('POST', p, b), put: <T = any>(p: string, b: unknown) => call<T>('PUT', p, b) };
}

export const log = (text: string) => console.log(`[${new Date().toLocaleTimeString('vi-VN')}] ${text}`);
