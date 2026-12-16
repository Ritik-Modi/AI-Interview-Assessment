import 'server-only';
import type { Resume } from '@/lib/db/schema';
import { withStaleCheck } from '@/lib/db/repo/resumes';
import { getPresignedDownloadUrl } from '@/app/src/lib/storage/r2';

export type ResumeForClient = Omit<Resume, 'parsed_text'> & { view_url: string | null };

/**
 * A resume row as the API returns it: stale runs shown as failed, a short-lived
 * link to open the PDF, and without the raw extracted text (the UI never needs it).
 */
export async function resumeForClient(row: Resume): Promise<ResumeForClient> {
  const { parsed_text: _omit, ...rest } = withStaleCheck(row);
  void _omit;
  const view_url = await getPresignedDownloadUrl(row.r2_key, 3600).catch(() => null);
  return { ...rest, view_url };
}
