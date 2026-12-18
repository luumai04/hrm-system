import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { toast } from 'sonner';
import { FieldRow, type Field, type FormValues } from '@/components/data/form';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { REQUEST_BASES } from '@/lib/labels';
import { customFields, previewFields, SYSTEM_ITEMS, type LayoutItem } from '@/lib/request-fields';
import { cn } from '@/lib/utils';
import { FieldsEditor } from './FieldsEditor';
import { EffectBinding } from './form/EffectBinding';
import { boundFields } from './form/effect-binding';
import { FormDesigner } from './form/FormDesigner';
import { SchemaForm } from './form/SchemaForm';
import { useDesign, type Design } from './form/use-design';
import { checkFormVersion } from '@form';
import type { Workflow } from './WorkflowsPage';

type Step = 'info' | 'fields' | 'flow' | 'preview';
const STEP_LABELS: Record<Step, string> = { info: 'Thông tin', fields: 'Trường trong đơn', flow: 'Quy trình duyệt', preview: 'Xem trước' };
const isEmpty = (v: unknown) => v === undefined || v === null || v === '';

interface Props {
  // Sửa loại đã có thì đi thẳng tới bước cần sửa và lưu ở bước nào cũng được.
  editing: boolean;
  // Loại đang sửa; null là loại mới.
  typeId: number | null;
  fields: Field[];
  initial: FormValues;
  initialLayout: LayoutItem[];
  workflows: Workflow[];
  busy?: boolean;
  onClose: () => void;
  // design chỉ có với đơn gốc đã chuyển sang form HR tự dựng; khi đó layout cũ không dùng.
  onSave: (values: FormValues, layout: LayoutItem[], design: Design | null) => void;
}

// Cấp duyệt của quy trình đang chọn, kèm cảnh báo khi điều kiện rẽ nhánh không tính được cho loại đơn này.
function Approvers({ workflow, base, hasMoney }: { workflow?: Workflow; base: string; hasMoney: boolean }) {
  if (!workflow) return <p className="text-muted-foreground text-sm">Chưa chọn quy trình duyệt.</p>;
  const uses = (field: 'days' | 'amount') => workflow.levels.some((l) => l.when?.field === field);
  const warnings = [
    uses('amount') && !hasMoney ? 'Quy trình có cấp theo số tiền nhưng loại đơn chưa có trường số tiền, nên cấp đó luôn áp dụng.' : null,
    uses('days') && base !== 'leave' ? 'Điều kiện theo số ngày chỉ tính được cho đơn nghỉ, nên cấp đó luôn áp dụng.' : null,
  ];
  return (
    <div className="space-y-2">
      <ol className="space-y-1 text-sm">
        {workflow.summary.map((names, index) => (
          <li key={index}>
            <span className="font-medium">Cấp {index + 1}:</span> {names}
          </li>
        ))}
      </ol>
      {warnings.map((w) => (w ? <p key={w} className="tone-warn rounded-lg px-3 py-2 text-sm">{w}</p> : null))}
    </div>
  );
}

