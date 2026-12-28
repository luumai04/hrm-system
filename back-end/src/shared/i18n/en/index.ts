import type { Dictionary } from '../index.ts';
import att from './att.ts';
import common from './common.ts';
import core from './core.ts';
import lvo from './lvo.ts';
import rec from './rec.ts';
import server_ai from './server_ai.ts';
import server_att from './server_att.ts';
import server_core from './server_core.ts';
import server_lvo from './server_lvo.ts';
import server_rec from './server_rec.ts';
import server_shared from './server_shared.ts';
import shell from './shell.ts';

// Từ điển tiếng Anh, chia theo phần của hệ thống. Thuật ngữ theo docs/Thuật ngữ hệ thống.md.
export const en: Dictionary = { ...att, ...common, ...core, ...lvo, ...rec, ...server_ai, ...server_att, ...server_core, ...server_lvo, ...server_rec, ...server_shared, ...shell };
