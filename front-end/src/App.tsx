import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { t } from '@i18n';
import { LoadingRows } from '@/components/data/page';
import { AppShell } from '@/components/shell/AppShell';
import { useAuth } from '@/lib/auth';
import { CalendarPage } from '@/modules/att/CalendarPage';
import { SettingsLayout } from '@/components/shell/SettingsLayout';
import { DevicesPage } from '@/modules/att/DevicesPage';
import { MyAttendancePage } from '@/modules/att/MyAttendancePage';
import { OtPage } from '@/modules/att/OtPage';
import { PunchesPage } from '@/modules/att/PunchesPage';
import { PunchPage } from '@/modules/att/PunchPage';
import { SchedulePage } from '@/modules/att/SchedulePage';
import { DayTemplatesPage, ScheduleTemplatesPage, ShiftsPage, WorkModePage } from '@/modules/att/ShiftsPage';
import { TimesheetPage } from '@/modules/att/TimesheetPage';
import { AccountsPage } from '@/modules/core/AccountsPage';
import { AiModelsPage } from '@/modules/aie/AiModelsPage';
import { AiQualityPage } from '@/modules/aie/AiQualityPage';
import { DocumentsPage } from '@/modules/core/DocumentsPage';
import { AssistantLogPage } from '@/modules/agt/AssistantLogPage';
import { AssistantPage } from '@/modules/agt/AssistantPage';
import { AuditPage } from '@/modules/core/AuditPage';
import { ChangePasswordPage, ForgotPasswordPage, LoginPage, ResetPasswordPage } from '@/modules/core/auth-pages';
import { ContractsPage } from '@/modules/core/ContractsPage';
import { EmployeeDetailPage, MyProfilePage } from '@/modules/core/EmployeeDetailPage';
import { EmployeesPage } from '@/modules/core/EmployeesPage';
import { IncompleteProfilesPage } from '@/modules/core/IncompleteProfilesPage';
import { CompanyPage, DepartmentsPage, PositionsPage } from '@/modules/core/OrgPage';
import { RolesPage } from '@/modules/core/RolesPage';
import { LetterTemplatesPage } from '@/modules/core/LetterTemplatesPage';
import { SettingsPage } from '@/modules/core/SettingsPage';
import { AnnouncementsPage } from '@/modules/home/AnnouncementsPage';
import { HomePage } from '@/modules/home/HomePage';
import { AbsenceCalendarPage } from '@/modules/lvo/AbsenceCalendarPage';
import { BalancesPage } from '@/modules/lvo/BalancesPage';
import { MyBalancePage } from '@/modules/lvo/MyBalancePage';
import { OnsitePage } from '@/modules/lvo/OnsitePage';
import { StaffingRulesPage } from '@/modules/lvo/StaffingRulesPage';
import { ApplicationPage } from '@/modules/rec/ApplicationPage';
import { CandidatesPage } from '@/modules/rec/CandidatesPage';
import { InterviewsPage } from '@/modules/rec/InterviewsPage';
import { ScorecardPage } from '@/modules/rec/ScorecardPage';
import { JobDetailPage } from '@/modules/rec/JobDetailPage';
import { JobsPage } from '@/modules/rec/JobsPage';
import { OfferResponsePage } from '@/modules/rec/OfferResponsePage';
import { RecruitmentReportPage } from '@/modules/rec/RecruitmentReportPage';
import { AttendanceReportPage } from '@/modules/reports/AttendanceReportPage';
import { LeaveReportPage } from '@/modules/reports/LeaveReportPage';
import { WorkforceReportPage } from '@/modules/reports/WorkforceReportPage';
import { RequestTypeDetailPage } from '@/modules/lvo/requests/RequestTypeDetailPage';
import { RequestTypesPage } from '@/modules/lvo/requests/RequestTypesPage';
import { RequestsCenterPage } from '@/modules/lvo/requests/RequestsCenterPage';

// Hai màn có bản đồ tải riêng để điện thoại không phải tải Leaflet ở mọi trang.
const LocationsPage = lazy(() => import('@/modules/lvo/LocationsPage'));

// Đường dẫn cũ (trước khi gộp module Đơn từ, trước trang Cấu hình); giữ để link trong thông báo không gãy.
// from: đổi phần đầu đường dẫn, giữ phần sau (trang chi tiết).
function Moved({ to, from }: { to: string; from?: string }) {
  const { pathname, search } = useLocation();
  return <Navigate to={`${from ? to + pathname.slice(from.length) : to}${search}`} replace />;
}

