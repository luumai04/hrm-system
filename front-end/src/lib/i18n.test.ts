import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parseSync } from 'vite';
import { expect, test } from 'vitest';
import { en } from '@i18n/en';

// Mọi câu đi qua t() trong hai phần mã nguồn phải có bản tiếng Anh, đủ tham số.
const ROOT = join(import.meta.dirname, '../../..');

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : files(path);
    return /\.tsx?$/.test(entry.name) && !/\.(test|d)\.ts$/.test(entry.name) ? [path] : [];
  });
}

type Node = { type: string; [key: string]: unknown };
function walk(value: unknown, visit: (node: Node) => void) {
  if (Array.isArray(value)) for (const item of value) walk(item, visit);
  else if (value && typeof value === 'object') {
    if ('type' in value) visit(value as Node);
    for (const child of Object.values(value)) walk(child, visit);
  }
}

function keysOf(path: string) {
  const keys: string[] = [];
  walk(parseSync(path, readFileSync(path, 'utf8')).program, (node) => {
    if (node.type !== 'CallExpression' || (node.callee as { name?: string }).name !== 't') return;
    // t(ngắn ? 'A' : 'B') cũng tính cả hai câu.
    const collect = (arg: Node) => {
      if (arg?.type === 'Literal' && typeof arg.value === 'string') keys.push(arg.value);
      if (arg?.type === 'ConditionalExpression') [arg.consequent, arg.alternate].forEach((branch) => collect(branch as Node));
    };
    collect((node.arguments as Node[])[0]);
  });
  return keys;
}

const holes = (text: string) => [...new Set([...text.matchAll(/\{(\w+)[}?]/g)].map((m) => m[1]))].sort();

test('Câu nào dùng t() cũng có bản tiếng Anh', () => {
  const missing = ['back-end/src', 'front-end/src'].flatMap((dir) => files(join(ROOT, dir))).flatMap((path) =>
    keysOf(path).filter((key) => !Object.hasOwn(en, key)).map((key) => `${relative(ROOT, path)}: ${key}`));
  expect(missing).toEqual([]);
});

test('Bản tiếng Anh dùng đủ và đúng tham số của câu gốc', () => {
  const wrong = Object.entries(en).filter(([vi, text]) => holes(vi).join() !== holes(text).join()).map(([vi, text]) => `${vi} -> ${text}`);
  expect(wrong).toEqual([]);
});
