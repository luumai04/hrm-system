import { useEffect, useState } from 'react';
import { useFetch } from '@/lib/hooks';
import type { Binding, EffectSpec, FormSchema } from '@form';

// Đơn gốc đã chuyển sang form HR tự dựng (khớp FORM_BASES ở back-end); thêm dần từng đơn gốc.
export const FORM_BASES = ['proposal', 'resignation', 'late-early', 'adjustment', 'shift-change', 'ot', 'onsite'];

export interface Design {
  form: FormSchema;
  binding: Binding;
  effectConfig: Record<string, string>;
}
interface Template extends Design {
  spec: EffectSpec;
}
interface Current extends Design {
  version: number;
}

// Form đang dựng của một loại đơn: loại đã có thì lấy phiên bản hiện hành, loại mới thì lấy form mặc định của đơn gốc.
export function useDesign(base: string, typeId: number | null) {
  const enabled = FORM_BASES.includes(base);
  const template = useFetch<Template | null>(enabled ? `/request-types/form-template/${base}` : null);
  const current = useFetch<Current | null>(enabled && typeId ? `/request-types/${typeId}/form` : null);
  const [design, setDesign] = useState<Design | null>(null);
  const ready = enabled && !template.isLoading && (!typeId || !current.isLoading);

  useEffect(() => {
    if (!ready || design) return;
    const source = current.data ?? template.data;
    if (source) setDesign({ form: source.form, binding: source.binding, effectConfig: source.effectConfig });
  }, [ready, design, current.data, template.data]);

  return { enabled, design, setDesign, spec: template.data?.spec ?? null, loading: enabled && !design && !template.isError && !current.isError, failed: template.isError || current.isError };
}
