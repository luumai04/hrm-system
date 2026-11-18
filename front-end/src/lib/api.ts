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
  const response = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: body === undefined || isForm ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });
  if (response.status === 401 && !path.startsWith('/auth')) window.dispatchEvent(new Event('hrm:session-expired'));
  const data = response.headers.get('content-type')?.includes('json') ? await response.json() : null;
  if (!response.ok) {
    const error = data?.error ?? {};
    throw new ApiError(error.code ?? 'SERVER', error.message ?? 'Không kết nối được máy chủ, vui lòng thử lại.', response.status, error.details);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string, params?: Params) => request<T>('GET', withQuery(path, params)),
  post: <T>(path: string, body: unknown = {}) => request<T>('POST', path, body),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, body),
  delete: <T>(path: string) => request<T>('DELETE', path),
};

export const fileUrl = (id: number) => `/api/files/${id}`;
