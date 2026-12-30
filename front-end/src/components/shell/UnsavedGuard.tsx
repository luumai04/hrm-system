import { useEffect, useState } from 'react';
import { useBlocker } from 'react-router-dom';
import { t } from '@i18n';
import { ConfirmDialog } from '@/components/data/form';
import { hasUnsaved, setLeavePrompt } from '@/lib/unsaved';

// Rời trang khi còn thay đổi chưa lưu thì hỏi lại, kể cả đóng tab hay tải lại trang.
export function UnsavedGuard() {
  const [pending, setPending] = useState<{ go: () => void } | null>(null);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => hasUnsaved() && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    setLeavePrompt((go) => setPending({ go }));
    const warn = (event: BeforeUnloadEvent) => {
      if (hasUnsaved()) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      setLeavePrompt(null);
      window.removeEventListener('beforeunload', warn);
    };
  }, []);
  const stay = () => {
    setPending(null);
    if (blocker.state === 'blocked') blocker.reset();
  };
  const go = () => {
    pending?.go();
    setPending(null);
    if (blocker.state === 'blocked') blocker.proceed();
  };
  return (
    <ConfirmDialog
      open={pending !== null || blocker.state === 'blocked'}
      onOpenChange={(open) => !open && stay()}
      title={t('Thay đổi chưa lưu')}
      description={t('Nếu rời đi, phần đang sửa sẽ mất.')}
      cancelLabel={t('Ở lại')}
      confirmLabel={t('Bỏ thay đổi và rời đi')}
      danger
      onConfirm={go}
    />
  );
}
