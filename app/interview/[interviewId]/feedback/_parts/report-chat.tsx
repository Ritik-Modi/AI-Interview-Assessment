'use client';

// "Ask the interviewer about this report". The history lives in this tab
// only; each request sends it to /feedback/chat, which streams plain text.

import { useRef, useState } from 'react';
import { ChatCircleDots, PaperPlaneRight } from '@phosphor-icons/react';
import { IconTile } from '@/app/src/components/app/bits';
import { Button } from '@/app/src/components/ui/button';
import { Textarea } from '@/app/src/components/ui/textarea';
import { cn } from '@/app/src/lib/utils';

type Msg = { role: 'user' | 'assistant'; content: string };

const STARTERS = [
  'Why did I get this score?',
  'What should I practise first?',
  'How could I have answered better?',
];
const MAX_TURNS = 20;

export function ReportChat({ interviewId }: { interviewId: string }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const full = messages.length >= MAX_TURNS - 1;

  async function ask(text: string) {
    const question = text.trim();
    if (!question || busy || full) return;
    const history: Msg[] = [...messages, { role: 'user', content: question.slice(0, 2000) }];
    setMessages([...history, { role: 'assistant', content: '' }]);
    setDraft('');
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/interviews/${interviewId}/feedback/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history }),
      });
      if (!res.ok || !res.body) throw new Error();
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let answer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        answer += decoder.decode(value, { stream: true });
        setMessages([...history, { role: 'assistant', content: answer }]);
        endRef.current?.scrollIntoView({ block: 'nearest' });
      }
      if (!answer.trim()) throw new Error();
    } catch {
      setMessages(history.slice(0, -1));
      setDraft(question);
      setError('The interviewer could not answer just now. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-3xl border bg-card p-5 shadow-soft sm:p-6" aria-label="Report chat">
      <div className="flex items-center gap-3">
        <IconTile icon={ChatCircleDots} tint="bg-brand-teal-soft" size="sm" />
        <div>
          <h2 className="font-display text-lg font-bold">Ask the interviewer about this report</h2>
          <p className="text-sm text-ink-2">
            Answers come from your transcript and this report. The chat cannot change scores.
          </p>
        </div>
      </div>

      {messages.length > 0 && (
        <div className="mt-4 max-h-96 space-y-3 overflow-y-auto" aria-live="polite">
          {messages.map((m, i) => (
            <div
              key={i}
              className={cn(
                'max-w-[85%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap',
                m.role === 'user' ? 'ml-auto bg-ink text-white' : 'bg-secondary',
              )}
            >
              {m.content || (busy && i === messages.length - 1 ? 'Thinking…' : '')}
            </div>
          ))}
          <div ref={endRef} />
        </div>
      )}

      {messages.length === 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {STARTERS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => ask(s)}
              className="rounded-full border px-3 py-1 text-sm outline-none hover:border-ink/30 hover:bg-secondary/50 focus-visible:ring-2 focus-visible:ring-ring/40"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {error && <p className="mt-3 text-sm text-fail">{error}</p>}

      <form
        className="mt-4 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          ask(draft);
        }}
      >
        <Textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              ask(draft);
            }
          }}
          maxLength={2000}
          rows={1}
          disabled={full}
          placeholder={
            full ? 'Chat limit reached for this report.' : 'Ask about a score or a claim…'
          }
          aria-label="Your question"
          className="min-h-10 flex-1"
        />
        <Button type="submit" variant="pop" disabled={busy || full || !draft.trim()}>
          <PaperPlaneRight weight="bold" />
          <span className="sr-only sm:not-sr-only">Ask</span>
        </Button>
      </form>
    </section>
  );
}
