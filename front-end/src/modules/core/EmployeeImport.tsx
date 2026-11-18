import { Download } from 'lucide-react';
import { useState } from 'react';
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
  const lines = [['Mã NV', 'Họ và tên', 'Tên đăng nhập', 'Mật khẩu tạm'], ...rows.filter((r) => r.tempPassword).map((r) => [r.code, r.fullName, r.workEmail, r.tempPassword!])];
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
      <p className="font-medium">Dòng bị bỏ qua</p>
      <ul className="max-h-48 divide-y overflow-y-auto rounded-md border text-xs">
        {errors.map((e) => (
          <li key={e.line} className="flex gap-2 px-2.5 py-1.5">
            <span className="num text-muted-foreground w-14 flex-none">Dòng {e.line}</span>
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
        title="Nhập nhân viên từ Excel"
        description="Điền theo file mẫu: mỗi dòng một nhân viên, phòng ban ghi mã, chức danh ghi đúng tên (xem sheet Danh mục). Dòng lỗi sẽ được bỏ qua."
        fields={[
          { name: 'file', label: 'File .xlsx hoặc .csv', type: 'file', required: true, accept: '.xlsx,.csv', help: 'Tối đa 5 MB và 1.000 dòng.' },
          ...(canCreateAccounts ? [{ name: 'createAccounts', label: 'Tạo luôn tài khoản đăng nhập (vai trò Employee)', type: 'bool' as const }] : []),
        ]}
        initial={{ createAccounts: canCreateAccounts }}
        submitLabel="Xem trước"
        busy={check.isPending}
        onSubmit={(values) => {
          setFile({ file: values.file as File, createAccounts: Boolean(values.createAccounts) });
          check.mutate(values);
        }}
      >
        <Button variant="outline" size="sm" asChild>
          <a href="/api/employees/import/template" download>
            <Download />
            Tải file mẫu
          </a>
        </Button>
      </FormDialog>

      <Dialog open={Boolean(preview)} onOpenChange={(next) => !next && close()}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Xem trước file</DialogTitle>
            <DialogDescription>
              {preview?.total} dòng: <b className="num text-foreground">{preview?.okCount}</b> hợp lệ, <b className="num text-foreground">{preview?.errorCount}</b> lỗi.
              {file?.createAccounts ? ' Mỗi người nhập vào sẽ có tài khoản đăng nhập bằng email công ty.' : ''}
            </DialogDescription>
          </DialogHeader>
          {preview?.valid.length ? (
            <p className="text-muted-foreground text-xs">
              Sẽ thêm: {preview.valid.slice(0, 5).map((r) => r.fullName).join(', ')}
              {preview.valid.length > 5 ? ` và ${preview.valid.length - 5} người khác` : ''}.
            </p>
          ) : null}
          <ErrorList errors={preview?.errors ?? []} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreview(null)}>Chọn file khác</Button>
            <Button disabled={!preview?.okCount || commit.isPending} onClick={() => commit.mutate()}>
              Nhập {preview?.okCount ?? 0} nhân viên
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(result)} onOpenChange={(next) => !next && close()}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Đã nhập {result?.created.length ?? 0} nhân viên</DialogTitle>
            <DialogDescription>{result?.errors.length ? `${result.errors.length} dòng bị bỏ qua, sửa trong file rồi nhập lại các dòng đó.` : 'Không có dòng nào bị bỏ qua.'}</DialogDescription>
          </DialogHeader>
          {withPasswords.length ? (
            <div className="tone-warn space-y-2 rounded-lg px-3 py-2.5">
              <p>Chưa cấu hình email nên mật khẩu tạm chỉ hiện một lần ở đây. Hãy tải danh sách và chuyển cho từng người; họ phải đổi mật khẩu ở lần đăng nhập đầu.</p>
              <Button size="sm" variant="outline" onClick={() => downloadPasswords(withPasswords)}>
                <Download />
                Tải danh sách mật khẩu tạm
              </Button>
            </div>
          ) : null}
          <ErrorList errors={result?.errors ?? []} />
          <DialogFooter>
            <Button onClick={close}>Xong</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
