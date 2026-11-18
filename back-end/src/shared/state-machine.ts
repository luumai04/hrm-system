import { fail } from './errors.ts';

export type Transitions<S extends string, A extends string> = Record<A, { from: readonly S[]; to: S }>;

// Dựng trực tiếp từ các "Bảng chuyển trạng thái" trong spec.
export function createStateMachine<S extends string, A extends string>(
  subject: string,
  transitions: Transitions<S, A>,
  labels: Partial<Record<S, string>> = {},
) {
  const can = (status: S, action: A) => transitions[action].from.includes(status);
  return {
    can,
    next(status: S, action: A): S {
      if (!can(status, action)) {
        fail('INVALID_STATE', `${subject} đang ở trạng thái "${labels[status] ?? status}", không thể thực hiện thao tác này.`);
      }
      return transitions[action].to;
    },
  };
}
