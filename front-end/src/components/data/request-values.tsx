import { t } from '@i18n';
import { fileUrl } from '@/lib/api';
import type { FieldValue } from '@/lib/request-fields';

// Nội dung các trường HR thêm, chụp lúc gửi đơn.
export function RequestValues({ values }: { values: FieldValue[] }) {
  return (
    <dl className="space-y-1.5">
      {values.map((v) => (
        <div key={v.key}>
          <dt className="text-muted-foreground text-xs">{t(v.label)}</dt>
          <dd className="whitespace-pre-wrap break-words">
            {v.files
              ? v.files.map((f) => (
                  <a key={f.id} className="text-primary block font-medium hover:underline" href={fileUrl(f.id)} target="_blank" rel="noreferrer">{f.name}</a>
                ))
              : t(v.text)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
