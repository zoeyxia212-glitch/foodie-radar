import { useEffect, useState } from 'react';
import { api } from '../api';
import type { DishResult, LatLon } from '../types';

interface Props {
  here: LatLon | null;
  onFindNearby: () => void;
  locating: boolean;
  onOpen: (restaurantId: number) => void;
}

/** "Where's the best laksa near me?" Searches dishes across every restaurant. */
export default function DishSearch({ here, onFindNearby, locating, onOpen }: Props) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'score' | 'distance'>('score');
  const [results, setResults] = useState<DishResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      api
        .dishes(q, here, sort)
        .then((r) => {
          setResults(r);
          setError(null);
        })
        .catch((e: Error) => setError(e.message));
    }, 250);
    return () => clearTimeout(t);
  }, [q, here, sort]);

  return (
    <div className="dish-search">
      <div className="topbar">
        <input
          className="search"
          placeholder="Search a dish, e.g. “laksa”, “dumplings”, “boiled fish”"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus
        />
        <div className="topbar-actions">
          <button type="button" className="secondary" onClick={onFindNearby} disabled={locating}>
            {locating ? 'Locating…' : here ? '📍 Location on' : '📍 Near me'}
          </button>
          <select value={sort} onChange={(e) => setSort(e.target.value as 'score' | 'distance')}>
            <option value="score">Best rated first</option>
            <option value="distance" disabled={!here}>Nearest first{here ? '' : ' (tap Near me)'}</option>
          </select>
        </div>
      </div>

      <p className="muted small">
        Dish scores count “order” and “skip” picks, plus whether the sentence mentioning the dish in each review is
        positive or negative.
      </p>

      {error && <div className="error">{error}</div>}

      {results === null ? (
        <div className="empty">Loading…</div>
      ) : results.length === 0 ? (
        <div className="empty">No dishes found{q ? ` for “${q}”` : ''}. Try another name 🥢</div>
      ) : (
        <ol className="dish-results">
          {results.map((d) => (
            <li key={`${d.restaurantId}-${d.dish}`} onClick={() => onOpen(d.restaurantId)}>
              <div>
                <b>{d.dish}</b>
                <div className="meta">
                  {d.flag} {d.restaurantName} · {d.cuisineName}
                  {d.suburb && ` · ${d.suburb}`}
                  {d.distanceKm !== null && ` · 📍 ${d.distanceKm} km`}
                </div>
              </div>
              <div className={`dish-score ${d.score > 0 ? 'good' : d.score < 0 ? 'bad' : ''}`}>
                {d.score > 0 ? '+' : ''}
                {d.score}
                <span className="muted small">
                  👍 {d.positive} · 👎 {d.negative}
                </span>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
