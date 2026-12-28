import { t } from '@i18n';
import { FormDialog } from '@/components/data/form';
import { DataBlock } from '@/components/data/page';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { useAction, useFetch } from '@/lib/hooks';
import type { FormSchema } from '@form';
import { editedAnswersOf, editValues, formFields } from './requests/form/create-form';
import { toValues } from './requests/form/schema-fields';
import { useLookups } from './requests/form/SchemaForm';

interface EditForm {
  form: FormSchema;
  answers: Record<string, unknown>;
}

// Sửa yêu cầu Onsite đang chờ theo đúng form lúc gửi, gồm cả trường HR thêm; người đi cùng đổi ở Người tham gia.
export function EditOnsite({ id, onClose }: { id: number; onClose: () => void }) {
  const query = useFetch<EditForm>(`/lvo/onsite/${id}/form`);
  if (!query.data) {
    return (
      <Dialog open onOpenChange={onClose}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('Sửa đơn công tác')}</DialogTitle>
            <DialogDescription className="sr-only">{t('Đang tải biểu mẫu của yêu cầu')}</DialogDescription>
          </DialogHeader>
          <DataBlock query={query}>{() => null}</DataBlock>
        </DialogContent>
      </Dialog>
    );
  }
  return <EditDialog id={id} data={query.data} onClose={onClose} />;
}

function EditDialog({ id, data, onClose }: { id: number; data: EditForm; onClose: () => void }) {
  const lookups = useLookups(data.form);
  // Ô File để trống là giữ file đã gửi.
  const fields = formFields(data.form, lookups).map((f) => (f.type === 'files' && data.answers[f.name.slice(2)] !== undefined ? { ...f, help: t('Để trống để giữ tệp đã gửi; chọn tệp mới để thay.') } : f));
  const save = useAction(async (values: Record<string, unknown>) => api.put(`/lvo/onsite/${id}`, { answers: await editedAnswersOf(data.form, values, data.answers) }), {
    refresh: ['/lvo', '/home'],
    success: t('Đã lưu yêu cầu.'),
    onDone: onClose,
  });
  return (
    <FormDialog
      open
      onOpenChange={onClose}
      title={t('Sửa đơn công tác')}
      wide
      busy={save.isPending}
      initial={editValues(toValues(data.form, data.answers))}
      fields={fields}
      onSubmit={(values) => save.mutate(values)}
    />
  );
}
