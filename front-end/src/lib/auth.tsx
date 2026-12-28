import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import type { Language } from '@i18n';
import { t } from '@i18n';
import { api } from './api';

type Action = 'view' | 'create' | 'update' | 'delete' | 'approve';

export interface Me {
  id: number;
  email: string;
  name: string;
  employeeId: number | null;
  roles: string[];
  mustChangePassword: boolean;
  language: Language;
  perms: Record<string, Record<Action, boolean> & { scope: string | null }>;
  company: { name: string; logoFileId: number | null };
  // Admin chọn ở Cấu hình / Hệ thống: SYSTEM có trang Chấm công; DEVICE nhận dữ liệu từ máy (File Import, API thiết bị).
  attendanceMode: 'SYSTEM' | 'DEVICE';
  // app: hôm nay có gì để chấm trên ứng dụng; alwaysOnline: làm từ xa nên chấm Online mọi ngày; otMakeup: công ty cho OT làm bù đi muộn, về sớm.
  punch: { app: boolean; alwaysOnline: boolean; otMakeup: boolean };
}

interface AuthValue {
  me: Me | null;
  loading: boolean;
  can: (fn: string, action?: Action) => boolean;
  hasRole: (role: string) => boolean;
  // Việc dành cho HR; System Admin toàn quyền nên làm được như HR (giống actsAsHr ở back-end).
  actsAsHr: boolean;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['me'], queryFn: () => api.get<Me | null>('/auth/me') });
  const me = data ?? null;

  useEffect(() => {
    const expired = () => client.setQueryData(['me'], null);
    window.addEventListener('hrm:session-expired', expired);
    return () => window.removeEventListener('hrm:session-expired', expired);
  }, [client]);

  const value: AuthValue = {
    me,
    loading: isLoading,
    can: (fn, action = 'view') => Boolean(me?.perms[fn]?.[action]),
    hasRole: (role) => Boolean(me?.roles.includes(role)),
    actsAsHr: Boolean(me?.roles.some((r) => r === 'HR' || r === 'ADMIN')),
    refresh: () => client.invalidateQueries({ queryKey: ['me'] }),
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error(t('useAuth phải nằm trong AuthProvider'));
  return value;
}
