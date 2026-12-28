import { t } from '../../../shared/i18n/index.ts';
import type { Actor } from '../../../shared/actor.ts';
import { addDays, diffDays, lastDayOfMonth, today } from '../../../shared/clock.ts';
import { fail } from '../../../shared/errors.ts';
import * as repo from '../models/employee.repo.ts';
import { countBy, expiringContracts, headcountOf, tenureBand, TENURE_BANDS, turnoverRate, type StaffRow } from '../models/workforce.ts';
import type { ContractService } from './contract.service.ts';

export type WorkforceReportService = ReturnType<typeof createWorkforceReportService>;

const WORK_TYPES = { FULL_TIME: 'Toàn thời gian', PART_TIME: 'Bán thời gian' } as const;
const EMPLOYEE_TYPES = { PROBATION: 'Thử việc', OFFICIAL: 'Chính thức' } as const;
const MAX_MONTHS = 12;

type Move = Awaited<ReturnType<typeof repo.departmentMovesSince>>[number];

// Một dòng dữ liệu chi tiết cho pivot và biểu đồ: một người ở một phòng ban trong một tháng, mỗi cột số là 0 hoặc 1.
// Người đổi phòng trong tháng có hai dòng (phòng cũ có đầu kỳ, chuyển đi; phòng mới có chuyển đến, cuối kỳ) nên cộng theo phòng vẫn khớp.
export interface WorkforceFact {
  month: string;
  department: string;
  employee: string;
  workType: string;
  employeeType: string;
  tenure: string;
  start: number;
  end: number;
  joined: number;
  left: number;
  moveIn: number;
  moveOut: number;
}

// Các tháng dương lịch cắt theo khoảng [from, to].
function monthsOf(from: string, to: string) {
  const months: { from: string; to: string }[] = [];
  for (let start = from; start <= to; ) {
    const [y, m] = [Number(start.slice(0, 4)), Number(start.slice(5, 7))];
    const monthEnd = `${start.slice(0, 7)}-${String(lastDayOfMonth(y, m)).padStart(2, '0')}`;
    months.push({ from: start, to: monthEnd < to ? monthEnd : to });
    start = addDays(monthEnd, 1);
  }
  return months;
}

