import { t } from '../../../shared/i18n/index.ts';
import { chatJson, embed, ModelError, type ModelEndpoint } from '../../../shared/adapters/llm.ts';
import type { Actor } from '../../../shared/actor.ts';
import { audit } from '../../../shared/audit.ts';
import { tx } from '../../../shared/db.ts';
import { fail, notFound } from '../../../shared/errors.ts';
import { decrypt, encrypt } from '../../../shared/secret.ts';
import { setting } from '../../../shared/settings.ts';
import * as repo from '../models/aie.repo.ts';
import { isLocalUrl, type ModelKind } from '../models/policy.ts';
import { pingSchema } from './prompts.ts';
import type { AieModel } from '../models/schema.ts';

const TEST_TIMEOUT_MS = 20_000;

export interface ModelInput {
  kind: ModelKind;
  name: string;
  baseUrl: string;
  apiKey: string | null;
}

export type UsableModel = ModelEndpoint & { external: boolean };

// Không bao giờ trả khóa ra API (BR AIE mục 2.3 và F08.1).
const publicModel = ({ apiKey, ...model }: AieModel) => ({ ...model, hasKey: Boolean(apiKey), external: !isLocalUrl(model.baseUrl) });

const toUsable = (model: AieModel): UsableModel => ({ baseUrl: model.baseUrl, name: model.name, apiKey: model.apiKey ? decrypt(model.apiKey) : null, external: !isLocalUrl(model.baseUrl) });

export type ModelService = ReturnType<typeof createModelService>;

export function createModelService() {
  let vectorReady = false;

  async function checkVector() {
    if (vectorReady) return true;
    vectorReady = await repo.enableVector().then(
      () => true,
      () => false,
    );
    return vectorReady;
  }

  // Lý do chưa chấm được; có lý do thì lượt nằm yên trong hàng đợi thay vì báo lỗi hàng loạt.
  async function usable() {
    const llm = await repo.activeModel('LLM');
    const embedding = await repo.activeModel('EMBEDDING');
    if (!llm) return { problem: t('Chưa chọn mô hình LLM.') } as const;
    if (!embedding) return { problem: t('Chưa chọn mô hình embedding.') } as const;
    if (!vectorReady) return { problem: t('PostgreSQL chưa cài pgvector.') } as const;
    const external = !isLocalUrl(llm.baseUrl) || !isLocalUrl(embedding.baseUrl);
    if (external && !setting<boolean>('aie.allow_external')) return { problem: t('Mô hình đang chọn là dịch vụ bên ngoài nhưng chưa bật "Cho phép gửi dữ liệu ra dịch vụ AI bên ngoài".') } as const;
    return { problem: null, llm: toUsable(llm), embedding: toUsable(embedding) };
  }

  async function create(actor: Actor, input: ModelInput) {
    const row = await repo.insertModel({ ...input, apiKey: input.apiKey ? encrypt(input.apiKey) : null });
    await audit(actor, 'Thêm mô hình AI', 'aie.model', row.id, null, { kind: input.kind, name: input.name, baseUrl: input.baseUrl });
    return publicModel(row);
  }

  // Sửa kết nối thì kết quả kiểm tra cũ không còn giá trị. Bỏ trống khóa là giữ khóa đang lưu.
  async function update(actor: Actor, id: number, input: Omit<ModelInput, 'kind'>) {
    const before = (await repo.findModel(id)) ?? notFound('Mô hình');
    await repo.updateModel(id, { name: input.name, baseUrl: input.baseUrl, status: 'UNTESTED', statusNote: null, active: false, ...(input.apiKey ? { apiKey: encrypt(input.apiKey) } : {}) });
    await audit(actor, 'Sửa mô hình AI', 'aie.model', id, { name: before.name, baseUrl: before.baseUrl }, { name: input.name, baseUrl: input.baseUrl });
    return publicModel((await repo.findModel(id))!);
  }

  // F08.1: chỉ gửi câu kiểm tra, không có dữ liệu ứng viên.
  async function test(id: number) {
    const model = (await repo.findModel(id)) ?? notFound('Mô hình');
    const signal = AbortSignal.timeout(TEST_TIMEOUT_MS);
    const endpoint = toUsable(model);
    const result = await (model.kind === 'LLM' ? chatJson(endpoint, { system: 'Trả về JSON.', user: 'ok = true' }, pingSchema, signal) : embed(endpoint, ['kiểm tra'], signal)).then(
      () => ({ status: 'READY' as const, statusNote: null }),
      (error: Error) => ({ status: 'ERROR' as const, statusNote: error instanceof ModelError ? error.message : t('Không kiểm tra được mô hình.') }),
    );
    await repo.updateModel(id, result.status === 'ERROR' ? { ...result, active: false } : result);
    return publicModel((await repo.findModel(id))!);
  }

  // F08.2, BR-AIE-15.
  async function activate(actor: Actor, id: number) {
    const model = (await repo.findModel(id)) ?? notFound('Mô hình');
    if (model.status !== 'READY') fail('VALIDATION', 'Hãy kiểm tra kết nối thành công trước khi chọn mô hình này.');
    if (!isLocalUrl(model.baseUrl) && !setting<boolean>('aie.allow_external')) fail('VALIDATION', 'Đây là dịch vụ bên ngoài. Hãy bật "Cho phép gửi dữ liệu ra dịch vụ AI bên ngoài" trong Giới hạn xử lý AI trước.');
    await tx(async () => {
      await repo.clearActive(model.kind);
      await repo.updateModel(id, { active: true });
      await audit(actor, 'Chọn mô hình AI', 'aie.model', id, null, { kind: model.kind, name: model.name });
    });
    return publicModel((await repo.findModel(id))!);
  }

  // Mô hình đang dùng phải chọn mô hình khác trước, để AI không dừng giữa chừng.
  async function remove(actor: Actor, id: number) {
    const model = (await repo.findModel(id)) ?? notFound('Mô hình');
    if (model.active) fail('IN_USE', 'Mô hình đang được dùng, hãy chọn mô hình khác trước khi xóa.');
    await repo.deleteModel(id);
    await audit(actor, 'Xóa mô hình AI', 'aie.model', id, { kind: model.kind, name: model.name }, null);
  }

  async function ops() {
    await checkVector();
    const [statuses, errors, averageMs, recent, state] = await Promise.all([repo.statusCounts(), repo.errorCounts(), repo.averageDuration(), repo.recentRuns(), usable()]);
    return { problem: state.problem, pgvector: vectorReady, statuses, errors, averageSeconds: averageMs === null ? null : Math.round(Number(averageMs) / 100) / 10, recent };
  }

  return { list: async () => (await repo.listModels()).map(publicModel), create, update, test, activate, remove, ops, usable, checkVector };
}
