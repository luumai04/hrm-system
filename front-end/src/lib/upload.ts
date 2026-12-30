import { useSyncExternalStore } from 'react';

// Phần trăm tệp đã gửi lên máy chủ; null là không có tệp nào đang gửi. Ô chọn tệp trong hộp thoại đọc ở đây.
let percent: number | null = null;
const listeners = new Set<() => void>();
const set = (value: number | null) => {
  percent = value;
  listeners.forEach((notify) => notify());
};

export const useUploadPercent = () =>
  useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => percent,
  );

// fetch không báo tiến độ gửi nên tệp đi bằng XMLHttpRequest, trả về Response để phần gọi xử lý như nhau.
export function sendForm(method: string, url: string, headers: Record<string, string>, body: FormData) {
  return new Promise<Response>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (event) => event.lengthComputable && set(Math.round((event.loaded / event.total) * 100));
    xhr.onloadend = () => set(null);
    xhr.onerror = () => reject(new TypeError('network'));
    xhr.onload = () => resolve(new Response([204, 205, 304].includes(xhr.status) ? null : xhr.responseText, { status: xhr.status, headers: { 'content-type': xhr.getResponseHeader('content-type') ?? '' } }));
    set(0);
    xhr.send(body);
  });
}
