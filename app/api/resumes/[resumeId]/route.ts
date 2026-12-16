// =====================================================================
// GET /api/resumes/[resumeId] — One resume, including its analysis status.
// The dashboard polls this while status is 'processing'.
// =====================================================================

import { requireUserId } from '@/app/src/lib/auth';
import { getResume } from '@/lib/db/repo/resumes';
import { resumeForClient } from '@/app/src/lib/resume-response';

export const runtime = 'nodejs';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ resumeId: string }> },
): Promise<Response> {
  try {
    const userId = await requireUserId();
    const { resumeId } = await params;

    const resume = await getResume(userId, resumeId);
    if (!resume) {
      return Response.json({ error: 'Resume not found' }, { status: 404 });
    }

    return Response.json({ resume: await resumeForClient(resume) });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return Response.json({ error: message }, { status: 500 });
  }
}
