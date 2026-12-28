import type { Actor } from '../../../shared/actor.ts';
import { t } from '../../../shared/i18n/index.ts';
import { GROUP_LABELS } from '../../../shared/request-bases.ts';
import type { RequestGroupStrategy } from '../models/request-center.ts';

// Danh sách của màn Đơn từ. Thêm loại đơn mới là thêm vào strategy của nhóm, không sửa chỗ này.
export function createRequestCenterService(groups: RequestGroupStrategy[], typeNames: () => Promise<Map<number, string>>) {
  async function list(actor: Actor) {
    const rows = [];
    for (const strategy of groups) rows.push(...(await strategy.list(actor)).map((row) => ({ ...row, group: t(GROUP_LABELS[strategy.group]) })));
    const names = await typeNames();
    return rows
      .map((r) => {
        const name = names.get(r.requestTypeId ?? 0);
        return { ...r, title: t(name ?? r.title), when: name && r.summary ? `${r.summary}, ${r.when}` : r.when };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  return { list };
}