// Quân số và biến động của một khoảng ngày, theo toàn công ty và theo phòng ban.
// Dùng cho báo cáo Nhân sự (core.report) và Tổng quan điều hành (home.board); chỉ có số đếm nên không cần phân quyền ở đây.
export function createWorkforceReportService({ contracts }: { contracts: ContractService }) {
  async function load(from: string) {
    const staff = (await repo.listStaffing()) as StaffRow[];
    const moves = (await repo.departmentMovesSince(from)).sort((a, b) => b.date.localeCompare(a.date));
    return { staff, moves, movesOf: Map.groupBy(moves, (m) => m.employeeId) };
  }

  // Phòng ban tại một ngày: lấy phòng hiện tại rồi lùi lại qua các lần đổi phòng sau ngày đó.
  const departmentAtFor = (movesOf: Map<number, Move[]>) => (person: StaffRow, date: string) => {
    let name = person.departmentName;
    for (const m of movesOf.get(person.id) ?? []) if (m.date > date && m.from) name = m.from;
    return name;
  };

  function compute({ staff, moves, movesOf }: Awaited<ReturnType<typeof load>>, from: string, end: string) {
    const total = headcountOf(staff, from, end);
    const departmentAt = departmentAtFor(movesOf);
    const inPeriod = moves.filter((m) => m.date >= from && m.date <= end && m.from && m.to && m.from !== m.to);
    const startOf = (person: StaffRow) => departmentAt(person, addDays(from, -1));
    const endOf = (person: StaffRow) => departmentAt(person, end);
    const leftOf = (person: StaffRow) => departmentAt(person, person.resignDate!);
    return { total, inPeriod, departmentAt, startOf, endOf, leftOf };
  }

  async function headcount(from: string, to: string) {
    // Khoảng chưa kết thúc thì tính đến hôm nay.
    const end = to < today() ? to : today();
    const data = await load(from);
    const { total, inPeriod, departmentAt, startOf, endOf, leftOf } = compute(data, from, end);
    const count = (people: StaffRow[], at: (p: StaffRow) => string, name: string) => people.filter((p) => at(p) === name).length;

    const names = new Set([...data.staff.map(endOf), ...data.staff.map(startOf), ...inPeriod.flatMap((m) => [m.from!, m.to!])]);
    const departments = [...names]
      .sort((a, b) => a.localeCompare(b, 'vi'))
      .map((name) => {
        const start = count(total.people.start, startOf, name);
        const stop = count(total.people.end, endOf, name);
        const left = count(total.people.left, leftOf, name);
        return {
          name,
          start,
          end: stop,
          joined: count(total.people.joined, endOf, name),
          left,
          moveIn: inPeriod.filter((m) => m.to === name).length,
          moveOut: inPeriod.filter((m) => m.from === name).length,
          turnoverRate: turnoverRate(left, start, stop),
        };
      })
      .filter((d) => d.start || d.end || d.joined || d.left || d.moveIn || d.moveOut);

    return { end, total, departments, departmentAt, endOf };
  }

  // Dữ liệu chi tiết theo tháng dương lịch trong khoảng đã chọn, cùng cách đếm với bảng theo phòng ban.
  async function facts(from: string, to: string) {
    const end = to < today() ? to : today();
    const months = monthsOf(from, end);
    if (months.length > MAX_MONTHS) fail('VALIDATION', t('Chọn khoảng tối đa {MAX_MONTHS} tháng.', { MAX_MONTHS }));
    const data = await load(from);
    const byId = new Map(data.staff.map((p) => [p.id, p]));
    const rows: WorkforceFact[] = [];
    for (const month of months) {
      const { total, inPeriod, startOf, endOf, leftOf } = compute(data, month.from, month.to);
      const fact = (p: StaffRow, department: string, values: Partial<WorkforceFact>) =>
        rows.push({
          month: month.from.slice(0, 7),
          department,
          employee: `${p.fullName} (${p.code})`,
          workType: WORK_TYPES[p.workType],
          employeeType: EMPLOYEE_TYPES[p.employeeType],
          tenure: tenureBand(p.joinDate, month.to),
          start: 0,
          end: 0,
          joined: 0,
          left: 0,
          moveIn: 0,
          moveOut: 0,
          ...values,
        });
      for (const p of total.people.start) fact(p, startOf(p), { start: 1 });
      for (const p of total.people.end) fact(p, endOf(p), { end: 1 });
      for (const p of total.people.joined) fact(p, endOf(p), { joined: 1 });
      for (const p of total.people.left) fact(p, leftOf(p), { left: 1 });
      for (const m of inPeriod) {
        const person = byId.get(m.employeeId);
        if (!person) continue;
        fact(person, m.from!, { moveOut: 1 });
        fact(person, m.to!, { moveIn: 1 });
      }
    }
    return rows;
  }

  // Báo cáo Nhân sự: quy mô, biến động và hợp đồng của một khoảng kỳ. Chỉ HR và Ban giám đốc (quyền core.report).
  async function report(actor: Actor, from: string, to: string) {
    const { end, total, departments, departmentAt, endOf } = await headcount(from, to);
    const transfers = (await repo.appliedTransfersInRange(from, end)).length;
    const peopleRow = (p: StaffRow, date: string) => ({ employeeId: p.id, code: p.code, fullName: p.fullName, departmentName: departmentAt(p, date), employeeType: p.employeeType, date });
    const byDate = (a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date);

    const expiring = expiringContracts(await contracts.list(actor), today()).map((c) => ({
      id: c.id,
      number: c.number,
      type: c.type,
      status: c.status,
      employeeId: c.employeeId,
      code: c.employeeCode,
      fullName: c.fullName,
      departmentName: c.departmentName,
      endDate: c.endDate!,
      daysLeft: diffDays(today(), c.endDate!),
    }));

    return {
      from,
      to,
      end,
      totals: { start: total.start, end: total.end, joined: total.joined, left: total.left, transfers, turnoverRate: total.turnoverRate },
      departments,
      structure: {
        departments: countBy(total.people.end, endOf).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'vi')),
        workTypes: countBy(total.people.end, (p) => WORK_TYPES[p.workType], Object.values(WORK_TYPES)),
        tenure: countBy(total.people.end, (p) => tenureBand(p.joinDate, end), TENURE_BANDS),
      },
      joiners: total.people.joined.map((p) => peopleRow(p, p.joinDate)).sort(byDate),
      leavers: total.people.left.map((p) => ({ ...peopleRow(p, p.resignDate!), reason: p.resignReason })).sort(byDate),
      expiring,
      facts: await facts(from, to),
    };
  }

  return { headcount, facts, report };
}
