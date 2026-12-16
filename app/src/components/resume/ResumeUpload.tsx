'use client';

// =====================================================================
// ResumeUpload — drag-and-drop PDF upload with parsing progress.
//
// Flow:
//   1. User drops/selects a PDF
//   2. Requests presigned URL from /api/resumes/upload
//   3. Uploads directly to R2
//   4. Calls /api/resumes/parse to extract + summarize
//   5. Displays the parsed result (summary + skills)
// =====================================================================

import { useState, useCallback, useRef } from 'react';
import { useAuth } from '@clerk/nextjs';
import type { Resume } from '@/lib/db/schema';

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

/** A resume row as the API returns it (JSON turns dates into ISO strings). */
type ResumeJson = Omit<Resume, 'created_at'> & { created_at: string };

type UploadState = 'idle' | 'uploading' | 'parsing' | 'done' | 'error';

type Props = {
  onComplete?: (resume: ResumeJson) => void;
  existingResume?: ResumeJson | null;
};

export function ResumeUpload({ onComplete, existingResume }: Props) {
  const [state, setState] = useState<UploadState>(existingResume ? 'done' : 'idle');
  const [error, setError] = useState<string | null>(null);
  const [resume, setResume] = useState<ResumeJson | null>(existingResume ?? null);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const { getToken } = useAuth();

  /**
   * Calls our API with a fresh Clerk token. The session cookie lives ~60s,
   * and a slow R2 upload can outlast it, so don't rely on the cookie alone.
   */
  const apiPost = useCallback(
    async (url: string, body: unknown) => {
      const token = await getToken();
      return fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      });
    },
    [getToken],
  );

  const handleFile = useCallback(
    async (file: File) => {
      setError(null);

      // Validate client-side
      if (file.type !== 'application/pdf') {
        setError('Only PDF files are accepted.');
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        setError('File must be under 10 MB.');
        return;
      }

      try {
        // Step 1: Get presigned upload URL
        setState('uploading');
        const uploadRes = await apiPost('/api/resumes/upload', {
          fileName: file.name,
          fileSize: file.size,
          contentType: file.type,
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

        // Step 3: Parse (extract text + LLM summarization)
        setState('parsing');
        const parseRes = await apiPost('/api/resumes/parse', { r2Key, fileName });

        if (!parseRes.ok) {
          throw new Error(await errorFrom(parseRes, 'Failed to parse resume'));
        }

        const { resume: parsedResume } = await parseRes.json();
        setResume(parsedResume);
        setState('done');
        onComplete?.(parsedResume);
      } catch (err) {
        setState('error');
        setError(err instanceof Error ? err.message : 'Something went wrong');
      }
    },
    [onComplete, apiPost],
  );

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

  // ─── Render: Done state (show parsed resume) ───
  if (state === 'done' && resume) {
    return (
      <div style={styles.container}>
        <div style={styles.doneHeader}>
          <div style={styles.fileIcon}>
            <PdfIcon />
          </div>
          <div style={{ flex: 1 }}>
            <div style={styles.fileName}>{resume.file_name || 'Resume'}</div>
            <div style={styles.meta}>Parsed · {resume.skills?.length ?? 0} skills extracted</div>
          </div>
          <button onClick={handleReplace} style={styles.replaceBtn}>
            Replace
          </button>
        </div>

        {resume.summary && (
          <div style={styles.summaryBox}>
            <div style={styles.summaryLabel}>AI Summary</div>
            <p style={styles.summaryText}>{resume.summary}</p>
          </div>
        )}

        {resume.skills && resume.skills.length > 0 && (
          <div style={styles.skillsBox}>
            <div style={styles.summaryLabel}>Skills</div>
            <div style={styles.skillsGrid}>
              {resume.skills.map((skill) => (
                <span key={skill} style={styles.skillPill}>
                  {skill}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ─── Render: Upload / Parsing state ───
  return (
    <div style={styles.container}>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        style={{
          ...styles.dropzone,
          borderColor: dragOver ? 'var(--accent)' : 'var(--stroke-soft)',
          background: dragOver ? 'var(--glass-3)' : 'var(--glass-1)',
        }}
        role="button"
        tabIndex={0}
        aria-label="Upload resume PDF"
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click();
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,application/pdf"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleFile(file);
          }}
        />

        {state === 'idle' && (
          <>
            <UploadIcon />
            <div style={styles.dropLabel}>
              Drop your resume here, or <span style={styles.link}>browse</span>
            </div>
            <div style={styles.dropHint}>PDF only · 10 MB max</div>
          </>
        )}

        {state === 'uploading' && (
          <>
            <Spinner />
            <div style={styles.dropLabel}>Uploading…</div>
          </>
        )}

        {state === 'parsing' && (
          <>
            <Spinner />
            <div style={styles.dropLabel}>Analyzing resume with AI…</div>
            <div style={styles.dropHint}>Extracting text & summarizing</div>
          </>
        )}

        {state === 'error' && (
          <>
            <ErrorIcon />
            <div style={{ ...styles.dropLabel, color: 'var(--error, #ef4444)' }}>
              {error || 'Upload failed'}
            </div>
            <div style={styles.dropHint}>Click to try again</div>
          </>
        )}
      </div>
    </div>
  );
}

/* ─── Icons ─── */
function UploadIcon() {
  return (
    <svg
      width="32"
      height="32"
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--muted-foreground)"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </svg>
  );
}

function PdfIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--accent, #3b82f6)"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
      <line x1="10" y1="9" x2="8" y2="9" />
    </svg>
  );
}

function ErrorIcon() {
  return (
    <svg
      width="32"
      height="32"
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--error, #ef4444)"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="10" />
      <line x1="15" y1="9" x2="9" y2="15" />
      <line x1="9" y1="9" x2="15" y2="15" />
    </svg>
  );
}

function Spinner() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      style={{ animation: 'spin 1s linear infinite' }}
    >
      <circle cx="12" cy="12" r="10" stroke="var(--stroke-soft)" strokeWidth="2.5" />
      <path
        d="M12 2a10 10 0 0 1 10 10"
        stroke="var(--accent, #3b82f6)"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </svg>
  );
}

/* ─── Styles ─── */
const styles: Record<string, React.CSSProperties> = {
  container: {
    width: '100%',
  },
  dropzone: {
    border: '2px dashed',
    borderRadius: 'var(--radius, 12px)',
    padding: '40px 24px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 10,
    cursor: 'pointer',
    transition: 'all 0.2s ease',
    textAlign: 'center',
  },
  dropLabel: {
    fontSize: 'var(--fs-body, 14px)',
    color: 'var(--foreground)',
    fontWeight: 500,
  },
  dropHint: {
    fontSize: 'var(--fs-xs, 12px)',
    color: 'var(--muted-foreground)',
  },
  link: {
    color: 'var(--accent, #3b82f6)',
    textDecoration: 'underline',
  },
  doneHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    padding: '14px 16px',
    background: 'var(--glass-2)',
    border: '1px solid var(--stroke-soft)',
    borderRadius: 'var(--radius, 12px)',
    marginBottom: 12,
  },
  fileIcon: {
    width: 38,
    height: 38,
    borderRadius: 8,
    background: 'var(--glass-3)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileName: {
    fontSize: 'var(--fs-body, 14px)',
    fontWeight: 600,
    color: 'var(--foreground)',
  },
  meta: {
    fontSize: 'var(--fs-xs, 12px)',
    color: 'var(--muted-foreground)',
    marginTop: 2,
  },
  replaceBtn: {
    fontSize: 'var(--fs-sm, 13px)',
    color: 'var(--accent, #3b82f6)',
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    fontWeight: 500,
    padding: '4px 8px',
  },
  summaryBox: {
    background: 'var(--glass-2)',
    border: '1px solid var(--stroke-soft)',
    borderRadius: 'var(--radius, 12px)',
    padding: '14px 16px',
    marginBottom: 12,
  },
  summaryLabel: {
    fontSize: 'var(--fs-xs, 12px)',
    fontWeight: 600,
    color: 'var(--muted-foreground)',
    textTransform: 'uppercase' as const,
    letterSpacing: '0.04em',
    marginBottom: 8,
  },
  summaryText: {
    fontSize: 'var(--fs-sm, 13px)',
    color: 'var(--foreground)',
    lineHeight: 1.6,
    margin: 0,
  },
  skillsBox: {
    background: 'var(--glass-2)',
    border: '1px solid var(--stroke-soft)',
    borderRadius: 'var(--radius, 12px)',
    padding: '14px 16px',
  },
  skillsGrid: {
    display: 'flex',
    flexWrap: 'wrap' as const,
    gap: 6,
  },
  skillPill: {
    fontSize: 'var(--fs-xs, 12px)',
    padding: '4px 10px',
    borderRadius: 999,
    background: 'var(--glass-3)',
    border: '1px solid var(--stroke-soft)',
    color: 'var(--foreground)',
    fontWeight: 500,
  },
};
