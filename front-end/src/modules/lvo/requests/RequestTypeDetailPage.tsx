import { ArrowLeft } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import { toast } from 'sonner';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ConfirmDialog, FieldRow, type Field, type FormValues } from '@/components/data/form';
import { DataBlock, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { REQUEST_BASES } from '@/lib/labels';
import { checkFormVersion } from '@form';
import { EffectBinding } from './form/EffectBinding';
import { boundFields } from './form/effect-binding';
import { FormDesigner } from './form/FormDesigner';
import { useDesign, type Design } from './form/use-design';
import type { RequestKind } from './model';
import { TypeTag } from './RequestTypesPage';
import { infoFields, infoValues, leaveBody, requestBody, workflowField } from './type-form';
import type { LeaveType, RequestType } from './types-admin';
import type { Workflow } from './WorkflowsPage';

const LIST = '/don-tu/loai-don';

// Trang chi tiết một loại đơn (chủ dự án chốt 22/12/2026): Thông tin, Form, Liên kết, Quy trình duyệt.
export function RequestTypeDetailPage() {
  const { kind, id } = useParams();
  const leave = kind === 'nghi';
  const list = useFetch<(LeaveType | RequestType)[]>(leave ? '/lvo/types' : '/request-types');
  const workflows = useFetch<Workflow[]>('/approval-workflows');
  const type = list.data?.find((t) => t.id === Number(id));
  // Trang chỉ cho HR và Admin: người không có quyền quy trình duyệt nhận lỗi quyền từ API thay vì thấy form sửa.
  const query = {
    data: list.data && workflows.data ? (type ?? null) : undefined,
    isLoading: list.isLoading || workflows.isLoading,
    error: list.error ?? workflows.error,
    refetch: () => Promise.all([list.refetch(), workflows.refetch()]),
  };
  return (
    <DataBlock query={query}>
      {(found) =>
        found ? (
          <Detail key={`${kind}-${found.id}`} type={found} leave={leave} workflows={workflows.data ?? []} />
        ) : (
          <Panel>
            <p className="text-sm">Không tìm thấy loại đơn này, có thể đã bị xóa.</p>
            <Button asChild variant="outline" size="sm" className="mt-3">
              <Link to={LIST}>Về danh sách loại đơn</Link>
            </Button>
          </Panel>
        )
      }
    </DataBlock>
  );
}

function Detail({ type, leave, workflows }: { type: LeaveType | RequestType; leave: boolean; workflows: Workflow[] }) {
  const navigate = useNavigate();
  const base: RequestKind = leave ? 'leave' : (type as RequestType).base;
  const path = leave ? `/lvo/types/${type.id}` : `/request-types/${type.id}`;
  const refresh = ['/lvo/types', '/request-types', '/approval-workflows'];
  const [values, setValues] = useState<FormValues>(infoValues(type));
  const [removing, setRemoving] = useState(false);
  const designed = useDesign(base, type.id);
  const active = type.status === 'ACTIVE';

  const save = useAction(() => (leave ? api.put(path, leaveBody(values)) : api.put(path, requestBody(type as RequestType, values))), { refresh, success: 'Đã lưu loại đơn.' });
  const toggle = useAction(
    () => {
      const status = active ? 'INACTIVE' : 'ACTIVE';
      return leave ? api.post(`${path}/status`, { status }) : api.put(path, requestBody(type as RequestType, { status }));
    },
    { refresh, success: active ? 'Đã ngừng dùng loại đơn.' : 'Đã dùng lại loại đơn.' },
  );
  const remove = useAction(() => api.delete(path), { refresh, success: 'Đã xóa loại đơn.', onDone: () => navigate(LIST) });

  const defaultLeave = workflows.find((w) => w.defaultFor === 'leave')?.name ?? 'Quy trình mặc định';
  const workflow = workflows.find((w) => String(w.id) === String(values.workflowId ?? '')) ?? (leave ? workflows.find((w) => w.defaultFor === 'leave') : undefined);
  const flowField = workflowField(leave, workflows.map((w) => ({ value: String(w.id), label: w.name })), defaultLeave);
  const hasForm = designed.enabled;

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="-ml-2 mb-2">
        <Link to={LIST}>
          <ArrowLeft />
          Loại đơn
        </Link>
      </Button>
      <PageHeader
        title={type.name}
        note={
          <span className="flex flex-wrap items-center gap-2">
            <TypeTag row={{ isSystem: type.isSystem, base }} />
            <StatusBadge code={type.status} label={active ? 'Hoạt động' : undefined} />
            <span className="text-muted-foreground">
              Mã <span className="code">{type.code}</span> · Đơn gốc {REQUEST_BASES[base]}
            </span>
          </span>
        }
        actions={
          <>
            {type.isSystem ? null : (
              <Button variant="outline" disabled={toggle.isPending} onClick={() => toggle.mutate()}>
                {active ? 'Ngừng dùng' : 'Dùng lại'}
              </Button>
            )}
            {type.deletable ? (
              <Button variant="outline" className="text-destructive" onClick={() => setRemoving(true)}>
                Xóa
              </Button>
            ) : null}
          </>
        }
      />
      {type.isSystem ? <p className="tone-good mb-4 rounded-lg px-3 py-2 text-sm">Loại gốc của đơn gốc {REQUEST_BASES[base]}: luôn dùng được, không ngừng và không xóa. Đơn cũ và đơn không chọn loại thuộc loại này.</p> : null}
      {!type.isSystem && !type.deletable ? <p className="bg-muted mb-4 rounded-lg px-3 py-2 text-sm">Loại này đã có đơn sử dụng nên không xóa được, chỉ ngừng dùng để giữ lịch sử.</p> : null}

      <Tabs defaultValue="info">
        <TabsList className="max-w-full overflow-x-auto">
          <TabsTrigger value="info">Thông tin</TabsTrigger>
          {hasForm ? <TabsTrigger value="form">Form</TabsTrigger> : null}
          {hasForm ? <TabsTrigger value="link">Liên kết</TabsTrigger> : null}
          <TabsTrigger value="flow">Quy trình duyệt</TabsTrigger>
        </TabsList>
        <TabsContent value="info">
          <Panel>
            <Controls fields={infoFields(leave)} values={values} onChange={setValues} />
            <SaveBar busy={save.isPending} onSave={() => save.mutate()} />
          </Panel>
        </TabsContent>
        {hasForm ? (
          <TabsContent value="form">
            <FormTab typeId={type.id} leave={leave} designed={designed} />
          </TabsContent>
        ) : null}
        {hasForm ? (
          <TabsContent value="link">
            <LinkTab typeId={type.id} leave={leave} designed={designed} />
          </TabsContent>
        ) : null}
        <TabsContent value="flow">
          <Panel>
            <Controls fields={[flowField]} values={values} onChange={setValues} />
            <div className="mt-4">
              <Approvers workflow={workflow} base={base} hasMoney={Boolean(designed.design?.form.fields.some((f) => f.type === 'money'))} />
            </div>
            <SaveBar busy={save.isPending} onSave={() => save.mutate()} />
          </Panel>
        </TabsContent>
      </Tabs>

      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title="Xóa loại đơn"
        description={`Xóa hẳn loại "${type.name}" cùng các phiên bản form của nó. Loại này chưa có đơn nào nên không ảnh hưởng dữ liệu cũ.`}
        confirmLabel="Xóa"
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </>
  );
}

