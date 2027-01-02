import { CANDIDATE_PROFILE_KEYS } from '../candidateFields';
import type { CardQuestion, ScoreItem } from '../ScorecardPage';

export interface Interview {
  id: number;
  round: number;
  name: string;
  startAt: string;
  durationMinutes: number;
  mode: string;
  location: string | null;
  link: string | null;
  status: string;
  invitedAt: string | null;
  result: string | null;
  // Người đang xem được phân phỏng vấn vòng này.
  mine: boolean;
}

export interface ApplicationDetail {
  id: number;
  candidateId: number;
  jobId: number;
  jobTitle: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  source: string | null;
  note: string | null;
  birthDate: string | null;
  gender: string | null;
  address: string | null;
  currentCompany: string | null;
  currentTitle: string | null;
  yearsExperience: number | null;
  educationLevel: string | null;
  school: string | null;
  major: string | null;
  expectedSalary: number | null;
  availableDate: string | null;
  profileLink: string | null;
  retainConsentAt: string | null;
  stage: string;
  // Tag kết quả theo giai đoạn hiện tại (chốt 13/12/2026).
  outcome: string | null;
  offerAccepted: boolean;
  aiScore: number | null;
  aiHidden: boolean;
  aiStale: boolean;
  employeeId: number | null;
  endReason: string | null;
  rejectionEmailedAt: string | null;
  canRecordResult: boolean;
  cvs: { id: number; fileId: number; version: number; createdAt: string }[];
  history: { id: number; fromStage: string | null; toStage: string; actorName: string; reason: string | null; at: string }[];
  interviews: Interview[];
}

export const profileOf = (app: ApplicationDetail) => Object.fromEntries(CANDIDATE_PROFILE_KEYS.map((key) => [key, app[key as keyof ApplicationDetail]]));

export interface SubmittedCard {
  scorecard: { id: number; score: number | null; recommendation: string; comment: string };
  round: number;
  interviewName: string;
  interviewerName: string;
  items: ScoreItem[];
  questions: CardQuestion[];
  coverage: { rated: number; total: number; needsCheck: boolean };
}

export interface Evaluation {
  blind: boolean;
  cards: SubmittedCard[];
  rounds: { interviewId: number; cards: { employeeId: number; name: string; scorecardId: number | null; status: string | null }[] }[];
  interviewScore: number | null;
  requiredWarning: boolean;
}

export const NEXT: Record<string, string> = { NEW: 'SCREENING', SCREENING: 'INTERVIEW', INTERVIEW: 'OFFER', OFFER: 'HIRED' };
export const OPEN_STAGES = ['NEW', 'SCREENING', 'INTERVIEW', 'OFFER'];
