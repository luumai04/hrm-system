import { Upload } from 'lucide-react';
import { useState } from 'react';
import { t } from '@i18n';
import { FilterBar, FilterSelect, FormDialog, toFormData, type FormValues } from '@/components/data/form';
import { DataBlock, Dash, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable, Pager } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { DateRangeFilter } from '@/components/data/pickers';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api, fileUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDateTime, monthRange, todayText } from '@/lib/format';
import { useAction, useEmployeeOptions, useFetch, useOptions } from '@/lib/hooks';
import { PUNCH_SOURCES } from '@/lib/labels';
import { PunchPhoto } from './shared';

interface PunchRow {
  id: number;
  employeeName: string;
  at: string;
  source: string;
  ip: string | null;
  lat: number | null;
  lng: number | null;
  place: string | null;
  distance: number | null;
  device: string | null;
  photoFileId: number | null;
}

interface ImportRow {
  id: number;
  fileName: string;
  total: number;
  okCount: number;
  errorCount: number;
  status: string;
  resultFileId: number | null;
  createdBy: string;
  createdAt: string;
  errors?: { line: number; code: string; error: string }[];
}

const SAMPLE = 'data:text/csv;charset=utf-8,%EF%BB%BF' + encodeURIComponent(t('Mã NV,Thời điểm,Mã thiết bị\nNV00001,30/10/2026 08:01,MAY-01\n'));

function Imports() {
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<ImportRow | null>(null);
  const query = useFetch<ImportRow[]>('/att/imports');
  const upload = useAction((values: FormValues) => api.post<ImportRow>('/att/imports', toFormData(values)), {
    refresh: '/att/imports',
    onDone: (row: ImportRow) => {
      setUploading(false);
      setPreview(row);
    },
  });
  const confirm = useAction(() => api.post(`/att/imports/${preview?.id}/confirm`), { refresh: ['/att'], success: t('Đã nhập dữ liệu chấm công.'), onDone: () => setPreview(null) });
  return (
    <Panel
      title={t('Nhập tệp chấm công')}
      actions={
        <span className="flex gap-2">
          <Button variant="outline" size="sm" asChild><a href={SAMPLE} download="mau-cham-cong.csv">{t('Tải tệp mẫu')}</a></Button>
          <Button size="sm" onClick={() => setUploading(true)}><Upload />{t('Tải tệp lên')}</Button>
        </span>
      }
    >
      <DataBlock query={query}>
        {(rows) => (
          <DataTable
            rows={rows}
            rowKey={(r) => r.id}
            empty={t('Chưa có lần nhập nào.')}
            columns={[
              { header: t('Thời điểm'), cell: (r) => <span className="num">{fmtDateTime(r.createdAt)}</span> },
              { header: t('Tệp'), cell: (r) => r.fileName, primary: true },
              { header: t('Dòng nhập'), cell: (r) => r.okCount, align: 'right' },
              { header: t('Dòng lỗi'), cell: (r) => r.errorCount, align: 'right' },
              { header: t('Trạng thái'), cell: (r) => <StatusBadge code={r.status === 'DONE' ? 'DONE' : 'DRAFT'} label={r.status === 'DONE' ? t('Đã nhập') : t('Chưa xác nhận')} /> },
              { header: t('Kết quả'), cell: (r) => (r.resultFileId ? <a className="text-primary font-medium hover:underline" href={fileUrl(r.resultFileId)}>{t('Tải về')}</a> : <Dash />) },
            ]}
          />
        )}
      </DataBlock>
      <FormDialog open={uploading} onOpenChange={setUploading} title={t('Tải tệp chấm công')} description={t('Tệp .xlsx hoặc .csv, tối đa 10 MB và 50.000 dòng.')} fields={[{ name: 'file', label: t('Tệp'), type: 'file', required: true, accept: '.xlsx,.csv' }]} submitLabel={t('Xem trước')} busy={upload.isPending} onSubmit={(v) => upload.mutate(v)} />
      <FormDialog open={Boolean(preview)} onOpenChange={() => setPreview(null)} title={t('Xem trước tệp')} fields={[]} submitLabel={t('Nhập {okCount} dòng hợp lệ', { okCount: preview?.okCount ?? 0 })} busy={confirm.isPending} onSubmit={() => confirm.mutate()}>
        <p>{t('Tổng')} <b className="num">{preview?.total}</b> {t('dòng, hợp lệ')} <b className="num">{preview?.okCount}</b>{t(', lỗi')} <b className="num">{preview?.errorCount}</b>.</p>
        {preview?.errors?.length ? (
          <ul className="text-muted-foreground max-h-40 overflow-y-auto text-xs">
            {preview.errors.map((e) => <li key={e.line}>{t('Dòng {line}: {error}', { line: e.line, error: e.error })}</li>)}
          </ul>
        ) : null}
      </FormDialog>
    </Panel>
  );
}

