import { BotMessageSquare, FileText, History, MessageSquarePlus, SendHorizontal, Trash2 } from 'lucide-react';
import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { t } from '@i18n';
import { ConfirmDialog } from '@/components/data/form';
import { DataBlock, ErrorBlock, StatusBadge } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDateTime } from '@/lib/format';
import { useAction, useFetch } from '@/lib/hooks';
import { AGT_CALL_STATUSES } from '@/lib/labels';
import { cn } from '@/lib/utils';
import { parseMarkdown, type Block } from './markdown';

interface Citation {
  n: number;
  documentId: number;
  title: string;
  version: number;
  section: string;
  text: string;
}

interface Proposal {
  toolCallId: number;
  card: { title: string; fields: { label: string; value: string }[] };
}

interface Message {
  id: number;
  role: 'USER' | 'ASSISTANT';
  content: string;
  data: { citations?: Citation[]; proposals?: Proposal[]; error?: boolean } | null;
  createdAt: string;
}

interface ToolCallState {
  id: number;
  status: string;
  resultRef: string | null;
  error: string | null;
}

interface Conversation {
  id: number;
  title: string;
  messages: Message[];
  toolCalls: ToolCallState[];
}

interface AssistantState {
  problem: string | null;
  conversations: { id: number; title: string; lastMessageAt: string }[];
}

// AGT-01, 02, 03: hỏi đáp bằng tiếng Việt, tạo đơn khi người dùng bấm Xác nhận, trả lời nội quy kèm nguồn.
export function AssistantPage() {
  const [params, setParams] = useSearchParams();
  const conversationId = Number(params.get('hoi-thoai')) || null;
  const [historyOpen, setHistoryOpen] = useState(false);
  const [removing, setRemoving] = useState<number | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  const state = useFetch<AssistantState>('/agt');
  const detail = useFetch<Conversation>(conversationId ? `/agt/conversations/${conversationId}` : null);
  const select = (id: number | null) => {
    setParams(id ? { 'hoi-thoai': String(id) } : {}, { replace: true });
    setHistoryOpen(false);
  };

  const send = useAction((text: string) => api.post<{ conversationId: number }>('/agt/messages', { conversationId, text }), {
    refresh: '/agt',
    onDone: (result: { conversationId: number }) => {
      if (result.conversationId !== conversationId) select(result.conversationId);
    },
    onError: () => {
      setPending(null);
    },
  });
  // Giữ tin vừa gửi trên màn tới khi hội thoại tải lại có tin đó, tránh nhấp nháy.
  const messageCount = detail.data?.messages.length;
  useEffect(() => setPending(null), [messageCount]);
  const remove = useAction((id: number) => api.delete(`/agt/conversations/${id}`), {
    refresh: '/agt',
    success: t('Đã xóa hội thoại.'),
    onDone: () => {
      if (removing === conversationId) select(null);
      setRemoving(null);
    },
  });

  const ask = (text: string) => {
    setPending(text);
    send.mutate(text);
  };

  const list = (
    <ConversationList
      conversations={state.data?.conversations ?? []}
      activeId={conversationId}
      onSelect={select}
      onRemove={setRemoving}
    />
  );

  return (
    // Trang chat chiếm trọn chiều cao còn lại: trừ thanh trên 56px, lề trang và thanh đáy trên điện thoại.
    <div className="flex h-[calc(100dvh-3.5rem-2rem-4rem)] min-h-[420px] gap-4 md:h-[calc(100dvh-3.5rem-3rem-1.5rem)]">
      <aside className="bg-card hidden w-64 flex-none flex-col overflow-hidden rounded-xl border shadow-xs lg:flex">
        <div className="border-b p-3">
          <Button className="w-full" onClick={() => select(null)}><MessageSquarePlus />{t('Hội thoại mới')}</Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2">{list}</div>
      </aside>

      <section className="bg-card flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border shadow-xs">
        <header className="flex h-12 flex-none items-center gap-2 border-b px-3 md:px-4">
          <BotMessageSquare aria-hidden className="text-primary size-5 flex-none" />
          <h1 className="min-w-0 flex-1 truncate text-[15px] font-semibold">{detail.data?.title ?? t('Trợ lý AI')}</h1>
          <Button variant="ghost" size="sm" className="lg:hidden" onClick={() => setHistoryOpen(true)}><History />{t('Hội thoại')}</Button>
          <Button variant="ghost" size="sm" className="lg:hidden" aria-label={t('Hội thoại mới')} onClick={() => select(null)}><MessageSquarePlus /></Button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {state.error ? (
            <div className="p-4"><ErrorBlock message={state.error.message} onRetry={() => state.refetch()} /></div>
          ) : conversationId ? (
            <div className="p-3 md:p-4">
              <DataBlock query={detail} rows={4}>
                {(conversation) => <Thread conversation={conversation} pending={pending} busy={send.isPending} />}
              </DataBlock>
            </div>
          ) : (
            <Welcome problem={state.data?.problem ?? null} pending={pending} busy={send.isPending} onAsk={ask} />
          )}
        </div>

        <Composer disabled={Boolean(state.data?.problem) || state.isLoading} busy={send.isPending} onSend={ask} />
      </section>

      <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
        <SheetContent side="left" className="w-80 p-0">
          <SheetHeader className="border-b p-4">
            <SheetTitle>{t('Hội thoại')}</SheetTitle>
          </SheetHeader>
          <div className="overflow-y-auto p-2">{list}</div>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={t('Xóa hội thoại?')}
        description={t('Hội thoại bị xóa khỏi danh sách của bạn. Đơn đã gửi qua trợ lý vẫn giữ nguyên.')}
        confirmLabel={t('Xóa')}
        danger
        busy={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing)}
      />
    </div>
  );
}

