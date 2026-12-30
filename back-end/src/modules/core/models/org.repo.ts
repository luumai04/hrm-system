import { and, asc, count, eq, isNull, ne, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db, first } from '../../../shared/db.ts';
import { company, departments, employees, positions, type ActiveStatus } from './schema.ts';

export interface CompanyInput {
  name: string;
  taxCode: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
}

export const getCompany = async () => (await first(db().select().from(company).where(eq(company.id, 1))))!;
export const ensureCompany = () => db().insert(company).values({ id: 1, name: 'Công ty của bạn' }).onConflictDoNothing();
export const updateCompany = (data: CompanyInput) => db().update(company).set(data).where(eq(company.id, 1));
export const setCompanyLogo = (logoFileId: number) => db().update(company).set({ logoFileId }).where(eq(company.id, 1));

const head = alias(employees, 'head');
const parent = alias(departments, 'parent');
const staffCount = sql<number>`(SELECT count(*)::int FROM ${employees} e WHERE e.department_id = ${departments.id} AND e.status <> 'RESIGNED')`;

const departmentView = () =>
  db()
    .select({
      id: departments.id,
      code: departments.code,
      name: departments.name,
      parentId: departments.parentId,
      headEmployeeId: departments.headEmployeeId,
      description: departments.description,
      status: departments.status,
      headName: head.fullName,
      headAvatarFileId: head.avatarFileId,
      parentName: parent.name,
      employeeCount: staffCount,
    })
    .from(departments)
    .leftJoin(head, eq(head.id, departments.headEmployeeId))
    .leftJoin(parent, eq(parent.id, departments.parentId));

export const listDepartments = (status?: ActiveStatus) =>
  departmentView().where(status ? eq(departments.status, status) : undefined).orderBy(asc(departments.name));
export const findDepartment = (id: number) => first(db().select().from(departments).where(eq(departments.id, id)));
export const findDepartmentView = (id: number) => first(departmentView().where(eq(departments.id, id)));
export const departmentChildren = async (id: number) =>
  (await db().select({ id: departments.id }).from(departments).where(eq(departments.parentId, id))).map((d) => d.id);
export const departmentCodeTaken = async (code: string) => Boolean(await first(db().select({ id: departments.id }).from(departments).where(eq(departments.code, code))));
export const departmentNameTaken = async (name: string, parentId: number | null, exceptId?: number) =>
  Boolean(
    await first(
      db()
        .select({ id: departments.id })
        .from(departments)
        .where(
          and(
            sql`lower(${departments.name}) = lower(${name})`,
            parentId ? eq(departments.parentId, parentId) : isNull(departments.parentId),
            exceptId ? ne(departments.id, exceptId) : undefined,
          ),
        ),
    ),
  );

export interface DepartmentInput {
  name: string;
  parentId: number | null;
  headEmployeeId: number | null;
  description: string | null;
}

export async function insertDepartment(data: DepartmentInput & { code: string }) {
  const { headEmployeeId: _head, ...values } = data;
  const [row] = await db().insert(departments).values(values).returning({ id: departments.id });
  return row.id;
}
export const updateDepartment = (id: number, data: DepartmentInput) => db().update(departments).set(data).where(eq(departments.id, id));
export const deleteDepartment = (id: number) => db().delete(departments).where(eq(departments.id, id));
export const setDepartmentStatus = (id: number, status: ActiveStatus) => db().update(departments).set({ status }).where(eq(departments.id, id));
export const countActiveStaff = async (departmentId: number) =>
  (await db().select({ n: count() }).from(employees).where(and(eq(employees.departmentId, departmentId), ne(employees.status, 'RESIGNED'))))[0].n;
export const countActiveChildren = async (departmentId: number) =>
  (await db().select({ n: count() }).from(departments).where(and(eq(departments.parentId, departmentId), eq(departments.status, 'ACTIVE'))))[0].n;
export const departmentsHeadedBy = (employeeId: number) => db().select({ id: departments.id }).from(departments).where(eq(departments.headEmployeeId, employeeId));
export const replaceHead = (oldEmployeeId: number, newEmployeeId: number) =>
  db().update(departments).set({ headEmployeeId: newEmployeeId }).where(eq(departments.headEmployeeId, oldEmployeeId));

export const listPositions = (status?: ActiveStatus) =>
  db()
    .select({
      id: positions.id,
      name: positions.name,
      description: positions.description,
      status: positions.status,
      employeeCount: sql<number>`(SELECT count(*)::int FROM ${employees} e WHERE e.position_id = "positions"."id" AND e.status <> 'RESIGNED')`,
    })
    .from(positions)
    .where(status ? eq(positions.status, status) : undefined)
    .orderBy(asc(positions.name));
export const findPosition = (id: number) => first(db().select().from(positions).where(eq(positions.id, id)));
export const positionNameTaken = async (name: string, exceptId?: number) =>
  Boolean(await first(db().select({ id: positions.id }).from(positions).where(and(sql`lower(${positions.name}) = lower(${name})`, exceptId ? ne(positions.id, exceptId) : undefined))));
export async function insertPosition(data: { name: string; description: string | null }) {
  const [row] = await db().insert(positions).values(data).returning({ id: positions.id });
  return row.id;
}
export const updatePosition = (id: number, data: { name: string; description: string | null }) => db().update(positions).set(data).where(eq(positions.id, id));
export const deletePosition = (id: number) => db().delete(positions).where(eq(positions.id, id));
export const setPositionStatus = (id: number, status: ActiveStatus) => db().update(positions).set({ status }).where(eq(positions.id, id));
export const countPositionStaff = async (positionId: number) =>
  (await db().select({ n: count() }).from(employees).where(and(eq(employees.positionId, positionId), ne(employees.status, 'RESIGNED'))))[0].n;