// Tạo, sửa loại đơn theo 4 bước (chủ dự án chốt 18/12/2026): thông tin và đơn gốc, trường, quy trình, xem trước.
export function RequestTypeDialog({ editing, typeId, fields, initial, initialLayout, workflows, busy, onClose, onSave }: Props) {
  const [values, setValues] = useState<FormValues>(initial);
  const [layout, setLayout] = useState(initialLayout);
  const [index, setIndex] = useState(0);
  const [reached, setReached] = useState(0);

  const base = String(values.base ?? '');
  const { enabled: designed, design, setDesign, spec, loading, failed } = useDesign(base, typeId);
  const hasMoney = designed ? Boolean(design?.form.fields.some((f) => f.type === 'money')) : customFields(layout).some((f) => f.type === 'money');
  const formIssue = designed && design && spec ? checkFormVersion({ ...design }, spec)[0] : undefined;
  // Cập nhật hồ sơ gửi từ trang hồ sơ, không có form tạo đơn để thêm trường hay xem trước.
  const steps: Step[] = base === 'profile' ? ['info', 'flow'] : ['info', 'fields', 'flow', 'preview'];
  const step = steps[Math.min(index, steps.length - 1)]!;
  const last = index >= steps.length - 1;
  const systemLabels = (SYSTEM_ITEMS[base] ?? []).map((s) => s.label).join(', ');
  const systemNote = systemLabels ? `Trường hệ thống: ${systemLabels}.` : '';

  const visible = fields.filter((f) => !f.when || f.when(values));
  const shown = (of: Step) =>
    visible.filter((f) => (of === 'flow') === (f.name === 'workflowId')).map((f) => (f.name === 'base' && systemNote ? { ...f, help: systemNote } : f));
  const workflow = workflows.find((w) => String(w.id) === String(values.workflowId ?? '')) ?? (base === 'leave' ? workflows.find((w) => w.defaultFor === 'leave') : undefined);

  const go = (next: number) => {
    setIndex(next);
    setReached((r) => Math.max(r, next));
  };
  const advance = () => {
    const missing = step === 'info' || step === 'flow' ? shown(step).find((f) => f.required && isEmpty(values[f.name])) : undefined;
    if (missing) return toast.error(`Vui lòng nhập ${missing.label}.`);
    if (step === 'fields' && !designed && customFields(layout).some((f) => !f.label.trim())) return toast.error('Vui lòng nhập tên trường.');
    if (step === 'fields' && formIssue) return toast.error(formIssue.message);
    go(index + 1);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!editing && !last) advance();
    else save();
  };
  const save = () => {
    if (formIssue) return toast.error(formIssue.message);
    onSave(values, layout, designed ? design : null);
  };
  // Đang gõ tên trường mà bấm Enter thì không lưu hay chuyển bước.
  const keepEnter = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault();
  };

  const controls = (of: Step) => (
    <div className="grid gap-3 sm:grid-cols-2">
      {shown(of).map((field) => (
        <FieldRow key={`${field.name}-${field.label}`} field={field} value={values[field.name]} onChange={(value) => setValues((v) => ({ ...v, [field.name]: value }))} />
      ))}
    </div>
  );

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className={cn('max-h-[90dvh] overflow-y-auto', designed && step === 'fields' ? 'sm:max-w-5xl' : 'sm:max-w-2xl')}>
        <form onSubmit={submit} className="min-w-0 space-y-4">
          <DialogHeader>
            <DialogTitle>{editing ? 'Sửa loại đơn' : 'Thêm loại đơn'}</DialogTitle>
            <DialogDescription className="sr-only">
              Bước {index + 1} trên {steps.length}: {STEP_LABELS[step]}
            </DialogDescription>
          </DialogHeader>
          <ol className="flex flex-wrap gap-1 border-b pb-2">
            {steps.map((s, i) => (
              <li key={s}>
                <button
                  type="button"
                  aria-current={s === step ? 'step' : undefined}
                  disabled={!editing && i > reached}
                  onClick={() => go(i)}
                  className={cn('rounded-md px-2.5 py-1 text-sm font-medium disabled:opacity-50', s === step ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted')}
                >
                  {i + 1}. {STEP_LABELS[s]}
                </button>
              </li>
            ))}
          </ol>

          {step === 'info' ? (
            <>
              {editing && base ? (
                <p className="bg-muted rounded-lg px-3 py-2 text-sm">
                  Đơn gốc: <b>{REQUEST_BASES[base]}</b>. {systemNote}
                </p>
              ) : null}
              {controls('info')}
            </>
          ) : null}
          {step === 'fields' ? (
            designed ? (
              <div onKeyDown={keepEnter} className="space-y-6">
                {loading ? <p className="text-muted-foreground text-sm">Đang tải form...</p> : null}
                {failed ? <p role="alert" className="text-destructive text-sm">Không tải được form của loại đơn. Hãy đóng và thử lại.</p> : null}
                {design && spec ? (
                  <>
                    <FormDesigner value={design.form} onChange={(form) => setDesign({ ...design, form })} bound={boundFields(spec, design.binding)} />
                    <EffectBinding spec={spec} form={design.form} binding={design.binding} effectConfig={design.effectConfig} onChange={(next) => setDesign({ ...design, ...next })} />
                  </>
                ) : null}
              </div>
            ) : (
              <div onKeyDown={keepEnter}>
                <FieldsEditor key={base} base={base} value={layout} onChange={setLayout} />
              </div>
            )
          ) : null}
          {step === 'flow' ? (
            <>
              {controls('flow')}
              <Approvers workflow={workflow} base={base} hasMoney={hasMoney} />
            </>
          ) : null}
          {step === 'preview' ? (
            <div className="space-y-4">
              <section className="space-y-3 rounded-lg border p-3" aria-label="Form người gửi sẽ thấy">
                <h3 className="font-semibold">{String(values.name ?? '') || 'Loại đơn'}</h3>
                {values.description ? <p className="text-muted-foreground text-sm">{String(values.description)}</p> : null}
                <div inert className="space-y-3">
                  {designed && design ? (
                    <SchemaForm form={design.form} values={{}} onChange={() => {}} />
                  ) : (
                    previewFields(base, layout).map((field) => <FieldRow key={field.name} field={field} value={undefined} onChange={() => {}} />)
                  )}
                </div>
              </section>
              <section className="space-y-2">
                <h3 className="font-semibold">Người duyệt</h3>
                <Approvers workflow={workflow} base={base} hasMoney={hasMoney} />
              </section>
            </div>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Hủy
            </Button>
            {index > 0 ? (
              <Button type="button" variant="outline" onClick={() => go(index - 1)}>
                Quay lại
              </Button>
            ) : null}
            {editing && !last ? (
              <Button key="next" type="button" variant="outline" onClick={advance}>
                Tiếp tục
              </Button>
            ) : null}
            {editing || last ? (
              <Button key="save" type="submit" disabled={busy}>
                Lưu
              </Button>
            ) : (
              <Button key="continue" type="submit">
                Tiếp tục
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