function Controls({ fields, values, onChange }: { fields: Field[]; values: FormValues; onChange: (next: FormValues) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {fields
        .filter((f) => !f.when || f.when(values))
        .map((field) => (
          <FieldRow key={field.name} field={field} value={values[field.name]} onChange={(value) => onChange({ ...values, [field.name]: value })} />
        ))}
    </div>
  );
}

function SaveBar({ busy, onSave, disabled }: { busy: boolean; onSave: () => void; disabled?: boolean }) {
  return (
    <div className="mt-4 flex justify-end">
      <Button disabled={busy || disabled} onClick={onSave}>
        Lưu
      </Button>
    </div>
  );
}

type Designed = ReturnType<typeof useDesign>;
const formPath = (leave: boolean, typeId: number) => (leave ? `/lvo/types/${typeId}/form` : `/request-types/${typeId}/form`);

// Lưu form là thêm phiên bản mới; đơn đã gửi giữ phiên bản lúc gửi.
function useSaveDesign(leave: boolean, typeId: number, design: Design | null, success: string) {
  return useAction(() => api.put(formPath(leave, typeId), design), { refresh: [formPath(leave, typeId), '/lvo/types', '/request-types'], success });
}

function DesignState({ designed }: { designed: Designed }) {
  if (designed.failed) return <p role="alert" className="text-destructive text-sm">Không tải được form của loại đơn. Hãy tải lại trang.</p>;
  return designed.loading ? <p className="text-muted-foreground text-sm">Đang tải form...</p> : null;
}

