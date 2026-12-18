import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { useAction, useFetch } from '@/lib/hooks';
import { checkFormVersion, type Binding, type EffectSpec, type FormSchema } from '@form';
import { EffectBinding } from './EffectBinding';

interface Version {
  version: number;
  form: FormSchema;
  binding: Binding;
  effectConfig: Record<string, string>;
}

// Màn Liên kết của một loại đơn: gắn trường của phiên bản form hiện tại với tham số của tính năng, lưu thành phiên bản mới.
export function EffectBindingDialog({ type, open, onOpenChange }: { type: { id: number; name: string }; open: boolean; onOpenChange: (open: boolean) => void }) {
  const path = `/request-types/${type.id}/form`;
  const current = useFetch<Version | null>(open ? path : null);
  const effect = useFetch<EffectSpec>(open ? `${path}/effect` : null);
  const [binding, setBinding] = useState<Binding>({});
  const [effectConfig, setEffectConfig] = useState<Record<string, string>>({});

  // Nạp liên kết hiện tại mỗi lần mở.
  useEffect(() => {
    if (!open || !current.data) return;
    setBinding(current.data.binding);
    setEffectConfig(current.data.effectConfig);
  }, [open, current.data]);

  const save = useAction(() => api.put(path, { form: current.data!.form, binding, effectConfig }), { refresh: path, success: 'Đã lưu liên kết.', onDone: () => onOpenChange(false) });
  const version = current.data;
  const spec = effect.data;
  const blocked = !version || !spec || checkFormVersion({ form: version.form, binding, effectConfig }, spec).length > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Liên kết trường: {type.name}</DialogTitle>
          <DialogDescription>Gắn trường của form với thông tin tính năng cần. Lưu sẽ tạo phiên bản form mới; đơn đã gửi giữ phiên bản cũ.</DialogDescription>
        </DialogHeader>
        {current.isLoading || effect.isLoading ? <p className="text-muted-foreground text-sm">Đang tải...</p> : null}
        {current.isError || effect.isError ? <p role="alert" className="text-destructive text-sm">Không tải được liên kết. Hãy thử lại.</p> : null}
        {current.data === null ? <p className="text-muted-foreground rounded-lg border border-dashed px-3 py-6 text-center text-sm">Loại đơn này chưa có form. Hãy dựng form trước rồi quay lại liên kết.</p> : null}
        {version && spec ? (
          spec.params.length ? (
            <EffectBinding spec={spec} form={version.form} binding={binding} effectConfig={effectConfig} onChange={(next) => { setBinding(next.binding); setEffectConfig(next.effectConfig); }} />
          ) : (
            <p className="text-muted-foreground text-sm">Đơn gốc của loại này không có thông tin nào cần liên kết.</p>
          )
        ) : null}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Hủy</Button>
          <Button type="button" disabled={blocked || save.isPending} onClick={() => save.mutate()}>Lưu liên kết</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
