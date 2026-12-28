import { MoreHorizontal } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { t } from '@i18n';
import { DataBlock, PageHeader, Panel, StatusBadge } from '@/components/data/page';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { fileUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDateTime } from '@/lib/format';
import { useFetch } from '@/lib/hooks';
import { statusLabel } from '@/lib/labels';
import { AiEvaluation } from '@/modules/aie/AiEvaluation';
import { ApplicationDialogs } from './application/ApplicationDialogs';
import { CandidateInfo } from './application/CandidateInfo';
import { InterviewRounds } from './application/InterviewRounds';
import { canEnd, stageActions } from './application/stage-actions';
import type { ApplicationDetail } from './application/types';
import { useApplicationActions } from './application/useApplicationActions';
import { OfferPanel } from './Letters';
import { OutcomeTag } from './PipelineBoard';

export function ApplicationPage() {
  const { can } = useAuth();
  const applicationId = Number(useParams().id);
  const query = useFetch<ApplicationDetail>(`/rec/applications/${applicationId}`);
  const actions = useApplicationActions(applicationId);
  const { open, move, uploadCv } = actions;
  const isHr = can('rec.pipeline', 'update');

  return (
    <DataBlock query={query} rows={8}>
      {(app) => {
        const { primary, more } = stageActions(app, { open, moveTo: (to) => move.mutate({ to }), canMail: can('rec.candidate', 'update') });
        // Từ Phỏng vấn trở đi, vòng phỏng vấn và đánh giá lên đầu, Đánh giá AI xuống cuối.
        const interviewing = ['INTERVIEW', 'OFFER', 'HIRED'].includes(app.stage);
        const aiBlock = can('aie.result') ? <AiEvaluation key="ai" applicationId={app.id} jobId={app.jobId} /> : null;
        const infoBlock = <CandidateInfo key="info" app={app} />;
        const interviewBlock = app.interviews.length || app.stage === 'INTERVIEW' ? <InterviewRounds key="interviews" app={app} actions={actions} /> : null;
        return (
          <>
            <PageHeader
              title={app.fullName}
              back="/tuyen-dung/ung-vien"
              note={<span className="flex flex-wrap items-center gap-2">{app.jobTitle} <StatusBadge code={app.stage} /> <OutcomeTag outcome={app.outcome} /></span>}
              actions={
                isHr ? (
                  <>
                    {canEnd(app) ? <Button variant="outline" size="sm" onClick={() => open({ kind: 'reject' })}>{t('Không trúng tuyển')}</Button> : null}
                    {primary ? <Button size="sm" disabled={move.isPending} onClick={primary.run}>{primary.label}</Button> : null}
                    {more.length ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="outline" size="icon" className="size-8" aria-label={t('Thao tác khác với hồ sơ')}><MoreHorizontal /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {more.map((item) => <DropdownMenuItem key={item.label} onSelect={item.run}>{item.label}</DropdownMenuItem>)}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : null}
                  </>
                ) : null
              }
            />
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div className="space-y-4">
                {interviewing ? [interviewBlock, infoBlock, aiBlock] : [aiBlock, infoBlock, interviewBlock]}
              </div>
              <div className="space-y-4">
                {/* Thư mời nhận việc chỉ có từ giai đoạn Đề nghị; hồ sơ đã kết thúc vẫn xem lại thư đã gửi. */}
                {can('rec.pipeline') && !['CONFIRMING', 'NEW', 'SCREENING'].includes(app.stage) ? <OfferPanel applicationId={app.id} stage={app.stage} canEdit={isHr} defaultWorkplace={null} /> : null}
                <Panel title="CV">
                  <ul className="space-y-1">
                    {app.cvs.map((cv, index) => (
                      <li key={cv.id}>
                        <a className="text-primary font-medium hover:underline" href={fileUrl(cv.fileId)} target="_blank" rel="noreferrer">{t('Phiên bản {version}', { version: cv.version })}</a>
                        {index === 0 ? <span className="text-muted-foreground"> {t('hiện hành')}</span> : null}
                      </li>
                    ))}
                  </ul>
                  {can('rec.candidate', 'update') ? (
                    <label className="text-primary relative mt-2 block cursor-pointer text-xs font-medium hover:underline">
                      {t('Thay CV mới')}
                      <input type="file" accept=".pdf,.docx" className="sr-only" onChange={(e) => e.target.files?.[0] && uploadCv.mutate(e.target.files[0])} />
                    </label>
                  ) : null}
                </Panel>
                <Panel title={t('Lịch sử giai đoạn')}>
                  <ul className="space-y-2 text-xs">
                    {app.history.map((h) => (
                      <li key={h.id}>
                        <span className="font-medium">{statusLabel(h.toStage)}</span>
                        <span className="text-muted-foreground block">{fmtDateTime(h.at)}, {h.actorName}{h.reason ? `. ${t(h.reason)}` : ''}</span>
                      </li>
                    ))}
                  </ul>
                </Panel>
              </div>
            </div>
            <ApplicationDialogs app={app} actions={actions} />
          </>
        );
      }}
    </DataBlock>
  );
}
