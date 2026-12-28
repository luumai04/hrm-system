import { CalendarCheck, CalendarClock, CalendarPlus, ChevronLeft, ChevronRight, Hourglass } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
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
          { label: 'Còn lại', value: days(b.available), note: 'ngày', icon: CalendarCheck, tone: 'good' },
          { label: 'Phép năm trước chuyển sang', value: days(b.carryValid), note: b.carryValid && b.carryExpiry ? `hết hạn ${fmtDate(b.carryExpiry)}` : 'ngày', icon: Hourglass, tone: b.carryValid ? 'warn' : 'info' },
          { label: 'Đã dùng', value: days(b.used + b.carryUsed), note: 'ngày', icon: CalendarClock, tone: 'info' },
          { label: 'Chờ duyệt', value: days(b.held), note: 'ngày', icon: CalendarPlus, tone: 'off' },
        ]}
      />
      <p className="text-muted-foreground num text-sm">
        Đã cấp {days(b.granted)} trên {days(b.yearTotal)} ngày cả năm{b.adjusted ? `, HR điều chỉnh ${b.adjusted > 0 ? '+' : ''}${days(b.adjusted)} ngày` : ''}.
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
        title="Quỹ phép của tôi"
        actions={
          <>
            <Button variant="outline" size="icon" aria-label="Năm trước" disabled={year < thisYear} onClick={() => setYear(year - 1)}><ChevronLeft /></Button>
            <span className="num w-14 text-center font-medium">{year}</span>
            <Button variant="outline" size="icon" aria-label="Năm sau" disabled={year >= thisYear} onClick={() => setYear(year + 1)}><ChevronRight /></Button>
            <Button asChild><Link to="/don-tu?tao=1">Tạo đơn từ</Link></Button>
          </>
        }
      />
      <div className="space-y-4">
        <DataBlock query={balance} rows={2}>{(b) => <Figures balance={b} />}</DataBlock>
        <Panel title="Lịch sử biến động"><Ledger year={year} /></Panel>
      </div>
    </>
  );
}
