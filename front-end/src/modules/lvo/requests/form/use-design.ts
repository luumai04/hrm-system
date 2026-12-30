import { useEffect, useState } from 'react';
import { useFetch } from '@/lib/hooks';
import type { Binding, EffectSpec, FormSchema } from '@form';
import { REQUEST_BASES, type RequestKind } from '@request-bases';

// Loại nghỉ là bảng riêng của LVO nên form của nó đọc ở API của LVO.
const templatePath = (base: string) => (base === 'leave' ? '/lvo/types/form-template' : `/request-types/form-template/${base}`);
const currentPath = (base: string, typeId: number) => (base === 'leave' ? `/lvo/types/${typeId}/form` : `/request-types/${typeId}/form`);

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
export function useDesign(base: RequestKind, typeId: number | null) {
  const enabled = REQUEST_BASES[base].hasForm;
  const template = useFetch<Template | null>(enabled ? templatePath(base) : null);
  const current = useFetch<Current | null>(enabled && typeId ? currentPath(base, typeId) : null);
  const [design, setDesign] = useState<Design | null>(null);
  const [saved, setSaved] = useState<Design | null>(null);
  const ready = enabled && !template.isLoading && (!typeId || !current.isLoading);

  // Bản vừa tải, vừa lưu hoặc vừa khôi phục: mốc để biết còn thay đổi chưa lưu.
  const markSaved = (next: Design) => {
    setDesign(next);
    setSaved(next);
  };

  useEffect(() => {
    if (!ready || design) return;
    const source = current.data ?? template.data;
    if (source) markSaved({ form: source.form, binding: source.binding, effectConfig: source.effectConfig });
  }, [ready, design, current.data, template.data]);

  return { enabled, design, setDesign, markSaved, changed: JSON.stringify(design) !== JSON.stringify(saved), reset: () => setDesign(saved), spec: template.data?.spec ?? null, loading: enabled && !design && !template.isError && !current.isError, failed: template.isError || current.isError };
}
