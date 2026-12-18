import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Link2, Pencil, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { isChoice, isNumeric, parseForm, type Field, type FieldType, type FormSchema, type Issue } from '@form';
import { addField, addOption, changeType, conditionIssues, moveField, removeField, removeOption, renameOption, setCondition, updateField, type ConditionDraft } from './builder-model';
import { ConditionEditor } from './ConditionEditor';
import { FIELD_TYPE_LABELS, FIELD_TYPES } from './field-types';

// Trường đang được effect dùng: không bỏ được, chỉ đổi sang kiểu effect nhận, giữ bắt buộc nếu tham số đòi.
export interface BoundField {
  param: string;
  types: FieldType[];
  required: boolean;
}

interface Props {
  value: FormSchema;
  onChange: (form: FormSchema) => void;
  bound?: Record<string, BoundField>;
  // Lỗi thêm từ ngoài (vd. checkFormVersion khi liên kết effect) gộp với lỗi của chính form.
  issues?: Issue[];
}

const toNumber = (text: string) => (text.trim() === '' ? undefined : Number(text));

function FieldSettings({ form, field, bound, onChange, onType, onOption, onCondition }: { form: FormSchema; field: Field; bound?: BoundField; onCondition: (draft: ConditionDraft | undefined) => void; onChange: (change: Partial<Field>) => void; onType: (type: FieldType) => void; onOption: (action: { add: true } | { rename: [number, string] } | { remove: number }) => void }) {
  const id = `builder-${field.key}`;
  return (
    <div className="grid gap-3 border-t pt-3 sm:grid-cols-[1fr_12rem]">
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-label`}>Tên trường</Label>
        <Input id={`${id}-label`} value={field.label} placeholder="Ví dụ: Người bàn giao công việc" onChange={(e) => onChange({ label: e.target.value })} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-type`}>Kiểu trường</Label>
        <Select value={field.type} onValueChange={(type) => onType(type as FieldType)}>
          <SelectTrigger id={`${id}-type`} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FIELD_TYPES.filter((t) => !bound || bound.types.includes(t)).map((t) => (
              <SelectItem key={t} value={t}>{FIELD_TYPE_LABELS[t]}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor={`${id}-help`}>Hướng dẫn nhập (không bắt buộc)</Label>
        <Input id={`${id}-help`} value={field.help ?? ''} onChange={(e) => onChange({ help: e.target.value || undefined })} />
      </div>
      {isChoice(field.type) ? (
        <fieldset className="space-y-1.5 sm:col-span-2">
          <legend className="text-sm font-medium">Các lựa chọn</legend>
          {field.options?.map((option, index) => (
            <div key={option.value} className="flex items-center gap-1.5">
              <Input aria-label={`Lựa chọn ${index + 1}`} value={option.label} onChange={(e) => onOption({ rename: [index, e.target.value] })} />
              <Button type="button" size="icon" variant="ghost" className="size-8 flex-none" aria-label={`Bỏ lựa chọn ${index + 1}`} disabled={(field.options?.length ?? 0) <= 1} onClick={() => onOption({ remove: index })}>
                <X />
              </Button>
            </div>
          ))}
          <Button type="button" size="sm" variant="outline" onClick={() => onOption({ add: true })}>
            <Plus />Thêm lựa chọn
          </Button>
        </fieldset>
      ) : null}
      {isNumeric(field.type) ? (
        <div className="grid grid-cols-2 gap-3 sm:col-span-2">
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-min`}>Nhỏ nhất</Label>
            <Input id={`${id}-min`} type="number" value={field.min ?? ''} onChange={(e) => onChange({ min: toNumber(e.target.value) })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-max`}>Lớn nhất</Label>
            <Input id={`${id}-max`} type="number" value={field.max ?? ''} onChange={(e) => onChange({ max: toNumber(e.target.value) })} />
          </div>
        </div>
      ) : null}
      {bound ? (
        <p className="text-muted-foreground text-xs sm:col-span-2">Trường đang dùng cho {bound.param} nên luôn hiện, không đặt điều kiện ẩn được.</p>
      ) : (
        <ConditionEditor form={form} field={field} onChange={onCondition} />
      )}
      {field.type !== 'boolean' ? (
        <div className="flex items-center gap-2 sm:col-span-2">
          <Switch id={`${id}-required`} checked={field.required} disabled={bound?.required} onCheckedChange={(required) => onChange({ required })} />
          <Label htmlFor={`${id}-required`}>Bắt buộc điền{bound?.required ? ' (do tính năng đang dùng trường này yêu cầu)' : ''}</Label>
        </div>
      ) : null}
    </div>
  );
}

interface CardProps {
  form: FormSchema;
  field: Field;
  bound?: BoundField;
  messages: string[];
  open: boolean;
  onToggle: () => void;
  onRemove: () => void;
  onChange: (change: Partial<Field>) => void;
  onType: (type: FieldType) => void;
  onCondition: (draft: ConditionDraft | undefined) => void;
  onOption: Parameters<typeof FieldSettings>[0]['onOption'];
}

