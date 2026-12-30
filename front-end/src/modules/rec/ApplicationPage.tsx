import { useParams, useSearchParams } from 'react-router-dom';
import { t } from '@i18n';
import { DataBlock, PageHeader, Panel } from '@/components/data/page';
import { RowActions } from '@/components/data/table';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
import { SummaryStrip } from './application/SummaryStrip';
import type { ApplicationDetail } from './application/types';
import { useApplicationActions } from './application/useApplicationActions';
import { OfferPanel } from './Letters';

export function ApplicationPage() {
  const { can } = useAuth();
  const applicationId = Number(useParams().id);
  const query = useFetch<ApplicationDetail>(`/rec/applications/${applicationId}`);
  const actions = useApplicationActions(applicationId);
  const { open, move, uploadCv } = actions;
  const isHr = can('rec.pipeline', 'update');
  const [params, setParams] = useSearchParams();

  return (
    <DataBlock query={query} rows={8}>
      {(app) => {
        const { primary, more } = stageActions(app, { open, moveTo: (to) => move.mutate({ to }), canMail: can('rec.candidate', 'update') });
        const tabs = [
          ...(can('aie.result') ? [{ value: 'cv', label: t('Đánh giá CV') }] : []),
          ...(app.interviews.length || app.stage === 'INTERVIEW' ? [{ value: 'phong-van', label: t('Phỏng vấn') }] : []),
          { value: 'thong-tin', label: t('Thông tin') },
          { value: 'lich-su', label: t('Lịch sử') },
        ];
        // Chưa chọn tab thì mở theo giai đoạn: từ Phỏng vấn trở đi là tab Phỏng vấn, trước đó là Đánh giá CV.
        const stageTab = ['INTERVIEW', 'OFFER', 'HIRED'].includes(app.stage) ? 'phong-van' : 'cv';
        const tab = [params.get('tab'), stageTab].find((value) => tabs.some((item) => item.value === value)) ?? tabs[0].value;
        return (
          <>
            <PageHeader
              title={app.fullName}
              back="/tuyen-dung/ung-vien"
              note={app.jobTitle}
              actions={
                isHr ? (
                  <>
                    {canEnd(app) ? <Button variant="outline" onClick={() => open({ kind: 'reject' })}>{t('Không trúng tuyển')}</Button> : null}
                    {primary ? <Button disabled={move.isPending} onClick={primary.run}>{primary.label}</Button> : null}
                    {more.length ? (
                      <RowActions header label={t('Thao tác khác với hồ sơ')} items={more.map((item) => ({ label: item.label, danger: item.danger, onSelect: item.run }))} />
                    ) : null}
                  </>
                ) : null
              }
            />
            <SummaryStrip app={app} />
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
              <Tabs value={tab} onValueChange={(value) => setParams({ tab: value }, { replace: true })} className="min-w-0 lg:flex-1">
                <TabsList>{tabs.map((item) => <TabsTrigger key={item.value} value={item.value}>{item.label}</TabsTrigger>)}</TabsList>
                <TabsContent value="cv"><AiEvaluation applicationId={app.id} jobId={app.jobId} /></TabsContent>
                <TabsContent value="phong-van"><InterviewRounds app={app} actions={actions} /></TabsContent>
                <TabsContent value="thong-tin" className="space-y-4">
                  <CandidateInfo app={app} />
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
                </TabsContent>
                <TabsContent value="lich-su">
                  <Panel title={t('Lịch sử giai đoạn')}>
                    <ul className="space-y-3">
                      {app.history.map((h) => (
                        <li key={h.id}>
                          <span className="font-medium">{statusLabel(h.toStage)}</span>
                          <span className="text-muted-foreground block text-xs">{fmtDateTime(h.at)}, {h.actorName}{h.reason ? `. ${t(h.reason)}` : ''}</span>
                        </li>
                      ))}
                    </ul>
                  </Panel>
                </TabsContent>
              </Tabs>
              {/* Thư mời nhận việc chỉ có từ giai đoạn Đề nghị; hồ sơ đã kết thúc vẫn xem lại thư đã gửi. Không có thư thì cột này ẩn. */}
              <aside className="empty:hidden lg:w-80 lg:flex-none">
                {can('rec.pipeline') && !['CONFIRMING', 'NEW', 'SCREENING'].includes(app.stage) ? <OfferPanel applicationId={app.id} stage={app.stage} canEdit={isHr} defaultWorkplace={null} /> : null}
              </aside>
            </div>
            <ApplicationDialogs app={app} actions={actions} />
          </>
        );
      }}
    </DataBlock>
  );
}
