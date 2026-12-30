import { useSyncExternalStore } from 'react';

// Tên đang xem ở trang chi tiết (nhân viên, ứng viên, loại đơn): PageHeader đặt, top bar hiện ở cấp cuối đường dẫn.
let current: string | null = null;
const listeners = new Set<() => void>();

export function setCrumb(name: string | null) {
  current = name;
  listeners.forEach((notify) => notify());
}

export const useCrumb = () =>
  useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => current,
  );
