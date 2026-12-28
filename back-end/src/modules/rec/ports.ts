// REC-04: giờ có mặt của interviewer theo ca đã xuất bản, đã trừ ngày nghỉ (theo buổi), Onsite, kể cả đơn đang chờ.
// REC không phụ thuộc ATT, LVO nên khai báo port; LVO cài đặt, container.ts nối.
export interface AvailabilityPort {
  workingWindows(employeeIds: number[], from: string, to: string): Promise<{ employeeId: number; date: string; start: string; end: string }[]>;
}

// AIE-03: câu hỏi HR đã gán vào vòng, hiện trong phiếu của interviewer. REC không phụ thuộc AIE nên khai báo port; AIE cài đặt.
export interface InterviewQuestionPort {
  forInterview(interviewId: number): Promise<{ criterionName: string; question: string; expected: string | null }[]>;
}

// Nhu cầu tuyển dụng: HR nhờ AI làm rõ JD và gợi ý tiêu chí (chốt 22/12/2026). REC không phụ thuộc AIE nên khai báo port; AIE cài đặt.
export interface JdAssistPort {
  clarify(jd: { title: string; description: string | null; requirements: string | null; benefits: string | null }): Promise<{ description: string; requirements: string; benefits: string; issues: string[] }>;
  suggestCriteria(jd: { title: string; description: string | null; requirements: string | null }): Promise<{ name: string; groupName: string; level: string; kind: 'REQUIRED' | 'PREFERRED'; weight: number; interviewOnly: boolean; proposed: string[] }[]>;
}
