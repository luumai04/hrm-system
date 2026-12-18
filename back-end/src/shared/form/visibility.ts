import { conditionVars } from './conditions.ts';
import type { FormSchema } from './schema.ts';

type Answers = Record<string, unknown>;
type Node = Record<string, unknown>;

const isBlank = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
// Giá trị từ ô nhập thường là chuỗi ("3", "true"), nên so bằng theo chữ; chưa nhập gì thì chỉ bằng "chưa nhập".
const same = (a: unknown, b: unknown) => (isBlank(a) || isBlank(b) ? isBlank(a) && isBlank(b) : String(a) === String(b));
const num = (v: unknown) => (isBlank(v) || typeof v === 'boolean' ? Number.NaN : Number(v));

const COMPARE: Record<string, (a: unknown, b: unknown) => boolean> = {
  '==': same,
  '!=': (a, b) => !same(a, b),
  '>': (a, b) => num(a) > num(b),
  '>=': (a, b) => num(a) >= num(b),
  '<': (a, b) => num(a) < num(b),
  '<=': (a, b) => num(a) <= num(b),
  in: (needle, haystack) => Array.isArray(haystack) && haystack.some((x) => same(x, needle)),
};

const operand = (value: unknown, answers: Answers): unknown => {
  const name = (value as { var?: unknown } | null)?.var;
  return typeof name === 'string' ? answers[name] : value;
};

function run(node: Node, answers: Answers): boolean {
  const [operator] = Object.keys(node);
  const args = node[operator!];
  if (operator === 'and') return (args as Node[]).every((n) => run(n, answers));
  if (operator === 'or') return (args as Node[]).some((n) => run(n, answers));
  if (operator === '!') return !run((Array.isArray(args) ? args[0] : args) as Node, answers);
  const [a, b] = args as unknown[];
  return COMPARE[operator!]!(operand(a, answers), operand(b, answers));
}

// Chỉ chạy các toán tử đã cho phép ở conditions.ts; điều kiện lạ thì coi như sai, trường đó không hiện.
export function evaluate(condition: unknown, answers: Answers): boolean {
  return conditionVars(condition) !== null && run(condition as Node, answers);
}

// Key các trường đang hiện. Điều kiện chỉ trỏ lên trường đứng trước nên xét một lượt từ trên xuống:
// trường bị ẩn thì coi như chưa nhập, kéo theo các trường phụ thuộc vào nó cũng ẩn.
export function visibleKeys(form: FormSchema, answers: Answers): Set<string> {
  const effective: Answers = { ...answers };
  const visible = new Set<string>();
  for (const field of form.fields) {
    if (!field.visibleWhen || evaluate(field.visibleWhen, effective)) visible.add(field.key);
    else delete effective[field.key];
  }
  return visible;
}

// Bỏ giá trị của trường đang ẩn trước khi lưu đơn.
export function pruneHidden(form: FormSchema, answers: Answers): Answers {
  const visible = visibleKeys(form, answers);
  return Object.fromEntries(Object.entries(answers).filter(([key]) => visible.has(key)));
}
