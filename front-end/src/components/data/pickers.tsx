import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, FileText, Plus, Search, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { t } from '@i18n';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Input } from '@/components/ui/input';
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { autoColon, autoSlash, parseDateText, parseTimeText } from '@/lib/date-text';
import { fmtDate, fmtLongDate, fmtMonth, fmtNumber, fold, monthRange, shiftDate, shiftMonth, todayText, weekStart, weekdayOf } from '@/lib/format';
import { useUploadPercent } from '@/lib/upload';
import { cn } from '@/lib/utils';

// Ô ngày, giờ, tệp của trình duyệt hiện theo ngôn ngữ trình duyệt (mm/dd/yyyy, "Choose File") nên dùng ô riêng cho thống nhất.
// Popover đặt `modal` để cuộn được khi mở trong hộp thoại.

interface InputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
}

const inRange = (date: string, min?: string, max?: string) => (!min || date >= min) && (!max || date <= max);

function Calendar({ value, min, max, onPick }: { value: string; min?: string; max?: string; onPick: (date: string) => void }) {
  const today = todayText();
  // Ngày đang đứng: quyết định tháng đang xem và ô nhận phím mũi tên.
  const [cursor, setCursor] = useState(value || (inRange(today, min, max) ? today : (min ?? max ?? today)));
  const [byKey, setByKey] = useState(false);
  const cell = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (byKey) cell.current?.focus();
  }, [cursor, byKey]);
  const first = monthRange(cursor).from;
  const start = weekStart(first);
  const days = Array.from({ length: 42 }, (_, i) => shiftDate(start, i));
  const turn = (months: number) => {
    setByKey(false);
    setCursor(shiftMonth(first, months));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!step) return;
    event.preventDefault();
    setByKey(true);
    setCursor(shiftDate(cursor, step));
  };
  return (
    <div className="w-64 max-md:w-[19.5rem]">
      <div className="mb-2 flex items-center">
        <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={t('Năm trước')} onClick={() => turn(-12)}><ChevronsLeft /></Button>
        <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={t('Tháng trước')} onClick={() => turn(-1)}><ChevronLeft /></Button>
        <span aria-live="polite" className="flex-1 text-center text-sm font-medium">{fmtMonth(first)}</span>
        <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={t('Tháng sau')} onClick={() => turn(1)}><ChevronRight /></Button>
        <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={t('Năm sau')} onClick={() => turn(12)}><ChevronsRight /></Button>
      </div>
      <div className="grid grid-cols-7 text-center" onKeyDown={onKeyDown}>
        {days.slice(0, 7).map((date) => (
          <span key={date} aria-hidden className="text-muted-foreground pb-1 text-xs">{weekdayOf(date)}</span>
        ))}
        {days.map((date) => (
          <button
            key={date}
            ref={date === cursor ? cell : undefined}
            type="button"
            tabIndex={date === cursor ? 0 : -1}
            aria-label={fmtLongDate(date)}
            aria-pressed={date === value}
            aria-current={date === today ? 'date' : undefined}
            disabled={!inRange(date, min, max)}
            onClick={() => onPick(date)}
            className={cn(
              'num focus-visible:ring-primary/40 h-9 rounded-md text-sm transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none disabled:opacity-35 max-md:h-11',
              date === value ? 'bg-primary text-primary-foreground' : 'hover:bg-primary-soft hover:text-primary',
              date !== value && date.slice(0, 7) !== first.slice(0, 7) && 'text-muted-foreground',
              date !== value && date === today && 'text-primary font-semibold',
            )}
          >
            {Number(date.slice(8))}
          </button>
        ))}
      </div>
    </div>
  );
}

