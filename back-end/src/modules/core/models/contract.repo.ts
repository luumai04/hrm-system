import { and, asc, eq, getTableColumns, gt, gte, isNull, ne, or, type SQL } from 'drizzle-orm';
import { nowStr } from '../../../shared/clock.ts';
import { db, first } from '../../../shared/db.ts';
import { contracts, departments, employees } from './schema.ts';

type NewContract = Omit<typeof contracts.$inferInsert, 'id' | 'createdAt'>;

export const listContracts = (scope: SQL | undefined, employeeId?: number) =>
  db()
    .select({
      ...getTableColumns(contracts),
      employeeCode: employees.code,
      fullName: employees.fullName,
      departmentName: departments.name,
      resignDate: employees.resignDate,
    })
    .from(contracts)
    .innerJoin(employees, eq(employees.id, contracts.employeeId))
    .innerJoin(departments, eq(departments.id, employees.departmentId))
    .where(and(scope, employeeId ? eq(contracts.employeeId, employeeId) : undefined))
    .orderBy(asc(contracts.startDate));

export const findContract = (id: number) => first(db().select().from(contracts).where(eq(contracts.id, id)));
// Người có hợp đồng chưa chấm dứt và chưa hết hạn tại ngày đó (kể cả hợp đồng sắp có hiệu lực).
export const employeeIdsWithLiveContract = async (date: string) =>
  (
    await db()
      .selectDistinct({ id: contracts.employeeId })
      .from(contracts)
      .where(and(or(isNull(contracts.terminatedDate), gt(contracts.terminatedDate, date)), or(isNull(contracts.endDate), gte(contracts.endDate, date))))
  ).map((r) => r.id);
export const contractsOf = (employeeId: number) => db().select().from(contracts).where(eq(contracts.employeeId, employeeId));

export const findByNumber = (number: string, exceptId?: number) =>
  first(db().select({ id: contracts.id }).from(contracts).where(and(eq(contracts.number, number), exceptId ? ne(contracts.id, exceptId) : undefined)));

export async function insertContract(values: NewContract) {
  const [row] = await db().insert(contracts).values({ ...values, createdAt: nowStr() }).returning();
  return row;
}

export const updateContract = (id: number, data: Partial<NewContract>) => db().update(contracts).set(data).where(eq(contracts.id, id));
export const deleteContract = (id: number) => db().delete(contracts).where(eq(contracts.id, id));
