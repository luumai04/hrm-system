import { MoreHorizontal } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { t } from '@i18n';
import { Panel, StatusBadge } from '@/components/data/page';
import { DataTable } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useAuth } from '@/lib/auth';
import { fmtDateTime } from '@/lib/format';
import { INTERVIEW_MODES } from '@/lib/labels';
import { InterviewQuestions } from '@/modules/aie/InterviewQuestions';
import { InterviewSummary } from '@/modules/aie/InterviewSummary';
import { OutcomeTag } from '../PipelineBoard';
import { Evaluations } from './Evaluations';
import { OPEN_STAGES, type ApplicationDetail, type Interview } from './types';
import { useRoundCards, type ApplicationActions } from './useApplicationActions';

export function InterviewRounds({ app, actions }: { app: ApplicationDetail; actions: ApplicationActions }) {
  const { can, hasRole, actsAsHr, me } = useAuth();
  const navigate = useNavigate();
  const { open, assign, noShow } = actions;
  const roundCards = useRoundCards(app.id);
  const isHr = can('rec.pipeline', 'update');
  const seesAll = actsAsHr || hasRole('BOARD');
  const seesCards = seesAll || hasRole('MANAGER');
  return (
    <div className="space-y-4">
      <Panel title={t('Vòng phỏng vấn@@menu')}>
        <DataTable
          rows={app.interviews}
          rowKey={(i) => i.id}
          empty={t('Chưa có vòng phỏng vấn.')}
          columns={[
            { header: t('Vòng'), cell: (i) => <span className="block min-w-36 whitespace-normal">{i.round}. {i.name}</span>, primary: true },
            {
              header: t('Thời gian'),
              cell: (i) => (
                <span className="block">
                  <span className="num">{fmtDateTime(i.startAt)}</span>
                  <span className="text-muted-foreground block text-xs">{INTERVIEW_MODES[i.mode]}</span>
                  {isHr && i.invitedAt ? <span className="text-muted-foreground block text-xs whitespace-normal">{t('Đã gửi thư mời {invitedAt}', { invitedAt: fmtDateTime(i.invitedAt) })}</span> : null}
                </span>
              ),
            },
            ...(seesCards
              ? [
                  {
                    header: t('Phiếu'),
                    cell: (i: Interview) => {
                      const cards = roundCards(i.id) ?? [];
                      const given = cards.filter((c) => c.status).length;
                      if (!given) return <span className="text-muted-foreground text-xs">{t('Chưa giao')}</span>;
                      return <span className="num text-xs" title={cards.map((c) => `${c.name}: ${c.status === 'SUBMITTED' ? t('đã nộp') : c.status ? t('chưa nộp') : t('chưa giao')}`).join('\n')}>{t('{n}/{n2} đã nộp', { n: cards.filter((c) => c.status === 'SUBMITTED').length, n2: cards.length })}</span>;
                    },
                  },
                ]
              : []),
            { header: t('Trạng thái'), cell: (i) => <span className="flex flex-wrap items-center gap-1.5"><StatusBadge code={i.status} />{i.result ? <OutcomeTag outcome={i.result} /> : null}</span> },
          ]}
          actions={(i) => {
            if (i.status !== 'SCHEDULED') return null;
            const mine = i.mine && can('rec.evaluation', 'create') && (!roundCards(i.id) || roundCards(i.id)!.some((c) => c.employeeId === me?.employeeId && c.status));
            if (!isHr) {
              return mine || app.canRecordResult ? (
                <>
                  {mine ? <Button size="sm" variant="ghost" onClick={() => navigate(`/tuyen-dung/phong-van/${i.id}/phieu`)}>{t('Phiếu của tôi')}</Button> : null}
                  {app.canRecordResult ? <Button size="sm" variant="ghost" onClick={() => open({ kind: 'result', interview: i })}>{t('Chốt kết quả')}</Button> : null}
                </>
              ) : null;
            }
            // Mỗi vòng một nút theo việc còn thiếu: giao phiếu, gửi thư mời, rồi chốt kết quả; việc khác vào menu.
            const unassigned = (roundCards(i.id) ?? []).some((c) => !c.status);
            const assignStep = { label: t('Giao phiếu'), run: () => assign.mutate(i.id) };
            const inviteStep = { label: i.invitedAt ? t('Gửi lại thư mời') : t('Gửi thư mời'), run: () => open({ kind: 'invite', interviewId: i.id }) };
            const resultStep = { label: t('Chốt kết quả'), run: () => open({ kind: 'result', interview: i }) };
            const main = unassigned ? assignStep : !i.invitedAt ? inviteStep : resultStep;
            const rest = [
              ...[inviteStep, resultStep].filter((s) => s !== main),
              ...(mine ? [{ label: t('Phiếu của tôi'), run: () => navigate(`/tuyen-dung/phong-van/${i.id}/phieu`) }] : []),
              { label: t('Đổi lịch'), run: () => open({ kind: 'reschedule', interview: i }) },
              { label: t('Ứng viên vắng'), run: () => noShow.mutate(i.id) },
              { label: t('Hủy vòng'), run: () => open({ kind: 'cancelRound', interview: i }) },
            ];
            return (
              <>
                <Button size="sm" variant="ghost" disabled={assign.isPending} onClick={main.run}>{main.label}</Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="size-8" aria-label={t('Thao tác khác với {name}', { name: i.name })}><MoreHorizontal /></Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {rest.map((item) => <DropdownMenuItem key={item.label} onSelect={item.run}>{item.label}</DropdownMenuItem>)}
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            );
          }}
        />
      </Panel>
      {/* AIE-03, AIE-05: HR và Ban giám đốc; Manager, Interviewer không thấy (AC-03.11, 05.8). */}
      {seesAll && can('aie.result') && OPEN_STAGES.includes(app.stage) ? <InterviewQuestions applicationId={app.id} jobId={app.jobId} /> : null}
      {seesCards && app.interviews.length ? <Evaluations id={app.id} /> : null}
      {seesAll && can('aie.result') && app.interviews.length ? <InterviewSummary applicationId={app.id} interviews={app.interviews} /> : null}
    </div>
  );
}