export function DateInput({ value, onChange, min, max, className, ...props }: InputProps & { min?: string; max?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(fmtDate(value));
  const [open, setOpen] = useState(false);
  useEffect(() => {
    // Giá trị đổi từ bên ngoài; đang gõ dở thì giá trị là rỗng và chữ được giữ nguyên.
    setText((current) => ((parseDateText(current) ?? '') === value ? current : fmtDate(value)));
  }, [value]);
  const parsed = parseDateText(text);
  const problem = !text || (parsed && inRange(parsed, min, max)) ? '' : parsed ? t('Ngày nằm ngoài khoảng cho phép.') : t('Nhập ngày theo dạng ngày/tháng/năm, ví dụ 31/12/2026.');
  // Chặn gửi biểu mẫu khi ngày gõ sai, thay vì lặng lẽ gửi thiếu ngày.
  useEffect(() => input.current?.setCustomValidity(problem), [problem]);
  const type = (next: string) => {
    const shown = autoSlash(next, text);
    setText(shown);
    const date = parseDateText(shown) ?? '';
    if (date !== value) onChange(date);
  };
  return (
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverAnchor asChild>
        <div className={cn('relative w-full', className, 'max-md:h-11')}>
          <Input
            {...props}
            ref={input}
            inputMode="numeric"
            autoComplete="off"
            placeholder={t('dd/mm/yyyy')}
            className="num h-full min-h-8 pr-9"
            value={text}
            onChange={(e) => type(e.target.value)}
            onBlur={() => parsed && setText(fmtDate(parsed))}
          />
          <PopoverTrigger asChild>
            <button type="button" aria-label={t('Mở lịch')} className="text-muted-foreground hover:text-primary focus-visible:ring-primary/40 absolute inset-y-0 right-0 flex w-9 items-center justify-center rounded-md focus-visible:ring-2 focus-visible:outline-none max-md:w-11">
              <CalendarDays aria-hidden className="size-4" />
            </button>
          </PopoverTrigger>
        </div>
      </PopoverAnchor>
      <PopoverContent align="end" className="w-auto p-3" onOpenAutoFocus={(e) => {
          // Vào thẳng ngày đang chọn để dùng được phím mũi tên ngay.
          e.preventDefault();
          (e.currentTarget as HTMLElement).querySelector<HTMLElement>('[tabindex="0"]')?.focus();
        }}>
        <Calendar
          value={value}
          min={min}
          max={max}
          onPick={(date) => {
            onChange(date);
            setText(fmtDate(date));
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

export function TimeInput({ value, onChange, className, ...props }: InputProps) {
  const input = useRef<HTMLInputElement>(null);
  const shown = parseTimeText(value) ?? '';
  const [text, setText] = useState(shown);
  useEffect(() => {
    setText((current) => ((parseTimeText(current) ?? '') === shown ? current : shown));
  }, [shown]);
  const parsed = parseTimeText(text);
  const problem = !text || parsed ? '' : t('Nhập giờ theo dạng 24 giờ, ví dụ 08:30.');
  useEffect(() => input.current?.setCustomValidity(problem), [problem]);
  return (
    <Input
      {...props}
      ref={input}
      inputMode="numeric"
      autoComplete="off"
      maxLength={8}
      placeholder={t('hh:mm')}
      className={cn('num', className)}
      value={text}
      onChange={(e) => {
        const next = autoColon(e.target.value, text);
        setText(next);
        const time = parseTimeText(next) ?? '';
        if (time !== shown) onChange(time);
      }}
      onBlur={() => parsed && setText(parsed)}
    />
  );
}

// Giá trị YYYY-MM-DDTHH:mm; thiếu ngày hoặc giờ thì coi như chưa nhập.
export function DateTimeInput({ value, onChange, ...props }: InputProps) {
  const [date, setDate] = useState(value.slice(0, 10));
  const [time, setTime] = useState(value.slice(11, 16));
  useEffect(() => {
    if (!value) return;
    setDate(value.slice(0, 10));
    setTime(value.slice(11, 16));
  }, [value]);
  const change = (nextDate: string, nextTime: string) => {
    setDate(nextDate);
    setTime(nextTime);
    onChange(nextDate && nextTime ? `${nextDate}T${nextTime}` : '');
  };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-2">
      <DateInput {...props} value={date} onChange={(next) => change(next, time)} />
      <TimeInput aria-label={t('Giờ')} value={time} onChange={(next) => change(date, next)} />
    </div>
  );
}

// Khoảng ngày trên thanh lọc của các trang nhật ký, báo cáo.
export function DateRangeFilter({ from, to, onFrom, onTo, className }: { from: string; to: string; onFrom: (date: string) => void; onTo: (date: string) => void; className?: string }) {
  return (
    <>
      <label className={cn('flex items-center gap-2 text-sm max-sm:gap-1', className)}>
        {t('Từ')}
        <DateInput className="h-8 w-36 max-sm:min-w-0 max-sm:flex-1 max-sm:[&_input]:pr-8 max-sm:[&_input]:pl-2" value={from} max={to || undefined} onChange={onFrom} />
      </label>
      <label className={cn('flex items-center gap-2 text-sm max-sm:gap-1', className)}>
        {t('đến')}
        <DateInput className="h-8 w-36 max-sm:min-w-0 max-sm:flex-1 max-sm:[&_input]:pr-8 max-sm:[&_input]:pl-2" value={to} min={from || undefined} onChange={onTo} />
      </label>
    </>
  );
}

// '.pdf,.docx' hoặc 'image/jpeg,image/png' thành 'PDF, DOCX', 'JPEG, PNG'.
const fileTypes = (accept?: string) => (accept ?? '').split(',').map((type) => type.trim().replace(/^.*[./]/, '').toUpperCase()).filter((type) => type && type !== '*').join(', ');
const fileSize = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${fmtNumber(bytes / 1024 / 1024, 1)} MB`);

// Ô tệp thật nằm trong suốt phía trên nên vẫn bấm, kéo thả và dùng bàn phím như thường.
export function FileInput({ id, accept, multiple, onChange, ...props }: { id?: string; accept?: string; multiple?: boolean; onChange: (files: File[]) => void; 'aria-describedby'?: string }) {
  const [files, setFiles] = useState<File[]>([]);
  const [over, setOver] = useState(false);
  const percent = useUploadPercent();
  const title = files.map((f) => f.name).join(', ') || t('Chưa chọn tệp');
  return (
    <div className={cn('focus-within:border-primary focus-within:ring-primary/20 relative overflow-hidden rounded-lg border border-dashed px-4 py-3 text-sm transition-colors duration-150 focus-within:ring-3', over ? 'border-primary bg-primary-soft' : 'border-input bg-muted/40 hover:border-primary')}>
      <div aria-hidden className="flex items-center gap-3">
        <span className="bg-card text-primary flex size-9 flex-none items-center justify-center rounded-md border">{files.length ? <FileText className="size-4" /> : <Upload className="size-4" />}</span>
        <span className="min-w-0 flex-1">
          {files.length ? (
            files.map((f) => (
              <span key={f.name} className="flex justify-between gap-3">
                <span className="truncate font-medium">{f.name}</span>
                <span className="num text-muted-foreground flex-none text-xs leading-5">{fileSize(f.size)}</span>
              </span>
            ))
          ) : (
            <>
              <span className="block font-medium">{t('Kéo tệp vào hoặc bấm để chọn')}</span>
              {!props['aria-describedby'] && fileTypes(accept) ? <span className="text-muted-foreground block text-xs">{fileTypes(accept)}</span> : null}
            </>
          )}
        </span>
      </div>
      {percent !== null && files.length ? (
        <div className="mt-2.5">
          <div role="progressbar" aria-label={t('Đang tải lên')} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="bg-muted h-1.5 overflow-hidden rounded-full">
            <div className="bg-primary h-full rounded-full transition-[width] duration-150" style={{ width: `${percent}%` }} />
          </div>
          <p className="text-muted-foreground num mt-1 text-xs">{percent < 100 ? t('Đang tải lên {percent}%', { percent }) : t('Đã tải lên, đang xử lý...')}</p>
        </div>
      ) : null}
      <input
        {...props}
        id={id}
        type="file"
        title={title}
        accept={accept}
        multiple={multiple}
        className="absolute inset-0 size-full cursor-pointer opacity-0"
        onDragEnter={() => setOver(true)}
        onDragLeave={() => setOver(false)}
        onDrop={() => setOver(false)}
        onChange={(e) => {
          const next = [...(e.target.files ?? [])];
          setFiles(next);
          onChange(next);
        }}
      />
    </div>
  );
}

interface Choice {
  value: string;
  label: string;
  group?: string;
}

// Danh sách dài hơn mức này (nhân viên, phòng ban, chức danh...) thì ô chọn có tìm kiếm.
export const SEARCH_FROM = 10;

const matches = (label: string, query: string) => fold(label).includes(fold(query.trim()));

export function SearchSelect({ id, value, onChange, options, placeholder, none, className, ...props }: { id?: string; value: string; onChange: (value: string) => void; options: Choice[]; placeholder: string; none?: string; className?: string; 'aria-label'?: string; 'aria-describedby'?: string }) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);
  const pick = (next: string) => {
    onChange(next);
    setOpen(false);
  };
  const item = (choice: Choice) => (
    <CommandItem key={choice.value} value={choice.value || 'none'} keywords={[choice.label]} onSelect={() => pick(choice.value)} className="max-md:min-h-11">
      <span className="min-w-0 flex-1">{choice.label}</span>
      {choice.value === value ? <Check aria-hidden className="text-primary" /> : null}
    </CommandItem>
  );
  return (
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>
        <button
          {...props}
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowDown') return;
            e.preventDefault();
            setOpen(true);
          }}
          className={cn('border-input bg-card focus:border-primary focus:ring-primary/20 flex h-9 w-full items-center justify-between gap-1 rounded-md border px-3 py-2 text-sm shadow-xs focus:ring-3 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50', className)}
        >
          <span className={cn('truncate', !selected && !none && 'text-muted-foreground')}>{selected?.label ?? none ?? placeholder}</span>
          <ChevronDown aria-hidden className="size-4 flex-none opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[max(var(--radix-popover-trigger-width),16rem)] max-w-[calc(100vw-1rem)] p-0">
        <Command defaultValue={value || undefined} filter={(_, query, keywords) => (matches(keywords?.[0] ?? '', query) ? 1 : 0)}>
          <CommandInput placeholder={t('Tìm trong danh sách')} aria-label={t('Tìm trong danh sách')} />
          <CommandList>
            <CommandEmpty>{t('Không có mục phù hợp.')}</CommandEmpty>
            {none ? <CommandGroup>{item({ value: '', label: none })}</CommandGroup> : null}
            {[...new Set(options.map((o) => o.group))].map((group) => (
              <CommandGroup key={group ?? ''} heading={group}>{options.filter((o) => o.group === group).map(item)}</CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

// Danh sách giá trị (nguồn ứng viên, loại văn bản...): mỗi giá trị một ô, thêm, sửa, xóa từng dòng.
export function ListInput({ id, label, value, onChange, ...props }: { id?: string; label: string; value: string[]; onChange: (value: string[]) => void; 'aria-describedby'?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [added, setAdded] = useState(0);
  useEffect(() => {
    if (added) [...(box.current?.querySelectorAll('input') ?? [])].at(-1)?.focus();
  }, [added]);
  const add = () => {
    // Dòng cuối còn trống thì quay lại dòng đó thay vì thêm dòng trống nữa.
    if (value.at(-1) !== '') onChange([...value, '']);
    setAdded(added + 1);
  };
  const repeated = (text: string, index: number) => Boolean(text.trim()) && value.findIndex((v) => v.trim() === text.trim()) < index;
  return (
    <div ref={box} role="group" aria-label={label} className="space-y-1.5">
      {value.map((text, index) => (
        <div key={index}>
          <div className="flex items-center gap-1">
            <Input
              {...props}
              id={index ? undefined : id}
              aria-label={t('{label}, dòng {n}', { label, n: index + 1 })}
              aria-invalid={repeated(text, index) || undefined}
              value={text}
              onChange={(e) => onChange(value.map((v, i) => (i === index ? e.target.value : v)))}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                add();
              }}
            />
            <Button type="button" variant="ghost" size="icon" className="text-muted-foreground flex-none" aria-label={t('Xóa {name}', { name: text || t('dòng trống') })} onClick={() => onChange(value.filter((_, i) => i !== index))}><X /></Button>
          </div>
          {repeated(text, index) ? <p role="alert" className="text-destructive mt-1 text-xs">{t('Trùng với một dòng phía trên.')}</p> : null}
        </div>
      ))}
      <Button id={value.length ? undefined : id} type="button" variant="outline" size="sm" onClick={add}><Plus />{t('Thêm dòng')}</Button>
    </div>
  );
}

// Chọn nhiều trong danh sách dài: tìm theo tên, luôn thấy đã chọn bao nhiêu kể cả khi đang lọc.
export function CheckList({ label, value, onToggle, options }: { label: string; value: string[]; onToggle: (value: string, on: boolean) => void; options: Choice[] }) {
  const [query, setQuery] = useState('');
  const searchable = options.length > SEARCH_FROM;
  const shown = options.filter((o) => matches(o.label, query));
  return (
    <div role="group" aria-label={label} className="rounded-md border">
      {searchable ? (
        <div className="flex items-center gap-2 border-b px-2">
          <Search aria-hidden className="text-muted-foreground size-4 flex-none" />
          <input
            className="placeholder:text-muted-foreground h-9 min-w-0 flex-1 bg-transparent text-sm outline-none"
            placeholder={t('Tìm trong danh sách')}
            aria-label={t('Tìm trong danh sách')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
          />
          <span role="status" className="text-muted-foreground flex-none text-xs">{t('Đã chọn {n}', { n: value.length })}</span>
        </div>
      ) : null}
      <div className="max-h-44 overflow-y-auto p-2">
        {shown.map((option) => (
          <label key={option.value} className="hover:bg-muted flex items-center gap-2 rounded px-1 py-1 max-md:min-h-11">
            <Checkbox checked={value.includes(option.value)} onCheckedChange={(on) => onToggle(option.value, Boolean(on))} />
            {option.label}
          </label>
        ))}
        {!shown.length ? <p className="text-muted-foreground py-3 text-center text-sm">{t('Không có mục phù hợp.')}</p> : null}
      </div>
    </div>
  );
}
