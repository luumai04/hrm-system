import { describe, expect, it } from 'vitest';
import type { FormSchema } from '@form';
import { checkValues, lookupsNeeded, toAnswers, toFields, toValues, type Lookups } from './schema-fields';

const lookups: Lookups = {
  people: [{ value: '7', label: 'Lê An (NV007)' }],
  shifts: [{ value: '2', label: 'Ca sáng' }],
  locations: [{ value: '5', label: 'Văn phòng Hà Nội' }],
  dayTemplates: [{ value: '3', label: 'Khung 8h30' }],
};

const form: FormSchema = {
  fields: [
    { key: 'period', type: 'daterange', label: 'Thời gian', required: true },
    { key: 'amount', type: 'money', label: 'Số tiền dự kiến', required: false },
    { key: 'handover', type: 'employee', label: 'Người bàn giao', required: true },
    { key: 'team', type: 'employees', label: 'Người đi cùng', required: false },
    { key: 'shift', type: 'shift', label: 'Ca', required: false },
    { key: 'place', type: 'location', label: 'Địa điểm', required: false },
    { key: 'mode', type: 'select', label: 'Hình thức', required: false, options: [{ value: 'a', label: 'Trực tiếp' }] },
    { key: 'urgent', type: 'boolean', label: 'Gấp', required: false },
    { key: 'proof', type: 'file', label: 'Giấy tờ', required: false, help: 'Bản scan' },
    { key: 'days', type: 'dates', label: 'Các ngày đổi', required: false },
    { key: 'tpl', type: 'dayTemplate', label: 'Khung giờ mới', required: false },
  ],
};

describe('toFields', () => {
  const fields = toFields(form, lookups);
  const by = (name: string) => fields.find((f) => f.name === name)!;

  it('giữ đúng thứ tự và tên ô theo key của trường', () => {
    expect(fields.map((f) => f.name)).toEqual(form.fields.map((f) => f.key));
  });

  it('kiểu nhập theo từng kiểu trường', () => {
    expect(by('period').type).toBe('daterange');
    expect(by('amount')).toMatchObject({ type: 'number', label: 'Số tiền dự kiến (đ)' });
    expect(by('urgent').type).toBe('bool');
    expect(by('proof')).toMatchObject({ type: 'files', help: 'Bản scan' });
  });

  it('nhân viên, ca, địa điểm lấy lựa chọn từ danh sách tra cứu', () => {
    expect(by('handover').options).toEqual(lookups.people);
    expect(by('team')).toMatchObject({ type: 'multi', options: lookups.people });
    expect(by('shift').options).toEqual(lookups.shifts);
    expect(by('place').options).toEqual(lookups.locations);
  });

  it('Nhiều ngày dùng ô chọn nhiều ngày, Mẫu ca trong ngày là ô chọn từ danh sách mẫu', () => {
    expect(by('days').type).toBe('dates');
    expect(by('tpl')).toMatchObject({ type: 'select', options: lookups.dayTemplates });
  });

  it('lựa chọn của trường chọn lấy từ schema', () => {
    expect(by('mode').options).toEqual([{ value: 'a', label: 'Trực tiếp' }]);
  });

  it('bắt buộc và hướng dẫn đi theo trường', () => {
    expect(by('period').required).toBe(true);
    expect(by('amount').required).toBe(false);
  });
});

describe('lookupsNeeded', () => {
  it('chỉ tải danh sách mà biểu mẫu dùng', () => {
    expect(lookupsNeeded(form)).toEqual({ people: true, shifts: true, locations: true, dayTemplates: true });
    expect(lookupsNeeded({ fields: [form.fields[0]!] })).toEqual({ people: false, shifts: false, locations: false, dayTemplates: false });
    expect(lookupsNeeded({ fields: [form.fields[10]!] })).toMatchObject({ dayTemplates: true });
    expect(lookupsNeeded({ fields: [form.fields[3]!] })).toMatchObject({ people: true });
  });
});

describe('checkValues', () => {
  it('báo trường bắt buộc còn trống, theo key', () => {
    const issues = checkValues(form, {});
    expect(issues.map((i) => i.field)).toEqual(['period', 'handover']);
  });

  it('nhận giá trị lấy thẳng từ ô nhập (id là chuỗi, tệp là tệp)', () => {
    const values = { period: { from: '2026-12-21', to: '2026-12-22' }, handover: '7', amount: '500000', proof: [new File(['x'], 'a.pdf')] };
    expect(checkValues(form, values)).toEqual([]);
  });

  it('khoảng ngày ngược bị chặn', () => {
    const issues = checkValues(form, { handover: '7', period: { from: '2026-12-22', to: '2026-12-21' } });
    expect(issues.map((i) => i.field)).toEqual(['period']);
  });

  it('quá 3 tệp bị chặn', () => {
    const files = [1, 2, 3, 4].map((n) => new File(['x'], `${n}.pdf`));
    const issues = checkValues(form, { handover: '7', period: { from: '2026-12-21', to: '2026-12-21' }, proof: files });
    expect(issues.map((i) => i.field)).toEqual(['proof']);
  });
});

