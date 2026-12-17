'use client';

// =====================================================================
// ResumeUpload — drag-and-drop PDF upload; analysis runs in the background.
//
// Flow:
//   1. On mount, loads the user's latest resume (GET /api/resumes)
//   2. User drops/selects a PDF → presigned URL from /api/resumes/upload
//   3. Browser uploads directly to R2
//   4. POST /api/resumes/parse saves it as 'processing' and returns at once;
//      the card shows the resume right away
//   5. Polls GET /api/resumes/[id] until 'ready' (summary + skills) or
//      'failed' (message + Retry, which reuses the file already in R2)
// =====================================================================

import { useState, useCallback, useEffect, useRef } from 'react';
import { useAuth } from '@clerk/nextjs';
import {
  ArrowClockwise,
  ArrowSquareOut,
  CircleNotch,
  FilePdf,
  Lock,
  UploadSimple,
  WarningCircle,
} from '@phosphor-icons/react';

import { cn } from '@/app/src/lib/utils';
import { Badge } from '@/app/src/components/ui/badge';
import { Button } from '@/app/src/components/ui/button';
import { Skeleton } from '@/app/src/components/ui/skeleton';
import { IconTile } from '@/app/src/components/app/bits';
import type { Resume } from '@/lib/db/schema';

/** A resume as the API returns it (dates as ISO strings, plus a link to the PDF). */
type ResumeJson = Omit<Resume, 'created_at' | 'status_updated_at' | 'parsed_text'> & {
  created_at: string;
  status_updated_at: string;
  view_url: string | null;
};

type UploadState = 'loading' | 'idle' | 'uploading' | 'saved' | 'error';

type Props = {
  onComplete?: (resume: ResumeJson) => void;
  existingResume?: ResumeJson | null;
};

const POLL_MS = 3000;

/** Reads an error message from a failed response, even if the body is HTML. */
async function errorFrom(res: Response, fallback: string): Promise<string> {
  if (res.status === 401) return 'Your session expired. Refresh the page and try again.';
  try {
    const data = (await res.json()) as { error?: string };
    return data.error || fallback;
  } catch {
    return `${fallback} (HTTP ${res.status})`;
  }
}

