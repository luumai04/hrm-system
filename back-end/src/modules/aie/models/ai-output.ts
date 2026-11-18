import { z } from 'zod';

// Dữ liệu AI trích từ CV và phân tích tin tuyển dụng, lưu trong cột jsonb của AIE.
const text = z.string().nullable();
const year = z.number().int().nullable();
const month = z.number().int().min(1).max(12).nullable();

export const profileSchema = z.object({
  fullName: text,
  email: text,
  phone: text,
  education: z.array(z.object({ school: text, level: z.enum(['VOCATIONAL', 'COLLEGE', 'BACHELOR', 'MASTER', 'DOCTOR']).nullable(), major: text, graduationYear: year })),
  experience: z.array(z.object({ company: text, title: text, fromYear: year, fromMonth: month, toYear: year, toMonth: month, isCurrent: z.boolean(), description: text, skills: z.array(z.string()) })),
  skills: z.array(z.string()),
  certificates: z.array(z.object({ name: z.string(), issuer: text, year })),
  languages: z.array(z.object({ language: z.string(), level: text })),
});
export type CvProfile = z.output<typeof profileSchema>;

export const jobAnalysisSchema = z.object({ keywords: z.array(z.string()), technologies: z.array(z.string()), domains: z.array(z.string()) });
export type JobAnalysis = z.output<typeof jobAnalysisSchema>;
