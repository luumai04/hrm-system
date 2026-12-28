import { Download } from 'lucide-react';
import { useState } from 'react';
import { t } from '@i18n';
import { FormDialog, toFormData, type FormValues } from '@/components/data/form';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAction } from '@/lib/hooks';

interface RowError {
  line: number;
  fullName: string;
  error: string;
}
interface Preview {
  total: number;
  okCount: number;
  errorCount: number;
  valid: { line: number; fullName: string; workEmail: string }[];
  errors: RowError[];
}
interface Result {
  total: number;
  created: { line: number; code: string; fullName: string; workEmail: string; tempPassword?: string }[];
  errors: RowError[];
}

// Mật khẩu tạm chỉ có ở trình duyệt của HR, không lưu thành file trên máy chủ.
function downloadPasswords(rows: Result['created']) {
  const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
  const lines = [[t('Mã NV'), t('Họ và tên'), t('Tên đăng nhập'), t('Mật khẩu tạm')], ...rows.filter((r) => r.tempPassword).map((r) => [r.code, r.fullName, r.workEmail, r.tempPassword!])];
  const blob = new Blob([`﻿${lines.map((line) => line.map(quote).join(',')).join('\n')}`], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'mat-khau-tam.csv';
  link.click();
  URL.revokeObjectURL(link.href);
}

function ErrorList({ errors }: { errors: RowError[] }) {
  if (!errors.length) return null;
  return (
    <div className="space-y-1">
      <p className="font-medium">{t('Dòng bị bỏ qua')}</p>
      <ul className="max-h-48 divide-y overflow-y-auto rounded-md border text-xs">
        {errors.map((e) => (
          <li key={e.line} className="flex gap-2 px-2.5 py-1.5">
            <span className="num text-muted-foreground w-14 flex-none">{t('Dòng {line}', { line: e.line })}</span>
            <span className="min-w-0">
              {e.fullName ? <span className="font-medium">{e.fullName}: </span> : null}
              {e.error}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// CORE-06: chọn file → xem trước lỗi từng dòng → nhập dòng hợp lệ (dòng lỗi bỏ qua như import chấm công).
export function EmployeeImport({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { can } = useAuth();
  const [file, setFile] = useState<{ file: File; createAccounts: boolean } | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const canCreateAccounts = can('core.account', 'create');

  const check = useAction((values: FormValues) => api.post<Preview>('/employees/import/preview', toFormData({ file: values.file })), {
    onDone: (data: Preview) => setPreview(data),
  });
  const commit = useAction(() => api.post<Result>('/employees/import', toFormData({ file: file!.file, createAccounts: String(file!.createAccounts) })), {
    refresh: ['/employees', '/accounts', '/org'],
    onDone: (data: Result) => {
      setPreview(null);
      setResult(data);
    },
  });
  const close = () => {
    setPreview(null);
    setResult(null);
    setFile(null);
    onOpenChange(false);
  };
  const withPasswords = result?.created.filter((r) => r.tempPassword) ?? [];

  return (
    <>
      <FormDialog
        open={open && !preview && !result}
        onOpenChange={(next) => !next && close()}
        title={t('Nhập nhân viên từ Excel')}
        description={t('Điền theo tệp mẫu: mỗi dòng một nhân viên, phòng ban ghi mã, chức danh ghi đúng tên (xem sheet Danh mục). Dòng lỗi sẽ được bỏ qua.')}
        fields={[
          { name: 'file', label: t('Tệp .xlsx hoặc .csv'), type: 'file', required: true, accept: '.xlsx,.csv', help: t('Tối đa 5 MB và 1.000 dòng.') },
          ...(canCreateAccounts ? [{ name: 'createAccounts', label: t('Tạo luôn tài khoản đăng nhập (vai trò Employee)'), type: 'bool' as const }] : []),
        ]}
        initial={{ createAccounts: canCreateAccounts }}
        submitLabel={t('Xem trước')}
        busy={check.isPending}
        onSubmit={(values) => {
          setFile({ file: values.file as File, createAccounts: Boolean(values.createAccounts) });
          check.mutate(values);
        }}
      >
        <Button variant="outline" size="sm" asChild>
          <a href="/api/employees/import/template" download>
            <Download />
            {t('Tải tệp mẫu')}
          </a>
        </Button>
      </FormDialog>

      <Dialog open={Boolean(preview)} onOpenChange={(next) => !next && close()}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('Xem trước tệp')}</DialogTitle>
            <DialogDescription>
              {t('{total} dòng:', { total: preview?.total })} <b className="num text-foreground">{preview?.okCount}</b> {t('hợp lệ,')} <b className="num text-foreground">{preview?.errorCount}</b> {t('lỗi.')}
              {file?.createAccounts ? t(' Mỗi người nhập vào sẽ có tài khoản đăng nhập bằng email công ty.') : ''}
            </DialogDescription>
          </DialogHeader>
          {preview?.valid.length ? (
            <p className="text-muted-foreground text-xs">
              {t('Sẽ thêm: {valid}', { valid: preview.valid.slice(0, 5).map((r) => r.fullName).join(', ') })}
              {preview.valid.length > 5 ? t(' và {n} người khác', { n: preview.valid.length - 5 }) : ''}.
            </p>
          ) : null}
          <ErrorList errors={preview?.errors ?? []} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreview(null)}>{t('Chọn tệp khác')}</Button>
            <Button disabled={!preview?.okCount || commit.isPending} onClick={() => commit.mutate()}>
              {t('Nhập')} {preview?.okCount ?? 0} {t('nhân viên')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(result)} onOpenChange={(next) => !next && close()}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('Đã nhập')} {result?.created.length ?? 0} {t('nhân viên')}</DialogTitle>
            <DialogDescription>{result?.errors.length ? t('{n} dòng bị bỏ qua, sửa trong tệp rồi nhập lại các dòng đó.', { n: result.errors.length }) : t('Không có dòng nào bị bỏ qua.')}</DialogDescription>
          </DialogHeader>
          {withPasswords.length ? (
            <div className="tone-warn space-y-2 rounded-lg px-3 py-2.5">
              <p>{t('Chưa cấu hình email nên mật khẩu tạm chỉ hiện một lần ở đây. Hãy tải danh sách và chuyển cho từng người; họ phải đổi mật khẩu ở lần đăng nhập đầu.')}</p>
              <Button size="sm" variant="outline" onClick={() => downloadPasswords(withPasswords)}>
                <Download />
                {t('Tải danh sách mật khẩu tạm')}
              </Button>
            </div>
          ) : null}
          <ErrorList errors={result?.errors ?? []} />
          <DialogFooter>
            <Button onClick={close}>{t('Xong')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
