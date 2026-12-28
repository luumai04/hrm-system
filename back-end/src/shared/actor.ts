import type { Language } from './i18n/index.ts';

export type Scope = 'SELF' | 'TEAM' | 'DEPT' | 'ALL';
export type Action = 'view' | 'create' | 'update' | 'delete' | 'approve';
export type Permission = Record<Action, boolean> & { scope: Scope | null };

export interface Actor {
  id: number | null;
  name: string;
  ip: string | null;
  email: string;
  employeeId: number | null;
  departmentId: number | null;
  mustChangePassword: boolean;
  language: Language;
  roles: string[];
  perms: Record<string, Permission>;
}

// Người thực hiện của các việc tự động.
export const SYSTEM: Actor = {
  id: null,
  name: 'Hệ thống',
  ip: null,
  email: '',
  employeeId: null,
  departmentId: null,
  mustChangePassword: false,
  language: 'vi',
  roles: [],
  perms: {},
};