// Đang gõ tên trường mà bấm Enter thì không gửi gì.
const keepEnter = (event: KeyboardEvent) => {
  if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault();
};

function FormTab({ typeId, leave, designed }: { typeId: number; leave: boolean; designed: Designed }) {
  const { design, setDesign, spec } = designed;
  const issues = design && spec ? checkFormVersion({ ...design }, spec) : [];
  const issue = issues[0];
  const save = useSaveDesign(leave, typeId, design, 'Đã lưu phiên bản form mới.');
  return (
    <div className="space-y-4" onKeyDown={keepEnter}>
      <Panel>
        <DesignState designed={designed} />
        {design && spec ? (
          <>
            <FormDesigner value={design.form} onChange={(form) => setDesign({ ...design, form })} bound={boundFields(spec, design.binding)} issues={issues} />
            {issue ? <p role="alert" className="text-destructive mt-3 text-sm">{issue.message}</p> : null}
            <SaveBar busy={save.isPending} disabled={Boolean(issue)} onSave={() => (issue ? toast.error(issue.message) : save.mutate())} />
          </>
        ) : null}
      </Panel>
      <Versions typeId={typeId} leave={leave} onRestored={setDesign} />
    </div>
  );
}

function LinkTab({ typeId, leave, designed }: { typeId: number; leave: boolean; designed: Designed }) {
  const { design, setDesign, spec } = designed;
  const blocked = !design || !spec || checkFormVersion({ ...design }, spec).length > 0;
  const save = useSaveDesign(leave, typeId, design, 'Đã lưu liên kết.');
  return (
    <Panel>
      <DesignState designed={designed} />
      {design && spec ? (
        <>
          <EffectBinding spec={spec} form={design.form} binding={design.binding} effectConfig={design.effectConfig} onChange={(next) => setDesign({ ...design, ...next })} />
          <SaveBar busy={save.isPending} disabled={blocked} onSave={() => save.mutate()} />
        </>
      ) : null}
    </Panel>
  );
}

interface Version {
  version: number;
  fieldCount: number;
  createdByName: string;
  createdAt: string;
}

function Versions({ typeId, leave, onRestored }: { typeId: number; leave: boolean; onRestored: (design: Design) => void }) {
  const path = `${formPath(leave, typeId)}/versions`;
  const versions = useFetch<Version[]>(path);
  const restore = useAction((version: number) => api.post<Design>(`${path}/${version}/restore`), {
    refresh: [formPath(leave, typeId)],
    success: 'Đã khôi phục thành phiên bản mới.',
    onDone: (row: Design) => onRestored({ form: row.form, binding: row.binding, effectConfig: row.effectConfig }),
  });
  return (
    <Panel title="Lịch sử phiên bản">
      <DataBlock query={versions}>
        {(rows) => (
          <DataTable
            rows={rows}
            rowKey={(r) => r.version}
            empty="Chưa có phiên bản nào."
            columns={[
              { header: 'Phiên bản', cell: (r) => <span className="num">{r.version}</span>, width: '96px' },
              { header: 'Số trường', cell: (r) => <span className="num">{r.fieldCount}</span> },
              { header: 'Người lưu', cell: (r) => r.createdByName, primary: true },
              { header: 'Lúc lưu', cell: (r) => <span className="num">{fmtDateTime(r.createdAt)}</span> },
            ]}
            actions={(r) =>
              r.version === rows[0]?.version ? (
                <span className="text-muted-foreground text-xs">Đang dùng</span>
              ) : (
                <Button size="sm" variant="ghost" disabled={restore.isPending} onClick={() => restore.mutate(r.version)}>
                  Khôi phục
                </Button>
              )
            }
          />
        )}
      </DataBlock>
    </Panel>
  );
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
      <h3 className="text-sm font-semibold">Người duyệt</h3>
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
