import { Fragment, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { t } from '@i18n';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { cn } from '@/lib/utils';
import { CheckList, DateInput, DateTimeInput, FileInput, ListInput, SEARCH_FROM, SearchSelect, TimeInput } from './pickers';

export type FormValues = Record<string, unknown>;
export interface Option {
  value: string;
  label: string;
  // Ô chọn có nhóm (vd. loại đơn Nghỉ / Chấm công); các lựa chọn cùng nhóm nên đứng liền nhau.
  group?: string;
}

export interface Field {
  name: string;
  label: string;
  type?: 'text' | 'email' | 'number' | 'date' | 'dates' | 'time' | 'datetime-local' | 'password' | 'textarea' | 'select' | 'bool' | 'multi' | 'file' | 'files' | 'daterange' | 'list';
  options?: Option[];
  required?: boolean;
  help?: string;
  placeholder?: string;
  // Chữ của mục để trống ở ô chọn không bắt buộc, khi để trống có nghĩa riêng (vd. dùng quy trình mặc định).
  noneLabel?: string;
  full?: boolean;
  // Ẩn trường theo giá trị hiện tại của form.
  when?: (values: FormValues) => boolean;
  step?: string;
  accept?: string;
  // Form dài chia nhóm: trường đầu tiên của nhóm mới hiện tiêu đề nhóm.
  section?: string;
  // Số dòng của ô nhiều dòng, vd. nội dung thư.
  rows?: number;
}

const NONE = '__none__';

export function FieldControl({ field, value, onChange }: { field: Field; value: unknown; onChange: (value: unknown) => void }) {
  const id = `field-${field.name}`;
  const describedBy = field.help ? `${id}-help` : undefined;
  if (field.type === 'bool') {
    // Bọc trong khối để cách nhãn phía trên (nút gạt là phần tử inline), kèm chữ Có / Không cho rõ trạng thái.
    return (
      <div className="flex items-center gap-2">
        <Switch id={id} checked={Boolean(value)} onCheckedChange={onChange} />
        <span className="text-muted-foreground text-sm">{value ? t('Có') : t('Không')}</span>
      </div>
    );
  }
  if (field.type === 'select' && (field.options?.length ?? 0) > SEARCH_FROM) {
    return (
      <SearchSelect
        id={id}
        aria-describedby={describedBy}
        value={value === null || value === undefined ? '' : String(value)}
        onChange={(v) => onChange(v || null)}
        options={field.options!}
        placeholder={field.placeholder ?? t('Chọn')}
        none={field.required ? undefined : (field.noneLabel ?? t('Không chọn'))}
      />
    );
  }
  if (field.type === 'select') {
    // Danh sách chưa tải xong thì chưa mở được: mở sớm sẽ bị đóng lại khi dữ liệu về và đổi sang ô có tìm kiếm.
    // Ô bắt buộc chưa chọn thì để trống để hiện gợi ý (placeholder); ô không bắt buộc có mục Không chọn.
    return (
      <Select value={value === null || value === undefined || value === '' ? (field.required ? '' : NONE) : String(value)} onValueChange={(v) => onChange(v === NONE ? null : v)}>
        <SelectTrigger id={id} disabled={!field.options?.length} aria-describedby={describedBy} className="w-full">
          <SelectValue placeholder={field.placeholder ?? t('Chọn')} />
        </SelectTrigger>
        <SelectContent>
          {!field.required ? <SelectItem value={NONE}>{field.noneLabel ?? t('Không chọn')}</SelectItem> : null}
          {[...new Set(field.options?.map((o) => o.group))].map((group) => (
            <SelectGroup key={group ?? ''}>
              {group ? <SelectLabel className="text-muted-foreground text-xs">{group}</SelectLabel> : null}
              {field.options
                ?.filter((o) => o.group === group)
                .map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
    );
  }
  if (field.type === 'multi') {
    const selected = (value as string[] | undefined) ?? [];
    const toggle = (option: string, on: boolean) => onChange(on ? [...selected, option] : selected.filter((v) => v !== option));
    // Danh sách ngắn (ngày trong tuần) bày thành hàng nút bấm, nhìn thấy hết không phải cuộn.
    if ((field.options?.length ?? 0) <= 8 && field.options?.every((o) => o.label.length <= 12)) {
      return (
        <div role="group" aria-label={field.label} className="flex flex-wrap gap-1.5">
          {field.options.map((option) => {
            const on = selected.includes(option.value);
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(option.value, !on)}
                className={cn('h-9 rounded-md border px-3 text-sm transition-colors duration-150 max-md:h-11', on ? 'border-primary bg-primary-soft text-primary font-medium' : 'hover:bg-muted')}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      );
    }
    return <CheckList label={field.label} value={selected} onToggle={toggle} options={field.options ?? []} />;
  }
  if (field.type === 'dates') {
    const dates = (value as string[] | undefined) ?? [];
    return (
      <div className="space-y-1.5">
        {/* Đổi key để ô trống lại sau mỗi ngày được thêm. */}
        <DateInput key={dates.join()} id={id} aria-describedby={describedBy} value="" onChange={(date) => date && !dates.includes(date) && onChange([...dates, date].sort())} />
        <div className="flex flex-wrap gap-1">
          {dates.map((date) => (
            <button key={date} type="button" aria-label={t('Bỏ ngày {date}', { date: fmtDate(date) })} className="num rounded bg-[var(--muted)] px-1.5 py-0.5 text-xs max-md:min-h-11 max-md:px-3" onClick={() => onChange(dates.filter((d) => d !== date))}>
              {t('{date} ×', { date: fmtDate(date) })}
            </button>
          ))}
        </div>
      </div>
    );
  }
  if (field.type === 'daterange') {
    const range = (value as { from?: string; to?: string } | undefined) ?? {};
    return (
      <div className="grid grid-cols-2 gap-2" role="group" aria-labelledby={`${id}-label`}>
        <label className="text-muted-foreground space-y-1 text-xs">
          {t('Từ ngày')}
          <DateInput id={id} aria-describedby={describedBy} value={range.from ?? ''} max={range.to || undefined} onChange={(from) => onChange({ ...range, from })} />
        </label>
        <label className="text-muted-foreground space-y-1 text-xs">
          {t('Đến ngày')}
          <DateInput value={range.to ?? ''} min={range.from || undefined} onChange={(to) => onChange({ ...range, to })} />
        </label>
      </div>
    );
  }
  if (field.type === 'list') return <ListInput id={id} aria-describedby={describedBy} label={field.label} value={(value as string[] | undefined) ?? []} onChange={onChange} />;
  if (field.type === 'textarea') {
    return <Textarea id={id} aria-describedby={describedBy} value={String(value ?? '')} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} rows={field.rows ?? 3} />;
  }
  if (field.type === 'file' || field.type === 'files') {
    return <FileInput id={id} aria-describedby={describedBy} accept={field.accept} multiple={field.type === 'files'} onChange={(files) => onChange(field.type === 'files' ? files : files[0])} />;
  }
  if (field.type === 'date') return <DateInput id={id} aria-describedby={describedBy} value={String(value ?? '')} onChange={onChange} />;
  if (field.type === 'time') return <TimeInput id={id} aria-describedby={describedBy} value={String(value ?? '')} onChange={onChange} />;
  if (field.type === 'datetime-local') return <DateTimeInput id={id} aria-describedby={describedBy} value={String(value ?? '')} onChange={onChange} />;
  return (
    <Input id={id} aria-describedby={describedBy} type={field.type ?? 'text'} step={field.step} value={String(value ?? '')} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} />
  );
}

export function FieldRow({ field, value, onChange, error }: { field: Field; value: unknown; onChange: (value: unknown) => void; error?: string }) {
  return (
    <div className={cn('min-w-0 space-y-1.5', field.full && 'sm:col-span-2')}>
      <Label id={`field-${field.name}-label`} htmlFor={`field-${field.name}`} className="font-medium">
        {field.label}
        {field.required ? <span className="text-destructive"> *</span> : null}
      </Label>
      <FieldControl field={field} value={value} onChange={onChange} />
      {error ? (
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      ) : null}
      {field.help ? (
        <p id={`field-${field.name}-help`} className="text-muted-foreground text-xs">
          {field.help}
        </p>
      ) : null}
    </div>
  );
}

interface FormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  fields: Field[];
  initial?: FormValues;
  submitLabel?: string;
  busy?: boolean;
  onSubmit: (values: FormValues) => void;
  // Form cha cần phản ứng theo giá trị đang nhập, ví dụ tính thử số ngày nghỉ.
  onChange?: (values: FormValues) => void;
  wide?: boolean;
  // Việc khó hoàn tác (nghỉ việc, loại hồ sơ, hủy đơn...): nút xác nhận màu đỏ.
  danger?: boolean;
  children?: ReactNode;
  // Ghi đè vài giá trị đang nhập từ bên ngoài, vd. chọn một khung giờ gợi ý.
  patch?: FormValues | null;
}

// Form chung của toàn hệ thống: khai báo mảng fields, thêm kiểu trường mới ở FieldControl.
export function FormDialog({ open, onOpenChange, title, description, fields, initial, submitLabel = t('Lưu'), busy, onSubmit, onChange, wide, danger, children, patch }: FormDialogProps) {
  const [values, setValues] = useState<FormValues>({});

  // Chỉ nạp giá trị đầu khi vừa mở, để không đè dữ liệu người dùng đang nhập.
  useEffect(() => {
    if (open) setValues(initial ?? {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => onChange?.(values), [values]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (patch) setValues((current) => ({ ...current, ...patch }));
  }, [patch]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit(values);
  };
  const visible = fields.filter((field) => !field.when || field.when(values));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn('flex max-h-[90dvh] flex-col overflow-hidden', wide ? 'sm:max-w-2xl' : 'sm:max-w-md')}>
        <form onSubmit={submit} className="flex min-h-0 min-w-0 flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : <DialogDescription className="sr-only">{title}</DialogDescription>}
          </DialogHeader>
          {/* Chỉ phần giữa cuộn; lề âm để viền sáng của ô nhập không bị cắt. */}
          <div className="-mx-6 min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-1">
            <div className={cn('grid gap-3', wide && 'sm:grid-cols-2')}>
              {visible.map((field, index) => (
                <Fragment key={field.name}>
                  {field.section && field.section !== visible[index - 1]?.section ? <h3 className={cn('font-semibold', wide && 'sm:col-span-2', index > 0 && 'mt-2 border-t pt-3')}>{field.section}</h3> : null}
                  <FieldRow field={field} value={values[field.name]} onChange={(value) => setValues((v) => ({ ...v, [field.name]: value }))} />
                </Fragment>
              ))}
            </div>
            {children}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t('Hủy')}
            </Button>
            <Button type="submit" variant={danger ? 'destructive' : 'default'} disabled={busy}>
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// Hộp nhập lý do dùng cho từ chối, hủy, mở chốt.
export function ReasonDialog({ open, onOpenChange, title, label = t('Lý do'), submitLabel = t('Xác nhận'), danger, busy, onSubmit }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; label?: string; submitLabel?: string; danger?: boolean; busy?: boolean; onSubmit: (reason: string) => void }) {
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={title} submitLabel={submitLabel} danger={danger} busy={busy} fields={[{ name: 'reason', label, type: 'textarea', required: true }]} onSubmit={(v) => onSubmit(String(v.reason ?? ''))} />
  );
}

export function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel = t('Xác nhận'), cancelLabel = t('Hủy'), danger, busy, onConfirm }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; description: ReactNode; confirmLabel?: string; cancelLabel?: string; danger?: boolean; busy?: boolean; onConfirm: () => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription asChild>
            <div>{description}</div>
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {cancelLabel}
          </Button>
          <Button variant={danger ? 'destructive' : 'default'} disabled={busy} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Ô lọc nhỏ trên thanh công cụ.
// Hàng lọc của trang danh sách và báo cáo: điện thoại xếp hai cột để không đẩy dữ liệu xuống dưới màn hình.
export function FilterBar({ children }: { children: ReactNode }) {
  return <div className="mb-4 grid grid-cols-2 items-center gap-2 max-sm:[&>*]:w-full max-sm:[&>*]:min-w-0 sm:flex sm:flex-wrap">{children}</div>;
}

export function FilterSelect({ value, onChange, options, placeholder, className }: { value: string; onChange: (value: string) => void; options: Option[]; placeholder: string; className?: string }) {
  if (options.length > SEARCH_FROM) return <SearchSelect value={value} onChange={onChange} options={options} placeholder={placeholder} none={placeholder} className={cn('h-8 w-44', className)} aria-label={placeholder} />;
  return (
    <Select value={value || NONE} onValueChange={(v) => onChange(v === NONE ? '' : v)}>
      <SelectTrigger disabled={!options.length} className={cn('h-8 w-44', className)} aria-label={placeholder}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>{placeholder}</SelectItem>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export const toFormData = (values: FormValues) => {
  const form = new FormData();
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) value.forEach((item) => form.append(key, item as Blob));
    else form.append(key, value instanceof Blob ? value : String(value));
  }
  return form;
};

// Xóa một dòng danh mục: hỏi lại rồi gọi DELETE. Dòng đã được dùng thì API báo lỗi, hộp đóng lại và lỗi hiện ở thông báo.
export function useRemoveDialog<T>({ noun, name, path, refresh }: { noun: string; name: (row: T) => string; path: (row: T) => string; refresh: string | string[] }) {
  const [target, setTarget] = useState<T | null>(null);
  const close = () => setTarget(null);
  const remove = useAction((row: T) => api.delete(path(row)), { refresh, success: t('Đã xóa {noun}.', { noun }), onDone: close, onError: () => (close(), false) });
  const dialog = (
    <ConfirmDialog
      open={Boolean(target)}
      onOpenChange={(open) => !open && close()}
      title={t('Xóa {noun}', { noun })}
      description={target ? <>{t('Xóa {noun}', { noun })} <b className="text-foreground font-medium">{name(target)}</b>{t('? Không khôi phục được.')}</> : null}
      confirmLabel={t('Xóa')}
      danger
      busy={remove.isPending}
      onConfirm={() => target && remove.mutate(target)}
    />
  );
  return { ask: setTarget, dialog };
}
