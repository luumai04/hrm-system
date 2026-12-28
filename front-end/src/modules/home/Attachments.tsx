import { FileSpreadsheet, FileText } from 'lucide-react';
import { Fragment, useState } from 'react';
import { t } from '@i18n';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { fileUrl } from '@/lib/api';

export interface AttachedFile {
  id: number;
  name: string;
  mime: string;
  size: number;
}

const isImage = (f: AttachedFile) => f.mime.startsWith('image/');
const sizeText = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
// Chỉ nhận http(s); dấu câu ngay sau link (dấu chấm cuối câu...) không thuộc link.
const URL_PATTERN = /(https?:\/\/[^\s<>"']+)/g;

// HOME-01: HR dán link vào nội dung như viết bình thường, người đọc bấm được (chủ dự án chốt 18/11/2026).
export function LinkedText({ text }: { text: string }) {
  return (
    <>
      {text.split(URL_PATTERN).map((part, index) => {
        if (index % 2 === 0) return <Fragment key={index}>{part}</Fragment>;
        const url = part.replace(/[.,;:!?)\]]+$/, '');
        return (
          <Fragment key={index}>
            <a className="text-primary break-all underline" href={url} target="_blank" rel="noopener noreferrer">{url}</a>
            {part.slice(url.length)}
          </Fragment>
        );
      })}
    </>
  );
}

// Ảnh hiện dạng lưới nhỏ, bấm để xem lớn; tài liệu là danh sách bấm để mở hoặc tải.
export function Attachments({ files, limitImages }: { files: AttachedFile[]; limitImages?: number }) {
  const [viewing, setViewing] = useState<AttachedFile | null>(null);
  const images = files.filter(isImage);
  const shown = limitImages === undefined ? images : images.slice(0, limitImages);
  const documents = files.filter((f) => !isImage(f));
  if (!files.length) return null;
  return (
    <div className="mt-2 space-y-2">
      {shown.length ? (
        <ul className="flex flex-wrap gap-2">
          {shown.map((f) => (
            <li key={f.id}>
              <button type="button" className="focus-visible:ring-ring block cursor-zoom-in overflow-hidden rounded-lg border focus-visible:ring-2 focus-visible:outline-none" onClick={() => setViewing(f)} aria-label={t('Xem ảnh {name}', { name: f.name })}>
                <img src={fileUrl(f.id)} alt={f.name} loading="lazy" className="size-20 object-cover sm:size-24" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {documents.length ? (
        <ul className="space-y-1">
          {documents.map((f) => {
            const Icon = f.mime.includes('sheet') || f.mime.includes('excel') ? FileSpreadsheet : FileText;
            return (
              <li key={f.id}>
                <a className="hover:bg-muted inline-flex max-w-full items-center gap-2 rounded-md px-1.5 py-1 text-sm" href={fileUrl(f.id)} target="_blank" rel="noreferrer">
                  <Icon aria-hidden className="text-primary size-4 flex-none" />
                  <span className="text-primary truncate underline-offset-2 hover:underline">{f.name}</span>
                  <span className="text-muted-foreground num flex-none text-xs">{sizeText(f.size)}</span>
                </a>
              </li>
            );
          })}
        </ul>
      ) : null}
      <Dialog open={Boolean(viewing)} onOpenChange={(open) => !open && setViewing(null)}>
        <DialogContent className="sm:max-w-4xl">
          <DialogTitle className="truncate pr-8">{viewing?.name}</DialogTitle>
          {viewing ? <img src={fileUrl(viewing.id)} alt={viewing.name} className="max-h-[75dvh] w-full rounded-lg object-contain" /> : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