describe('toAnswers', () => {
  const values = {
    period: { from: '2026-12-21', to: '2026-12-22' },
    amount: '500000',
    handover: '7',
    team: ['7'],
    shift: '',
    mode: 'a',
    urgent: true,
    proof: [new File(['x'], 'a.pdf')],
  };

  it('đổi về đúng dạng server nhận: số là số, tệp là mã đã tải lên, ô trống bị bỏ', async () => {
    const uploaded: File[][] = [];
    const answers = await toAnswers(form, values, async (files) => {
      uploaded.push(files);
      return [91];
    });
    expect(answers).toEqual({
      period: { from: '2026-12-21', to: '2026-12-22' },
      amount: 500000,
      handover: 7,
      team: [7],
      mode: 'a',
      urgent: true,
      proof: [91],
    });
    expect(uploaded).toHaveLength(1);
  });

  it('không tải tệp khi người dùng không chọn', async () => {
    const answers = await toAnswers(form, { ...values, proof: [] }, async () => {
      throw new Error('không được tải');
    });
    expect(answers).not.toHaveProperty('proof');
  });

  it('ô Có/Không chưa đụng tới vẫn gửi là Không', async () => {
    const { urgent: _urgent, ...rest } = values;
    expect(await toAnswers(form, rest, async () => [])).toMatchObject({ urgent: false });
  });
});

describe('điều kiện hiện/ẩn', () => {
  const v = (key: string) => ({ var: key });
  const cond: FormSchema = {
    fields: [
      { key: 'kind', type: 'select', label: 'Loại', required: true, options: [{ value: 'SICK', label: 'Ốm' }, { value: 'OTHER', label: 'Khác' }] },
      { key: 'proof', type: 'file', label: 'Giấy bác sĩ', required: true, visibleWhen: { '==': [v('kind'), 'SICK'] } },
    ],
  };

  it('trường ẩn không bị đòi nhập, hiện ra thì bị đòi', () => {
    expect(checkValues(cond, { kind: 'OTHER' })).toEqual([]);
    expect(checkValues(cond, { kind: 'SICK' }).map((i) => i.field)).toEqual(['proof']);
  });

  it('không tải tệp của trường đang ẩn dù ô nhập còn giá trị cũ', async () => {
    const answers = await toAnswers(cond, { kind: 'OTHER', proof: [new File(['x'], 'a.pdf')] }, async () => {
      throw new Error('không được tải');
    });
    expect(answers).toEqual({ kind: 'OTHER' });
  });

  it('trường hiện thì tải tệp bình thường', async () => {
    const answers = await toAnswers(cond, { kind: 'SICK', proof: [new File(['x'], 'a.pdf')] }, async () => [5]);
    expect(answers).toEqual({ kind: 'SICK', proof: [5] });
  });
});

describe('Nhiều ngày và Mẫu ca trong ngày', () => {
  const swap: FormSchema = {
    fields: [
      { key: 'days', type: 'dates', label: 'Các ngày đổi', required: true },
      { key: 'tpl', type: 'dayTemplate', label: 'Khung giờ mới', required: true },
    ],
  };

  it('kiểm tra ngay trên biểu mẫu', () => {
    expect(checkValues(swap, {}).map((i) => i.field)).toEqual(['days', 'tpl']);
    expect(checkValues(swap, { days: ['2026-12-21', '2026-12-22'], tpl: '3' })).toEqual([]);
  });

  it('gửi lên: danh sách ngày giữ nguyên, mẫu ca trong ngày là số', async () => {
    expect(await toAnswers(swap, { days: ['2026-12-21'], tpl: '3' }, async () => [])).toEqual({ days: ['2026-12-21'], tpl: 3 });
  });
});

describe('toValues', () => {
  it('câu trả lời đã lưu thành giá trị ô nhập để mở hộp sửa; tệp đã gửi không nạp lại vào ô', () => {
    const saved: FormSchema = {
      fields: [
        { key: 'who', type: 'employee', label: 'Người bàn giao', required: false },
        { key: 'team', type: 'employees', label: 'Người đi cùng', required: false },
        { key: 'where', type: 'location', label: 'Địa điểm', required: true },
        { key: 'note', type: 'text', label: 'Ghi chú', required: false },
        { key: 'proof', type: 'file', label: 'Đính kèm', required: false },
      ],
    };
    expect(toValues(saved, { who: 7, team: [7, 8], where: 5, note: 'Gấp', proof: [12] })).toEqual({ who: '7', team: ['7', '8'], where: '5', note: 'Gấp' });
  });
});
