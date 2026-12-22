import { useMemo } from 'react';
import { FieldRow, type FormValues, type Option } from '@/components/data/form';
import { useFetch } from '@/lib/hooks';
import { lookupsNeeded, toFields, type Lookups } from './schema-fields';
import { visibleKeys, type FormSchema, type Issue } from '@form';

interface Person { id: number; code: string; fullName: string }
interface Named { id: number; name: string; status?: string }

const named = (rows: Named[] | undefined): Option[] => (rows ?? []).filter((r) => !r.status || r.status === 'ACTIVE').map((r) => ({ value: String(r.id), label: r.name }));

// Chỉ tải danh sách nhân viên, ca, địa điểm khi form có trường cần đến.
export function useLookups(form: FormSchema): Lookups {
  const need = lookupsNeeded(form);
  const people = useFetch<Person[]>(need.people ? '/request-people' : null);
  const shifts = useFetch<Named[]>(need.shifts ? '/att/shifts' : null);
  const locations = useFetch<Named[]>(need.locations ? '/lvo/locations' : null);
  const dayTemplates = useFetch<Named[]>(need.dayTemplates ? '/att/day-templates' : null);
  return useMemo(
    () => ({ people: (people.data ?? []).map((p) => ({ value: String(p.id), label: `${p.fullName} (${p.code})` })), shifts: named(shifts.data), locations: named(locations.data), dayTemplates: named(dayTemplates.data) }),
    [people.data, shifts.data, locations.data, dayTemplates.data],
  );
}

// Bản thân và nhân viên trực tiếp: cho trường chọn người làm thêm, người đi Onsite cùng.
export function useTeamPeople(enabled: boolean): Option[] {
  const { data } = useFetch<Person[]>(enabled ? '/request-people' : null, { team: '1' });
  return useMemo(() => (data ?? []).map((p) => ({ value: String(p.id), label: `${p.fullName} (${p.code})` })), [data]);
}

interface Props {
  form: FormSchema;
  values: FormValues;
  onChange: (values: FormValues) => void;
  // Lỗi theo key trường, từ checkValues hoặc từ server.
  issues?: Issue[];
  lookups?: Lookups;
}

// Vẽ các trường của form đơn từ theo schema, đúng thứ tự HR đã xếp. Không có nút gửi: trang chứa nó tự quyết.
export function SchemaForm({ form, values, onChange, issues = [], lookups }: Props) {
  const own = useLookups(lookups ? { fields: [] } : form);
  const visible = visibleKeys(form, values);
  const fields = toFields(form, lookups ?? own).filter((f) => visible.has(f.name));
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {fields.map((field) => (
        <div key={field.name} className="contents">
          <FieldRow field={field} value={values[field.name]} error={issues.find((i) => i.field === field.name)?.message} onChange={(value) => onChange({ ...values, [field.name]: value })} />
        </div>
      ))}
    </div>
  );
}
