import { useState } from 'react';
import { t } from '@i18n';
import type { FormValues } from '@/components/data/form';
import { SchemaForm } from './SchemaForm';
import { FormBuilder, type BoundField } from './FormBuilder';
import type { FormSchema, Issue } from '@form';

// Trình dựng và form xem trước cạnh nhau: HR thấy ngay nhân viên sẽ điền gì.
export function FormDesigner({ value, onChange, bound, issues }: { value: FormSchema; onChange: (form: FormSchema) => void; bound?: Record<string, BoundField>; issues?: Issue[] }) {
  const [sample, setSample] = useState<FormValues>({});
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <FormBuilder value={value} onChange={onChange} bound={bound} issues={issues} />
      <section aria-label={t('Xem trước')} className="space-y-2">
        <h3 className="text-sm font-semibold">{t('Xem trước')}</h3>
        <div className="bg-muted/30 rounded-lg border p-3">
          {value.fields.length ? <SchemaForm form={value} values={sample} onChange={setSample} /> : <p className="text-muted-foreground text-sm">{t('Thêm trường để xem biểu mẫu.')}</p>}
        </div>
      </section>
    </div>
  );
}
