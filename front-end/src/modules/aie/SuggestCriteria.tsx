import { Sparkles } from 'lucide-react';
import { useState } from 'react';
import { t } from '@i18n';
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
  // Kỹ năng CV không chứng minh được, chỉ đánh giá khi phỏng vấn.
  interviewOnly: boolean;
  // Con số AI đề xuất mà JD không nêu, HR cần duyệt.
  proposed: string[];
}

export function SuggestedLevel({ row }: { row: SuggestedCriterion }) {
  return (
    <>
      <span className="text-muted-foreground block text-xs">{row.groupName}{row.interviewOnly ? t(', chỉ phỏng vấn') : ''}</span>
      <span className="block text-xs">{row.level}</span>
      {row.proposed.length ? <span className="tone-warn mt-1 inline-block rounded px-1.5 text-xs">{t('Số AI đề xuất, JD không nêu: {proposed}', { proposed: row.proposed.join(', ') })}</span> : null}
    </>
  );
}

// F02.1: chỉ là gợi ý; dòng được chọn đưa vào ô soạn tiêu chí, HR sửa rồi mới lưu (BR-AIE-04).
export function SuggestCriteria({ url, onPick }: { url: string; onPick: (rows: SuggestedCriterion[]) => void }) {
  const [items, setItems] = useState<SuggestedCriterion[] | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const suggest = useAction(() => api.post<SuggestedCriterion[]>(url), {
    onDone: (rows: SuggestedCriterion[]) => {
      setSkipped([]);
      setItems(rows);
    },
  });
  const picked = (items ?? []).filter((row) => !skipped.includes(row.name));
  const toggle = (name: string) => setSkipped((list) => (list.includes(name) ? list.filter((x) => x !== name) : [...list, name]));
  return (
    <>
      <Button variant="outline" size="sm" disabled={suggest.isPending} onClick={() => suggest.mutate()}>
        <Sparkles />{suggest.isPending ? t('Đang phân tích JD...') : t('Gợi ý từ JD')}
      </Button>
      <Dialog open={Boolean(items)} onOpenChange={() => setItems(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('Gợi ý tiêu chí từ JD')}</DialogTitle>
            <DialogDescription className="sr-only">{t('Chọn dòng cần dùng. Sau khi thêm, bạn vẫn sửa được tiêu chí và trọng số trước khi lưu.')}</DialogDescription>
          </DialogHeader>
          <ul className="max-h-[60vh] space-y-1 overflow-auto">
            {items?.map((row) => (
              <li key={row.name}>
                <label className="hover:bg-muted flex cursor-pointer items-start gap-3 rounded-lg p-2">
                  <Checkbox className="mt-0.5" checked={!skipped.includes(row.name)} onCheckedChange={() => toggle(row.name)} />
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{row.name}</span>
                    <SuggestedLevel row={row} />
                  </span>
                  <StatusBadge tone={row.kind === 'REQUIRED' ? 'warn' : 'none'} label={CRITERION_KINDS[row.kind]} />
                  <span className="num w-10 flex-none text-right">{row.weight}%</span>
                </label>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button variant="outline" onClick={() => setItems(null)}>{t('Đóng')}</Button>
            <Button
              disabled={!picked.length}
              onClick={() => {
                onPick(picked);
                setItems(null);
              }}
            >
              {t('Thêm vào bộ tiêu chí')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
