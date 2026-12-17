import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FormDialog, type Field, type FormValues } from '@/components/data/form';
import { useAction, useFetch } from '@/lib/hooks';
import { arrangeFields, splitValues, usePeopleOptions, usesPeople } from '@/lib/request-fields';
import { absenceGroup } from './groups/absence';
import { attendanceGroup } from './groups/attendance';
import { hrGroup } from './groups/hr';
import { proposalGroup } from './groups/proposal';
import type { ActiveType } from './groups/types';

// Một nút Tạo đơn từ cho mọi loại: mỗi nhóm đơn đưa vào loại đơn, ô nhập và cách gửi của mình.
export function CreateRequest({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate();
  const [draft, setDraft] = useState<FormValues>({});
  const { data } = useFetch<ActiveType[]>(open ? '/request-types/active' : null);
  const context = { open, draft, types: data ?? [] };
  // Gọi hook của từng nhóm theo thứ tự cố định.
  const forms = [absenceGroup.useCreate(context), attendanceGroup.useCreate(context), hrGroup.useCreate(context), proposalGroup.useCreate(context)];
  const selected = forms.map((f) => f.selected).find(Boolean);
  const redirect = selected && 'redirect' in selected ? selected.redirect : null;
  const form = selected && !('redirect' in selected) ? selected : null;

  // OT và Onsite có form riêng (chọn người, địa điểm) nên chọn là chuyển sang trang đó.
  useEffect(() => {
    if (open && redirect) navigate(redirect);
  }, [open, redirect, navigate]);

  const people = usePeopleOptions(usesPeople(form?.layout));
  const send = async (v: FormValues) => {
    const { values, extra } = await splitValues(form!.layout, v);
    return form!.submit(values, extra);
  };
  const create = useAction(send, {
    refresh: ['/lvo', '/att', '/home', '/resignations', '/proposals'],
    success: form?.success ?? 'Đã gửi đơn, người duyệt sẽ nhận thông báo.',
    onDone: () => onOpenChange(false),
  });

  const fields: Field[] = [
    { name: 'type', label: 'Loại đơn', type: 'select', required: true, options: forms.flatMap((f) => f.options), placeholder: 'Chọn loại đơn' },
    ...forms.flatMap((f) => f.fields),
    { name: 'reason', label: form?.reasonLabel ?? 'Lý do', type: 'textarea', required: true, when: (v) => Boolean(v.type) },
    ...forms.flatMap((f) => f.tail ?? []),
  ];

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Tạo đơn từ"
      submitLabel="Gửi đơn"
      busy={create.isPending}
      initial={Object.assign({}, ...forms.map((f) => f.initial))}
      onChange={setDraft}
      fields={form ? arrangeFields(form.base, form.layout, fields, people) : fields}
      onSubmit={(v) => form && create.mutate(v)}
    >
      {form?.note ? <p className="tone-good rounded-lg px-3 py-2 text-sm">{form.note}</p> : null}
      {form?.extra}
    </FormDialog>
  );
}