function ConversationList({ conversations, activeId, onSelect, onRemove }: { conversations: AssistantState['conversations']; activeId: number | null; onSelect: (id: number) => void; onRemove: (id: number) => void }) {
  if (!conversations.length) return <p className="text-muted-foreground px-2 py-3 text-xs">{t('Chưa có hội thoại nào.')}</p>;
  return (
    <ul className="space-y-0.5">
      {conversations.map((c) => (
        <li key={c.id} className={cn('group flex items-center rounded-lg transition-colors duration-150', c.id === activeId ? 'bg-primary-soft text-primary' : 'hover:bg-muted')}>
          <button type="button" className="min-w-0 flex-1 cursor-pointer px-2.5 py-2 text-left" onClick={() => onSelect(c.id)}>
            <span className="block truncate font-medium">{c.title}</span>
            <span className="text-muted-foreground num text-xs">{fmtDateTime(c.lastMessageAt)}</span>
          </button>
          <Button variant="ghost" size="icon" className="text-muted-foreground mr-1 size-8 flex-none opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100" aria-label={t('Xóa hội thoại {title}', { title: c.title })} onClick={() => onRemove(c.id)}>
            <Trash2 />
          </Button>
        </li>
      ))}
    </ul>
  );
}

function Welcome({ problem, pending, busy, onAsk }: { problem: string | null; pending: string | null; busy: boolean; onAsk: (text: string) => void }) {
  const { me, can } = useAuth();
  if (pending) return <div className="p-3 md:p-4"><Pending text={pending} busy={busy} /></div>;
  // Gợi ý theo đúng quyền của người đang dùng, để không gợi ý câu hỏi sẽ bị từ chối.
  const suggestions = [
    me?.employeeId && can('lvo.balance') ? t('Tôi còn bao nhiêu ngày phép năm?') : null,
    me?.employeeId && can('att.schedule') ? t('Tuần này tôi làm ca nào?') : null,
    me?.employeeId && can('lvo.leave', 'create') ? t('Tạo giúp tôi đơn nghỉ phép năm') : null,
    t('Nghỉ cưới được nghỉ mấy ngày?'),
    can('lvo.leave', 'approve') ? t('Có đơn nào đang chờ tôi duyệt không?') : null,
    can('att.report') ? t('Báo cáo chấm công tháng này theo phòng ban') : null,
    can('core.report') ? t('Báo cáo nhân sự tháng này') : null,
    can('rec.job') ? t('Các vị trí đang tuyển có bao nhiêu hồ sơ?') : null,
  ].filter((s): s is string => Boolean(s));
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-8 text-center md:py-12">
      <span className="bg-primary-soft text-primary flex size-12 items-center justify-center rounded-full">
        <BotMessageSquare aria-hidden className="size-6" />
      </span>
      <h2 className="mt-3">{t('Bạn cần tra cứu gì?')}</h2>
      <p className="text-muted-foreground mt-1">
        {t('Hỏi về công, phép, làm thêm giờ, công tác, tuyển dụng hoặc nội quy công ty, nhờ làm báo cáo nhanh hay tạo đơn. Trợ lý chỉ trả lời trong phạm vi bạn được xem, và chỉ gửi đơn khi bạn bấm Xác nhận.')}
      </p>
      {problem ? (
        <div className="mt-5 w-full text-left"><ErrorBlock message={t('Trợ lý AI chưa dùng được: {problem} Hãy báo System Admin.', { problem })} /></div>
      ) : (
        <div className="mt-5 grid w-full gap-2 sm:grid-cols-2">
          {suggestions.map((s) => (
            <button key={s} type="button" className="hover:border-primary hover:bg-primary-soft min-h-11 cursor-pointer rounded-lg border px-3 py-2 text-left transition-colors duration-150" onClick={() => onAsk(s)}>
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Thread({ conversation, pending, busy }: { conversation: Conversation; pending: string | null; busy: boolean }) {
  const end = useRef<HTMLDivElement>(null);
  const count = conversation.messages.length;
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [count, pending]);
  const calls = new Map(conversation.toolCalls.map((item) => [item.id, item]));
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {conversation.messages.map((m) =>
        m.role === 'USER' ? (
          <UserBubble key={m.id}>{m.content}</UserBubble>
        ) : (
          <AssistantMessage key={m.id} message={m} calls={calls} />
        ),
      )}
      {pending ? <Pending text={pending} busy={busy} /> : null}
      <div ref={end} />
    </div>
  );
}

function UserBubble({ children }: { children: ReactNode }) {
  return (
    <div className="flex justify-end">
      <div className="bg-primary-soft max-w-[85%] rounded-2xl rounded-br-md px-3.5 py-2 whitespace-pre-wrap">{children}</div>
    </div>
  );
}

function Pending({ text, busy }: { text: string; busy: boolean }) {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <UserBubble>{text}</UserBubble>
      {busy ? (
        <div className="space-y-2" aria-busy="true" aria-label={t('Trợ lý đang trả lời')}>
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ) : null}
    </div>
  );
}

function AssistantMessage({ message, calls }: { message: Message; calls: Map<number, ToolCallState> }) {
  const citations = message.data?.citations ?? [];
  return (
    <div className="flex gap-2.5">
      <span className="bg-primary-soft text-primary mt-0.5 flex size-7 flex-none items-center justify-center rounded-full">
        <BotMessageSquare aria-hidden className="size-4" />
      </span>
      <div className="min-w-0 flex-1 space-y-3">
        <div className={cn('leading-relaxed', message.data?.error && 'text-destructive')}>
          <RichText text={message.content} />
        </div>
        {citations.length ? <Sources citations={citations} /> : null}
        {(message.data?.proposals ?? []).map((p) => (
          <ProposalCard key={p.toolCallId} proposal={p} call={calls.get(p.toolCallId)} />
        ))}
      </div>
    </div>
  );
}

// Chữ trong một dòng: in đậm, in nghiêng, số trích dẫn [n].
function Inline({ text }: { text: string }) {
  return text.split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|\[\d+\])/g).map((part, i) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={i} className="font-semibold">{part.slice(2, -2)}</strong>;
    if (/^\*[^*]+\*$/.test(part)) return <em key={i}>{part.slice(1, -1)}</em>;
    if (/^\[\d+\]$/.test(part)) return <sup key={i} className="text-primary ml-0.5 font-medium">{part}</sup>;
    return <Fragment key={i}>{part}</Fragment>;
  });
}