function FieldCard({ form, field, bound, messages, open, onToggle, onRemove, onChange, onType, onCondition, onOption }: CardProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: field.key });
  const name = field.label || 'Trường chưa đặt tên';
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} aria-label={name} className={cn('bg-card space-y-2 rounded-lg border px-2 py-1.5', messages.length && 'border-destructive', isDragging && 'relative z-10 opacity-70 shadow-md')}>
      <div className="flex items-center gap-2">
        <button ref={setActivatorNodeRef} type="button" className="text-muted-foreground flex size-8 flex-none cursor-grab touch-none items-center justify-center rounded" aria-label={`Kéo ${name} để đổi vị trí`} {...attributes} {...listeners}>
          <GripVertical aria-hidden className="size-4" />
        </button>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">
            {name}
            {field.required ? <span className="text-destructive"> *</span> : null}
          </span>
          <span className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-xs">
            {FIELD_TYPE_LABELS[field.type]}
            {bound ? (
              <span className="text-primary flex items-center gap-1">
                <Link2 aria-hidden className="size-3" />Dùng cho: {bound.param}
              </span>
            ) : null}
          </span>
        </span>
        <Button type="button" size="icon" variant="ghost" className="size-8" aria-label={`Sửa trường ${name}`} aria-expanded={open} onClick={onToggle}>
          <Pencil />
        </Button>
        <Button type="button" size="icon" variant="ghost" className="size-8" aria-label={`Bỏ trường ${name}`} title={bound ? `Đang dùng cho ${bound.param} nên không bỏ được` : undefined} disabled={Boolean(bound)} onClick={onRemove}>
          <X />
        </Button>
      </div>
      {messages.map((m) => (
        <p key={m} role="alert" className="text-destructive px-1 text-xs">{m}</p>
      ))}
      {open ? <FieldSettings form={form} field={field} bound={bound} onChange={onChange} onType={onType} onCondition={onCondition} onOption={onOption} /> : null}
    </li>
  );
}

// Trình dựng form đơn từ: HR thêm, sửa, xếp thứ tự trường. Chỉ giữ form ở bộ nhớ, trang chứa nó lo việc lưu.
export function FormBuilder({ value, onChange, bound = {}, issues = [] }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  // Lỗi của form và lỗi từ ngoài có thể trùng nhau (checkFormVersion cũng chạy lại luật form), chỉ hiện một lần.
  const all = [...parseForm(value).issues, ...conditionIssues(value), ...issues].filter((i, n, list) => list.findIndex((o) => o.field === i.field && o.message === i.message) === n);
  const known = new Set(value.fields.map((f) => f.key));
  // Lỗi chung của cả form (không thuộc trường nào) hiện ở đầu danh sách.
  const general = [...new Set(all.filter((i) => !known.has(i.field)).map((i) => i.message))];
  const labelOf = (id: unknown) => value.fields.find((f) => f.key === id)?.label || 'Trường chưa đặt tên';

  const drop = ({ active, over }: DragEndEvent) => over && onChange(moveField(value, String(active.id), String(over.id)));
  const add = (type: FieldType) => {
    const next = addField(value, type);
    onChange(next);
    setOpen(next.fields.at(-1)!.key);
  };

  return (
    <section className="space-y-2" aria-label="Trường trong đơn">
      <p className="text-muted-foreground text-xs">Kéo biểu tượng bên trái hoặc dùng phím cách rồi mũi tên để xếp thứ tự. Đơn đã gửi giữ nguyên trường lúc gửi.</p>
      {general.map((m) => (
        <p key={m} role="alert" className="text-destructive text-xs">{m}</p>
      ))}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={drop}
        accessibility={{
          screenReaderInstructions: { draggable: 'Bấm phím cách để nhấc trường lên, dùng mũi tên lên xuống để di chuyển, bấm phím cách lần nữa để thả, Esc để hủy.' },
          announcements: {
            onDragStart: ({ active }) => `Đã nhấc ${labelOf(active.id)}.`,
            onDragOver: ({ active, over }) => (over ? `${labelOf(active.id)} đang ở vị trí của ${labelOf(over.id)}.` : undefined),
            onDragEnd: ({ active, over }) => (over ? `Đã thả ${labelOf(active.id)} vào vị trí của ${labelOf(over.id)}.` : `Đã thả ${labelOf(active.id)}.`),
            onDragCancel: ({ active }) => `Đã hủy, ${labelOf(active.id)} về chỗ cũ.`,
          },
        }}
      >
        <SortableContext items={value.fields.map((f) => f.key)} strategy={verticalListSortingStrategy}>
          <ul className="space-y-1.5">
            {value.fields.map((field) => (
              <FieldCard
                key={field.key}
                form={value}
                field={field}
                bound={bound[field.key]}
                messages={all.filter((i) => i.field === field.key).map((i) => i.message)}
                open={open === field.key}
                onToggle={() => setOpen(open === field.key ? null : field.key)}
                onRemove={() => onChange(removeField(value, field.key))}
                onChange={(change) => onChange(updateField(value, field.key, change))}
                onType={(type) => onChange(changeType(value, field.key, type))}
                onCondition={(draft) => onChange(setCondition(value, field.key, draft))}
                onOption={(action) => onChange('add' in action ? addOption(value, field.key) : 'rename' in action ? renameOption(value, field.key, action.rename[0], action.rename[1]) : removeOption(value, field.key, action.remove))}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      {!value.fields.length ? <p className="text-muted-foreground rounded-lg border border-dashed px-3 py-6 text-center text-sm">Form chưa có trường nào. Bấm Thêm trường để bắt đầu.</p> : null}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" size="sm" variant="outline">
            <Plus />Thêm trường
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-80 overflow-y-auto">
          {FIELD_TYPES.map((type) => (
            <DropdownMenuItem key={type} onSelect={() => add(type)}>{FIELD_TYPE_LABELS[type]}</DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </section>
  );
}
