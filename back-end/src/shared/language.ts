import { AsyncLocalStorage } from 'node:async_hooks';
import { en } from './i18n/en/index.ts';
import { configureI18n, type Language } from './i18n/index.ts';

const current = new AsyncLocalStorage<Language>();
configureI18n(() => current.getStore() ?? 'vi', en);

// Chạy một việc theo ngôn ngữ của một người: người gọi API, hoặc người nhận thông báo.
export const runInLanguage = <T>(language: Language, run: () => T): T => current.run(language, run);