// Cột toàn số thì căn phải dù mô hình không ghi căn lề.
const isNumeric = (value: string) => /^[*\s]*[-+]?[\d.,]+\s*[%h]?(\s*\/\s*[\d.,]+)?[*\s]*$/.test(value) || value === '' || value === '–';
const INDENT = ['pl-0', 'pl-5', 'pl-10', 'pl-14'];

function AnswerTable({ table }: { table: Extract<Block, { type: 'table' }> }) {
  const side = table.header.map((_, c) => (table.align[c] === 'right' || table.rows.every((r) => isNumeric(r[c])) ? 'num text-right' : 'text-left'));
  return (
    <div className="overflow-x-auto rounded-lg border" tabIndex={0} role="region" aria-label={t('Bảng số liệu, cuộn ngang được')}>
      <table className="w-full border-collapse text-sm">
        <thead className="bg-muted text-muted-foreground text-xs">
          <tr>{table.header.map((h, c) => <th key={c} scope="col" className={cn('px-3 py-2 font-medium whitespace-nowrap', side[c])}><Inline text={h} /></th>)}</tr>
        </thead>
        <tbody className="divide-rule divide-y">
          {table.rows.map((row, r) => (
            <tr key={r}>{row.map((value, c) => <td key={c} className={cn('px-3 py-2 align-top', side[c], c === 0 ? 'whitespace-nowrap' : 'min-w-20')}><Inline text={value} /></td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RichText({ text }: { text: string }) {
  return (
    <div className="space-y-2">
      {parseMarkdown(text).map((block, i) => {
        if (block.type === 'table') return <AnswerTable key={i} table={block} />;
        if (block.type === 'heading') return <h3 key={i} className="pt-2 text-[15px] font-semibold first:pt-0">{block.text}</h3>;
        if (block.type === 'text') return <p key={i}><Inline text={block.text} /></p>;
        return (
          <ul key={i} className="space-y-1">
            {block.items.map((item, k) => (
              <li key={k} className={cn('flex gap-2', INDENT[item.depth])}>
                <span aria-hidden={!item.marker} className="text-muted-foreground num flex-none">{item.marker ?? '•'}</span>
                <span className="min-w-0"><Inline text={item.text} /></span>
              </li>
            ))}
          </ul>
        );
      })}
    </div>
  );
}

function Sources({ citations }: { citations: Citation[] }) {
  return (
    <div className="rounded-lg border">
      <p className="text-muted-foreground border-b px-3 py-1.5 text-xs font-medium">{t('Nguồn trong Tài liệu công ty')}</p>
      <ul className="divide-y">
        {citations.map((c) => (
          <li key={c.n} className="px-3 py-2">
            <Link to={`/tai-lieu?van-ban=${c.documentId}`} className="text-primary inline-flex items-center gap-1.5 font-medium hover:underline">
              <FileText aria-hidden className="size-4 flex-none" />
              {t('[{n}] {title} (bản {version}) · {section}', { n: c.n, title: c.title, version: c.version, section: c.section })}
            </Link>
            <p className="text-muted-foreground mt-0.5 line-clamp-2 text-xs">{c.text}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

// AGT-02: thẻ xác nhận. Đơn chỉ được gửi khi người dùng bấm Xác nhận.
function ProposalCard({ proposal, call }: { proposal: Proposal; call?: ToolCallState }) {
  const status = call?.status ?? 'PROPOSED';
  const refresh = '/agt';
  const confirm = useAction(() => api.post(`/agt/tool-calls/${proposal.toolCallId}/confirm`), { refresh, refreshOnError: true });
  const cancel = useAction(() => api.post(`/agt/tool-calls/${proposal.toolCallId}/cancel`), { refresh, refreshOnError: true });
  const known = AGT_CALL_STATUSES[status];
  return (
    <div className="bg-card max-w-md rounded-xl border shadow-xs">
      <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
        <span className="font-semibold">{proposal.card.title}</span>
        <StatusBadge tone={known?.tone} label={known?.label ?? status} />
      </div>
      <dl className="grid grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)] gap-x-3 gap-y-1.5 px-3 py-2.5 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-x-4">
        {proposal.card.fields.map((f) => (
          <Fragment key={f.label}>
            <dt className="text-muted-foreground">{f.label}</dt>
            <dd className="min-w-0 break-words">{f.value}</dd>
          </Fragment>
        ))}
        {call?.resultRef ? (
          <>
            <dt className="text-muted-foreground">{t('Mã đơn')}</dt>
            <dd className="font-mono">{call.resultRef}</dd>
          </>
        ) : null}
      </dl>
      {status === 'PROPOSED' ? (
        <div className="flex gap-2 border-t px-3 py-2.5">
          <Button className="flex-1 sm:flex-none" disabled={confirm.isPending || cancel.isPending} onClick={() => confirm.mutate()}>{t('Xác nhận gửi')}</Button>
          <Button variant="outline" className="flex-1 sm:flex-none" disabled={confirm.isPending || cancel.isPending} onClick={() => cancel.mutate()}>{t('Hủy')}</Button>
        </div>
      ) : null}
      {status === 'DONE' ? (
        <div className="border-t px-3 py-2 text-xs">
          <Link to="/don-tu" className="text-primary hover:underline">{t('Xem ở mục Đơn từ')}</Link>
        </div>
      ) : null}
    </div>
  );
}

function Composer({ disabled, busy, onSend }: { disabled: boolean; busy: boolean; onSend: (text: string) => void }) {
  const [text, setText] = useState('');
  const submit = () => {
    const value = text.trim();
    if (!value || busy || disabled) return;
    onSend(value);
    setText('');
  };
  // Enter để gửi, Shift + Enter để xuống dòng.
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };
  return (
    <div className="flex-none border-t p-2.5 md:p-3">
      <div className="mx-auto flex max-w-3xl items-end gap-2">
        <Textarea
          rows={1}
          value={text}
          disabled={disabled}
          maxLength={2000}
          aria-label={t('Câu hỏi cho trợ lý')}
          placeholder={disabled ? t('Trợ lý AI chưa sẵn sàng') : t('Nhập câu hỏi cho trợ lý')}
          className="max-h-40 min-h-11 resize-none text-base md:text-sm"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <Button size="icon" className="size-11 flex-none" aria-label={t('Gửi câu hỏi')} disabled={disabled || busy || !text.trim()} onClick={submit}>
          <SendHorizontal />
        </Button>
      </div>
      <p className="text-muted-foreground mx-auto mt-1.5 hidden max-w-3xl text-xs md:block">{t('Trợ lý có thể nhầm. Hãy kiểm tra thẻ xác nhận trước khi gửi đơn.')}</p>
    </div>
  );
}
