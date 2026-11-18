import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useState } from 'react';
import { FormDialog, type FormValues } from '@/components/data/form';
import { DataBlock, Dash, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate, todayText } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { DAY_TYPES, type Tone } from '@/lib/labels';

interface Period {
  id: number;
  name: string;
  type: 'HOLIDAY' | 'SPECIAL_OFF' | 'MAKEUP';
  fromDate: string;
  toDate: string;
  note: string | null;
}

const TONES: Record<Period['type'], Tone> = { HOLIDAY: 'off', SPECIAL_OFF: 'off', MAKEUP: 'warn' };
const TYPE_OPTIONS = (['HOLIDAY', 'SPECIAL_OFF', 'MAKEUP'] as const).map((value) => ({ value, label: DAY_TYPES[value] }));

export function CalendarPage() {
  const { can } = useAuth();
  const canEdit = can('att.calendar', 'update');
  const [year, setYear] = useState(Number(todayText().slice(0, 4)));
  const [editing, setEditing] = useState<Partial<Period> | null>(null);
  const query = useFetch<{ initialized: boolean; periods: Period[] }>('/att/calendar', { year });
  const refresh = '/att';
  const close = () => setEditing(null);
  const save = useAction((v: FormValues) => (editing?.id ? api.put(`/att/calendar/periods/${editing.id}`, v) : api.post('/att/calendar/periods', v)), { refresh, success: 'Đã lưu kỳ nghỉ.', onDone: close });
  const remove = useAction((id: number) => api.delete(`/att/calendar/periods/${id}`), { refresh, success: 'Đã xóa kỳ nghỉ.' });
  const init = useAction(() => api.post('/att/calendar/init-year', { year }), { refresh, success: 'Đã khởi tạo ngày lễ. Hãy kiểm tra lại ngày âm lịch.' });
  return (
    <>
      <PageHeader
        title="Working Calendar"
        note="Ngày lễ do doanh nghiệp cấu hình, vẫn tính đủ công cho nhân viên."
        actions={
          <>
            <Button variant="outline" size="icon" aria-label="Năm trước" onClick={() => setYear(year - 1)}><ChevronLeft /></Button>
            <span className="num w-12 text-center font-medium">{year}</span>
            <Button variant="outline" size="icon" aria-label="Năm sau" onClick={() => setYear(year + 1)}><ChevronRight /></Button>
            {canEdit && query.data && !query.data.initialized ? <Button variant="outline" disabled={init.isPending} onClick={() => init.mutate()}>Khởi tạo ngày lễ {year}</Button> : null}
            {canEdit ? <Button onClick={() => setEditing({ type: 'HOLIDAY' })}><Plus />Thêm kỳ nghỉ</Button> : null}
          </>
        }
      />
      <Panel>
        <DataBlock query={query}>
          {(data) => (
            <DataTable
              rows={data.periods}
              rowKey={(r) => r.id}
              empty={`Năm ${year} chưa có ngày lễ. Bấm "Khởi tạo ngày lễ" để dùng bộ mặc định.`}
              columns={[
                { header: 'Tên', cell: (r) => r.name, primary: true },
                { header: 'Loại', cell: (r) => <StatusBadge tone={TONES[r.type]} label={DAY_TYPES[r.type]} /> },
                { header: 'Từ ngày', cell: (r) => <span className="num">{fmtDate(r.fromDate)}</span> },
                { header: 'Đến ngày', cell: (r) => <span className="num">{fmtDate(r.toDate)}</span> },
                { header: 'Ghi chú', wrap: true, cell: (r) => r.note ?? <Dash /> },
              ]}
              actions={canEdit ? (r) => (
                <>
                  <Button size="sm" variant="ghost" onClick={() => setEditing(r)}>Sửa</Button>
                  <Button size="sm" variant="ghost" onClick={() => remove.mutate(r.id)}>Xóa</Button>
                </>
              ) : undefined}
            />
          )}
        </DataBlock>
      </Panel>
      <FormDialog
        open={Boolean(editing)}
        onOpenChange={close}
        title={editing?.id ? 'Sửa kỳ nghỉ' : 'Thêm kỳ nghỉ'}
        fields={[
          { name: 'name', label: 'Tên', required: true },
          { name: 'type', label: 'Loại', type: 'select', required: true, options: [...TYPE_OPTIONS] },
          { name: 'fromDate', label: 'Từ ngày', type: 'date', required: true },
          { name: 'toDate', label: 'Đến ngày', type: 'date', required: true },
          { name: 'note', label: 'Ghi chú', type: 'textarea' },
        ]}
        initial={editing as FormValues}
        busy={save.isPending}
        onSubmit={(v) => save.mutate(v)}
      />
    </>
  );
}