// Cách thu thập chấm công là tham số của CORE nhưng đặt ở trang Tham số chấm công, cạnh các tham số ATT.
const ATT_SOURCE = (row: { group?: string }) => row.group === t('Chấm công');
// Mẫu thư dài nên có trang riêng (chốt 30/12/2026), vẫn là tham số của REC.
const LETTER = (row: { key: string }) => /^rec\.(invite|offer|reject)_(subject|body)/.test(row.key);

function Protected({ children }: { children: ReactNode }) {
  const { me, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="p-6"><LoadingRows /></div>;
  if (!me) return <Navigate to="/dang-nhap" replace state={{ from: location.pathname }} />;
  if (me.mustChangePassword && location.pathname !== '/doi-mat-khau') return <Navigate to="/doi-mat-khau" replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <Routes>
      <Route path="/dang-nhap" element={<LoginPage />} />
      <Route path="/quen-mat-khau" element={<ForgotPasswordPage />} />
      <Route path="/dat-lai-mat-khau" element={<ResetPasswordPage />} />
      {/* REC-06: ứng viên trả lời thư mời nhận việc, không cần đăng nhập. */}
      <Route path="/ung-vien/offer/:token" element={<OfferResponsePage />} />
      <Route path="/doi-mat-khau" element={<Protected><ChangePasswordPage /></Protected>} />
      <Route element={<Protected><AppShell /></Protected>}>
        <Route index element={<HomePage />} />
        <Route path="bang-tin" element={<AnnouncementsPage />} />
        <Route path="tai-lieu" element={<DocumentsPage />} />
        <Route path="tro-ly" element={<AssistantPage />} />
        <Route path="duyet-yeu-cau" element={<Navigate to="/don-tu?xem=can-duyet" replace />} />
        <Route path="don-tu" element={<RequestsCenterPage />} />
        <Route path="don-tu/ot" element={<OtPage />} />
        <Route path="don-tu/quy-phep" element={<BalancesPage />} />
        <Route path="don-tu/lich-vang" element={<AbsenceCalendarPage />} />
        <Route path="yeu-cau" element={<Moved to="/don-tu" />} />
        <Route path="ho-so" element={<MyProfilePage />} />
        <Route path="phep-cua-toi" element={<MyBalancePage />} />
        <Route path="nhan-vien" element={<EmployeesPage />} />
        <Route path="nhan-vien/can-hoan-tat" element={<IncompleteProfilesPage />} />
        <Route path="nhan-vien/:id" element={<EmployeeDetailPage />} />
        <Route path="hop-dong" element={<ContractsPage />} />
        <Route path="cham-cong" element={<PunchPage />} />
        <Route path="cham-cong/cua-toi" element={<MyAttendancePage />} />
        <Route path="cham-cong/phan-ca" element={<SchedulePage />} />
        <Route path="cham-cong/bang-cong" element={<TimesheetPage />} />
        <Route path="cham-cong/luot-cham" element={<PunchesPage />} />
        <Route path="nghi-phep" element={<Moved to="/don-tu" />} />
        <Route path="nghi-phep/so-du" element={<Moved to="/don-tu/quy-phep" />} />
        <Route path="onsite" element={<OnsitePage />} />
        <Route path="onsite/cham-cong" element={<Navigate to="/cham-cong?che-do=onsite" replace />} />
        <Route path="tuyen-dung/nhu-cau" element={<Moved to="/tuyen-dung/vi-tri" />} />
        <Route path="tuyen-dung/vi-tri" element={<JobsPage />} />
        <Route path="tuyen-dung/vi-tri/:id" element={<JobDetailPage />} />
        <Route path="tuyen-dung/ung-vien" element={<CandidatesPage />} />
        <Route path="tuyen-dung/ho-so/:id" element={<ApplicationPage />} />
        <Route path="tuyen-dung/phong-van" element={<InterviewsPage />} />
        <Route path="tuyen-dung/phong-van/:id/phieu" element={<ScorecardPage />} />
        <Route path="tuyen-dung/bao-cao" element={<Moved to="/bao-cao/tuyen-dung" />} />
        <Route path="bao-cao/nhan-su" element={<WorkforceReportPage />} />
        <Route path="bao-cao/cham-cong" element={<AttendanceReportPage />} />
        <Route path="bao-cao/phep" element={<LeaveReportPage />} />
        <Route path="bao-cao/tuyen-dung" element={<RecruitmentReportPage />} />
        <Route path="bao-cao/chat-luong-ai" element={<AiQualityPage />} />
        <Route path="tuyen-dung/chat-luong-ai" element={<Moved to="/bao-cao/chat-luong-ai" />} />
        <Route path="cau-hinh" element={<SettingsLayout />}>
          <Route index element={null} />
          <Route path="cong-ty" element={<CompanyPage />} />
          <Route path="phong-ban" element={<DepartmentsPage />} />
          <Route path="chuc-danh" element={<PositionsPage />} />
          <Route path="hop-dong" element={<SettingsPage title={t('Hợp đồng@@menu')} parts={[{ module: 'contract' }]} />} />
          <Route path="tai-lieu" element={<SettingsPage title={t('Loại văn bản@@menu')} parts={[{ module: 'document' }]} />} />
          <Route path="ca" element={<ShiftsPage />} />
          <Route path="khung-gio" element={<DayTemplatesPage />} />
          <Route path="lich-mau" element={<ScheduleTemplatesPage />} />
          <Route path="cach-xep-lich" element={<WorkModePage />} />
          <Route path="lich-lam-viec" element={<CalendarPage />} />
          <Route path="thiet-bi" element={<DevicesPage />} />
          <Route path="cham-cong" element={<SettingsPage title={t('Tham số chấm công')} parts={[{ module: 'core', only: ATT_SOURCE }, { module: 'att' }]} />} />
          <Route path="canh-bao" element={<SettingsPage title={t('Cảnh báo quá tải')} parts={[{ module: 'alerts' }]} />} />
          <Route path="loai-don" element={<RequestTypesPage />} />
          <Route path="loai-don/:kind/:id" element={<RequestTypeDetailPage />} />
          <Route path="dia-diem" element={<Suspense fallback={<LoadingRows />}><LocationsPage /></Suspense>} />
          <Route path="nguong-nhan-su" element={<StaffingRulesPage />} />
          <Route path="nghi-phep" element={<SettingsPage title={t('Tham số nghỉ phép, công tác')} parts={[{ module: 'lvo' }]} />} />
          <Route path="tuyen-dung" element={<SettingsPage title={t('Tham số tuyển dụng')} parts={[{ module: 'rec', only: (row) => !LETTER(row) }]} recWorkflows />} />
          <Route path="mau-thu" element={<LetterTemplatesPage />} />
          <Route path="danh-gia-ai" element={<SettingsPage title={t('Đánh giá AI')} parts={[{ module: 'aie' }]} />} />
          <Route path="mo-hinh-ai" element={<AiModelsPage />} />
          <Route path="xu-ly-ai" element={<SettingsPage title={t('Giới hạn xử lý AI')} parts={[{ module: 'aieops' }]} />} />
          <Route path="tro-ly-ai" element={<SettingsPage title={t('Trợ lý AI')} parts={[{ module: 'agt' }]} />} />
          <Route path="tai-khoan" element={<AccountsPage />} />
          <Route path="vai-tro" element={<RolesPage />} />
          <Route path="he-thong" element={<SettingsPage title={t('Tham số hệ thống')} parts={[{ module: 'core', only: (row) => !ATT_SOURCE(row) }]} />} />
          <Route path="nhat-ky" element={<AuditPage />} />
          <Route path="nhat-ky-tro-ly" element={<AssistantLogPage />} />
        </Route>
        <Route path="to-chuc" element={<Moved to="/cau-hinh/phong-ban" />} />
        <Route path="cham-cong/ca" element={<Moved to="/cau-hinh/ca" />} />
        <Route path="cham-cong/lich" element={<Moved to="/cau-hinh/lich-lam-viec" />} />
        <Route path="onsite/dia-diem" element={<Moved to="/cau-hinh/dia-diem" />} />
        <Route path="don-tu/loai-don/*" element={<Moved from="/don-tu/loai-don" to="/cau-hinh/loai-don" />} />
        <Route path="don-tu/nguong-nhan-su" element={<Moved to="/cau-hinh/nguong-nhan-su" />} />
        <Route path="he-thong/cau-hinh" element={<Moved to="/cau-hinh" />} />
        <Route path="he-thong/*" element={<Moved from="/he-thong" to="/cau-hinh" />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
