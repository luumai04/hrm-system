import { language, t } from '@i18n';
import { sendForm } from './upload';

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: { candidateId?: number };

  constructor(code: string, message: string, status: number, details?: ApiError['details']) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

type Params = Record<string, string | number | boolean | null | undefined>;

export function withQuery(path: string, params?: Params) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  }
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const isForm = body instanceof FormData;
  // Trang chưa đăng nhập: máy chủ báo lỗi theo ngôn ngữ của trang; đã đăng nhập thì theo tài khoản.
  const headers: Record<string, string> = { 'X-Language': language() };
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  const response = isForm
    ? await sendForm(method, `/api${path}`, headers, body)
    : await fetch(`/api${path}`, { method, credentials: 'same-origin', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (response.status === 401 && !path.startsWith('/auth')) window.dispatchEvent(new Event('hrm:session-expired'));
  const data = response.headers.get('content-type')?.includes('json') ? await response.json() : null;
  if (!response.ok) {
    const error = data?.error ?? {};
    throw new ApiError(error.code ?? 'SERVER', error.message ?? t('Không kết nối được máy chủ, vui lòng thử lại.'), response.status, error.details);
  }
  return data as T;
}

// Gửi dữ liệu lên rồi tải file trả về (vd. xuất Excel bảng pivot đang xem).
async function download(path: string, body: unknown, fileName: string) {
  const response = await fetch(`/api${path}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!response.ok) {
    const error = (await response.json().catch(() => null))?.error ?? {};
    throw new ApiError(error.code ?? 'SERVER', error.message ?? t('Không xuất được tệp, vui lòng thử lại.'), response.status);
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export const api = {
  download,
  get: <T>(path: string, params?: Params) => request<T>('GET', withQuery(path, params)),
  post: <T>(path: string, body: unknown = {}) => request<T>('POST', path, body),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, body),
  delete: <T>(path: string) => request<T>('DELETE', path),
};

export const fileUrl = (id: number) => `/api/files/${id}`;
