// AI làm rõ JD chỉ là gợi ý (chốt 23/12/2026): HR tick từng dòng của bản AI viết lại, ghép vào ô soạn rồi vẫn sửa tay được.
export type JdKey = 'description' | 'requirements' | 'benefits';
export type JdParts = Record<JdKey, string>;
export type Picked = Record<JdKey, boolean[]>;

const KEYS: JdKey[] = ['description', 'requirements', 'benefits'];

export const jdLines = (text: string) => text.split('\n').map((l) => l.trim()).filter(Boolean);

export const allPicked = (clarified: JdParts): Picked =>
  Object.fromEntries(KEYS.map((k) => [k, jdLines(clarified[k]).map(() => true)])) as Picked;

// Phần nào có dòng được tick thì thay bằng các dòng đó; không tick dòng nào thì giữ bản nháp.
export function pickedJd(draft: JdParts, clarified: JdParts, picked: Picked): JdParts {
  return Object.fromEntries(
    KEYS.map((k) => {
      const chosen = jdLines(clarified[k]).filter((_, i) => picked[k][i]);
      return [k, chosen.length ? chosen.join('\n') : draft[k]];
    }),
  ) as JdParts;
}

// So từng câu của bản nháp (Trưởng phòng hay viết liền một đoạn), bỏ gạch đầu dòng, dấu câu cuối và chữ hoa.
const plain = (s: string) => s.normalize('NFC').trim().replace(/^[-–•*]\s*/, '').replace(/[.;,:!]+$/, '').replace(/\s+/g, ' ').toLocaleLowerCase('vi');
export const sameAsDraft = (line: string, draft: string) =>
  draft.split(/\n|(?<=[.;])\s+/).some((sentence) => sentence.trim() && plain(sentence) === plain(line));
