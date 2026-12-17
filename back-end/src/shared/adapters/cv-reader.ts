import { mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const MIN_PAGE_CHARS = 50; // BR-AIE-01
const OCR_SCALE = 2; // Ảnh scan cần khoảng 150 dpi để Tesseract đọc được dấu tiếng Việt.
// Dòng Tesseract tự tin dưới mức này thường là hoa văn, đường kẻ trang trí đọc thành chữ rác (thử trên CV scan 16/12/2026: rác 43, tiêu đề 68-72, nội dung 86-96).
const MIN_LINE_CONFIDENCE = 50;

// Tín hiệu riêng: file hỏng không nên thử lại như lỗi mô hình (BR-AIE-01).
export class UnreadableFile extends Error {}

export interface CvText {
  text: string;
  pages: number;
  pagesRead: number;
  ocrPages: number;
}

type Pdfjs = typeof import('pdfjs-dist/legacy/build/pdf.mjs');
type PdfDocument = Awaited<ReturnType<Pdfjs['getDocument']>['promise']>;
type PdfPage = Awaited<ReturnType<PdfDocument['getPage']>>;

// Thư viện đọc file nặng và có phần native, nên chỉ nạp khi thật sự có CV cần đọc.
async function ocrImages(images: Buffer[]) {
  const { createWorker } = await import('tesseract.js');
  const cachePath = join(resolve(process.env.STORAGE_DIR || 'storage'), 'tessdata');
  mkdirSync(cachePath, { recursive: true });
  const worker = await createWorker(['vie', 'eng'], 1, { cachePath });
  // Chế độ tự nhận bố cục (PSM 3): CV có cột và tên cỡ chữ lớn, chế độ mặc định coi cả trang là một khối nên bỏ sót dòng họ tên.
  await worker.setParameters({ tessedit_pageseg_mode: '3' as never });
  try {
    const texts: string[] = [];
    for (const image of images) {
      const { data } = await worker.recognize(image, {}, { blocks: true });
      const paragraphs = (data.blocks ?? []).flatMap((block) => block.paragraphs.map((p) => p.lines.filter((l) => l.confidence >= MIN_LINE_CONFIDENCE).map((l) => l.text.trim()).filter(Boolean).join('\n')));
      texts.push(paragraphs.filter(Boolean).join('\n\n'));
    }
    return texts;
  } finally {
    await worker.terminate();
  }
}

async function renderPage(page: PdfPage) {
  const { createCanvas } = await import('@napi-rs/canvas');
  const viewport = page.getViewport({ scale: OCR_SCALE });
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  await page.render({ canvas: canvas as never, viewport }).promise;
  return canvas.toBuffer('image/png');
}

async function readPdf(data: Uint8Array, maxPages: number, signal: AbortSignal): Promise<CvText> {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = getDocument({ data, verbosity: 0 });
  const pdf = await task.promise.catch(() => {
    throw new UnreadableFile('PDF hỏng hoặc có mật khẩu');
  });
  try {
    const pagesRead = Math.min(pdf.numPages, maxPages);
    const texts: string[] = [];
    const scans: { index: number; image: Buffer }[] = [];
    for (let n = 1; n <= pagesRead; n += 1) {
      signal.throwIfAborted();
      const page = await pdf.getPage(n);
      const { items } = await page.getTextContent();
      const text = items.map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : '')).join('');
      texts.push(text);
      if (text.replace(/\s/g, '').length < MIN_PAGE_CHARS) scans.push({ index: n - 1, image: await renderPage(page) });
    }
    if (scans.length) {
      const read = await ocrImages(scans.map((s) => s.image));
      scans.forEach((scan, i) => {
        texts[scan.index] = read[i];
      });
    }
    return { text: texts.join('\n\n'), pages: pdf.numPages, pagesRead, ocrPages: scans.length };
  } finally {
    await task.destroy();
  }
}

async function readDocx(buffer: Buffer): Promise<CvText> {
  const { default: mammoth } = await import('mammoth');
  const { value } = await mammoth.extractRawText({ buffer }).catch(() => {
    throw new UnreadableFile('DOCX hỏng');
  });
  return { text: value, pages: 1, pagesRead: 1, ocrPages: 0 };
}

// Nhận nội dung file thay vì đường dẫn, vì CV có thể nằm trên S3.
export async function readCv(buffer: Buffer, mime: string, maxPages: number, signal: AbortSignal) {
  const result = mime === 'application/pdf' ? await readPdf(new Uint8Array(buffer), maxPages, signal) : await readDocx(buffer);
  const text = result.text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (!text) throw new UnreadableFile('Không có chữ sau khi đọc');
  return { ...result, text };
}
