import { readCv } from '../../../shared/adapters/cv-reader.ts';
import { embed, type ModelEndpoint } from '../../../shared/adapters/llm.ts';
import { nowStr } from '../../../shared/clock.ts';
import { tx } from '../../../shared/db.ts';
import { readStoredFile } from '../../../shared/files.ts';
import { setting } from '../../../shared/settings.ts';
import type { CoreApi } from '../../core/index.ts';
import * as repo from '../models/agt.repo.ts';
import { splitSections, type Citation } from '../models/policy.ts';

const MAX_PAGES = 200;
const EMBED_BATCH = 32;
const TOP_K = 5;

type CurrentDocument = Awaited<ReturnType<CoreApi['currentDocuments']>>[number];

export type KnowledgeService = ReturnType<typeof createKnowledgeService>;

// AGT-03: văn bản đang áp dụng ở Tài liệu công ty (CORE) được tách theo mục và tạo vector để tìm đoạn liên quan.
export function createKnowledgeService({ core }: { core: Pick<CoreApi, 'currentDocuments'> }) {
  let running: Promise<void> | null = null;

  const signal = () => AbortSignal.timeout(setting<number>('aie.timeout_seconds') * 1000);

  async function indexVersion(doc: CurrentDocument, embedding: ModelEndpoint) {
    const base = { versionId: doc.versionId, documentId: doc.documentId, embeddingModel: embedding.name, indexedAt: nowStr() };
    try {
      const file = (await readStoredFile(doc.fileId))!;
      const { text } = await readCv(await file.read(), file.mime, MAX_PAGES, signal());
      const parts = splitSections(text);
      const vectors: number[][] = [];
      for (let i = 0; i < parts.length; i += EMBED_BATCH) {
        // Gắn tên văn bản và mục vào đoạn để câu hỏi chung chung ("nghỉ cưới được mấy ngày") vẫn tìm ra đúng văn bản.
        vectors.push(...(await embed(embedding, parts.slice(i, i + EMBED_BATCH).map((p) => `${doc.title} - ${p.section}\n${p.text}`), signal())));
      }
      await tx(() => repo.saveIndex({ ...base, status: 'READY', error: null, chunkCount: parts.length }, parts.map((p, i) => ({ ...p, embedding: vectors[i] }))));
    } catch (error) {
      await repo.saveIndex({ ...base, status: 'FAILED', error: (error as Error).message.slice(0, 300), chunkCount: 0 }, []);
    }
  }

  // Làm cho chỗ đoạn văn khớp với danh sách văn bản đang áp dụng. Văn bản lỗi không thử lại tới khi đổi mô hình embedding.
  async function syncOnce(embedding: ModelEndpoint) {
    const current = await core.currentDocuments();
    await repo.dropIndexExcept(current.map((d) => d.versionId));
    const indexed = new Map((await repo.indexRows()).map((r) => [r.versionId, r]));
    for (const doc of current) {
      if (indexed.get(doc.versionId)?.embeddingModel !== embedding.name) await indexVersion(doc, embedding);
    }
    return current;
  }

  async function sync(embedding: ModelEndpoint) {
    while (running) await running;
    const job = syncOnce(embedding);
    running = job.then(
      () => undefined,
      () => undefined,
    );
    try {
      return await job;
    } finally {
      running = null;
    }
  }

  // Trả các đoạn gần câu hỏi nhất, đánh số tiếp theo những đoạn đã trích trong lượt trả lời này.
  async function search(query: string, embedding: ModelEndpoint, startAt: number): Promise<Citation[]> {
    const current = await sync(embedding);
    const ready = new Set((await repo.indexRows()).filter((r) => r.status === 'READY').map((r) => r.versionId));
    const usable = current.filter((d) => ready.has(d.versionId));
    if (!usable.length) return [];
    const [vector] = await embed(embedding, [query], signal());
    const rows = await repo.nearestChunks(usable.map((d) => d.versionId), vector, TOP_K);
    return rows.map((row, i) => {
      const doc = usable.find((d) => d.versionId === row.versionId)!;
      return { n: startAt + i + 1, documentId: doc.documentId, title: doc.title, version: doc.version, section: row.section, text: row.text };
    });
  }

  // Cho HR biết văn bản nào trợ lý đã đọc được, văn bản nào lỗi.
  async function status() {
    const current = await core.currentDocuments();
    const indexed = new Map((await repo.indexRows()).map((r) => [r.versionId, r]));
    return current.map((d) => {
      const row = indexed.get(d.versionId);
      return { documentId: d.documentId, title: d.title, version: d.version, status: row?.status ?? 'PENDING', error: row?.error ?? null, chunkCount: row?.chunkCount ?? 0, indexedAt: row?.indexedAt ?? null };
    });
  }

  return { sync, search, status };
}
