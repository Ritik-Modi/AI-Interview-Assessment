'use client';

// "How was this session?" on the report page: 1–5 stars and an optional
// comment, saved to report_ratings. Tester feedback only; it never changes
// the score. Rating again replaces the old rating.

import { useEffect, useState } from 'react';
import { Star } from '@phosphor-icons/react';
import { toast } from 'sonner';

import { Button } from '@/app/src/components/ui/button';
import { Textarea } from '@/app/src/components/ui/textarea';
import { cn } from '@/app/src/lib/utils';

const LABELS = ['', 'Poor', 'Meh', 'Okay', 'Good', 'Great'];

export function ReportRating({ interviewId }: { interviewId: string }) {
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState('');
  const [saved, setSaved] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/interviews/${interviewId}/feedback/rating`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.rating) return;
        setRating(data.rating.rating);
        setComment(data.rating.comment ?? '');
        setSaved(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [interviewId]);

  async function send() {
    if (!rating) return;
    setSending(true);
    try {
      const res = await fetch(`/api/interviews/${interviewId}/feedback/rating`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating, ...(comment.trim() ? { comment: comment.trim() } : {}) }),
      });
      if (!res.ok) throw new Error();
      setSaved(true);
      toast.success('Thanks for the feedback', {
        description: 'It helps us improve the interviewer and the report.',
      });
    } catch {
      toast.error('Could not save your rating. Try again.');
    } finally {
      setSending(false);
    }
  }

  const shown = hover || rating;

  return (
    <section className="rounded-3xl border bg-card p-5 shadow-soft sm:p-6">
      <h2 className="font-display text-lg font-bold">How was this session?</h2>
      <p className="text-sm text-ink-2">
        Rate the interviewer, the voice and this report. It does not change your score.
      </p>

      <div className="mt-3 flex items-center gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            aria-label={`${n} star${n > 1 ? 's' : ''}`}
            aria-pressed={rating === n}
            onMouseEnter={() => setHover(n)}
            onClick={() => {
              setRating(n);
              setSaved(false);
            }}
            className="rounded p-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <Star
              weight={n <= shown ? 'fill' : 'regular'}
              className={cn('size-7', n <= shown ? 'text-brand-yellow' : 'text-ink-3')}
            />
          </button>
        ))}
        {shown > 0 && <span className="ml-2 text-sm text-ink-2">{LABELS[shown]}</span>}
      </div>

      {rating > 0 && (
        <div className="mt-3 space-y-2">
          <Textarea
            value={comment}
            onChange={(e) => {
              setComment(e.target.value);
              setSaved(false);
            }}
            maxLength={1000}
            placeholder="What felt off, broke or was confusing? What did you like? (optional)"
            className="text-sm"
            aria-label="Comments about this session"
          />
          <Button size="sm" variant="pop" onClick={send} disabled={sending || saved}>
            {sending ? 'Sending…' : saved ? 'Saved' : 'Send feedback'}
          </Button>
        </div>
      )}
    </section>
  );
}
