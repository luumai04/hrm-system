const COMPARE = ['==', '!=', '>', '>=', '<', '<=', 'in'];

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isLiteral = (v: unknown) => ['string', 'number', 'boolean'].includes(typeof v);
const varOf = (v: unknown) => (isObject(v) && Object.keys(v).length === 1 && typeof v.var === 'string' ? v.var : null);

// Đọc cây điều kiện: trả các key được nhắc tới, hoặc null khi có toán tử hay toán hạng ngoài danh sách cho phép.
export function conditionVars(condition: unknown): string[] | null {
  if (!isObject(condition)) return null;
  const [operator, ...others] = Object.keys(condition);
  if (!operator || others.length) return null;
  const args = condition[operator];

  if (operator === 'and' || operator === 'or') return Array.isArray(args) && args.length ? joined(args.map(conditionVars)) : null;
  if (operator === '!') return conditionVars(Array.isArray(args) && args.length === 1 ? args[0] : args);
  if (!COMPARE.includes(operator) || !Array.isArray(args) || args.length !== 2) return null;

  const vars: string[] = [];
  for (const operand of args) {
    const key = varOf(operand);
    if (key !== null) vars.push(key);
    else if (!isLiteral(operand) && !(Array.isArray(operand) && operand.every(isLiteral))) return null;
  }
  // So hai hằng số với nhau thì điều kiện luôn đúng hoặc luôn sai.
  return vars.length ? vars : null;
}

const joined = (lists: (string[] | null)[]) => (lists.every((l) => l !== null) ? lists.flat() : null);
