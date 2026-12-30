import { CalendarCheck, CalendarClock, CalendarPlus, ChevronLeft, ChevronRight, Hourglass, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { t } from '@i18n';
import { DataBlock, KpiStrip, PageHeader, Panel } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { fmtDate, fmtNumber, todayText } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import { Ledger } from './Ledger';

interface MyBalance {
  yearTotal: number;
  granted: number;
  carryValid: number;
  carryExpiry: string | null;
  carryUsed: number;
  adjusted: number;
  used: number;
  held: number;
  available: number;
}

const days = (value: number) => fmtNumber(value, 1);

// F03.1: số dư của tôi. "Đã dùng" gồm cả phần trừ vào phép chuyển năm, vì với nhân viên đều là ngày đã nghỉ.
function Figures({ balance: b }: { balance: MyBalance }) {
  return (
    <div className="space-y-2">
      <KpiStrip
        items={[
          { label: t('Còn lại'), value: days(b.available), note: t('ngày'), icon: CalendarCheck, tone: 'good' },
          { label: t('Phép năm trước chuyển sang'), value: days(b.carryValid), note: b.carryValid && b.carryExpiry ? t('hết hạn {carryExpiry}', { carryExpiry: fmtDate(b.carryExpiry) }) : t('ngày'), icon: Hourglass, tone: b.carryValid ? 'warn' : 'info' },
          { label: t('Đã dùng'), value: days(b.used + b.carryUsed), note: t('ngày'), icon: CalendarClock, tone: 'info' },
          { label: t('Chờ duyệt'), value: days(b.held), note: t('ngày'), icon: CalendarPlus, tone: 'off' },
        ]}
      />
      <p className="text-muted-foreground num text-sm">
        {t('Đã cấp {granted} trên {yearTotal} ngày cả năm', { granted: days(b.granted), yearTotal: days(b.yearTotal) })}{b.adjusted ? t(', HR điều chỉnh {x}{adjusted} ngày', { x: b.adjusted > 0 ? '+' : '', adjusted: days(b.adjusted) }) : ''}.
      </p>
    </div>
  );
}

export function MyBalancePage() {
  const thisYear = Number(todayText().slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const balance = useFetch<MyBalance>('/lvo/balance', { year });
  return (
    <>
      <PageHeader
        title={t('Quỹ phép của tôi')}
        actions={<Button asChild><Link to="/don-tu?tao=1"><Plus />{t('Tạo đơn từ')}</Link></Button>}
      />
      <div className="mb-4 flex items-center gap-1">
        <Button variant="outline" size="icon" className="size-8" aria-label={t('Năm trước')} disabled={year < thisYear} onClick={() => setYear(year - 1)}><ChevronLeft /></Button>
        <span className="num w-14 text-center font-medium">{year}</span>
        <Button variant="outline" size="icon" className="size-8" aria-label={t('Năm sau')} disabled={year >= thisYear} onClick={() => setYear(year + 1)}><ChevronRight /></Button>
      </div>
      <div className="space-y-4">
        <DataBlock query={balance} rows={2}>{(b) => <Figures balance={b} />}</DataBlock>
        <Panel title={t('Lịch sử biến động')}><Ledger year={year} /></Panel>
      </div>
    </>
  );
}
