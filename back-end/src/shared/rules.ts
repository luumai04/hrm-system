import { fail } from './errors.ts';

export interface Violation {
  code: string;
  message: string;
}

export type Rule<C> = (ctx: C) => Violation | null | undefined | Promise<Violation | null | undefined>;

// Chain of Responsibility cho các chuỗi điều kiện có thứ tự trong spec: dừng ở vi phạm đầu tiên.
export async function firstViolation<C>(rules: Rule<C>[], ctx: C) {
  for (const rule of rules) {
    const violation = await rule(ctx);
    if (violation) return violation;
  }
  return null;
}

export async function assertRules<C>(rules: Rule<C>[], ctx: C) {
  const violation = await firstViolation(rules, ctx);
  if (violation) fail(violation.code, violation.message);
}
