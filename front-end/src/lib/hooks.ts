import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { api, ApiError } from './api';

type Params = Parameters<typeof api.get>[1];

export function useFetch<T>(path: string | null, params?: Params) {
  return useQuery({
    queryKey: [path, params],
    queryFn: () => api.get<T>(path!, params),
    enabled: path !== null,
  });
}

// Tải lại đều đặn trong lúc việc nền đang chạy, ví dụ AI đang chấm CV.
export function useRefreshWhile(active: boolean, refetch: () => unknown, intervalMs = 5000) {
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(refetch, intervalMs);
    return () => clearInterval(timer);
  }, [active, refetch, intervalMs]);
}

interface ActionOptions {
  // Tiền tố đường dẫn cần tải lại sau khi thành công, ví dụ '/employees'.
  refresh?: string | string[];
  // Tải lại cả khi thất bại: màn đang vẽ theo cấu hình cũ thì lần thử sau mới đúng.
  refreshOnError?: boolean;
  success?: string;
  onDone?: (data: never) => void;
  onError?: (error: ApiError) => boolean | void;
}

// Mọi thao tác ghi đi qua đây: báo lỗi nghiệp vụ, tải lại dữ liệu liên quan, báo thành công.
export function useAction<I = void, O = unknown>(run: (input: I) => Promise<O>, { refresh, refreshOnError, success, onDone, onError }: ActionOptions = {}) {
  const client = useQueryClient();
  const reload = () => {
    for (const prefix of [refresh ?? []].flat()) {
      client.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith(prefix) });
    }
  };
  return useMutation({
    mutationFn: run,
    onSuccess: (data) => {
      reload();
      if (success) toast.success(success);
      onDone?.(data as never);
    },
    onError: (error: ApiError) => {
      if (refreshOnError) reload();
      if (!onError?.(error)) toast.error(error.message);
    },
  });
}

export const useOptions = <T extends { id: number; name: string }>(path: string, params?: Params) => {
  const { data } = useFetch<T[]>(path, params);
  return (data ?? []).map((row) => ({ value: String(row.id), label: row.name }));
};

export interface EmployeePick {
  id: number;
  code: string;
  fullName: string;
  departmentName: string;
}

export const useEmployeeOptions = (status?: string) => {
  const { data } = useFetch<EmployeePick[]>('/employees/pick', { status });
  return (data ?? []).map((e) => ({ value: String(e.id), label: `${e.fullName} (${e.code})` }));
};

// Hộp thoại tạo đơn của trang OT, Onsite: màn Đơn từ mở sẵn kèm loại đơn đã chọn bằng `?tao=<id>`.
export function useCreateDialog() {
  const [params, setParams] = useSearchParams();
  const asked = params.get('tao');
  // `?tao=moi` chỉ mở hộp thoại; số là loại đơn đã chọn sẵn.
  const preset = asked && /^\d+$/.test(asked) ? asked : undefined;
  const [open, setOpen] = useState(Boolean(asked));
  const change = (next: boolean) => {
    setOpen(next);
    if (!next && asked) setParams((current) => { const rest = new URLSearchParams(current); rest.delete('tao'); return rest; }, { replace: true });
  };
  return [open, change, preset] as const;
}