// F10.3: lượt có tọa độ mở được bản đồ để HR đối chiếu vị trí.
function PunchPlace({ row }: { row: PunchRow }) {
  if (row.lat === null || row.lng === null) return row.ip ?? row.device ?? <Dash />;
  const label = row.place ? t('{place}, cách {distance} m', { place: row.place, distance: row.distance }) : t('Xem bản đồ');
  return <a className="text-primary font-medium hover:underline" href={`https://www.openstreetmap.org/?mlat=${row.lat}&mlon=${row.lng}#map=18/${row.lat}/${row.lng}`} target="_blank" rel="noreferrer">{label}</a>;
}

function Punches() {
  const today = todayText();
  const [filter, setFilter] = useState({ from: monthRange(today).from, to: today, departmentId: '', employeeId: '', page: 1 });
  const set = (patch: Partial<typeof filter>) => setFilter((f) => ({ ...f, page: 1, ...patch }));
  const people = useEmployeeOptions();
  const departments = useOptions('/departments', { status: 'ACTIVE' });
  const query = useFetch<{ rows: PunchRow[]; total: number }>(filter.from && filter.to && filter.from <= filter.to ? '/att/punches' : null, filter);
  return (
    <>
      <FilterBar>
        <DateRangeFilter from={filter.from} to={filter.to} onFrom={(from) => set({ from })} onTo={(to) => set({ to })} />
        <FilterSelect value={filter.departmentId} onChange={(departmentId) => set({ departmentId })} options={departments} placeholder={t('Tất cả phòng ban')} />
        <FilterSelect value={filter.employeeId} onChange={(employeeId) => set({ employeeId })} options={people} placeholder={t('Tất cả nhân viên')} className="w-56" />
      </FilterBar>
      <Panel>
        <DataBlock query={query}>
          {({ rows, total }) => (
            <>
              <DataTable
                rows={rows}
                rowKey={(r) => r.id}
                empty={t('Không có lượt chấm phù hợp với bộ lọc.')}
                columns={[
                  { header: t('Thời điểm'), cell: (r) => <span className="num">{fmtDateTime(r.at)}</span> },
                  { header: t('Nhân viên'), cell: (r) => r.employeeName, primary: true },
                  { header: t('Nguồn'), cell: (r) => PUNCH_SOURCES[r.source] },
                  { header: t('Vị trí, thiết bị'), cell: (r) => <PunchPlace row={r} /> },
                  // Công ty không bật camera thì không có cột ảnh.
                  ...(rows.some((r) => r.photoFileId) ? [{ header: t('Ảnh'), cell: (r: PunchRow) => (r.photoFileId ? <PunchPhoto fileId={r.photoFileId} label={`${r.employeeName}, ${fmtDateTime(r.at)}`} /> : <Dash />) }] : []),
                ]}
              />
              <Pager page={filter.page} size={50} total={total} onPage={(page) => set({ page })} />
            </>
          )}
        </DataBlock>
      </Panel>
    </>
  );
}

export function PunchesPage() {
  const { can, me } = useAuth();
  // Chấm công trên hệ thống thì không nhập file (quyết định của chủ dự án).
  const device = me?.attendanceMode === 'DEVICE';
  return (
    <>
      <PageHeader title={t('Lượt chấm')} />
      <Tabs defaultValue="punches">
        <TabsList>
          <TabsTrigger value="punches">{t('Lượt chấm')}</TabsTrigger>
          {device && can('att.import', 'create') ? <TabsTrigger value="imports">{t('Nhập tệp')}</TabsTrigger> : null}
        </TabsList>
        <TabsContent value="punches"><Punches /></TabsContent>
        {device ? <TabsContent value="imports"><Imports /></TabsContent> : null}
      </Tabs>
    </>
  );
}
