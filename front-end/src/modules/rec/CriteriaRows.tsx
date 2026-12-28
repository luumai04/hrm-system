import { Plus, Trash2 } from 'lucide-react';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { t } from '@i18n';
import { FilterSelect } from '@/components/data/form';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useFetch } from '@/lib/hooks';
import { CRITERION_KINDS, toOptions } from '@/lib/labels';

export interface Criterion {
  name: string;
  groupName: string;
  level: string;
  weight: number;
  kind: 'REQUIRED' | 'PREFERRED';
  // Chỉ đánh giá khi phỏng vấn, AI bỏ qua khi chấm CV (chốt 13/12/2026).
  interviewOnly: boolean;
}

export const totalWeight = (rows: Criterion[]) => rows.reduce((sum, r) => sum + Number(r.weight), 0);
// Gợi ý của AI kèm danh sách số AI đề xuất, chỉ để HR xem lúc chọn.
export const fromSuggestion = (picked: (Criterion & { proposed: string[] })[]): Criterion[] => picked.map(({ proposed: _proposed, ...p }) => p);

// Bảng sửa tiêu chí và trọng số, dùng chung cho vị trí và nhu cầu tuyển dụng.
export function CriteriaRows({ rows, setRows, canEdit, actions }: { rows: Criterion[]; setRows: Dispatch<SetStateAction<Criterion[]>>; canEdit: boolean; actions?: ReactNode }) {
  const { data: groups } = useFetch<{ key: string; value: string[] }[]>(canEdit ? '/settings/rec' : null);
  const groupOptions = (groups?.find((g) => g.key === 'rec.criteria_groups')?.value ?? []).map((value) => ({ value, label: t(value) }));
  const change = (index: number, patch: Partial<Criterion>) => setRows((list) => list.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  return (
    <>
      <div className="space-y-2">
        {rows.map((row, index) => (
          <div key={index} className="grid gap-2 sm:grid-cols-[2fr_1fr_3fr_70px_110px_80px_auto] sm:items-start">
            <Input aria-label={t('Tên tiêu chí')} placeholder={t('Tên tiêu chí')} disabled={!canEdit} value={row.name} onChange={(e) => change(index, { name: e.target.value })} />
            <FilterSelect value={row.groupName} onChange={(groupName) => change(index, { groupName })} options={groupOptions} placeholder={t('Nhóm')} className="w-full" />
            <Textarea aria-label={t('Mức yêu cầu')} placeholder={t('Mức yêu cầu')} rows={2} maxLength={500} className="field-sizing-content min-h-9" disabled={!canEdit} value={row.level} onChange={(e) => change(index, { level: e.target.value })} />
            <Input aria-label={t('Trọng số')} type="number" disabled={!canEdit} value={row.weight} onChange={(e) => change(index, { weight: Number(e.target.value) })} />
            <FilterSelect value={row.kind} onChange={(kind) => change(index, { kind: (kind || 'PREFERRED') as Criterion['kind'] })} options={toOptions(CRITERION_KINDS)} placeholder={t('Loại')} className="w-full" />
            <label className="flex h-9 items-center gap-1.5 text-sm" title={t('Chỉ đánh giá khi phỏng vấn, AI không chấm tiêu chí này từ CV')}>
              <Checkbox disabled={!canEdit} checked={row.interviewOnly} onCheckedChange={(v) => change(index, { interviewOnly: v === true })} />
              {t('Chỉ PV')}
            </label>
            {canEdit ? <Button variant="ghost" size="icon" aria-label={t('Xóa tiêu chí')} onClick={() => setRows((list) => list.filter((_, i) => i !== index))}><Trash2 /></Button> : null}
          </div>
        ))}
      </div>
      {canEdit ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setRows([...rows, { name: '', groupName: '', level: '', weight: 0, kind: 'PREFERRED', interviewOnly: false }])}><Plus />{t('Thêm tiêu chí')}</Button>
          {actions}
        </div>
      ) : null}
      {rows.length ? <p className="text-muted-foreground mt-3 text-xs">{t('Tiêu chí "Chỉ PV" (giao tiếp, thái độ...) chỉ chấm trong phiếu đánh giá phỏng vấn; AI chấm CV trên các tiêu chí còn lại.')}</p> : null}
    </>
  );
}
