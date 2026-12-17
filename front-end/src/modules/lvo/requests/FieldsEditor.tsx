import { ArrowDown, ArrowUp, GripVertical, Lock, Pencil, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { customFields, FIELD_TYPE_LABELS, normaliseLayout, SUGGESTED_FIELDS, SYSTEM_ITEMS, type CustomField, type FieldType, type LayoutItem } from '@/lib/request-fields';
import { cn } from '@/lib/utils';

const keyOf = (item: LayoutItem) => ('system' in item ? `s:${item.system}` : `c:${item.key}`);
const isChoice = (type: FieldType) => type === 'select' || type === 'multiselect';
const newField = (): CustomField => ({ key: `f_${Math.random().toString(36).slice(2, 10)}`, label: '', type: 'text', required: false });

function FieldSettings({ field, onChange }: { field: CustomField; onChange: (field: CustomField) => void }) {
  return (
    <div className="grid w-full gap-2 sm:grid-cols-[1fr_10rem]">
      <Input aria-label="Tên trường" placeholder="Tên trường" value={field.label} onChange={(e) => onChange({ ...field, label: e.target.value })} />
      <Select value={field.type} onValueChange={(type) => onChange({ ...field, type: type as FieldType })}>
        <SelectTrigger aria-label="Kiểu trường" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Object.entries(FIELD_TYPE_LABELS).map(([value, label]) => (
            <SelectItem key={value} value={value}>{label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      {isChoice(field.type) ? (
        <Textarea aria-label="Các lựa chọn" className="sm:col-span-2" rows={3} placeholder="Mỗi dòng một lựa chọn" value={(field.options ?? []).join('\n')} onChange={(e) => onChange({ ...field, options: e.target.value.split('\n') })} />
      ) : null}
      {field.type !== 'boolean' ? (
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <Checkbox checked={field.required} onCheckedChange={(on) => onChange({ ...field, required: Boolean(on) })} />
          Bắt buộc điền
        </label>
      ) : null}
    </div>
  );
}

// Trường của một loại đơn: trường hệ thống đi theo đơn gốc (chỉ đổi vị trí), trường thêm do HR đặt.
// Kéo thả bằng chuột; nút lên xuống cho bàn phím và điện thoại.
export function FieldsEditor({ base, value, onChange }: { base: string; value: LayoutItem[]; onChange: (layout: LayoutItem[]) => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const layout = normaliseLayout(base, value);
  const system = SYSTEM_ITEMS[base] ?? [];
  const custom = customFields(layout);

  const move = (from: number, to: number) => {
    if (to < 0 || to >= layout.length || from === to) return;
    const next = [...layout];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  };
  const replace = (field: CustomField) => onChange(layout.map((l) => ('key' in l && l.key === field.key ? field : l)));
  const remove = (key: string) => onChange(layout.filter((l) => !('key' in l && l.key === key)));
  const add = (field: CustomField) => onChange([...layout, field]);

  return (
    <section className="space-y-2" aria-label="Trường trong đơn">
      <div>
        <p className="text-muted-foreground text-xs">Kéo hoặc bấm mũi tên để xếp thứ tự. Trường hệ thống đi theo đơn gốc nên không bỏ được. Đơn đã gửi giữ nguyên trường lúc gửi.</p>
      </div>
      <ul className="space-y-1.5">
        {layout.map((item, index) => {
          const field = 'key' in item ? item : null;
          const label = field ? field.label || 'Trường mới' : system.find((s) => s.key === (item as { system: string }).system)!.label;
          return (
            <li
              key={keyOf(item)}
              aria-label={label}
              draggable={!field || editing !== field.key}
              onDragStart={() => setDragging(index)}
              onDragEnd={() => setDragging(null)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (dragging !== null) move(dragging, index);
                setDragging(null);
              }}
              className={cn('bg-card rounded-lg border px-2 py-1.5', dragging === index && 'opacity-50')}
            >
              <div className="flex items-center gap-2">
                <GripVertical aria-hidden className="text-muted-foreground size-4 flex-none cursor-grab" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{label}{field?.required ? <span className="text-destructive"> *</span> : null}</span>
                  <span className="text-muted-foreground flex items-center gap-1 text-xs">
                    {field ? FIELD_TYPE_LABELS[field.type] : <><Lock aria-hidden className="size-3" />Trường hệ thống</>}
                  </span>
                </span>
                <Button type="button" size="icon" variant="ghost" className="size-8" aria-label={`Chuyển ${label} lên`} disabled={index === 0} onClick={() => move(index, index - 1)}><ArrowUp /></Button>
                <Button type="button" size="icon" variant="ghost" className="size-8" aria-label={`Chuyển ${label} xuống`} disabled={index === layout.length - 1} onClick={() => move(index, index + 1)}><ArrowDown /></Button>
                {field ? (
                  <>
                    <Button type="button" size="icon" variant="ghost" className="size-8" aria-label={`Sửa trường ${label}`} aria-expanded={editing === field.key} onClick={() => setEditing(editing === field.key ? null : field.key)}><Pencil /></Button>
                    <Button type="button" size="icon" variant="ghost" className="size-8" aria-label={`Bỏ trường ${label}`} onClick={() => remove(field.key)}><X /></Button>
                  </>
                ) : null}
              </div>
              {field && editing === field.key ? (
                <div className="mt-2">
                  <FieldSettings field={field} onChange={replace} />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      <fieldset className="min-w-0 space-y-1.5">
        <legend className="text-muted-foreground text-xs">Trường gợi ý, tích để thêm</legend>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {SUGGESTED_FIELDS.map((suggested) => {
            const used = custom.find((f) => f.key === suggested.key);
            // Đã có trường cùng tên (hoặc đã có trường số tiền) thì không tích thêm được.
            const blocked = !used && custom.some((f) => f.label.trim().toLowerCase() === suggested.label.toLowerCase() || (suggested.type === 'money' && f.type === 'money'));
            return (
              <label key={suggested.key} className="flex items-center gap-2 text-sm">
                <Checkbox checked={Boolean(used)} disabled={blocked} onCheckedChange={(on) => (on ? add(suggested) : remove(suggested.key))} />
                {suggested.label}
              </label>
            );
          })}
        </div>
      </fieldset>
      <Button type="button" size="sm" variant="outline" onClick={() => { const field = newField(); add(field); setEditing(field.key); }}>
        <Plus />Thêm trường
      </Button>
    </section>
  );
}
