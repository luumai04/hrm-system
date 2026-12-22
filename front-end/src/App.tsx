import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { LoadingRows } from '@/components/data/page';
import { AppShell } from '@/components/shell/AppShell';
import { useAuth } from '@/lib/auth';
import { CalendarPage } from '@/modules/att/CalendarPage';
import { DevicesPage } from '@/modules/att/DevicesPage';
import { MyAttendancePage } from '@/modules/att/MyAttendancePage';
import { OtPage } from '@/modules/att/OtPage';
import { PunchesPage } from '@/modules/att/PunchesPage';
import { PunchPage } from '@/modules/att/PunchPage';
import { SchedulePage } from '@/modules/att/SchedulePage';
import { ShiftsPage } from '@/modules/att/ShiftsPage';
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
import { OrgPage } from '@/modules/core/OrgPage';
import { RolesPage } from '@/modules/core/RolesPage';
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
import { JobDetailPage } from '@/modules/rec/JobDetailPage';
import { JobsPage } from '@/modules/rec/JobsPage';
import { OfferResponsePage } from '@/modules/rec/OfferResponsePage';
import { RecruitmentReportPage } from '@/modules/rec/RecruitmentReportPage';
import { AttendanceReportPage } from '@/modules/reports/AttendanceReportPage';
import { LeaveReportPage } from '@/modules/reports/LeaveReportPage';
import { WorkforceReportPage } from '@/modules/reports/WorkforceReportPage';
import { RequestTypeDetailPage } from '@/modules/lvo/requests/RequestTypeDetailPage';
import { RequestTypesPage } from '@/modules/lvo/requests/RequestTypesPage';
import { WorkflowsPage } from '@/modules/lvo/requests/WorkflowsPage';
import { RequestsCenterPage } from '@/modules/lvo/requests/RequestsCenterPage';

// Hai màn có bản đồ tải riêng để điện thoại không phải tải Leaflet ở mọi trang.
const LocationsPage = lazy(() => import('@/modules/lvo/LocationsPage'));

// Đường dẫn cũ trước khi gộp module Đơn từ; giữ để link trong thông báo không gãy.
function Moved({ to }: { to: string }) {
  const { search } = useLocation();
  return <Navigate to={`${to}${search}`} replace />;
}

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
        <Route path="he-thong/nhat-ky-tro-ly" element={<AssistantLogPage />} />
        <Route path="he-thong/thiet-bi" element={<DevicesPage />} />
        <Route path="duyet-yeu-cau" element={<Navigate to="/don-tu?xem=can-duyet" replace />} />
        <Route path="don-tu" element={<RequestsCenterPage />} />
        <Route path="don-tu/ot" element={<OtPage />} />
        <Route path="don-tu/quy-phep" element={<BalancesPage />} />
        <Route path="don-tu/loai-don" element={<RequestTypesPage />} />
        <Route path="don-tu/loai-don/:kind/:id" element={<RequestTypeDetailPage />} />
        <Route path="don-tu/quy-trinh-duyet" element={<WorkflowsPage />} />
        <Route path="don-tu/nguong-nhan-su" element={<StaffingRulesPage />} />
        <Route path="don-tu/lich-vang" element={<AbsenceCalendarPage />} />
        <Route path="yeu-cau" element={<Moved to="/don-tu" />} />
        <Route path="ho-so" element={<MyProfilePage />} />
        <Route path="phep-cua-toi" element={<MyBalancePage />} />
        <Route path="nhan-vien" element={<EmployeesPage />} />
        <Route path="nhan-vien/can-hoan-tat" element={<IncompleteProfilesPage />} />
        <Route path="nhan-vien/:id" element={<EmployeeDetailPage />} />
        <Route path="hop-dong" element={<ContractsPage />} />
        <Route path="to-chuc" element={<OrgPage />} />
        <Route path="cham-cong" element={<PunchPage />} />
        <Route path="cham-cong/cua-toi" element={<MyAttendancePage />} />
        <Route path="cham-cong/phan-ca" element={<SchedulePage />} />
        <Route path="cham-cong/bang-cong" element={<TimesheetPage />} />
        <Route path="cham-cong/luot-cham" element={<PunchesPage />} />
        <Route path="cham-cong/ca" element={<ShiftsPage />} />
        <Route path="cham-cong/lich" element={<CalendarPage />} />
        <Route path="nghi-phep" element={<Moved to="/don-tu" />} />
        <Route path="nghi-phep/so-du" element={<Moved to="/don-tu/quy-phep" />} />
        <Route path="onsite" element={<OnsitePage />} />
        <Route path="onsite/cham-cong" element={<Navigate to="/cham-cong?che-do=onsite" replace />} />
        <Route path="onsite/dia-diem" element={<Suspense fallback={<LoadingRows />}><LocationsPage /></Suspense>} />
        <Route path="tuyen-dung/nhu-cau" element={<Moved to="/tuyen-dung/vi-tri" />} />
        <Route path="tuyen-dung/vi-tri" element={<JobsPage />} />
        <Route path="tuyen-dung/vi-tri/:id" element={<JobDetailPage />} />
        <Route path="tuyen-dung/ung-vien" element={<CandidatesPage />} />
        <Route path="tuyen-dung/ho-so/:id" element={<ApplicationPage />} />
        <Route path="tuyen-dung/phong-van" element={<InterviewsPage />} />
        <Route path="tuyen-dung/bao-cao" element={<Moved to="/bao-cao/tuyen-dung" />} />
        <Route path="bao-cao/nhan-su" element={<WorkforceReportPage />} />
        <Route path="bao-cao/cham-cong" element={<AttendanceReportPage />} />
        <Route path="bao-cao/phep" element={<LeaveReportPage />} />
        <Route path="bao-cao/tuyen-dung" element={<RecruitmentReportPage />} />
        <Route path="bao-cao/chat-luong-ai" element={<AiQualityPage />} />
        <Route path="tuyen-dung/chat-luong-ai" element={<Moved to="/bao-cao/chat-luong-ai" />} />
        <Route path="he-thong/tai-khoan" element={<AccountsPage />} />
        <Route path="he-thong/vai-tro" element={<RolesPage />} />
        <Route path="he-thong/mo-hinh-ai" element={<AiModelsPage />} />
        <Route path="he-thong/cau-hinh" element={<SettingsPage />} />
        <Route path="he-thong/nhat-ky" element={<AuditPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
