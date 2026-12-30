import { useEffect, useId } from 'react';

// Các thanh Lưu đang có thay đổi. Để ở một chỗ vì React Router chỉ cho một bộ chặn chuyển trang mỗi lúc.
const dirty = new Set<string>();
let ask: ((go: () => void) => void) | null = null;

export const hasUnsaved = () => dirty.size > 0;
export const setLeavePrompt = (prompt: typeof ask) => {
  ask = prompt;
};

// Đổi nội dung trong cùng trang (chọn vai trò khác, đổi tab) mà làm mất phần đang sửa thì hỏi trước.
export const leave = (go: () => void) => (hasUnsaved() && ask ? ask(go) : go());

export function useUnsaved(active: boolean) {
  const id = useId();
  useEffect(() => {
    if (!active) return;
    dirty.add(id);
    return () => {
      dirty.delete(id);
    };
  }, [active, id]);
}

// Số mục khác nhau giữa bản đang sửa và bản đã lưu; ô trống coi như nhau dù là null, undefined hay chuỗi rỗng.
export function countChanges(now: Record<string, unknown>, saved: Record<string, unknown>) {
  const text = (value: unknown) => JSON.stringify(value === '' || value === undefined ? null : value);
  return [...new Set([...Object.keys(now), ...Object.keys(saved)])].filter((key) => text(now[key]) !== text(saved[key])).length;
}
