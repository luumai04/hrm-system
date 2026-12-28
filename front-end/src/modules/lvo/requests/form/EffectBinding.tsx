import { Wand2 } from 'lucide-react';
import { useId } from 'react';
import { t } from '@i18n';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { candidates, checkFormVersion, suggestBinding, type Binding, type EffectSpec, type FormSchema } from '@form';
import { setParam } from './effect-binding';
import { FIELD_TYPE_LABELS } from './field-types';

const NONE = '__none__';
const DEFAULT = '__default__';

interface Props {
  spec: EffectSpec;
  form: FormSchema;
  binding: Binding;
  effectConfig: Record<string, string>;
  onChange: (next: { binding: Binding; effectConfig: Record<string, string> }) => void;
}

// Gắn trường của form với tham số của tính năng (effect) mà loại đơn gốc cần.
// Lỗi hiện ngay dưới từng tham số, dùng đúng luật mà server kiểm khi lưu.
export function EffectBinding({ spec, form, binding, effectConfig, onChange }: Props) {
  const scope = useId();
  const issues = checkFormVersion({ form, binding, effectConfig }, spec);
  const labelOf = (key: string) => form.fields.find((f) => f.key === key)?.label ?? key;
  const rowIssues = (key: string | undefined) => (key ? issues.filter((i) => i.field === key) : []);
  // Lỗi không thuộc trường nào (tham số bắt buộc chưa gắn, cấu hình sai) hiện chung ở cuối.
  const general = issues.filter((i) => !i.field || !Object.values(binding).includes(i.field));

  const set = (patch: Partial<{ binding: Binding; effectConfig: Record<string, string> }>) => onChange({ binding, effectConfig, ...patch });

  return (
    <section className="space-y-4" aria-label={t('Liên kết trường với tính năng')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground max-w-prose text-xs">{t('Mỗi tham số là thông tin mà tính năng của đơn này cần. Chọn trường trên biểu mẫu cung cấp thông tin đó. Tham số có dấu * bắt buộc phải gắn.')}</p>
        <Button type="button" size="sm" variant="outline" onClick={() => set({ binding: suggestBinding(form, spec, binding) })}>
          <Wand2 />{t('Gợi ý tự gắn')}
        </Button>
      </div>

      <ul className="divide-y rounded-lg border">
        {spec.params.map((param) => {
          const key = binding[param.name];
          const options = candidates(form, param, binding);
          const problems = rowIssues(key);
          const id = `${scope}-bind-${param.name}`;
          return (
            <li key={param.name} className="grid gap-2 px-3 py-2.5 sm:grid-cols-[1fr_16rem] sm:items-start">
              <div className="min-w-0">
                <Label htmlFor={id} className="font-medium">
                  {t(param.label)}
                  {param.required ? <span className="text-destructive"> *</span> : null}
                </Label>
                <p className="text-muted-foreground text-xs">
                  {t('Kiểu trường: {types}', { types: param.types.map((item) => FIELD_TYPE_LABELS[item]).join(t(' hoặc ')) })}
                  {param.values ? t('. Giá trị tính năng hiểu: {values}', { values: param.values.join(', ') }) : ''}
                </p>
              </div>
              <div className="space-y-1">
                <Select value={key ?? NONE} onValueChange={(v) => set({ binding: setParam(binding, param.name, v === NONE ? null : v) })} disabled={!options.length && !key}>
                  <SelectTrigger id={id} className="w-full" aria-invalid={problems.length > 0}>
                    <SelectValue placeholder={t('Chọn trường')} />
                  </SelectTrigger>
                  <SelectContent>
                    {!param.required || !key ? <SelectItem value={NONE}>{param.required ? t('Chưa gắn') : t('Không gắn')}</SelectItem> : null}
                    {key && !options.some((f) => f.key === key) ? <SelectItem value={key}>{t(labelOf(key))}</SelectItem> : null}
                    {options.map((f) => (
                      <SelectItem key={f.key} value={f.key}>{t(f.label)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {!options.length && !key ? <p className="text-muted-foreground text-xs">{t('Biểu mẫu chưa có trường phù hợp. Thêm trường kiểu {types} ở bước dựng biểu mẫu.', { types: param.types.map((item) => FIELD_TYPE_LABELS[item]).join(t(' hoặc ')) })}</p> : null}
                {problems.map((p) => (
                  <p key={p.message} role="alert" className="text-destructive text-xs">{p.message}</p>
                ))}
              </div>
            </li>
          );
        })}
      </ul>

      {spec.config?.length ? (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">{t('Cấu hình của tính năng')}</h3>
          {spec.config.map((config) => (
            <div key={config.name} className="grid gap-2 sm:grid-cols-[1fr_16rem] sm:items-center">
              <Label htmlFor={`${scope}-config-${config.name}`}>{t(config.label)}</Label>
              <Select value={effectConfig[config.name] ?? DEFAULT} onValueChange={(v) => set({ effectConfig: Object.fromEntries(Object.entries({ ...effectConfig, [config.name]: v }).filter(([, value]) => value !== DEFAULT)) })}>
                <SelectTrigger id={`${scope}-config-${config.name}`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={DEFAULT}>{t('Theo mặc định của công ty')}</SelectItem>
                  {config.values.map((value) => (
                    <SelectItem key={value} value={value}>{t(config.labels?.[value] ?? value)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ))}
        </div>
      ) : null}

      {general.length ? (
        <ul className="space-y-1" aria-label={t('Việc còn thiếu')}>
          {general.map((i) => (
            <li key={i.message} role="alert" className="text-destructive text-sm">{i.message}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
