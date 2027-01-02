import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useState } from 'react';
import { t } from '@i18n';
import { FormDialog, useRemoveDialog, type FormValues } from '@/components/data/form';
import { DataBlock, Dash, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable, RowActions } from '@/components/data/table';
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
  const query = useFetch<{ initialized: boolean; missing: string[]; compensations: { holiday: string; fromDate: string; toDate: string }[]; periods: Period[] }>('/att/calendar', { year });
  const refresh = '/att';
  const close = () => setEditing(null);
  const save = useAction((v: FormValues) => (editing?.id ? api.put(`/att/calendar/periods/${editing.id}`, v) : api.post('/att/calendar/periods', v)), { refresh, success: t('Đã lưu kỳ nghỉ.'), onDone: close });
  const removing = useRemoveDialog<Period>({ noun: t('kỳ nghỉ'), name: (r) => r.name, path: (r) => `/att/calendar/periods/${r.id}`, refresh });
  const init = useAction(() => api.post('/att/calendar/init-year', { year }), { refresh, success: t('Đã khởi tạo ngày lễ. Hãy kiểm tra lại ngày âm lịch.') });
  const compensate = useAction(() => api.post('/att/calendar/compensations', { year }), { refresh, success: t('Đã thêm ngày nghỉ bù.') });
  const missingDays = (query.data?.compensations ?? []).map((p) => `${t(p.holiday)} (${p.fromDate === p.toDate ? fmtDate(p.fromDate) : `${fmtDate(p.fromDate)}–${fmtDate(p.toDate)}`})`);
  return (
    <>
      <PageHeader
        title={t('Ngày lễ, ngày làm bù')}
        actions={
          <>
            <Button variant="outline" size="icon" aria-label={t('Năm trước')} onClick={() => setYear(year - 1)}><ChevronLeft /></Button>
            <span className="num w-12 text-center font-medium">{year}</span>
            <Button variant="outline" size="icon" aria-label={t('Năm sau')} onClick={() => setYear(year + 1)}><ChevronRight /></Button>
            {canEdit && query.data && !query.data.initialized ? <Button variant="outline" disabled={init.isPending} onClick={() => init.mutate()}>{t('Khởi tạo ngày lễ {year}', { year })}</Button> : null}
            {canEdit && query.data?.initialized && query.data.missing.length ? <Button variant="outline" disabled={init.isPending} title={query.data.missing.map((name) => t(name)).join(', ')} onClick={() => init.mutate()}>{t('Thêm {n} ngày lễ còn thiếu', { n: query.data.missing.length })}</Button> : null}
            {canEdit ? <Button onClick={() => setEditing({ type: 'HOLIDAY' })}><Plus />{t('Thêm kỳ nghỉ')}</Button> : null}
          </>
        }
      />
      {canEdit && missingDays.length ? (
        <div className="tone-warn mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg px-4 py-3">
          <p>{t('Ngày lễ trùng ngày nghỉ hằng tuần, chưa có nghỉ bù: {days}.', { days: missingDays.join('; ') })}</p>
          <Button size="sm" variant="outline" disabled={compensate.isPending} onClick={() => compensate.mutate()}>{t('Thêm nghỉ bù')}</Button>
        </div>
      ) : null}
      <Panel>
        <DataBlock query={query}>
          {(data) => (
            <DataTable
              rows={data.periods}
              rowKey={(r) => r.id}
              empty={t('Năm {year} chưa có ngày lễ.', { year })}
              columns={[
                { header: t('Tên'), cell: (r) => r.name, primary: true },
                { header: t('Loại'), cell: (r) => <StatusBadge tone={TONES[r.type]} label={DAY_TYPES[r.type]} /> },
                { header: t('Từ ngày'), cell: (r) => <span className="num">{fmtDate(r.fromDate)}</span> },
                { header: t('Đến ngày'), cell: (r) => <span className="num">{fmtDate(r.toDate)}</span> },
                { header: t('Ghi chú'), wrap: true, cell: (r) => r.note ?? <Dash /> },
              ]}
              actions={canEdit ? (r) => <RowActions label={r.name} items={[{ label: t('Sửa'), onSelect: () => setEditing(r) }, { label: t('Xóa'), danger: true, onSelect: () => removing.ask(r) }]} /> : undefined}
            />
          )}
        </DataBlock>
      </Panel>
      <FormDialog
        open={Boolean(editing)}
        onOpenChange={close}
        title={editing?.id ? t('Sửa kỳ nghỉ') : t('Thêm kỳ nghỉ')}
        fields={[
          { name: 'name', label: t('Tên'), required: true },
          { name: 'type', label: t('Loại'), type: 'select', required: true, options: [...TYPE_OPTIONS] },
          { name: 'fromDate', label: t('Từ ngày'), type: 'date', required: true },
          { name: 'toDate', label: t('Đến ngày'), type: 'date', required: true },
          { name: 'note', label: t('Ghi chú'), type: 'textarea' },
        ]}
        initial={editing as FormValues}
        busy={save.isPending}
        onSubmit={(v) => save.mutate(v)}
      />
      {removing.dialog}
    </>
  );
}
