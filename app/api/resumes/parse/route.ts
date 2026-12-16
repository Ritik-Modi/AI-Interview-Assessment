// =====================================================================
// POST /api/resumes/parse — Save an uploaded PDF and analyse it in the background.
//
// Called after the browser finishes uploading to R2 via the presigned URL.
// Saves the resume row as 'processing' and answers right away (202), so the
// user sees their resume at once. Text extraction + LLM summary run after the
// response (next/server `after`); the client polls GET /api/resumes/[id].
// =====================================================================

import { after } from 'next/server';
import { requireUserId } from '@/app/src/lib/auth';
import { createResume } from '@/lib/db/repo/resumes';
import { processResume } from '@/app/src/lib/services/resume-parser';
import { resumeForClient } from '@/app/src/lib/resume-response';

export const runtime = 'nodejs';
// Background analysis runs inside this function's lifetime on Vercel.
export const maxDuration = 120;

export async function POST(req: Request): Promise<Response> {
  try {
    const userId = await requireUserId();

    const body = (await req.json()) as { r2Key?: string; fileName?: string };
    const { r2Key, fileName } = body;

    if (!r2Key) {
      return Response.json({ error: 'r2Key is required' }, { status: 400 });
    }

    // Ensure the key belongs to this user (path-based ownership check)
    if (!r2Key.startsWith(`resumes/${userId}/`)) {
      return Response.json({ error: 'Forbidden: key does not belong to user' }, { status: 403 });
    }

    const resume = await createResume({
      user_id: userId,
      r2_key: r2Key,
      file_name: fileName ?? null,
      status: 'processing',
    });

    after(() => processResume(userId, resume.id));

    return Response.json({ resume: await resumeForClient(resume) }, { status: 202 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    console.error('[/api/resumes/parse] Error:', message);
    return Response.json({ error: 'Failed to save resume' }, { status: 500 });
  }
}
