import type { ReactNode } from 'react';
import type { Aspect, AspectScore, ReviewSource } from '../types';
import { ASPECTS, ASPECT_LABEL, SOURCE_LABEL } from '../types';

export const SPICE_LABELS = ['Any', 'Mild+', 'Low+', 'Medium+', 'Hot+', 'Extra hot'];

export function Chili({ level }: { level: number }) {
  if (level === 0) return <span className="muted small">Not spicy</span>;
  return (
    <span className="chilis" title={`Spice ${level}/5`}>
      {'🌶'.repeat(level)}
      <span className="faded">{'🌶'.repeat(5 - level)}</span>
    </span>
  );
}

export function SourceBadge({ source, count }: { source: ReviewSource; count?: number }) {
  return (
    <span className={`src s-${source}`}>
      {SOURCE_LABEL[source]}
      {count !== undefined && ` ${count}`}
    </span>
  );
}

/** Heart toggle for the "want to try" list. Doesn't open the card it sits on. */
export function SaveButton({ saved, onClick }: { saved: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className={`save ${saved ? 'on' : ''}`}
      aria-pressed={saved}
      aria-label={saved ? 'Remove from want-to-try list' : 'Save to want-to-try list'}
      title={saved ? 'Saved to your want-to-try list' : 'Save to your want-to-try list'}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {saved ? '♥' : '♡'}
    </button>
  );
}

/** Tick toggle for the "been there" list. */
export function BeenButton({ been, onClick }: { been: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className={`save been ${been ? 'on' : ''}`}
      aria-pressed={been}
      aria-label={been ? 'Remove from been-there list' : 'Mark as been there'}
      title={been ? 'You’ve been here' : 'Mark as been there'}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      ✓
    </button>
  );
}

/** Food / service / ambience / value scores, so bad service doesn't hide great food. */
export function AspectBars({
  ratings,
  compact = false,
}: {
  ratings: Partial<Record<Aspect, AspectScore>>;
  compact?: boolean;
}) {
  const shown = ASPECTS.filter((a) => ratings[a]);
  if (shown.length === 0) return null;
  if (compact) {
    return (
      <div className="aspects compact">
        {shown.map((a) => (
          <span key={a} className={`aspect ${tone(ratings[a]!.average)}`}>
            {ASPECT_LABEL[a]} {ratings[a]!.average.toFixed(1)}
          </span>
        ))}
      </div>
    );
  }
  return (
    <div className="aspects">
      {shown.map((a) => {
        const s = ratings[a]!;
        return (
          <div className="bar-row" key={a}>
            <span>{ASPECT_LABEL[a]}</span>
            <div className="bar">
              <i className={`aspect-fill ${tone(s.average)}`} style={{ width: `${(s.average / 5) * 100}%` }} />
            </div>
            <span>{s.average.toFixed(1)}</span>
            <span className="bar-avg">{s.count} review{s.count === 1 ? '' : 's'}</span>
          </div>
        );
      })}
    </div>
  );
}

export const tone = (avg: number) => (avg >= 4 ? 'good' : avg < 3 ? 'bad' : 'mid');

export function Stars({ n }: { n: number }) {
  return <span className="stars">{'★'.repeat(n) + '☆'.repeat(5 - n)}</span>;
}

export const price = (level: number) => '$'.repeat(Math.max(0, level));

/** "English name · Sichuan · Takapuna · $$" — skips empty parts */
export const metaLine = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ');

export const fmt = (n: number | null) => (n === null ? '—' : n.toFixed(1));

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Wraps the extracted key phrases in <mark>. */
export function Highlighted({ text, phrases }: { text: string; phrases: string[] }) {
  const list = phrases.filter(Boolean);
  if (list.length === 0) return <>{text}</>;
  const re = new RegExp(`(${list.map(escapeRegex).join('|')})`, 'gi');
  const lower = list.map((p) => p.toLowerCase());
  const parts: ReactNode[] = text.split(re).map((part, i) =>
    lower.includes(part.toLowerCase()) ? <mark key={i}>{part}</mark> : part,
  );
  return <>{parts}</>;
}
