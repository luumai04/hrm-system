import { useState, type KeyboardEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { t } from '@i18n';
import { ConfirmDialog, FieldRow, type Field, type FormValues } from '@/components/data/form';
import { DataBlock, PageHeader, Panel, SaveBar, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import { useAction, useFetch } from '@/lib/hooks';
import { countChanges } from '@/lib/unsaved';
import { REQUEST_BASES } from '@request-bases';
import { checkFormVersion } from '@form';
import { EffectBinding } from './form/EffectBinding';
import { boundFields } from './form/effect-binding';
import { FormDesigner } from './form/FormDesigner';
import { useDesign, type Design } from './form/use-design';
import type { RequestKind } from './model';
import { TypeTag } from './RequestTypesPage';
import { infoFields, infoValues, leaveBody, requestBody } from './type-form';
import type { LeaveType, RequestType } from './types-admin';
import { WorkflowPanel, type Level } from './WorkflowEditor';

const LIST = '/cau-hinh/loai-don';
const TAB = 'data-[state=inactive]:hidden';

// Trang chi tiết một loại đơn (chủ dự án chốt 22/12/2026): Thông tin, Form, Liên kết, Quy trình duyệt.
export function RequestTypeDetailPage() {
  const { kind, id } = useParams();
  const leave = kind === 'nghi';
  const list = useFetch<(LeaveType | RequestType)[]>(leave ? '/lvo/types' : '/request-types');
  const type = list.data?.find((item) => item.id === Number(id));
  // Trang chỉ cho HR và Admin: người không có quyền quy trình duyệt nhận lỗi quyền từ API thay vì thấy form sửa.
  const query = { ...list, data: list.data ? (type ?? null) : undefined };
  return (
    <DataBlock query={query}>
      {(found) =>
        found ? (
          <Detail key={`${kind}-${found.id}`} type={found} leave={leave} />
        ) : (
          <Panel>
            <p className="text-sm">{t('Không tìm thấy loại đơn này, có thể đã bị xóa.')}</p>
            <Button asChild variant="outline" size="sm" className="mt-3">
              <Link to={LIST}>{t('Về danh sách loại đơn')}</Link>
            </Button>
          </Panel>
        )
      }
    </DataBlock>
  );
}

function Detail({ type, leave }: { type: LeaveType | RequestType; leave: boolean }) {
  const navigate = useNavigate();
  const { can } = useAuth();
  const base: RequestKind = leave ? 'leave' : (type as RequestType).base;
  const path = leave ? `/lvo/types/${type.id}` : `/request-types/${type.id}`;
  const refresh = ['/lvo/types', '/request-types'];
  const [values, setValues] = useState<FormValues>(infoValues(type));
  const [saved, setSaved] = useState<FormValues>(infoValues(type));
  const [removing, setRemoving] = useState(false);
  const designed = useDesign(base, type.id);
  const active = type.status === 'ACTIVE';

  const save = useAction(() => (leave ? api.put(path, leaveBody(values)) : api.put(path, requestBody(type as RequestType, values))), { refresh, success: t('Đã lưu loại đơn.'), onDone: () => setSaved(values) });
  const toggle = useAction(
    () => {
      const status = active ? 'INACTIVE' : 'ACTIVE';
      return leave ? api.post(`${path}/status`, { status }) : api.put(path, requestBody(type as RequestType, { status }));
    },
    { refresh, success: active ? t('Đã ngừng sử dụng loại đơn.') : t('Đã dùng lại loại đơn.') },
  );
  const remove = useAction(() => api.delete(path), { refresh, success: t('Đã xóa loại đơn.'), onDone: () => navigate(LIST) });

  const hasForm = designed.enabled;

  return (
    <>
      <PageHeader
        title={t(type.name)}
        back={LIST}
        note={
          <span className="flex flex-wrap items-center gap-2">
            <TypeTag row={{ isSystem: type.isSystem, base }} />
            <StatusBadge code={type.status} label={active ? t('Hoạt động') : undefined} />
            <span className="text-muted-foreground">
              {t('Mã')} <span className="code">{type.code}</span> {t('· Đơn gốc {shortLabel}', { shortLabel: t(REQUEST_BASES[base].shortLabel) })}
            </span>
          </span>
        }
        actions={
          <>
            {type.isSystem ? null : (
              <Button variant="outline" disabled={toggle.isPending} onClick={() => toggle.mutate()}>
                {active ? t('Ngừng sử dụng') : t('Dùng lại')}
              </Button>
            )}
            {type.deletable ? (
              <Button variant="outline" className="text-destructive" onClick={() => setRemoving(true)}>
                {t('Xóa')}
              </Button>
            ) : null}
          </>
        }
      />
      {type.isSystem ? <p className="bg-muted mb-4 rounded-lg px-3 py-2 text-sm">{t('Loại gốc của đơn gốc {shortLabel}: luôn dùng được, không ngừng và không xóa. Đơn cũ và đơn không chọn loại thuộc loại này.', { shortLabel: t(REQUEST_BASES[base].shortLabel) })}</p> : null}
      {!type.isSystem && !type.deletable ? <p className="bg-muted mb-4 rounded-lg px-3 py-2 text-sm">{t('Loại này đã có đơn sử dụng nên không xóa được, chỉ ngừng sử dụng để giữ lịch sử.')}</p> : null}

      <Tabs defaultValue="info">
        <TabsList className="max-w-full overflow-x-auto">
          <TabsTrigger value="info">{t('Thông tin')}</TabsTrigger>
          {hasForm ? <TabsTrigger value="form">{t('Biểu mẫu')}</TabsTrigger> : null}
          {hasForm ? <TabsTrigger value="link">{t('Liên kết')}</TabsTrigger> : null}
          <TabsTrigger value="flow">{t('Quy trình duyệt')}</TabsTrigger>
        </TabsList>
        {/* forceMount: đổi tab không làm mất phần đang sửa ở tab khác. */}
        <TabsContent value="info" forceMount className={TAB}>
          <Panel>
            <Controls fields={infoFields(leave)} values={values} onChange={setValues} />
          </Panel>
          <SaveBar changes={countChanges(values, saved)} busy={save.isPending} onSave={() => save.mutate()} onReset={() => setValues(saved)} />
        </TabsContent>
        {hasForm ? (
          <TabsContent value="form" forceMount className={TAB}>
            <FormTab typeId={type.id} leave={leave} designed={designed} />
          </TabsContent>
        ) : null}
        {hasForm ? (
          <TabsContent value="link" forceMount className={TAB}>
            <LinkTab typeId={type.id} leave={leave} designed={designed} />
          </TabsContent>
        ) : null}
        <TabsContent value="flow" forceMount className={TAB}>
          <WorkflowPanel
            path={`${path}/workflow`}
            canEdit={leave ? can('lvo.leave_type', 'update') : can('core.approval', 'update')}
            warnings={(levels) => <FlowWarnings levels={levels} base={base} hasMoney={Boolean(designed.design?.form.fields.some((f) => f.type === 'money'))} />}
          />
        </TabsContent>
      </Tabs>

      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title={t('Xóa loại đơn')}
        description={t('Xóa hẳn loại "{name}" cùng các phiên bản biểu mẫu của nó. Loại này chưa có đơn nào nên không ảnh hưởng dữ liệu cũ.', { name: type.name })}
        confirmLabel={t('Xóa')}
        danger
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

type Designed = ReturnType<typeof useDesign>;
const formPath = (leave: boolean, typeId: number) => (leave ? `/lvo/types/${typeId}/form` : `/request-types/${typeId}/form`);

// Lưu form là thêm phiên bản mới; đơn đã gửi giữ phiên bản lúc gửi.
function useSaveDesign(leave: boolean, typeId: number, { design, markSaved }: Designed, success: string) {
  return useAction(() => api.put(formPath(leave, typeId), design), { refresh: [formPath(leave, typeId), '/lvo/types', '/request-types'], success, onDone: () => design && markSaved(design) });
}

function DesignState({ designed }: { designed: Designed }) {
  if (designed.failed) return <p role="alert" className="text-destructive text-sm">{t('Không tải được biểu mẫu của loại đơn. Hãy tải lại trang.')}</p>;
  return designed.loading ? <p className="text-muted-foreground text-sm">{t('Đang tải biểu mẫu...')}</p> : null;
}

// Đang gõ tên trường mà bấm Enter thì không gửi gì.
const keepEnter = (event: KeyboardEvent) => {
  if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault();
};

function FormTab({ typeId, leave, designed }: { typeId: number; leave: boolean; designed: Designed }) {
  const { design, setDesign, spec } = designed;
  const issues = design && spec ? checkFormVersion({ ...design }, spec) : [];
  const issue = issues[0];
  const save = useSaveDesign(leave, typeId, designed, t('Đã lưu phiên bản biểu mẫu mới.'));
  return (
    <div className="space-y-4" onKeyDown={keepEnter}>
      <div>
        <Panel>
          <DesignState designed={designed} />
          {design && spec ? (
            <>
              <FormDesigner value={design.form} onChange={(form) => setDesign({ ...design, form })} bound={boundFields(spec, design.binding)} issues={issues} />
              {issue ? <p role="alert" className="text-destructive mt-3 text-sm">{issue.message}</p> : null}
            </>
          ) : null}
        </Panel>
        {design && spec ? <SaveBar changes={designed.changed} busy={save.isPending} disabled={Boolean(issue)} onSave={() => save.mutate()} onReset={designed.reset} /> : null}
      </div>
      <Versions typeId={typeId} leave={leave} onRestored={designed.markSaved} />
    </div>
  );
}

function LinkTab({ typeId, leave, designed }: { typeId: number; leave: boolean; designed: Designed }) {
  const { design, setDesign, spec } = designed;
  const blocked = !design || !spec || checkFormVersion({ ...design }, spec).length > 0;
  const save = useSaveDesign(leave, typeId, designed, t('Đã lưu liên kết.'));
  return (
    <div>
      <Panel>
        <DesignState designed={designed} />
        {design && spec ? (
          <EffectBinding spec={spec} form={design.form} binding={design.binding} effectConfig={design.effectConfig} onChange={(next) => setDesign({ ...design, ...next })} />
        ) : null}
      </Panel>
      {design && spec ? <SaveBar changes={designed.changed} busy={save.isPending} disabled={blocked} onSave={() => save.mutate()} onReset={designed.reset} /> : null}
    </div>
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
    success: t('Đã khôi phục thành phiên bản mới.'),
    onDone: (row: Design) => onRestored({ form: row.form, binding: row.binding, effectConfig: row.effectConfig }),
  });
  return (
    <Panel title={t('Lịch sử phiên bản')}>
      <DataBlock query={versions}>
        {(rows) => (
          <DataTable
            rows={rows}
            rowKey={(r) => r.version}
            empty={t('Chưa có phiên bản nào.')}
            columns={[
              { header: t('Phiên bản'), cell: (r) => <span className="num">{r.version}</span>, width: '96px' },
              { header: t('Số trường'), cell: (r) => <span className="num">{r.fieldCount}</span> },
              { header: t('Người lưu'), cell: (r) => r.createdByName, primary: true },
              { header: t('Lúc lưu'), cell: (r) => <span className="num">{fmtDateTime(r.createdAt)}</span> },
            ]}
            actions={(r) =>
              r.version === rows[0]?.version ? (
                <span className="text-muted-foreground text-xs">{t('Đang sử dụng')}</span>
              ) : (
                <Button size="sm" variant="ghost" disabled={restore.isPending} onClick={() => restore.mutate(r.version)}>
                  {t('Khôi phục')}
                </Button>
              )
            }
          />
        )}
      </DataBlock>
    </Panel>
  );
}

// Cảnh báo khi điều kiện rẽ nhánh không tính được cho loại đơn này.
function FlowWarnings({ levels, base, hasMoney }: { levels: Level[]; base: string; hasMoney: boolean }) {
  const uses = (field: 'days' | 'amount') => levels.some((l) => l.when?.field === field);
  const warnings = [
    uses('amount') && !hasMoney ? t('Quy trình có cấp theo số tiền nhưng loại đơn chưa có trường số tiền, nên cấp đó luôn áp dụng.') : null,
    uses('days') && base !== 'leave' ? t('Điều kiện theo số ngày chỉ tính được cho đơn nghỉ, nên cấp đó luôn áp dụng.') : null,
  ];
  return <>{warnings.map((w) => (w ? <p key={w} className="tone-warn rounded-lg px-3 py-2 text-sm">{w}</p> : null))}</>;
}
