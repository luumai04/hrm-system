import { Sparkles } from 'lucide-react';
import { useState } from 'react';
import { StatusBadge } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { CRITERION_KINDS } from '@/lib/labels';

export interface SuggestedCriterion {
  name: string;
  groupName: string;
  level: string;
  weight: number;
  kind: 'REQUIRED' | 'PREFERRED';
}

// F02.1: chỉ là gợi ý; dòng được chọn đưa vào ô soạn tiêu chí, HR sửa rồi mới lưu (BR-AIE-04).
export function SuggestCriteria({ jobId, onPick }: { jobId: number; onPick: (rows: SuggestedCriterion[]) => void }) {
  const [items, setItems] = useState<SuggestedCriterion[] | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const suggest = useAction(() => api.post<SuggestedCriterion[]>(`/aie/jobs/${jobId}/suggest-criteria`), {
    onDone: (rows: SuggestedCriterion[]) => {
      setSkipped([]);
      setItems(rows);
    },
  });
  const picked = (items ?? []).filter((row) => !skipped.includes(row.name));
  const toggle = (name: string) => setSkipped((list) => (list.includes(name) ? list.filter((x) => x !== name) : [...list, name]));
  return (
    <>
      <Button variant="outline" size="sm" className="mt-3 ml-2" disabled={suggest.isPending} onClick={() => suggest.mutate()}>
        <Sparkles />{suggest.isPending ? 'Đang phân tích JD...' : 'Gợi ý từ JD'}
      </Button>
      <Dialog open={Boolean(items)} onOpenChange={() => setItems(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Gợi ý tiêu chí từ JD</DialogTitle>
            <DialogDescription>Chọn dòng cần dùng. Sau khi thêm, bạn vẫn sửa được tiêu chí và trọng số trước khi lưu.</DialogDescription>
          </DialogHeader>
          <ul className="max-h-[60vh] space-y-1 overflow-auto">
            {items?.map((row) => (
              <li key={row.name}>
                <label className="hover:bg-muted flex cursor-pointer items-start gap-3 rounded-lg p-2">
                  <Checkbox className="mt-0.5" checked={!skipped.includes(row.name)} onCheckedChange={() => toggle(row.name)} />
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{row.name}</span>
                    <span className="text-muted-foreground block text-xs">{row.groupName}, {row.level}</span>
                  </span>
                  <StatusBadge tone={row.kind === 'REQUIRED' ? 'warn' : 'none'} label={CRITERION_KINDS[row.kind]} />
                  <span className="num w-10 flex-none text-right">{row.weight}%</span>
                </label>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button variant="outline" onClick={() => setItems(null)}>Đóng</Button>
            <Button
              disabled={!picked.length}
              onClick={() => {
                onPick(picked);
                setItems(null);
              }}
            >
              Thêm vào bộ tiêu chí
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
