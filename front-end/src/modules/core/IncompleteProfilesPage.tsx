import { CircleCheck } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { t } from '@i18n';
import { FilterSelect } from '@/components/data/form';
import { DataBlock, EmptyBlock, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable, type Column } from '@/components/data/table';
import { fmtDate } from '@/lib/format';
import { useFetch } from '@/lib/hooks';

interface Row {
  id: number;
  code: string;
  fullName: string;
  departmentName: string;
  joinDate: string;
  missing: string[];
}

const MISSING: Record<string, string> = {
  ACCOUNT: t('Chưa có tài khoản'),
  CONTRACT: t('Chưa có hợp đồng đang hiệu lực'),
  SCHEDULE: t('Chưa có lịch làm việc'),
  MANAGER: t('Chưa có quản lý trực tiếp'),
};

const columns: Column<Row>[] = [
  {
    header: t('Nhân viên'),
    primary: true,
    cell: (r) => (
      <span>
        <span className="font-medium">{r.fullName}</span> <span className="code text-muted-foreground">{r.code}</span>
      </span>
    ),
  },
  { header: t('Phòng ban'), cell: (r) => r.departmentName },
  { header: t('Ngày vào làm'), cell: (r) => <span className="num">{fmtDate(r.joinDate)}</span> },
  {
    header: t('Còn thiếu'),
    wrap: true,
    cell: (r) => (
      <span className="flex flex-wrap gap-1.5">
        {r.missing.map((m) => (
          <StatusBadge key={m} label={MISSING[m]} tone="warn" />
        ))}
      </span>
    ),
  },
];

// Việc của HR sau khi tạo hồ sơ nhân viên mới: tạo tài khoản, hợp đồng, gán lịch làm việc, chọn quản lý trực tiếp.
export function IncompleteProfilesPage() {
  const navigate = useNavigate();
  const [missing, setMissing] = useState('');
  const query = useFetch<Row[]>('/home/incomplete-profiles');
  return (
    <>
      <PageHeader title={t('Hồ sơ cần hoàn tất')} back="/nhan-vien" note={t('Nhân viên đang làm việc nhưng chưa đủ tài khoản, hợp đồng, lịch làm việc hoặc quản lý trực tiếp.')} />
      <DataBlock query={query} rows={6}>
        {(all) => {
          const rows = all.filter((r) => !missing || r.missing.includes(missing));
          return all.length ? (
            <Panel
              title={t('{n} nhân viên', { n: rows.length })}
              actions={<FilterSelect value={missing} onChange={setMissing} options={Object.entries(MISSING).map(([value, label]) => ({ value, label }))} placeholder={t('Mọi mục còn thiếu')} className="w-56" />}
            >
              <DataTable rows={rows} columns={columns} rowKey={(r) => r.id} onRowClick={(r) => navigate(`/nhan-vien/${r.id}`)} empty={t('Không có nhân viên nào thiếu mục này.')} />
            </Panel>
          ) : (
            <EmptyBlock icon={CircleCheck}>{t('Mọi nhân viên đang làm việc đều đã đủ hồ sơ.')}</EmptyBlock>
          );
        }}
      </DataBlock>
    </>
  );
}
