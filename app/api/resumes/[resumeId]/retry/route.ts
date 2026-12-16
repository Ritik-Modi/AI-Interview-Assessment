// =====================================================================
// POST /api/resumes/[resumeId]/retry — Run the analysis again on a resume
// already in R2 (no re-upload). Answers 202 at once; work runs in `after`.
// =====================================================================

import { after } from 'next/server';
import { requireUserId } from '@/app/src/lib/auth';
import { getResume, updateResume, withStaleCheck } from '@/lib/db/repo/resumes';
import { processResume } from '@/app/src/lib/services/resume-parser';
import { resumeForClient } from '@/app/src/lib/resume-response';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function POST(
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

    // A run is already going: don't start a second one.
    if (withStaleCheck(resume).status === 'processing') {
      return Response.json({ resume: await resumeForClient(resume) }, { status: 202 });
    }

    const updated = await updateResume(userId, resumeId, { status: 'processing', error: null });
    if (!updated) {
      return Response.json({ error: 'Resume not found' }, { status: 404 });
    }

    after(() => processResume(userId, resumeId));

    return Response.json({ resume: await resumeForClient(updated) }, { status: 202 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    console.error('[/api/resumes/retry] Error:', message);
    return Response.json({ error: 'Failed to retry analysis' }, { status: 500 });
  }
}
