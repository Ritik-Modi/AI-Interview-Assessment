// =====================================================================
// POST /api/resumes/upload — Generate a presigned upload URL for R2.
//
// The client calls this to get a URL, then uploads the PDF directly to R2.
// Returns: { uploadUrl, r2Key } so the client can proceed to /api/resumes/parse.
// =====================================================================

import { requireUserId } from '@/app/src/lib/auth';
import { getPresignedUploadUrl } from '@/app/src/lib/storage/r2';
import { nanoid } from 'nanoid';

export const runtime = 'nodejs';

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
const ALLOWED_TYPES = ['application/pdf'];

export async function POST(req: Request): Promise<Response> {
  try {
    const userId = await requireUserId();

    const body = (await req.json()) as { fileName?: string; fileSize?: number; contentType?: string };
    const { fileName, fileSize, contentType } = body;

    // Validate
    if (!fileName || !contentType) {
      return Response.json({ error: 'fileName and contentType are required' }, { status: 400 });
    }
    if (!ALLOWED_TYPES.includes(contentType)) {
      return Response.json({ error: 'Only PDF files are accepted' }, { status: 400 });
    }
    if (fileSize && fileSize > MAX_FILE_SIZE) {
      return Response.json({ error: 'File size exceeds 10 MB limit' }, { status: 400 });
    }

    // Generate a unique key: resumes/{userId}/{nanoid}.pdf
    const r2Key = `resumes/${userId}/${nanoid()}.pdf`;

    const uploadUrl = await getPresignedUploadUrl(r2Key, contentType);

    return Response.json({ uploadUrl, r2Key, fileName });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return Response.json({ error: message }, { status: 500 });
  }
}
