import { pgEnum } from 'drizzle-orm/pg-core';

export const interviewType = pgEnum('interview_type', ['technical_screen', 'coding']);
export const interviewStatus = pgEnum('interview_status', [
  'in_progress',
  'completed',
  'abandoned',
]);
export const problemDifficulty = pgEnum('problem_difficulty', ['easy', 'medium', 'hard']);
export const speakerRole = pgEnum('speaker_role', ['ai', 'user', 'system']);
export const resumeStatus = pgEnum('resume_status', ['processing', 'ready', 'failed']);

export type InterviewType = (typeof interviewType.enumValues)[number];
export type InterviewStatus = (typeof interviewStatus.enumValues)[number];
export type ProblemDifficulty = (typeof problemDifficulty.enumValues)[number];
export type SpeakerRole = (typeof speakerRole.enumValues)[number];
export type ResumeStatus = (typeof resumeStatus.enumValues)[number];
