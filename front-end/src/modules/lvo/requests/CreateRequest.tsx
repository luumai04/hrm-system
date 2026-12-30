import { useMemo, useState } from 'react';
import { t } from '@i18n';
import { FormDialog, type Field, type FormValues } from '@/components/data/form';
import { useAction, useFetch } from '@/lib/hooks';
import { absenceGroup } from './groups/absence';
import { attendanceGroup } from './groups/attendance';
import { hrGroup } from './groups/hr';
import { locationGroup } from './groups/location';
import { proposalGroup } from './groups/proposal';
import type { ActiveType } from './groups/types';
import { answersOf, formFields } from './form/create-form';
import { useLookups } from './form/SchemaForm';

const NO_FORM = { fields: [] };

// Mở sẵn một loại đơn với các tham số điền sẵn (ví dụ đề xuất điều chỉnh từ ngày đang xem ở Công của tôi).
export interface Preset {
  base: string;
  params: Record<string, unknown>;
}

// Một nút Tạo đơn từ cho mọi loại: mỗi nhóm đơn đưa vào loại đơn, ô nhập và cách gửi của mình.
export function CreateRequest({ open, onOpenChange, title = t('Tạo đơn từ'), preset }: { open: boolean; onOpenChange: (open: boolean) => void; title?: string; preset?: Preset }) {
  const [draft, setDraft] = useState<FormValues>({});
  const { data, isLoading } = useFetch<ActiveType[]>(open ? '/request-types/active' : null);
  const context = { open, draft, types: data ?? [] };
  // Gọi hook của từng nhóm theo thứ tự cố định.
  const forms = [absenceGroup.useCreate(context), locationGroup.useCreate(context), attendanceGroup.useCreate(context), hrGroup.useCreate(context), proposalGroup.useCreate(context)];
  // Chọn sẵn loại hệ thống của đơn gốc và điền các ô theo tham số đã gắn của form.
  const presetPatch = useMemo(() => {
    const type = preset && data?.find((item) => item.base === preset.base && item.isSystem);
    if (!preset || !type?.binding) return undefined;
    const fill = Object.entries(preset.params).flatMap(([param, value]) => (value === undefined || value === null || !type.binding![param] ? [] : [[`f_${type.binding![param]}`, String(value)]]));
    return { type: `rt:${type.id}`, ...Object.fromEntries(fill) };
  }, [preset, data]);
  const selected = forms.map((f) => f.selected).find(Boolean) ?? null;
  // Chọn loại đơn thì điền giá trị mặc định vào các ô còn trống của form loại đó; ô đã nhập giữ nguyên khi đổi loại.
  const typeKey = String(draft.type ?? '');
  const defaults = useMemo(() => {
    const empty = ([key]: [string, unknown]) => draft[`f_${key}`] === undefined || draft[`f_${key}`] === '';
    const fill = Object.entries(selected?.defaults ?? {}).filter(empty);
    return fill.length ? Object.fromEntries(fill.map(([key, value]) => [`f_${key}`, value])) : undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typeKey, Boolean(selected)]);
  const patch = useMemo(() => (presetPatch || defaults ? { ...defaults, ...presetPatch } : undefined), [presetPatch, defaults]);
  // Mở từ một ngày hay một trang riêng (vd. Công của tôi, OT) thì chỉ chọn được các loại của đơn gốc đó.
  const allowed = preset ? new Set((data ?? []).filter((item) => item.base === preset.base).map((item) => `rt:${item.id}`)) : null;
  const shared = useLookups(selected?.form ?? NO_FORM);
  const lookups = { ...shared, ...selected?.lookups };

  const create = useAction(async (v: FormValues) => selected!.submit(await answersOf(selected!.form, v)), {
    refresh: ['/lvo', '/att', '/home', '/resignations', '/proposals', '/hr-services'],
    success: selected?.success ?? t('Đã gửi đơn, người duyệt sẽ nhận thông báo.'),
    onDone: () => onOpenChange(false),
  });

  // Chờ đủ loại đơn của mọi nhóm mới cho mở: danh sách dài thêm lúc đang mở thì ô chọn bị đóng lại.
  const loading = isLoading || forms.some((f) => f.loading);
  const types = loading ? [] : forms.flatMap((f) => f.options).filter((o) => !allowed || allowed.has(o.value));
  const fields: Field[] = [
    { name: 'type', label: t('Loại đơn'), type: 'select', required: true, options: types, placeholder: t('Chọn loại đơn') },
    ...forms.flatMap((f) => f.fields),
    ...(selected ? formFields(selected.form, lookups) : []),
  ];

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      patch={patch}
      submitLabel={t('Gửi đơn')}
      busy={create.isPending}
      initial={Object.assign({}, ...forms.map((f) => f.initial))}
      onChange={setDraft}
      fields={fields}
      onSubmit={(v) => selected && create.mutate(v)}
    >
      {selected?.note ? <p className="tone-info rounded-lg px-3 py-2 text-sm">{selected.note}</p> : null}
      {selected?.extra}
    </FormDialog>
  );
}
