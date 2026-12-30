import { FileText, Search, UserRound, UserRoundSearch } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { t } from '@i18n';
import { Button } from '@/components/ui/button';
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/lib/auth';
import { fold } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import { stageLabel } from '@/lib/labels';
import { SETTINGS_NAV } from './settings-nav';

export interface PageLink {
  label: string;
  parent?: string;
  to: string;
}

interface Person {
  id: number;
  code: string;
  fullName: string;
  departmentName: string;
}

interface Candidate {
  id: number;
  fullName: string;
  jobTitle: string;
  stage: string;
}

const LIMIT = 5;

function Results({ pages, onPick }: { pages: PageLink[]; onPick: (to: string) => void }) {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);

  // Chỉ tìm người ở nơi menu cho vào; API tự cắt theo phạm vi dữ liệu của người hỏi.
  const has = (to: string) => q.length > 1 && pages.some((p) => p.to === to);
  const findsPeople = pages.some((p) => p.to === '/nhan-vien' || p.to === '/tuyen-dung/ung-vien');
  const people = useFetch<{ rows: Person[] }>(has('/nhan-vien') ? '/employees' : null, { q, page: 1 });
  const candidates = useFetch<Candidate[]>(has('/tuyen-dung/ung-vien') ? '/rec/candidates' : null, { q });
  const words = fold(text.trim());
  const foundPages = pages.filter((p) => fold(`${p.parent ?? ''} ${p.label}`).includes(words)).slice(0, words ? 8 : pages.length);
  const foundPeople = people.data?.rows.slice(0, LIMIT) ?? [];
  const foundCandidates = candidates.data?.slice(0, LIMIT) ?? [];
  const waiting = text.trim() !== q || people.isLoading || candidates.isLoading;
  const note = 'text-muted-foreground ml-auto truncate pl-3 text-xs';
  const item = 'min-h-9 max-md:min-h-11';
  return (
    // Đã lọc sẵn ở trên và ở máy chủ nên tắt bộ lọc của cmdk.
    <Command shouldFilter={false}>
      <CommandInput value={text} onValueChange={setText} placeholder={findsPeople ? t('Tìm trang, nhân viên, ứng viên') : t('Tìm trang')} aria-label={t('Tìm nhanh')} className="h-12 pr-10" />
      <CommandList className="max-h-[min(26rem,60dvh)]">
        {foundPages.length ? (
          <CommandGroup heading={t('Trang')}>
            {foundPages.map((p) => (
              <CommandItem key={p.to} value={p.to} className={item} onSelect={() => onPick(p.to)}>
                <FileText aria-hidden className="text-muted-foreground" />
                <span className="truncate">{p.label}</span>
                {p.parent ? <span className={note}>{p.parent}</span> : null}
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
        {foundPeople.length ? (
          <CommandGroup heading={t('Nhân viên@@menu')}>
            {foundPeople.map((p) => (
              <CommandItem key={p.id} value={`nv-${p.id}`} className={item} onSelect={() => onPick(`/nhan-vien/${p.id}`)}>
                <UserRound aria-hidden className="text-muted-foreground" />
                <span className="flex-none">{p.fullName}</span>
                <span className={note}>{p.code}, {p.departmentName}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
        {foundCandidates.length ? (
          <CommandGroup heading={t('Ứng viên@@menu')}>
            {foundCandidates.map((c) => (
              <CommandItem key={c.id} value={`uv-${c.id}`} className={item} onSelect={() => onPick(`/tuyen-dung/ho-so/${c.id}`)}>
                <UserRoundSearch aria-hidden className="text-muted-foreground" />
                <span className="flex-none">{c.fullName}</span>
                <span className={note}>{c.jobTitle}, {stageLabel(c.stage)}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
        {foundPages.length || foundPeople.length || foundCandidates.length ? null : (
          <p className="text-muted-foreground py-8 text-center text-sm">{waiting ? t('Đang tìm') : t('Không tìm thấy kết quả.')}</p>
        )}
      </CommandList>
    </Command>
  );
}

// Tìm nhanh bằng Ctrl+K hoặc nút trên thanh trên cùng. pages: các trang trong menu của người dùng.
export function QuickSearch({ pages }: { pages: PageLink[] }) {
  const [open, setOpen] = useState(false);
  const { can } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
      event.preventDefault();
      setOpen((value) => !value);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const settings = SETTINGS_NAV.flatMap((group) => group.items.filter((i) => i.access.some(([fn, action]) => can(fn, action))).map((i) => ({ label: i.label, parent: t('Cấu hình'), to: i.to })));
  return (
    <>
      <Button variant="ghost" size="icon" aria-label={t('Tìm nhanh')} className="md:hidden" onClick={() => setOpen(true)}>
        <Search className="size-[18px]" />
      </Button>
      <Button variant="outline" size="sm" aria-label={t('Tìm nhanh')} aria-keyshortcuts="Control+K" className="text-muted-foreground w-52 justify-start font-normal max-md:hidden" onClick={() => setOpen(true)}>
        <Search aria-hidden />
        {t('Tìm nhanh')}
        <kbd className="bg-muted ml-auto rounded px-1.5 py-0.5 font-sans text-[11px]">Ctrl K</kbd>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="top-[12dvh] block max-w-xl translate-y-0 overflow-hidden rounded-xl p-0 max-sm:w-[calc(100%-2rem)]">
          <DialogTitle className="sr-only">{t('Tìm nhanh')}</DialogTitle>
          <DialogDescription className="sr-only">{t('Tìm trang, nhân viên, ứng viên')}</DialogDescription>
          <Results
            pages={[...pages, ...settings]}
            onPick={(to) => {
              setOpen(false);
              navigate(to);
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
