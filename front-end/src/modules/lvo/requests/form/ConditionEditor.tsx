import { Plus, X } from 'lucide-react';
import { t } from '@i18n';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { isChoice, type Field, type FormSchema } from '@form';
import { conditionSources, fromCondition, newRule, operatorsFor, type ConditionDraft, type Operator, type Rule } from './builder-model';

const OPERATOR_LABELS: Record<Operator, string> = { '==': t('là'), '!=': t('không phải'), '>': t('lớn hơn'), '>=': t('từ'), '<': t('nhỏ hơn'), '<=': t('đến'), in: t('có chọn'), notin: t('không chọn') };
const labelOf = (op: Operator, type: Field['type']) => (type === 'number' || type === 'money' ? { '==': t('bằng'), '!=': t('khác'), '>': t('lớn hơn'), '>=': t('từ (lớn hơn hoặc bằng)'), '<': t('nhỏ hơn'), '<=': t('nhỏ hơn hoặc bằng'), in: '', notin: '' }[op] : OPERATOR_LABELS[op]);

function ValueInput({ source, rule, onChange }: { source: Field; rule: Rule; onChange: (value: Rule['value']) => void }) {
  if (isChoice(source.type)) {
    return (
      <Select value={String(rule.value)} onValueChange={onChange}>
        <SelectTrigger aria-label={t('Giá trị')} className="w-full">
          <SelectValue placeholder={t('Chọn')} />
        </SelectTrigger>
        <SelectContent>
          {source.options?.map((o) => (
            <SelectItem key={o.value} value={o.value}>{o.label || t('(chưa đặt tên)')}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }
  if (source.type === 'boolean') {
    return (
      <Select value={String(rule.value)} onValueChange={(v) => onChange(v === 'true')}>
        <SelectTrigger aria-label={t('Giá trị')} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="true">{t('Có')}</SelectItem>
          <SelectItem value="false">{t('Không')}</SelectItem>
        </SelectContent>
      </Select>
    );
  }
  return <Input aria-label={t('Giá trị')} type="number" value={String(rule.value)} onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))} />;
}

interface Props {
  form: FormSchema;
  field: Field;
  onChange: (draft: ConditionDraft | undefined) => void;
}

// "Chỉ hiện khi ...": một hoặc nhiều điều kiện trên các trường đứng trước, nối bằng "tất cả" hoặc "một trong".
export function ConditionEditor({ form, field, onChange }: Props) {
  const sources = conditionSources(form, field.key);
  const draft = field.visibleWhen ? fromCondition(field.visibleWhen) : null;

  if (field.visibleWhen && !draft) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm sm:col-span-2">
        <span>{t('Điều kiện hiện này được đặt ngoài trình dựng nên chỉ xóa được.')}</span>
        <Button type="button" size="sm" variant="outline" onClick={() => onChange(undefined)}>{t('Xóa điều kiện')}</Button>
      </div>
    );
  }

  if (!draft) {
    return (
      <div className="space-y-1 sm:col-span-2">
        <Button type="button" size="sm" variant="outline" disabled={!sources.length} onClick={() => onChange({ match: 'and', rules: [newRule(sources[0]!)] })}>
          <Plus />{t('Chỉ hiện khi...')}
        </Button>
        {!sources.length ? <p className="text-muted-foreground text-xs">{t('Cần có trường chọn, Có/Không hoặc số đứng trước trường này để đặt điều kiện.')}</p> : null}
      </div>
    );
  }

  const replace = (index: number, rule: Rule) => onChange({ ...draft, rules: draft.rules.map((r, i) => (i === index ? rule : r)) });
  const drop = (index: number) => onChange({ ...draft, rules: draft.rules.filter((_, i) => i !== index) });

  return (
    <fieldset className="space-y-2 sm:col-span-2">
      <legend className="text-sm font-medium">{t('Chỉ hiện khi')}</legend>
      {draft.rules.length > 1 ? (
        <Select value={draft.match} onValueChange={(match) => onChange({ ...draft, match: match as 'and' | 'or' })}>
          <SelectTrigger aria-label={t('Cách nối điều kiện')} className="w-full sm:w-72">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="and">{t('Tất cả điều kiện đều đúng')}</SelectItem>
            <SelectItem value="or">{t('Một trong các điều kiện đúng')}</SelectItem>
          </SelectContent>
        </Select>
      ) : null}
      {draft.rules.map((rule, index) => {
        // Trường nguồn đã bị bỏ hoặc đứng sau: vẫn hiện dòng để HR thấy và xóa.
        const source = sources.find((f) => f.key === rule.field);
        return (
          <div key={index} className="grid grid-cols-[1fr_auto] items-center gap-1.5 sm:grid-cols-[1fr_9rem_1fr_auto]">
            <Select
              value={rule.field}
              onValueChange={(key) => replace(index, newRule(sources.find((f) => f.key === key)!))}
            >
              <SelectTrigger aria-label={t('Trường so sánh')} className="w-full">
                <SelectValue placeholder={t('Chọn trường')} />
              </SelectTrigger>
              <SelectContent>
                {sources.map((f) => (
                  <SelectItem key={f.key} value={f.key}>{f.label || t('(chưa đặt tên)')}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button type="button" size="icon" variant="ghost" className="size-8 sm:order-last" aria-label={t('Bỏ điều kiện {index}', { index: index + 1 })} onClick={() => (draft.rules.length === 1 ? onChange(undefined) : drop(index))}>
              <X />
            </Button>
            {source ? (
              <>
                <Select value={rule.op} onValueChange={(op) => replace(index, { ...rule, op: op as Operator })}>
                  <SelectTrigger aria-label={t('Phép so sánh')} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {operatorsFor(source.type).map((op) => (
                      <SelectItem key={op} value={op}>{labelOf(op, source.type)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <ValueInput source={source} rule={rule} onChange={(value) => replace(index, { ...rule, value })} />
              </>
            ) : null}
          </div>
        );
      })}
      <Button type="button" size="sm" variant="outline" disabled={!sources.length} onClick={() => onChange({ ...draft, rules: [...draft.rules, newRule(sources[0]!)] })}>
        <Plus />{t('Thêm điều kiện')}
      </Button>
    </fieldset>
  );
}
