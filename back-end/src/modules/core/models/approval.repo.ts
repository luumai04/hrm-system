import { and, asc, eq } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import { approvalActions, approvalPolicies, type ApprovalAction, type ApprovalStep, type ApprovalType } from './schema.ts';

export const listPolicies = () => db().select().from(approvalPolicies);
export const findPolicy = (type: ApprovalType) => first(db().select().from(approvalPolicies).where(eq(approvalPolicies.requestType, type)));
export const savePolicy = (type: ApprovalType, steps: ApprovalStep[]) =>
  db().insert(approvalPolicies).values({ requestType: type, steps }).onConflictDoUpdate({ target: approvalPolicies.requestType, set: { steps } });

export const actionsOf = (type: ApprovalType, requestId: number) =>
  db().select().from(approvalActions).where(and(eq(approvalActions.requestType, type), eq(approvalActions.requestId, requestId))).orderBy(asc(approvalActions.id));

export const addAction = (values: { requestType: ApprovalType; requestId: number; level: number; action: ApprovalAction; actorEmployeeId: number | null; actorName: string; note: string | null }) =>
  db().insert(approvalActions).values({ ...values, at: nowStr() });
