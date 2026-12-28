// Hàm dịch dùng chung cho back-end và front-end (front-end lấy qua @i18n).
// Câu tiếng Việt nằm ngay trong code và là khóa; en/ là từ điển tiếng Anh, thiếu bản dịch thì hiện câu tiếng Việt.
export const LANGUAGES = ['vi', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];
export type Params = Record<string, string | number | null | undefined>;
// Bản dịch có số ít, số nhiều viết {tham số?số ít|số nhiều}, vd. '{n} {n?day|days}'.
export type Dictionary = Record<string, string>;

let currentLanguage: () => Language = () => 'vi';
let english: Dictionary = {};

// Back-end lấy ngôn ngữ theo từng request, front-end theo trang đang mở.
export function configureI18n(source: () => Language, dictionary: Dictionary) {
  currentLanguage = source;
  english = dictionary;
}

export const language = () => currentLanguage();

// Từ trùng chữ khác nghĩa ghi thêm ngữ cảnh sau @@, vd. t('Công@@menu').
export function t(text: string, params?: Params): string {
  const template = currentLanguage() === 'en' && Object.hasOwn(english, text) ? english[text] : text.split('@@')[0];
  if (!params) return template;
  return template.replace(/\{(\w+)(?:\?([^|{}]*)\|([^{}]*))?\}/g, (all, name: string, one?: string, many?: string) => {
    if (!(name in params)) return all;
    if (one === undefined) return String(params[name] ?? '');
    return Number(params[name]) === 1 ? one : many!;
  });
}