export function ResumeUpload({ onComplete, existingResume }: Props) {
  const [state, setState] = useState<UploadState>(existingResume ? 'saved' : 'loading');
  const [error, setError] = useState<string | null>(null);
  const [resume, setResume] = useState<ResumeJson | null>(existingResume ?? null);
  const [retrying, setRetrying] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const { getToken } = useAuth();

  /**
   * Calls our API with a fresh Clerk token. The session cookie lives ~60s,
   * and a slow R2 upload can outlast it, so don't rely on the cookie alone.
   */
  const api = useCallback(
    async (url: string, init: { method?: 'GET' | 'POST'; body?: unknown } = {}) => {
      const token = await getToken();
      return fetch(url, {
        method: init.method ?? 'GET',
        headers: {
          ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      });
    },
    [getToken],
  );

  // Load the latest resume so a refresh shows what's already uploaded.
  useEffect(() => {
    if (existingResume) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await api('/api/resumes');
        if (!res.ok) throw new Error();
        const { resumes } = (await res.json()) as { resumes: ResumeJson[] };
        if (cancelled) return;
        if (resumes[0]) {
          setResume(resumes[0]);
          setState('saved');
        } else {
          setState('idle');
        }
      } catch {
        if (!cancelled) setState('idle');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api, existingResume]);

  // While the analysis runs, poll until it settles.
  const resumeId = resume?.id;
  const processing = resume?.status === 'processing';
  useEffect(() => {
    if (!resumeId || !processing) return;
    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const res = await api(`/api/resumes/${resumeId}`);
        if (!res.ok || cancelled) return;
        const { resume: next } = (await res.json()) as { resume: ResumeJson };
        if (cancelled) return;
        setResume(next);
        if (next.status === 'ready') onComplete?.(next);
      } catch {
        // Network blip: try again on the next tick.
      }
    }, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [api, resumeId, processing, onComplete]);

  const handleFile = useCallback(
    async (file: File) => {
      setError(null);

      // Validate client-side
      if (file.type !== 'application/pdf') {
        setError('Only PDF files are accepted.');
        setState('error');
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        setError('File must be under 10 MB.');
        setState('error');
        return;
      }

      try {
        // Step 1: Get presigned upload URL
        setState('uploading');
        const uploadRes = await api('/api/resumes/upload', {
          method: 'POST',
          body: { fileName: file.name, fileSize: file.size, contentType: file.type },
        });
        if (!uploadRes.ok) {
          throw new Error(await errorFrom(uploadRes, 'Failed to get upload URL'));
        }
        const { uploadUrl, r2Key, fileName } = await uploadRes.json();

        // Step 2: Upload directly to R2
        const putRes = await fetch(uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': file.type },
          body: file,
        });
        if (!putRes.ok) {
          throw new Error('Failed to upload file to storage');
        }

        // Step 3: Save it; analysis continues on the server in the background.
        const saveRes = await api('/api/resumes/parse', {
          method: 'POST',
          body: { r2Key, fileName },
        });
        if (!saveRes.ok) {
          throw new Error(await errorFrom(saveRes, 'Failed to save resume'));
        }
        const { resume: saved } = (await saveRes.json()) as { resume: ResumeJson };
        setResume(saved);
        setState('saved');
      } catch (err) {
        setState('error');
        setError(err instanceof Error ? err.message : 'Something went wrong');
      }
    },
    [api],
  );

  const handleRetry = useCallback(async () => {
    if (!resume) return;
    setRetrying(true);
    try {
      const res = await api(`/api/resumes/${resume.id}/retry`, { method: 'POST' });
      if (!res.ok) {
        setResume({ ...resume, error: await errorFrom(res, 'Retry failed') });
        return;
      }
      const { resume: next } = (await res.json()) as { resume: ResumeJson };
      setResume(next);
    } finally {
      setRetrying(false);
    }
  }, [api, resume]);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      const file = e.dataTransfer.files[0];
      if (file) handleFile(file);
    },
    [handleFile],
  );

  const handleReplace = () => {
    setResume(null);
    setState('idle');
    setError(null);
  };

  // ─── Render: loading the saved resume ───
  if (state === 'loading') {
    return (
      <div aria-busy="true" className="w-full">
        <span className="sr-only">Loading your resume…</span>
        <div className="flex items-center gap-3 rounded-2xl border bg-secondary/60 p-3">
          <Skeleton className="size-11 rounded-xl" />
          <div className="flex-1">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="mt-1.5 h-3 w-1/3" />
          </div>
        </div>
        <div className="mt-3 flex gap-1.5">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-5 w-16 rounded-full" />
          ))}
        </div>
      </div>
    );
  }

  // ─── Render: a saved resume (processing, ready or failed) ───
  if (state === 'saved' && resume) {
    const meta =
      resume.status === 'ready'
        ? `Analyzed · ${resume.skills?.length ?? 0} skills extracted`
        : resume.status === 'processing'
          ? 'Uploaded · analyzing with AI…'
          : 'Uploaded · analysis failed';

    return (
      <div className="w-full space-y-3">
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-secondary/60 p-3">
          <IconTile icon={FilePdf} tint="bg-brand-orange-soft" />
          <div className="min-w-0 flex-1 basis-40">
            <div className="truncate text-sm font-semibold">{resume.file_name || 'Resume'}</div>
            <div className="text-xs text-ink-3">{meta}</div>
          </div>
          <div className="flex gap-1.5 max-sm:w-full max-sm:justify-end">
            {resume.view_url && (
              <Button asChild variant="ghost" size="sm">
                <a href={resume.view_url} target="_blank" rel="noopener noreferrer">
                  <ArrowSquareOut /> View
                </a>
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={handleReplace}>
              <UploadSimple /> Replace
            </Button>
          </div>
        </div>

        {resume.status === 'processing' && (
          <div
            aria-live="polite"
            className="flex items-center gap-3 rounded-2xl bg-brand-blue-soft/60 p-3"
          >
            <CircleNotch weight="bold" className="size-5 shrink-0 animate-spin text-brand-blue" />
            <div>
              <div className="text-sm font-semibold">Analyzing your resume…</div>
              <div className="text-xs text-ink-2">
                Extracting text, writing a summary and listing skills. You can leave this page; it
                keeps going.
              </div>
            </div>
          </div>
        )}

        {resume.status === 'failed' && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 rounded-2xl bg-brand-pink-soft p-3"
          >
            <WarningCircle weight="fill" className="size-5 shrink-0 text-fail" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-fail">
                {resume.error || 'Analysis failed. Please retry.'}
              </div>
              <div className="text-xs text-ink-2">
                Your file is saved. Retry doesn&apos;t need a new upload.
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={handleRetry} disabled={retrying}>
              {retrying ? <CircleNotch className="animate-spin" /> : <ArrowClockwise />}
              {retrying ? 'Retrying…' : 'Retry'}
            </Button>
          </div>
        )}

        {resume.status === 'ready' && resume.summary && (
          <div className="rounded-2xl border p-3">
            <div className="mb-1 text-xs font-semibold tracking-wide text-ink-3 uppercase">
              AI Summary
            </div>
            <p className="text-sm text-ink-2">{resume.summary}</p>
          </div>
        )}

        {resume.status === 'ready' && resume.skills && resume.skills.length > 0 && (
          <div className="flex flex-wrap gap-1.5" aria-label="Skills">
            {resume.skills.map((skill) => (
              <Badge key={skill} variant="outline">
                {skill}
              </Badge>
            ))}
          </div>
        )}

        <PrivacyNote />
      </div>
    );
  }

  // ─── Render: Upload state ───
  return (
    <div className="w-full">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        onClick={() => state !== 'uploading' && inputRef.current?.click()}
        className={cn(
          'flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-6 py-8 text-center transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40',
          dragOver
            ? 'border-ink bg-brand-yellow-soft'
            : state === 'error'
              ? 'border-[#f9b4dc] bg-brand-pink-soft/50'
              : 'border-input bg-secondary/40 hover:border-ink/40 hover:bg-secondary/70',
        )}
        role="button"
        tabIndex={0}
        aria-label="Upload resume PDF"
        aria-busy={state === 'uploading'}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click();
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,application/pdf"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ''; // let the same file be picked again
            if (file) handleFile(file);
          }}
        />

        {state === 'idle' && (
          <>
            <IconTile icon={UploadSimple} tint="bg-brand-orange-soft" />
            <div className="mt-1 text-sm font-semibold">
              Drop your resume here, or <span className="underline underline-offset-4">browse</span>
            </div>
            <div className="text-xs text-ink-3">PDF only · 10 MB max</div>
          </>
        )}

        {state === 'uploading' && (
          <>
            <CircleNotch weight="bold" className="size-8 animate-spin text-brand-blue" />
            <div className="text-sm font-semibold">Uploading…</div>
          </>
        )}

        {state === 'error' && (
          <>
            <WarningCircle weight="fill" className="size-8 text-fail" />
            <div role="alert" className="text-sm font-semibold text-fail">
              {error || 'Upload failed'}
            </div>
            <div className="text-xs text-ink-3">Click to try again</div>
          </>
        )}
      </div>
      <div className="mt-3">
        <PrivacyNote />
      </div>
    </div>
  );
}

function PrivacyNote() {
  return (
    <p className="flex items-center gap-1.5 text-xs text-ink-3">
      <Lock weight="duotone" className="size-3.5" /> Only used for your own interviews.
    </p>
  );
}
