// =====================================================================
// POST /api/resumes/parse — Parse an uploaded PDF and save to DB.
//
// Called after the browser finishes uploading to R2 via the presigned URL.
// Downloads the PDF, extracts text, summarizes with LLM, and persists.
// Returns the full resume row.
// =====================================================================

import { requireUserId } from '@/app/src/lib/auth';
import { createResume } from '@/lib/db/repo/resumes';
import { parseResume } from '@/app/src/lib/services/resume-parser';

export const runtime = 'nodejs';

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

    // Parse: extract text + LLM summarization
    const { parsed_text, summary, skills } = await parseResume(r2Key);

    // Persist to DB
    const resume = await createResume({
      user_id: userId,
      r2_key: r2Key,
      file_name: fileName ?? null,
      parsed_text,
      summary,
      skills,
    });

    return Response.json({ resume }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (message.includes('empty or could not be parsed')) {
      return Response.json(
        { error: 'Could not extract text from PDF. Please upload a valid resume.' },
        { status: 422 },
      );
    }
    console.error('[/api/resumes/parse] Error:', message);
    return Response.json({ error: 'Failed to parse resume' }, { status: 500 });
  }
}
