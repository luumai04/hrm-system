import { useEffect, useRef, useState } from 'react';
import { t } from '@i18n';

const ERRORS: Record<string, string> = {
  NotAllowedError: t('Hãy cho phép trình duyệt dùng camera rồi thử lại.'),
  NotFoundError: t('Thiết bị này không có camera.'),
  NotReadableError: t('Camera đang được ứng dụng khác dùng. Hãy tắt ứng dụng đó rồi thử lại.'),
};

const MAX_WIDTH = 720;

// Camera chỉ bật khi đang ở màn chấm công, rời màn là tắt để đèn camera không sáng mãi.
// Trình duyệt chỉ cấp camera cho trang HTTPS, nên báo riêng như với vị trí (lib/position.ts).
export function useCamera(enabled: boolean) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    if (!window.isSecureContext || !navigator.mediaDevices) {
      setError(t('Trang cần mở bằng HTTPS mới dùng được camera. Hãy báo quản trị hệ thống.'));
      return;
    }
    let stream: MediaStream | undefined;
    let left = false;
    const stop = (media?: MediaStream) => media?.getTracks().forEach((track) => track.stop());
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false }).then(
      (media) => {
        if (left) return stop(media);
        stream = media;
        const video = videoRef.current!;
        video.onloadeddata = () => setReady(true);
        video.srcObject = media;
      },
      (failure: DOMException) => setError(ERRORS[failure.name] ?? t('Không mở được camera. Hãy thử lại.')),
    );
    return () => {
      left = true;
      stop(stream);
      setReady(false);
    };
  }, [enabled, attempt]);

  const retry = () => {
    setError(null);
    setAttempt((n) => n + 1);
  };

  const capture = () =>
    new Promise<Blob>((resolve, reject) => {
      const video = videoRef.current!;
      const scale = Math.min(1, MAX_WIDTH / video.videoWidth);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error(t('Không chụp được ảnh. Hãy thử lại.')))), 'image/jpeg', 0.8);
    });

  return { videoRef, ready, error, retry, capture };
}
