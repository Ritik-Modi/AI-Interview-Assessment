// =====================================================================
// GET /api/resumes — List current user's resumes.
// DELETE /api/resumes?id=<uuid> — Delete a specific resume.
// =====================================================================

import { requireUserId } from '@/app/src/lib/auth';
import { deleteResume, getResume, listResumes } from '@/lib/db/repo/resumes';
import { deleteFile } from '@/app/src/lib/storage/r2';
import { resumeForClient } from '@/app/src/lib/resume-response';

export const runtime = 'nodejs';

export async function GET(): Promise<Response> {
  try {
    const userId = await requireUserId();
    const resumes = await listResumes(userId);
    return Response.json({ resumes: await Promise.all(resumes.map(resumeForClient)) });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: Request): Promise<Response> {
  try {
    const userId = await requireUserId();

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) {
      return Response.json({ error: 'id query param required' }, { status: 400 });
    }

    // Only the owner's resume is found.
    const resume = await getResume(userId, id);
    if (!resume) {
      return Response.json({ error: 'Resume not found' }, { status: 404 });
    }

    // Delete from R2 + DB
    await deleteFile(resume.r2_key);
    await deleteResume(userId, id);

    return Response.json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return Response.json({ error: message }, { status: 500 });
  }
}
