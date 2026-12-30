import { useState } from 'react';
import { t } from '@i18n';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { SettingsPage } from './SettingsPage';

const LETTERS = [
  { value: 'invite', label: t('Mời phỏng vấn') },
  { value: 'offer', label: t('Mời nhận việc') },
  { value: 'reject', label: t('Từ chối') },
];
const LANGUAGES = [
  { value: '', label: t('Tiếng Việt') },
  { value: '_en', label: t('Tiếng Anh') },
];

// Các mẫu thư gửi ứng viên: chọn loại thư rồi chọn ngôn ngữ. Đổi tab không mất phần đang sửa vì cả trang chung một nút Lưu.
export function LetterTemplatesPage() {
  const [letter, setLetter] = useState('invite');
  const [suffix, setSuffix] = useState('');
  const keys = ['subject', 'body'].map((part) => `rec.${letter}_${part}${suffix}`);
  return (
    <SettingsPage
      title={t('Mẫu thư ứng viên')}
      parts={[{ module: 'rec', only: (row) => keys.includes(row.key) }]}
      toolbar={
        <div className="mb-4 space-y-3">
          <Tabs value={letter} onValueChange={setLetter}>
            <TabsList>{LETTERS.map((l) => <TabsTrigger key={l.value} value={l.value}>{l.label}</TabsTrigger>)}</TabsList>
          </Tabs>
          <div role="group" aria-label={t('Ngôn ngữ của thư')} className="bg-muted inline-flex rounded-lg p-1">
            {LANGUAGES.map((l) => (
              <button key={l.value} type="button" aria-pressed={suffix === l.value} onClick={() => setSuffix(l.value)} className={cn('min-h-7 rounded-md px-3 text-sm font-medium transition-colors duration-150 max-md:min-h-11', suffix === l.value ? 'bg-card text-primary shadow-xs' : 'text-muted-foreground hover:text-foreground')}>
                {l.label}
              </button>
            ))}
          </div>
        </div>
      }
    />
  );
}
