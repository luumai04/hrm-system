import { AlertTriangle } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ReasonDialog } from '@/components/data/form';
import { DataBlock, EmptyBlock, PageHeader, Panel } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import type { FieldValue } from '@/lib/request-fields';

export interface InboxItem {
  type: 'leave' | 'onsite' | 'ot' | 'adjustment' | 'shift-change' | 'late-early' | 'resignation' | 'hiring-request' | 'profile' | 'offer' | 'proposal' | 'hr-service';
  id: number;
  code: string;
  employeeName: string;
  title: string;
  detail: string;
  reason: string | null;
  createdAt: string;
  employeeId?: number;
  // Trường HR thêm cho loại đơn.
  fields?: FieldValue[];
  // Duyệt nhiều cấp: cấp hiện tại / tổng số cấp, đơn có đang chờ người gửi bổ sung không.
  level?: number;
  levels?: number;
  needsInfo?: boolean;
  // Trang cần mở để xem đủ trước khi duyệt, vd. hồ sơ có đề nghị cập nhật.
  link?: string;
  // LVO-05: duyệt xong thì có ca dưới ngưỡng nhân sự tối thiểu.
  warning?: string | null;
}

// Mỗi loại yêu cầu chỉ khác đường dẫn API, nên thêm loại mới là thêm một dòng.
export const INBOX_ENDPOINTS: Record<InboxItem['type'], string> = {
  leave: '/lvo/leave',
  onsite: '/lvo/onsite',
  ot: '/att/ot',
  adjustment: '/att/adjustments',
  'shift-change': '/att/shift-changes',
  'late-early': '/att/late-early',
  resignation: '/resignations',
  proposal: '/proposals',
  'hr-service': '/hr-services',
  'hiring-request': '/rec/requests',
  profile: '/profile-requests',
  offer: '/rec/offers',
};

// Việc duyệt của Tuyển dụng không thuộc trang Đơn từ (và số trên menu Đơn từ).
export const isRequestItem = (item: { type: string }) => item.type !== 'hiring-request' && item.type !== 'offer';

export function InboxList({ items }: { items: InboxItem[] }) {
  const [rejecting, setRejecting] = useState<InboxItem | null>(null);
  const refresh = ['/home', '/lvo', '/att', '/rec', '/profile-requests', '/resignations', '/proposals', '/hr-services', '/employees'];
  const approve = useAction((item: InboxItem) => api.post(`${INBOX_ENDPOINTS[item.type]}/${item.id}/approve`), { refresh, success: 'Đã duyệt.' });
  const reject = useAction(({ item, reason }: { item: InboxItem; reason: string }) => api.post(`${INBOX_ENDPOINTS[item.type]}/${item.id}/reject`, { reason }), {
    refresh,
    success: 'Đã từ chối.',
    onDone: () => setRejecting(null),
  });
  return (
    <>
      <ul className="divide-rule divide-y">
        {items.map((item) => (
          <li key={`${item.type}-${item.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
            <div className="min-w-56 flex-1">
              <div>
                <span className="font-medium">{item.employeeName}</span> <span className="text-muted-foreground">{item.title}</span>
              </div>
              <div className="text-muted-foreground text-xs">{item.detail}</div>
              {item.reason ? <div className="mt-0.5 text-xs">{item.reason}</div> : null}
              {item.fields?.length ? <div className="mt-0.5 text-xs break-words">{item.fields.map((f) => `${f.label}: ${f.text}`).join(' · ')}</div> : null}
              {item.warning ? (
                <div className="tone-warn mt-1 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium">
                  <AlertTriangle aria-hidden className="size-3.5" />
                  {item.warning}
                </div>
              ) : null}
              {item.link ? (
                <Link to={item.link} className="text-primary text-xs font-medium hover:underline">
                  {item.type === 'hiring-request' ? 'Xem JD và tiêu chí' : 'Xem hồ sơ và file đính kèm'}
                </Link>
              ) : null}
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setRejecting(item)}>
                Từ chối
              </Button>
              <Button size="sm" disabled={approve.isPending} onClick={() => approve.mutate(item)}>
                Duyệt
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <ReasonDialog
        open={Boolean(rejecting)}
        onOpenChange={(open) => !open && setRejecting(null)}
        title={`Từ chối ${rejecting?.title.toLowerCase() ?? ''}`}
        label="Lý do từ chối"
        submitLabel="Từ chối"
        busy={reject.isPending}
        onSubmit={(reason) => rejecting && reject.mutate({ item: rejecting, reason })}
      />
    </>
  );
}

export function InboxPage() {
  const query = useFetch<InboxItem[]>('/home/inbox');
  return (
    <>
      <PageHeader title="Duyệt yêu cầu" note={query.data?.[0] ? `Yêu cầu cũ nhất gửi lúc ${fmtDateTime(query.data[0].createdAt)}` : undefined} />
      <Panel>
        <DataBlock query={query}>{(items) => (items.length ? <InboxList items={items} /> : <EmptyBlock>Không có yêu cầu nào chờ bạn duyệt.</EmptyBlock>)}</DataBlock>
      </Panel>
    </>
  );
}
